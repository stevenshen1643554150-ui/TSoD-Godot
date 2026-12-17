import type { PlayerId, SeatMap } from './events'
import { deckErrors, type DeckList } from './deck'
import { emptyBurden, lanes, type Card, type Catalog, type GameState, type Lane, type Player, type Unit, type UnitDefinition } from './model'
import { teamSeats } from './teamBattle'

export type { DeckList } from './deck'

export const openingFirstSeat = 'p1' satisfies PlayerId

export const nextRandomState = (seed: number) => (Math.imul(1664525, seed) + 1013904223) >>> 0

export function shuffleDeck(deck: Card[], seed: number) {
  let randomState = seed
  for (let i = deck.length - 1; i > 0; i--) {
    randomState = nextRandomState(randomState)
    const j = Math.floor(randomState / 0x100000000 * (i + 1))
    const card = deck[i]
    deck[i] = deck[j]
    deck[j] = card
  }
  return randomState
}

export function createUnit(definition: UnitDefinition, id: string, order: number, lane: Lane): Unit {
  return {
    id, definitionId: definition.id, order, lane, status: 'NOT_DEPLOYED',
    baseAttack: definition.baseAttack, baseMaxHealth: definition.baseMaxHealth, baseSleep: definition.baseSleep ?? 3,
    currentHealth: definition.baseMaxHealth, permanentAttackModifier: 0, permanentHealthModifier: 0,
    ...(definition.infiniteAttack && { infiniteAttack: 'infinite' as const }),
    ...(definition.infiniteHealth && { infiniteHealth: true, currentHealth: 1 }),
    temporaryAttackModifier: 0, temporaryHealthModifier: 0, attacks: 0,
    enteredTurn: null, stun: 0, sleep: 0,
    prudent: false, evade: false, taunt: false, frenzy: false,
    ...(definition.marks ? { marks: { count: 0, limit: definition.marks.limit } } : {}),
  }
}

export function createState(catalog: Catalog, lists: SeatMap<DeckList>, seed: number,
  { allowRepeatedCards = false, firstSeat = openingFirstSeat, teamBattle = false }: { allowRepeatedCards?: boolean; firstSeat?: PlayerId; teamBattle?: boolean } = {}): GameState {
  let randomState = seed >>> 0
  function player(id: PlayerId): Player {
    const list = lists[id]
    const [error] = deckErrors(catalog, list, { allowRepeatedCards })
    if (error) throw new Error(error)
    const deck = list.cards.map((definitionId, index) => ({ id: id + '-card-' + index, definitionId }))
    randomState = shuffleDeck(deck, randomState)
    return {
      id, health: 40, maxHealth: 40, energy: 0, energyCap: 2, ownTurns: 0,
      slots: { left: id + '-unit-0', middle: id + '-unit-1', right: id + '-unit-2' }, burden: emptyBurden(),
      burdenIncreaseBlocked: {},
      hand: [], discard: [], destroyed: [], deck, image: null, ciphers: [],
      units: list.units.map((definitionId, order) =>
        createUnit(catalog.units[definitionId], id + '-unit-' + order, order, lanes[order])),
    }
  }
  const players = { p1: player('p1'), p2: player('p2'), ...(teamBattle && { p3: player(teamSeats[2]), p4: player(teamSeats[3]) }) }
  return { id: 'match-' + (seed >>> 0), turn: 1, active: firstSeat, ...(firstSeat !== openingFirstSeat && { firstSeat }),
    phase: 'setup', winner: null, players, ...(teamBattle && { teamBattle: true as const, round: 1 }),
    history: [], eventQueue: [], eventStack: [], eventTrace: [], randomState, removedCards: [], turnEndEffects: [] }
}
