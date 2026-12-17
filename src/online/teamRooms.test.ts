import { expect, test, vi } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { parseReplayFile, type MatchReplay } from '../data/matchReplay'
import { defaultActivity } from '../data/activity'
import type { TeamLobbyView, TeamMode, TeamRequest, TeamRoomView } from '../data/onlineTeam'
import type { Action } from '../engine/model'
import * as engine from '../engine/game'
import { createTeamMatch } from '../engine/game'
import { createView } from '../engine/view'
import { projectOnlineGame, projectSpectatorOpening } from './projection'
import { banPickOrder } from './arena'
import { parseTeamAction } from './rooms'
import { createTeamRoomService } from './teamRooms'

function service(blocked = (_account: string) => false, betting?: Pick<Parameters<typeof createTeamRoomService>[0], 'onBet' | 'onPayout' | 'plazaTipPercent' | 'surrenderRewardRound' | 'fullField'>) {
  let now = 0
  let nextId = 0
  const identity = { name: 'Test', skin: 'Steven', tier: 1, deck: sampleDeck }
  const team = createTeamRoomService({
    clock: () => now, key: () => String(++nextId), seed: () => 10, activity: { ...defaultActivity, open: true },
    blocked, areFriends: (account, friend) => account[0] === friend[0],
    bot: () => identity, parseAction: parseTeamAction, onFinish: () => true, ...betting,
  })
  const lobby = (account: string, request: TeamRequest) => team.handle(request, account) as TeamLobbyView
  const status = (account: string) => lobby(account, { command: 'team-status' })
  const poll = (account: string, revision = 0) => team.handle({ command: 'team-poll', room: status(account).room!, revision }, account) as TeamRoomView
  const action = (account: string, move: Action) => team.handle({ command: 'team-act', room: status(account).room!,
    revision: poll(account).revision, action: move }, account) as TeamRoomView
  const ready = (account: string) => lobby(account, { command: 'team-ready', identity: { ...identity, name: account } })
  const create = (account: string, mode: TeamMode) => lobby(account, { command: 'team-create', mode }).party!.id
  function party(host: string, friend: string, mode: TeamMode, allowComputer = false) {
    const id = create(host, mode)
    lobby(host, { command: 'team-invite', friend })
    expect(status(friend).invitations[0]?.party).toBe(id)
    lobby(friend, { command: 'team-join', party: id })
    ready(host)
    expect(() => lobby(host, { command: 'team-start' })).toThrow()
    ready(friend)
    lobby(host, { command: 'team-start', allowComputer: allowComputer || undefined })
  }
  return { team, lobby, status, poll, action, create, ready, party, identity, time(value: number) { now = value } }
}

test('only the guest needs to ready up, and waiting party members must cancel before leaving', () => {
  const s = service()
  const id = s.create('a1', 'ranked')
  s.lobby('a1', { command: 'team-invite', friend: 'a2' })
  s.lobby('a2', { command: 'team-join', party: id })
  const start = { command: 'team-start', identity: s.identity } as const
  expect(() => s.lobby('a1', start)).toThrow('请等队友准备。')
  s.ready('a2')
  expect(s.lobby('a1', start).party?.joinedAt).toBe(0)
  expect(() => s.lobby('a1', { command: 'team-leave' })).toThrow('请先取消排队。')
  expect(() => s.lobby('a2', { command: 'team-leave' })).toThrow('请先取消排队。')
  expect(s.lobby('a2', { command: 'team-cancel-queue' }).party?.joinedAt).toBeUndefined()
  expect(s.status('a1').party?.members).toHaveLength(2)
  expect(s.lobby('a2', { command: 'team-leave' }).party).toBeUndefined()
})

test.each([undefined, 'cipher'] as const)('2v2 shares live %s choice only with the allied seat', mode => {
  const game = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
  const options = game.players.p3.deck.slice(0, 10).map(card => ({
    id: card.id, kind: 'card' as const, card, effects: [],
  }))
  game.pendingChoice = createView({ owner: 'p3', title: '查看', mode, options,
    continuation: { kind: 'drawViewed', viewedIds: ['private'] } }, 44)
  game.pendingChoice.page = 1
  const owner = projectOnlineGame(game, 'p3').pendingChoice
  const teammate = projectOnlineGame(game, 'p1').pendingChoice
  expect(teammate).toEqual(owner)
  expect(teammate).toMatchObject({ eventId: 44, owner: 'p3', continuation: { kind: 'none' }, seenCards: [] })
  expect(teammate?.options.find(option => option.id === options[6].id)).toBeDefined()
  expect(teammate?.options.some(option => 'effects' in option || option.id === options[0].id)).toBe(false)
  for (const opponent of ['p2', 'p4', undefined] as const) {
    expect(projectOnlineGame(game, opponent).pendingChoice).toBeUndefined()
  }
  expect(projectOnlineGame(game, 'p1', true).pendingChoice).toBeUndefined()
})

test('2v2 plaza bots take one action every three seconds and full viewers can inspect all 36 opening cards', () => {
  const s = service()
  const room = s.team.startPlaza('casual', { p1: null, p2: null, p3: null, p4: null },
    { p1: s.identity, p2: s.identity, p3: s.identity, p4: s.identity })
  const watch = () => s.team.handle({ command: 'team-watch', room, revision: 0 }, 'observer') as TeamRoomView
  const openingCount = (view: TeamRoomView) => Object.values(view.spectatorOpening ?? {}).flatMap(offer =>
    offer.groups.flatMap(group => group.cards ?? [])).length
  expect(watch()).toMatchObject({ revision: 1, actingSeat: 'p1', spectator: true, spectatorOpeningVisibility: 'full', actions: [] })
  expect(openingCount(watch())).toBe(36)
  expect(watch().game?.opening).toBeUndefined()
  s.time(5999)
  expect(watch().revision).toBe(1)
  s.time(6000)
  expect(watch().revision).toBe(2)
  expect(openingCount(watch())).toBe(36)
  expect(watch().revision).toBe(2)
  s.time(8999)
  expect(watch().revision).toBe(2)
  s.time(9000)
  expect(watch().revision).toBe(3)
  for (let now = 12000; now <= 30000; now += 3000) { s.time(now); watch() }
  const view = s.team.handle({ command: 'team-watch', room, revision: 1 }, 'observer') as TeamRoomView
  expect(view).toMatchObject({ spectatorVisibility: 'full', actions: [], game: { phase: 'action' } })
  expect(view.steps.length).toBeGreaterThan(0)
  for (const player of Object.values(view.game!.players)) {
    expect(player.hand.length).toBeGreaterThan(0)
    expect(player.hand.every(card => !card.id.startsWith('hidden-'))).toBe(true)
  }
})

test('2v2 friend follow keeps the public bet gate and carries the seat into the next game', () => {
  const s = service(undefined, { onBet: () => {}, onPayout: () => true })
  const players = { p1: 'a1', p2: 'b1', p3: 'a2', p4: 'b2' }
  const identities = { p1: s.identity, p2: s.identity, p3: s.identity, p4: s.identity }
  const first = s.team.startPlaza('casual', players, identities)
  expect(s.team.friendMatch('a-viewer', 'a2')).toMatchObject({ room: first, seat: 'p3', team: true, needsWager: true })
  expect(s.team.followFriend('a-viewer', 'a2', first, -1)).toEqual({ waiting: 'wager' })
  expect(s.team.followFriend('b-viewer', 'a2', first, -1)).toBeUndefined()
  expect(s.team.followFriend('a1', 'a2', first, -1)).toBeUndefined()
  s.team.placeBet(first, 'a-viewer', 'p1', 1)
  const watched = s.team.followFriend('a-viewer', 'a2', first, -1)
  expect(watched).toMatchObject({ room: first, team: true, view: { seat: 'p3', spectator: true, actions: [] } })
  if (!watched || !('view' in watched)) throw Error('Expected the friend’s public table')
  expect(watched.view.spectatorVisibility).toBeUndefined()
  expect(watched.view.spectatorOpening?.p3?.groups.every(group => !group.cards)).toBe(true)
  s.time(3000)
  for (const username of Object.values(players)) s.action(username, { type: 'KEEP_OPENING' })
  const publicView = s.team.handle({ command: 'team-watch', room: first, revision: 1 }, 'a-viewer') as TeamRoomView
  expect(publicView.spectatorVisibility).toBeUndefined()
  for (const player of Object.values(publicView.game!.players)) {
    expect(player.hand.length).toBeGreaterThan(0)
    expect(player.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  }
  s.action('a1', { type: 'REQUEST_TEAM_SURRENDER', playerId: 'p1' })
  s.action('a2', { type: 'TEAM_SURRENDER', playerId: 'p3', approve: true })
  const next = s.team.startPlaza('casual', players, identities)
  const settled = s.team.followFriend('a-viewer', 'a2', first, watched.view.revision)
  expect(settled).toMatchObject({ room: first, view: { game: { phase: 'ended' } } })
  if (!settled || !('view' in settled)) throw Error('Expected the previous result')
  expect(s.team.followFriend('a-viewer', 'a2', first, settled.view.revision)).toEqual({ waiting: 'wager' })
  s.team.placeBet(next, 'a-viewer', 'p1', 1)
  expect(s.team.followFriend('a-viewer', 'a2', first, settled.view.revision)).toMatchObject({ room: next, view: { seat: 'p3' } })
})

test('2v2 opening projection only reveals groups for the authorized seat', () => {
  const game = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17, true, undefined, true)
  const offers = game.opening!.offers!.p3!
  const visible = projectSpectatorOpening(game, 'p3')!
  expect(visible.p3?.groups.map(group => group.cards)).toEqual(offers.groups.map(group => group.cards))
  for (const seat of ['p1', 'p2', 'p4'] as const) {
    expect(visible[seat]?.groups).toEqual([{ size: 3 }, { size: 3 }, { size: 3 }])
  }
  offers.selected = 1
  expect(projectSpectatorOpening(game, 'p3')?.p3).toEqual({
    confirmed: true, groups: [{ size: 3 }, { size: 3, cards: offers.groups[1].cards, selected: true }, { size: 3 }],
  })
  expect(projectSpectatorOpening(game, 'public')?.p3).toEqual({
    confirmed: true, groups: [{ size: 3 }, { size: 3 }, { size: 3 }],
  })
})

test('traditional 2v2 plaza spectators see four follower lineups without private card drafts', () => {
  const s = service()
  const room = s.team.startPlaza('arena', { p1: 'a1', p2: 'b1', p3: 'a2', p4: 'b2' },
    { p1: s.identity, p2: s.identity, p3: s.identity, p4: s.identity })
  s.time(3000)
  const move = (account: string, move: Extract<TeamRequest, { command: 'team-draft' }>['move']) =>
    s.team.handle({ command: 'team-draft', room, move }, account) as TeamRoomView
  for (const usernames of [{ p1: 'a1', p2: 'b1' }, { p1: 'a2', p2: 'b2' }]) {
    for (const [step, [seat, kind]] of banPickOrder.entries()) {
      const { view } = s.poll(usernames[seat]).draft!
      const id = view.pool.find(id => ![...view.banned, ...view.units.p1, ...view.units.p2].includes(id))!
      move(usernames[seat], { kind, step, id })
    }
    const { view } = s.poll(usernames.p1).draft!
    move(usernames.p1, { kind: 'card', id: view.offers[0], step: view.step })
  }
  const watched = s.team.handle({ command: 'team-watch', room, revision: 0 }, 'observer') as TeamRoomView
  expect(watched.draft).toBeUndefined()
  expect(watched.game).toBeUndefined()
  expect(watched.actions).toEqual([])
  expect(watched.spectatorDraft).toEqual([
    ['p1', 'a1'], ['p2', 'b1'], ['p3', 'a2'], ['p4', 'b2'],
  ].map(([seat, name]) => {
    const draft = s.poll(name).draft!
    return { seat, name: s.identity.name, units: draft.view.units[draft.seat] }
  }))
})

test('2v2 plaza wagers lock to a team and settle once for the winning half of the board', () => {
  const onBet = vi.fn()
  const onPayout = vi.fn(() => true)
  const s = service(undefined, { onBet, onPayout, plazaTipPercent: 5, surrenderRewardRound: () => 0 })
  const room = s.team.startPlaza('casual', { p1: 'a1', p2: 'b1', p3: 'a2', p4: 'b2' },
    { p1: s.identity, p2: s.identity, p3: s.identity, p4: s.identity })
  const watch = () => s.team.handle({ command: 'team-watch', room, revision: 0 }, 'observer')
  expect(watch).toThrow('下注后可在收盘前观战。')
  expect(() => s.team.placeBet(room, 'a1', 'p1', 1)).toThrow()
  s.team.placeBet(room, 'observer', 'p2', 4)
  expect(() => s.team.placeBet(room, 'observer', 'p1', 1)).toThrow()
  s.team.placeBet(room, 'observer', 'p2', 1)
  s.team.placeBet(room, 'other-viewer', 'p1', 20)
  expect(watch()).toMatchObject({ spectator: true })
  expect(s.team.plazaBetting(room, 'observer')).toMatchObject({ own: { side: 'p2', amount: 5 }, totals: { p1: 20, p2: 5 } })
  expect(onBet).toHaveBeenCalledTimes(3)
  expect(s.team.unsettledWagers()).toContainEqual(['observer', { room, payout: 5, outcome: 'refund' }])
  s.time(3000)
  for (const username of ['a1', 'a2', 'b1', 'b2']) s.action(username, { type: 'KEEP_OPENING' })
  s.action('a1', { type: 'REQUEST_TEAM_SURRENDER', playerId: 'p1' })
  s.action('a2', { type: 'TEAM_SURRENDER', playerId: 'p3', approve: true })
  expect(onPayout).toHaveBeenCalledWith('observer', { room, payout: 24, outcome: 'win' })
  expect(onPayout).toHaveBeenCalledWith('other-viewer', { room, payout: 0, outcome: 'loss' })
  for (const recipient of ['b1', 'b2']) expect(onPayout).toHaveBeenCalledWith(recipient, { room, payout: .5, outcome: 'tip' })
  s.team.tick()
  expect(onPayout).toHaveBeenCalledTimes(4)
  expect(s.team.unsettledWagers()).toEqual([])
})

test('2v2 invitations carry the inviter, mode and send time and disappear when accepted or the room closes', () => {
  const s = service()
  const id = s.create('a1', 'ranked')
  s.time(1200)
  s.lobby('a1', { command: 'team-invite', friend: 'a2' })
  s.lobby('a1', { command: 'team-invite', friend: 'a3' })
  expect(s.status('a2').invitations).toEqual([{ party: id, from: 'a1', mode: 'ranked', at: 1200 }])
  expect(s.status('b1').invitations).toEqual([])
  expect(s.lobby('a2', { command: 'team-join', party: id })).toMatchObject({ invitations: [], party: { id, host: 'a1', mode: 'ranked' } })
  expect(s.status('a3').invitations).toEqual([])
  expect(() => s.lobby('a3', { command: 'team-join', party: id })).toThrow('邀请已失效。')

  s.lobby('a1', { command: 'team-leave' })
  const waiting = s.create('a1', 'ranked')
  s.lobby('a1', { command: 'team-invite', friend: 'a3' })
  s.ready('a1')
  s.lobby('a1', { command: 'team-start' })
  expect(s.status('a3').invitations).toEqual([])
  expect(() => s.lobby('a3', { command: 'team-join', party: waiting })).toThrow('邀请已失效。')
})

test('a player already in a match cannot open or join a 2v2 party', () => {
  const s = service(account => account === 'a2')
  const id = s.create('a1', 'ai')
  s.lobby('a1', { command: 'team-invite', friend: 'a2' })
  expect(() => s.lobby('a2', { command: 'team-join', party: id })).toThrow('请先离开当前桌席、对局或匹配队列。')
  expect(() => s.create('a2', 'ranked')).toThrow('请先离开当前桌席、对局或匹配队列。')
  s.ready('a1')
  s.lobby('a1', { command: 'team-start' })
  expect(s.status('a1')).toMatchObject({ room: expect.any(String) })
  expect(s.status('a1').party).toBeUndefined()
  expect(() => s.create('a1', 'ranked')).toThrow('请先离开当前桌席、对局或匹配队列。')
})

test('four solo players form two teams with private enemy hands and a teammate surrender vote', () => {
  const s = service()
  for (const username of ['a1', 'a2', 'b1', 'b2']) {
    s.create(username, 'ranked')
    s.ready(username)
    s.lobby(username, { command: 'team-start' })
  }
  expect(new Set(['a1', 'a2', 'b1', 'b2'].map(username => s.status(username).room)).size).toBe(1)
  expect(s.poll('a1').game?.players.p3.hand.some(card => !card.id.startsWith('hidden-'))).toBe(true)
  expect(s.poll('a1').game?.players.p4.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(s.poll('a1').game?.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  s.time(3000)
  for (const username of ['a1', 'a2', 'b1', 'b2']) {
    expect(s.poll(username).actions).toContainEqual({ type: 'KEEP_OPENING', group: 0 })
    s.action(username, { type: 'KEEP_OPENING' })
    expect(s.poll(username).actions.some(action => action.type === 'KEEP_OPENING')).toBe(false)
  }
  expect(() => s.action('a2', { type: 'REQUEST_TEAM_SURRENDER', playerId: 'p1' })).toThrow()
  expect(s.action('a1', { type: 'REQUEST_TEAM_SURRENDER', playerId: 'p1' }).game?.teamSurrender).toEqual({ proposer: 'p1' })
  expect(s.poll('b2').game?.teamSurrender).toBeUndefined()
  const end = s.action('a2', { type: 'TEAM_SURRENDER', playerId: 'p3', approve: true })
  expect(end.game).toMatchObject({ phase: 'ended', winner: 'p2' })
  expect(end.steps.flatMap(step => step.cues).some(cue => cue.kind === 'surrender' && cue.targets.length === 2)).toBe(true)
  const replay = s.team.handle({ command: 'team-replay', room: s.status('b2').room! }, 'b2') as MatchReplay
  const parsed = parseReplayFile(JSON.stringify(replay), battleCatalog)
  expect(parsed.audience).toBe('p4')
  const final = parsed.frames.at(-1)!.board
  expect(final).toMatchObject({ teamBattle: true, phase: 'ended', winner: 'p2' })
  for (const id of ['p1', 'p3'] as const) {
    expect(final.players[id].hand.length).toBeGreaterThan(0)
    expect(final.players[id].hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  }
  expect(final.players.p2.hand.every(card => !card.id.startsWith('hidden-'))).toBe(true)
  expect(() => s.team.handle({ command: 'team-replay', room: s.status('b2').room! }, 'stranger')).toThrow()
})

test('2v2 replaces only the selected opening group and lets a teammate see it without exposing it to opponents', () => {
  const s = service()
  s.party('a1', 'a2', 'casual')
  s.party('b1', 'b2', 'casual')
  s.time(3000)
  const before = s.poll('a1')
  expect(before.game?.opening?.offers?.p1?.groups).toHaveLength(3)
  expect(before.game?.opening?.offers?.p2).toBeUndefined()
  const redrawn = s.action('a1', { type: 'REDRAW_OPENING', group: 1 })
  expect(redrawn.game?.opening?.redrawsLeft.p1).toBe(before.game!.opening!.redrawsLeft.p1 - 1)
  const groups = redrawn.game!.opening!.offers!.p1!.groups
  expect(groups[0]).toEqual(before.game?.opening?.offers?.p1?.groups[0])
  expect(groups[1]).toMatchObject({ replaced: true })
  expect(groups[1].cards).not.toEqual(before.game?.opening?.offers?.p1?.groups[1].cards)
  expect(groups[2]).toEqual(before.game?.opening?.offers?.p1?.groups[2])
  expect(() => s.action('a1', { type: 'REDRAW_OPENING', group: 1 })).toThrow('已经替换')
  expect(redrawn.steps).toEqual([])
  const teammate = s.poll('a2', before.revision)
  expect(teammate.steps).toEqual([])
  expect(teammate.game?.opening?.offers?.p1?.groups).toEqual(groups)
  expect(s.poll('b1').game?.opening?.offers?.p1).toBeUndefined()
  const kept = s.action('a1', { type: 'KEEP_OPENING', group: 1 })
  expect(kept.game?.opening?.kept?.p1).toBe(true)
  expect(kept.game?.players.p1.hand).toEqual(groups[1].cards)
  expect(s.action('a2', { type: 'KEEP_OPENING' }).game?.opening).toBeDefined()
  s.action('b1', { type: 'KEEP_OPENING' })
  expect(s.action('b2', { type: 'KEEP_OPENING' }).game?.opening).toBeUndefined()
})

test('off-turn surrender stays private until the requester’s turn and pauses its start for the teammate vote', () => {
  const s = service()
  s.party('a1', 'a2', 'casual')
  s.party('b1', 'b2', 'casual')
  s.time(3000)
  for (const username of ['a1', 'a2', 'b1', 'b2']) s.action(username, { type: 'KEEP_OPENING' })
  const queued = s.action('a2', { type: 'REQUEST_TEAM_SURRENDER', playerId: 'p3' })
  expect(queued.game?.queuedTeamSurrenders).toEqual(['p3'])
  expect(queued.game?.teamSurrender).toBeUndefined()
  expect(s.poll('a1').game?.queuedTeamSurrenders).toBeUndefined()
  expect(s.poll('b1').game?.queuedTeamSurrenders).toBeUndefined()
  s.action('a1', { type: 'END_TURN' })
  expect(s.poll('a1').game?.teamSurrender).toBeUndefined()
  s.action('b1', { type: 'END_TURN' })
  const vote = s.poll('a1')
  expect(vote.game?.teamSurrender).toEqual({ proposer: 'p3' })
  expect(vote.game?.pendingTurnStart).toMatchObject({ playerId: 'p3' })
  expect(vote.game?.players.p3.ownTurns).toBe(0)
  expect(s.poll('b1').game?.teamSurrender).toBeUndefined()
  expect(() => s.action('a2', { type: 'TEAM_SURRENDER', playerId: 'p3', approve: true })).toThrow()
  s.time(5000)
  const rejected = s.action('a1', { type: 'TEAM_SURRENDER', playerId: 'p1', approve: false })
  expect(rejected.game?.teamSurrender).toBeUndefined()
  expect(rejected.game?.pendingTurnStart).toBeUndefined()
  expect(rejected.game?.players.p3.ownTurns).toBe(1)
  expect(rejected.actingSeat).toBe('p3')
  expect(rejected.deadline).toBe(50_000)
})

test('mixed opposition unlocks at 10 seconds and a two-AI fallback unlocks at 20 seconds', () => {
  const s = service()
  s.party('a1', 'a2', 'casual', true)
  s.create('b1', 'casual')
  s.ready('b1')
  s.lobby('b1', { command: 'team-start', aiPartner: true, allowComputer: true })
  s.time(9999)
  expect(s.status('a1').room).toBeUndefined()
  s.time(10000)
  expect(s.status('a1').room).toBe(s.status('b1').room)
  expect(s.poll('b1').controllers).toMatchObject({ p1: 'human', p2: 'human', p3: 'ai', p4: 'human' })
  expect(s.poll('b1').deadline).toBe(58_000)
  s.create('c1', 'casual')
  s.ready('c1')
  s.lobby('c1', { command: 'team-start', aiPartner: true, allowComputer: true })
  s.time(29999)
  expect(s.status('c1').room).toBeUndefined()
  s.time(30000)
  expect(s.poll('c1').controllers).toMatchObject({ p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai' })
  expect(s.poll('c1').deadline).toBeUndefined()
})

test('against two bots, online 2v2 waits for manual opening confirmation and turns', () => {
  const s = service()
  s.party('a1', 'a2', 'casual', true)
  s.time(20_000)
  expect(s.poll('a1').deadline).toBeUndefined()
  for (let now = 24_000; now <= 28_000; now += 500) {
    s.time(now)
    s.team.tick()
  }
  s.time(70_000)
  expect(s.poll('a1').game?.opening?.kept).toEqual({ p2: true, p4: true })
  s.action('a1', { type: 'KEEP_OPENING' })
  const firstTurn = s.action('a2', { type: 'KEEP_OPENING' })
  expect(firstTurn.game?.opening).toBeUndefined()
  expect(firstTurn.actingSeat).toBe('p1')
  expect(firstTurn.deadline).toBeUndefined()
  s.time(116_000)
  s.team.playerSeen('a2')
  expect(s.poll('a1')).toMatchObject({ revision: firstTurn.revision, actingSeat: 'p1' })
  expect(s.poll('a1').actions).toContainEqual({ type: 'END_TURN' })
})

test('two teams with humans still enforce the opening deadline', () => {
  const s = service()
  s.party('a1', 'a2', 'casual')
  s.party('b1', 'b2', 'casual')
  s.time(47_999)
  const before = s.poll('a1')
  expect(before.deadline).toBe(48_000)
  expect(before.game?.opening?.kept?.p1).toBeUndefined()
  s.time(48_000)
  expect(s.poll('a1').game?.opening?.kept?.p1).toBe(true)
})

test('2v2 training fills the open seats, and activity applies the rules to all four players', () => {
  const s = service()
  s.create('solo', 'ai')
  s.ready('solo')
  s.lobby('solo', { command: 'team-start' })
  expect(s.poll('solo').controllers).toMatchObject({ p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai' })
  s.party('a1', 'a2', 'activity')
  s.party('b1', 'b2', 'activity')
  expect(s.poll('a1').game?.activityRule).toBe(defaultActivity.rule)
  expect(Object.keys(s.poll('a1').game!.players)).toHaveLength(4)
})

test('a human-only team is never assigned bot opponents', () => {
  const s = service()
  s.party('a1', 'a2', 'casual')
  s.create('b1', 'casual')
  s.ready('b1')
  s.lobby('b1', { command: 'team-start', aiPartner: true, allowComputer: true })
  s.time(20000)
  expect(s.status('a1').room).toBeUndefined()
  expect(s.poll('b1').controllers).toMatchObject({ p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai' })
})

test('traditional keeps the two ban/pick drafts independent and exposes allied drafted choices', () => {
  const s = service()
  s.party('a1', 'a2', 'arena')
  s.party('b1', 'b2', 'arena')
  const room = s.status('a1').room!
  expect(s.status('a2').room).toBe(room)
  s.time(3000)
  const left = s.poll('a1').draft!
  const right = s.poll('a2').draft!
  const ban = (account: string, id: string, step: number) => s.lobby(account, { command: 'team-draft', room, move: { kind: 'ban', id, step } })
  ban('a1', left.view.pool[0], left.view.step)
  expect(s.poll('b1').draft?.view.banned).toEqual([left.view.pool[0]])
  expect(s.poll('a2').draft?.view.banned).toEqual([])
  ban('a2', right.view.pool[0], 0)
  ban('b2', right.view.pool[1], 1)
  ban('b2', right.view.pool[2], 2)
  s.lobby('a2', { command: 'team-draft', room, move: { kind: 'pick', id: right.view.pool[3], step: 3 } })
  expect(s.poll('a1').draft?.teammate.units).toEqual([right.view.pool[3]])
  expect(s.poll('b1').draft?.teammate.units).toEqual([])
})

test('2v2 每名牌手都能在回合外切换自己的密文询问，不能改队友或敌方设置', () => {
  const s = service(undefined, { fullField: true })
  const create = engine.createTeamMatch
  const init = vi.spyOn(engine, 'createTeamMatch').mockImplementationOnce((...args) => {
    const game = create(...args)
    delete game.opening
    game.phase = 'action'
    for (const id of ['p1','p2','p3','p4'] as const) game.players[id].ciphers = [{id:'copy-'+id,definitionId:'yuepunk-2'}]
    return game
  })
  const players = {p1:'a1',p2:'b1',p3:'a2',p4:'b2'}
  s.team.startPlaza('casual', players, {p1:s.identity,p2:s.identity,p3:s.identity,p4:s.identity})
  init.mockRestore()
  s.time(3000)
  const revision = s.poll('a1').revision
  for (const playerId of ['p1','p2','p3','p4'] as const) {
    const mute = {type:'SET_CIPHER_PROMPT',playerId,cardId:'copy-'+playerId,ask:false} as const
    const user = players[playerId]
    for (const other of Object.values(players)) if (other !== user) expect(() => s.action(other,mute)).toThrow()
    expect(s.action(user,mute).game?.players[playerId].mutedCipherIds).toEqual([mute.cardId])
    expect(s.action(user,{...mute,ask:true}).game?.players[playerId].mutedCipherIds).toBeUndefined()
    expect(s.poll(user).revision).toBe(revision)
  }
})

test.each([true,false])('全场密文同一窗口并发，右场率先提交放弃=%s', pass => {
  const s = service(undefined, { fullField: true })
  const create = engine.createTeamMatch
  const init = vi.spyOn(engine, 'createTeamMatch').mockImplementationOnce((...args) => {
    const game = create(...args)
    delete game.opening
    game.phase = 'action'
    game.players.p1.hand = [{id:'drone', definitionId:'classic-02'}]
    game.players.p1.energy = 7
    for (const id of ['p2','p4'] as const) game.players[id].ciphers = [{id:'copy-'+id,definitionId:'yuepunk-2'}]
    return game
  })
  const players = {p1:'a1',p2:'b1',p3:'a2',p4:'b2'}
  const room = s.team.startPlaza('casual', players, {p1:s.identity,p2:s.identity,p3:s.identity,p4:s.identity})
  init.mockRestore()
  s.time(3000)
  const {revision} = s.action('a1',{type:'PLAY_CARD',cardId:'drone',targetId:'p4'})
  const respond = (account:string, optionId:string) => s.team.handle({command:'team-act',room,revision,
    action:{type:'CHOOSE_OPTION',optionId}},account) as TeamRoomView
  for (const [user,id] of [['b1','p2'],['b2','p4']]) {
    const v=s.poll(user)
    expect(v.actingSeat).toBe(id)
    expect(v.game?.pendingChoice?.options[0].id).toBe('copy-'+id)
    expect(v.actions).toContainEqual({type:'CHOOSE_OPTION',optionId:'copy-'+id})
  }
  expect(()=>respond('b2','copy-p2')).toThrow()
  respond('b2',pass?'cipher:decline':'copy-p4')
  if(pass) {
    expect(s.poll('b2').game?.pendingChoice).toBeUndefined()
    expect(respond('b1','copy-p2').game?.players.p2.ciphers).toHaveLength(0)
    expect(s.poll('b2').game?.pendingChoice?.owner).toBe('p4')
  } else {
    expect(()=>respond('b1','copy-p2')).toThrow()
    expect(s.poll('b1').game?.players.p2.ciphers).toHaveLength(1)
    expect(s.poll('b2').game?.players.p4.ciphers).toHaveLength(0)
  }
})

