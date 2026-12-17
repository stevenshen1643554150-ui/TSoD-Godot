import { expect, it, vi } from 'vitest'
import { defaultPlazaEntrances } from '../src/data/plazaLayout'
import { defaultHiddenLogTypes } from './log'
import { createRemoteOnline } from './remoteOnline'
import { battleCatalog, sampleDeck } from '../src/data/collection'
import { createMatch, createTeamMatch } from '../src/engine/game'
import { projectOnlineGame } from '../src/online/projection'
import { accountView, changeAccount, newOnlineAccount } from '../src/online/accountData'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { lotteryPacks } from '../src/data/economy'
import { onlineNotices } from './notices'

it('联机服切换版本后停止读取新对局，仍可退出登录', async () => {
  let release = 'old'
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: release })
    const body = JSON.parse(String(init?.body))
    return Response.json(body.command === 'logout' ? null : accountView('fixture', newOnlineAccount()),
      { headers: { 'X-TSOD-Release-Version': release } })
  })
  const bridge = createRemoteOnline({ request, version: 'old' })
  const send = (payload: Record<string, unknown>) => bridge.handle(payload, defaultHiddenLogTypes)
  await send({ command: 'connect', address: 'https://plaza.example.test/' })
  await send({ command: 'login', username: 'fixture', password: 'preview' })
  release = 'new'
  await expect(send({ command: 'lobby-status' })).rejects.toThrow('服务器版本为 new')
  const calls = request.mock.calls.length
  await expect(send({ command: 'lobby-status' })).rejects.toThrow('服务器版本为 new')
  expect(request.mock.calls).toHaveLength(calls)
  await expect(send({ command: 'logout' })).resolves.toBeDefined()
})

it('关闭普通通告后仍保留热补丁退款和服务器通告通道', async () => {
  const account = { ...accountView('fixture', newOnlineAccount()), testNotice: { accepted: true },
    plazaNotices: [{ room: 'normal', payout: 40, outcome: 'win' as const, at: 2 },
      { room: 'patch', payout: 20, outcome: 'refund' as const, reason: 'hot-patch' as const, at: 3 }],
    jackpotNotices: [{ id: 'win', name: '牌手', payout: 200, at: 1 }],
  }
  const inbox = [{ username: 'friend', name: '好友', at: 4 }]
  const invites = [{ party: 'fixture-team', from: 'friend', mode: 'casual' as const, at: 5 }]
  expect(onlineNotices(account as Parameters<typeof onlineNotices>[0], inbox, invites).map(row => row.id))
    .toEqual(['team:fixture-team:5', 'friend:friend:4', 'plaza:patch', 'plaza:normal', 'jackpot:win'])
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    const command = JSON.parse(String(init?.body))
    if (command.command === 'login' || command.command === 'status') return Response.json(account)
    if (command.command === 'announcements') return Response.json([{ id: 'server', at: 4, reason: { zh: '服务器通告' } }])
    if (command.command === 'friend-inbox') return Response.json(inbox)
    if (command.command === 'notice-preference') {
      expect(command).toEqual({ command: 'notice-preference', key: 'all', value: false })
      return Response.json({ account: { ...account, economy: { ...account.economy, notices: { all: false, jackpot: true, plaza: true } } } })
    }
    throw Error('Unexpected public command: ' + command.command)
  })
  const remote = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => remote.handle(payload, defaultHiddenLogTypes)
  await send({ command: 'connect', address: 'https://plaza.example.test/' })
  await send({ command: 'login', username: 'fixture', password: 'preview' })
  expect(await send({ command: 'lobby-status' })).toMatchObject({ gameNotices: expect.arrayContaining([expect.objectContaining({ id: 'friend:friend:4' })]) })
  expect(await send({ command: 'notice-preference', key: 'all', value: false })).toMatchObject({
    noticePreferences: { all: false }, gameNotices: [expect.objectContaining({ id: 'plaza:patch' })],
    announcements: [expect.objectContaining({ id: 'server' })],
  })
})

it('传统人机沿用禁选入口，训练保留指定对手和后手', async () => {
  const calls: Record<string, unknown>[] = []
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    const body = JSON.parse(String(init?.body))
    calls.push(body)
    if (body.command === 'login') return Response.json({ username: 'test-player', economy: { coins: 0 }, decks: [], testNotice: {} })
    if (body.command === 'start-arena-ai' || body.command === 'start-ai') return Response.json({ ticket: { room: body.command } })
    throw Error('Unexpected public command: ' + body.command)
  })
  const remote = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => remote.handle(payload, defaultHiddenLogTypes)
  await send({ command: 'connect', address: 'https://plaza.example.test/' })
  await send({ command: 'login', username: 'test-player', password: 'preview' })
  expect(await send({ command: 'start-arena-ai' })).toMatchObject({ soloRoom: 'start-arena-ai' })
  expect(calls.at(-1)).toEqual({ command: 'start-arena-ai' })
  expect(await send({ command: 'start-ai', deckId: 'player-choice', opponentId: 'rival-choice', turnOrder: 'second' }))
    .toMatchObject({ soloRoom: 'start-ai' })
  expect(calls.at(-1)).toMatchObject({ command: 'start-ai', deckId: 'player-choice', opponentId: 'rival-choice', turnOrder: 'second' })
})

it.each([true, false])('同步下注扣款，余额查询暂不可用时也不重复发送赌注 (%s)', async statusAvailable => {
  const account = (coins: number) => ({
    username: 'test-player', economy: { coins }, decks: [], testNotice: {},
  })
  const plaza = { tables: [], entrances: defaultPlazaEntrances }
  const request = vi.fn<typeof fetch>(async (url, init) => {
    const command = JSON.parse(String(init?.body ?? '{}')).command
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    if (command === 'login') return Response.json(account(120))
    if (command === 'bet') return Response.json(plaza)
    if (command === 'status') return statusAvailable ? Response.json(account(97)) : Response.json({}, { status: 503 })
    throw Error('Unexpected public command: ' + command)
  })
  const bridge = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => bridge.handle(payload, defaultHiddenLogTypes)
  await send({ command: 'connect', address: 'https://plaza.example.test/' })
  await send({ command: 'login', username: 'test-player', password: 'preview' })
  expect(await send({ command: 'bet', room: 'table', side: 'p2', amount: 25 }))
    .toMatchObject({ view: plaza, profile: { coins: statusAvailable ? 97 : 95 } })
  expect(request.mock.calls.filter(([, init]) => JSON.parse(String(init?.body ?? '{}')).command === 'bet')).toHaveLength(1)
})

it('好友管理、公开资料与跨局观战都复用线上权限，并正确结束追踪订阅', async () => {
  const friends = [{ username: 'friend-qa', name: '好友', skin: 'Daniel', relation: 'friend', online: true }]
  const first = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)
  const second = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 33)
  const teamGame = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 34)
  const view = (game: typeof first, visibility = 'public') => ({
    frame: { game, revision: 1 }, revision: 1, names: { p1: '好友', p2: '对手', draw: '平局' },
    skins: { p1: 'Daniel', p2: 'Daniel' }, spectatorSeat: 'p1', spectatorVisibility: visibility, serverTime: 50,
  })
  const calls: Record<string, unknown>[] = []
  let followCount = 0
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    const body = JSON.parse(String(init?.body))
    calls.push(body)
    if (body.command === 'login') return Response.json({ username: 'tester', economy: { coins: 0 }, decks: [], testNotice: {} })
    if (body.command === 'friends' || body.command === 'friend-request') return Response.json(friends)
    if (body.command === 'player-profile') return Response.json({ ...friends[0], rank: null, winRate: null })
    if (body.command === 'friend-follow') {
      followCount++
      if (followCount === 1) return Response.json({ room: 'old', view: view(first) })
      if (followCount === 2) return Response.json({ waiting: 'match' })
      if (followCount === 3) return Response.json({ room: 'next', view: view(second, 'player') })
      return Response.json({ room: 'team-next', team: true, view: { seat: 'p3', mode: 'casual', spectator: true,
        revision: 1, names: { p1: '队友', p2: '对手', p3: '好友', p4: '对手' },
        skins: { p1: 'Daniel', p2: 'Daniel', p3: 'Daniel', p4: 'Daniel' },
        game: projectOnlineGame(teamGame), actions: [], steps: [], serverTime: 50, introUntil: 0 } })
    }
    if (body.command === 'watch-end') return Response.json(null)
    throw Error('Unexpected public command: ' + body.command)
  })
  const bridge = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => bridge.handle(payload, defaultHiddenLogTypes)
  await send({ command: 'connect', address: 'https://plaza.example.test/' })
  await send({ command: 'login', username: 'tester', password: 'preview' })
  expect(await send({ command: 'friends' })).toMatchObject({ friends })
  expect(await send({ command: 'friend-request', friend: 'friend-qa' })).toMatchObject({ friends })
  expect(await send({ command: 'player-profile', friend: 'friend-qa' })).toMatchObject({ playerProfile: { ...friends[0], rankName: expect.any(String) } })
  expect(await send({ command: 'battle', operation: 'watch', room: 'old', friend: 'friend-qa' }))
    .toMatchObject({ snapshot: { remoteRoom: 'old', following: true, spectator: true, actions: [], players: { p1: { knownDeck: [] } } } })
  expect(await send({ command: 'battle', operation: 'poll' })).toMatchObject({ followWaiting: 'match' })
  expect(await send({ command: 'battle', operation: 'poll' }))
    .toMatchObject({ snapshot: { remoteRoom: 'next', remoteGame: second.id, revision: 1, following: true,
      hand: second.players.p1.hand.map(card => expect.objectContaining({ id: card.id })) } })
  expect(await send({ command: 'battle', operation: 'poll' })).toMatchObject({
    snapshot: { remoteRoom: 'team-next', remoteGame: teamGame.id, following: true, team: true, handSeat: 'p3', hand: [], actions: [] },
  })
  expect(await send({ command: 'battle', operation: 'close' })).toMatchObject({ closed: true })
  const subscription = calls.find(call => call.command === 'friend-follow')?.follow
  expect(subscription).toMatch(/^[a-f0-9]{32}$/)
  expect(calls.at(-1)).toEqual({ command: 'watch-end', follow: subscription })
})

it('账号套牌读写和交易走联机接口，跨端更新后拒绝旧版本删除', async () => {
  const username = 'deck-qa'
  const source = publishedExampleDecks[0]
  const draft = { name: '联机构筑验收', units: source.units, cards: source.cards }
  const owned: Record<string, number> = {}
  for (const id of [...draft.units, ...draft.cards]) owned[id] = (owned[id] ?? 0) + 1
  let stored = newOnlineAccount()
  stored = { ...stored, economy: { ...stored.economy!, owned, coins: 50_000 } }
  const requests: Record<string, unknown>[] = []
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    expect(String(url)).toMatch(/\/api\/account$/)
    const body = JSON.parse(String(init?.body))
    requests.push(body)
    if (body.command === 'login' || body.command === 'status') return Response.json(accountView(username, stored))
    stored = changeAccount(stored, body, username).data
    return Response.json({ account: accountView(username, stored) })
  })
  const bridge = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => bridge.handle(payload, defaultHiddenLogTypes)
  const edit = (operation: string, payload: object = {}) => send({ command: 'deck-editor', operation, ...payload })
  await send({ command: 'connect', address: 'https://decks.example.test/' })
  await send({ command: 'login', username, password: 'preview' })
  expect(await edit('open')).toMatchObject({ online: true, decks: [], catalogue: { coins: 50_000,
    cards: expect.arrayContaining([expect.objectContaining({ id: draft.units[0], owned: 1 })]) } })
  const saved = await edit('save', { draft }) as { deck: { id: string; version: string } }
  expect(saved).toMatchObject({ deck: { playable: true, name: draft.name },
    onlineState: { decks: expect.arrayContaining([{ id: saved.deck.id, name: draft.name }]) } })
  expect(await edit('open')).toMatchObject({ decks: [expect.objectContaining({ id: saved.deck.id })] })
  const renamed = await edit('save', { draft: { ...draft, name: '新名字' }, id: saved.deck.id, version: saved.deck.version })
  expect(renamed).toMatchObject({ deck: { id: saved.deck.id, name: '新名字' } })
  await expect(edit('delete', saved.deck)).rejects.toThrow('联机套牌已变更')
  expect(requests.filter(call => call.command === 'remove-deck')).toHaveLength(0)
  const latest = (renamed as typeof saved).deck
  expect(await edit('delete', latest)).toMatchObject({ id: saved.deck.id })
  const tradable = Object.keys(battleCatalog.cards).find(id => !owned[id] && !battleCatalog.cards[id].derivedOnly)!
  expect(await edit('trade', { action: 'trade', transaction: 'buy', id: tradable }))
    .toMatchObject({ catalogue: { cards: expect.arrayContaining([expect.objectContaining({ id: tradable, owned: 1 })]) } })
  expect(requests).toContainEqual({ command: 'trade', action: 'buy', id: tradable })
  expect(await edit('open')).toMatchObject({ decks: [] })
})

it('账号抽卡、背包、资料和任务按服务器结果更新', async () => {
  const username = 'profile-qa'
  let stored = newOnlineAccount()
  stored = { ...stored, economy: { ...stored.economy!, coins: 5_000, newCardProgress: { tickets: 1, progressMs: 120 } } }
  const calls: Record<string, unknown>[] = []
  const request = vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/api/version')) return Response.json({ game: 'dimension-summon', version: 'qa' })
    expect(String(url)).toMatch(/\/api\/account$/)
    const body = JSON.parse(String(init?.body))
    calls.push(body)
    if (body.command === 'login' || body.command === 'status') return Response.json(accountView(username, stored))
    const response = changeAccount(stored, body, username)
    stored = response.data
    return Response.json({ account: accountView(username, stored), result: response.result })
  })
  const bridge = createRemoteOnline({ request, version: 'qa' })
  const send = (payload: Record<string, unknown>) => bridge.handle(payload, defaultHiddenLogTypes)
  const page = (name: string, operation: object = {}) => send({ command: 'account-page', page: name, ...operation })
  await send({ command: 'connect', address: 'https://account.example.test/' })
  await expect(page('lottery')).rejects.toThrow('请登录后操作')
  await send({ command: 'login', username, password: 'preview' })
  expect(await page('lottery')).toMatchObject({ coins: 5_000, tickets: 1, ticketProgress: 120 })
  expect(await page('lottery', { action: 'ticket', pack: lotteryPacks[0] })).toMatchObject({
    tickets: 0, prizes: [expect.objectContaining({ name: expect.any(String) })],
  })
  expect(await page('lottery', { action: 'lottery', count: 1, packs: lotteryPacks })).toMatchObject({
    coins: stored.economy!.coins, prizes: [expect.objectContaining({ name: expect.any(String) })],
  })
  expect(calls.filter(call => call.command === 'draw' || call.command === 'draw-new-card')).toHaveLength(2)
  expect(await page('backpack')).toMatchObject({ coins: stored.economy!.coins, tickets: 0, cosmeticItems: { frame: expect.any(Array), trail: expect.any(Array) } })
  expect(await page('profile', { action: 'nickname', name: '联机昵称' })).toMatchObject({
    profile: { nickname: '联机昵称' }, onlineState: { account: { nickname: '联机昵称' } },
  })
  expect(await page('missions')).toMatchObject({ missions: expect.any(Array), missionReplaced: false })
  const arcade = (move: object) => page('arcade', { action: 'arcade', move })
  const balance = stored.economy!.coins
  expect(await page('arcade')).toMatchObject({ coins: balance, arcade: {}, serverTime: expect.any(Number) })
  expect(await arcade({ type: 'slots', stake: 5 })).toMatchObject({
    coins: balance - 5, arcade: { slots: { stake: 5, reels: expect.any(Array), paid: false } },
  })
  expect(await arcade({ type: 'race', stake: 5, bet: 'rock' })).toMatchObject({
    arcade: { race: { bet: 'rock', stake: 5 } }, raceTrack: { frames: expect.any(Array) },
  })
  const blackjack = await arcade({ type: 'blackjack', stake: 6 }) as { arcade: { blackjack: Record<string, unknown> } }
  expect(blackjack.arcade.blackjack).not.toHaveProperty('shoe')
  expect(await arcade({ type: 'close' })).toMatchObject({ arcade: { slots: { paid: true }, race: { paid: true }, blackjack: { settled: true } } })
  expect(calls.at(-1)).toEqual({ command: 'arcade', action: { type: 'close' } })
})
