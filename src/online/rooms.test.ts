import { expect, it, vi } from 'vitest'
import { defaultExampleDecks } from '../data/exampleDecks'
import { createTutorialStage, tutorialCourseStep, type TutorialStage } from '../data/tutorialCourse'
import { crystalBallId, observedMerlinId } from '../engine/crystalBall'
import { battleCatalog, sampleDeck } from '../data/collection'
import { defaultChallengeScene } from '../data/challenges'
import type { TeamRoomView } from '../data/onlineTeam'
import { parseReplayFile, replayAnimation, replayState, type MatchReplay } from '../data/matchReplay'
import { casualComputerWaitMs, matchIntroMs, queueModes, type ArenaMove, type MatchQueueView, type PlazaNotice, type PlazaView, type RoomTicket, type RoomView } from '../data/onlineProtocol'
import { defaultTurnTimes } from '../ui/turnClock'
import { act, createMatch, createOpeningMatch, event, resolve } from '../engine/game'
import { knownDeckCards } from '../engine/deckKnowledge'
import { deckInsertion } from '../engine/effectRuntime'
import { nextRandomState } from '../engine/setup'
import { aiDeckSignature } from '../engine/aiExperience'
import { deckErrors } from '../engine/deck'
import type { Action } from '../engine/model'
import type { PlayerId, SeatMap } from '../engine/events'
import { declineCipherOption } from '../engine/view'
import { accountView, awardIncidentCompensation, changeAccount, dismissIncidentNotice, newOnlineAccount, recordOnlineResult,
  recordOnlineTutorialCompletion, type AccountData } from './accountData'
import { faultReplay, type EventChainReport } from '../data/bugReports'
import { emptyRating } from '../data/rank'
import { createRoomService } from './rooms'
import { banPickOrder } from './arena'
import { defaultPlayerSkin } from '../data/playerSkins'
import { defaultPlazaEntrances, defaultPlazaLayout, plazaEntrance, plazaGuestDeckPrice, plazaPosition, plazaSeatPosition, plazaSpawn, plazaTableApproach, walkAcrossPlaza } from '../data/plazaLayout'
import { createPlazaPresence, plazaAiSeatAfterGame } from './plazaPresence'
import { projectSpectatorGame, projectSpectatorSteps } from './projection'
import type { Cue } from '../ui/presentation/records'
import { forecastPosition } from '../engine/positionForecast'

const identities = [
  { name: 'Alpha', skin: 'steven', tier: 1, deck: defaultExampleDecks[0] },
  { name: 'Beta', skin: 'daniel', tier: 3, deck: defaultExampleDecks[1] },
]

it('联机显示的预测与各玩家自己的投影一致，结算保留曾达到的两个极端并保持席位归属', () => {
  const forecasts: unknown[] = []
  const { handle } = setup({
    executeAction: (state, catalog, action, handlers, observe, options) => {
      const result = act(state, catalog, action, handlers, observe, options)
      if (result.ok && action.type === 'KEEP_OPENING') {
        result.state.players.p1.health = 1
        result.state.players.p1.deck = []
      }
      return result
    },
    onFinish: (_id, _state, _seats, _start, _end, _tiers, _mode, _ratings, _computer, _rewardMode, _time, seen) => {
      forecasts.push(seen)
      return true
    },
  })
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  const first = handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a') as RoomView
  const next = handle({ command: 'act', ticket: p2, revision: first.revision, action: { type: 'KEEP_OPENING' } }, 'b') as RoomView
  const own = handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  const foe = handle({ command: 'poll', ticket: p2, revision: -1 }, 'b') as RoomView
  for (const [view, seat] of [[own, 'p1'], [foe, 'p2']] as const) {
    const frame = view.frame!
    expect(frame.positionForecast).toEqual(forecastPosition(frame.game, battleCatalog, seat))
  }
  expect(own.frame!.positionForecast!.chance).toBeLessThan(20)
  expect(foe.frame!.positionForecast!.chance).toBeGreaterThan(80)
  handle({ command: 'ready', ticket: p1, revision: next.revision }, 'a')
  handle({ command: 'act', ticket: p2, revision: next.revision, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  expect(forecasts).toEqual([{ p1: { underdog: true }, p2: { favorite: true } }])
})

it('distinguishes players in interrupted matches from plaza bettors and those waiting in queue', () => {
  const { handle, hotPatchTargets } = setup({ onBet: () => {} })
  const { p1 } = startPlaza(handle)
  handle({ command: 'bet', room: p1.room, side: 'p1', amount: 10 }, 'viewer')
  handle({ command: 'enqueue', identity: identities[0] }, 'waiting')
  expect(new Map(hotPatchTargets())).toEqual(new Map([
    ['a', { interrupted: true, wagers: [] }],
    ['b', { interrupted: true, wagers: [] }],
    ['viewer', { interrupted: false, wagers: [{ room: p1.room, payout: 10, outcome: 'refund' }] }],
  ]))
})

it('联机结算后只向参赛账号提供自己的可播放录像，隐藏对手手牌及随机种子', () => {
  const { handle } = setup()
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  expect(() => handle({ command: 'replay', ticket: p1 }, 'a')).toThrow('对局结算后')
  expect(() => handle({ command: 'share-full-replay', ticket: p1, approved: true }, 'a')).toThrow('结算后')
  handle({ command: 'act', ticket: p2, revision: 1, action: { type: 'REDRAW_OPENING' } }, 'b')
  handle({ command: 'act', ticket: p1, revision: 2, action: { type: 'KEEP_OPENING' } }, 'a')
  handle({ command: 'act', ticket: p2, revision: 3, action: { type: 'KEEP_OPENING' } }, 'b')
  handle({ command: 'ready', ticket: p1, revision: 4 }, 'a')
  handle({ command: 'act', ticket: p2, revision: 4, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  const acknowledgement = handle({ command: 'ready', ticket: p1, revision: 5 }, 'a') as RoomView
  expect(acknowledgement.frame?.game).toMatchObject({ phase: 'ended', winner: 'p1' })

  expect(() => handle({ command: 'replay', ticket: p2 }, 'a')).toThrow('凭证')
  const p1Replay = handle({ command: 'replay', ticket: p1 }, 'a') as MatchReplay
  const p2Replay = handle({ command: 'replay', ticket: p2 }, 'b') as MatchReplay
  expect(p1Replay.audience).toBe('p1')
  expect(p2Replay.audience).toBe('p2')
  expect(replayState(p1Replay, 0).players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(replayState(p2Replay, 0).players.p2.hand.every(card => !card.id.startsWith('hidden-'))).toBe(true)
  expect(p1Replay.frames[0].board).toMatchObject({ id: p1Replay.id, randomState: 0 })
  expect(replayState(p1Replay, p1Replay.frames.length - 1)).toMatchObject({ phase: 'ended', winner: 'p1' })
  expect(replayAnimation(p1Replay, p1Replay.frames.length - 1, battleCatalog).flatMap(step => step.cues).some(cue => cue.kind === 'surrender')).toBe(true)
  expect(parseReplayFile(JSON.stringify(p1Replay), battleCatalog).frames).toHaveLength(6)
  expect(handle({ command: 'share-full-replay', ticket: p1, approved: true }, 'a')).toMatchObject({
    fullReplay: { approved: true, available: false },
  })
  expect(() => handle({ command: 'full-replay', ticket: p1 }, 'a')).toThrow('双方同意')
  expect(handle({ command: 'share-full-replay', ticket: p2, approved: true }, 'b')).toMatchObject({
    fullReplay: { approved: true, available: true },
  })
  expect(() => handle({ command: 'full-replay', ticket: p2 }, 'outsider')).toThrow('凭证')
  const full = handle({ command: 'full-replay', ticket: p1 }, 'a') as MatchReplay
  expect(full.audience).toBeUndefined()
  expect(parseReplayFile(JSON.stringify(full), battleCatalog).frames[0].board.players.p2.hand.every(card =>
    !card.id.startsWith('hidden-'))).toBe(true)
  handle({ command: 'share-full-replay', ticket: p1, approved: false }, 'a')
  expect(() => handle({ command: 'full-replay', ticket: p2 }, 'b')).toThrow('双方同意')
  expect(() => parseReplayFile('{"version":1,"frames":[{}]}', battleCatalog)).toThrow('录像文件损坏')
})

function setup(callbacks: Partial<Parameters<typeof createRoomService>[0]> = {}) {
  let now = 1000
  let count = 0
  const service = createRoomService({ key: () => String(++count), seed: () => 123, clock: () => now,
    requirePlazaApproach: false, matchIntroDuration: 0, ...callbacks })
  return { ...service, advance: (ms: number) => { now += ms; service.tick() } }
}

it.each([4, 6])('allocates 1v1 plaza AI tables before four-seat tables with %i walkers', walkers => {
  const { handle, handlePlazaTeam, advance } = setup({
    onlinePlaza: () => true, plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, walkers, tables: [
      { id: 1, x: .7, y: .5, ai: true, team: true },
      { id: 2, x: .3, y: .5, ai: true },
    ] },
  })
  const plaza = () => handle({ command: 'plaza' }, 'observer', [], { name: 'Observer', skin: 'Steven' }) as PlazaView
  for (let index = 0; index < 8; index++) { advance(3000); plaza() }
  const [team, duel] = plaza().tables
  expect(Object.keys(duel.seats)).toHaveLength(2)
  expect(Object.keys(team.seats)).toHaveLength(walkers === 4 ? 0 : 4)
  if (walkers === 6) {
    expect(team.playing).toBe(true)
    const observed = handlePlazaTeam({ command: 'team-watch', room: team.teamRoom!, revision: 0 }, 'observer')
    expect(observed).toMatchObject({ spectator: true, game: { teamBattle: true } })
  }
})

it('发布时全 AI 2v2 在不推进时钟的情况下结束并重试下注结算', () => {
  let canSave = false
  const payouts: PlazaNotice[] = []
  const { handle, handlePlazaTeam, advance, drain, hasUnsettledMatches, releaseMatchStatus } = setup({
    onlinePlaza: () => true, plazaRandom: () => .5, onBet: () => {},
    onPayout: (_account, notice) => {
      if (!canSave) return false
      payouts.push(notice)
      return true
    },
    plaza: { ...defaultPlazaLayout, walkers: 4, tables: [{ id: 1, x: .5, y: .5, ai: true, team: true }] },
  })
  const plaza = () => handle({ command: 'plaza' }, 'observer', [], { name: 'Observer', skin: 'Steven' }) as PlazaView
  let table = plaza().tables[0]
  for (let step = 0; step < 20 && !table.teamRoom; step++) {
    advance(1000)
    table = plaza().tables[0]
  }
  const room = table.teamRoom!
  expect(room).toBeTruthy()
  handle({ command: 'bet', room, side: 'p1', amount: 10 }, 'observer')
  const watch = () => handlePlazaTeam({ command: 'team-watch', room, revision: 0 }, 'observer') as TeamRoomView
  const initial = watch()
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 1, aiSettlements: 0 })
  drain()
  for (let batch = 0; batch < 240 && releaseMatchStatus().aiMatches; batch++) advance(0)
  const finished = watch()
  expect(finished.serverTime).toBe(initial.serverTime)
  expect(finished.game).toMatchObject({ phase: 'ended', teamBattle: true })
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 0, aiSettlements: 1 })
  expect(hasUnsettledMatches()).toBe(true)
  canSave = true
  advance(0)
  advance(0)
  expect(payouts).toHaveLength(1)
  expect(hasUnsettledMatches()).toBe(false)
}, 35_000)

it('操作回包丢失时按同一编号重试，追上最新局面且只结算一次', () => {
  const { handle } = setup()
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  const request = { command: 'act', ticket: p1, revision: 1, actionId: 'a'.repeat(32), action: { type: 'REDRAW_OPENING' } } as const
  expect(handle(request, 'a')).toMatchObject({ acceptedAction: request.actionId, revision: 2 })
  handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b')
  expect(handle({ ...request, catchUp: true }, 'a')).toMatchObject({ acceptedAction: request.actionId,
    revision: 3, frame: { revision: 3, steps: [] } })
  expect(() => handle({ ...request, actionId: 'b'.repeat(32) }, 'a')).toThrow()
  expect(handle({ command: 'poll', ticket: p1, revision: 1, catchUp: true }, 'a')).toMatchObject({
    frame: { revision: 3, steps: [] },
  })
})

it.each(['casual', 'ranked', 'plaza', 'activity'] as const)('卡牌统计在 %s 结算时按模式准确记录双方', mode => {
  const onCardStatistics = vi.fn()
  const onMatchStatistics = vi.fn()
  const { handle } = setup({ onCardStatistics, onMatchStatistics, activity: { open: true, title: '活动', rule: 'expanded' } })
  const { p1, p2 } = mode === 'plaza' ? startPlaza(handle) : (() => {
    handle({ command: 'enqueue', mode, identity: identities[0] }, 'a')
    const p2 = (handle({ command: 'enqueue', mode, identity: identities[1] }, 'b') as MatchQueueView).ticket!
    const p1 = (handle({ command: 'queue-status', mode }, 'a') as MatchQueueView).ticket!
    return { p1, p2 }
  })()
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b')
  handle({ command: 'act', ticket: p2, revision: 3, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  expect(onMatchStatistics).toHaveBeenCalledTimes(1)
  expect(onMatchStatistics).toHaveBeenCalledWith({
    mode: mode === 'plaza' ? 'plaza-classic' : mode, type: 'pvp', round: 1, surrendered: true, healthGap: 0,
    winnerHealth: mode === 'activity' ? 60 : 40, humanWon: undefined, limitDraw: undefined,
    combat: { wakeups: 0, effectiveHealing: 0, effectiveDamage: 0, kills: 0, deckOutDeaths: 0 },
  })
  expect(onCardStatistics).toHaveBeenCalledExactlyOnceWith(mode + '-human', { seats: [
    { won: true, included: [...new Set([...identities[0].deck.units, ...identities[0].deck.cards])], played: [] },
    { won: false, included: [...new Set([...identities[1].deck.units, ...identities[1].deck.cards])], played: [] },
  ] })
})

it('活动交换后原房间凭证保持有效，行动、私有视角、回放和结算跟随当前控制权', () => {
  const { handle, activeMatch, watchFriend } = setup({
    seed: () => activitySwapSeed,
    activity: { open: true, title: '移形换位', rule: 'controlSwap' },
    onFinish: (_code, state, accounts) => {
      expect(state.winner).toBe('p1')
      expect(accounts).toEqual({ p1: 'b', p2: 'a' })
      return { matchGold: { p1: 19, p2: 7 } }
    },
  })
  handle({ command: 'enqueue', mode: 'activity', identity: { ...identities[0], skin: 'Steven' } }, 'a')
  handle({ command: 'enqueue', mode: 'activity', identity: { ...identities[1], skin: 'Daniel' } }, 'b')
  const tickets = { a: activeMatch('a')!.ticket, b: activeMatch('b')!.ticket }
  const opening = watchFriend('observer', 'a', tickets.a.room, -1).frame!.spectatorOpening!
  expect(opening.p1?.groups.every(group => group.size === 3 && group.cards?.length === 3)).toBe(true)
  expect(opening.p2?.groups).toEqual([{ size: 3 }, { size: 3 }, { size: 3 }])
  type Account = keyof typeof tickets
  let revision = 1
  function request(account: Account, command: 'ready' | 'poll' | 'act', action?: Action, after = revision) {
    const args = { ticket: tickets[account], revision: after }
    const result = handle(command === 'act' ? { command, ...args, action: action! } : { command, ...args }, account) as RoomView
    revision = result.revision
    return result
  }
  request('a', 'act', { type: 'KEEP_OPENING' })
  request('b', 'act', { type: 'KEEP_OPENING' })
  request('a', 'ready')
  let next: Account = 'a'
  for (let turn = 1; turn <= 6; turn++) {
    request(next, 'ready')
    request(next, 'act', { type: 'END_TURN' })
    next = next === 'a' ? 'b' : 'a'
    if (turn < 6) request(next, 'ready')
  }
  const before = revision
  expect(watchFriend('observer', 'a', tickets.a.room, before - 1)).toMatchObject({ spectatorSeat: 'p1' })
  const swapped = request('a', 'ready')
  expect(swapped).toMatchObject({ skins: { p1: 'Steven', p2: 'Daniel' }, frame: { decision: 'p1', game: { round: 4, controlSwapped: true } } })
  const visible = (view: RoomView, side: PlayerId) => view.frame!.game.players[side].hand
    .every(card => !card.id.startsWith('hidden-'))
  expect(visible(swapped, 'p1')).toBe(false)
  expect(visible(swapped, 'p2')).toBe(true)
  const other = request('b', 'poll', undefined, before)
  expect(visible(other, 'p1')).toBe(true)
  expect(visible(other, 'p2')).toBe(false)
  expect(swapped.frame!.steps.flatMap(step => step.cues)).toContainEqual(expect.objectContaining({
    kind: 'dice', eventType: 'SYSTEM_ROLL_DICE', value: 6, swapsControl: true,
  }))
  expect(activeMatch('a')).toMatchObject({ ticket: tickets.a, turn: 'opponent-turn' })
  expect(activeMatch('b')).toMatchObject({ ticket: tickets.b, turn: 'your-turn' })
  const spectator = watchFriend('observer', 'a', tickets.a.room, before)
  expect(spectator).toMatchObject({ spectatorSeat: 'p2' })
  for (const view of [swapped, other, spectator]) {
    const transition = view.frame!.steps.filter(step => step.cues.some(cue => cue.eventType === 'SWAP_CONTROL'))
    expect(transition.map(step => [step.cues[0].kind, !!step.frame.controlSwapped])).toEqual([
      ['control-swap-darken', false], ['control-swap-reveal', true],
    ])
  }
  const transition = swapped.frame!.steps.filter(step => step.cues.some(cue => cue.eventType === 'SWAP_CONTROL'))
  expect(transition[0].frame.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(transition[1].frame.players.p1.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  const publicTransition = projectSpectatorSteps(transition, 'public')
  expect(publicTransition.flatMap(step => step.cues.map(cue => cue.kind))).toEqual(['control-swap-darken', 'control-swap-reveal'])
  expect(publicTransition.every(({ frame }) => Object.values(frame.players).every(player =>
    player.hand.every(card => card.id.startsWith('hidden-'))))).toBe(true)
  request('b', 'ready')
  expect(() => request('a', 'act', { type: 'END_TURN' })).toThrow('等待对方')
  expect(() => request('a', 'act', { type: 'SURRENDER', playerId: 'p1' })).toThrow('自己的投降')
  const unit = other.frame!.game.players.p1.units[0]
  expect(request('b', 'act', { type: 'ENTER', unitId: unit.id, lane: unit.lane }).frame?.game.players.p1.units[0].status).toBe('ALIVE')
  expect(request('a', 'act', { type: 'SURRENDER', playerId: 'p2' }).matchGold).toBe(7)
  expect(request('b', 'poll').matchGold).toBe(19)

  const replay = handle({ command: 'replay', ticket: tickets.a }, 'a') as MatchReplay
  expect(replay.frames[0].board.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(replay.frames.find(frame => frame.board.controlSwapped)?.board.players.p1.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(replay.frames.find(frame => frame.board.controlSwapped)?.board.players.p2.hand.every(card => !card.id.startsWith('hidden-'))).toBe(true)
})

const activitySwapSeed = Array.from({ length: 40 }, (_, index) => index + 1).find(seed => {
  const match = createOpeningMatch(battleCatalog, { p1: identities[0].deck, p2: identities[1].deck }, seed)
  return nextRandomState(match.randomState) >= 0x100000000 * 5 / 6
})!

it('活动人机交换后在新控制的牌手一侧继续行动', () => {
  const botActions: PlayerId[] = []
  const { handle, advance, activeMatch } = setup({
    activity: { open: true, title: '移形换位', rule: 'controlSwap' },
    executeAction: (state, catalog, action, handlers, observe, options) => {
      if (state.controlSwapped) botActions.push(state.active)
      const start = action.type === 'BEGIN_TURN' && state.turn === 1
        ? { ...state, round: 4, randomState: 1600 } : state
      return act(start, catalog, action, handlers, observe, options)
    },
  })
  const { ticket } = handle({ command: 'start-activity', identity: identities[0], opponent: identities[1] }, 'a') as MatchQueueView
  handle({ command: 'act', ticket: ticket!, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  advance(351)
  const { revision } = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'a') as RoomView
  const started = handle({ command: 'ready', ticket: ticket!, revision }, 'a') as RoomView
  expect(started.frame?.game).toMatchObject({ active: 'p1', controlSwapped: true })
  expect(activeMatch('a')?.turn).toBe('opponent-turn')
  handle({ command: 'ready', ticket: ticket!, revision: started.revision }, 'a')
  advance(351)
  expect(botActions).toEqual(['p1'])
})

it.each(queueModes)('队列 %s 锁定已找到的对局，5 秒后才进入起手或禁选', mode => {
  const { handle, advance, activeMatch, activeQueue, friendMatch } = setup({
    matchIntroDuration: matchIntroMs, onlineConnections: true,
    activity: { open: true, title: '测试活动', rule: 'expanded' },
    readQueueStats: (account, statsMode) => {
      expect(statsMode).toBe(mode)
      return account === 'a' ? { rank: 3, winRate: 7200, avatarSkin: 'Steven', title: 'super-lucky-star' }
        : { rank: 5, winRate: 6675, avatarSkin: 'Lisa' }
    },
  })
  handle({ command: 'enqueue', mode, identity: { ...identities[0], skin: 'Lisa' } }, 'a')
  handle({ command: 'enqueue', mode, identity: { ...identities[1], skin: 'Daniel' } }, 'b')
  const ticket = activeMatch('a')!.ticket
  const other = activeMatch('b')!.ticket
  const intro = (account: string, ticket: RoomTicket) => handle({ command: 'present', ticket, revision: -1 }, account) as RoomView
  expect(intro('a', ticket)).toMatchObject({ matchIntro: { source: 'queue', mode, deadline: 6000, serverTime: 1000, first: true,
    self: { name: 'Alpha', skin: 'Steven', title: 'super-lucky-star' }, opponent: { name: 'Beta', skin: 'Lisa', rank: 5, winRate: 6675 } } })
  expect(intro('b', other).matchIntro).toMatchObject({ first: false, self: { name: 'Beta', skin: 'Lisa' },
    opponent: { name: 'Alpha', skin: 'Steven', rank: 3, winRate: 7200, title: 'super-lucky-star' } })
  expect(intro('a', ticket).frame).toBeUndefined()
  expect(intro('a', ticket).draft).toBeUndefined()
  expect(friendMatch('watcher', 'a')).toBeUndefined()
  expect(activeQueue('a')).toBeUndefined()
  expect(handle({ command: 'dequeue', mode }, 'a')).toMatchObject({ ticket, matchIntro: { first: true } })
  expect(() => handle({ command: 'act', ticket, revision: 0, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a'))
    .toThrow('已找到对局')
  advance(4999)
  expect(activeMatch('a')).toMatchObject({ ticket, queueMatched: true, matchIntro: { serverTime: 5999 } })
  advance(1)
  const opened = intro('a', ticket)
  expect(opened.matchIntro).toBeUndefined()
  expect(opened.titles?.[ticket.seat]).toBe('super-lucky-star')
  if (mode === 'arena') expect(opened.draft).toBeDefined()
  else expect(opened).toMatchObject({ frame: { game: { active: ticket.seat, opening: { playerId: ticket.seat } } },
    remainingMs: defaultTurnTimes.first * 1000 })
  expect(activeMatch('a')).toMatchObject({ ticket, queueMatched: true })
})

it('队列补位 AI 在对局预览中显示独立头像和战绩占位', () => {
  const { handle, activeMatch, advance } = setup({ matchIntroDuration: matchIntroMs })
  handle({ command: 'enqueue', identity: identities[0], allowComputer: true }, 'a')
  advance(casualComputerWaitMs)
  expect(activeMatch('a')?.matchIntro?.opponent).toMatchObject({ computer: true, name: expect.stringMatching(/（AI）$/),
    skin: expect.any(String), rank: null, winRate: null })
})

it('只把抽样命中的随机匹配 AI 结算写入联机经验，并能在重启后载入', () => {
  const botDeck = defaultExampleDecks[0]
  let changes = 0
  const options: Partial<Parameters<typeof createRoomService>[0]> = {
    plazaExamples: [botDeck],
    activity: { open: true, title: '测试', rule: 'expanded' },
    seed: () => 1,
    sampleAiExperience: () => true,
    onAiExperienceChanged: () => { changes++ },
    executeAction: (...args) => {
      const result = act(...args)
      return result.ok && args[2].type === 'KEEP_OPENING' && args[5]?.openingSeat === 'p1' ? {
        ...result, state: { ...result.state, phase: 'ended', winner: 'p2' },
      } : result
    },
  }
  function finish(mode: 'match' | 'manual' | 'surrender', sampled: boolean) {
    const service = setup({ ...options, sampleAiExperience: () => sampled })
    const { handle, advance, activeMatch } = service
    if (mode === 'manual') {
      handle({ command: 'start-activity', identity: identities[1], opponent: identities[0] }, 'a')
    } else {
      handle({ command: 'enqueue', mode: 'casual', identity: identities[1], allowComputer: true }, 'a')
      advance(casualComputerWaitMs)
    }
    const ticket = activeMatch('a')!.ticket
    const { revision } = handle({ command: 'poll', ticket, revision: -1 }, 'a') as RoomView
    handle({ command: 'act', ticket, revision, action: mode === 'surrender'
      ? { type: 'SURRENDER', playerId: ticket.seat } : { type: 'KEEP_OPENING' } }, 'a')
    return service.aiExperienceSnapshot()
  }
  const snapshot = finish('match', true)
  expect(snapshot.profiles).toEqual([[aiDeckSignature(botDeck), expect.objectContaining({ games: 1, points: 1 })]])
  expect(setup({ ...options, liveAiExperience: snapshot }).aiExperienceSnapshot()).toEqual(snapshot)
  expect(finish('match', false).profiles).toEqual([])
  expect(finish('surrender', true).profiles).toEqual([])
  expect(finish('manual', true).profiles).toEqual([])
  expect(changes).toBe(1)
})

it.each([[1, 'p1'], [2, 'p2']] as const)('匹配补位和活动人机按随机值 %i 分配先手', (seed, firstSeat) => {
  const activity = { open: true, title: '测试活动', rule: 'expanded' } as const
  const { handle, activeMatch, advance } = setup({ seed: () => seed, matchIntroDuration: matchIntroMs, activity })
  handle({ command: 'enqueue', identity: identities[0], allowComputer: true }, 'a')
  advance(casualComputerWaitMs)
  const match = activeMatch('a')!
  expect(match.matchIntro?.first).toBe(firstSeat === match.ticket.seat)
  advance(matchIntroMs)
  expect(handle({ command: 'present', ticket: match.ticket, revision: -1 }, 'a')).toMatchObject({
    frame: { game: { active: firstSeat, opening: { playerId: firstSeat } } },
  })
  const { ticket } = handle({ command: 'start-activity', identity: identities[0], opponent: identities[1] }, 'b') as MatchQueueView
  expect(handle({ command: 'present', ticket: ticket!, revision: -1 }, 'b')).toMatchObject({
    frame: { game: { active: firstSeat, opening: { playerId: firstSeat } } },
  })
})

it.each(['first', 'second'] as const)('联机训练采用玩家选择的固定 %s', turnOrder => {
  const { handle } = setup()
  const { ticket } = handle({ command: 'start-ai', identity: identities[0], opponent: identities[1], turnOrder }, 'a') as MatchQueueView
  const firstSeat = turnOrder === 'first' ? 'p1' : 'p2'
  expect(handle({ command: 'present', ticket: ticket!, revision: -1 }, 'a')).toMatchObject({
    frame: { game: { active: firstSeat, opening: { playerId: firstSeat } } },
  })
})

it('在已找到对局时断线，宽限期内仍能回到同一场队列对局', () => {
  const { handle, activeMatch, advance, playerSeen } = setup({ matchIntroDuration: matchIntroMs, onlineConnections: true })
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  handle({ command: 'enqueue', identity: identities[1] }, 'b')
  const ticket = activeMatch('a')!.ticket
  advance(matchIntroMs)
  playerSeen('b')
  advance(7500)
  expect(activeMatch('a')).toMatchObject({ ticket, queueMatched: true })
  expect(handle({ command: 'poll', ticket, revision: -1 }, 'a')).toMatchObject({ disconnect: { seats: ['p1'] } })
  playerSeen('a')
  const restored = handle({ command: 'present', ticket, revision: -1 }, 'a') as RoomView
  expect(restored.disconnect).toBeUndefined()
  expect(restored.frame?.game.opening).toBeDefined()
})
it.each([[0, 0], [0, 1], [1, 0]])('匹配允许人机时独立随机抽取示例套牌 %i 和皮肤 %i', (deckRoll, skinRoll) => {
  const examples = defaultExampleDecks.slice(0, 2)
  let settled = 0
  const onMatchStatistics = vi.fn()
  const rolls = [deckRoll, skinRoll]
  const { handle, advance, activeQueue, activeMatch } = setup({ seed: () => rolls.shift() ?? 123, plazaExamples: examples, onMatchStatistics,
    onFinish: (_code, game, accounts, _start, _end, tierSum, mode, ratings, computer, rewardMode) => {
      expect(accounts).toEqual({ p1: 'learner', p2: undefined })
      expect(game.players.p2.units.map(unit => unit.definitionId)).toEqual(examples[deckRoll].units)
      expect({ tierSum, mode, ratings, computer, rewardMode }).toEqual({
        tierSum: 4, mode: 'casual', ratings: undefined, computer: true, rewardMode: 'casual',
      })
      settled++
      return true
    } })
  expect(handle({ command: 'enqueue', mode: 'casual', identity: identities[1], allowComputer: true }, 'learner'))
    .toMatchObject({ queued: true, queue: { mode: 'casual', allowComputer: true } })
  advance(casualComputerWaitMs - 1)
  expect(activeQueue('learner')).toMatchObject({ allowComputer: true })
  expect(activeMatch('learner')).toBeUndefined()
  advance(1)
  expect(activeQueue('learner')).toBeUndefined()
  const status = handle({ command: 'queue-status', mode: 'casual' }, 'learner') as MatchQueueView
  expect(status).toMatchObject({ queued: false, count: 0 })
  const ticket = status.ticket!
  const view = handle({ command: 'poll', ticket, revision: -1 }, 'learner') as RoomView
  expect(view).toMatchObject({ mode: 'casual', computer: true })
  expect(view.names.p2).toMatch(/（AI）$/)
  expect(view.skins.p2).toBe(['Steven', 'Daniel'][skinRoll])
  handle({ command: 'act', ticket, revision: view.revision, action: { type: 'SURRENDER', playerId: ticket.seat } }, 'learner')
  advance(250)
  expect(settled).toBe(1)
  expect(onMatchStatistics).toHaveBeenCalledExactlyOnceWith({
    mode: 'casual', type: 'pve', round: 1, surrendered: true, healthGap: 0, winnerHealth: 40, humanWon: false, limitDraw: undefined,
    combat: { wakeups: 0, effectiveHealing: 0, effectiveDamage: 0, kills: 0, deckOutDeaths: 0 },
  })
})

it('匹配补位优先真人，取消和排位均不会补人机', () => {
  const { handle, advance, activeMatch, activeQueue } = setup()
  handle({ command: 'enqueue', identity: identities[0], allowComputer: true }, 'a')
  advance(casualComputerWaitMs - 1)
  const { ticket } = handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView
  advance(1)
  expect(handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'b')).toMatchObject({ computer: false, mode: 'casual' })
  expect(activeMatch('a')?.ticket.room).toBe(ticket!.room)
  handle({ command: 'enqueue', identity: identities[0] }, 'opt-out')
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0], allowComputer: true }, 'ranked')
  advance(casualComputerWaitMs + 1)
  expect(activeQueue('opt-out')).toMatchObject({ mode: 'casual' })
  expect(activeQueue('ranked')?.allowComputer).toBeUndefined()
  expect(activeMatch('opt-out')).toBeUndefined()
  expect(activeMatch('ranked')).toBeUndefined()
  handle({ command: 'dequeue' }, 'opt-out')
  handle({ command: 'enqueue', identity: identities[0], allowComputer: true }, 'cancelled')
  handle({ command: 'dequeue' }, 'cancelled')
  advance(casualComputerWaitMs + 1)
  expect(activeMatch('cancelled')).toBeUndefined()
})

it('匹配人机补位遵守容量限制，禁用牌的示例套牌不会被选择', () => {
  let pressure = true
  let settled = false
  const examples = defaultExampleDecks.slice(0, 2)
  const blocked = examples[0].cards.find(card => !examples[1].cards.includes(card))!
  const { handle, advance, activeQueue, activeMatch } = setup({
    seed: () => 0, plazaExamples: examples, plazaRestrictions: { cards: [blocked], skins: [] }, serverPressure: () => pressure,
    onFinish: (_code, game) => {
      expect(game.players.p2.units.map(unit => unit.definitionId)).toEqual(examples[1].units)
      settled = true
      return true
    },
  })
  handle({ command: 'enqueue', identity: identities[1], allowComputer: true }, 'a')
  advance(casualComputerWaitMs)
  expect(activeQueue('a')).toBeDefined()
  pressure = false
  advance(250)
  const ticket = activeMatch('a')!.ticket
  const view = handle({ command: 'poll', ticket, revision: -1 }, 'a') as RoomView
  handle({ command: 'act', ticket, revision: view.revision, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  advance(250)
  expect(settled).toBe(true)
})

const faultDuringSurrender: typeof act = (state, catalog, action, ...options) => {
  if (action.type !== 'SURRENDER') return act(state, catalog, action, ...options)
  const partial = structuredClone(state)
  partial.players.p1.health = 17
  return { ok: false, state, error: '达到事件上限', incident: {
    partial, steps: 2001, limit: 2000, chain: '#2 DAMAGE/resolve/0',
  } }
}

it('排位事件链超限后采用故障场面、保留诊断、幂等补偿双方且不写正常结算', () => {
  const accounts: Record<string, AccountData> = { a: { rating: { ...emptyRating, points: 1200 } }, b: { rating: emptyRating } }
  const ratings = [accounts.a.rating, accounts.b.rating]
  let attempts = 0
  let report: EventChainReport | undefined
  const { handle, advance, activeMatch } = setup({
    executeAction: faultDuringSurrender,
    onFinish: () => { throw new Error('异常对局不能进入常规结算') },
    onAbort: (incident, names, compensation) => {
      report = incident
      expect(names).toEqual(['a', 'b'])
      expect(compensation).toBe(700)
      accounts.a = awardIncidentCompensation(accounts.a, incident.id, compensation, incident.time)
      if (++attempts === 1) return false
      accounts.b = awardIncidentCompensation(accounts.b, incident.id, compensation, incident.time)
      return true
    },
  })
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'a')
  const { ticket: p2 } = handle({ command: 'enqueue', mode: 'ranked', identity: identities[1] }, 'b') as MatchQueueView
  const { ticket: p1 } = handle({ command: 'queue-status', mode: 'ranked' }, 'a') as MatchQueueView
  handle({ command: 'act', ticket: p1!, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  const end = handle({ command: 'act', ticket: p2!, revision: 2, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b') as RoomView
  expect(end).toMatchObject({ incident: { compensation: 700, settled: true }, frame: {
    steps: [], game: { phase: 'ended', eventsHalted: true, winner: null, players: { p1: { health: 17 } } },
  } })
  expect(end.ratingResult).toBeUndefined()
  expect(end.fullReplay).toBeUndefined()
  expect(end.incident).not.toHaveProperty('report')
  expect(() => handle({ command: 'replay', ticket: p1! }, 'a')).toThrow('异常中止')
  expect(activeMatch('a')).toBeUndefined()
  advance(1000)
  expect(attempts).toBe(2)
  expect(report?.tape?.actions).toEqual([{ type: 'KEEP_OPENING' }])
  const replay = faultReplay(report!)
  expect(replayState(replay, 1).players.p1.health).toBe(17)
  expect(replayState(replay, 0).players.p1.health).not.toBe(17)
  for (const [index, name] of ['a', 'b'].entries()) {
    expect(accounts[name].rating).toEqual(ratings[index])
    expect(accounts[name].economy?.coins).toBe(700)
    expect(accountView(name, accounts[name]).incidentNotices).toHaveLength(1)
    const dismissed = dismissIncidentNotice(accounts[name], report!.id)
    expect(accountView(name, dismissed).incidentNotices).toEqual([])
    expect(awardIncidentCompensation(dismissed, report!.id, 700, report!.time)).toBe(dismissed)
  }
})

it('排位开局同时冻结双方积分，部分写入后重试也只结算一次，只回传自己的结算结果', () => {
  const rated = (points: number) => ({ ...emptyRating, points, highestPoints: points, placementMatches: 5 })
  const accounts: Record<string, AccountData> = { a: { rating: rated(1290) }, b: { rating: rated(2000) } }
  let attempts = 0
  const { handle, advance } = setup({
    readRating: name => accounts[name].rating!,
    onFinish: (code, game, seats, start, end, tierSum, mode, ratings) => {
      expect(ratings?.p1.points).toBe(1380)
      expect(ratings?.p2.points).toBe(2000)
      const id = 'online-' + code
      const p1 = seats.p1!, p2 = seats.p2!
      accounts[p1] = recordOnlineResult(accounts[p1], id, game.winner, 'p1', start, end, tierSum, undefined, mode, true, ratings)
      if (++attempts === 1) return false
      accounts[p2] = recordOnlineResult(accounts[p2], id, game.winner, 'p2', start, end, tierSum, undefined, mode, true, ratings)
      return { p1: accounts[p1].rating!.history[0], p2: accounts[p2].rating!.history[0], matchGold: {
        p1: accounts[p1].economy?.profile?.recent[0]?.goldAwarded,
        p2: accounts[p2].economy?.profile?.recent[0]?.goldAwarded,
      } }
    },
  })
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'a')
  accounts.a.rating = rated(1380)
  const p2 = (handle({ command: 'enqueue', mode: 'ranked', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status', mode: 'ranked' }, 'a') as MatchQueueView).ticket!
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b')
  handle({ command: 'act', ticket: p2, revision: 3, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  advance(100)
  const win = handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  const loss = handle({ command: 'poll', ticket: p2, revision: -1 }, 'b') as RoomView
  expect(win.ratingResult).toMatchObject({ change: 120, opponentRank: 5, after: { points: 1500 } })
  expect(loss.ratingResult).toMatchObject({ change: -115, opponentRank: 3, after: { points: 1885 } })
  expect(win.ratingResult?.time).toBe(loss.ratingResult?.time)
  expect(win.matchGold).toBe(accounts.a.economy?.coins)
  expect(loss.matchGold).toBe(accounts.b.economy?.coins)
  expect(win.matchGold).toBeGreaterThan(loss.matchGold!)
  expect(accountView('a', accounts.a).rating.history).toHaveLength(1)
  expect(accountView('b', accounts.b).rating.history).toHaveLength(1)
  expect(attempts).toBe(2)
})

it('传统禁选投降会向双方结算战绩，并且重试不会改写胜负或重复入账', () => {
  const accounts: Record<string, AccountData> = { a: {}, b: {} }
  let attempts = 0
  const { handle, advance, activeMatch, hasUnsettledMatches, matchLoad } = setup({
    onFinish: () => { throw new Error('尚未开始战斗') },
    onArenaDraftFinish: (code, result, seats, start, end) => {
      expect(result).toEqual({ winner: 'p1', forfeits: ['p2'], reason: 'surrender' })
      expect([start, end]).toEqual([1000, 3000])
      accounts.a = recordOnlineResult(accounts.a, code, result.winner, 'p1', start, end, 0, undefined, 'arena')
      if (++attempts === 1) return false
      accounts.b = recordOnlineResult(accounts.b, code, result.winner, 'p2', start, end, 0, undefined, 'arena')
      expect(seats).toEqual({ p1: 'a', p2: 'b' })
      return true
    },
  })
  handle({ command: 'enqueue', mode: 'arena', identity: identities[0] }, 'a')
  const { ticket: p2 } = handle({ command: 'enqueue', mode: 'arena', identity: identities[1] }, 'b') as MatchQueueView
  const p1 = activeMatch('a')!.ticket
  expect(() => handle({ command: 'act', ticket: p2!, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'b')).toThrow()
  handle({ command: 'away', ticket: p1, revision: -1 }, 'a')
  expect(activeMatch('a')?.ticket).toEqual(p1)
  advance(2000)
  const end = handle({ command: 'act', ticket: p2!, revision: -1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b') as RoomView
  expect(end.draftResult).toEqual({ winner: 'p1', forfeits: ['p2'], reason: 'surrender' })
  expect(end.draft).toBeUndefined()
  expect(end.frame).toBeUndefined()
  expect(end.settlingDraft).toBe(true)
  expect(end.matchGold).toBeUndefined()
  expect(matchLoad().active).toBe(0)
  expect(activeMatch('a')).toBeUndefined()
  expect(hasUnsettledMatches()).toBe(true)
  expect(handle({ command: 'act', ticket: p1, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a'))
    .toMatchObject({ draftResult: end.draftResult })
  advance(1000)
  advance(1000)
  expect(hasUnsettledMatches()).toBe(false)
  expect(attempts).toBe(2)
  const settled = handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  expect(settled.settlingDraft).toBeUndefined()
  expect(settled.matchGold).toBeUndefined()
  expect(accounts.a.economy?.profile?.byMode?.arena?.stats).toMatchObject({ played: 1, wins: 1 })
  expect(accounts.b.economy?.profile?.byMode?.arena?.stats).toMatchObject({ played: 1, losses: 1 })
})

it('传统禁选断线超时和投降共用结算，并在重连后保留结果', () => {
  const { handle, playerSeen, advance, activeMatch } = setup({ onlineConnections: true })
  handle({ command: 'enqueue', mode: 'arena', identity: identities[0] }, 'a')
  const { ticket: p2 } = handle({ command: 'enqueue', mode: 'arena', identity: identities[1] }, 'b') as MatchQueueView
  advance(10_000)
  playerSeen('b')
  advance(110_000)
  expect(activeMatch('b')).toBeUndefined()
  expect(handle({ command: 'poll', ticket: p2!, revision: -1 }, 'b')).toMatchObject({
    draftResult: { winner: 'p2', forfeits: ['p1'], reason: 'disconnect' },
  })
})

it('广场传送门开始的传统对局可以暂离禁选，原席继续并保留传送门位置', () => {
  const { handle, advance, activeMatch, playerSeen } = setup()
  const visitor = { name: 'Alpha', skin: defaultPlayerSkin }
  const plaza = () => handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView
  const entry = { x: defaultPlazaEntrances.arena.x, y: defaultPlazaEntrances.arena.y + .09 }
  plaza()
  expect(() => handle({ command: 'plaza-portal', mode: 'arena' }, 'a')).toThrow('传送门')
  handle({ command: 'plaza-move', point: entry }, 'a', [], visitor)
  advance(5000)
  handle({ command: 'plaza-portal', mode: 'arena' }, 'a', [], visitor)
  handle({ command: 'enqueue', mode: 'arena', identity: identities[0] }, 'a')
  const opponent = (handle({ command: 'enqueue', mode: 'arena', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const ticket = activeMatch('a')!.ticket
  expect(activeMatch('a')).toMatchObject({ returnToPlaza: true, turn: 'opening' })
  expect(activeMatch('b')?.returnToPlaza).toBeUndefined()
  expect(handle({ command: 'away', ticket, revision: -1 }, 'a')).toMatchObject({ returnToPlaza: true, drafting: true })
  advance(8000)
  playerSeen('a')
  advance(8000)
  const held = (handle({ command: 'plaza' }, 'viewer') as PlazaView).actors.find(actor => actor.name === visitor.name)
  expect(held?.motion.to).toEqual(entry)
  const backDuringDraft = plaza()
  const draftBody = backDuringDraft.actors.find(actor => actor.id === held?.id)!
  expect(backDuringDraft.actors.find(actor => actor.id === backDuringDraft.self)).toMatchObject({
    clone: true, motion: { to: draftBody.motion.to },
  })
  expect(draftBody.motion.to.x).toBeCloseTo(entry.x)
  expect(draftBody.motion.to.y).toBeCloseTo(entry.y)
  const present = handle({ command: 'present', ticket, revision: -1 }, 'a') as RoomView
  expect(present).toMatchObject({ returnToPlaza: true, drafting: true })
  expect(present.draft?.step).toBe(0)
  handle({ command: 'act', ticket: opponent, revision: -1, action: { type: 'SURRENDER', playerId: opponent.seat } }, 'b')
  advance(13000)
  const returned = plaza()
  expect(returned.actors.some(actor => actor.clone)).toBe(false)
  const point = returned.actors.find(actor => actor.id === returned.self)!.motion.to
  expect(point.x).toBeCloseTo(entry.x)
  expect(point.y).toBeCloseTo(entry.y)
})

it.each([0, 123])('传统人机可独立开放，玩家在任一座位都能与 AI 完成构筑并开战（种子 %i）', seed => {
  const request = { command: 'start-arena-ai' as const, identity: identities[0] }
  const closed = setup({ arenaAiOpen: false })
  expect(() => closed.handle(request, 'learner')).toThrow('尚未开放')
  expect(closed.handle({ command: 'enqueue', mode: 'arena', identity: identities[0] }, 'learner')).toMatchObject({ queued: true })

  const settled: string[] = []
  const onCardStatistics = vi.fn()
  const { handle, advance, activeMatch } = setup({ seed: () => seed, onCardStatistics,
    onFinish: (_code, state, accounts, _start, _end, _tierSum, mode, _rating, computer) => {
      expect(computer).toBe(true)
      expect(Object.values(accounts)).toContain('learner')
      for (const player of Object.values(state.players)) {
        const units = player.units.map(unit => unit.definitionId)
        const cards = [...player.hand, ...player.deck].map(card => card.definitionId)
        expect(deckErrors(battleCatalog, { units, cards })).toEqual([])
      }
      settled.push(mode)
      return true
    },
  })
  handle({ command: 'enqueue', mode: 'casual', identity: identities[0] }, 'learner')
  expect(() => handle(request, 'learner')).toThrow('队列')
  handle({ command: 'dequeue', mode: 'casual' }, 'learner')

  const ticket = (handle(request, 'learner') as MatchQueueView).ticket!
  const poll = () => handle({ command: 'poll', ticket, revision: -1 }, 'learner') as RoomView
  expect(activeMatch('learner')?.ticket).toEqual(ticket)
  expect(ticket.seat).toBe(seed ? 'p1' : 'p2')
  expect(poll().computerSeats).toEqual([ticket.seat === 'p1' ? 'p2' : 'p1'])
  expect(() => handle(request, 'learner')).toThrow('对局')
  const pollDraft = () => poll().draft!
  const move = (move: ArenaMove) => handle({ command: 'arena-move', ticket, move }, 'learner') as RoomView
  advance(3000)
  expect(pollDraft().step).toBe(0)
  for (const [step, [seat, kind]] of banPickOrder.entries()) {
    const draft = pollDraft()
    expect(draft).toMatchObject({ step, actor: seat, action: kind })
    expect(draft.deadline).toBeUndefined()
    if (seat !== ticket.seat) advance(650)
    else {
      if (step < 2) {
        advance(defaultTurnTimes.first * 1000 + 1)
        expect(pollDraft().step).toBe(step)
      }
      move({ kind, step, id: draft.pool.find(id => ![...draft.banned, ...draft.units.p1, ...draft.units.p2].includes(id))! })
    }
  }
  const drafted = pollDraft()
  expect(drafted).toMatchObject({ action: 'card', opponentCount: 0, cards: [] })
  expect(drafted.units.p1).toHaveLength(3)
  expect(drafted.units.p2).toHaveLength(3)
  for (let step = 0; step < 20; step++) {
    const draft = pollDraft()
    expect(draft).toMatchObject({ step, opponentCount: step })
    expect(draft.deadline).toBeUndefined()
    if (step === 19) {
      advance(defaultTurnTimes.first * 1000 + 1)
      expect(pollDraft()).toMatchObject({ step, opponentCount: 20 })
    }
    move({ kind: 'card', step, id: draft.offers[0] })
    advance(310)
  }
  const battle = poll()
  expect(battle.draft).toBeUndefined()
  expect(battle.computer).toBe(true)
  expect(battle.deadline).toBeUndefined()
  expect(battle.frame?.game.opening).toBeDefined()
  handle({ command: 'act', ticket, revision: battle.revision, action: { type: 'KEEP_OPENING' } }, 'learner')
  for (let step = 0; step < 3 && poll().frame?.game.opening; step++) advance(400)
  expect(poll().frame?.game.opening).toBeUndefined()
  handle({ command: 'act', ticket, revision: -1, action: { type: 'SURRENDER', playerId: ticket.seat } }, 'learner')
  advance(1000)
  expect(settled).toEqual(['arena'])
  expect(onCardStatistics).toHaveBeenCalledExactlyOnceWith('arena-ai', expect.objectContaining({ seats: expect.arrayContaining([
    expect.objectContaining({ included: expect.arrayContaining(drafted.units[ticket.seat]) }),
  ]) }))
})

it('传统模式从随机三包公开十六随从，遵守禁选顺序并给双方独立的私密构筑轮次', () => {
  const { handle, advance, watchFriend } = setup({ matchIntroDuration: matchIntroMs })
  const join = (account: string) => handle({ command: 'enqueue', mode: 'arena', identity: identities[0] }, account) as MatchQueueView
  join('a')
  const p2 = join('b').ticket!
  const p1 = (handle({ command: 'queue-status', mode: 'arena' }, 'a') as MatchQueueView).ticket!
  const tickets = { p1, p2 }
  const viewers = { p1: 'a', p2: 'b' }
  const poll = (ticket: RoomTicket) => handle({ command: 'poll', ticket, revision: -1 }, viewers[ticket.seat]) as RoomView
  const move = (ticket: RoomTicket, move: ArenaMove) =>
    handle({ command: 'arena-move', ticket, move }, viewers[ticket.seat]) as RoomView
  const intro = poll(p1).matchIntro
  expect(intro?.first).toBe(true)
  expect(poll(p2).matchIntro?.first).toBe(false)
  advance(matchIntroMs)
  const start = poll(p1)
  expect(start.draft?.packs).toHaveLength(3)
  expect(start.draft?.packs[0]).toBe('classic')
  const spectatorDraft = watchFriend('spectator', 'a', p1.room, -1)
  expect(spectatorDraft).toMatchObject({ mode: 'arena', spectatorVisibility: 'player', frame: undefined })
  expect(spectatorDraft).not.toHaveProperty('draft')
  expect(spectatorDraft.spectatorDraft).toEqual((['p1', 'p2'] as const).map(seat => ({ seat, name: start.names[seat], units: [] })))
  expect(new Set(start.draft?.pool).size).toBe(16)
  expect(() => move(p1, { kind: 'ban', step: 0, id: start.draft!.pool[0] })).toThrow('失效')
  advance(3000)
  for (const [step, [seat, kind]] of banPickOrder.entries()) {
    const draft = poll(tickets[seat]).draft!
    const totals = [1, 2, 2, 2, 2, 1, 1, 2, 2, 1]
    const completed = Number(step === 2 || step === 4 || step === 8)
    const expected = { actor: seat, action: kind, step, unitStep: { total: totals[step], completed } }
    expect(draft).toMatchObject(expected)
    expect(poll(tickets[seat === 'p1' ? 'p2' : 'p1']).draft).toMatchObject(expected)
    const id = draft.pool.find(id => ![...draft.banned, ...draft.units.p1, ...draft.units.p2].includes(id))!
    expect(() => move(tickets[seat === 'p1' ? 'p2' : 'p1'], { kind, step, id })).toThrow('失效')
    const updated = move(tickets[seat], { kind, step, id })
    const retried = move(tickets[seat], { kind, step, id })
    expect(retried.draft?.step).toBe(updated.draft?.step)
    expect(retried.draft?.banned).toEqual(updated.draft?.banned)
  }
  const draft = poll(p1).draft!
  expect(draft.banned).toHaveLength(4)
  expect(draft.units.p1).toHaveLength(3)
  expect(draft.units.p2).toHaveLength(3)
  const reversed = [...draft.units.p1].reverse()
  move(p1, { kind: 'order', units: reversed })
  expect(poll(p1).draft?.units.p1).toEqual(reversed)
  expect(poll(p2).draft?.units.p1).toEqual(draft.units.p1)
  expect(draft.deadline! - draft.serverTime).toBe(defaultTurnTimes.first * 1000)
  expect(draft.offers).toHaveLength(4)
  move(p1, { kind: 'card', id: draft.offers[0], step: 0 })
  const watching = watchFriend('spectator', 'a', p1.room, -1)
  expect(watching.draft).toBeUndefined()
  expect(watching.spectatorDraft).toEqual((['p1', 'p2'] as const).map(seat => ({ seat, name: start.names[seat], units: draft.units[seat] })))
  expect(poll(p2).draft).toMatchObject({ cards: [], opponentCount: 1 })
  expect(poll(p2).draft!.offers).toHaveLength(4)
  for (let turn = 0; turn < 20; turn++) advance(defaultTurnTimes.first * 1000)
  const battle = poll(p1)
  expect(battle.draft).toBeUndefined()
  expect(battle.frame?.game.opening).toBeDefined()
  expect(battle.deadline! - battle.serverTime).toBe(defaultTurnTimes.first * 1000)
  expect(battle.frame?.game.active).toBe('p1')
  expect(battle.frame?.game.opening?.playerId).toBe(intro?.first ? p1.seat : p2.seat)
  expect(battle.frame?.game.players.p1.units.map(unit => unit.definitionId)).toEqual(reversed)
  const watchedOpening = watchFriend('spectator', 'a', p1.room, -1).frame!
  expect(watchedOpening.game.players.p1.units.map(unit => unit.definitionId)).toEqual(reversed)
  expect(watchedOpening.game.players.p1.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(watchedOpening.spectatorOpening?.p1?.groups).toEqual([{ size: 3 }, { size: 3 }, { size: 3 }])
})

it('活动锁定时不能开局，开放的人机和玩家活动共用房间和特殊规则', () => {
  const identity = identities[0]
  const locked = setup()
  expect(() => locked.handle({ command: 'start-activity', identity, opponent: identities[1] }, 'a')).toThrow('尚未开放')
  expect(() => locked.handle({ command: 'enqueue', mode: 'activity', identity }, 'a')).toThrow('尚未开放')
  const config = { open: true, title: '测试活动', rule: 'expanded' as const }
  const settlements: (boolean | undefined)[] = []
  const { handle, watchFriend, advance } = setup({ activity: config,
    onFinish: (_code, _game, _seats, _start, _end, _tiers, mode, _ratings, computer) => {
      expect(mode).toBe('activity')
      settlements.push(computer)
      return true
    },
  })
  const ticket = (handle({ command: 'start-activity', identity, opponent: identities[1] }, 'a') as MatchQueueView).ticket!
  expect(handle({ command: 'poll', ticket, revision: -1 }, 'a')).toMatchObject({ mode: 'activity', computer: true,
    frame: { game: { activityRule: 'expanded', players: { p1: { health: 60 }, p2: { health: 60 } } } } })
  expect((handle({ command: 'poll', ticket, revision: 1 }, 'a') as RoomView).coachAdvice).toBeUndefined()
  expect((handle({ command: 'poll', ticket, revision: 1, coach: true }, 'a') as RoomView).coachAdvice?.[0])
    .toMatchObject({ action: { type: 'KEEP_OPENING' } })
  expect(handle({ command: 'enqueue', mode: 'activity', identity }, 'b')).toMatchObject({ queued: true, count: 1 })
  const match = (handle({ command: 'enqueue', mode: 'activity', identity: identities[1] }, 'c') as MatchQueueView).ticket!
  expect(handle({ command: 'poll', ticket: match, revision: -1 }, 'c')).toMatchObject({ mode: 'activity', computer: false })
  expect((handle({ command: 'poll', ticket: match, revision: 1, coach: true }, 'c') as RoomView).coachAdvice).toBeUndefined()
  expect(watchFriend('viewer', 'a', ticket.room, -1)).toMatchObject({ spectatorVisibility: 'player', spectatorSeat: 'p1' })
  expect(watchFriend('viewer', 'c', match.room, -1)).toMatchObject({ spectatorVisibility: 'player', spectatorSeat: 'p2' })
  handle({ command: 'act', ticket, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  handle({ command: 'act', ticket: match, revision: -1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'c')
  advance(0)
  expect(settlements).toEqual([true, false])
})

it.each(['casual', 'ranked'] as const)('结算后可以重新加入原来的 %s 队列', mode => {
  const { handle } = setup()
  const join = (account: string, identity = identities[0]) =>
    handle({ command: 'enqueue', mode, identity }, account) as MatchQueueView
  expect(join('a')).toMatchObject({ count: 1, queued: true })
  const first = join('b', identities[1]).ticket!
  const ended = handle({ command: 'act', ticket: first, revision: -1,
    action: { type: 'SURRENDER', playerId: first.seat } }, 'b') as RoomView
  expect(ended).toMatchObject({ mode, frame: { game: { phase: 'ended' } } })
  expect(join('b', identities[1])).toMatchObject({ count: 1, queued: true })
  const next = join('a').ticket!
  expect(next.room).not.toBe(first.room)
  expect(handle({ command: 'poll', ticket: next, revision: -1 }, 'a')).toMatchObject({ mode })
})

it('好友追踪先收到上一局结算，再按玩家身份进入下一场并遵守排位视角', () => {
  const { handle, followFriend } = setup()
  const join = (mode: 'casual' | 'ranked', account: string, identity = identities[0]) =>
    handle({ command: 'enqueue', mode, identity }, account) as MatchQueueView
  expect(followFriend('viewer', 'a', '', -1)).toEqual({ waiting: 'match' })
  join('casual', 'a')
  const first = join('casual', 'b', identities[1]).ticket!
  const playing = followFriend('viewer', 'a', first.room, -1)
  expect(playing).toMatchObject({ room: first.room, view: { spectatorSeat: 'p1', spectatorVisibility: 'player' } })
  if (!('view' in playing)) throw new Error('缺少观战画面')
  handle({ command: 'act', ticket: first, revision: -1,
    action: { type: 'SURRENDER', playerId: first.seat } }, 'b')
  join('ranked', 'c')
  const next = join('ranked', 'a').ticket!
  const finished = followFriend('viewer', 'a', first.room, playing.view.frame!.revision)
  expect(finished).toMatchObject({ room: first.room, view: { frame: { game: { phase: 'ended' } } } })
  if (!('view' in finished)) throw new Error('缺少上一局结算')
  const following = followFriend('viewer', 'a', first.room, finished.view.frame!.revision)
  expect(following).toMatchObject({ room: next.room, view: { spectatorSeat: 'p2', spectatorVisibility: 'public', frame: { revision: 1 } } })
  if (!('view' in following)) throw new Error('缺少下一局画面')
  expect(following.view.frame!.game.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(followFriend('c', 'a', next.room, -1)).toEqual({ waiting: 'match' })
})

it.each(['casual', 'ranked'] as const)('%s 等待时保留入队时间，对局已匹配时结束排队返回该对局', mode => {
  const { handle, advance, activeQueue } = setup()
  const join = (account: string) => handle({ command: 'enqueue', mode, identity: identities[0] }, account) as MatchQueueView
  expect(join('a')).toMatchObject({ queued: true, queue: { mode, joinedAt: 1000, serverTime: 1000 } })
  advance(4300)
  expect(activeQueue('a')).toEqual({ mode, joinedAt: 1000, serverTime: 5300 })
  expect(join('a').queue).toEqual(activeQueue('a'))
  expect(handle({ command: 'dequeue', mode }, 'a')).toMatchObject({ queued: false, count: 0 })
  expect(activeQueue('a')).toBeUndefined()
  expect(join('a').queue?.joinedAt).toBe(5300)
  const matched = join('b').ticket!
  expect(activeQueue('a')).toBeUndefined()
  expect(handle({ command: 'dequeue', mode }, 'a')).toMatchObject({ queued: false, ticket: { room: matched.room, seat: 'p1' } })
})

it('回合内查看共用计时，补足行动时间，超时随机选牌并在下回合重置', () => {
  const scope = 'classic-11'
  const deck = { ...sampleDeck, cards: Array.from({ length: 10 }, (_, index) => index === 9 ? scope :
    'classic-' + String(index + 1).padStart(2, '0')).flatMap(id => [id, id]) }
  const lists = { p1: deck, p2: deck }
  const opening = (value: number) => createOpeningMatch(battleCatalog, lists, value, { simultaneous: true })
  const seed = Array.from({ length: 2000 }, (_, index) => index + 1).find(value => {
    const { players } = opening(value)
    return players.p1.hand.some(card => card.definitionId === scope) &&
      players.p2.hand.filter(card => card.definitionId === scope).length === 2
  })
  expect(seed).toBeDefined()
  const { handle, advance, watchFriend } = setup({ seed: () => seed! })
  handle({ command: 'enqueue', identity: { ...identities[0], deck } }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: { ...identities[1], deck } }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  let revision = 1
  function send(seat: PlayerId, action?: Action) {
    const ticket = seat === 'p1' ? p1 : p2
    const view = handle(action ? { command: 'act', ticket, revision, action } : { command: 'ready', ticket, revision },
      seat === 'p1' ? 'a' : 'b') as RoomView
    revision = view.revision
    return view
  }
  function poll(seat: PlayerId) {
    const view = handle({ command: 'poll', ticket: seat === 'p1' ? p1 : p2, revision: -1 },
      seat === 'p1' ? 'a' : 'b') as RoomView
    revision = view.revision
    return view
  }
  const { players } = poll('p2').frame!.game
  const scopes = players.p2.hand.filter(card => card.definitionId === scope)
  const firstMs = defaultTurnTimes.first * 1000
  const viewMs = defaultTurnTimes.early * 1000

  send('p1', { type: 'KEEP_OPENING' })
  send('p2', { type: 'KEEP_OPENING' })
  send('p1')
  send('p1')
  send('p1', { type: 'END_TURN' })
  send('p2')
  send('p2')
  advance(viewMs - firstMs + 1000)
  const first = send('p2', { type: 'PLAY_CARD', cardId: scopes[0].id })
  expect(first).toMatchObject({ remainingMs: firstMs, inspectionClock: { remainingMs: viewMs, limitMs: viewMs } })
  expect(first.deadline).toBeUndefined()
  expect(poll('p1').inspectionClock).toBeUndefined()
  const watching = watchFriend('watch-b', 'b', p2.room, -1, true)
  expect(watching.frame?.game.pendingChoice).toEqual(first.frame!.game.pendingChoice)
  expect(watching.inspectionClock).toEqual(first.inspectionClock)
  const opponent = watchFriend('watch-a', 'a', p1.room, -1, true)
  expect(opponent.frame?.game.pendingChoice).toBeUndefined()
  expect(opponent.inspectionClock).toBeUndefined()
  send('p2')
  advance(5000)
  expect(watchFriend('watch-b', 'b', p2.room, watching.revision).inspectionClock?.remainingMs).toBe(viewMs - 5000)
  const firstOptions = first.frame!.game.pendingChoice!.options
  send('p2', { type: 'CHOOSE_OPTION', optionId: firstOptions[0].id })
  expect(send('p2').remainingMs).toBe(firstMs)
  expect(watchFriend('watch-b', 'b', p2.room, -1, true).frame!.game.pendingChoice).toBeUndefined()
  const second = send('p2', { type: 'PLAY_CARD', cardId: scopes[1].id })
  expect(second.inspectionClock?.remainingMs).toBe(viewMs - 5000)
  send('p2')
  advance(viewMs - 5001)
  expect(poll('p2').inspectionClock?.remainingMs).toBe(1)
  advance(1)
  const timedOut = poll('p2')
  const options = second.frame!.game.pendingChoice!.options
  expect(timedOut.frame?.game.pendingChoice).toBeUndefined()
  expect(timedOut.inspectionClock).toBeUndefined()
  expect(timedOut.frame?.game.players.p2.hand.some(card => options.some(option => option.id === card.id))).toBe(true)

  send('p2')
  send('p2', { type: 'END_TURN' })
  const next = send('p1')
  send('p1')
  const nextScope = next.frame!.game.players.p1.hand.find(card => card.definitionId === scope)!
  expect(send('p1', { type: 'PLAY_CARD', cardId: nextScope.id }).inspectionClock?.remainingMs).toBe(viewMs)
})

it('资产重组两层共用查看时间，第二层超时先选交换对象再自动结束', () => {
  const restructure = 'capital-15'
  const deck = { ...sampleDeck, cards: [...sampleDeck.cards.slice(0, -2), restructure, restructure] }
  const seed = Array.from({ length: 64 }, (_, index) => index + 1).find(seed =>
    createOpeningMatch(battleCatalog, { p1: deck, p2: deck }, seed, { simultaneous: true })
      .players.p2.hand.some(card => card.definitionId === restructure))!
  const { handle, advance } = setup({ seed: () => seed })
  handle({ command: 'enqueue', identity: { ...identities[0], deck } }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: { ...identities[1], deck } }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  let revision = 1
  function send(seat: PlayerId, action?: Action) {
    const ticket = seat === 'p1' ? p1 : p2
    const view = handle(action ? { command: 'act', ticket, revision, action } : { command: 'ready', ticket, revision },
      seat === 'p1' ? 'a' : 'b') as RoomView
    revision = view.revision
    return view
  }
  const poll = () => handle({ command: 'poll', ticket: p2, revision: -1 }, 'b') as RoomView
  const card = poll().frame!.game.players.p2.hand.find(card => card.definitionId === restructure)!
  const firstMs = defaultTurnTimes.first * 1000
  const viewMs = defaultTurnTimes.early * 1000

  send('p1', { type: 'KEEP_OPENING' })
  send('p2', { type: 'KEEP_OPENING' })
  send('p1')
  send('p1')
  send('p1', { type: 'END_TURN' })
  send('p2')
  send('p2')
  advance(viewMs - firstMs + 1000)
  expect(send('p2', { type: 'PLAY_CARD', cardId: card.id })).toMatchObject({
    remainingMs: firstMs, inspectionClock: { remainingMs: viewMs },
    frame: { game: { pendingChoice: { sharesInspectionClock: true } } },
  })
  send('p2')
  advance(5000)
  const second = send('p2', { type: 'CHOOSE_OPTION', optionId: 'ATTACK' })
  expect(second).toMatchObject({ remainingMs: firstMs, inspectionClock: { remainingMs: viewMs - 5000 } })
  expect(second.frame?.game.pendingChoice?.options.some(option => option.id === 'pass')).toBe(false)
  advance(4000)
  expect(send('p2').inspectionClock?.remainingMs).toBe(viewMs - 9000)

  const random = vi.spyOn(Math, 'random').mockReturnValue(0)
  try {
    advance(viewMs - 9000)
    const firstLayer = poll()
    expect(firstLayer.inspectionClock?.remainingMs).toBe(0)
    expect(firstLayer.frame?.game.pendingChoice?.options.some(option => option.id === 'pass')).toBe(true)
    expect(firstLayer.frame?.game.players.p2.burden).toMatchObject({ PLAY_CARD: 0, ATTACK: 1 })
    advance(0)
    const ended = poll()
    expect(ended.frame?.game.pendingChoice).toBeUndefined()
    expect(ended.inspectionClock).toBeUndefined()
    expect(ended.remainingMs).toBe(firstMs)
    expect(ended.frame?.game.players.p2.burden).toMatchObject({ PLAY_CARD: 0, ATTACK: 1 })
  } finally { random.mockRestore() }
})

it.each(['手动放弃', '超时放弃'] as const)('密文抉择保护私有信息，使用首回合时限并保留原回合时间（%s）', method => {
  const deck = { ...sampleDeck, cards: Array.from({ length: 10 }, (_, index) => index + 1)
    .map(id => id === 10 ? 'classic-13' : 'classic-' + String(id).padStart(2, '0')).flatMap(id => [id, id]) }
  const lists = { p1: deck, p2: deck }
  const seed = Array.from({ length: 64 }, (_, index) => index + 1).find(value => {
    const game = createOpeningMatch(battleCatalog, lists, value)
    return game.players.p1.hand.some(card => card.definitionId === 'classic-02') &&
      game.players.p2.hand.some(card => card.definitionId === 'classic-13')
  })!
  const { handle, advance } = setup({ seed: () => seed })
  handle({ command: 'enqueue', identity: { ...identities[0], deck } }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: { ...identities[1], deck } }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  const current = (ticket: typeof p1, account: string, revision: number) =>
    handle({ command: 'poll', ticket, revision: revision - 1 }, account) as RoomView
  const perform = (ticket: typeof p1, account: string, revision: number, action: Action) =>
    handle({ command: 'act', ticket, revision, action }, account) as RoomView
  const ready = (ticket: typeof p1, account: string, revision: number) =>
    handle({ command: 'ready', ticket, revision }, account) as RoomView
  const drone = current(p1, 'a', 1).frame!.game.players.p1.hand.find(card => card.definitionId === 'classic-02')!
  const cipher = current(p2, 'b', 1).frame!.game.players.p2.hand.find(card => card.definitionId === 'classic-13')!
  perform(p1, 'a', 1, { type: 'KEEP_OPENING' })
  let view = perform(p2, 'b', 2, { type: 'KEEP_OPENING' })
  view = ready(p1, 'a', view.revision)
  ready(p1, 'a', view.revision)
  view = perform(p1, 'a', view.revision, { type: 'END_TURN' })
  view = ready(p2, 'b', view.revision)
  ready(p2, 'b', view.revision)
  view = perform(p2, 'b', view.revision, { type: 'PLAY_CARD', cardId: cipher.id })
  ready(p2, 'b', view.revision)
  view = perform(p2, 'b', view.revision, { type: 'END_TURN' })
  view = ready(p1, 'a', view.revision)
  view = ready(p1, 'a', view.revision)

  const { revision, deadline } = view
  const mute = { type: 'SET_CIPHER_PROMPT', playerId: 'p2', cardId: cipher.id, ask: false } as const
  expect(() => perform(p1, 'a', revision, mute)).toThrow('己方')
  expect(perform(p2, 'b', revision, mute)).toMatchObject({ revision, deadline, mutedCipherIds: [cipher.id] })
  const projectedOpponent = current(p1, 'a', revision)
  expect(projectedOpponent.mutedCipherIds).toEqual([])
  expect(projectedOpponent.frame?.game.players.p2.mutedCipherIds).toBeUndefined()
  expect(perform(p2, 'b', revision, { ...mute, ask: true })).toMatchObject({ revision, deadline, mutedCipherIds: [] })

  advance(3000)
  const hit = perform(p1, 'a', revision, { type: 'PLAY_CARD', cardId: drone.id, targetId: 'p2' })
  expect(hit.frame).toMatchObject({ waitingForOpponentCipher: true, decision: 'p2' })
  expect(hit.frame?.game.pendingChoice).toBeUndefined()
  expect(hit.frame?.cipher).toBeUndefined()
  const chooser = current(p2, 'b', hit.revision)
  expect(chooser.frame?.waitingForOpponentCipher).toBeUndefined()
  expect(chooser.frame?.game.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  const firstTurnMs = defaultTurnTimes.first * 1000
  expect(hit).toMatchObject({ remainingMs: defaultTurnTimes.early * 1000 - 3000, cipherRemainingMs: firstTurnMs, deadline: undefined })
  expect(chooser.cipherRemainingMs).toBe(firstTurnMs)
  advance(4000)
  expect(current(p2, 'b', hit.revision).cipherRemainingMs).toBe(firstTurnMs)
  ready(p2, 'b', hit.revision)
  advance(firstTurnMs - 1)
  expect(current(p1, 'a', hit.revision)).toMatchObject({ cipherRemainingMs: 1, remainingMs: hit.remainingMs })
  let declined: RoomView
  if (method === '超时放弃') {
    advance(1)
    declined = current(p2, 'b', hit.revision + 1)
    expect(declined.frame?.game.players.p2.ciphers.some(card => card.id === cipher.id)).toBe(true)
  } else declined = perform(p2, 'b', hit.revision, { type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })
  expect(declined).toMatchObject({ revision: hit.revision + 1, remainingMs: hit.remainingMs })
  expect(declined.cipherRemainingMs).toBeUndefined()
  expect(current(p1, 'a', declined.revision).frame?.waitingForOpponentCipher).toBeUndefined()
})

it('联机挑战显示本关指定的对手头像，开场结束后才开放谜题操作', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 42)
  scene.firstSeat = 'p2'
  scene.players.p1.health = 29
  const { handle, advance, activeMatch } = setup({ matchIntroDuration: matchIntroMs,
    challenges: [{ id: 'survive-1', title: '试炼', description: '', kind: 'survive', scene, damage: 39, opponentSkin: 'Lisa' }],
    readQueueStats: () => ({ rank: null, winRate: null, avatarSkin: 'Steven' }),
  })
  expect(handle({ command: 'challenges' }, 'player')).toMatchObject({
    levels: [{ startingHealth: 29, damage: 39 }],
  })
  const { ticket, matchIntro } = handle({ command: 'start-challenge', id: 'survive-1', name: '挑战者' }, 'player') as Required<MatchQueueView>
  expect(matchIntro).toMatchObject({
    source: 'challenge', kind: 'survive', title: '试炼', first: false,
    self: { skin: 'Steven' }, opponent: { skin: 'Lisa' }, deadline: 1000 + matchIntroMs,
  })
  expect(activeMatch('player')?.matchIntro).toEqual(matchIntro)
  const poll = () => handle({ command: 'poll', ticket, revision: -1 }, 'player') as RoomView
  advance(matchIntroMs - 1)
  expect(poll().frame).toBeUndefined()
  expect(() => handle({ command: 'act', ticket, revision: 0, action: { type: 'END_TURN' } }, 'player')).toThrow('等待入场')
  advance(1)
  expect(poll().matchIntro).toBeUndefined()
  expect(poll().frame?.game.puzzle?.goal).toBe('survive')
  expect(poll().frame?.game.players.p1.health).toBe(29)
})

it('联机玩家只能看到关卡介绍和私有视角，失败后在同一房间恢复原谜题', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 42)
  const { handle, advance, activeMatch, followFriend } = setup({ challenges: [{ id: 'lethal-1', title: '破阵', description: '', kind: 'lethal', scene }],
    onFinish: () => { throw new Error('挑战不计入战绩') } })
  expect(handle({ command: 'challenges' }, 'player')).toEqual({ pages: [{ id: 'main', title: '地图 1' }],
    levels: [{ id: 'lethal-1', title: '破阵', description: '', kind: 'lethal',
      blocked: false, locked: false, cleared: false, number: 1, pageId: 'main', position: { x: 10, y: 16 }, opponentSkin: 'Daniel' }] })
  const { ticket } = handle({ command: 'start-challenge', id: 'lethal-1', name: '挑战者' }, 'player') as Required<MatchQueueView>
  const first = handle({ command: 'present', ticket, revision: -1 }, 'player') as RoomView
  expect(followFriend('viewer', 'player', ticket.room, -1)).toMatchObject({ room: ticket.room,
    view: { frame: { game: { id: first.frame!.game.id } } } })
  expect(first).toMatchObject({ challenge: true, challengeId: 'lethal-1', computer: true, deadline: undefined })
  expect(first.frame?.game.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  handle({ command: 'ready', ticket, revision: first.revision }, 'player')
  handle({ command: 'away', ticket, revision: first.revision }, 'player')
  advance(3500)
  expect(activeMatch('player')).toMatchObject({ ticket, mode: 'challenge' })
  const resumed = handle({ command: 'present', ticket, revision: -1 }, 'player') as RoomView
  expect(resumed.challengeId).toBe('lethal-1')
  expect(resumed.frame?.game).toEqual(first.frame?.game)
  const handoff = handle({ command: 'act', ticket, revision: resumed.revision, action: { type: 'END_TURN' } }, 'player') as RoomView
  const failed = handle({ command: 'ready', ticket, revision: handoff.revision }, 'player') as RoomView
  expect(failed.frame?.game.puzzle?.result).toBe('failed')
  expect(followFriend('viewer', 'player', ticket.room, failed.revision - 1)).toMatchObject({ room: ticket.room,
    view: { frame: { game: { phase: 'ended', puzzle: { result: 'failed' } } } } })
  expect(failed.challengeId).toBe('lethal-1')
  expect(activeMatch('player')?.mode).toBe('challenge')
  advance(500)
  expect(() => handle({ command: 'reset-challenge', ticket, revision: failed.revision }, 'outsider')).toThrow('凭证')
  const reset = handle({ command: 'reset-challenge', ticket, revision: failed.revision }, 'player') as RoomView
  expect(reset.frame?.game.id).not.toBe(first.frame?.game.id)
  expect(reset.frame?.game.puzzle?.result).toBeUndefined()
  expect(reset.frame?.game.players).toEqual(first.frame?.game.players)
  expect(followFriend('viewer', 'player', ticket.room, failed.revision)).toMatchObject({ room: ticket.room,
    view: { frame: { game: { id: reset.frame!.game.id, phase: 'action' } } } })
  handle({ command: 'leave-challenge', ticket }, 'player')
  expect(activeMatch('player')).toBeUndefined()
  expect(followFriend('viewer', 'player', ticket.room, reset.revision)).toEqual({ waiting: 'match' })
})

it('挑战重置从零计算连续操作次数，即使关卡来自带计数的旧场面', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 42)
  scene.operationStreak = { playerId: 'p1', count: 39 }
  scene.operationLimitNotice = { playerId: 'p1', count: 39, sequence: 6 }
  scene.players.p1.hand = [{ id: 'reset-draw', definitionId: 'classic-01' }]
  const counts: (number | undefined)[] = []
  const { handle } = setup({ challenges: [{ id: 'limit-reset', title: '重置计数', kind: 'lethal', description: '', scene }],
    executeAction: (...args) => {
      const result = act(...args)
      if (result.ok && args[2].type === 'PLAY_CARD') counts.push(result.state.operationStreak?.count)
      return result
    } })
  const { ticket } = handle({ command: 'start-challenge', id: 'limit-reset', name: '挑战者' }, 'player') as Required<MatchQueueView>
  let view = handle({ command: 'present', ticket, revision: -1 }, 'player') as RoomView
  expect(view.frame?.game.operationLimitNotice).toBeUndefined()
  const readyAndDraw = (revision: number) => {
    handle({ command: 'ready', ticket, revision }, 'player')
    return handle({ command: 'act', ticket, revision, action: { type: 'PLAY_CARD', cardId: 'reset-draw' } }, 'player') as RoomView
  }
  view = readyAndDraw(view.revision)
  const reset = handle({ command: 'reset-challenge', ticket, revision: view.revision }, 'player') as RoomView
  expect(reset.frame?.game.operationLimitNotice).toBeUndefined()
  readyAndDraw(reset.revision)
  expect(counts).toEqual([1, 1])
})

it('按服务器记录为各账号解锁下一关，跳关和失败不会写入进度', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 42)
  scene.players.p2.health = 5
  scene.players.p1.hand = [{ id: 'challenge-drone', definitionId: 'classic-02' }]
  const progress = new Map<string, string[]>()
  const common = { description: '', kind: 'lethal', scene }
  const { handle, activeMatch } = setup({ challenges: [{ ...common, id: 'first', title: 'first', reward: { type: 'coins', amount: 150 } },
    { ...common, id: 'second', title: 'second', prerequisiteId: 'first' }, { ...common, id: 'third', title: 'third', prerequisiteId: 'second' }],
    onChallengeClear: (account, id, reward) => {
      const previous = progress.get(account) ?? []
      if (previous.includes(id)) return undefined
      progress.set(account, [...previous, id])
      return reward
    } })
  const handleFor = (account: string, request: Parameters<typeof handle>[0]) => handle(request, account, progress.get(account))
  const play = (account: string, id: string) => (handleFor(account, { command: 'start-challenge', name: account, id }) as Required<MatchQueueView>).ticket
  expect(handleFor('player', { command: 'challenges' })).toMatchObject({ levels: [{ id: 'first' }, { id: 'second', locked: true }] })
  expect(() => play('player', 'second')).toThrow('前置关卡「first」')
  const first = play('player', 'first')
  handleFor('player', { command: 'act', ticket: first, revision: 1, action: { type: 'SURRENDER', playerId: 'p1' } })
  expect(progress.has('player')).toBe(false)
  const reset = handleFor('player', { command: 'reset-challenge', ticket: first, revision: 2 }) as RoomView
  handleFor('player', { command: 'ready', ticket: first, revision: reset.revision })
  const won = handleFor('player', { command: 'act', ticket: first, revision: reset.revision,
    action: { type: 'PLAY_CARD', cardId: 'challenge-drone', targetId: 'p2' } }) as RoomView
  expect(won.frame?.game.puzzle?.result).toBe('passed')
  expect(won.frame?.challengeReward).toEqual({ type: 'coins', amount: 150 })
  expect(progress.get('player')).toEqual(['first'])
  expect(handleFor('player', { command: 'challenges' })).toMatchObject({ levels: [
    { id: 'first', cleared: true, locked: false }, { id: 'second', locked: false }, { id: 'third', locked: true },
  ] })
  expect(() => play('player', 'third')).toThrow('前置关卡「second」')
  expect(() => play('someone-else', 'second')).toThrow('前置关卡「first」')
  const retry = handleFor('player', { command: 'reset-challenge', ticket: first, revision: won.revision }) as RoomView
  expect(retry.frame?.challengeReward).toBeUndefined()
  handleFor('player', { command: 'ready', ticket: first, revision: retry.revision })
  const again = handleFor('player', { command: 'act', ticket: first, revision: retry.revision,
    action: { type: 'PLAY_CARD', cardId: 'challenge-drone', targetId: 'p2' } }) as RoomView
  expect(again.frame?.game.puzzle?.result).toBe('passed')
  expect(again.frame?.challengeReward).toBeUndefined()
  const second = play('player', 'second')
  expect(second.room).not.toBe(first.room)
  handleFor('player', { command: 'leave-challenge', ticket: first })
  expect(activeMatch('player')?.ticket).toEqual(second)
})

it('挑战结算以服务器行动时间累计新卡券，暂离期间不计时', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 42)
  scene.players.p2.health = 5
  scene.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  const settlements: unknown[] = []
  const { handle, advance } = setup({ challenges: [{ id: 'clock', title: 'clock', description: '', kind: 'lethal', scene }],
    onChallengePlay: (account, _attempt, playMs) => {
      settlements.push({ account, playMs })
      return true
    } })
  const { ticket } = handle({ command: 'start-challenge', name: 'player', id: 'clock' }, 'player') as Required<MatchQueueView>
  const request = { ticket, revision: 1 }
  handle({ ...request, command: 'ready' }, 'player')
  advance(5_000)
  handle({ ...request, command: 'away' }, 'player')
  advance(300_000)
  handle({ ...request, command: 'present' }, 'player')
  advance(9_000)
  handle({ ...request, command: 'act', action: { type: 'PLAY_CARD', cardId: 'drone', targetId: 'p2' } }, 'player')
  handle({ ...request, command: 'poll' }, 'player')
  expect(settlements).toEqual([{ account: 'player', playMs: 14_000 }])
})

it('联机教学复用固定起手和正式引擎，AI 能操作且结算不进入战绩', () => {
  const onTutorialComplete = vi.fn(() => true)
  const { handle, advance, activeMatch } = setup({ onTutorialComplete, readTutorialProgress: () => 4,
    onFinish: () => { throw new Error('教学不应发放对局奖励或登记战绩') } })
  const { ticket } = handle({ command: 'start-tutorial', name: '新牌手', stage: 5 }, 'student') as MatchQueueView
  const expected = createTutorialStage(5, true)
  const opening = handle({ command: 'present', ticket: ticket!, revision: -1 }, 'student') as RoomView
  expect(opening).toMatchObject({ tutorial: true, computer: true, names: { p1: '新牌手' }, deadline: undefined })
  expect(opening.frame?.game.players.p1.hand).toEqual(expected.players.p1.hand)
  expect(opening.frame?.tutorialAdvice?.[0]).toMatchObject({ action: { type: 'KEEP_OPENING' } })
  expect(opening.frame?.tutorialProgress).toEqual([])
  expect(activeMatch('student')?.mode).toBe('tutorial')
  expect(() => handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'student')).toThrow('当前')
  for (let i = 0; i < 6; i++) advance(400)
  const status = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'student') as RoomView
  expect(status.frame?.game.opening?.kept?.p2).toBe(true)
  const ready = handle({ command: 'act', ticket: ticket!, revision: status.revision, action: { type: 'KEEP_OPENING' } }, 'student') as RoomView
  expect(ready.frame?.game.opening).toBeUndefined()
  const playing = handle({ command: 'ready', ticket: ticket!, revision: ready.revision }, 'student') as RoomView
  expect(playing.frame?.tutorialAdvice?.length).toBeGreaterThan(0)
  expect(playing.frame?.tutorialProgress).toEqual(['opening'])
  handle({ command: 'act', ticket: ticket!, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'student')
  advance(500)
  expect(activeMatch('student')).toBeUndefined()
  expect(onTutorialComplete).not.toHaveBeenCalled()
  const retry = handle({ command: 'start-tutorial', name: '新牌手' }, 'student') as MatchQueueView
  expect(retry.ticket?.room).not.toBe(ticket?.room)
})

it('联机教学逐关解锁，完成第 5 关发首通金币和称号，进阶对战胜利发卡包', () => {
  let account = newOnlineAccount()
  let winner: 'p1' | 'p2' = 'p2'
  const balance = account.economy!.coins
  const claim = () => changeAccount(account, { command: 'claim-achievement', id: 'tutorial-complete' }).data
  const onTutorialComplete = vi.fn((_name: string, stage: TutorialStage) => {
    const result = recordOnlineTutorialCompletion(account, stage)
    account = result.data
    return { granted: result.granted }
  })
  const { handle, advance } = setup({
    onTutorialComplete, readTutorialProgress: () => account.economy?.tutorialStage,
    executeAction: (...args) => {
      const result = act(...args)
      return result.ok && args[2].type === 'KEEP_OPENING' && !result.state.opening
        ? { ...result, state: { ...result.state, phase: 'ended', winner } } : result
    },
  })
  expect(() => handle({ command: 'start-tutorial', name: '新牌手', stage: 2 }, 'student')).toThrow('前置教学')
  for (const stage of [1, 2, 3, 4] as const) {
    const { ticket } = handle({ command: 'start-tutorial', name: '新牌手', stage }, 'student') as MatchQueueView
    expect(ticket).toBeDefined()
    let view = handle({ command: 'present', ticket: ticket!, revision: -1 }, 'student') as RoomView
    expect(view).toMatchObject({ tutorialStage: stage, tutorialCleared: false, frame: { tutorialCursor: 0 } })
    for (let count = 0; count < 10 && !view.tutorialCleared; count++) {
      view = handle({ command: 'ready', ticket: ticket!, revision: view.revision }, 'student') as RoomView
      view = handle({ command: 'poll', ticket: ticket!, revision: -1, catchUp: true }, 'student') as RoomView
      if (view.tutorialCleared) break
      const { game, tutorialCursor } = view.frame!
      let step = tutorialCourseStep(stage, game, 0, tutorialCursor)
      while (step && !step.action) step = tutorialCourseStep(stage, game, step.index + 1, tutorialCursor)
      if (!step?.action) continue
      if (count === 0) {
        expect(() => handle({ command: 'act', ticket: ticket!, revision: view.revision,
          action: { type: 'ATTACK', unitId: 'p1-unit-2' } }, 'student')).toThrow('史蒂文提示')
      }
      view = handle({ command: 'act', ticket: ticket!, revision: view.revision, action: step.action }, 'student') as RoomView
    }
    expect(view.tutorialCleared).toBe(true)
    expect(account.economy?.tutorialStage).toBe(stage)
    expect(() => claim()).toThrow('尚未达成该成就')
  }
  const { ticket } = handle({ command: 'start-tutorial', name: '新牌手', stage: 5 }, 'student') as MatchQueueView
  expect(() => claim()).toThrow('尚未达成该成就')
  for (let i = 0; i < 6; i++) advance(400)
  const { revision } = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'student') as RoomView
  handle({ command: 'act', ticket: ticket!, revision, action: { type: 'KEEP_OPENING' } }, 'student')
  advance(500)
  expect(onTutorialComplete.mock.calls).toEqual([1, 2, 3, 4, 5].map(stage => ['student', stage]))
  expect(account.economy?.coins).toBe(balance + 50_000)
  expect((handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'student') as RoomView).tutorialReward)
    .toEqual({ type: 'coins', amount: 50_000 })
  account = claim()
  expect(account.economy?.coins).toBe(balance + 50_000)
  expect(account.economy?.unlockedTitles).toContain('newcomer')
  account = recordOnlineTutorialCompletion(account, 5).data
  expect(claim().economy?.coins).toBe(balance + 50_000)
  expect(() => handle({ command: 'start-tutorial', name: '新牌手', stage: 7 }, 'student')).toThrow('前置教学')
  const finishAdvanced = (stage: 6 | 7 | 8) => {
    const { ticket } = handle({ command: 'start-tutorial', name: '新牌手', stage }, 'student') as MatchQueueView
    for (let i = 0; i < 6; i++) advance(400)
    const first = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'student') as RoomView
    expect(first.tutorialStage).toBe(stage)
    handle({ command: 'act', ticket: ticket!, revision: first.revision, action: { type: 'KEEP_OPENING' } }, 'student')
    advance(500)
    return handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'student') as RoomView
  }
  expect(finishAdvanced(6).tutorialCleared).toBe(false)
  expect(account.economy?.tutorialStage).toBe(5)
  winner = 'p1'
  for (const [stage, id] of [[6, 'classic'], [7, 'yuepunk'], [8, 'knights']] as const) {
    const view = finishAdvanced(stage)
    expect(view.tutorialCleared).toBe(true)
    expect(view.tutorialReward).toMatchObject({ type: 'bundle', rewards: [{ type: 'coins', amount: 500 }, { type: 'pack', id }] })
  }
  expect(account.economy?.tutorialStage).toBe(8)
  expect(account.economy?.coins).toBe(balance + 51_500)
  expect(account.economy?.challengePackClaims).toHaveLength(3)
})

it('匹配与排位各自依入队顺序配对，并将模式传给战绩结算', () => {
  const modes: string[] = []
  const { handle, advance } = setup({ onFinish: (_code, _game, _seats, _start, _end, _tiers, mode) => { modes.push(mode); return true } })
  handle({ command: 'enqueue', mode: 'casual', identity: identities[0] }, 'casual1')
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'ranked1')
  expect(handle({ command: 'queue-status', mode: 'ranked' }, 'casual1')).toEqual({ count: 1, queued: false, ticket: undefined })
  expect(handle({ command: 'queue-status', mode: 'casual' }, 'casual1')).toMatchObject({ count: 1, queued: true })
  expect(() => handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'casual1')).toThrow('队列')
  for (const mode of ['casual', 'ranked'] as const) {
    const { ticket } = handle({ command: 'enqueue', mode, identity: identities[1] }, mode + '2') as MatchQueueView
    expect(ticket?.seat).toBe('p2')
    handle({ command: 'act', ticket: ticket!, revision: 1, action: { type: 'SURRENDER', playerId: 'p2' } }, mode + '2')
  }
  advance(0)
  expect(modes.toSorted()).toEqual(['casual', 'ranked'])
})

it('服务器操作人机对手，并等待玩家端确认战斗动画后推进机器回合', () => {
  const { handle, advance } = setup()
  const { ticket } = handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'human') as MatchQueueView
  const poll = (revision = -1) => handle({ command: 'poll', ticket: ticket!, revision }, 'human') as RoomView
  expect(poll()).toMatchObject({ computer: true, names: { p2: 'Beta' }, deadline: undefined })
  for (let i = 0; i < 6; i++) advance(400)
  advance(defaultTurnTimes.first * 1000)
  const opened = poll(0)
  expect(poll(opened.revision - 1).frame?.game.opening?.kept?.p1).toBeUndefined()
  const keep = handle({ command: 'act', ticket: ticket!, revision: opened.revision, action: { type: 'KEEP_OPENING' } }, 'human') as RoomView
  expect(keep.frame?.game.opening).toBeUndefined()
  const ack = (revision: number) => handle({ command: 'ready', ticket: ticket!, revision }, 'human') as RoomView
  let next = ack(keep.revision)
  next = ack(next.revision)
  expect(next.deadline).toBeUndefined()
  if (poll(next.revision - 1).frame?.decision === 'p1') {
    next = handle({ command: 'act', ticket: ticket!, revision: next.revision, action: { type: 'END_TURN' } }, 'human') as RoomView
    next = ack(next.revision)
  }
  expect(next.waitingForPlayback).toBe(true)
  const prompt = (revision: number) => handle({ command: 'poll', ticket: ticket!, revision, promptComputer: true }, 'human') as RoomView
  expect(prompt(next.revision).revision).toBe(next.revision)
  advance(900)
  expect(poll(next.revision).revision).toBe(next.revision)
  const resumed = ack(next.revision)
  expect(resumed.deadline).toBeUndefined()
  advance(400)
  expect(poll(resumed.revision).revision).toBeGreaterThan(resumed.revision)
})

it('点击空白处催促人机时，只推进当前版本的一个 AI 决策', () => {
  const { handle } = setup()
  const { ticket } = handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'human') as MatchQueueView
  const poll = (revision: number, promptComputer?: true) => handle({ command: 'poll', ticket: ticket!, revision, promptComputer }, 'human') as RoomView
  const opened = poll(-1)
  const first = poll(opened.revision, true)
  expect(first.revision).toBe(opened.revision + 1)
  expect(poll(opened.revision, true).revision).toBe(first.revision)
})

it.each(['ai', 'casual'] as const)('联机 %s 恢复战场按服务器记录结算，先前查看用尽也能作出选择', mode => {
  const { handle, advance } = setup({
    executeAction: (...args) => {
      const result = act(...args)
      if (result.ok && args[2].type === 'BEGIN_TURN' && result.state.turn === 1) {
        const player = result.state.players.p1
        player.units[0].definitionId = observedMerlinId
        player.units[0].status = 'ALIVE'
        player.energy = 8
        player.hand = [{ id: 'ball', definitionId: crystalBallId, phantom: true }, { id: 'sweep', definitionId: 'classic-03' },
          { id: 'scope', definitionId: 'classic-11' }]
        if (mode === 'casual') result.state.turn = 2
      }
      return result
    },
  })
  let ticket: RoomTicket | undefined
  let opponent: RoomTicket | undefined
  if (mode === 'ai') {
    ticket = (handle({ command: 'start-ai', identity: identities[0], opponent: identities[1], turnOrder: 'first' }, 'human') as MatchQueueView).ticket
    for (let i = 0; i < 6; i++) advance(400)
  } else {
    handle({ command: 'enqueue', identity: identities[0] }, 'human')
    opponent = (handle({ command: 'enqueue', identity: identities[1] }, 'opponent') as MatchQueueView).ticket
    ticket = (handle({ command: 'queue-status' }, 'human') as MatchQueueView).ticket
  }
  let view = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'human') as RoomView
  const send = (action: Action) => {
    view = handle({ command: 'act', ticket: ticket!, revision: view.revision, action }, 'human') as RoomView
    return view
  }
  const ready = () => { view = handle({ command: 'ready', ticket: ticket!, revision: view.revision }, 'human') as RoomView }
  send({ type: 'KEEP_OPENING' })
  if (opponent) {
    handle({ command: 'act', ticket: opponent, revision: view.revision, action: { type: 'KEEP_OPENING' } }, 'opponent')
    view = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'human') as RoomView
  }
  ready()
  ready()
  if (opponent) advance(defaultTurnTimes.early * 1000 - 8000)
  send({ type: 'PLAY_CARD', cardId: 'ball' })
  ready()
  const damaged = send({ type: 'PLAY_CARD', cardId: 'sweep' }).frame!.game
  expect(damaged.players.p1.health).toBe(37)
  expect(damaged.players.p2.health).toBe(37)
  ready()
  if (opponent) {
    expect(send({ type: 'PLAY_CARD', cardId: 'scope' }).inspectionClock?.remainingMs).toBeGreaterThan(0)
    ready()
    advance(defaultTurnTimes.early * 1000)
    view = handle({ command: 'poll', ticket: ticket!, revision: -1 }, 'human') as RoomView
    expect(view.frame?.game.pendingChoice).toBeUndefined()
    ready()
  }
  expect(send({ type: 'END_TURN' }).frame?.game.pendingChoice?.options.map(option => option.id))
    .toContain('rewind')
  expect(view.inspectionClock).toBeUndefined()
  ready()
  const frame = send({ type: 'CHOOSE_OPTION', optionId: 'rewind' }).frame!
  expect(frame.game.players.p1.health).toBe(40)
  expect(frame.game.players.p2.health).toBe(40)
  expect(frame.game.players.p1.hand.map(card => card.id)).toContain('sweep')
  expect(frame.game.players.p1.energy).toBe(8)
  expect(frame.game.players.p1.hand.map(card => card.id)).not.toContain('ball')
  expect(frame.game.pendingTurnStart).toBeUndefined()
  const steps = frame.steps.filter(step => step.cues.some(cue => cue.kind.startsWith('rewind-')))
  expect(steps.map(step => [step.cues[0].kind, step.frame.players.p1.health, step.frame.players.p2.health]))
    .toEqual([['rewind-obscure', 37, 37], ['rewind-clear', 40, 40]])
  if (opponent) {
    expect(steps[1].cues[0].value).toBe(8000)
    advance(900)
    const duringAnimation = handle({ command: 'poll', ticket: ticket!, revision: view.revision }, 'human') as RoomView
    expect(duringAnimation).toMatchObject({ waitingForPlayback: true, remainingMs: 23000 })
  }
  ready()
  expect(view).toMatchObject({ waitingForPlayback: false })
  if (opponent) expect(view.remainingMs).toBe(23000)
  expect(view.frame?.game ?? frame.game).toMatchObject({ active: 'p1', turn: damaged.turn })
  expect(send({ type: 'END_TURN' }).frame?.game.pendingChoice).toBeUndefined()
  if (opponent) view = handle({ command: 'ready', ticket: opponent, revision: view.revision }, 'opponent') as RoomView
  else ready()
  expect(view.frame?.game).toMatchObject({
    active: 'p2', pendingTurnStart: undefined, players: { p1: { health: 40 }, p2: { health: 40 } },
  })
})

it('人机对局暂离后连续推进 AI 整个回合，返回后恢复等待动画', () => {
  const { handle, advance, activeMatch } = setup()
  const { ticket } = handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'human') as MatchQueueView
  const send = (request: { command: 'poll' | 'ready' | 'away' | 'present'; revision: number }) =>
    handle({ ...request, ticket: ticket! }, 'human') as RoomView
  for (let i = 0; i < 6; i++) advance(400)
  let next = send({ command: 'poll', revision: -1 })
  next = handle({ command: 'act', ticket: ticket!, revision: next.revision, action: { type: 'KEEP_OPENING' } }, 'human') as RoomView
  if (next.frame?.decision === 'p1') {
    next = send({ command: 'ready', revision: next.revision })
    send({ command: 'ready', revision: next.revision })
    next = handle({ command: 'act', ticket: ticket!, revision: next.revision, action: { type: 'END_TURN' } }, 'human') as RoomView
  }
  expect(activeMatch('human')?.turn).toBe('opponent-turn')
  const initialRevision = next.revision
  send({ command: 'away', revision: -1 })
  for (let i = 0; i < 30; i++) advance(400)
  expect(activeMatch('human')?.turn).toBe('your-turn')
  next = send({ command: 'present', revision: -1 })
  expect(next.revision).toBeGreaterThan(initialRevision + 1)
  expect(next.deadline).toBeUndefined()
  next = handle({ command: 'act', ticket: ticket!, revision: next.revision, action: { type: 'END_TURN' } }, 'human') as RoomView
  advance(1000)
  expect(send({ command: 'poll', revision: next.revision }).revision).toBe(next.revision)
})

it('发布等待期间可以恢复人机，主动结束或离开过久的练习不会阻塞切换', () => {
  const { handle, drain, hasUnsettledMatches, advance } = setup({ onFinish: () => {
    throw new Error('结束练习不应登记胜负')
  } })
  const start = { command: 'start-ai' as const, identity: identities[0], opponent: identities[1] }
  const first = (handle(start, 'present') as MatchQueueView).ticket!
  const second = (handle(start, 'away') as MatchQueueView).ticket!
  drain()
  expect(handle({ command: 'ai-status' }, 'present')).toMatchObject({ ticket: first })
  expect(() => handle(start, 'other')).toThrow('等待已有对局结束')
  expect(() => handle({ command: 'leave-ai', ticket: first }, 'away')).toThrow('凭证')
  handle({ command: 'leave-ai', ticket: first }, 'present')
  expect(hasUnsettledMatches()).toBe(true)
  advance(89_000)
  expect(hasUnsettledMatches()).toBe(true)
  advance(1_000)
  expect(hasUnsettledMatches()).toBe(false)
  expect(() => handle({ command: 'poll', ticket: second, revision: 0 }, 'away')).toThrow('房间不存在')
})

function startPlaza(handle: ReturnType<typeof setup>['handle']) {
  handle({ command: 'sit', table: 1, seat: 'p1', name: 'Alpha' }, 'a')
  handle({ command: 'sit', table: 1, seat: 'p2', name: 'Beta' }, 'b')
  handle({ command: 'prepare', identity: identities[0] }, 'a')
  const p2 = (handle({ command: 'prepare', identity: identities[1] }, 'b') as PlazaView).own!.ticket!
  const p1 = (handle({ command: 'plaza' }, 'a') as PlazaView).own!.ticket!
  return { p1, p2 }
}

it.each((['classic', 'arena', 'activity'] as const).flatMap(mode => [1, 2].map(roll => ({ mode, roll }))))(
  '广场 $mode 桌随机值 $roll 决定先手，入场提示与实际开局一致', ({ mode, roll }) => {
  const plaza = { ...defaultPlazaLayout, tables: [{ id: 1, x: .5, y: .5, mode }] }
  const { handle, advance, activeMatch } = setup({ plaza, seed: () => roll, matchIntroDuration: matchIntroMs, onBet: () => {},
    activity: { open: true, title: '活动', rule: 'expanded' },
    readQueueStats: (account, mode) => {
      expect(mode).toBe('plaza')
      return { avatarSkin: account === 'a' ? 'Lisa' : 'Daniel', rank: 1, winRate: 5000 }
    },
  })
  const { p1, p2 } = startPlaza(handle)
  const poll = () => handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  const watch = () => handle({ command: 'watch', room: p1.room, revision: -1 }, 'viewer') as RoomView
  const first = roll === 1
  const firstSeat = first ? 'p1' : 'p2'
  expect(poll()).toMatchObject({ matchIntro: { source: 'plaza', first, self: { skin: 'Lisa' }, opponent: { skin: 'Daniel' } } })
  expect(poll().frame).toBeUndefined()
  expect(poll().draft).toBeUndefined()
  expect(activeMatch('b')).toMatchObject({ ticket: p2, matchIntro: { first: !first, source: 'plaza' } })
  expect(activeMatch('b')?.queueMatched).toBeUndefined()
  expect(() => watch()).toThrow('下注后')
  handle({ command: 'bet', room: p1.room, side: 'p2', amount: 10 }, 'viewer')
  expect(watch()).toMatchObject({ spectatorSeat: 'p2', matchIntro: { source: 'plaza', spectator: true, first: !first,
    self: { skin: 'Daniel' }, opponent: { skin: 'Lisa' } } })
  expect(watch().frame).toBeUndefined()
  advance(matchIntroMs - 1)
  expect(poll().matchIntro).toBeDefined()
  advance(1)
  expect(poll().matchIntro).toBeUndefined()
  if (mode === 'arena') {
    expect(poll().draft?.actor).toBe(firstSeat)
    advance(3000)
    for (let step = 0; step < 32 && poll().draft; step++) advance(defaultTurnTimes.first * 1000)
  }
  expect(poll().frame?.game.active).toBe(firstSeat)
  handle({ command: 'away', ticket: p1, revision: -1 }, 'a')
  expect(activeMatch('a')).toMatchObject({ ticket: p1, mode: 'plaza' })
  expect(handle({ command: 'present', ticket: p1, revision: -1 }, 'a')).toMatchObject({ frame: { game: { active: firstSeat } } })
})

it('广场传统桌先禁选，旁观者只获公开状态，禁选投降后退回本金并保留广场返回点', () => {
  const plaza = { ...defaultPlazaLayout, tables: [{ id: 1, x: .5, y: .5, mode: 'arena' as const }] }
  const paid: unknown[] = []
  const settlements: unknown[] = []
  const { handle, advance, plazaMode } = setup({ plaza, onBet: () => {},
    onPayout: (_account, notice) => { paid.push(notice); return true },
    onArenaDraftFinish: (_id, result, _seats, _start, _end, tiers, mode, computer, rewardMode) => {
      settlements.push({ result, tiers, mode, computer, rewardMode }); return true
    },
  })
  const { p1, p2 } = startPlaza(handle)
  expect(plazaMode('a')).toBe('arena')
  expect(handle({ command: 'poll', ticket: p1, revision: -1 }, 'a')).toMatchObject({ mode: 'plaza', draft: { action: 'ban', step: 0 } })
  const table = (handle({ command: 'plaza' }, 'viewer') as PlazaView).tables[0]
  expect(table).toMatchObject({ mode: 'arena', match: { round: 0, open: true } })
  expect(table.match?.players).toBeUndefined()
  handle({ command: 'bet', room: p1.room, side: 'p1', amount: 10 }, 'viewer')
  expect(handle({ command: 'watch', room: p1.room, revision: -1 }, 'viewer')).toMatchObject({ mode: 'plaza', plazaMode: 'arena', drafting: true })
  expect(handle({ command: 'watch', room: p1.room, revision: -1 }, 'viewer')).not.toHaveProperty('draft')
  handle({ command: 'act', ticket: p2, revision: -1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  advance(0)
  expect(paid).toEqual([{ room: p1.room, payout: 10, outcome: 'refund' }])
  expect(settlements).toEqual([{ result: { winner: 'p1', forfeits: ['p2'], reason: 'surrender' },
    tiers: 4, mode: 'plaza', computer: false, rewardMode: 'plazaArena' }])
  expect(handle({ command: 'plaza' }, 'a', [], { name: 'Alpha', skin: defaultPlayerSkin })).toMatchObject({ returnedToTable: 1 })
})

it('广场活动桌不开启时不能入座，开启后按座位分发示例套牌和当前活动规则', () => {
  const plaza = { ...defaultPlazaLayout, tables: [{ id: 1, x: .5, y: .5, mode: 'activity' as const }] }
  const sit = { command: 'sit', table: 1, seat: 'p1', name: 'Alpha' } as const
  const closed = setup({ plaza })
  expect(() => closed.handle(sit, 'a')).toThrow('未开放')
  const records: unknown[] = []
  const onCardStatistics = vi.fn()
  const { handle, advance } = setup({ plaza, onCardStatistics, activity: { open: true, title: '示例活动', rule: 'expanded' },
    onFinish: (_id, game, _seats, _start, _end, _tiers, mode, _ratings, computer, rewardMode) => {
      records.push({ mode, computer, rewardMode, decks: Object.values(game.players).map(player => player.units.map(unit => unit.definitionId)) })
      return true
    },
  })
  const { p1, p2 } = startPlaza(handle)
  expect(handle({ command: 'poll', ticket: p1, revision: -1 }, 'a')).toMatchObject({ frame: {
    game: { activityRule: 'expanded', players: { p1: { health: 60 }, p2: { health: 60 } } },
  } })
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b')
  handle({ command: 'act', ticket: p1, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  advance(0)
  expect(records).toEqual([{ mode: 'plaza', computer: false, rewardMode: 'plazaActivity', decks: defaultExampleDecks.slice(0, 2).map(deck => deck.units) }])
  expect(onCardStatistics).toHaveBeenCalledExactlyOnceWith('plaza-activity-human', expect.objectContaining({ seats: expect.any(Array) }))
})

it.each(['arena', 'activity'] as const)('广场 %s 桌邀请人机后锁定换牌且按零金币模式结算', mode => {
  const examples = defaultExampleDecks.slice(0, 3).map((deck, index) => ({ ...deck, skin: ['Steven', 'Lisa', 'Daniel'][index] }))
  const plaza = { ...defaultPlazaLayout, tables: [{ id: 1, x: .5, y: .5, mode }] }
  const rewards: unknown[] = []
  const { handle, advance, activeMatch } = setup({ plaza, plazaExamples: examples, plazaRandom: () => .5,
    activity: { open: true, title: '示例活动', rule: 'expanded', opponentId: examples[2].id },
    onGuestDeckChange: () => { throw new Error('非经典桌不应收取换牌费') },
    onArenaDraftFinish: (_id, _result, _seats, _start, _end, _tiers, recordMode, computer) => {
      rewards.push([recordMode, computer]); return true
    },
    onFinish: (_id, state, _seats, _start, _end, _tiers, recordMode, _ratings, computer, rewardMode) => {
      expect(state.players.p2.units.map(unit => unit.definitionId)).toEqual(examples[1].units)
      expect(rewardMode).toBe('ai')
      rewards.push([recordMode, computer]); return true
    },
  })
  const visitor = { name: '桌主', skin: defaultPlayerSkin }
  const call = (request: Parameters<typeof handle>[0]) => handle(request, 'host', [], visitor) as PlazaView
  const guest = call({ command: 'plaza' }).actors.find(actor => actor.available)!
  call({ command: 'sit', table: 1, seat: 'p1', name: '桌主' })
  advance(5500)
  call({ command: 'plaza-invite', actorId: guest.id })
  expect(call({ command: 'plaza' }).tables[0].seats.p2).toMatchObject({ guestId: guest.id })
  expect(call({ command: 'plaza' }).tables[0].seats.p2).not.toHaveProperty('exampleDeckId')
  expect(() => call({ command: 'plaza-change-guest-deck', guestId: guest.id, deckId: examples[1].id })).toThrow('由模式决定')
  call({ command: 'prepare', identity: identities[0] })
  advance(9000)
  const ticket = activeMatch('host')!.ticket
  handle({ command: 'act', ticket, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'host')
  advance(0)
  expect(rewards).toEqual([['ai', true]])
})

it('广场事件链超限后原额退回两边下注，旁观者看不到故障报告和参赛补偿', () => {
  const refunds: unknown[] = []
  const { handle, advance } = setup({ executeAction: faultDuringSurrender, onAbort: () => true,
    onBet: () => {}, onPayout: (account, notice) => { refunds.push({ account, ...notice }); return true } })
  const { p1 } = startPlaza(handle)
  handle({ command: 'bet', room: p1.room, side: 'p1', amount: 10 }, 'viewer')
  handle({ command: 'bet', room: p1.room, side: 'p2', amount: 15 }, 'other')
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  const observer = handle({ command: 'watch', room: p1.room, revision: -1 }, 'viewer') as RoomView
  expect(observer.incident).toEqual({ settled: true })
  expect(observer.frame?.game.phase).toBe('ended')
  advance(1000)
  expect(refunds).toEqual([{ account: 'viewer', room: p1.room, payout: 10, outcome: 'refund' },
    { account: 'other', room: p1.room, payout: 15, outcome: 'refund' }])
})

it('匹配好友观战只显示主视角，一局只能选一方，场内对手无法观战', () => {
  const { handle, friendMatch, watchFriend } = setup()
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const right = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  expect(friendMatch('a', 'b')).toMatchObject({ opponent: true, room: right.room })
  expect(friendMatch('viewer', 'b')).toMatchObject({ opponent: false, room: right.room, seat: 'p2', mode: 'casual' })
  expect(() => watchFriend('a', 'b', right.room, -1)).toThrow('你参与')
  expect(() => watchFriend('viewer', 'unrelated', right.room, -1)).toThrow('无法观战')
  const initial = watchFriend('viewer', 'b', right.room, -1)
  expect(initial).toMatchObject({ spectatorVisibility: 'player', spectatorSeat: 'p2', frame: { revision: 1 } })
  expect(initial.frame?.game.players.p2.hand.every(card => !card.id.startsWith('hidden-'))).toBe(true)
  expect(initial.frame?.game.players.p1.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  expect(() => watchFriend('viewer', 'a', right.room, -1)).toThrow('已经选定主视角')
  handle({ command: 'act', ticket: right, revision: 1, action: { type: 'KEEP_OPENING' } }, 'b')
  expect(watchFriend('viewer', 'b', right.room, 1)).toMatchObject({ frame: { revision: 2 } })
})

it('排位好友观战的站边选择不会揭露任何一方的未公开信息', () => {
  const { handle, watchFriend } = setup()
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'a')
  const right = (handle({ command: 'enqueue', mode: 'ranked', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  for (const [friend, side] of [['a', 'p1'], ['b', 'p2']] as const) {
    const watched = watchFriend('viewer', friend, right.room, -1)
    expect(watched).toMatchObject({ spectatorVisibility: 'public', spectatorSeat: side })
    expect(Object.values(watched.frame!.game.players).every(player => player.hand.every(card => card.id.startsWith('hidden-')))).toBe(true)
  }
})

it('观战数据和动画按权限隐藏双方牌堆内容、未入场随从、手牌和密文', () => {
  const board = createOpeningMatch(battleCatalog, { p1: identities[0].deck, p2: identities[1].deck }, 321)
  board.players.p1.ciphers = [{ id: 'first-secret', definitionId: 'gods-10' }]
  board.players.p2.ciphers = [{ id: 'second-secret', definitionId: 'gods-12' }]
  const cue = (owner: PlayerId): Cue => {
    const source = board.players[owner].units[0].id
    return { kind: 'skill', eventId: 1, parentId: null, eventType: 'SKILL_EFFECT', order: 1,
      owner, source, targets: [source], label: owner + ' secret',
      display: { name: owner + ' secret', description: '', caption: '技能', glyph: '◇', tone: 'ember', unitStatus: 'NOT_DEPLOYED' } }
  }
  for (const audience of ['public', 'p2', 'full'] as const) {
    const visible = projectSpectatorGame(board, audience)
    const [step] = projectSpectatorSteps([{ frame: board, cues: [cue('p1'), cue('p2')] }], audience)
    for (const seat of ['p1', 'p2'] as const) {
      const known = audience === 'full' || audience === seat
      for (const players of [visible.players, step.frame.players]) {
        const player = players[seat]
        expect(player.hand[0].id === board.players[seat].hand[0].id).toBe(known)
        expect(player.ciphers[0].id === board.players[seat].ciphers[0].id).toBe(known)
        expect(player.units[0].definitionId === board.players[seat].units[0].definitionId).toBe(known)
        expect(player.deck.every(card => card.id.startsWith('hidden-'))).toBe(true)
      }
      expect(step.cues.some(record => record.label === seat + ' secret')).toBe(known)
    }
    expect(visible.randomState).toBe(0)
    expect(visible.opening).toBeUndefined()
  }
})

it('观战牌堆显示公开的债务和当前视角已知的衍生牌，动画帧同样隐藏位置', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 38)
  state.players.p1.hand = [{ id: 'bull', definitionId: 'capital-3' }]
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'bull' })
  if (!played.ok) throw Error(played.error)
  const board = played.state
  const p1 = board.players.p1
  const debt = p1.deck.find(card => card.definitionId === 'capital-20')!
  const secret = { id: 'private-blessing', definitionId: 'constellations-17.1', derived: true }
  board.players.p2.hand.push(secret)
  resolve(board, battleCatalog, [deckInsertion('p1', 'p2', secret, 'top', { playerId: 'p2', zone: 'hand' })])
  const publicDebt = { definitionId: 'capital-20', count: 1, uncertain: false }
  const privateBlessing = { definitionId: secret.definitionId, count: 1, uncertain: false }
  const expected = {
    public: { p1: [publicDebt], p2: [publicDebt] },
    p1: { p1: [publicDebt], p2: [] },
    p2: { p1: [], p2: [publicDebt, privateBlessing] },
    full: { p1: [publicDebt], p2: [publicDebt, privateBlessing] },
  }
  for (const audience of ['public', 'p1', 'p2', 'full'] as const) {
    const [step] = projectSpectatorSteps([{ frame: board, cues: [] }], audience)
    for (const player of [projectSpectatorGame(board, audience).players.p1, step.frame.players.p1]) {
      for (const viewer of ['p1', 'p2'] as const) {
        expect(knownDeckCards(player, viewer)).toEqual(expected[audience][viewer])
        expect(player.deckKnowledge?.[viewer]?.every(note => note.cardId === undefined) ?? true).toBe(true)
      }
      expect(player.deck.every(card => card.id.startsWith('hidden-'))).toBe(true)
    }
  }
  resolve(board, battleCatalog, [event('TRANSFORM_CARD', 'p1', 'p2', [debt.id], { fromDeck: true, definitionId: 'classic-01' })])
  const transformed = p1.deck.find(card => card.id === debt.id)
  resolve(board, battleCatalog, [event('CARD_DESTROY', 'p1', 'p1', [debt.id], { fromDeck: true, card: transformed })])
  expect(knownDeckCards(projectSpectatorGame(board, 'public').players.p1, 'p1'))
    .toEqual([{ ...publicDebt, uncertain: true }])
})

it('查看牌桌会步行到桌边，保留空席供随后主动选择', () => {
  const { handle, advance } = setup()
  const visitor = { name: '观众', skin: defaultPlayerSkin }
  const start = handle({ command: 'plaza' }, 'viewer', [], visitor) as PlazaView
  const table = start.tables[0]
  const walking = handle({ command: 'plaza-approach-table', table: table.id }, 'viewer', [], visitor) as PlazaView
  const actor = walking.actors.find(item => item.id === walking.self)!
  expect(actor.motion.from).toEqual(plazaSpawn)
  expect(actor.motion.to).toEqual(plazaTableApproach(table))
  expect(actor.motion.end).toBeGreaterThan(walking.serverTime)
  expect(walking.own).toBeUndefined()
  expect(walking.tables[0].seats).toEqual({})
  advance(actor.motion.end - walking.serverTime)
  const arrived = handle({ command: 'plaza' }, 'viewer', [], visitor) as PlazaView
  expect(arrived.serverTime).toBeGreaterThanOrEqual(actor.motion.end)
  expect(arrived.actors.find(item => item.id === arrived.self)?.motion.to).toEqual(actor.motion.to)
})

it('广场观战头像靠心跳留在桌边，断线过期后可恢复同一位置', () => {
  const { handle, advance, friendMatch, watchFriend, followFriend, renewPlazaWatch } = setup({ requirePlazaApproach: true, onBet: () => {} })
  const { p1 } = startPlaza(handle)
  const room = p1.room
  const visitor = { name: '观众', skin: defaultPlayerSkin }
  const getPlaza = (request: Parameters<typeof handle>[0]) => handle(request, 'viewer', [], visitor) as PlazaView
  getPlaza({ command: 'plaza' })
  expect(friendMatch('viewer', 'b')).toMatchObject({ room, table: 1, seat: 'p2', needsWager: true })
  expect(() => watchFriend('viewer', 'b', room, -1)).toThrow('前往广场')
  expect(followFriend('viewer', 'b', room, -1)).toEqual({ waiting: 'wager' })
  expect(() => getPlaza({ command: 'plaza-approach-watch', room })).toThrow('先下注')
  const watch = () => handle({ command: 'watch', room, revision: -1 }, 'viewer') as RoomView
  expect(() => handle({ command: 'watch', room, revision: -1 }, 'a')).toThrow('正在参与')
  handle({ command: 'bet', room, side: 'p2', amount: 5 }, 'viewer')
  expect(() => watch()).toThrow('走到牌桌')
  const walking = getPlaza({ command: 'plaza-approach-watch', room })
  expect(walking.watchApproach).toEqual({ room, ready: false })
  expect(() => watch()).toThrow('走到牌桌')
  const motion = walking.actors.find(actor => actor.id === walking.self)!.motion
  advance(motion.end - walking.serverTime)
  expect(followFriend('viewer', 'b', room, -1)).toMatchObject({ room, view: { spectatorSeat: 'p2', spectatorVisibility: 'public' } })
  expect(watch().spectatorSeat).toBe('p2')
  const otherActors = () => (handle({ command: 'plaza' }, 'other') as PlazaView).actors
  advance(30_000)
  expect(otherActors().find(actor => actor.id === walking.self)?.motion.to).toEqual(motion.to)
  handle({ command: 'act', ticket: p1, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  renewPlazaWatch('viewer', room)
  advance(30_000)
  expect(otherActors().find(actor => actor.id === walking.self)?.motion.to).toEqual(motion.to)
  renewPlazaWatch('viewer', 'different-room')
  advance(15_001)
  expect(otherActors().some(actor => actor.name === visitor.name)).toBe(false)
  expect(watch().spectatorSeat).toBe('p2')
  const restored = otherActors().find(actor => actor.name === visitor.name)!
  expect(restored.motion.to).toEqual(motion.to)
  const returned = getPlaza({ command: 'plaza-watch-return', room })
  expect(returned.returnedToTable).toBe(1)
  expect(returned.self).toBe(restored.id)
  expect(returned.actors.find(actor => actor.id === returned.self)?.motion.to).toEqual(motion.to)
  advance(12_001)
  expect(otherActors().some(actor => actor.id === returned.self)).toBe(false)
})

it('坐桌对局暂离后能直接用分身走动和观战，自己的对局结束才收回分身', () => {
  const { handle, advance, activeMatch, renewPlazaWatch } = setup({ requirePlazaApproach: true, onBet: () => {} })
  const { p1 } = startPlaza(handle)
  handle({ command: 'sit', table: 2, seat: 'p1', name: 'Gamma' }, 'c')
  handle({ command: 'sit', table: 2, seat: 'p2', name: 'Delta' }, 'd')
  handle({ command: 'prepare', identity: identities[0] }, 'c')
  const second = handle({ command: 'prepare', identity: identities[1] }, 'd') as PlazaView
  const watchedTicket = second.own!.ticket!
  const room = watchedTicket.room
  const visitor = { name: 'Alpha', skin: defaultPlayerSkin }
  expect(() => handle({ command: 'plaza-approach-watch', room: p1.room }, 'a', [], visitor)).toThrow('正在参与')
  handle({ command: 'bet', room, side: 'p1', amount: 1 }, 'a')
  handle({ command: 'away', ticket: p1, revision: -1 }, 'a')
  const plaza = handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView
  const body = plaza.actors.find(actor => actor.name === visitor.name && !actor.clone)!
  const clone = plaza.actors.find(actor => actor.id === plaza.self)!
  expect(body.seated).toBe(true)
  expect(clone).toMatchObject({ clone: true, motion: { to: body.motion.to } })
  const point = { x: .42, y: .76 }
  const moving = handle({ command: 'plaza-move', point }, 'a', [], visitor) as PlazaView
  expect(moving.actors.find(actor => actor.id === moving.self)).toMatchObject({ id: clone.id, motion: { from: body.motion.to, to: point } })
  expect(moving.actors.find(actor => actor.id === body.id)).toEqual(body)
  expect(moving.own?.ticket).toEqual(p1)
  const browsing = handle({ command: 'plaza-approach-table', table: 2 }, 'a', [], visitor) as PlazaView
  expect(browsing.actors.find(actor => actor.id === browsing.self)).toMatchObject({ clone: true, motion: { from: body.motion.to } })
  expect(browsing.actors.find(actor => actor.id === body.id)).toEqual(body)
  const walking = handle({ command: 'plaza-approach-watch', room }, 'a', [], visitor) as PlazaView
  const actor = walking.actors.find(actor => actor.id === walking.self)!
  expect(actor.id).not.toBe(body.id)
  expect(actor).toMatchObject({ clone: true, motion: { from: body.motion.to } })
  expect(walking.actors.find(other => other.id === body.id)).toEqual(body)
  const otherView = handle({ command: 'plaza' }, 'viewer') as PlazaView
  expect(otherView.actors.some(other => other.id === actor.id)).toBe(false)
  expect(otherView.tables[0].seats.p1?.name).toBe(visitor.name)
  expect(walking.own?.ticket).toEqual(p1)
  advance(actor.motion.end - walking.serverTime)
  expect(handle({ command: 'watch', room, revision: -1 }, 'a')).toMatchObject({
    spectatorSeat: 'p1', spectatorClone: { bodyTable: 1 },
  })
  advance(30_000)
  renewPlazaWatch('a', room)
  advance(15_001)
  expect((handle({ command: 'plaza' }, 'viewer') as PlazaView).actors.some(other => other.id === actor.id)).toBe(false)
  expect(activeMatch('a')?.ticket).toEqual(p1)
  const back = handle({ command: 'plaza-watch-return', room }, 'a', [], visitor) as PlazaView
  expect(back).toMatchObject({ returnedToTable: 2, self: clone.id })
  expect(back.actors.find(other => other.id === clone.id)?.motion.to).toEqual(actor.motion.to)
  expect(activeMatch('a')?.ticket).toEqual(p1)
  const again = handle({ command: 'plaza-approach-watch', room }, 'a', [], visitor) as PlazaView
  const nextClone = again.actors.find(other => other.id === again.self)!
  expect(nextClone.id).toBe(clone.id)
  advance(nextClone.motion.end - again.serverTime)
  handle({ command: 'watch', room, revision: -1 }, 'a')
  handle({ command: 'act', ticket: watchedTicket, revision: -1, action: { type: 'SURRENDER', playerId: watchedTicket.seat } }, 'd')
  expect(handle({ command: 'watch', room, revision: -1 }, 'a')).toMatchObject({ spectatorClone: { bodyTable: 1 } })
  expect((handle({ command: 'plaza' }, 'viewer') as PlazaView).actors.some(other => other.id === clone.id)).toBe(false)
  const mine = handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  handle({ command: 'act', ticket: p1, revision: mine.revision, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  const observed = handle({ command: 'plaza' }, 'viewer') as PlazaView
  expect(observed.actors.some(other => other.id === nextClone.id)).toBe(false)
  expect(handle({ command: 'watch', room, revision: -1 }, 'a')).toMatchObject({ spectatorClone: { bodyTable: 1, returned: true } })
  const home = handle({ command: 'plaza-watch-return', room }, 'a', [], visitor) as PlazaView
  expect(home).toMatchObject({ returnedToTable: 1, self: body.id })
  expect(home.actors.find(other => other.id === home.self)?.motion.to).toEqual(body.motion.to)
})

it('传送门对局暂离后可用分身走动和观战，只有自己的对局结束才回到本体', () => {
  const { handle, advance, activeMatch } = setup({ onBet: () => {} })
  const watched = startPlaza(handle).p1.room
  const visitor = { name: '传送门玩家', skin: defaultPlayerSkin }
  const plaza = () => handle({ command: 'plaza' }, 'traveler', [], visitor) as PlazaView
  const entry = { x: defaultPlazaEntrances.casual.x, y: defaultPlazaEntrances.casual.y + .09 }
  plaza()
  handle({ command: 'plaza-move', point: entry }, 'traveler', [], visitor)
  advance(5000)
  handle({ command: 'plaza-portal', mode: 'casual' }, 'traveler', [], visitor)
  handle({ command: 'enqueue', mode: 'casual', identity: identities[0] }, 'traveler')
  handle({ command: 'plaza-move', point: { x: .65, y: .65 } }, 'traveler', [], visitor)
  advance(2500)
  const opponent = (handle({ command: 'enqueue', mode: 'casual', identity: identities[1] }, 'opponent') as MatchQueueView).ticket!
  const ticket = activeMatch('traveler')!.ticket
  const otherVisitor = { ...visitor, name: '大厅玩家' }
  const regular = handle({ command: 'plaza' }, 'opponent', [], otherVisitor) as PlazaView
  const regularDestination = { x: .8, y: .48 }
  const regularMove = handle({ command: 'plaza-move', point: regularDestination }, 'opponent', [], otherVisitor) as PlazaView
  expect(regularMove.self).toBe(regular.self)
  expect(regularMove.actors.filter(actor => actor.name === otherVisitor.name)).toMatchObject([
    { id: regular.self, motion: { to: regularDestination } },
  ])
  expect(regularMove.actors.find(actor => actor.id === regular.self)?.clone).toBeUndefined()
  const back = plaza()
  const body = back.actors.find(actor => actor.name === visitor.name && !actor.clone)!
  const clone = back.actors.find(actor => actor.id === back.self)!
  expect(body.motion.to.x).toBeCloseTo(entry.x)
  expect(body.motion.to.y).toBeCloseTo(entry.y)
  expect(clone).toMatchObject({ clone: true, motion: { to: body.motion.to } })
  const destination = { x: .5, y: .7 }
  handle({ command: 'plaza-move', point: destination }, 'traveler', [], visitor)
  const moved = plaza()
  expect(moved.self).toBe(clone.id)
  expect(moved.actors.find(actor => actor.id === clone.id)?.motion.to).toEqual(destination)
  expect(moved.actors.find(actor => actor.id === body.id)).toEqual(body)

  handle({ command: 'present', ticket, revision: -1 }, 'traveler')
  advance(12_001)
  const otherView = handle({ command: 'plaza' }, 'viewer') as PlazaView
  expect(otherView.actors.find(actor => actor.id === body.id)).toEqual(body)
  expect(otherView.actors.some(actor => actor.id === clone.id)).toBe(false)
  handle({ command: 'away', ticket, revision: -1 }, 'traveler')
  const returned = plaza()
  const newClone = returned.actors.find(actor => actor.id === returned.self)!
  expect(newClone.id).not.toBe(clone.id)
  expect(newClone).toMatchObject({ clone: true, motion: { from: entry, to: entry } })

  handle({ command: 'bet', room: watched, side: 'p1', amount: 1 }, 'traveler')
  const walking = handle({ command: 'plaza-approach-watch', room: watched }, 'traveler', [], visitor) as PlazaView
  const motion = walking.actors.find(actor => actor.id === newClone.id)!.motion
  advance(motion.end - walking.serverTime)
  handle({ command: 'watch', room: watched, revision: -1 }, 'traveler')
  const backFromWatch = handle({ command: 'plaza-watch-return', room: watched }, 'traveler', [], visitor) as PlazaView
  expect(backFromWatch.self).toBe(newClone.id)
  expect(backFromWatch.actors.find(actor => actor.id === newClone.id)?.motion.to).toEqual(motion.to)

  handle({ command: 'act', ticket: opponent, revision: -1, action: { type: 'SURRENDER', playerId: opponent.seat } }, 'opponent')
  const observed = handle({ command: 'plaza' }, 'viewer') as PlazaView
  expect(observed.actors.some(actor => actor.id === newClone.id)).toBe(false)
  const finished = plaza()
  expect(finished.self).toBe(body.id)
  expect(finished.actors.find(actor => actor.id === body.id)?.motion.to).toEqual(body.motion.to)
})

it('暂离期间仅本人可取得对局状态，不能重复开局或跨模式占用其他桌位', () => {
  const { handle, activeMatch } = setup()
  const { p1, p2 } = startPlaza(handle)
  expect(activeMatch('viewer')).toBeUndefined()
  expect(activeMatch('a')).toEqual({ mode: 'plaza', turn: 'opening', ticket: p1 })
  expect(activeMatch('b')).toEqual({ mode: 'plaza', turn: 'opening', ticket: p2 })
  expect(() => handle({ command: 'sit', table: 2, seat: 'p1', name: 'A' }, 'a')).toThrow('离开')
  expect(() => handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'a')).toThrow('广场')
  expect(() => handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'a')).toThrow('当前')
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  const handoff = handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b') as RoomView
  const active = handoff.frame!.decision
  expect(activeMatch('a')?.turn).toBe(active === 'p1' ? 'your-turn' : 'opponent-turn')
  expect(activeMatch('b')?.turn).toBe(active === 'p2' ? 'your-turn' : 'opponent-turn')
  const currentAccount = active === 'p1' ? 'a' : 'b'
  const opponentAccount = active === 'p1' ? 'b' : 'a'
  const currentTicket = active === 'p1' ? p1 : p2
  expect(activeMatch(currentAccount)?.countdown).toBeUndefined()
  const began = handle({ command: 'ready', ticket: currentTicket, revision: handoff.revision }, currentAccount) as RoomView
  handle({ command: 'ready', ticket: currentTicket, revision: began.revision }, currentAccount)
  const countdown = activeMatch(currentAccount)?.countdown
  expect(countdown && countdown.deadline - countdown.serverTime).toBe(defaultTurnTimes.first * 1000)
  expect(activeMatch(opponentAccount)?.countdown).toBeUndefined()
  handle({ command: 'act', ticket: p1, revision: -1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  expect(activeMatch('a')).toBeUndefined()
  expect(activeMatch('b')).toBeUndefined()
  handle({ command: 'enqueue', mode: 'ranked', identity: identities[0] }, 'third')
  const { ticket } = handle({ command: 'enqueue', mode: 'ranked', identity: identities[1] }, 'fourth') as MatchQueueView
  expect(activeMatch('fourth')?.ticket).toEqual(ticket)
  expect(() => handle({ command: 'enqueue', mode: 'ranked', identity: identities[1] }, 'fourth')).toThrow('右下角')
  expect(() => handle({ command: 'enqueue', mode: 'casual', identity: identities[1] }, 'fourth')).toThrow('队列')
})

it('真人对局只跳过已暂离一侧的动画确认，并准确报告接手和实际计时', () => {
  const { handle, advance } = setup()
  const tickets = startPlaza(handle)
  const users = { p1: 'a', p2: 'b' }
  handle({ command: 'act', ticket: tickets.p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  let current = handle({ command: 'act', ticket: tickets.p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b') as RoomView
  const first = current.frame!.decision
  const second = first === 'p1' ? 'p2' : 'p1'
  const status = (seat: 'p1' | 'p2') => handle({ command: 'match-status' }, users[seat])
  expect(handle({ command: 'match-status' }, 'viewer')).toBeNull()
  handle({ command: 'away', ticket: tickets[second], revision: -1 }, users[second])
  advance(500)
  expect(handle({ command: 'poll', ticket: tickets[first], revision: current.revision }, users[first])).toMatchObject({
    revision: current.revision, waitingForPlayback: true,
  })
  current = handle({ command: 'ready', ticket: tickets[first], revision: current.revision }, users[first]) as RoomView
  handle({ command: 'ready', ticket: tickets[first], revision: current.revision }, users[first])
  handle({ command: 'act', ticket: tickets[first], revision: current.revision, action: { type: 'END_TURN' } }, users[first])
  expect(status(second)).toMatchObject({ turn: 'your-turn' })
  expect(status(second)).not.toHaveProperty('countdown')
  advance(250)
  advance(250)
  expect(status(first)).toMatchObject({ turn: 'opponent-turn' })
  expect(status(first)).not.toHaveProperty('countdown')
  const timed = status(second)
  expect(timed).toMatchObject({ turn: 'your-turn', countdown: { deadline: 32_000, serverTime: 2000 } })
  advance(30_000)
  expect(status(first)).toMatchObject({ turn: 'your-turn' })
  expect(status(first)).not.toHaveProperty('countdown')
  handle({ command: 'act', ticket: tickets[second], revision: -1, action: { type: 'SURRENDER', playerId: second } }, users[second])
  expect(status(first)).toBeNull()
  expect(status(second)).toBeNull()
})

it('广场下注限制、公开视角、第 7 轮前投降退款、幂等结算和观战录像', () => {
  const paid: [string, number, string][] = []
  const finished: SeatMap<string | undefined>[] = []
  const { handle, advance, hasUnsettledAccountMatch } = setup({ onFinish: (_id, _game, seats) => { finished.push(seats); return true },
    onBet: () => {}, onPayout: (account, notice) => {
    paid.push([account, notice.payout, notice.outcome]); return true
  } })
  const { p2 } = startPlaza(handle)
  const room = p2.room
  expect(() => handle({ command: 'watch', room, revision: -1 }, 'c')).toThrow('收盘前')
  expect(() => handle({ command: 'bet', room, side: 'p1', amount: 99 }, 'a')).toThrow('无法下注')
  expect(() => handle({ command: 'bet', room, side: 'draw' as RoomTicket['seat'], amount: 1 }, 'c')).toThrow('无法下注')
  handle({ command: 'bet', room, side: 'p1', amount: 5 }, 'c')
  handle({ command: 'bet', room, side: 'p1', amount: 5 }, 'c')
  handle({ command: 'bet', room, side: 'p1', amount: 20 }, 'd')
  handle({ command: 'bet', room, side: 'p2', amount: 30 }, 'e')
  expect(['a', 'b', 'c', 'd', 'e'].every(hasUnsettledAccountMatch)).toBe(true)
  expect(hasUnsettledAccountMatch('viewer')).toBe(false)
  expect(() => handle({ command: 'bet', room, side: 'p2', amount: 1 }, 'c')).toThrow('同一位牌手')
  for (const [watcher, side] of [['c', 'p1'], ['e', 'p2']] as const) {
    const { frame, spectatorSeat } = handle({ command: 'watch', room, revision: -1 }, watcher) as RoomView
    expect(spectatorSeat).toBe(side)
    for (const player of Object.values(frame!.game.players)) {
      expect(player.hand.length).toBeGreaterThan(0)
      expect(player.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
    }
    expect(frame!.game.randomState).toBe(0)
  }
  handle({ command: 'act', ticket: p2, revision: 1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  advance(0)
  advance(250)
  expect(paid).toEqual([['c', 10, 'refund'], ['d', 20, 'refund'], ['e', 30, 'refund']])
  expect(finished).toEqual([{ p1: 'a', p2: 'b' }])
  expect(['a', 'b', 'c', 'd', 'e'].some(hasUnsettledAccountMatch)).toBe(false)
  const replay = handle({ command: 'watch-replay', room }, 'c') as MatchReplay
  expect(parseReplayFile(JSON.stringify(replay), battleCatalog).audience).toBe('public')
  expect(replayState(replay, 0).players.p1.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
})

const surrenderInRoundSeven: typeof act = (state, catalog, action, ...options) =>
  act(action.type === 'SURRENDER' ? { ...state, round: 7 } : state, catalog, action, ...options)

it.each([[0, 12, undefined], [12.5, 10.7, 1.3], [100, 2, 10]] as const)(
  '广场按 %s%% 小费比例分配对立本金', (plazaTipPercent, winnersPayout, tip) => {
    const paid: [string, PlazaNotice][] = []
    const { handle, advance } = setup({ plazaTipPercent, executeAction: surrenderInRoundSeven, onBet: () => {},
      onPayout: (account, notice) => { paid.push([account, notice]); return true } })
    const { p1, p2 } = startPlaza(handle)
    expect((handle({ command: 'plaza' }, 'viewer') as PlazaView).tables[0].match?.tipPercent).toBe(plazaTipPercent)
    handle({ command: 'bet', room: p1.room, side: 'p1', amount: 2 }, 'c')
    handle({ command: 'bet', room: p1.room, side: 'p2', amount: 10 }, 'd')
    handle({ command: 'act', ticket: p2, revision: 1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
    advance(0)
    expect(paid.map(([account, notice]) => [account, notice.payout, notice.outcome])).toEqual([
      ['c', winnersPayout, 'win'], ['d', 0, 'loss'], ...(tip === undefined ? [] : [['a', tip, 'tip']]),
    ])
  })

it('广场平局退回两边本金，双方都没有小费', () => {
  const paid: PlazaNotice[] = []
  const { handle, advance } = setup({ onlineConnections: true, onBet: () => {},
    onPayout: (_account, notice) => { paid.push(notice); return true } })
  const { p1 } = startPlaza(handle)
  handle({ command: 'bet', room: p1.room, side: 'p1', amount: 7 }, 'c')
  handle({ command: 'bet', room: p1.room, side: 'p2', amount: 19 }, 'd')
  advance(120_000)
  expect(paid).toEqual([{ room: p1.room, payout: 7, outcome: 'refund' }, { room: p1.room, payout: 19, outcome: 'refund' }])
})

it.each([['p1', 1.1, 'win'], ['p2', 0, 'loss']] as const)(
  '真人桌只有一边下注时 %s 结算为 %s 金币且无小费', (side, payout, outcome) => {
    const paid: [string, PlazaNotice][] = []
    const { handle, advance } = setup({ plazaTipPercent: 100, executeAction: surrenderInRoundSeven, onBet: () => {},
      onPayout: (account, notice) => { paid.push([account, notice]); return true } })
    const { p1, p2 } = startPlaza(handle)
    handle({ command: 'bet', room: p1.room, side, amount: 1 }, 'viewer')
    handle({ command: 'act', ticket: p2, revision: 1, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
    advance(0)
    expect(paid).toEqual([['viewer', { room: p1.room, payout, outcome }]])
  })

it('广场在四次回合结算后收盘，单边下注兑现 1.1 倍', () => {
  const payouts: number[] = []
  const { handle, advance } = setup({ executeAction: surrenderInRoundSeven, onBet: () => {}, onPayout: (_account, notice) => {
    payouts.push(notice.payout); return true
  } })
  const tickets = startPlaza(handle)
  const { p1, p2 } = tickets
  const accounts = { p1: 'a', p2: 'b' }
  handle({ command: 'bet', room: p1.room, side: 'p1', amount: 1 }, 'c')
  handle({ command: 'act', ticket: p1, revision: 1, action: { type: 'KEEP_OPENING' } }, 'a')
  let current = handle({ command: 'act', ticket: p2, revision: 2, action: { type: 'KEEP_OPENING' } }, 'b') as RoomView
  for (let turn = 1; turn <= 4; turn++) {
    const seat = current.frame!.decision
    current = handle({ command: 'ready', ticket: tickets[seat], revision: current.revision }, accounts[seat]) as RoomView
    handle({ command: 'ready', ticket: tickets[seat], revision: current.revision }, accounts[seat])
    current = handle({ command: 'act', ticket: tickets[seat], revision: current.revision, action: { type: 'END_TURN' } }, accounts[seat]) as RoomView
    const plaza = handle({ command: 'plaza' }, 'd') as PlazaView
    expect(plaza.tables[0].match?.open).toBe(turn < 4)
  }
  expect(() => handle({ command: 'bet', room: p1.room, side: 'p1', amount: 1 }, 'd')).toThrow('无法下注')
  const publicWatch = handle({ command: 'watch', room: p1.room, revision: -1 }, 'd')
  expect(publicWatch).toMatchObject({ names: { p1: 'Alpha' } })
  expect(publicWatch).not.toHaveProperty('spectatorSeat')
  expect(handle({ command: 'watch', room: p1.room, revision: -1 }, 'c')).toMatchObject({ spectatorSeat: 'p1' })
  handle({ command: 'act', ticket: p2, revision: current.revision, action: { type: 'SURRENDER', playerId: 'p2' } }, 'b')
  advance(0)
  expect(payouts).toEqual([1.1])
})

it('四张桌的座位可离开，准备前构筑保密，双方准备后分配各自的对局座位', () => {
  const { handle } = setup()
  expect((handle({ command: 'plaza' }, 'a') as PlazaView).tables).toHaveLength(4)
  handle({ command: 'sit', table: 1, seat: 'p1', name: 'Alpha' }, 'a')
  expect(() => handle({ command: 'sit', table: 1, seat: 'p1', name: 'Beta' }, 'b')).toThrow('占用')
  expect(() => handle({ command: 'sit', table: 2, seat: 'p1', name: 'Alpha' }, 'a')).toThrow('离开')
  expect((handle({ command: 'stand' }, 'a') as PlazaView).own).toBeUndefined()
  handle({ command: 'sit', table: 2, seat: 'p1', name: 'Alpha' }, 'a')
  handle({ command: 'sit', table: 2, seat: 'p2', name: 'Beta' }, 'b')
  handle({ command: 'prepare', identity: identities[0] }, 'a')
  const waiting = handle({ command: 'plaza' }, 'b') as PlazaView
  expect(waiting.tables[1]).toMatchObject({ id: 2, playing: false, seats: {
    p1: { name: 'Alpha', ready: true }, p2: { name: 'Beta', ready: false },
  } })
  expect(waiting.tables[1].seats.p1).not.toHaveProperty('identity')
  expect(waiting.own?.ticket).toBeUndefined()
  expect((handle({ command: 'plaza' }, 'c') as PlazaView).own).toBeUndefined()
  const started = handle({ command: 'prepare', identity: identities[1] }, 'b') as PlazaView
  const host = handle({ command: 'plaza' }, 'a') as PlazaView
  expect(started.tables[1].playing).toBe(true)
  expect(host.own?.ticket?.room).toBe(started.own?.ticket?.room)
  expect(host.own?.ticket?.token).not.toBe(started.own?.ticket?.token)
  expect(() => handle({ command: 'stand' }, 'a')).toThrow('无法更改')
})

it('广场同步玩家走向预留座位，抵达后入座，离开后清除头像和座位', () => {
  const { handle, advance } = setup()
  const visitor = { name: '甲', skin: defaultPlayerSkin }
  const other = { name: '乙', skin: defaultPlayerSkin }
  const join = handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView
  const to = { x: .23, y: .61 }
  expect(() => handle({ command: 'plaza-move', point: { ...to, x: -1 } }, 'a', [], visitor)).toThrow('无效')
  handle({ command: 'plaza-move', point: to }, 'a', [], visitor)
  const observed = handle({ command: 'plaza' }, 'b', [], other) as PlazaView
  expect(observed.actors.find(actor => actor.id === join.self)).toMatchObject({ ...visitor, motion: { to } })
  const sit = { command: 'sit', table: 1, seat: 'p1', name: '甲' } as const
  advance(250)
  const moving = (handle({ command: 'plaza' }, 'b', [], other) as PlazaView).actors.find(actor => actor.id === join.self)!
  const coming = handle(sit, 'a', [], visitor) as PlazaView
  const walk = coming.actors.find(actor => actor.id === join.self)!
  const table = coming.tables[0]
  expect(table.seats.p1).toMatchObject({ arriving: true, ready: false })
  expect(walk.seated).toBeFalsy()
  expect(walk.motion.from).toEqual(plazaPosition(moving.motion, coming.serverTime))
  expect(walk.motion.to).toEqual(plazaSeatPosition(table, 'p1'))
  expect(() => handle(sit, 'b', [], other)).toThrow('占用')
  expect(() => handle({ command: 'prepare', identity: identities[0] }, 'a', [], visitor)).toThrow('到达座位')
  advance(walk.motion.end - coming.serverTime - 1)
  expect((handle({ command: 'plaza' }, 'b', [], other) as PlazaView).tables[0].seats.p1?.arriving).toBe(true)
  advance(1)
  const arrived = handle({ command: 'plaza' }, 'b', [], other) as PlazaView
  expect(arrived.tables[0].seats.p1?.arriving).toBe(false)
  expect(arrived.actors.find(actor => actor.id === join.self)).toMatchObject({ seated: true, motion: { to: walk.motion.to } })
  handle({ command: 'plaza-leave' }, 'a')
  const after = handle({ command: 'plaza' }, 'b', [], other) as PlazaView
  expect(after.actors.some(actor => actor.id === join.self)).toBe(false)
  expect(after.tables[0].seats).toEqual({})
})

it('取消入座会停在途中，并释放预留的座位', () => {
  const { handle, advance } = setup()
  const visitor = { name: '甲', skin: defaultPlayerSkin }
  const coming = handle({ command: 'sit', table: 1, seat: 'p1', name: visitor.name }, 'a', [], visitor) as PlazaView
  const motion = coming.actors.find(actor => actor.id === coming.self)!.motion
  advance(100)
  const cancelled = handle({ command: 'stand' }, 'a', [], visitor) as PlazaView
  const stopped = plazaPosition(motion, cancelled.serverTime)
  expect(stopped).not.toEqual(motion.to)
  expect(cancelled.own).toBeUndefined()
  expect(cancelled.tables[0].seats.p1).toBeUndefined()
  expect(cancelled.actors.find(actor => actor.id === coming.self)).toMatchObject({
    seated: false, motion: { from: stopped, to: stopped },
  })
})

it('对局期间保留坐桌玩家的本体，结束后从原桌返回；主动离开后仍从入口进入', () => {
  const { handle, advance } = setup()
  const visitor = { name: '甲', skin: defaultPlayerSkin }
  const other = { name: '乙', skin: defaultPlayerSkin }
  const tickets = startPlaza(handle)
  const joined = handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView
  expect(joined.actors.find(actor => actor.id === joined.self)?.clone).toBe(true)
  expect(joined.actors.find(actor => actor.name === visitor.name && !actor.clone)?.seated).toBe(true)
  handle({ command: 'plaza' }, 'b', [], other)
  handle({ command: 'plaza-leave' }, 'b')
  advance(12_001)
  expect((handle({ command: 'plaza' }, 'viewer') as PlazaView).actors.some(actor => actor.name === visitor.name && !actor.clone)).toBe(true)
  const game = handle({ command: 'poll', ticket: tickets.p1, revision: -1 }, 'a') as RoomView
  handle({ command: 'act', ticket: tickets.p1, revision: game.revision, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  advance(0)
  const returned = handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView
  expect(returned.returnedToTable).toBe(1)
  const returnedBody = returned.actors.find(actor => actor.id === returned.self)
  expect(returnedBody?.clone).toBeUndefined()
  expect(returnedBody?.motion.to).toEqual(plazaSeatPosition(returned.tables[0], 'p1'))
  const entered = handle({ command: 'plaza' }, 'b', [], other) as PlazaView
  expect(entered.returnedToTable).toBeUndefined()
  expect(entered.actors.find(actor => actor.id === entered.self)?.motion.to).toEqual(plazaSpawn)
  handle({ command: 'plaza-leave' }, 'a')
  expect((handle({ command: 'plaza' }, 'a', [], visitor) as PlazaView).returnedToTable).toBeUndefined()
})

it('广场真人桌投降后一方先返回，另一方看结算期间仍显示在原座位', () => {
  const { handle, advance } = setup()
  const alpha = { name: '先回广场', skin: defaultPlayerSkin }
  const beta = { name: '留在结算', skin: defaultPlayerSkin }
  const { p1, p2 } = startPlaza(handle)
  handle({ command: 'plaza' }, 'a', [], alpha)
  const seated = handle({ command: 'plaza' }, 'b', [], beta) as PlazaView
  const body = seated.actors.find(actor => actor.name === beta.name && !actor.clone)!
  handle({ command: 'present', ticket: p1, revision: -1 }, 'a')
  handle({ command: 'present', ticket: p2, revision: -1 }, 'b')
  advance(15_000)
  expect((handle({ command: 'plaza' }, 'viewer') as PlazaView).actors).toContainEqual(body)
  const current = handle({ command: 'poll', ticket: p1, revision: -1 }, 'a') as RoomView
  handle({ command: 'act', ticket: p1, revision: current.revision, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  advance(0)
  const returned = handle({ command: 'plaza' }, 'a', [], alpha) as PlazaView
  expect(returned).toMatchObject({ returnedToTable: 1 })
  expect(returned.actors.find(actor => actor.id === body.id)).toMatchObject({ motion: { to: body.motion.to } })
  advance(15_000)
  expect((handle({ command: 'plaza' }, 'a', [], alpha) as PlazaView).actors.some(actor => actor.id === body.id)).toBe(true)
  advance(100_000)
  handle({ command: 'poll', ticket: p2, revision: -1 }, 'b')
  advance(6_000)
  expect((handle({ command: 'plaza' }, 'a', [], alpha) as PlazaView).actors.some(actor => actor.id === body.id)).toBe(true)
  const second = handle({ command: 'plaza' }, 'b', [], beta) as PlazaView
  expect(second).toMatchObject({ self: body.id, returnedToTable: 1 })
  expect(second.actors.find(actor => actor.id === body.id)?.motion.to).toEqual(body.motion.to)
})

it('换构筑按次扣金币，允许私有套牌，在真实开局保留人机皮肤并清除下一次邀请的覆盖', () => {
  const examples = defaultExampleDecks.slice(0, 3).map((deck, index) =>
    ({ ...deck, skin: ['Steven', 'Lisa', 'Daniel'][index] }))
  const privateDeck = defaultExampleDecks[3]
  let coins = 35
  let computerLineup: string[] | undefined
  const { handle, advance } = setup({ plazaExamples: examples, plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, tables: [defaultPlazaLayout.tables[0]] },
    onFinish: (_room, game) => { computerLineup = game.players.p2.units.map(unit => unit.definitionId); return true },
    onBet: () => {}, onGuestDeckChange: (account, price) => {
      expect(account).toBe('host')
      expect(price).toBe(plazaGuestDeckPrice)
      if (coins < price) throw new Error('金币不足')
      coins -= price
    } })
  const visitor = { name: '桌主', skin: defaultPlayerSkin }
  const call = (request: Parameters<typeof handle>[0]) => handle(request, 'host', [], visitor) as PlazaView
  const guest = call({ command: 'plaza' }).actors.find(actor => actor.available)!
  call({ command: 'sit', table: 1, seat: 'p1', name: '桌主' })
  advance(3000)
  call({ command: 'plaza-invite', actorId: guest.id })
  const override = { command: 'plaza-change-guest-deck', guestId: guest.id, deckId: 'private-deck', deck: privateDeck } as const
  expect(() => call(override)).toThrow('金币不足')
  expect(call({ command: 'plaza' }).tables[0].seats.p2?.guestDeckId).toBeUndefined()
  coins = 150
  call({ ...override, deckId: examples[1].id, deck: undefined })
  expect(coins).toBe(100)
  expect(call(override).tables[0].seats.p2).toMatchObject({ guestDeckId: 'private-deck', skin: guest.skin, name: guest.name })
  call(override)
  expect(coins).toBe(50)
  const spectator = handle({ command: 'plaza' }, 'viewer') as PlazaView
  expect(spectator.tables[0].seats.p2).not.toHaveProperty('guestDeckId')
  expect(spectator.tables[0].seats.p2).not.toHaveProperty('exampleDeckId')
  call({ command: 'prepare', identity: identities[0] })
  advance(8000)
  const started = call({ command: 'plaza' })
  const ticket = started.own!.ticket!
  handle({ command: 'bet', room: ticket.room, side: 'p1', amount: 1 }, 'viewer')
  const game = handle({ command: 'watch', room: ticket.room, revision: -1 }, 'viewer') as RoomView
  expect(game.skins.p2).toBe(guest.skin)
  expect(game.spectatorVisibility).toBe('public')
  expect(game.frame?.game.players.p2.units.map(unit => unit.definitionId)).not.toEqual(privateDeck.units)
  handle({ command: 'act', ticket, revision: 1, action: { type: 'SURRENDER', playerId: 'p1' } }, 'host')
  advance(10)
  expect(computerLineup).toEqual(privateDeck.units)
  call({ command: 'sit', table: 1, seat: 'p1', name: '桌主' })
  advance(3000)
  call({ command: 'plaza-invite', actorId: guest.id })
  expect(call({ command: 'plaza' }).tables[0].seats.p2?.guestDeckId).toBeUndefined()
  expect(call({ command: 'stand' }).tables[0].seats).toEqual({})
  expect(call({ command: 'plaza' }).actors.find(actor => actor.id === guest.id)?.available).toBe(true)
})

it('人机走同样距离比玩家慢，游荡下一段只从当前位置走一小步', () => {
  const { handle, advance } = setup({ plazaRandom: () => .5 })
  const poll = () => (handle({ command: 'plaza' }, 'host', [], { name: '桌主', skin: defaultPlayerSkin }) as PlazaView)
    .actors.filter(actor => actor.ai)
  const initial = poll()
  const [first] = initial
  expect(new Set(initial.map(actor => actor.motion.start)).size).toBe(initial.length)
  expect(first.motion.end).toBeGreaterThan(walkAcrossPlaza(first.motion.from, first.motion.to, first.motion.start).end)
  advance(first.motion.end - first.motion.start + 3051)
  const [next, second] = poll()
  expect(next.motion.from).toEqual(first.motion.to)
  expect(second.motion.start).toBe(initial[1].motion.start)
  expect(Math.hypot(next.motion.to.x - next.motion.from.x, (next.motion.to.y - next.motion.from.y) * .65))
    .toBeLessThanOrEqual(.105)
})

it('游荡人机沿短步分头走到广场深处和左右两侧', () => {
  const guests = [
    { name: '甲', skin: 'a' },
    { name: '乙', skin: 'b' },
    { name: '丙', skin: 'c' },
  ]
  const plaza = createPlazaPresence({ counts: { square: 3, 'game-hall': 0 }, dwell: { min: 30, max: 30 }, random: () => .5,
    avatar: used => guests.find(guest => !used.has(guest.skin)), departed: () => {} })
  const visited = new Set<string>()
  for (let now = 0; now <= 24_000; now += 250) {
    plaza.tick(now, () => {}, true)
    for (const actor of plaza.view()) {
      const point = plazaPosition(actor.motion, now)
      if (point.x < .28 && point.y < .63) visited.add('left')
      if (point.x > .72 && point.y < .63) visited.add('right')
      if (point.y < .33) visited.add('back')
    }
  }
  expect(visited).toEqual(new Set(['left', 'right', 'back']))
  expect(plaza.view().every(actor => actor.available)).toBe(true)
})

it('广场人机能主动向玩家走来，抵达前锁住对座，请离后十秒内不会主动入座', () => {
  const { handle, advance } = setup({ plazaRandom: () => .1, plaza: { ...defaultPlazaLayout, walkers: 1, tables: [defaultPlazaLayout.tables[0]] } })
  const visitor = { name: '甲', skin: defaultPlayerSkin }
  const call = (request: Parameters<typeof handle>[0]) => handle(request, 'a', [], visitor) as PlazaView
  call({ command: 'plaza' })
  call({ command: 'sit', table: 1, seat: 'p1', name: visitor.name })
  advance(5000)
  call({ command: 'plaza' })
  advance(6800)
  const coming = call({ command: 'plaza' })
  const guest = coming.tables[0].seats.p2!
  expect(guest).toMatchObject({ arriving: true, spontaneous: true, ready: false })
  expect(() => handle({ command: 'sit', table: 1, seat: 'p2', name: '乙' }, 'b')).toThrow('占用')
  expect(() => call({ command: 'plaza-cancel-invite' })).toThrow('等人机入座')
  const arrival = coming.actors.find(actor => actor.id === guest.guestId)!.motion.end
  advance(arrival - coming.serverTime)
  expect(call({ command: 'plaza' }).tables[0].seats.p2).toMatchObject({ arriving: false, ready: true })
  expect(call({ command: 'plaza-cancel-invite' }).tables[0].seats.p2).toBeUndefined()
  call({ command: 'plaza' })
  advance(6800)
  expect(call({ command: 'plaza' }).tables[0].seats.p2).toBeUndefined()
  advance(6800)
  expect(call({ command: 'plaza' }).tables[0].seats.p2).toMatchObject({ guestId: guest.guestId, spontaneous: true })
})

it('人机会在空自由桌等候，AI 桌缺人时只调走无人赴约的等候者', () => {
  let maxAiTables = 0
  const tables = [
    { id: 1, x: .5, y: .65 }, { id: 2, x: .27, y: .47 }, { id: 3, x: .73, y: .47 },
    { id: 4, x: .5, y: .30, ai: true },
  ]
  const { handle, advance } = setup({ plazaRandom: () => .1, plaza: { ...defaultPlazaLayout, walkers: 2, tables },
    serverLimits: () => ({ maxAiTables, maxMatches: null }) })
  const call = (name: string, request: Parameters<typeof handle>[0] = { command: 'plaza' }) =>
    handle(request, name, [], { name, skin: defaultPlayerSkin }) as PlazaView
  call('a', { command: 'sit', table: 1, seat: 'p1', name: 'a' })
  call('b', { command: 'sit', table: 1, seat: 'p2', name: 'b' })
  advance(5000)
  call('a')
  advance(6800)
  const approaching = call('a')
  const [reserved, recallable] = approaching.tables.slice(1, 3).map(table => table.seats.p1!)
  expect([reserved, recallable]).toEqual([expect.objectContaining({ waitingForPlayer: true }), expect.objectContaining({ waitingForPlayer: true })])
  const arrives = Math.max(...approaching.actors.filter(actor => actor.ai).map(actor => actor.motion.end))
  advance(arrives - approaching.serverTime)
  const joined = call('c', { command: 'sit', table: 2, seat: 'p2', name: 'c' })
  expect(joined.tables[1].seats.p1).toMatchObject({ name: reserved.name, arriving: false })
  maxAiTables = 1
  const recalled = call('c')
  expect(recalled.tables[1].seats.p1?.name).toBe(reserved.name)
  expect(recalled.tables[2].seats.p1).toBeUndefined()
  expect(recalled.tables[3].seats.p1).toMatchObject({ name: recallable.name, arriving: true })
  expect(recalled.actors.find(actor => actor.name === recallable.name)?.motion.from).toEqual(plazaSeatPosition(tables[2], 'p1'))
  const humanArrival = recalled.actors.find(actor => actor.id === recalled.self)!.motion.end
  advance(humanArrival - recalled.serverTime)
  expect(call('c', { command: 'prepare', identity: identities[0] }).own?.ticket).toBeDefined()
})

it('邀请指定人机时预留座位，抵达后开打，允许旁观者下注，打满两局后从下方退场', () => {
  const paid: number[] = []
  const { handle, advance } = setup({ plazaRandom: () => .5, onBet: () => {},
    onPayout: (_account, notice) => { paid.push(notice.payout); return true } })
  const visitor = { name: '甲', skin: defaultPlayerSkin }
  const call = (request: Parameters<typeof handle>[0]) => handle(request, 'a', [], visitor) as PlazaView
  const guest = call({ command: 'plaza' }).actors.find(actor => actor.available)!
  for (const playerSeat of ['p1', 'p2'] as const) {
    const otherSeat = playerSeat === 'p1' ? 'p2' : 'p1'
    call({ command: 'sit', table: 1, seat: playerSeat, name: '甲' })
    advance(3000)
    const coming = call({ command: 'plaza-invite', actorId: guest.id })
    expect(coming.tables[0].seats[otherSeat]).toMatchObject({ name: guest.name, skin: guest.skin, arriving: true, ready: false })
    expect(() => handle({ command: 'sit', table: 1, seat: otherSeat, name: '抢座' }, 'b')).toThrow('占用')
    expect(call({ command: 'prepare', identity: identities[0] }).own?.ticket).toBeUndefined()
    advance(5000)
    const match = call({ command: 'plaza' })
    const ticket = match.own!.ticket!
    const room = match.tables[0].match!
    expect(room.open).toBe(true)
    expect(ticket.seat).toBe(playerSeat)
    expect(() => handle({ command: 'bet', room: room.room, side: otherSeat, amount: 10 }, 'a')).toThrow('无法下注')
    handle({ command: 'bet', room: room.room, side: otherSeat, amount: 10 }, 'b')
    expect(handle({ command: 'watch', room: room.room, revision: -1 }, 'b')).toMatchObject({ names: { [otherSeat]: guest.name }, computer: true })
    handle({ command: 'act', ticket, revision: 1, action: { type: 'SURRENDER', playerId: playerSeat } }, 'a')
    advance(100)
  }
  expect(paid).toEqual([10, 10])
  const leaving = call({ command: 'plaza' }).actors.find(actor => actor.id === guest.id)!
  expect(leaving).toMatchObject({ available: false, motion: { to: plazaEntrance } })
  advance(5000)
  const replenished = call({ command: 'plaza' }).actors.filter(actor => actor.ai)
  expect(replenished).toHaveLength(defaultPlazaLayout.walkers)
  expect(replenished.some(actor => actor.id === guest.id)).toBe(false)
})

it('配置两张人机桌时优先分配四名人机，有访客才开局，手牌按三秒间隔推进', () => {
  const { handle, advance } = setup({ matchIntroDuration: matchIntroMs, plazaRandom: () => .5, plaza: { ...defaultPlazaLayout, walkers: 5,
    tables: defaultPlazaLayout.tables.map(table => ({ ...table, ai: table.id <= 2 })) },
    onBet: () => {} })
  const visitor = { name: '观战者', skin: defaultPlayerSkin }
  const before = handle({ command: 'plaza' }, 'observer') as PlazaView
  expect(before.actors).toEqual([])
  expect(before.tables.every(table => !table.playing)).toBe(true)
  const arrived = handle({ command: 'plaza' }, 'observer', [], visitor) as PlazaView
  expect(arrived.actors.filter(actor => actor.available)).toHaveLength(1)
  expect(arrived.tables.slice(0, 2).every(table => table.seats.p1?.arriving && table.seats.p2?.arriving)).toBe(true)
  advance(Math.ceil(Math.max(...arrived.actors.filter(actor => actor.ai && !actor.available).map(actor => actor.motion.end))
    - arrived.serverTime))
  const started = handle({ command: 'plaza' }, 'observer', [], visitor) as PlazaView
  expect(started.tables.map(table => table.playing)).toEqual([true, true, false, false])
  const match = started.tables[0].match!
  expect(match.secondsToClose).toBe(60)
  expect(() => handle({ command: 'watch', room: match.room, revision: -1 }, 'observer')).toThrow('下注后')
  handle({ command: 'bet', room: match.room, side: 'p1', amount: 1 }, 'observer')
  expect(handle({ command: 'watch', room: match.room, revision: -1 }, 'observer')).toMatchObject({
    matchIntro: { source: 'plaza', spectator: true, self: { computer: true }, opponent: { computer: true } }, frame: undefined,
  })
  advance(matchIntroMs)
  advance(2999)
  const full = handle({ command: 'watch', room: match.room, revision: -1 }, 'observer') as RoomView
  expect(full).toMatchObject({ mode: 'plaza', plazaMode: 'classic', revision: 1, spectatorVisibility: 'full' })
  expect(Object.values(full.frame!.game.players).every(player => player.hand.every(card => !card.id.startsWith('hidden-') &&
    player.deck.every(deckCard => deckCard.id.startsWith('hidden-'))))).toBe(true)
  advance(1)
  expect(handle({ command: 'watch', room: match.room, revision: 1 }, 'observer')).toMatchObject({ revision: 2 })
})

it('只有一副示例套牌时所有可用皮肤仍可按队列入场，实时打乱只调整候场的人机', () => {
  const { handle, plazaQueue, setPlazaQueue, advance } = setup({ plazaRandom: () => .5, plazaExamples: defaultExampleDecks.slice(0, 1),
    plaza: { ...defaultPlazaLayout, walkers: 1, queueOrder: ['Lisa'] } })
  const opening = plazaQueue()
  expect(opening.length).toBeGreaterThan(1)
  expect(new Set(opening.map(guest => guest.skin)).size).toBe(opening.length)
  expect(opening[0].skin).toBe('Lisa')
  expect(opening.every(guest => guest.status === 'waiting')).toBe(true)
  advance(3000)
  expect(plazaQueue()).toEqual(opening)
  const viewer = { name: '观众', skin: defaultPlayerSkin }
  const appeared = handle({ command: 'plaza' }, 'viewer', [], viewer) as PlazaView
  expect(appeared.actors.find(actor => actor.ai)?.name).toBe(opening[0].name)
  const waiting = plazaQueue().filter(guest => guest.status === 'waiting')
  const reversed = waiting.map(guest => guest.skin).reverse()
  const adjusted = setPlazaQueue([...reversed, opening[0].skin])
  expect(adjusted[0]).toMatchObject({ skin: opening[0].skin, status: 'walking' })
  expect(adjusted.filter(guest => guest.status === 'waiting').map(guest => guest.skin)).toEqual(reversed)
})

it('发布先等待有玩家的对局，然后跳过全 AI 桌的等待并保存下注结果', () => {
  let canSave = false
  const payouts: PlazaNotice[] = []
  const { handle, advance, drain, hasUnsettledMatches, releaseMatchStatus, aiExperienceSnapshot } = setup({
    sampleAiExperience: () => true,
    matchIntroDuration: matchIntroMs, plazaRandom: () => .5, onBet: () => {}, onPayout: (_account, notice) => {
      if (!canSave) return false
      payouts.push(notice)
      return true
    },
    plaza: { ...defaultPlazaLayout, walkers: 2, tables: [
      { id: 1, x: .28, y: .5 }, { id: 2, x: .74, y: .5, ai: true },
    ] },
  })
  const visitor = { name: '观战者', skin: defaultPlayerSkin }
  const players = startPlaza(handle)
  handle({ command: 'plaza' }, 'viewer', [], visitor)
  advance(6000)
  const plaza = handle({ command: 'plaza' }, 'viewer', [], visitor) as PlazaView
  const room = plaza.tables[1].match!.room
  handle({ command: 'bet', room, side: 'p1', amount: 10 }, 'viewer')
  const watch = (revision = -1) => handle({ command: 'watch', room, revision }, 'viewer') as RoomView
  expect(watch().matchIntro?.source).toBe('plaza')
  const beginning = watch().revision
  drain()
  advance(0)
  expect(watch().revision).toBe(beginning)
  expect(releaseMatchStatus()).toEqual({ playerMatches: 1, aiMatches: 1, aiSettlements: 0 })
  expect(hasUnsettledMatches()).toBe(true)
  expect(() => handle({ command: 'bet', room, side: 'p1', amount: 1 }, 'viewer')).toThrow('无法下注')
  const human = handle({ command: 'poll', ticket: players.p1, revision: -1 }, 'a') as RoomView
  handle({ command: 'act', ticket: players.p1, revision: human.revision, action: { type: 'SURRENDER', playerId: 'p1' } }, 'a')
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 1, aiSettlements: 0 })
  let last = watch(Number.MAX_SAFE_INTEGER).frame?.game
  for (let batch = 0; batch < 240 && last?.phase !== 'ended'; batch++) {
    advance(0)
    last = watch(Number.MAX_SAFE_INTEGER).frame?.game
  }
  expect(last?.phase).toBe('ended')
  expect(aiExperienceSnapshot().profiles.reduce((sum, [, record]) => sum + record.games, 0)).toBe(2)
  expect(aiExperienceSnapshot().profiles.reduce((sum, [, record]) => sum + (record.liveGames ?? 0), 0)).toBe(1)
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 0, aiSettlements: 1 })
  expect(hasUnsettledMatches()).toBe(true)
  canSave = true
  advance(0)
  expect(hasUnsettledMatches()).toBe(false)
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 0, aiSettlements: 0 })
  expect(payouts).toEqual([{ room, outcome: last!.winner === 'p1' ? 'win' : last!.winner === 'p2' ? 'loss' : 'refund',
    payout: last!.winner === 'p1' ? 11 : last!.winner === 'p2' ? 0 : 10 }])
  advance(0)
  expect(payouts).toHaveLength(1)
}, 35_000)

it('只剩无人观战的全 AI 传统桌时，发布从禁选开始加速至正常对战结算', () => {
  const { handle, advance, drain, hasUnsettledMatches, releaseMatchStatus } = setup({
    onlinePlaza: () => true, plazaRandom: () => .5, plaza: { ...defaultPlazaLayout, walkers: 2, tables: [
      { id: 1, x: .5, y: .5, ai: true, mode: 'arena' },
    ] },
  })
  advance(0)
  advance(6000)
  const { tables, serverTime } = handle({ command: 'plaza' }, 'viewer') as PlazaView
  const room = tables[0].match!.room
  expect(releaseMatchStatus()).toEqual({ playerMatches: 0, aiMatches: 1, aiSettlements: 0 })
  drain()
  for (let batch = 0; batch < 300 && hasUnsettledMatches(); batch++) advance(0)
  expect(hasUnsettledMatches()).toBe(false)
  const end = handle({ command: 'watch', room, revision: -1 }, 'viewer') as RoomView
  expect(end.serverTime).toBe(serverTime)
  expect(end.frame?.game).toMatchObject({ phase: 'ended' })
  expect(end.frame?.game.eventsHalted).toBeFalsy()
}, 45_000)

it('服端定时器在无人时不推进未下注 AI 桌，重新观战时恢复', () => {
  const { handle, advance, matchLoad } = setup({ plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, tables: [{ id: 1, x: .5, y: .5, ai: true }] } })
  const visitor = { name: '观众', skin: defaultPlayerSkin }
  advance(60000)
  expect(matchLoad()).toMatchObject({ active: 0, aiTables: 0 })
  handle({ command: 'plaza' }, 'viewer', [], visitor)
  advance(5000)
  const active = handle({ command: 'plaza' }, 'viewer', [], visitor) as PlazaView
  const room = active.tables[0].match!.room
  handle({ command: 'plaza-leave' }, 'viewer')
  advance(60_000)
  expect(matchLoad()).toMatchObject({ active: 0, pausedAiTables: 1 })
  expect(handle({ command: 'watch', room, revision: -1 }, 'viewer')).toMatchObject({ revision: 1 })
  advance(3000)
  expect(handle({ command: 'watch', room, revision: 1 }, 'viewer')).toMatchObject({ revision: 2 })
})

it('联机广场常开时，AI 桌无人也能开局、结算并续开下一局', () => {
  const { handle, advance, matchLoad } = setup({
    onlinePlaza: () => true,
    plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, walkers: 4, tables: [{ id: 1, x: .5, y: .5, ai: true }] },
  })
  const viewPlaza = () => handle({ command: 'plaza' }, 'observer') as PlazaView
  advance(0)
  advance(8000)
  expect(matchLoad()).toMatchObject({ aiTables: 1, pausedAiTables: 0 })
  const firstRoom = viewPlaza().tables[0].match!.room
  for (let step = 0; step < 600 && matchLoad().aiTables; step++) advance(3000)
  expect(matchLoad().aiTables).toBe(0)
  for (let step = 0; step < 20 && !matchLoad().aiTables; step++) advance(3000)
  expect(matchLoad()).toMatchObject({ aiTables: 1, pausedAiTables: 0 })
  const plaza = viewPlaza()
  expect(plaza.actors.length).toBeGreaterThan(0)
  expect(plaza.actors.every(actor => actor.ai)).toBe(true)
  expect(plaza.tables[0].match?.room).toBeDefined()
  expect(plaza.tables[0].match?.room).not.toBe(firstRoom)
  const result = handle({ command: 'watch', room: firstRoom, revision: Number.MAX_SAFE_INTEGER }, 'observer') as RoomView
  expect(result.frame?.game.phase).toBe('ended')
}, 35_000)

it('联机广场有在线账号就开桌，全部离线后结算全 AI 桌的两边赌注且免小费', () => {
  let online = false
  const payouts = new Map<string, PlazaNotice>()
  const { handle, advance, matchLoad } = setup({ plazaRandom: () => .5, onlinePlaza: () => online,
    plazaTipPercent: 100, onBet: () => {}, onPayout: (account, notice) => { payouts.set(account, notice); return true },
    plaza: { ...defaultPlazaLayout, walkers: 4, tables: [{ id: 1, x: .5, y: .5, ai: true }] } })
  const plaza = () => handle({ command: 'plaza' }, 'observer') as PlazaView
  advance(5000)
  expect(plaza().actors).toEqual([])
  online = true
  advance(250)
  advance(8000)
  expect(plaza().actors.every(actor => actor.ai)).toBe(true)
  const table = plaza().tables[0]
  expect(table.match?.tipPercent).toBe(0)
  const room = table.match!.room
  handle({ command: 'bet', room, side: 'p1', amount: 10 }, 'observer')
  handle({ command: 'bet', room, side: 'p2', amount: 20 }, 'other')
  online = false
  for (let step = 0; step < 600 && matchLoad().aiTables; step++) advance(3000)
  expect(matchLoad()).toMatchObject({ aiTables: 0 })
  const final = (handle({ command: 'watch', room, revision: Number.MAX_SAFE_INTEGER }, 'observer') as RoomView).frame!.game
  expect(final.phase).toBe('ended')
  advance(0)
  expect([...payouts.values()].map(notice => [notice.outcome, notice.payout])).toEqual(final.winner === 'p1'
    ? [['win', 30], ['loss', 0]] : final.winner === 'p2' ? [['loss', 0], ['win', 30]] : [['refund', 10], ['refund', 20]])
  advance(60_000)
  expect(plaza()).toMatchObject({ actors: [], tables: [{ playing: false }] })
}, 20_000)

it('对局总限额满时保留匹配队列，空位出现后按入队顺序继续', () => {
  const { handle, matchLoad, advance } = setup({ serverLimits: () => ({ maxMatches: 1, maxAiTables: null }) })
  for (const account of ['a', 'b', 'c', 'd']) handle({ command: 'enqueue', identity: identities[0] }, account)
  expect(matchLoad()).toMatchObject({ active: 1, queued: 2 })
  expect(() => handle({ command: 'start-ai', identity: identities[0], opponent: identities[1] }, 'e')).toThrow('已满')
  const first = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  handle({ command: 'act', ticket: first, revision: 1, action: { type: 'SURRENDER', playerId: first.seat } }, 'a')
  advance(250)
  expect(matchLoad()).toMatchObject({ active: 1, queued: 0 })
  expect(handle({ command: 'queue-status' }, 'c')).toMatchObject({ ticket: { seat: 'p1' } })
  expect(handle({ command: 'queue-status' }, 'd')).toMatchObject({ ticket: { seat: 'p2' } })
})

it('服务器负荷超过阈值时暂缓配对，恢复后自动开始', () => {
  let pressure = true
  const { handle, advance, matchLoad } = setup({ serverPressure: () => pressure })
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  expect(handle({ command: 'enqueue', identity: identities[1] }, 'b')).toMatchObject({ queued: true, count: 2 })
  advance(5000)
  expect(matchLoad()).toMatchObject({ active: 0, queued: 2 })
  pressure = false
  advance(250)
  expect(matchLoad()).toMatchObject({ active: 1, queued: 0 })
})

it('联机短暂断线冻结开局计时，回归后继续，并拒绝客户端伪造断线判负', () => {
  const { handle, advance, playerSeen, activeMatch } = setup({ onlineConnections: true })
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const b = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const a = activeMatch('a')!.ticket
  advance(7000); playerSeen('b')
  advance(5000)
  const paused = handle({ command: 'poll', ticket: b, revision: -1 }, 'b') as RoomView
  expect(paused.disconnect).toMatchObject({ seats: ['p1'], deadline: 121_000 })
  expect(paused.deadline).toBeUndefined()
  advance(1000); playerSeen('b')
  expect(handle({ command: 'poll', ticket: b, revision: -1 }, 'b')).toMatchObject({ remainingMs: paused.remainingMs })
  playerSeen('a')
  const resumed = handle({ command: 'poll', ticket: a, revision: -1 }, 'a') as RoomView
  expect(resumed.disconnect).toBeUndefined()
  expect(resumed.remainingMs).toBe(paused.remainingMs)
  expect(() => handle({ command: 'act', ticket: b, revision: resumed.revision,
    action: { type: 'DISCONNECT_FORFEIT', playerIds: ['p1'] } }, 'b')).toThrow('不支持')
})

it('联机断线超过两分钟判负，正常写入胜负且录像能复现，不更改生命数值', () => {
  const called: Array<PlayerId | null> = []
  const onMatchStatistics = vi.fn()
  const { handle, advance, playerSeen, activeMatch } = setup({ onlineConnections: true, onMatchStatistics,
    onFinish: (_id, state) => { called.push(state.winner); return true } })
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const b = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  for (let seconds = 0; seconds < 120; seconds += 10) { playerSeen('b'); advance(10_000) }
  expect(called).toEqual(['p2'])
  expect(onMatchStatistics).not.toHaveBeenCalled()
  expect(activeMatch('a')).toBeUndefined()
  expect(activeMatch('b')).toBeUndefined()
  const final = handle({ command: 'poll', ticket: b, revision: Number.MAX_SAFE_INTEGER }, 'b') as RoomView
  expect(final.frame?.game).toMatchObject({ phase: 'ended', winner: 'p2', players: { p1: { health: 40 } } })
  expect(final.frame?.game.history.findLast(event => event.type === 'MATCH_RESULT')?.result).toEqual({ disconnectForfeits: ['p1'] })
  const replay = handle({ command: 'replay', ticket: b }, 'b') as MatchReplay
  expect(replayState(replay, replay.frames.length - 1)).toMatchObject({ phase: 'ended', winner: 'p2' })
})

it('可热调广场 AI 桌上限，降低上限后当前对局继续', () => {
  let maxAiTables = 0
  const { handle, advance, matchLoad } = setup({ plazaRandom: () => .5, serverLimits: () => ({ maxMatches: null, maxAiTables }),
    plaza: { ...defaultPlazaLayout, walkers: 5, tables: defaultPlazaLayout.tables.map(table => ({ ...table, ai: table.id < 3 })) } })
  const visitor = { name: '观众', skin: defaultPlayerSkin }
  const poll = () => handle({ command: 'plaza' }, 'viewer', [], visitor) as PlazaView
  poll()
  advance(5000)
  expect(poll().tables.every(table => !table.playing)).toBe(true)
  maxAiTables = 1
  poll()
  advance(5000)
  expect(poll().tables.filter(table => table.playing)).toHaveLength(1)
  maxAiTables = 0
  advance(5000)
  expect(matchLoad()).toMatchObject({ aiTables: 1 })
})

it('游荡达到配置时间后从地图下方退出，随后由队伍中的新人补位', () => {
  const { handle, advance } = setup({ plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, walkers: 1, dwell: { min: 5, max: 7 } } })
  const poll = () => (handle({ command: 'plaza' }, 'viewer', [], { name: '访客', skin: defaultPlayerSkin }) as PlazaView)
    .actors.find(actor => actor.ai)!
  const first = poll()
  advance(5999)
  expect(poll().available).toBe(true)
  advance(1)
  const leaving = poll()
  expect(leaving).toMatchObject({ id: first.id, available: false, motion: { to: plazaEntrance } })
  advance(4000)
  expect(poll().id).not.toBe(first.id)
  expect(poll().name).not.toBe(first.name)
})

it('专用人机桌胜者离桌游荡、败者留桌，留桌的人机第二局完成后退场', () => {
  const { handle, advance } = setup({ plazaRandom: () => .5,
    plaza: { ...defaultPlazaLayout, walkers: 4,
      tables: [{ id: 1, x: .5, y: .5, ai: true }] } })
  const poll = () => handle({ command: 'plaza' }, 'viewer', [], { name: '观众', skin: defaultPlayerSkin }) as PlazaView
  poll()
  advance(5000)
  const first = poll()
  const openingTable = first.tables[0]
  const openingRoom = openingTable.match!.room
  const watching = () => handle({ command: 'watch', room: openingRoom, revision: Number.MAX_SAFE_INTEGER }, 'viewer') as RoomView
  let loser: string | undefined
  let winner: string | undefined
  let second: PlazaView['tables'][number] | undefined
  let departed = false
  for (let step = 0; step < 1200; step += 1) {
    advance(3000)
    const next = poll()
    const table = next.tables[0]
    if (!loser && !table.match) {
      const result = watching().frame!.game.winner!
      expect(result).toBeDefined()
      loser = openingTable.seats[result === 'p1' ? 'p2' : 'p1']!.name
      winner = openingTable.seats[result]!.name
      expect(next.actors.find(actor => actor.name === winner)).toMatchObject({ available: true, seated: false })
      expect(table.seats.p1?.name).toBe(loser)
    }
    if (!second && table.match && table.match.room !== openingRoom) second = table
    if (loser && next.actors.some(actor => actor.name === loser && actor.motion.to.y === plazaEntrance.y && !actor.available)) {
      departed = true
      break
    }
  }
  expect(second?.seats.p1?.name).toBe(loser)
  expect(second?.seats.p2?.name).toBeDefined()
  expect(second?.seats.p2?.name).not.toBe(winner)
  expect(departed).toBe(true)
}, 20_000)

it('平局双方都累计场次，未打满的各自留座，打满的离场', () => {
  const plaza = createPlazaPresence({ counts: { square: 2, 'game-hall': 0 }, dwell: { min: 30, max: 30 }, random: () => .5,
    avatar: used => { const name = ['甲', '乙'].find(name => !used.has(name)); return name ? { name, skin: name } : undefined },
    departed: () => {} })
  plaza.visit('viewer', { name: '观众', skin: defaultPlayerSkin }, 1000)
  plaza.tick(1000, () => {})
  const p1 = plaza.invite({ x: .45, y: .5 }, 5000, 1)!.actor.id
  const p2 = plaza.invite({ x: .55, y: .5 }, 5000, 1)!.actor.id
  for (const [seat, id] of [['p1', p1], ['p2', p2]] as const) {
    expect(plazaAiSeatAfterGame(seat, null, plaza.completeGame(id))).toBe('stay')
    expect(plazaAiSeatAfterGame(seat, null, plaza.completeGame(id))).toBe('exit')
  }
})

it('赢家本次到访不能回原桌，仍能被别桌邀请；再次入场后解除旧桌锁定', () => {
  const plaza = createPlazaPresence({ counts: { square: 1, 'game-hall': 0 }, dwell: { min: 30, max: 30 }, random: () => .5,
    avatar: () => ({ name: '胜者', skin: 'winner' }), departed: () => {} })
  const viewer = { name: '观众', skin: defaultPlayerSkin }
  const spot = { x: .5, y: .5 }
  plaza.visit('viewer', viewer, 1000)
  plaza.tick(1000, () => {})
  const id = plaza.invite(spot, 5000, 1)!.actor.id
  expect(plazaAiSeatAfterGame('p1', 'p1', plaza.completeGame(id))).toBe('roam')
  plaza.resumeWalking(id, 6000, 1)
  expect(plaza.invite(spot, 9000, 1)).toBeUndefined()
  expect(plaza.invite(spot, 9000, 2)?.actor.id).toBe(id)
  plaza.releaseWalker(id, 10000)
  plaza.visit('viewer', viewer, 17000)
  plaza.tick(17000, () => {})
  const replacement = plaza.invite(spot, 18000, 1)
  expect(replacement?.actor.name).toBe('胜者')
  expect(replacement?.actor.id).not.toBe(id)
})

it('普通匹配按照入队顺序配对，人数公开，等待期间可以取消', () => {
  const { handle } = setup()
  expect(handle({ command: 'enqueue', identity: identities[1] }, 'first')).toMatchObject({ count: 1, queued: true })
  expect(handle({ command: 'queue-status' }, 'second')).toMatchObject({ count: 1, queued: false })
  expect(handle({ command: 'enqueue', identity: identities[1] }, 'first')).toMatchObject({ count: 1 })
  expect(handle({ command: 'enqueue', identity: identities[0] }, 'second')).toMatchObject({ count: 0, ticket: { seat: 'p2' } })
  expect(handle({ command: 'queue-status' }, 'first')).toMatchObject({ ticket: { seat: 'p1' } })
  expect(handle({ command: 'enqueue', identity: identities[0] }, 'third')).toMatchObject({ count: 1, queued: true })
  expect(handle({ command: 'dequeue' }, 'third')).toEqual({ count: 0, queued: false, ticket: undefined })
})

it('发布等待期间暂停新开局，正在进行的对局可以结算完毕', () => {
  const { handle, drain, hasUnsettledMatches } = setup()
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const active = handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView
  drain()
  expect(hasUnsettledMatches()).toBe(true)
  expect(() => handle({ command: 'enqueue', identity: identities[0] }, 'c')).toThrow('等待已有对局结束')
  expect(() => handle({ command: 'sit', table: 1, seat: 'p1', name: 'Other' }, 'c')).toThrow('等待已有对局结束')
  const last = handle({ command: 'act', revision: 1, ticket: active.ticket!,
    action: { type: 'SURRENDER', playerId: 'p2' } }, 'b') as RoomView
  expect(last.frame?.game).toMatchObject({ phase: 'ended', winner: 'p1' })
  expect(hasUnsettledMatches()).toBe(false)
})

it('双方同时重抽使用各自的手牌和版本，超时保留剩余手牌，第一回合重新计时', () => {
  const { handle, advance } = setup()
  handle({ command: 'enqueue', identity: identities[0] }, 'a')
  const p2 = (handle({ command: 'enqueue', identity: identities[1] }, 'b') as MatchQueueView).ticket!
  const p1 = (handle({ command: 'queue-status' }, 'a') as MatchQueueView).ticket!
  const first = handle({ command: 'poll', ticket: p1, revision: 0 }, 'a') as RoomView
  expect(first.remainingMs).toBe(defaultTurnTimes.first * 1000)
  expect(first.frame?.decision).toBe('p1')
  expect(first.frame?.game.players.p2.hand.every(card => card.id.startsWith('hidden-'))).toBe(true)
  const request = { command: 'act' as const, revision: first.revision, action: { type: 'REDRAW_OPENING' as const } }
  handle({ ...request, ticket: p2 }, 'b')
  handle({ ...request, ticket: p1 }, 'a')
  expect(() => handle({ ...request, ticket: p1 }, 'a')).toThrow('已更新')
  const second = handle({ command: 'poll', ticket: p1, revision: 2 }, 'a') as RoomView
  expect(second.frame?.game.opening?.redrawsLeft).toEqual({ p1: 2, p2: 2 })
  expect(second.frame?.game.opening?.offers?.p1?.groups[0].replaced).toBe(true)
  expect(second.frame?.game.opening?.offers?.p2).toBeUndefined()

  handle({ command: 'act', ticket: p2, revision: second.revision, action: { type: 'KEEP_OPENING' } }, 'b')
  advance(defaultTurnTimes.first * 1000)
  const kept = handle({ command: 'poll', ticket: p1, revision: 4 }, 'a') as RoomView
  expect(kept.frame?.game.opening).toBeUndefined()
  expect(kept.frame?.game.pendingTurnStart?.turn).toBe(1)
  expect(kept.waitingForPlayback).toBe(true)
  const activeTicket = kept.frame?.decision === 'p1' ? p1 : p2
  const account = activeTicket.seat === 'p1' ? 'a' : 'b'
  const began = handle({ command: 'ready', ticket: activeTicket, revision: kept.revision }, account) as RoomView
  expect(began.frame?.game.phase).toBe('action')
  expect(began.remainingMs).toBe(defaultTurnTimes.first * 1000)
  const clock = handle({ command: 'ready', ticket: activeTicket, revision: began.revision }, account) as RoomView
  expect(clock.deadline).toBeDefined()
})
