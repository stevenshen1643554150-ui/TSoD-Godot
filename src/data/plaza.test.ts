import { expect, it } from 'vitest'
import { battleCatalog } from './collection'
import { defaultExampleDecks } from './exampleDecks'
import { readEconomy, writeEconomy, type Economy } from './economy'
import { emptyRank } from './rank'
import { advancePlazaTable, betNoticeText, onlinePlazaBettingOpen, onlinePlazaPayouts, placePlazaBet, plazaBetMs, plazaLineups,
  readBetNotice, readPlaza, secondsToClose, setPlazaTable, settlePlazaTable, startPlazaTable, tableCanWatch,
  emptyPlaza, plazaRoster, plazaSeating, rotatePlazaTable, shufflePlazaSeating, type PlazaNotice, type PlazaResult } from './plaza'

const fresh = (): Economy => ({ coins: 500, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0 })
const roster = plazaRoster(battleCatalog, defaultExampleDecks, defaultExampleDecks)
const lineups = plazaLineups(roster, plazaSeating(roster, emptyPlaza))
const start = (now = 1000) => startPlazaTable('plaza-1', now, 43, battleCatalog, lineups[1])

it('未开桌不运行 AI，四桌在未启动时已有独立套牌和皮肤', () => {
  const economy = fresh()
  expect(advancePlazaTable(economy, 1, 1000000, battleCatalog)).toBe(economy)
  expect(Object.values(lineups).flatMap(lineup => [lineup.p1.name, lineup.p2.name]).every(Boolean)).toBe(true)
  expect(Object.values(lineups).flatMap(lineup => [lineup.p1.cards.length, lineup.p2.cards.length])).toEqual(Array(8).fill(20))
})

it('结算后玩家一离席，玩家二递补，候场队首坐到玩家二', () => {
  const all = roster.slice(0, 10)
  const order = plazaSeating(all, emptyPlaza)
  expect(order).toHaveLength(10)
  const seated = rotatePlazaTable(order, 2)
  expect(seated.slice(0, 8)).toEqual([order[0], order[1], order[3], order[8], ...order.slice(4, 8)])
  expect(seated.slice(8)).toEqual([order[9], order[2]])
  expect(rotatePlazaTable(seated, 2).slice(2, 4)).toEqual([order[8], order[9]])
  expect(plazaSeating(all, readPlaza({ ...emptyPlaza, seatingOrder: seated }))).toEqual(seated)
})

it('一名候场 AI 即可换座，候场为空时保留原对阵', () => {
  const order = plazaSeating(roster.slice(0, 9), emptyPlaza)
  const seated = rotatePlazaTable(order, 1)
  expect(seated.slice(0, 2)).toEqual([order[1], order[8]])
  expect(seated.slice(8)).toEqual([order[0]])
  expect(rotatePlazaTable(order.slice(0, 8), 1)).toEqual(order.slice(0, 8))
})

it('内置示例全部入池，四桌坐满后其余套牌候场', () => {
  const order = plazaSeating(roster, emptyPlaza)
  expect(order.slice(8)).toEqual(defaultExampleDecks.slice(8).map(deck => deck.id))
  expect(order).toHaveLength(defaultExampleDecks.length)
})

it('重排打乱空桌和候场顺序，但保留进行中的对局', () => {
  const active = start()
  const plaza = { ...emptyPlaza, tables: { 1: active } }
  const order = plazaSeating(roster, plaza)
  const shuffled = shufflePlazaSeating(roster, plaza, () => 0)
  expect(shuffled.slice(0, 2)).toEqual(order.slice(0, 2))
  expect(shuffled.slice(2)).not.toEqual(order.slice(2))
  expect(new Set(shuffled)).toEqual(new Set(order))
})

it('每次操作间隔三秒，迟到的定时器不会一次追赶多步', () => {
  const economy = setPlazaTable(fresh(), 1, start())
  expect(advancePlazaTable(economy, 1, 3999, battleCatalog)).toBe(economy)
  const due = advancePlazaTable(economy, 1, 15000, battleCatalog)
  expect(due.plaza?.tables[1]?.nextActionAt).toBe(18000)
  expect(due.plaza?.tables[1]?.game).not.toEqual(economy.plaza?.tables[1]?.game)
  expect(advancePlazaTable(due, 1, 15001, battleCatalog)).toBe(due)
})

it('先验金币再开桌，只允许开局 60 秒内向同一边追加', () => {
  let launched = 0
  const launch = () => { launched++; return start() }
  expect(() => placePlazaBet(fresh(), 1, launch, 'p1', 501, 1000)).toThrow('余额不足')
  expect(launched).toBe(0)
  const started = placePlazaBet(fresh(), 1, launch, 'p1', 100, 1000)
  const last = 1000 + plazaBetMs - 1
  expect(secondsToClose(started.plaza?.tables[1], last)).toBe(1)
  expect(() => placePlazaBet(started, 1, launch, 'p2', 11, last)).toThrow('另一名')
  const raised = placePlazaBet(started, 1, launch, 'p1', 11, last)
  expect(raised).toMatchObject({ coins: 389, plaza: { tables: { 1: { bet: { amount: 111 } } } } })
  expect(() => placePlazaBet(raised, 1, launch, 'p1', 1, last + 1)).toThrow('已经收盘')
  expect(launched).toBe(1)
})

it('收盘前下注才有观战权，收盘后可直接观战', () => {
  const table = start()
  expect(tableCanWatch(undefined, 100000)).toBe(false)
  expect(tableCanWatch(table, 1000 + plazaBetMs - 1)).toBe(false)
  expect(tableCanWatch(table, 1000 + plazaBetMs)).toBe(true)
  const placed = placePlazaBet(fresh(), 1, start, 'p1', 1, 1000)
  expect(tableCanWatch(placed.plaza!.tables[1], 1000)).toBe(true)
  const settled = settlePlazaTable(placed, 1, placed.plaza!.tables[1]!, 'p1', 4000)
  expect(() => placePlazaBet(settled, 1, start, 'p1', 1, 4000)).toThrow('已经收盘')
  const restarted = placePlazaBet(settled, 1, () => ({ ...start(4000), id: 'new-game' }), 'p2', 3, 4000, true)
  expect(restarted.plaza!.tables[1]).toMatchObject({ id: 'new-game', bet: { side: 'p2', amount: 3 } })
})

it.each([['p1', 110, 'win'], ['p2', 0, 'loss'], ['draw', 100, 'draw'], ['cancelled', 100, 'cancelled']] as const)
('下注后结算 %s，金币与通知只记一次', (result: PlazaResult, payout, outcome) => {
  const economy = placePlazaBet(fresh(), 1, start, 'p1', 100, 1000)
  const table = economy.plaza!.tables[1]!
  table.game = result === 'cancelled' ? { ...table.game, eventsHalted: true }
    : { ...table.game, phase: 'ended', winner: result === 'draw' ? null : result }
  const done = advancePlazaTable(economy, 1, 4000, battleCatalog)
  expect(done).toMatchObject({ coins: 400 + payout, plaza: { notices: [{ outcome, payout }], tables: { 1: { result } } } })
  expect(advancePlazaTable(done, 1, 10000, battleCatalog)).toBe(done)
  let saved = ''
  writeEconomy({ setItem: (_key, value) => { saved = value } }, done)
  expect(readEconomy(undefined, { getItem: () => saved })).toEqual(done)
})

it('正式 AI 可在多次分步结算后结束开过的桌，余额不会因观战增长', () => {
  let economy = setPlazaTable(fresh(), 1, start())
  for (let i = 1; i <= 450 && !economy.plaza?.tables[1]?.result; i++) {
    economy = advancePlazaTable(economy, 1, 1000 + 3000 * i, battleCatalog)
  }
  expect(economy.plaza?.tables[1]?.game.phase).toBe('ended')
  expect(economy.coins).toBe(500)
  expect(economy.plaza?.notices).toEqual([])
  expect(Object.keys(economy.plaza!.tables)).toEqual(['1'])
})

it('下注 1 金币猜中返还 1.1，存档保留小数并能累计为整金币', () => {
  let economy = { ...fresh(), coins: 1 }
  for (let i = 0; i < 10; i++) {
    const table = { ...start(), id: 'small-bet-' + i }
    const placed = placePlazaBet(setPlazaTable(economy, 1, table), 1, start, 'p1', 1, 1000)
    const settled = settlePlazaTable(placed, 1, placed.plaza!.tables[1]!, 'p1', 4000)
    let saved = ''
    writeEconomy({ setItem: (_key, value) => { saved = value } }, settled)
    economy = readEconomy(undefined, { getItem: () => saved })
    expect(economy.coins).toBe((11 + i) / 10)
    expect(economy.plaza?.notices[0]?.payout).toBe(1.1)
    expect(betNoticeText(economy.plaza!.notices[0])).toBe('正确下注使你获得 1 金币。')
  }
  expect(economy.coins).toBe(2)
})

it('返还通知按最接近的整金币显示，账本仍保留半枚金币', () => {
  const placed = placePlazaBet(fresh(), 1, start, 'p1', 5, 1000)
  const settled = settlePlazaTable(placed, 1, placed.plaza!.tables[1]!, 'p1', 4000)
  expect(settled.coins).toBe(500.5)
  expect(betNoticeText(settled.plaza!.notices[0])).toBe('正确下注使你获得 6 金币。')
  expect(() => placePlazaBet(settled, 2, start, 'p1', 501, 1000)).toThrow('余额不足')
  expect(onlinePlazaPayouts([{ player: 'A', side: 'p1', amount: 1 }], 'p1').get('A')).toBe(1.1)
})

it('未关闭的旧通告始终保留，关闭只影响指定通告', () => {
  const notices: PlazaNotice[] = Array.from({ length: 81 }, (_, index) => ({
    id: 'notice-' + index, table: 1, outcome: 'win', bet: { side: 'p1', amount: 1 }, payout: 1.1, time: 100 - index,
  }))
  const table = placePlazaBet(fresh(), 1, start, 'p1', 1, 1000)
  table.plaza!.notices = notices
  const settled = settlePlazaTable(table, 1, table.plaza!.tables[1]!, 'p1', 4000)
  expect(readPlaza(settled.plaza).notices).toHaveLength(82)
  const closed = readBetNotice(settled, 'notice-0')
  expect(closed.plaza?.notices.filter(note => note.read).map(note => note.id)).toEqual(['notice-0'])
  expect(closed.plaza?.notices.at(-1)?.id).toBe('notice-80')
})

it('联机四次回合结束前下注，双方对赌取回本金并平分对立池', () => {
  expect(onlinePlazaBettingOpen(3)).toBe(true)
  expect(onlinePlazaBettingOpen(4)).toBe(false)
  const bets = [
    { player: 'B', side: 'p1', amount: 30 }, { player: 'A', side: 'p1', amount: 5 },
    { player: 'A', side: 'p1', amount: 5 }, { player: 'C', side: 'p2', amount: 21 },
  ] as const
  expect(Object.fromEntries(onlinePlazaPayouts(bets, 'p1'))).toEqual({ A: 21, B: 40, C: 0 })
  expect(Object.fromEntries(onlinePlazaPayouts(bets, null))).toEqual({ A: 10, B: 30, C: 21 })
  expect(Object.fromEntries(onlinePlazaPayouts(bets.slice(0, 3), 'p1'))).toEqual({ A: 11, B: 33 })
})
