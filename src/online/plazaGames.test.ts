import { expect, it } from 'vitest'
import { defaultFourSymbolRules } from '../data/fourSymbols'
import { type PlazaGameRequest, type PlazaView } from '../data/onlineProtocol'
import { validPlazaLayout, type PlazaLayout } from '../data/plazaLayout'
import type { PlazaGameView } from './plazaGames'
import { createRoomService } from './rooms'

type FourSymbolResponse = PlazaGameView & { state?: Extract<PlazaGameView['state'], { game: 'four-symbols' }> }

it.each([0, 4])('spawns %i Game Hall walkers independently of the square', gameHallWalkers => {
  const plaza: PlazaLayout = { walkers: 2, gameHallWalkers, tables: [] }
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => 0, plaza, plazaRandom: () => .22 })
  const visitor = { name: 'Observer', skin: '' }
  const hall = room.handle({ command: 'plaza-area', area: 'game-hall' }, 'observer', [], visitor) as PlazaView
  expect(hall.actors.filter(actor => actor.ai && actor.area === 'square')).toHaveLength(2)
  expect(hall.actors.filter(actor => actor.ai && actor.area === 'game-hall')).toHaveLength(gameHallWalkers)
})

it('allows the host to expand the Round Table to ten seats without exposing private role data', () => {
  let time = 0
  const layout: PlazaLayout = { walkers: 0, tables: [{ id: 13, x: .5, y: .45, game: 'round-table' }] }
  expect(validPlazaLayout(layout)).toBe(true)
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => time, plaza: layout, plazaRandom: () => .22 })
  const request = (account: string, operation: PlazaGameRequest['operation']) =>
    room.handle({ command: 'plaza-game', table: 13, operation } as PlazaGameRequest, account) as PlazaGameView
  const players = Array.from({ length: 10 }, (_, index) => String.fromCharCode(65 + index))
  for (const name of [...players, 'visitor']) {
    room.handle({ command: 'plaza-approach-table', table: 13 }, name, [], { name, skin: '' })
  }
  time += 8000
  for (const name of ['A', 'B']) expect(request(name, 'join').members).toHaveLength(5)
  const configure = (account: string, size: 5 | 10) => room.handle({ command: 'plaza-game', table: 13, operation: 'round-table-setup',
    setup: { size, optional: size === 10 ? ['mordred', 'oberon', 'lancelot'] : [], lake: size === 10 } }, account) as PlazaGameView
  expect(() => configure('B', 10)).toThrow('房主')
  expect(configure('A', 10).members).toHaveLength(10)
  for (const name of players.slice(2)) expect(request(name, 'join').members).toHaveLength(10)
  expect(() => configure('A', 5)).toThrow('腾出')
  expect(() => request('visitor', 'join')).toThrow('已满')
  const start = request('A', 'start')
  expect(start.state).toMatchObject({ game: 'round-table', seat: 0, role: expect.any(String) })
  expect(request('J', 'poll').state).toMatchObject({ seat: 9, role: expect.any(String) })
  expect(() => configure('A', 10)).toThrow('开局前')
  const watch = request('visitor', 'watch')
  expect(watch.members.map(member => member?.name)).toEqual(players)
  expect(watch.state).toMatchObject({ game: 'round-table', seat: -1, role: undefined, contacts: undefined, result: undefined })
})

it('moves visitors between the square and game hall, uses hall walkers, and can finish an original deduction game', () => {
  const layout: PlazaLayout = { walkers: 2, tables: [
    { id: 1, x: .3, y: .45, game: 'harbor-signals' }, { id: 2, x: .7, y: .45, mode: 'classic' },
  ] }
  let time = 0
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => time, plaza: layout, plazaRandom: () => .22 })
  const visitor = { name: 'Observer', skin: '' }
  const visit = () => room.handle({ command: 'plaza' }, 'observer', [], visitor) as PlazaView
  const change = (area: 'square' | 'game-hall') => room.handle({ command: 'plaza-area', area }, 'observer', [], visitor) as PlazaView
  expect(visit().actors.filter(actor => actor.ai && actor.area === 'square')).toHaveLength(2)
  const hall = change('game-hall')
  expect(hall.actors.find(actor => actor.id === hall.self)?.area).toBe('game-hall')
  const hallWalkers = hall.actors.filter(actor => actor.ai && actor.area === 'game-hall' && actor.available)
  expect(hallWalkers).toHaveLength(7)
  expect(new Set(hallWalkers.map(({ motion }) => JSON.stringify(motion.from))).size).toBe(7)
  expect(hallWalkers.every(({ motion }) => motion.start === time && motion.end === time &&
    motion.from.x >= 0 && motion.from.x <= 1 && motion.from.y >= 0 && motion.from.y <= 1 &&
    motion.from.x === motion.to.x && motion.from.y === motion.to.y)).toBe(true)
  expect(hall.actors.filter(actor => actor.ai && actor.area === 'square')).toHaveLength(2)
  expect(hall.actors.filter(actor => actor.ai && actor.area === 'square').every(({ motion }) => motion.from.y > 1)).toBe(true)
  const square = change('square')
  expect(square.actors.find(actor => actor.id === square.self)?.area).toBe('square')

  const request = (operation: Exclude<PlazaGameRequest['operation'], 'act' | 'invite' | 'dismiss' | 'round-table-setup'>) =>
    room.handle({ command: 'plaza-game', table: 1, operation }, 'host') as PlazaGameView
  room.handle({ command: 'plaza-approach-table', table: 1 }, 'host', [], { name: 'Host', skin: '' })
  time += 8000
  request('join')
  const game = request('start').state!
  expect(game.game).toBe('harbor-signals')

  room.handle({ command: 'plaza-approach-table', table: 1 }, 'observer', [], visitor)
  time += 8000
  const seen = room.handle({ command: 'plaza-game', table: 1, operation: 'watch' }, 'observer') as PlazaGameView
  expect(seen.state).toMatchObject({ seat: -1, role: undefined, result: undefined })
  for (let step = 0; step < 20; step++) {
    time += 1000
    const current = request('poll').state
    if (current?.game !== 'harbor-signals' || current.phase === 'finished') break
    if (current.actor !== 0) continue
    const action = current.stage === 'operate' ? { kind: 'harbor', move: 'operate', order: 'repair' } as const
      : { kind: 'harbor', move: current.stage === 'nominate' ? 'partner' : 'accuse', seat: 1 } as const
    room.handle({ command: 'plaza-game', table: 1, operation: 'act', revision: current.revision, action }, 'host')
  }
  expect(request('poll').state).toMatchObject({ phase: 'finished', result: { infiltrator: expect.any(Number) } })
})

it('saves a separate game table type, requires walking to it, and shares one private-view game across accounts', () => {
  const layout: PlazaLayout = { walkers: 0, tables: [
    { id: 1, x: .3, y: .45, game: 'four-symbols' }, { id: 2, x: .7, y: .45, mode: 'classic' },
  ] }
  expect(validPlazaLayout(JSON.parse(JSON.stringify(layout)))).toBe(true)
  expect(validPlazaLayout({ ...layout, tables: [{ ...layout.tables[0], mode: 'classic' }] })).toBe(false)
  let time = 0
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => time, plaza: layout, plazaRandom: () => .22 })
  const visitor = (name: string) => ({ name, skin: '' })
  const request = (account: string, operation: PlazaGameRequest['operation']) =>
    room.handle({ command: 'plaza-game', table: 1, operation } as PlazaGameRequest, account) as FourSymbolResponse
  for (const account of ['one', 'two']) {
    room.handle({ command: 'plaza', }, account, [], visitor(account))
    expect(() => request(account, 'join')).toThrow('走到')
    room.handle({ command: 'plaza-approach-table', table: 1 }, account, [], visitor(account))
    time += 8000
    const waiting = request(account, 'join')
    expect(waiting.members.filter(Boolean)).toHaveLength(account === 'one' ? 1 : 2)
    expect(waiting.state).toBeUndefined()
  }
  expect(() => request('two', 'start')).toThrow('房主')
  const first = request('one', 'start')
  expect(() => request('one', 'watch')).toThrow('桌边观战')
  expect(() => request('visitor', 'watch')).toThrow('桌边观战')
  expect(first.timed).toBe(true)
  expect(first.members.map(member => member?.name)).toEqual(['one', 'two', 'AI 3', 'AI 4'])
  const second = request('two', 'poll')
  expect(second.state?.revision).toBe(first.state?.revision)
  expect(second.state?.draw).toBeUndefined()
  expect(second.state?.hands[0].some(slot => slot.card === null)).toBe(true)
  const seated = room.handle({ command: 'plaza' }, 'one', [], visitor('one')) as PlazaView
  expect(seated.ownGameTable).toBe(1)
  const seats = seated.tables.find(table => table.id === 1)!.gameSeats!
  const ownActor = seats[0]!.actorId!
  const otherActor = seats[1]!.actorId!
  expect(ownActor).toBe(seated.selfActor)
  expect(room.plazaProfileAccount('one', ownActor)).toBeUndefined()
  expect(room.plazaProfileAccount('one', otherActor)).toBe('two')
  expect(room.plazaProfileAccount('visitor', otherActor)).toBeUndefined()
  expect(room.matchLoad().active).toBe(1)
  expect(room.releaseMatchStatus().playerMatches).toBe(1)
  expect(room.playingPlazaGame('one')).toBe(true)
  request('one', 'away')
  time += 62_000
  room.tick()
  expect(room.activePlazaGame('one')).toMatchObject({ table: 1 })
  expect(request('two', 'poll').members[0]).toMatchObject({ name: 'one', away: true })
  const away = room.handle({ command: 'plaza' }, 'one', [], visitor('one')) as PlazaView
  expect(away.actors.find(actor => actor.id === away.self)?.clone).toBe(true)
  room.handle({ command: 'plaza-leave' }, 'one')
  expect(room.activePlazaGame('one')).toMatchObject({ table: 1 })
  expect(request('one', 'resume').members[0]).toMatchObject({ name: 'one', away: undefined })
  request('one', 'surrender')
  expect(room.activePlazaGame('one')).toBeUndefined()
  expect(request('two', 'poll').host).toBe(true)
  expect(request('two', 'poll').timed).toBe(false)
  expect(request('two', 'poll').members[0]).toMatchObject({ name: 'AI 1', ai: true })
  expect(() => request('one', 'reclaim')).toThrow('走到')
  for (const account of ['one', 'visitor']) {
    room.handle({ command: 'plaza-approach-table', table: 1 }, account, [], visitor(account))
    time += 8000
    const plaza = room.handle({ command: 'plaza' }, account, [], visitor(account)) as PlazaView
    expect(!!plaza.tables.find(table => table.id === 1)?.canRejoinGame).toBe(account === 'one')
  }
  expect(() => request('visitor', 'reclaim')).toThrow('原座位')
  const watching = request('visitor', 'watch')
  expect(watching.state).toMatchObject({ seat: -1, claims: [], canWin: false })
  expect(watching.state?.score).toBeUndefined()
  expect(watching.state?.draw).toBeUndefined()
  expect(watching.state?.hands.flat().some(slot => slot.card === null)).toBe(true)
  expect(watching.state?.hands.every((hand, seat) => hand.every(slot =>
    !slot.card || slot.open || watching.state?.result?.winner === seat || slot.card.rank === 0 || typeof slot.card.rank !== 'number'))).toBe(true)
  expect(room.watchingPlazaGame('visitor')).toBe(true)
  expect(request('visitor', 'watch-poll').seat).toBe(-1)
  request('visitor', 'leave-watch')
  expect(room.watchingPlazaGame('visitor')).toBe(false)
  expect(() => request('visitor', 'watch-poll')).toThrow('观战已结束')
  const beforeReclaim = request('two', 'poll').state!
  const returned = request('one', 'reclaim')
  expect(returned.seat).toBe(0)
  expect(returned.host).toBe(false)
  expect(returned.state).toMatchObject({ round: beforeReclaim.round, turn: beforeReclaim.turn, scores: beforeReclaim.scores })
  expect(returned.state!.hands[0].map(slot => slot.river)).toEqual(beforeReclaim.hands[0].map(slot => slot.river))
  expect(() => room.handle({ command: 'plaza-game', table: 1, operation: 'act', revision: beforeReclaim.revision,
    action: { kind: 'reveal', slot: 0 } }, 'one')).toThrow('已失效')
  request('one', 'surrender')
  request('two', 'surrender')
  expect(room.matchLoad().active).toBe(1)
  expect(room.releaseMatchStatus()).toMatchObject({ playerMatches: 0, aiMatches: 1 })
  room.drain()
  for (let step = 0; step < 32 && room.matchLoad().active; step++) room.tick()
  expect(room.matchLoad().active).toBe(0)
  expect((room.handle({ command: 'plaza' }, 'one', [], visitor('one')) as PlazaView)
    .tables.some(table => table.canRejoinGame)).toBe(false)
})

it('reserves the actual wandering guest, waits for arrival, and returns a dismissed guest to the plaza', () => {
  let time = 0
  const fourSymbolRules = { ...defaultFourSymbolRules, threshold: 21000, seconds: 18 }
  const layout: PlazaLayout = { walkers: 2, tables: [{ id: 8, x: .3, y: .45, game: 'four-symbols', fourSymbolRules }] }
  expect(validPlazaLayout(layout)).toBe(true)
  expect(validPlazaLayout({ ...layout, tables: [{ ...layout.tables[0], fourSymbolRules: { ...fourSymbolRules, seconds: 0 } }] })).toBe(false)
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => time, plaza: layout, plazaRandom: () => .22 })
  const visitor = { name: 'host', skin: '' }
  const plaza = () => room.handle({ command: 'plaza' }, 'host', [], visitor) as PlazaView
  const request = (operation: PlazaGameRequest['operation'], payload = {}) =>
    room.handle({ command: 'plaza-game', table: 8, operation, ...payload } as PlazaGameRequest, 'host') as PlazaGameView
  room.handle({ command: 'plaza-approach-table', table: 8 }, 'host', [], visitor)
  time += 5000
  request('join')
  const walker = plaza().actors.find(actor => actor.ai && actor.available && actor.area === 'game-hall')!
  expect(walker).toBeDefined()
  expect(() => room.handle({ command: 'plaza-game', table: 8, operation: 'rules', rules: defaultFourSymbolRules } as unknown as PlazaGameRequest,
    'host')).toThrow('不支持此游戏桌操作')
  const reserved = request('invite', { actorId: walker.id })
  expect(reserved.members[1]).toMatchObject({ name: walker.name, skin: walker.skin, invited: true, arriving: true })
  expect(plaza().actors.find(actor => actor.id === walker.id)?.available).toBe(false)
  expect(() => request('start')).toThrow('受邀人机')
  time += 8000
  expect(request('poll').members[1]?.arriving).toBe(false)
  expect(plaza().tables[0].gameSeats?.[1]).toMatchObject({ skin: walker.skin, arriving: false })
  request('dismiss', { seat: 1 })
  expect(plaza().actors.find(actor => actor.id === walker.id)?.available).toBe(true)
  expect(request('poll').members[1]).toBeNull()
  request('invite', { actorId: walker.id })
  time += 8000
  const started = request('start')
  expect(started.rules).toEqual(fourSymbolRules)
  expect(started.members[1]).toMatchObject({ name: walker.name, ai: true, arriving: false })
  expect(started.members[2]).toMatchObject({ ai: true })
})

it('runs a Bluff Table with a wandering guest, private spectator views, and seat takeover', () => {
  const layout: PlazaLayout = { walkers: 2, tables: [{ id: 11, x: .5, y: .57, game: 'bluff-cards' }] }
  expect(validPlazaLayout(layout)).toBe(true)
  let time = 0
  const room = createRoomService({ key: () => 'unused', seed: () => 10, clock: () => time, plaza: layout, plazaRandom: () => .22 })
  const game = <T extends Omit<PlazaGameRequest, 'command' | 'table'>>(account: string, operation: T) =>
    room.handle({ command: 'plaza-game', table: 11, ...operation } as PlazaGameRequest, account) as PlazaGameView
  const host = { name: 'host', skin: '' }
  const enter = (visitor: typeof host) => {
    room.handle({ command: 'plaza-approach-table', table: 11 }, visitor.name, [], visitor)
    time += 8000
  }
  enter(host)
  game('host', { operation: 'join' })
  const plaza = room.handle({ command: 'plaza' }, 'host', [], host) as PlazaView
  const walker = plaza.actors.find(actor => actor.ai && actor.available && actor.area === 'game-hall')!
  expect(walker).toBeDefined()
  game('host', { operation: 'invite', actorId: walker.id })
  time += 8000
  const started = game('host', { operation: 'start' })
  const state = started.state
  if (state?.game !== 'bluff-cards') throw new Error('Expected Bluff Table')
  expect(started.members[1]).toMatchObject({ name: walker.name, invited: true, arriving: false })
  expect(state).toMatchObject({ actor: 0, counts: [5, 5, 5, 5] })
  const live = game('host', { operation: 'act', revision: state.revision,
    action: { kind: 'bluff', move: 'play', cards: [state.cards[0].id] } })
  expect(live.state).toMatchObject({ actor: 1, claim: { seat: 0, count: 1, closes: false } })
  game('host', { operation: 'away' })
  enter({ name: 'watcher', skin: '' })
  const watched = game('watcher', { operation: 'watch' })
  expect(watched.state).toMatchObject({ seat: -1, cards: [] })
  expect(room.activePlazaGame('host')).toMatchObject({ table: 11, game: 'bluff-cards' })
  expect(game('host', { operation: 'resume' }).state).toMatchObject({ seat: 0, cards: state.cards.slice(1) })
  game('host', { operation: 'surrender' })
  enter(host)
  expect(game('host', { operation: 'reclaim' }).state).toMatchObject({ seat: 0 })
  game('host', { operation: 'surrender' })
  room.drain()
  for (let step = 0; step < 8 && room.matchLoad().active; step++) room.tick()
  expect(room.matchLoad().active).toBe(0)
})
