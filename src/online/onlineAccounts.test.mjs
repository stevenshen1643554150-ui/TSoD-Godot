import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { createAccountStore, hashAccountPassword } from '../../tools/online-accounts.mjs'
import { validateIdleSettings } from '../../tools/online-idle-settings.mjs'

async function authenticateFixture(accounts, username, password = 'fixture-password', command = 'register') {
  let cookie
  await accounts.authenticate({ headers: {} }, { setHeader: (_name, value) => { cookie = value.split(';')[0] } },
    command, { username, password })
  return { headers: { cookie } }
}

it('自定义闲置时长由服务器执行，提醒提前量不能超过总时长', async () => {
  expect(validateIdleSettings({ timeoutSeconds: 8, warningSeconds: 9 }).error).toMatch(/不能大于/)
  expect(validateIdleSettings({ timeoutSeconds: 0, warningSeconds: 0 }).error).toBeDefined()
  expect(validateIdleSettings({ timeoutSeconds: 8, warningSeconds: 1.5 }).error).toBeDefined()
  expect(validateIdleSettings({ timeoutSeconds: 8, warningSeconds: 8 }).settings).toEqual({ timeoutSeconds: 8, warningSeconds: 8 })
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-custom-idle-'))
  let time = 10_000
  let settings = { timeoutSeconds: 8, warningSeconds: 3 }
  const accounts = createAccountStore(directory, () => ({}), () => time, () => settings)
  try {
    const request = await authenticateFixture(accounts, 'spectator')
    expect(accounts.idleStatus('spectator')).toEqual({ serverTime: 10_000, deadline: 18_000, ...settings })
    time += 15_000
    expect(accounts.expireIdle(() => true).size).toBe(0)
    expect(accounts.idleStatus('spectator', true).deadline).toBeNull()
    accounts.markInteraction('spectator')
    settings = { timeoutSeconds: 5, warningSeconds: 2 }
    expect(accounts.idleStatus('spectator')).toEqual({ serverTime: 25_000, deadline: 30_000, ...settings })
    time = 29_999
    expect(accounts.expireIdle(() => false).size).toBe(0)
    time++
    expect([...accounts.expireIdle(() => false)]).toEqual(['spectator'])
    expect(accounts.accountFor(request)).toMatchObject({ idle: true, account: undefined })
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('管理员免于闲置退登，重启后保留身份，撤销后重新开始计时', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-administrator-'))
  let time = 10_000
  const open = () => createAccountStore(directory, () => ({}), () => time, () => ({ timeoutSeconds: 8, warningSeconds: 3 }))
  const accounts = open()
  const notPlaying = () => false
  try {
    const admin = await authenticateFixture(accounts, 'admin_player')
    const player = await authenticateFixture(accounts, 'regular_player')
    expect(accounts.idleStatus('admin_player').deadline).toBe(18_000)
    expect(() => accounts.setAdministrator('missing_player', true)).toThrow('未找到该联机账号。')
    expect(() => accounts.setAdministrator('regular_player', 'true')).toThrow('管理员状态无效。')
    expect(accounts.setAdministrator('admin_player', true)).toEqual({ username: 'admin_player', administrator: true })
    expect(accounts.idleStatus('admin_player').deadline).toBeNull()
    time += 12_000
    expect(accounts.expireIdle(notPlaying, 'admin_player').size).toBe(0)
    expect([...accounts.expireIdle(notPlaying)]).toEqual(['regular_player'])
    expect(accounts.accountFor(admin).account?.username).toBe('admin_player')
    expect(accounts.accountFor(player).idle).toBe(true)

    const restarted = open()
    expect(restarted.accountSummary('admin_player').administrator).toBe(true)
    time += 12_000
    expect(restarted.idleStatus('admin_player').deadline).toBeNull()
    expect(restarted.expireIdle(notPlaying).size).toBe(0)
    restarted.setAdministrator('admin_player', false)
    expect(restarted.idleStatus('admin_player').deadline).toBe(time + 8_000)
    expect(restarted.accountFor(admin).account?.username).toBe('admin_player')
    time += 8_000
    expect([...restarted.expireIdle(notPlaying)]).toEqual(['admin_player'])
    expect(restarted.accountFor(admin).idle).toBe(true)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('注销需要同一个登录会话的有效确认，成功后移除账号、好友、申请和全部登录会话', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-account-deletion-'))
  let time = 10_000
  const accounts = createAccountStore(directory, () => ({ gold: 0 }), () => time)
  try {
    const alpha = await authenticateFixture(accounts, 'alpha')
    const anotherAlphaSession = await authenticateFixture(accounts, 'alpha', 'fixture-password', 'login')
    const beta = await authenticateFixture(accounts, 'beta')
    await authenticateFixture(accounts, 'gamma')
    accounts.update('alpha', () => ({ gold: 500 }))
    accounts.friends('alpha', 'friend-request', 'beta')
    accounts.friends('beta', 'friend-accept', 'alpha')
    accounts.friends('gamma', 'friend-request', 'alpha')
    const response = { setHeader: (_name, value) => expect(value).toContain('Max-Age=0') }

    expect(() => accounts.deleteAccount(alpha, response, undefined)).toThrow('注销确认已失效')
    const expired = accounts.prepareDeletion(alpha)
    time += 5 * 60_000
    expect(() => accounts.deleteAccount(alpha, response, expired)).toThrow('注销确认已失效')
    const confirmation = accounts.prepareDeletion(alpha)
    expect(() => accounts.deleteAccount(beta, response, confirmation)).toThrow('注销确认已失效')
    expect(() => accounts.deleteAccount(anotherAlphaSession, response, confirmation)).toThrow('注销确认已失效')
    expect(accounts.readData('alpha')).toEqual({ gold: 500 })
    accounts.deleteAccount(alpha, response, confirmation)
    expect(accounts.readData('alpha')).toBeUndefined()
    expect(accounts.accountFor(alpha).account).toBeUndefined()
    expect(accounts.accountFor(anotherAlphaSession).account).toBeUndefined()
    expect(accounts.accountFor(beta).account.username).toBe('beta')
    expect(accounts.friends('beta', 'friends')).toEqual([])
    expect(accounts.friends('gamma', 'friends')).toEqual([])
    await expect(readFile(path.join(directory, 'alpha.txt'))).rejects.toMatchObject({ code: 'ENOENT' })

    const restarted = createAccountStore(directory, () => ({ gold: 0 }), () => time)
    const fresh = await authenticateFixture(restarted, 'alpha')
    expect(restarted.accountFor(fresh).account.data).toEqual({ gold: 0 })
    expect(restarted.accountFor(alpha).account).toBeUndefined()
    expect(restarted.friends('alpha', 'friends')).toEqual([])
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('重设登录密码只替换密码凭据，保留玩家数据并注销旧会话', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-password-reset-'))
  try {
    const accounts = createAccountStore(directory, () => ({ gold: 500, decks: ['deck'] }))
    const session = await authenticateFixture(accounts, 'alpha')
    const previous = accounts.accountFor(session).account
    const credentials = await hashAccountPassword('new-fixture-password')
    expect(credentials.salt).not.toBe(previous.salt)
    const pendingLogin = authenticateFixture(accounts, 'alpha', 'fixture-password', 'login')
    accounts.resetPassword('alpha', credentials)
    await expect(pendingLogin).rejects.toThrow('账号或密码有误')
    expect(accounts.accountFor(session).account).toBeUndefined()
    await expect(authenticateFixture(accounts, 'alpha', 'fixture-password', 'login')).rejects.toThrow('账号或密码有误')
    const next = await authenticateFixture(accounts, 'alpha', 'new-fixture-password', 'login')
    expect(accounts.accountFor(next).account.data).toEqual(previous.data)
    expect(await readFile(path.join(directory, 'alpha.txt'), 'utf8')).not.toContain('new-fixture-password')
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('未登录也能凭原密码修改密码，撤销旧会话并保留账号数据', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-password-change-'))
  try {
    const accounts = createAccountStore(directory, () => ({ gold: 500, decks: ['deck'] }))
    const session = await authenticateFixture(accounts, 'alpha')
    const otherSession = await authenticateFixture(accounts, 'alpha', 'fixture-password', 'login')
    const response = { setHeader: () => { throw new Error('Guest password change must not issue a session') } }
    const change = (password, newPassword = 'new-fixture-password') => accounts.authenticate(
      { headers: {} }, response, 'change-password', { username: ' Alpha ', password, newPassword })

    await expect(change('wrong-password')).rejects.toThrow('账号或密码有误')
    await expect(change('fixture-password', 'short')).rejects.toThrow('密码需 8–128 位')
    expect(accounts.accountFor(session).account.data.gold).toBe(500)
    const concurrent = await Promise.allSettled([change('fixture-password'), change('fixture-password', 'other-new-password')])
    expect(concurrent.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(accounts.accountFor(session).account).toBeUndefined()
    expect(accounts.accountFor(otherSession).account).toBeUndefined()
    const restarted = createAccountStore(directory)
    await expect(authenticateFixture(restarted, 'alpha', 'fixture-password', 'login')).rejects.toThrow('账号或密码有误')
    const newPassword = concurrent[0].status === 'fulfilled' ? 'new-fixture-password' : 'other-new-password'
    const next = await authenticateFixture(restarted, 'alpha', newPassword, 'login')
    expect(restarted.accountFor(next).account.data).toEqual({ gold: 500, decks: ['deck'] })
    expect(await readFile(path.join(directory, 'alpha.txt'), 'utf8')).not.toContain(newPassword)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('被动查询不续期，真实操作续期，进行中的对局结束后才重新开始计算闲置时间', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-idle-'))
  let time = 10_000
  const accounts = createAccountStore(directory, () => ({}), () => time)
  try {
    const login = async username => {
      let cookie
      await accounts.authenticate({ headers: {} }, { setHeader: (_name, value) => { cookie = value.split(';')[0] } },
        'register', { username, password: 'fixture-password' })
      return { headers: { cookie } }
    }
    const sleeping = await login('sleeping')
    const clicking = await login('clicking')
    const player = await login('playing')
    const active = new Set(['playing'])
    const inMatch = name => active.has(name)
    time += 119_999
    expect(await accounts.authenticate(sleeping, {}, 'status')).toBeDefined()
    accounts.markInteraction('clicking')
    expect(accounts.expireIdle(inMatch).size).toBe(0)
    time++
    expect([...accounts.expireIdle(inMatch)]).toEqual(['sleeping'])
    expect(accounts.accountFor(sleeping)).toMatchObject({ account: undefined, idle: true })
    expect(accounts.accountFor(clicking).account.username).toBe('clicking')
    expect(accounts.accountFor(player).account.username).toBe('playing')
    expect(createAccountStore(directory, () => ({}), () => time).accountFor(sleeping).account).toBeUndefined()
    time += 240_000
    expect([...accounts.expireIdle(inMatch)]).toEqual(['clicking'])
    expect(accounts.accountFor(player).account.username).toBe('playing')
    active.clear()
    time += 119_999
    expect(accounts.expireIdle(inMatch).size).toBe(0)
    time++
    expect([...accounts.expireIdle(inMatch)]).toEqual(['playing'])
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('观战心跳能跨过两分钟闲置线，退出后恢复两分钟计时', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-spectator-idle-'))
  let time = 10_000
  const accounts = createAccountStore(directory, () => ({}), () => time)
  try {
    let cookie
    await accounts.authenticate({ headers: {} }, { setHeader: (_name, value) => { cookie = value.split(';')[0] } },
      'register', { username: 'spectator', password: 'fixture-password' })
    const request = { headers: { cookie } }
    const notPlaying = () => false
    for (let interval = 0; interval < 6; interval++) {
      time += 30_000
      expect(accounts.expireIdle(notPlaying).size).toBe(0)
      accounts.markInteraction('spectator')
    }
    expect(accounts.accountFor(request).account?.username).toBe('spectator')
    time += 119_999
    expect(accounts.expireIdle(notPlaying).size).toBe(0)
    time++
    expect([...accounts.expireIdle(notPlaying)]).toEqual(['spectator'])
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('好友申请只能由对方接受，重启后关系保留，移除同步对双方生效', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-friends-'))
  try {
    const accounts = createAccountStore(directory)
    for (const username of ['alpha', 'beta']) {
      await accounts.authenticate({ headers: {} }, { setHeader() {} }, 'register', { username, password: 'fixture-password' })
    }
    expect(accounts.friends('alpha', 'friend-request', 'BETA')).toEqual([{ username: 'beta', relation: 'outgoing' }])
    expect(accounts.friends('beta', 'friends')).toEqual([{ username: 'alpha', relation: 'incoming' }])
    expect(accounts.friendInbox('beta')).toEqual([{ username: 'alpha', at: expect.any(Number) }])
    expect(accounts.friendInbox('alpha')).toEqual([])
    expect(accounts.areFriends('alpha', 'beta')).toBe(false)
    expect(() => accounts.friends('alpha', 'friend-accept', 'beta')).toThrow('没有待接受')
    accounts.friends('beta', 'friend-accept', 'alpha')
    expect(accounts.friendInbox('beta')).toEqual([])
    const restarted = createAccountStore(directory)
    expect(restarted.areFriends('alpha', 'beta')).toBe(true)
    expect(restarted.areFriends('beta', 'alpha')).toBe(true)
    restarted.friends('alpha', 'friend-remove', 'beta')
    expect(restarted.friends('beta', 'friends')).toEqual([])
    expect(restarted.areFriends('beta', 'alpha')).toBe(false)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('联机更新后原会话仍有效，退出登录后旧 Cookie 无法恢复', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-sessions-'))
  try {
    const reply = { setHeader: (_name, value) => { reply.cookie = value } }
    const player = { username: 'player_one', password: 'fixture-password' }
    await createAccountStore(directory).authenticate({ headers: {} }, reply, 'register', player)
    const cookie = reply.cookie.split(';')[0]
    const stored = await readFile(path.join(directory, '.sessions.json'), 'utf8')
    expect(stored).not.toContain(cookie.split('=')[1])
    const req = { headers: { cookie } }
    const restarted = createAccountStore(directory)
    expect((await restarted.authenticate(req, reply, 'status')).username).toBe(player.username)
    await restarted.authenticate(req, reply, 'logout')
    expect(await createAccountStore(directory).authenticate(req, reply, 'status')).toBeUndefined()
  } finally { await rm(directory, { recursive: true, force: true }) }
})
