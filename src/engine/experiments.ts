import { baselinePolicy, type AiPolicy } from './ai'
import { createAiExperience, type AiExperienceSnapshot } from './aiExperience'
import { deckEvolutionSteps, deckFingerprint, finishDeckEvolution, type EvolutionFocus, type EvolutionResult } from './deckEvolution'
import { deckErrors, type DeckList } from './deck'
import { nextRandomState } from './setup'
import { simulateMatch, type SimResult } from './simulateMatch'
import type { Catalog } from './model'
import type { PlayerId, SeatMap } from './events'

type RequestBase = { games: number; seed: number; pool: DeckList[]; policy: AiPolicy; bannedCards?: readonly string[] }
export type ExperimentRequest = RequestBase & (
  | { kind: 'survey' | 'recommend' | 'train' }
  | { kind: 'evaluate'; deck: DeckList }
  | { kind: 'evolve'; focus: EvolutionFocus; previous?: DeckList; opponentsExperience?: AiExperienceSnapshot }
)
export type RecordStats = { games: number; wins: number }
export type UsageStats = RecordStats & { used: number; usedWins: number; drawn: number }
export type MatchScore = { games: number; wins: number; draws: number; capped: number }
export type ExperimentResult =
  | { kind: 'survey'; attempted: number; seats: number; cards: Record<string, UsageStats>; pairs: { a: string; b: string; games: number; wins: number }[] }
  | { kind: 'evaluate'; score: MatchScore; first: MatchScore; second: MatchScore }
  | { kind: 'recommend'; deck: DeckList; score: MatchScore }
  | { kind: 'evolve'; study: EvolutionResult }
  | { kind: 'train'; holdout: MatchScore; original: AiPolicy; candidate: AiPolicy; adopt: boolean }
export type ExperimentMessage = { progress: number; total: number } | { result: ExperimentResult } | { error: string }

const seats = ['p1', 'p2'] as const
const zero = (): MatchScore => ({ games: 0, wins: 0, draws: 0, capped: 0 })
export const winRate = (s: MatchScore) => s.games ? s.wins / s.games : 0
const fitness = (s: MatchScore) => s.games ? (s.wins + .5 * s.draws) / s.games : -1
export function wilson(score: MatchScore): [number, number] | undefined {
  if (!score.games) return
  const rate = winRate(score)
  const z = 1.96
  const n = score.games
  const divisor = 1 + z * z / n
  const middle = rate + z * z / (2 * n)
  const radius = z * Math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n))
  return [(middle - radius) / divisor, (middle + radius) / divisor]
}

function record(score: MatchScore, game: SimResult, seat: PlayerId) {
  if (!game.finished) { score.capped++; return }
  score.games++
  if (!game.winner) score.draws++
  else if (game.winner === seat) score.wins++
}

function validExperimentPool(catalog: Catalog, request: ExperimentRequest) {
  const banned = new Set(request.bannedCards)
  const validDeck = (deck: DeckList) => ![...deck.units, ...deck.cards].some(id => banned.has(id)) && !deckErrors(catalog, deck).length
  const pool = request.pool.filter(validDeck)
  if (!pool.length) throw Error('至少需要一套合法的对战套牌作为样本。')
  return { banned, validDeck, pool }
}

export type EvolutionRequest = Extract<ExperimentRequest, { kind: 'evolve' }>
export type EnvironmentReview = { deck: DeckList; score: MatchScore }
export type EvolutionProgress = { progress: number; total: number; stage: 'evolution' | 'training' | 'verification' | 'review' }
export type EvolutionWorkerCommand = EvolutionRequest & { reviewDecks?: readonly DeckList[] } | { kind: 'pause' } | { kind: 'resume' }
export type EvolutionReport = { study: EvolutionResult } | { reviews: EnvironmentReview[] }
export type EvolutionWorkerMessage =
  | (EvolutionProgress & { paused?: true })
  | EvolutionReport
  | { error: string }
export const environmentReviewGames = 16
export const minimumEnvironmentReviewGames = 12
export const evolutionTrainingGames = 12
export const minimumEvolutionTrainingBudget = 60
export const minimumEvolutionOpponents = 2

export function createEvolutionExperiment(catalog: Catalog, request: EvolutionRequest) {
  const { pool } = validExperimentPool(catalog, request)
  const policies = { p1: request.policy, p2: request.policy }
  if (!request.opponentsExperience) {
    const experience = createAiExperience()
    return deckEvolutionSteps(catalog, pool, request.focus, request.seed, request.games, (a, b, seed, track, stage) =>
      simulateMatch(catalog, { p1: a, p2: b }, policies, seed, track, undefined, stage === 'search' ? experience : undefined),
    request.previous, request.bannedCards)
  }
  const frozen = createAiExperience(request.opponentsExperience)
  const trained = [...new Map(pool.filter(deck => frozen.hasTrainingSamples(deck, evolutionTrainingGames))
    .map(deck => [deckFingerprint(deck), deck])).values()]
  if (trained.length < minimumEvolutionOpponents) throw Error('需要至少两套各完成 12 局本地训练的环境对手。')
  const temporary = new Map<DeckList, ReturnType<typeof createAiExperience>>()
  const games = Math.max(minimumEvolutionTrainingBudget, request.games)
  return deckEvolutionSteps(catalog, trained, request.focus, request.seed, games, (a, b, seed, track, stage, seat) => {
    const rival = seat === 'p1' ? 'p2' : 'p1'
    const lists = { p1: a, p2: b }
    const subject = lists[seat]
    const training = stage === 'training'
    let experience = temporary.get(subject)
    if (training && !experience) {
      experience = createAiExperience()
      temporary.set(subject, experience)
    }
    return simulateMatch(catalog, lists, policies, seed, track, stage === 'search' ? undefined : 240,
      stage === 'search' ? undefined : experience, {
      frozenOpponent: { seat: rival, experience: frozen },
      lookahead: stage !== 'search',
      ...(training ? { explore: seat, trainingTier: 'medium' } as const : { evaluation: seat }),
    })
  }, request.previous, request.bannedCards, {
    games: evolutionTrainingGames,
    reset: () => temporary.clear(),
    snapshot: deck => {
      const experience = temporary.get(deck)
      return experience?.hasTrainingSamples(deck, evolutionTrainingGames) ? experience.snapshot([deck]) : undefined
    },
  })
}

export function createEnvironmentReview(catalog: Catalog, request: EvolutionRequest, decks: readonly DeckList[]) {
  const { pool, validDeck } = validExperimentPool(catalog, request)
  const unique = (lists: readonly DeckList[]) => new Map(lists.map(deck => [deckFingerprint(deck), deck]))
  const frozen = request.opponentsExperience && createAiExperience(request.opponentsExperience)
  const ready = (deck: DeckList) => !frozen || frozen.hasTrainingSamples(deck, evolutionTrainingGames)
  const opponents = [...unique(pool.filter(ready))]
  const fixtures = [...unique(decks.filter(deck => validDeck(deck) && ready(deck)))].flatMap(([fingerprint, deck]) => {
    const rivals = opponents.filter(([id]) => id !== fingerprint).map(([, rival]) => rival)
    return rivals.length ? [{ deck, rivals }] : []
  })
  const total = fixtures.length * environmentReviewGames
  function* play(): Generator<EvolutionProgress, EnvironmentReview[], void> {
    const reviews: EnvironmentReview[] = []
    const policies = { p1: request.policy, p2: request.policy }
    let progress = 0
    for (const { deck, rivals } of fixtures) {
      const score = zero()
      let seed = nextRandomState(request.seed)
      const start = seed % rivals.length
      for (let pair = 0; pair < environmentReviewGames / 2; pair++) {
        seed = nextRandomState(seed)
        const rival = rivals[(start + pair) % rivals.length]
        for (const side of seats) {
          const teams = side === 'p1' ? { p1: deck, p2: rival } : { p1: rival, p2: deck }
          record(score, simulateMatch(catalog, teams, policies, seed, false, frozen ? 240 : undefined, frozen, frozen && {
            evaluation: side, lookahead: true, frozenOpponent: { seat: side === 'p1' ? 'p2' : 'p1', experience: frozen },
          }), side)
          yield { progress: ++progress, total, stage: 'review' }
        }
      }
      reviews.push({ deck, score })
    }
    return reviews
  }
  return { total, steps: play() }
}

export function runExperiment(catalog: Catalog, request: ExperimentRequest, tick: (progress: number, total: number) => void): ExperimentResult {
  if (request.kind === 'evolve') return { kind: 'evolve', study: finishDeckEvolution(createEvolutionExperiment(catalog, request), tick) }
  const { banned, validDeck, pool } = validExperimentPool(catalog, request)
  if (request.kind === 'evaluate' && !validDeck(request.deck)) throw Error('只能模拟测试合法的对战套牌。')
  const total = Math.min(2000, Math.max(16, Math.floor(request.games / 2) * 2))
  const regularCards = Object.values(catalog.cards).filter(card => !card.derivedOnly && !banned.has(card.id))
  const regularUnits = Object.values(catalog.units).filter(unit => !unit.derivedOnly && !banned.has(unit.id))
  let random = request.seed >>> 0
  const seed = () => (random = nextRandomState(random))
  const randomItem = <T,>(items: readonly T[]): T => items[Math.floor(seed() / 0x100000000 * items.length)]
  let progress = 0
  function run(a: DeckList, b: DeckList, gameSeed: number, aPolicy: AiPolicy, bPolicy: AiPolicy, track = false) {
    const result = simulateMatch(catalog, { p1: a, p2: b }, { p1: aPolicy, p2: bPolicy }, gameSeed, track)
    tick(++progress, total)
    return result
  }
  function variant(deck: DeckList, edits: number, explore?: { units: string[]; cards: string[] }): DeckList {
    const units = [...deck.units]
    const cards = [...deck.cards]
    const unitPosition = seed() % units.length
    const unitOptions = regularUnits.filter(unit => !units.some(id => catalog.units[id].name === unit.name))
    if (explore) {
      const positions = units.map((_, position) => (unitPosition + position) % units.length)
      for (const id of explore.units) {
        if (units.some(existing => catalog.units[existing].name === catalog.units[id].name)) continue
        units[positions.shift()!] = id
      }
    } else if (unitOptions.length) units[unitPosition] = randomItem(unitOptions).id
    const slots = cards.map((_, index) => index)
    for (let index = 0; index < edits; index++) {
      const slot = slots.splice(seed() % slots.length, 1)[0]
      const alternatives = regularCards.filter(card => cards.filter((id, position) =>
        position !== slot && catalog.cards[id].name === card.name).length < 2)
      const preferred = explore?.cards[index]
      if (preferred && alternatives.some(card => card.id === preferred)) cards[slot] = preferred
      else if (alternatives.length) cards[slot] = randomItem(alternatives).id
    }
    return { units, cards }
  }
  function fixtures(games: number) {
    const offset = seed() % pool.length
    return Array.from({ length: Math.floor(games / 2) }, (_, index) => ({
      deck: pool[(offset + index) % pool.length], seed: seed(),
    }))
  }
  function duel(deck: DeckList | undefined, schedule: ReturnType<typeof fixtures>, policy: AiPolicy, rival: AiPolicy) {
    const first = zero(), second = zero(), score = zero()
    for (const opponent of schedule) {
      const choice = deck ?? opponent.deck
      const a = run(choice, opponent.deck, opponent.seed, policy, rival)
      record(first, a, 'p1')
      record(score, a, 'p1')
      const b = run(opponent.deck, choice, opponent.seed, rival, policy)
      record(second, b, 'p2')
      record(score, b, 'p2')
    }
    return { score, first, second }
  }
  if (request.kind === 'evaluate') {
    return { kind: 'evaluate', ...duel(request.deck, fixtures(total), request.policy, request.policy) }
  }
  if (request.kind === 'recommend') {
    const contenders = [...pool.slice(0, Math.min(10, Math.floor(total / 4) - 1)),
      ...Array.from({ length: 2 }, () => variant(randomItem(pool), 2))]
    const schedule = fixtures(Math.max(2, Math.floor(total * .65 / contenders.length / 2) * 2))
    const ranked = contenders.map(deck => ({ deck, score: duel(deck, schedule, request.policy, request.policy).score }))
      .sort((a, b) => fitness(b.score) - fitness(a.score))
    const best = ranked[0]
    const remaining = total - progress
    const score = remaining >= 2 ? duel(best.deck, fixtures(remaining), request.policy, request.policy).score : best.score
    return { kind: 'recommend', deck: best.deck, score }
  }
  if (request.kind === 'train') {
    const original = request.policy ?? baselinePolicy
    const candidates = [
      { ...original, health: original.health * 1.45 },
      { ...original, field: original.field * 1.45, resources: original.resources * .85 },
      { ...original, resources: original.resources * 1.45 },
      { ...original, pressure: original.pressure * 1.65, health: original.health * 1.15 },
    ].map(policy => Object.fromEntries(Object.entries(policy).map(([key, value]) =>
      [key, Math.max(.25, Math.min(value, 4))])) as AiPolicy)
    const training = fixtures(Math.max(2, Math.floor(total / 12) * 2))
    const scored = candidates.map(candidate => ({ candidate, score: duel(undefined, training, candidate, original).score }))
      .sort((a, b) => fitness(b.score) - fitness(a.score))
    const { candidate } = scored[0]
    const holdout = duel(undefined, fixtures(total - progress), candidate, original).score
    const decisive = wilson({ ...holdout, games: holdout.games - holdout.draws, draws: 0 })
    return { kind: 'train', holdout, original, candidate, adopt: holdout.games >= 12 && (decisive?.[0] ?? 0) > .5 }
  }

  const cards: Record<string, UsageStats> = {}
  const pairs = new Map<string, { a: string; b: string; games: number; wins: number }>()
  let completedSeats = 0
  function sample(decks: SeatMap<DeckList>, game: SimResult) {
    if (!game.finished) return
    for (const id of seats) {
      completedSeats++
      const selected = [...new Set([...decks[id].units, ...decks[id].cards])].sort()
      const won = Number(game.winner === id)
      selected.forEach((card, index) => {
        const stats = cards[card] ??= { games: 0, wins: 0, used: 0, usedWins: 0, drawn: 0 }
        stats.games++
        stats.wins += won
        if (game.drawn[id].has(card)) stats.drawn++
        if (game.used[id].has(card)) { stats.used++; stats.usedWins += won }
        for (const otherCard of selected.slice(index + 1)) {
          const key = card + ':' + otherCard
          const combo = pairs.get(key) ?? { a: card, b: otherCard, games: 0, wins: 0 }
          if (!pairs.has(key)) pairs.set(key, combo)
          combo.games++
          combo.wins += won
        }
      })
    }
  }
  const baseCards = new Set(pool.flatMap(deck => deck.cards))
  const baseUnits = new Set(pool.flatMap(deck => deck.units))
  const uncovered = <T extends { id: string }>(entries: T[], represented: Set<string>) =>
    [...entries.filter(entry => !represented.has(entry.id)), ...entries.filter(entry => represented.has(entry.id))].map(entry => entry.id)
  const trialUnits = uncovered(regularUnits, baseUnits)
  const trialCards = uncovered(regularCards, baseCards)
  const sliceCyclic = (entries: string[], first: number, count: number) =>
    entries.length ? Array.from({ length: Math.min(count, entries.length) }, (_, index) => entries[(first + index) % entries.length]) : []
  for (let index = 0; index < total / 2; index++) {
    const a = pool[index % pool.length]
    const trial = Math.floor(index / 2)
    const b = index % 2 ? variant(randomItem(pool), 7, { units: sliceCyclic(trialUnits, trial * 2, 2),
      cards: sliceCyclic(trialCards, trial * 7, 7) }) : randomItem(pool)
    const gameSeed = seed()
    sample({ p1: a, p2: b }, run(a, b, gameSeed, request.policy, request.policy, true))
    sample({ p1: b, p2: a }, run(b, a, gameSeed, request.policy, request.policy, true))
  }
  return { kind: 'survey', attempted: total, seats: completedSeats, cards,
    pairs: [...pairs.values()].sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 30) }
}
