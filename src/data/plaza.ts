import { chooseMatchAiAction } from '../engine/matchAi'
import { decisionOwner } from '../engine/ai'
import { act, createOpeningMatch, legalActions, type SettlementObserver } from '../engine/game'
import type { PlayerId, SeatMap } from '../engine/events'
import type { Action, Catalog, GameState } from '../engine/model'
import { deckErrors, type DeckList } from '../engine/deck'
import type { Economy } from './economy'
import { addCoins, isCoinAmount } from './coins'

export const plazaTables = [1, 2, 3, 4] as const
export type PlazaTableId = typeof plazaTables[number]
export const plazaStepMs = 3000
export const plazaBetMs = 60000
export const plazaSoloBonusPercent = 10

export type PlazaBet = { side: PlayerId; amount: number }
export type PlazaResult = PlayerId | 'draw' | 'cancelled'
export type PlazaNotice = { id: string; table: PlazaTableId; outcome: 'win' | 'loss' | 'draw' | 'cancelled';
  bet: PlazaBet; payout: number; time: number; read?: true }
export type PlazaDeck = DeckList & { id?: string; name: string; englishName?: string; skin?: string }
export type PlazaRosterDeck = PlazaDeck & { id: string; invalidCode?: true }
export type PlazaLineup = SeatMap<PlazaDeck>
export type PlazaTable = {
  id: string; startedAt: number; nextActionAt: number; lineup: PlazaLineup
  game: GameState; bet?: PlazaBet; result?: PlazaResult
  recording?: { seed: number; actions: Action[] }
}
export type PlazaState = { tables: Partial<Record<PlazaTableId, PlazaTable>>; notices: PlazaNotice[]; seatingOrder?: string[] }
export const emptyPlaza: PlazaState = { tables: {}, notices: [] }
const retainNotices = (notices: PlazaNotice[]) => notices.filter((note, index) => !note.read || index < 80)

export function plazaRoster(catalog: Catalog, examples: readonly PlazaRosterDeck[], defaults: readonly PlazaRosterDeck[]) {
  return [...new Map([...defaults, ...examples.filter(deck => !deck.invalidCode && !deckErrors(catalog, deck).length)]
    .map(deck => [deck.id, deck])).values()]
}

const firstSeat = (number: PlazaTableId) => (number - 1) * 2
export const plazaSeatCount = plazaTables.length * 2

export function plazaSeating(roster: readonly PlazaRosterDeck[], plaza: PlazaState) {
  const ids = roster.map(deck => deck.id)
  const pool = [...new Set([...(plaza.seatingOrder ?? []), ...ids])].filter(id => ids.includes(id))
  const seats: (string | undefined)[] = Array(plazaSeatCount).fill(undefined)
  const assigned = new Set<string>()
  function takeSeat(index: number, id: string | undefined) {
    if (!id || assigned.has(id) || !ids.includes(id)) return
    seats[index] = id
    assigned.add(id)
  }
  for (const table of plazaTables) {
    const active = plaza.tables[table]
    if (!active || active.result) continue
    takeSeat(firstSeat(table), active.lineup.p1.id)
    takeSeat(firstSeat(table) + 1, active.lineup.p2.id)
  }
  const previous = plaza.seatingOrder ?? ids
  for (let index = 0; index < seats.length; index++) {
    if (!seats[index]) takeSeat(index, previous[index])
  }
  for (let index = 0; index < seats.length; index++) {
    if (!seats[index]) takeSeat(index, pool.find(id => !assigned.has(id)))
  }
  return [...seats.filter((id): id is string => !!id), ...pool.filter(id => !assigned.has(id))]
}

export function plazaLineups(roster: readonly PlazaRosterDeck[], order: readonly string[]): Record<PlazaTableId, PlazaLineup> {
  const byId = new Map(roster.map(deck => [deck.id, deck]))
  const pair = (index: number): PlazaLineup => ({
    p1: byId.get(order[index % order.length])!, p2: byId.get(order[(index + 1) % order.length])!,
  })
  return { 1: pair(0), 2: pair(2), 3: pair(4), 4: pair(6) }
}

export function rotatePlazaTable(order: readonly string[], table: PlazaTableId) {
  const replacement = order[plazaSeatCount]
  if (!replacement) return [...order]
  const index = firstSeat(table)
  const seats = order.slice(0, plazaSeatCount)
  const departing = seats[index]
  seats[index] = seats[index + 1]
  seats[index + 1] = replacement
  return [...seats, ...order.slice(plazaSeatCount + 1), departing]
}

export function shufflePlazaSeating(roster: readonly PlazaRosterDeck[], plaza: PlazaState, random = Math.random) {
  const order = plazaSeating(roster, plaza)
  const free = order.map((_, index) => index).filter(index => {
    const table = plaza.tables[plazaTables[Math.floor(index / 2)]]
    return !table || !!table.result
  })
  for (let last = free.length - 1; last > 0; last--) {
    const a = free[last]
    const b = free[Math.floor(random() * (last + 1))]
    ;[order[a], order[b]] = [order[b], order[a]]
  }
  return order
}

export function readPlaza(value: unknown): PlazaState {
  if (!value || typeof value !== 'object') return emptyPlaza
  const saved = value as Partial<PlazaState>
  const tables = Object.fromEntries(plazaTables.flatMap(number => {
    const table = saved.tables?.[number]
    if (!table || typeof table.id !== 'string' || !Number.isFinite(table.startedAt) || !Number.isFinite(table.nextActionAt) ||
        typeof table.lineup?.p1?.name !== 'string' || typeof table.lineup?.p2?.name !== 'string' || !table.game?.players?.p1 ||
        !table.game.players.p2 || !Array.isArray(table.game.history) || !Array.isArray(table.game.eventStack) ||
        !Array.isArray(table.game.eventQueue)) return []
    return [[number, table]]
  }))
  const notices = Array.isArray(saved.notices) ? retainNotices(saved.notices.filter(note => typeof note?.id === 'string' &&
    plazaTables.includes(note.table) && isCoinAmount(note.payout) && Number.isSafeInteger(note.bet?.amount))) : []
  const seatingOrder = Array.isArray(saved.seatingOrder) ? [...new Set(saved.seatingOrder.filter(id => typeof id === 'string'))] : undefined
  return { tables, notices, ...(seatingOrder && { seatingOrder }) }
}

export function startPlazaTable(id: string, now: number, seed: number, catalog: Catalog,
  lineup: PlazaLineup): PlazaTable {
  return { id, startedAt: now, nextActionAt: now + plazaStepMs,
    lineup, game: createOpeningMatch(catalog, lineup, seed), recording: { seed, actions: [] } }
}

export const secondsToClose = (table: PlazaTable | undefined, now: number) =>
  table?.result ? 0 : table ? Math.max(0, Math.ceil((table.startedAt + plazaBetMs - now) / 1000)) : plazaBetMs / 1000

export const tableCanWatch = (table: PlazaTable | undefined, now: number) =>
  !!table && (!!table.bet || secondsToClose(table, now) === 0)

export function tableCanTakeBet(table: PlazaTable, now: number) {
  return !table.result && table.game.phase !== 'ended' && now < table.startedAt + plazaBetMs
}

export function setPlazaTable(economy: Economy, number: PlazaTableId, table: PlazaTable): Economy {
  const plaza = economy.plaza ?? emptyPlaza
  return { ...economy, plaza: { ...plaza, tables: { ...plaza.tables, [number]: table } } }
}

export function placePlazaBet(economy: Economy, number: PlazaTableId, startTable: () => PlazaTable, side: PlayerId, amount: number,
  now: number, restart = false) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('请输入正整数金币。')
  if (amount > economy.coins) throw new Error('余额不足。')
  const previous = economy.plaza?.tables[number]
  const table = !previous || (restart && previous.result) ? startTable() : previous
  if (!tableCanTakeBet(table, now)) throw new Error('已经收盘。')
  if (table.bet && table.bet.side !== side) throw new Error('你已为另一名牌手下注。')
  return setPlazaTable({ ...economy, coins: addCoins(economy.coins, -amount) }, number,
    { ...table, bet: { side, amount: (table.bet?.amount ?? 0) + amount } })
}

export const soloPlazaPayout = (stake: number) => addCoins(stake, stake * plazaSoloBonusPercent / 100)

export function settlePlazaTable(economy: Economy, number: PlazaTableId, table: PlazaTable, result: PlazaResult, now: number): Economy {
  const current = economy.plaza?.tables[number]
  if (current?.id !== table.id || current.result) return economy
  const next = setPlazaTable(economy, number, { ...table, result })
  if (!table.bet) return next
  const outcome = result === 'draw' || result === 'cancelled' ? result : result === table.bet.side ? 'win' : 'loss'
  const payout = outcome === 'win' ? soloPlazaPayout(table.bet.amount) : outcome === 'loss' ? 0 : table.bet.amount
  const notice: PlazaNotice = { id: table.id, table: number, outcome, bet: table.bet, payout, time: now }
  return { ...next, coins: addCoins(next.coins, payout),
    plaza: { ...next.plaza!, notices: retainNotices([notice, ...next.plaza!.notices]) } }
}

export function trimLivePlazaHistory(state: GameState): GameState {
  if (state.pendingChoice || state.eventStack.length || state.eventQueue.length) return { ...state, eventTrace: [] }
  const recent = state.history.at(-65)?.sequence ?? -1
  return { ...state, eventTrace: [], history: state.history.filter(event => event.type === 'PLAY_CARD' || event.sequence > recent) }
}

export function advancePlazaTable(economy: Economy, number: PlazaTableId, now: number, catalog: Catalog, observe?: SettlementObserver) {
  const table = economy.plaza?.tables[number]
  if (!table || table.result || now < table.nextActionAt) return economy
  try {
    const { game } = table
    if (game.phase === 'ended') return settlePlazaTable(economy, number, table, game.winner ?? 'draw', now)
    if (game.eventsHalted) return settlePlazaTable(economy, number, table, 'cancelled', now)
    let action = chooseMatchAiAction(game, catalog, { background: true, deck: table.lineup[decisionOwner(game)] })
    if (!action) return settlePlazaTable(economy, number, table, 'cancelled', now)
    let step = act(game, catalog, action, undefined, observe)
    if (!step.ok) {
      const alternatives = legalActions(game, catalog)
      const fallback = alternatives.find(item => item.type === 'END_TURN' ||
        (item.type === 'CHOOSE_OPTION' && item.optionId === 'cipher:decline')) ?? alternatives[0]
      if (fallback) {
        action = fallback
        step = act(game, catalog, fallback, undefined, observe)
      }
    }
    if (!step.ok || step.state.eventsHalted) return settlePlazaTable(economy, number, table, 'cancelled', now)
    const next = trimLivePlazaHistory(step.state)
    const recording = table.recording && { seed: table.recording.seed, actions: [...table.recording.actions, action] }
    const updated = { ...table, game: next, nextActionAt: now + plazaStepMs, recording }
    return next.phase === 'ended' ? settlePlazaTable(economy, number, updated, next.winner ?? 'draw', now)
      : setPlazaTable(economy, number, updated)
  } catch {
    return settlePlazaTable(economy, number, table, 'cancelled', now)
  }
}

export function readBetNotice(economy: Economy, id: string): Economy {
  if (!economy.plaza) return economy
  return { ...economy, plaza: { ...economy.plaza,
    notices: retainNotices(economy.plaza.notices.map(note => note.id === id ? { ...note, read: true } : note)) } }
}

export function betNoticeText(note: PlazaNotice) {
  if (note.outcome === 'win') return '正确下注使你获得 ' + Math.round(note.payout) + ' 金币。'
  if (note.outcome === 'loss') return '错误下注使你失去 ' + note.bet.amount + ' 金币。'
  return (note.outcome === 'draw' ? '对局平局，' : '赌局取消，') + '退还 ' + note.payout + ' 金币。'
}

export type OnlinePlazaBet = PlazaBet & { player: string }
export const onlinePlazaBettingOpen = (completedTurnEnds: number) => completedTurnEnds < 4

export function onlinePlazaPayouts(bets: readonly OnlinePlazaBet[], winner: PlayerId | null) {
  const players = new Map<string, OnlinePlazaBet>()
  for (const bet of bets) {
    const previous = players.get(bet.player)
    if (!Number.isSafeInteger(bet.amount) || bet.amount <= 0 || (previous && previous.side !== bet.side)) {
      throw new Error('无效的下注记录。')
    }
    players.set(bet.player, { ...bet, amount: (previous?.amount ?? 0) + bet.amount })
  }
  if (!winner) return new Map([...players].map(([id, bet]) => [id, bet.amount]))
  const winners = [...players.values()].filter(bet => bet.side === winner)
    .sort((a, b) => a.player < b.player ? -1 : a.player > b.player ? 1 : 0)
  const opposing = [...players.values()].reduce((sum, bet) => sum + (bet.side === winner ? 0 : bet.amount), 0)
  const base = winners.length ? Math.floor(opposing / winners.length) : 0
  const remainder = opposing - base * winners.length
  const result = new Map([...players.keys()].map(id => [id, 0]))
  winners.forEach((bet, index) => result.set(bet.player,
    opposing ? bet.amount + base + Number(index < remainder) : soloPlazaPayout(bet.amount)))
  return result
}
