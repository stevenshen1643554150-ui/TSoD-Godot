export const fourSymbolColors = ['绿', '白', '红', '黑'] as const
export const fourSymbolSpecials = ['天', '地', '人'] as const
export type FourSymbolRank = number | typeof fourSymbolSpecials[number]
export type FourSymbolCard = { id: number; color: number; rank: FourSymbolRank }
export type FourSymbolRules = {
  threshold: number; showHand: boolean; extraTurn: boolean; claimWin: boolean; recycle: boolean; seconds: number
}
export const defaultFourSymbolRules: FourSymbolRules = {
  threshold: 15000, showHand: true, extraTurn: false, claimWin: true, recycle: false, seconds: 10,
}
export type FourSymbolSlot = { card: FourSymbolCard; river: { card: FourSymbolCard; direct: boolean }[]; open: boolean; muted: boolean; seen: boolean }
type Phase = 'turn' | 'claim' | 'win' | 'result' | 'finished'
type Discard = { seat: number; slot: number; card: FourSymbolCard }
type Claim = { seat: number; slots: number[] }
type Win = { seat: number; source?: number; opening?: boolean }
export type FourSymbolAction =
  | { kind: 'place'; slot: number; direct: boolean }
  | { kind: 'claim' | 'mute' | 'reveal'; slot: number }
  | { kind: 'pass' | 'win' }
  | { kind: 'next' }
export type FourSymbolResult = { winner?: number; source?: number; value: number; total: number; payments: number[] }
export type FourSymbolSound = 'deal' | 'draw' | 'replace' | 'discard' | 'claim' | 'win' | 'drawnHand'

export function validFourSymbolRules(value: unknown): value is FourSymbolRules {
  if (!value || typeof value !== 'object') return false
  const rules = value as FourSymbolRules
  return Number.isInteger(rules.threshold) && rules.threshold % 1000 === 0 && rules.threshold >= 1000 && rules.threshold <= 100000 &&
    Number.isInteger(rules.seconds) && rules.seconds >= 5 && rules.seconds <= 120 &&
    typeof rules.showHand === 'boolean' && typeof rules.extraTurn === 'boolean' &&
    typeof rules.claimWin === 'boolean' && typeof rules.recycle === 'boolean'
}

export function fourSymbolDeck(): FourSymbolCard[] {
  const ranks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...fourSymbolSpecials]
  return Array.from({ length: 104 }, (_, id) => ({ id, color: Math.floor(id / 13) % 4, rank: ranks[id % 13] }))
}

const isNumberCard = (card: FourSymbolCard): card is FourSymbolCard & { rank: number } => typeof card.rank === 'number'
const isPublic = (slot: FourSymbolSlot) => slot.open || slot.card.rank === 0 || !isNumberCard(slot.card)
const nextSeat = (seat: number) => (seat + 1) % 4
const inSeatOrder = (seat: number) => Array.from({ length: 4 }, (_, offset) => (seat + offset) % 4)
const makeSlot = (card: FourSymbolCard): FourSymbolSlot => ({ card, river: [], open: false, seen: false, muted: false })

export function fourSymbolScore(slots: readonly FourSymbolSlot[], color: number, options: { claimed?: boolean; opening?: boolean } = {}) {
  const cards = slots.map(slot => slot.card)
  const ranks = cards.map(card => card.rank)
  const numbers = ranks.every(rank => typeof rank === 'number')
  const allSpecials = ranks.every(rank => typeof rank !== 'number')
  const legal = slots.length === 9 && (allSpecials || numbers && ranks.every((rank, index) => !index || ranks[index - 1] >= rank))
  const counts = new Map<FourSymbolRank, number>()
  for (const rank of ranks) if (typeof rank === 'number' || allSpecials) counts.set(rank, (counts.get(rank) ?? 0) + 1)
  const colorCount = cards.filter(card => card.color === color).length
  const ownColor = 500 * colorCount * (colorCount + 1)
  const repeats = [...counts.values()].reduce((sum, count) => sum + 500 * count * (count - 1), 0)
  const clean = options.claimed || slots.some(slot => slot.open && slot.card.rank !== 0) ? 0 : 10000
  const hands: { name: string; bonus: number }[] = []
  function add(name: string, bonus: number, applies: boolean) {
    if (applies) hands.push({ name, bonus })
  }
  if (slots.length === 9) {
    add('九连阶', 3, numbers && ranks.every((rank, index) => !index || ranks[index - 1] - rank === 1))
    add('八重山', 1, numbers && [...counts.values()].includes(8))
    add('四方归一', 2, colorCount === 9)
    add('两极分明', 2, numbers && ranks.every(rank => rank === 0 || rank === 1 || rank === 8 || rank === 9) &&
      ranks.some(rank => rank <= 1) && ranks.some(rank => rank >= 8))
    add('九重天', 4, allSpecials)
    add('天地人和', 4, fourSymbolSpecials.every(rank => counts.get(rank) === 3))
    add('完全破门清', 2, slots.every(slot => slot.open || slot.card.rank === 0))
    add('同花顺', 1, fourSymbolColors.some((_, suit) => {
      const values = new Set(cards.filter(card => card.color === suit).map(card => card.rank))
      return Array.from({ length: 6 }, (_, start) => start).some(start =>
        [0, 1, 2, 3, 4].every(offset => values.has(start + offset)))
    }))
    add('全奇', 1, numbers && ranks.every(rank => rank % 2 === 1))
    add('全偶', 1, numbers && ranks.every(rank => rank % 2 === 0))
    add('四对', 1, numbers && [...counts.values()].reduce((sum, count) => sum + Math.floor(count / 2), 0) === 4)
    add('四色同数', 1, [...counts].some(([rank, count]) => typeof rank === 'number' && count >= 4 &&
      new Set(cards.filter(card => card.rank === rank).map(card => card.color)).size === 4))
    const open = slots.filter(isPublic).map(slot => slot.card)
    const rank = open[0]?.rank
    add('魑魅魍魉', rank === 0 ? 1 : rank === 9 ? 3 : 2, open.length === 4 && typeof rank === 'number' &&
      open.every(card => card.rank === rank) && new Set(open.map(card => card.color)).size === 4)
    let ceiling = 9
    for (const slot of slots) {
      ceiling = slot.river.reduce((best, item) => isNumberCard(item.card) && item.card.rank <= ceiling ? Math.max(best, item.card.rank) : best, -1)
      if (ceiling < 0) break
    }
    add('明河九序', 1, ceiling >= 0)
    add('一生万物', 4, !!options.opening && legal)
  }
  const multiplier = 1 + hands.reduce((sum, hand) => sum + hand.bonus, 0)
  return { legal, value: (ownColor + repeats + clean) * multiplier, ownColor, repeats, clean, multiplier, hands }
}

export function fourSymbolClaimSlots(slots: readonly FourSymbolSlot[], card: FourSymbolCard): number[] {
  if (!isNumberCard(card) || card.rank === 0) return []
  const rank = card.rank
  return slots.flatMap((slot, index) => {
    if (isNumberCard(slot.card) || slot.muted) return []
    const left = slots[index - 1]?.card
    const right = slots[index + 1]?.card
    return (!left || isNumberCard(left) && left.rank >= rank) && (!right || isNumberCard(right) && right.rank <= rank) ? [index] : []
  })
}

function shuffled<T>(items: T[], random: () => number) {
  for (let index = items.length - 1; index > 0; index--) {
    const selected = Math.floor(random() * (index + 1))
    const item = items[index]
    items[index] = items[selected]
    items[selected] = item
  }
  return items
}

export class FourSymbolGame {
  readonly scores = [30000, 30000, 30000, 30000]
  round = 0
  phase: Phase = 'result'
  turn = 0
  hands: FourSymbolSlot[][] = []
  deck: FourSymbolCard[] = []
  draw?: FourSymbolCard
  discard?: Discard
  claims: Claim[] = []
  prepared = new Map<number, number>()
  winning: Win[] = []
  result?: FourSymbolResult
  revision = 0
  deadline = 0
  private nextTurn = 0
  private extraReturn?: number
  private sounds: { id: number; kind: FourSymbolSound }[] = []

  constructor(public rules: FourSymbolRules = defaultFourSymbolRules, private readonly random = Math.random, now = Date.now()) {
    this.deal(now)
  }

  color(seat: number) { return (seat - this.round + 4) % 4 }
  get actor() { return this.phase === 'claim' ? this.claims[0]?.seat : this.phase === 'win' ? this.winning[0]?.seat :
    this.phase === 'turn' ? this.turn : undefined }

  private phaseAt(phase: Phase, now: number) { this.phase = phase; this.deadline = now + this.rules.seconds * 1000 }

  private sound(kind: FourSymbolSound) {
    const id = (this.sounds.at(-1)?.id ?? 0) + 1
    this.sounds = [...this.sounds.slice(-11), { id, kind }]
  }

  private deal(now: number) {
    this.sound('deal')
    this.deck = shuffled(fourSymbolDeck(), this.random)
    this.hands = [[], [], [], []]
    this.result = undefined
    this.discard = undefined
    this.extraReturn = undefined
    for (let slot = 0; slot < 9; slot++) {
      for (const seat of inSeatOrder(this.round)) this.hands[seat].push(makeSlot(this.deck.shift()!))
    }
    this.winning = inSeatOrder(this.round).filter(seat => this.canWin(seat)).map(seat => ({ seat, opening: true }))
    this.turn = this.round
    this.nextTurn = this.round
    if (this.winning.length) this.phaseAt('win', now)
    else this.beginTurn(this.round, now)
  }

  private beginTurn(seat: number, now: number) {
    this.discard = undefined
    if (!this.deck.length && this.rules.recycle) {
      this.deck = shuffled(this.hands.flatMap(hand => hand.flatMap(slot => slot.river.splice(0).map(item => item.card))), this.random)
    }
    this.draw = this.deck.shift()
    this.turn = seat
    if (this.draw) {
      this.sound('draw')
      this.phaseAt('turn', now)
    }
    else this.finish({ value: 0, total: 0, payments: [0, 0, 0, 0] }, now)
  }

  score(seat: number, win = this.winning.find(item => item.seat === seat)) {
    return fourSymbolScore(this.hands[seat], this.color(seat), { claimed: win?.source !== undefined, opening: win?.opening })
  }

  private canWin(seat: number, win?: Win) {
    const score = this.score(seat, win)
    return score.legal && score.value >= this.rules.threshold
  }

  private openClaims(now: number) {
    const discard = this.discard!
    this.claims = inSeatOrder(nextSeat(discard.seat)).slice(0, 3)
      .map(seat => ({ seat, slots: fourSymbolClaimSlots(this.hands[seat], discard.card) })).filter(claim => claim.slots.length)
    this.prepared.clear()
    this.nextClaim(now)
  }

  private nextClaim(now: number) {
    const first = this.claims[0]
    if (!first) return this.beginTurn(this.nextTurn, now)
    const prepared = this.prepared.get(first.seat)
    if (prepared !== undefined) return this.acceptClaim(first.seat, prepared, now)
    this.phaseAt('claim', now)
  }

  private claimedHand(seat: number, index: number, card: FourSymbolCard) {
    return this.hands[seat].map((slot, position) => position === index ? { ...makeSlot(card), open: true,
      river: [...slot.river, { card: slot.card, direct: false }] } : Math.abs(position - index) === 1 ? { ...slot, open: true } : slot)
  }

  private acceptClaim(seat: number, index: number, now: number) {
    const discard = this.discard!
    const river = this.hands[discard.seat][discard.slot].river
    river.splice(river.findIndex(item => item.card.id === discard.card.id), 1)
    this.hands[seat] = this.claimedHand(seat, index, discard.card)
    this.sound('claim')
    this.claims = []
    this.prepared.clear()
    this.discard = undefined
    if (this.rules.extraTurn) {
      this.extraReturn = this.nextTurn
      this.nextTurn = seat
    }
    const win = { seat, source: discard.seat }
    if (this.rules.claimWin && this.canWin(seat, win)) {
      this.winning = [win]
      this.phaseAt('win', now)
    } else this.beginTurn(this.nextTurn, now)
  }

  private finish(result: FourSymbolResult, now: number) {
    this.sound(result.winner === undefined ? 'drawnHand' : 'win')
    this.result = result
    this.draw = undefined
    this.discard = undefined
    this.winning = []
    this.phaseAt(this.round === 3 ? 'finished' : 'result', now)
  }

  private settle(win: Win, now: number) {
    const value = this.score(win.seat, win).value
    const total = win.seat === this.round ? value * 1.5 : value
    const payments = [0, 0, 0, 0]
    if (win.source !== undefined) payments[win.source] = total
    else {
      for (const seat of inSeatOrder(this.round).filter(seat => seat !== win.seat)) {
        payments[seat] = Math.floor(total * (win.seat === this.round ? 1 / 3 : seat === this.round ? .5 : .25))
      }
      const remainder = total - payments.reduce((sum, amount) => sum + amount, 0)
      payments[nextSeat(win.seat)] += remainder
    }
    payments.forEach((amount, seat) => { this.scores[seat] -= amount })
    this.scores[win.seat] += total
    this.finish({ winner: win.seat, source: win.source, value, total, payments }, now)
  }

  act(seat: number, action: FourSymbolAction, now: number): boolean {
    if (!this.hands[seat] || !action || typeof action !== 'object') return false
    const slot = 'slot' in action && Number.isInteger(action.slot) ? this.hands[seat][action.slot] : undefined
    if (action.kind === 'reveal' && slot) slot.seen = true
    else if (action.kind === 'mute' && slot && this.phase === 'turn' && !isNumberCard(slot.card)) slot.muted = !slot.muted
    else if (action.kind === 'place' && slot && typeof action.direct === 'boolean' && this.phase === 'turn' && this.turn === seat && this.draw) {
      const card = action.direct ? this.draw : slot.card
      slot.river.push({ card, direct: action.direct })
      if (!action.direct) this.hands[seat][action.slot] = { ...makeSlot(this.draw), river: slot.river, seen: true }
      this.sound(action.direct ? 'discard' : 'replace')
      this.draw = undefined
      this.discard = { seat, slot: action.slot, card }
      this.nextTurn = this.extraReturn ?? nextSeat(seat)
      this.extraReturn = undefined
      if (!action.direct && this.canWin(seat)) {
        this.winning = [{ seat }]
        this.phaseAt('win', now)
      } else this.openClaims(now)
    } else if (action.kind === 'claim' && slot && this.phase === 'claim' &&
      this.claims.some(claim => claim.seat === seat && claim.slots.includes(action.slot))) {
      if (this.actor === seat) this.acceptClaim(seat, action.slot, now)
      else if (this.prepared.get(seat) === action.slot) this.prepared.delete(seat)
      else this.prepared.set(seat, action.slot)
    } else if (action.kind === 'pass' && seat === this.actor && this.phase === 'claim') {
      this.claims.shift()
      this.nextClaim(now)
    } else if (seat === this.actor && this.phase === 'win' && (action.kind === 'win' || action.kind === 'pass')) {
      const win = this.winning.shift()!
      if (action.kind === 'win' && this.canWin(seat, win)) this.settle(win, now)
      else if (this.winning.length) this.phaseAt('win', now)
      else if (this.discard) this.openClaims(now)
      else this.beginTurn(this.nextTurn, now)
    } else if (action.kind === 'next' && this.phase === 'result') {
      this.round++
      this.deal(now)
    } else return false
    this.revision++
    return true
  }

  private merit(hand: FourSymbolSlot[], seat: number) {
    const score = fourSymbolScore(hand, this.color(seat))
    const virtual = hand.map((slot, index) => isNumberCard(slot.card) ? slot.card.rank : 9 - index)
    let disorder = 0
    for (let left = 0; left < 9; left++) for (let right = left + 1; right < 9; right++) {
      if (virtual[left] < virtual[right]) disorder += 7 + virtual[right] - virtual[left]
    }
    const specials = hand.filter(slot => !isNumberCard(slot.card)).length
    return (score.legal ? score.value >= this.rules.threshold ? 10000 : 1000 : 0) + Math.min(score.value, 100000) / 4000 -
      disorder - specials * 10 - virtual.reduce((sum, rank, index) => sum + Math.abs(9 - index - rank), 0) / 3
  }

  automate(now: number, computer: boolean) {
    const seat = this.actor
    if (seat === undefined) return false
    if (this.phase === 'win') return this.act(seat, { kind: computer ? 'win' : 'pass' }, now)
    if (this.phase === 'claim') {
      const base = this.merit(this.hands[seat], seat)
      const best = computer && this.claims[0].slots.map(slot => {
        const hand = this.claimedHand(seat, slot, this.discard!.card)
        const score = fourSymbolScore(hand, this.color(seat), { claimed: true })
        return { slot, merit: score.legal && this.rules.claimWin && score.value >= this.rules.threshold ? 20000 : this.merit(hand, seat) }
      }).sort((a, b) => b.merit - a.merit)[0]
      return this.act(seat, best && best.merit > base + 2 ? { kind: 'claim', slot: best.slot } : { kind: 'pass' }, now)
    }
    const hand = this.hands[seat]
    const base = this.merit(hand, seat)
    const choices = hand.map((_, slot) => ({ slot, merit: this.merit(hand.map((current, position) =>
      position === slot ? { ...makeSlot(this.draw!), river: current.river } : current), seat) }))
    choices.sort((a, b) => b.merit - a.merit)
    return this.act(seat, { kind: 'place', slot: choices[0].slot, direct: computer && choices[0].merit <= base }, now)
  }

  view(seat: number) {
    const score = seat >= 0 ? this.score(seat) : undefined
    const claimSlots = this.phase === 'claim' ? this.claims.find(claim => claim.seat === seat)?.slots ?? [] : []
    return {
      game: 'four-symbols' as const, phase: this.phase, round: this.round, actor: this.actor, turn: this.turn, seat, score, scores: [...this.scores],
      sounds: this.sounds,
      revision: this.revision, deadline: this.deadline, result: this.result, remaining: this.deck.length,
      discard: this.discard, upcoming: this.deck.slice(0, 5).map(card => card.rank === 0 || !isNumberCard(card) ? card : null),
      draw: this.turn === seat && this.phase === 'turn' ? this.draw : undefined,
      handScore: this.winning[0]?.seat === seat ? this.score(seat, this.winning[0]) : undefined,
      canWin: this.winning[0]?.seat === seat && this.canWin(seat, this.winning[0]), prepared: this.prepared.get(seat),
      claims: claimSlots.map(slot => ({ slot, score: fourSymbolScore(this.claimedHand(seat, slot, this.discard!.card), this.color(seat), { claimed: true }) })),
      hands: this.hands.map((hand, owner) => hand.map(slot => ({
        card: isPublic(slot) || this.result?.winner === owner || owner === seat && (this.rules.showHand || slot.seen) ? slot.card : null,
        open: slot.open, river: slot.river, muted: owner === seat && slot.muted,
      }))),
    }
  }
}

export type FourSymbolView = ReturnType<FourSymbolGame['view']>
