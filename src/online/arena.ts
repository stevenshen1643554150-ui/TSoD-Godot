import { battleCatalog, collection, packNames } from '../data/collection'
import { publishedRestrictions } from '../data/contentRestrictions'
import type { PlayerId, SeatMap } from '../engine/events'
import { nextRandomState, openingFirstSeat } from '../engine/setup'
import { other } from '../engine/model'
import { queueModeName, type ArenaDraftView, type ArenaMove } from '../data/onlineProtocol'

// In paired AI simulations the opener's advantage was smaller when it also took the first turn.
const banPickRounds = [
  ['p1', 'ban', 1], ['p2', 'ban', 2], ['p1', 'pick', 2], ['p2', 'pick', 1],
  ['p1', 'ban', 1], ['p2', 'pick', 2], ['p1', 'pick', 1],
] as const
export const banPickOrder = banPickRounds.flatMap(([seat, action, total]) =>
  Array.from({ length: total }, (_, completed) => [seat, action, { total, completed }] as const))

const seats = ['p1', 'p2'] as const
export type ArenaDraft = {
  packs: string[]; pool: string[]; banned: string[]; units: SeatMap<string[]>
  lineup: Partial<Record<PlayerId, string[]>>
  cards: SeatMap<string[]>; offers: SeatMap<string[]>
  deadlines: Partial<Record<PlayerId, number>>; poolCards: string[]; randomState: number
  revealUntil: number; untimedSeat?: PlayerId; order: typeof banPickOrder
}

function randomSample<T>(items: readonly T[], count: number, state: { randomState: number }) {
  const remaining = [...items]
  const results: T[] = []
  while (results.length < count && remaining.length) {
    state.randomState = nextRandomState(state.randomState)
    const index = Math.floor(state.randomState / 0x100000000 * remaining.length)
    results.push(remaining.splice(index, 1)[0])
  }
  return results
}

export function createArenaDraft(seed: number, now: number, time: number, prohibited = publishedRestrictions.cards,
  untimedSeat?: PlayerId, firstSeat: PlayerId = openingFirstSeat): ArenaDraft {
  const random = { randomState: seed }
  const eligible = collection.filter(entry => entry.playable && !prohibited.includes(entry.id))
  const otherPacks = Object.keys(packNames).filter(pack => pack !== 'classic')
  const pairs = otherPacks.flatMap((first, index) => otherPacks.slice(index + 1).flatMap(second => {
    const packs = ['classic', first, second]
    const deckPool = eligible.filter(entry => packs.includes(entry.pack))
    return deckPool.filter(entry => entry.kind === 'unit').length >= 16 &&
      new Set(deckPool.filter(entry => entry.kind !== 'unit').map(entry => entry.name)).size >= 13
      ? [{ packs, deckPool }] : []
  }))
  const selected = randomSample(pairs, 1, random)[0]
  if (!selected) throw new Error('当前可用卡牌不足，无法开始' + queueModeName.arena + '。')
  const pool = randomSample(selected.deckPool.filter(entry => entry.kind === 'unit').map(entry => entry.id), 16, random)
  const revealUntil = now + 3000
  const order: typeof banPickOrder = firstSeat === openingFirstSeat ? banPickOrder
    : banPickOrder.map(([seat, action, progress]) => [other(seat), action, progress] as const)
  const draft: ArenaDraft = { packs: selected.packs, pool, banned: [], units: { p1: [], p2: [] }, lineup: {},
    cards: { p1: [], p2: [] }, offers: { p1: [], p2: [] }, deadlines: {},
    poolCards: selected.deckPool.filter(entry => entry.kind !== 'unit').map(entry => entry.id),
    randomState: random.randomState, revealUntil, untimedSeat, order }
  setDraftDeadline(draft, firstSeat, revealUntil + time)
  return draft
}

function setDraftDeadline(draft: ArenaDraft, seat: PlayerId, deadline: number) {
  if (seat !== draft.untimedSeat) draft.deadlines[seat] = deadline
}

const stepOf = (draft: ArenaDraft) => draft.banned.length + draft.units.p1.length + draft.units.p2.length
export const arenaFinished = (draft: ArenaDraft) => seats.every(seat => draft.cards[seat].length === 20)
const availableUnits = (draft: ArenaDraft) => draft.pool.filter(id => !draft.banned.includes(id) &&
  !draft.units.p1.includes(id) && !draft.units.p2.includes(id))

function nextOffer(draft: ArenaDraft, seat: PlayerId, now: number, time: number) {
  const cards = draft.cards[seat]
  if (cards.length === 20) {
    delete draft.deadlines[seat]
    draft.offers[seat] = []
    return
  }
  draft.offers[seat] = randomSample(draft.poolCards.filter(id =>
    cards.filter(card => battleCatalog.cards[card].name === battleCatalog.cards[id].name).length < 2), 4, draft)
  setDraftDeadline(draft, seat, now + time)
}

export function draftMove(draft: ArenaDraft, seat: PlayerId, move: ArenaMove, now: number, time: number) {
  const step = stepOf(draft)
  const turn = draft.order[step]
  if (move.kind === 'ban' || move.kind === 'pick') {
    if (now < draft.revealUntil || turn?.[0] !== seat || turn[1] !== move.kind || move.step !== step ||
        !availableUnits(draft).includes(move.id)) return false
    if (move.kind === 'ban') draft.banned.push(move.id)
    else draft.units[seat].push(move.id)
    draft.deadlines = {}
    const next = draft.order[step + 1]
    if (next) setDraftDeadline(draft, next[0], now + time)
    else seats.forEach(player => nextOffer(draft, player, now, time))
    return true
  }
  if (turn) return false
  if (move.kind === 'order') {
    if (!Array.isArray(move.units) || move.units.length !== 3 || new Set(move.units).size !== 3 ||
        !move.units.every(id => draft.units[seat].includes(id))) return false
    draft.lineup[seat] = [...move.units]
    return true
  }
  if (move.kind !== 'card' || move.step !== draft.cards[seat].length || !draft.offers[seat].includes(move.id)) return false
  draft.cards[seat].push(move.id)
  nextOffer(draft, seat, now, time)
  return true
}

export function advanceArenaDraft(draft: ArenaDraft, now: number, time: number, computer?: PlayerId | 'both', fast = false) {
  const controls = (seat: PlayerId) => computer === seat || computer === 'both'
  const due = (seat: PlayerId, delay: number) => {
    const deadline = draft.deadlines[seat] ?? Infinity
    return fast && controls(seat) && Number.isFinite(deadline) ||
      now >= (controls(seat) ? deadline - Math.max(0, time - delay) : deadline)
  }
  const step = stepOf(draft)
  const turn = draft.order[step]
  if (turn) {
    const [seat, kind] = turn
    if (!due(seat, 600)) return false
    const units = availableUnits(draft)
    const id = controls(seat) ? preferredDraftOption(units, draft, id => {
      const unit = battleCatalog.units[id]
      return unit.baseAttack * 1.4 + unit.baseMaxHealth - (unit.baseSleep ?? 3) +
        Number(!!unit.aura || !!unit.skills.active || !!unit.skills.passive?.length)
    }) : randomSample(units, 1, draft)[0]
    return id !== undefined && draftMove(draft, seat, { kind, step, id }, fast ? Math.max(now, draft.revealUntil) : now, time)
  } else {
    let moved = false
    for (const seat of seats) if (due(seat, 300)) {
      const options = draft.offers[seat]
      const id = controls(seat) ? preferredDraftOption(options, draft, id => {
        const card = battleCatalog.cards[id]
        const already = draft.cards[seat].map(id => battleCatalog.cards[id])
        const repeated = already.some(pick => pick.name === card.name)
        const sameType = already.filter(pick => pick.type === card.type).length
        const flexible = card.effects.some(effect => ['playerCardDamage', 'allCharacterDamage', 'modifyStats', 'draw', 'heal'].includes(effect.handler))
        return (flexible ? 2 : 0) - Number(repeated) - (card.type === 'image' ? sameType * .75 : 0)
      }) : randomSample(options, 1, draft)[0]
      if (id !== undefined && draftMove(draft, seat, { kind: 'card', step: draft.cards[seat].length, id }, now, time)) moved = true
    }
    return moved
  }
}

function preferredDraftOption(options: string[], draft: ArenaDraft, score: (id: string) => number) {
  const ranked = options.map(id => ({ id, value: score(id) }))
  const best = Math.max(...ranked.map(option => option.value))
  return randomSample(ranked.filter(option => option.value === best), 1, draft)[0]?.id
}

export function arenaView(draft: ArenaDraft, viewer: PlayerId, now: number): ArenaDraftView {
  const step = stepOf(draft)
  const turn = draft.order[step]
  return { packs: draft.packs, pool: draft.pool, banned: draft.banned,
    units: { ...draft.units, [viewer]: draft.lineup[viewer] ?? draft.units[viewer] },
    revealUntil: draft.revealUntil, serverTime: now,
    step: turn ? step : draft.cards[viewer].length, action: turn?.[1] ?? 'card', actor: turn?.[0],
    unitStep: turn?.[2],
    deadline: draft.untimedSeat ? undefined : draft.deadlines[turn?.[0] ?? viewer],
    cards: draft.cards[viewer], offers: draft.offers[viewer], opponentCount: draft.cards[other(viewer)].length }
}
