export const bluffSuits = ['月', '焰', '羽'] as const
export type BluffSuit = typeof bluffSuits[number]
export type BluffCard = { id: number; suit: BluffSuit }
export type BluffAction = { kind: 'bluff'; move: 'play'; cards: number[] }
  | { kind: 'bluff'; move: 'challenge' | 'accept' }
export const bluffRounds = 5
export const bluffPlayLimit = 3
const copies = 8
const deckSize = copies * bluffSuits.length
const handSize = 5
const roundBonus = 2
const nextSeat = (seat: number) => (seat + 1) % 4
type Packet = { seat: number; cards: BluffCard[] }
type Reveal = { seat: number; cards?: BluffCard[]; challenger?: number; winner: number; truthful?: boolean; bonus: boolean }
type Phase = 'turn' | 'result' | 'finished'

function choose(n: number, k: number) {
  if (k < 0 || k > n) return 0
  let value = 1
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i
  return value
}

// Model the claimant's unknown hand before the play. A player with enough matching
// cards usually tells the truth, but may bluff to save them.
export function bluffTruthProbability(known: readonly BluffCard[], suit: BluffSuit, hand: number, count: number) {
  const unseen = deckSize - known.length
  const matches = copies - known.filter(card => card.suit === suit).length
  let enough = 0
  for (let matching = count; matching <= Math.min(matches, hand); matching++) {
    enough += choose(matches, matching) * choose(unseen - matches, hand - matching)
  }
  return Math.min(1, enough / choose(unseen, hand)) * .9
}

type Estimate = { action: BluffAction; mean: number; deviation: number }
function estimate(action: BluffAction, chance: number, outcome: number, otherwise: number): Estimate {
  return { action, mean: chance * outcome + (1 - chance) * otherwise,
    deviation: Math.abs(outcome - otherwise) * Math.sqrt(chance * (1 - chance)) }
}

function decide(candidates: Estimate[], random: () => number) {
  const best = candidates.reduce((a, b) => a.mean >= b.mean ? a : b)
  let choice = best
  let sampled = -Infinity
  for (const candidate of candidates) {
    const gap = best.mean - candidate.mean
    const deviation = Math.max(best.deviation, candidate.deviation)
    if (gap > deviation) continue
    const value = candidate.mean + (2 * random() - 1) * deviation
    if (value > sampled) { sampled = value; choice = candidate }
  }
  return choice.action
}

export class BluffGame {
  readonly rules = { seconds: 25 }
  private readonly openingSeat: number
  private hands: BluffCard[][] = []
  private packets: Packet[] = []
  private scores = [0, 0, 0, 0]
  private result?: Reveal
  phase: Phase = 'turn'
  round = 0
  revision = 0
  deadline = 0
  private turn = 0

  constructor(private readonly random: () => number, now: number) {
    this.openingSeat = Math.floor(random() * 4)
    this.deal(now)
  }

  get actor() { return this.phase === 'turn' ? this.turn : undefined }
  private get suit() { return bluffSuits[(this.openingSeat + this.round) % bluffSuits.length] }
  private get latest() { return this.packets.at(-1) }
  private get closingClaim() { return !!this.latest && !this.hands[this.latest.seat].length }

  private deal(now: number) {
    const deck = Array.from({ length: deckSize }, (_, id) => ({ id, suit: bluffSuits[Math.floor(id / copies)] }))
    for (let i = deck.length - 1; i > 0; i--) {
      const position = Math.floor(this.random() * (i + 1))
      ;[deck[i], deck[position]] = [deck[position], deck[i]]
    }
    this.hands = this.scores.map((_, seat) => deck.slice(seat * handSize, (seat + 1) * handSize))
    this.packets = []
    this.result = undefined
    this.phase = 'turn'
    this.begin((this.openingSeat + this.round) % 4, now)
  }

  private begin(seat: number, now: number) {
    this.turn = seat
    this.deadline = now + this.rules.seconds * 1000
  }

  private settle(packet: Packet, now: number, challenger?: number) {
    const truthful = challenger === undefined ? undefined : packet.cards.every(card => card.suit === this.suit)
    const winner = challenger === undefined || truthful ? packet.seat : challenger
    if (challenger !== undefined) {
      this.scores[winner]++
      this.scores[winner === packet.seat ? challenger : packet.seat]--
    }
    const bonus = winner === packet.seat && this.closingClaim
    if (bonus) this.scores[winner] += roundBonus
    this.result = { seat: packet.seat, cards: challenger === undefined ? undefined : packet.cards, challenger, truthful, winner, bonus }
    this.phase = this.round + 1 === bluffRounds ? 'finished' : 'result'
    this.deadline = now + 8000
  }

  act(seat: number, action: BluffAction | { kind: 'next' }, now: number): boolean {
    if (!this.hands[seat] || !action || typeof action !== 'object') return false
    if (action.kind === 'next' && this.phase === 'result') {
      this.round++
      this.deal(now)
    } else if (action.kind === 'bluff' && seat === this.actor) {
      if (action.move === 'challenge' && this.latest) this.settle(this.latest, now, seat)
      else if (action.move === 'accept' && this.latest && this.closingClaim) this.settle(this.latest, now)
      else if (action.move === 'play' && !this.closingClaim) {
        const ids = action.cards
        if (!Array.isArray(ids) || !ids.length || ids.length > bluffPlayLimit || new Set(ids).size !== ids.length) return false
        const cards = this.hands[seat].filter(card => ids.includes(card.id))
        if (cards.length !== ids.length) return false
        this.hands[seat] = this.hands[seat].filter(card => !ids.includes(card.id))
        this.packets.push({ seat, cards })
        this.begin(nextSeat(seat), now)
      } else return false
    } else return false
    this.revision++
    return true
  }

  automate(now: number, computer: boolean) {
    const seat = this.actor
    if (seat === undefined) return false
    const hand = this.hands[seat]
    const honest = hand.filter(card => card.suit === this.suit)
    const extra = hand.filter(card => card.suit !== this.suit)
    if (!computer) return this.act(seat, this.closingClaim ? { kind: 'bluff', move: 'accept' }
      : { kind: 'bluff', move: 'play', cards: [(honest[0] ?? hand[0]).id] }, now)

    const candidates: Estimate[] = []
    const previous = this.latest
    if (previous) {
      const known = [...hand, ...this.packets.filter(packet => packet.seat === seat).flatMap(packet => packet.cards)]
      const count = previous.cards.length
      const truthful = bluffTruthProbability(known, this.suit, this.hands[previous.seat].length + count, count)
      candidates.push(estimate({ kind: 'bluff', move: 'challenge' }, truthful, this.closingClaim ? -4 : -2, 2))
    }
    if (this.closingClaim) candidates.push(estimate({ kind: 'bluff', move: 'accept' }, 1, -roundBonus, 0))
    else for (let count = 1; count <= Math.min(bluffPlayLimit, hand.length); count++) {
      const finishing = count === hand.length
      const publicTruth = bluffTruthProbability([], this.suit, hand.length, count)
      const challenged = .15 + (1 - publicTruth) * .55 + (finishing ? .15 : 0)
      for (let matches = Math.max(0, count - extra.length); matches <= Math.min(count, honest.length); matches++) {
        const cards = [...honest.slice(0, matches), ...extra.slice(0, count - matches)].map(card => card.id)
        const continued = finishing ? roundBonus : .35 * count - .15 * matches
        const challengedValue = matches === count ? 2 + (finishing ? roundBonus : 0) : -2
        candidates.push(estimate({ kind: 'bluff', move: 'play', cards }, challenged, challengedValue, continued))
      }
    }
    return this.act(seat, decide(candidates, this.random), now)
  }

  view(seat: number) {
    const latest = this.latest
    return {
      game: 'bluff-cards' as const, phase: this.phase, round: this.round, actor: this.actor, seat,
      revision: this.revision, deadline: this.deadline, suit: this.suit, scores: [...this.scores],
      cards: this.hands[seat]?.slice() ?? [], counts: this.hands.map(hand => hand.length),
      claim: latest && { seat: latest.seat, count: latest.cards.length, closes: this.closingClaim },
      pile: this.packets.reduce((count, packet) => count + packet.cards.length, 0),
      result: this.result,
    }
  }
}

export type BluffView = ReturnType<BluffGame['view']>
