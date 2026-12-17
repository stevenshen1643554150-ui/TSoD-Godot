import { currentAttack } from './auras'
import type { PlayerId } from './events'
import { burdenCost, currentHealthValue, handLimitOf, isCardPlayFree, isLiving, other, type Card, type Catalog, type GameState, type Player } from './model'

export const debtCardId = 'capital-20'

export function knownDeckDebts(player: Player, viewer: PlayerId): Card[] {
  const cards = new Map<string, Card>()
  for (const note of player.deckKnowledge?.[viewer] ?? []) {
    if (note.definitionId !== debtCardId || note.uncertain || !note.cardId) continue
    // Let the sampler associate the known instance with its synthetic position.
    cards.set(note.cardId, { id: note.cardId, definitionId: debtCardId, derived: true })
  }
  return [...cards.values()]
}

export function debtLiability(state: GameState, catalog: Catalog, player: Player, viewer: PlayerId) {
  const debtInHand = player.hand.filter(card => card.definitionId === debtCardId)
  const debtInDeck = player.deck.reduce((count, card) => count + Number(card.definitionId === debtCardId), 0)
  const uncertain = (player.deckKnowledge?.[viewer] ?? []).filter(note => note.definitionId === debtCardId && note.uncertain).length
  const expected = debtInDeck + Math.min(player.deck.length - debtInDeck, uncertain * .45)
  if (!debtInHand.length && !expected) return 0

  const usable = player.hand.length - debtInHand.length
  const slots = Math.max(1, handLimitOf(player))
  const crowding = Math.min(1, (player.hand.length + 1) / slots)
  const stuck = debtInHand.reduce((sum, card) => sum + (card.phantom ? .40 : .68) + crowding * 1.15, 0)
  // Drawn debt consumes energy when it can cycle and occupies a hand slot even when it cannot.
  const density = expected / Math.max(1, player.deck.length)
  const playPrice = burdenCost(player, 'PLAY_CARD')
  const lowEnergy = (player.energyCap <= 3 ? .36 : .12) + (playPrice >= player.energyCap ? .24 : 0)
  const drawTax = expected * (1.22 + lowEnergy + Math.min(.60, usable * .15) + Math.min(1.7, density * 3.8)) +
    Math.max(0, expected - 1) * Math.min(1.55, expected * .28)

  if (player.id !== viewer) return stuck + drawTax
  const canBudget = (card: Card) => playPrice <= Math.max(player.energyCap, player.energy) ||
    state.active === player.id && (player.freeAction || isCardPlayFree(state, player, card.id, catalog))
  const overdrafts = player.hand.filter(card => card.definitionId === 'capital-4' && canBudget(card)).length
  const cleanup = Math.min(expected, overdrafts * 3) * .46
  let payoff = 0
  if (debtInDeck > 0 && player.image?.card.definitionId !== 'capital-5.2' &&
    player.hand.some(card => card.definitionId === 'capital-17' && canBudget(card))) {
    const enemy = state.players[other(player.id)]
    const threshold = Math.min(...enemy.units.filter(isLiving).map(unit =>
      currentAttack(state, enemy, unit, catalog) + currentHealthValue(unit) + 1))
    // The deck count only pays off when it makes a real enemy target eligible.
    if (debtInDeck >= threshold) payoff = 3.6
  }
  return stuck + drawTax - cleanup - payoff
}
