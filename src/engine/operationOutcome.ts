import type { GameEvent } from './events'
import type { Card, Catalog, GameState, Player } from './model'

type DrawLookup = Pick<GameState, 'players' | 'removedCards'>

export function drawnCardId(draw?: Readonly<GameEvent>) {
  return draw?.type === 'DRAW' && draw.result?.destination === 'hand' && typeof draw.result.cardId === 'string'
    ? draw.result.cardId : undefined
}

export function currentDrawnCard(state: DrawLookup, draw?: Readonly<GameEvent>): Card | undefined {
  const id = drawnCardId(draw)
  if (!id) return
  for (const player of Object.values(state.players)) {
    const card = findPlayerCard(player, id)
    if (card) return card
  }
  return state.removedCards.find(entry => entry.card.id === id)?.card
}

function findPlayerCard(player: Player, id: string): Card | undefined {
  if (player.image?.card.id === id) return player.image.card
  for (const pile of [player.hand, player.deck, player.discard, player.ciphers, player.destroyed]) {
    const card = pile.find(item => item.id === id)
    if (card) return card
  }
}

// This returns the identity at the end of the draw, even if a later action changes the card again.
export function drawnDefinitionAtCompletion(state: DrawLookup, draw: GameEvent) {
  if (draw.status !== 'resolved' || !drawnCardId(draw)) return
  if (draw.result?.finalDefinitionId === null) return
  if (typeof draw.result?.finalDefinitionId === 'string') return draw.result.finalDefinitionId
  return currentDrawnCard(state, draw)?.definitionId
}

export type OutcomeCondition = { type: 'woke' } | { type: 'drawnPack'; pack: string }

export function matchesEventOutcome(state: GameState, catalog: Catalog, child: GameEvent, condition: OutcomeCondition) {
  if (child.status !== 'resolved') return false
  if (condition.type === 'drawnPack') {
    const definitionId = drawnDefinitionAtCompletion(state, child)
    return definitionId !== undefined && catalog.cards[definitionId]?.pack === condition.pack
  }
  if (child.type === 'WAKE') return child.result?.status === 'ALIVE'
  if (child.type !== 'REMOVE_SLEEP') return false
  if (typeof child.result?.wakeEventId === 'number') return true
  // Existing snapshots may already contain a successful wake from before explicit linkage.
  return state.history.some(event => event.parentId === child.id && event.type === 'WAKE' &&
    event.sourceId === child.sourceId && event.result?.status === 'ALIVE')
}
