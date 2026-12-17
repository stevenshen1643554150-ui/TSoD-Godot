import { validate } from './actions'
import { cardDamageBonus, unitKeyword } from './auras'
import { deckErrors, type DeckList } from './deck'
import type { PlayerId } from './events'
import { act } from './game'
import { isLiving, other, type Action, type Catalog, type GameState } from './model'
import { createState } from './setup'

export type RepeatablePayoff = {
  card: string; baseDamage: number; scalesWithCardDamage: boolean; finishers: readonly string[]
}
const cache = new WeakMap<Catalog, WeakMap<DeckList, readonly RepeatablePayoff[]>>()

export function discoverRepeatablePayoffs(catalog: Catalog, deck: DeckList): readonly RepeatablePayoff[] {
  let decks = cache.get(catalog)
  if (!decks) cache.set(catalog, decks = new WeakMap())
  const cached = decks.get(deck)
  if (cached) return cached
  const found: RepeatablePayoff[] = []
  decks.set(deck, found)
  if (deckErrors(catalog, deck, { allowRepeatedCards: true }).length) return found

  const cards = [...new Set(deck.cards)].map(id => catalog.cards[id]).filter(card => card.type === 'audio')
  const candidates = cards.filter(card => card.targetRules !== 'none' &&
      card.targetRules.kind !== 'player' && card.targetRules.side !== 'ally')
  if (!candidates.length) return found
  const board = createState(catalog, { p1: deck, p2: deck }, 37407, { allowRepeatedCards: true })
  board.phase = 'action'
  board.players.p1.energy = board.players.p1.energyCap = 7
  const probe = (definitionId: string, health: number, bonus = 0, playerTarget = false) => {
    const state = structuredClone(board)
    const player = state.players.p1
    const enemy = state.players.p2
    const defender = enemy.units[0]
    if (playerTarget) enemy.health = health
    else {
      defender.status = 'ALIVE'
      defender.currentHealth = health
    }
    const targetId = playerTarget ? enemy.id : defender.id
    player.cardDamageBonus = bonus
    player.hand = [{ id: 'ai-probe-card', definitionId }]
    const result = act(state, catalog, { type: 'PLAY_CARD', cardId: 'ai-probe-card',
      ...(catalog.cards[definitionId].targetRules !== 'none' && { targetId }) })
    if (!result.ok || result.state.pendingChoice || result.state.randomState !== state.randomState) return
    const after = result.state.players.p1
    return {
      hit: result.state.history.find(record => record.damageOutcome?.targetId === targetId)?.damageOutcome,
      grows: (after.cardDamageBonus ?? 0) > bonus && after.hand.some(card => card.definitionId === definitionId),
    }
  }
  const finishers = new Set<string>()
  for (const card of candidates) {
    const damage = probe(card.id, 80)?.hit?.amount
    if (!damage || damage >= 80) continue
    const exact = probe(card.id, damage)
    if (!exact?.grows || !exact.hit?.kill?.exact || probe(card.id, damage - 1)?.grows || probe(card.id, damage + 1)?.grows) continue
    const boosted = probe(card.id, 80, 2)?.hit?.amount
    if (boosted === damage || boosted === damage + 2) {
      found.push({ card: card.id, baseDamage: damage, scalesWithCardDamage: boosted !== damage, finishers: [] })
    }
  }
  if (!found.length) return found
  for (const card of cards) {
    if (card.targetRules !== 'none' && (card.targetRules.kind === 'unit' || card.targetRules.side === 'ally')) continue
    const hit = probe(card.id, 80, 0, true)?.hit
    const boosted = hit && probe(card.id, 80, 2, true)?.hit
    if (hit && boosted && hit.lifeLost > 0 && boosted.lifeLost === hit.lifeLost + 2) finishers.add(card.id)
  }
  for (const plan of found) plan.finishers = [...finishers]
  return found
}

function* ready(state: GameState, catalog: Catalog, seat: PlayerId, plan: RepeatablePayoff) {
  const player = state.players[seat]
  if (state.phase !== 'action' || state.active !== seat || state.pendingChoice) return
  const card = player.hand.find(item => item.definitionId === plan.card)
  if (!card) return
  const damage = plan.baseDamage + (plan.scalesWithCardDamage ? cardDamageBonus(state, seat, catalog) : 0)
  const enemy = state.players[other(seat)]
  for (const unit of enemy.units) {
    if (!isLiving(unit) || unit.currentHealth !== damage || unit.block || unitKeyword(state, catalog, enemy.id, unit, 'tough')) continue
    const play = { type: 'PLAY_CARD', cardId: card.id, targetId: unit.id } as const
    if (validate(state, catalog, play).ok) yield play
  }
}

export function* payoffFollowUps(state: GameState, catalog: Catalog, seat: PlayerId, plans: readonly RepeatablePayoff[]) {
  for (const plan of plans) yield* ready(state, catalog, seat, plan)
}

export function payoffPositionValue(state: GameState, catalog: Catalog, seat: PlayerId, plans: readonly RepeatablePayoff[]) {
  return plans.reduce((score, plan) => score + (ready(state, catalog, seat, plan).next().done ? 0 : 2.5), 0)
}

export function payoffActionValue(state: GameState, next: GameState, seat: PlayerId, action: Action, plans: readonly RepeatablePayoff[]) {
  const own = state.players[seat]
  const updated = next.players[seat]
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.continuation.kind === 'drawViewed') {
    const option = state.pendingChoice.options.find(item => item.id === action.optionId)
    if (option?.kind === 'card' && plans.some(plan => plan.card === option.card.definitionId &&
      !own.hand.some(card => card.definitionId === plan.card))) return 5
  }
  if (action.type !== 'PLAY_CARD') return 0
  const played = own.hand.find(card => card.id === action.cardId)
  if (!played || updated.hand.some(card => card.id === played.id)) return 0
  if (!plans.some(plan => plan.card === played.definitionId)) {
    const enemy = other(seat)
    const damage = state.players[enemy].health - next.players[enemy].health
    return damage > 0 && plans.some(plan => plan.finishers.includes(played.definitionId))
      ? Math.min(3, (own.cardDamageBonus ?? 0) * .5 + Math.max(0, damage - next.players[enemy].health) * .25) : 0
  }
  if ((updated.cardDamageBonus ?? 0) > (own.cardDamageBonus ?? 0)) return 4
  return updated.hand.some(card => card.definitionId === played.definitionId) ? 0 : -3
}
