import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { defaultIdleSettings } from './online-idle-settings.mjs'
import { AccountModerationError, createOnlineModeration } from './online-moderation.mjs'

export class AccountError extends Error {}
const digest = promisify(scrypt)
const sessionLife = 12 * 60 * 60 * 1000
const sessionKey = token => createHash('sha256').update(token).digest('hex')
export async function hashAccountPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new AccountError('密码需 8–128 位。')
  }
  const salt = randomBytes(16).toString('hex')
  return { salt, hash: (await digest(password, salt, 64)).toString('hex') }
}
export function clearOnlineSession(res) {
  res.setHeader('Set-Cookie', 'tsod_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
}

export function createAccountStore(directory, initialData = () => ({}), now = Date.now, idleSettings = () => defaultIdleSettings) {
  mkdirSync(directory, { recursive: true })
  const sessionsFile = path.join(directory, '.sessions.json')
  const friendsFile = path.join(directory, '.friends.json')
  const moderationFile = path.join(directory, '.moderation.json')
  let savedModeration
  try { savedModeration = JSON.parse(readFileSync(moderationFile, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const moderation = createOnlineModeration(savedModeration, next => atomicWrite(moderationFile, next), now)
  const attempts = new Map()
  const file = username => path.join(directory, username + '.txt')
  const validUsername = username => typeof username === 'string' && /^[a-z0-9_]{3,24}$/.test(username)
  let sessions = new Map()
  try {
    const stored = JSON.parse(readFileSync(sessionsFile, 'utf8'))
    if (Array.isArray(stored)) sessions = new Map(stored.filter(entry =>
      Array.isArray(entry) && typeof entry[0] === 'string' && /^[a-f0-9]{64}$/.test(entry[0]) &&
      validUsername(entry[1]?.username) && Number.isSafeInteger(entry[1]?.expires) && entry[1].expires > now() &&
      !moderation.blockedSession(entry[0])).slice(-1024))
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
  }
  const lastInteraction = new Map([...sessions.values()].map(session => [session.username, now()]))
  const idleKeys = new Map()
  const deletions = new Map()
  function read(username) {
    if (!validUsername(username)) return undefined
    try { return JSON.parse(readFileSync(file(username), 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return undefined; throw error }
  }
  function atomicWrite(target, data) {
    const temporary = target + '.' + randomBytes(8).toString('hex') + '.tmp'
    try {
      writeFileSync(temporary, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      renameSync(temporary, target)
    } finally { rmSync(temporary, { force: true }) }
  }
  const write = account => atomicWrite(file(account.username), account)
  function saveSessions(next) {
    atomicWrite(sessionsFile, [...next])
    sessions = next
  }
  function revokeSessions(username) {
    const next = new Map([...sessions].filter(([, session]) => session.username !== username))
    if (next.size !== sessions.size) saveSessions(next)
    lastInteraction.delete(username)
    deletions.delete(username)
  }
  function accountFor(req) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)tsod_session=([a-f0-9]{64})(?:;|$)/)?.[1]
    const key = token && sessionKey(token)
    const session = key && sessions.get(key)
    const blocked = moderation.blockedSession(key)
    const ban = session && moderation.banFor(session.username)
    const account = session && !blocked && !ban && session.expires > now() ? read(session.username) : undefined
    return { account, token, idle: !!key && idleKeys.has(key), moderationNotice: ban || blocked?.notice }
  }
  function markInteraction(username) {
    lastInteraction.set(username, now())
  }
  function idleStatus(username, suspended = false) {
    const serverTime = now()
    const { timeoutSeconds, warningSeconds } = idleSettings()
    const last = lastInteraction.get(username)
    return { serverTime, deadline: suspended || last === undefined || read(username)?.administrator === true
      ? null : last + timeoutSeconds * 1000,
      timeoutSeconds, warningSeconds }
  }
  function expireIdle(isProtected, checkedUsername) {
    const time = now()
    const { timeoutSeconds } = idleSettings()
    if (!checkedUsername) for (const [key, until] of idleKeys) if (until <= time) idleKeys.delete(key)
    const expired = new Set()
    for (const [username, last] of checkedUsername ? [[checkedUsername, lastInteraction.get(checkedUsername)]] : lastInteraction) {
      if (last === undefined) continue
      if (isProtected(username)) lastInteraction.set(username, time)
      else if (time - last >= timeoutSeconds * 1000 && read(username)?.administrator !== true) expired.add(username)
    }
    if (!expired.size) return expired
    const next = new Map(sessions)
    const revoked = []
    for (const [key, session] of sessions) if (expired.has(session.username)) {
      next.delete(key)
      revoked.push([key, session.expires])
    }
    if (revoked.length) saveSessions(next)
    for (const username of expired) lastInteraction.delete(username)
    for (const [key, until] of revoked) {
      if (idleKeys.size >= 1024) idleKeys.delete(idleKeys.keys().next().value)
      idleKeys.set(key, until)
    }
    return expired
  }
  function issue(res, username, secure, previousToken, remember) {
    const token = randomBytes(32).toString('hex')
    const time = now()
    const next = new Map([...sessions].filter(([, session]) => session.expires > time))
    if (previousToken) next.delete(sessionKey(previousToken))
    if (next.size >= 1024) next.delete(next.keys().next().value)
    next.set(sessionKey(token), { username, expires: time + sessionLife })
    saveSessions(next)
    markInteraction(username)
    res.setHeader('Set-Cookie', 'tsod_session=' + token + '; Path=/; HttpOnly; SameSite=Strict' +
      (secure ? '; Secure' : '') + (secure && remember ? '; Max-Age=' + sessionLife / 1000 : ''))
  }
  async function authenticate(req, res, command, data) {
    const { account, token } = accountFor(req)
    if (command === 'status') return account
    if (command === 'logout') {
      const key = token && sessionKey(token)
      if (key && sessions.has(key)) {
        const next = new Map(sessions)
        next.delete(key)
        saveSessions(next)
      }
      if (account && ![...sessions.values()].some(session => session.username === account.username))
        lastInteraction.delete(account.username)
      clearOnlineSession(res)
      return undefined
    }
    const username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : ''
    const password = data.password
    if (!validUsername(username) || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      throw new AccountError('账号需 3–24 位字母、数字或下划线，密码需 8–128 位。')
    }
    if (command === 'change-password' && (typeof data.newPassword !== 'string' ||
        data.newPassword.length < 8 || data.newPassword.length > 128)) {
      throw new AccountError('密码需 8–128 位。')
    }
    const time = now()
    if (attempts.size > 1000) for (const [name, item] of attempts) if (item.until <= time) attempts.delete(name)
    let attempt = attempts.get(username)
    if (!attempt || time >= attempt.until) {
      if (attempts.size >= 2000) throw new AccountError('登录请求过多，请稍后再试。')
      attempts.set(username, attempt = { count: 0, until: time + 60_000 })
    }
    if (++attempt.count > 8) throw new AccountError('尝试次数过多，请稍后再试。')
    let saved = read(username)
    if (command === 'register') {
      const credentials = await hashAccountPassword(password)
      if (read(username)) throw new AccountError('此账号已被使用。')
      saved = { username, ...credentials, data: initialData() }
    } else {
      const result = await digest(password, saved?.salt ?? '00000000000000000000000000000000', 64)
      if (!saved || !timingSafeEqual(result, Buffer.from(saved.hash, 'hex'))) {
        throw new AccountError('账号或密码有误。')
      }
      const credentials = command === 'change-password' ? await hashAccountPassword(data.newPassword) : undefined
      const current = read(username)
      if (!current || current.salt !== saved.salt || current.hash !== saved.hash) {
        throw new AccountError('账号或密码有误。')
      }
      const ban = moderation.banFor(username)
      if (ban) throw new AccountModerationError(ban)
      if (credentials) {
        resetPassword(username, credentials)
        if (account?.username === username) clearOnlineSession(res)
        return undefined
      }
      saved = current
    }
    saved = { ...saved, lastLoginAt: now() }
    write(saved)
    attempts.delete(username)
    issue(res, username, req.headers.origin?.startsWith('https://'), token, data.remember === true)
    return saved
  }
  function update(username, operation, missing = '请重新登录。') {
    const account = read(username)
    if (!account) throw new AccountError(missing)
    const next = operation(account.data)
    if (next !== account.data) write({ ...account, data: next })
    return next
  }
  let friendships
  function readFriendships() {
    if (friendships) return friendships
    try { friendships = JSON.parse(readFileSync(friendsFile, 'utf8')) }
    catch (error) { if (error.code !== 'ENOENT') throw error; friendships = [] }
    return friendships
  }
  function saveFriendships(next) {
    atomicWrite(friendsFile, next)
    friendships = next
  }
  const involves = (link, username) => link.from === username || link.to === username
  const connects = (link, a, b) => involves(link, a) && involves(link, b)
  function friends(username, command, input) {
    const links = readFriendships()
    if (command !== 'friends') {
      const target = typeof input === 'string' ? input.trim().toLowerCase() : ''
      if (!validUsername(target) || target === username) throw new AccountError('请输入其他玩家的账号。')
      const link = links.find(item => connects(item, username, target))
      if (command === 'friend-request') {
        if (!read(target)) throw new AccountError('找不到该账号。')
        if (link) throw new AccountError(link.accepted ? '你们已经是好友。' : '已有待处理的好友申请。')
        if ([username, target].some(name => links.filter(item => involves(item, name)).length >= 100))
          throw new AccountError('好友或申请数量已达上限。')
        saveFriendships([...links, { from: username, to: target, at: Date.now() }])
      } else if (command === 'friend-accept') {
        if (!link || link.to !== username || link.accepted) throw new AccountError('没有待接受的好友申请。')
        saveFriendships(links.map(item => item === link ? { ...item, accepted: true, acceptedAt: now() } : item))
      } else if (command === 'friend-remove') {
        if (link) saveFriendships(links.filter(item => item !== link))
      }
    }
    return readFriendships().filter(link => involves(link, username)).map(link => ({
      username: link.from === username ? link.to : link.from,
      relation: link.accepted ? 'friend' : link.to === username ? 'incoming' : 'outgoing',
    }))
  }
  function areFriends(a, b) {
    return validUsername(b) && a !== b && readFriendships().some(link => link.accepted && connects(link, a, b))
  }
  function friendInbox(username) {
    return readFriendships().flatMap(link => {
      if (link.to === username && !link.accepted) return [{ username: link.from, at: link.at ?? 0 }]
      if (link.from === username && link.accepted && link.acceptedAt !== undefined && !link.acceptanceSeen) {
        return [{ username: link.to, at: link.acceptedAt, kind: 'accepted' }]
      }
      return []
    })
  }
  function dismissFriendAcceptance(username, friend, at) {
    const links = readFriendships()
    const link = links.find(item => item.from === username && item.to === friend && item.accepted &&
      item.acceptedAt !== undefined && item.acceptedAt === at && !item.acceptanceSeen)
    if (link) saveFriendships(links.map(item => item === link ? { ...item, acceptanceSeen: true } : item))
  }
  function prepareDeletion(req) {
    const { account, token } = accountFor(req)
    if (!account) throw new AccountError('请重新登录。')
    const time = now()
    for (const [name, entry] of deletions) if (entry.expires <= time) deletions.delete(name)
    const confirmation = randomBytes(24).toString('hex')
    deletions.set(account.username, { session: sessionKey(token), confirmation, expires: time + 5 * 60_000 })
    return confirmation
  }
  function deleteAccount(req, res, confirmation) {
    const { account, token } = accountFor(req)
    const entry = account && deletions.get(account.username)
    if (!entry || typeof confirmation !== 'string' || confirmation !== entry.confirmation || now() >= entry.expires ||
        entry.session !== sessionKey(token)) throw new AccountError('注销确认已失效，请重新确认。')
    if (!removeRegisteredAccounts([account.username]).removed.length) throw new AccountError('无法注销账号，请重试。')
    clearOnlineSession(res)
  }
  function removeRegisteredAccounts(usernames) {
    const targets = new Set(usernames)
    const links = readFriendships()
    const remaining = links.filter(link => !targets.has(link.from) && !targets.has(link.to))
    const next = new Map([...sessions].filter(([, session]) => !targets.has(session.username)))
    if (next.size !== sessions.size) saveSessions(next)
    if (remaining.length !== links.length) saveFriendships(remaining)
    const removed = []
    const failed = []
    for (const username of targets) {
      try {
        rmSync(file(username))
        removed.push(username)
      } catch (error) {
        console.error('Remove registered account:', error)
        failed.push(username)
      }
      lastInteraction.delete(username)
      deletions.delete(username)
      attempts.delete(username)
    }
    return { removed, failed }
  }
  function registeredUsernames() {
    return readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.txt'))
      .map(entry => entry.name.slice(0, -4)).filter(validUsername).sort()
  }
  function accountSummary(username) {
    const account = read(username)
    if (!account) return undefined
    return { username, data: account.data, stamp: account.salt,
      administrator: account.administrator === true,
      lastLoginAt: Number.isSafeInteger(account.lastLoginAt) && account.lastLoginAt > 0 ? account.lastLoginAt : null }
  }
  function setAdministrator(username, administrator) {
    if (typeof administrator !== 'boolean') throw new AccountError('管理员状态无效。')
    const account = read(username)
    if (!account) throw new AccountError('未找到该联机账号。')
    if ((account.administrator === true) !== administrator) {
      write({ ...account, administrator })
      if (!administrator && lastInteraction.has(username)) markInteraction(username)
    }
    return { username, administrator }
  }
  function resetPassword(username, credentials) {
    const account = read(username)
    if (!account) throw new AccountError('未找到该联机账号。')
    if (typeof credentials?.salt !== 'string' || !/^[a-f0-9]{32}$/.test(credentials.salt) ||
        typeof credentials.hash !== 'string' || !/^[a-f0-9]{128}$/.test(credentials.hash)) {
      throw new AccountError('新密码凭据无效。')
    }
    const { salt, hash } = credentials
    revokeSessions(username)
    write({ ...account, salt, hash })
    attempts.delete(username)
  }
  function moderate(username, request) {
    if (!read(username)) throw new AccountError('未找到该联机账号。')
    const active = [...sessions].filter(([key, session]) => session.username === username && session.expires > now() &&
      !moderation.blockedSession(key))
    moderation.apply(username, request, active)
    if (request.action === 'unban') return
    // The moderation file durably revokes these tokens, even before the next session-file write.
    for (const [key] of active) sessions.delete(key)
    lastInteraction.delete(username)
    deletions.delete(username)
  }
  function revokeAllSessions() {
    if (sessions.size) saveSessions(new Map())
    lastInteraction.clear()
    deletions.clear()
  }
  return { accountFor, authenticate, update, readData: username => read(username)?.data, friends, areFriends, friendInbox, dismissFriendAcceptance,
    markInteraction, idleStatus, expireIdle, setAdministrator, prepareDeletion, deleteAccount, resetPassword, moderate,
    revokeAllSessions, activeBans: moderation.activeBans, accountSummary, registeredUsernames, removeRegisteredAccounts }
}
