import type { PlayerId } from './events'
import { other, type Card, type GameState } from './model'
import type { PendingView } from './view'

export function rememberMerlinView(state: GameState, view: PendingView) {
  if (view.continuation.kind !== 'avalonChoice' || view.continuation.choice !== 'merlin') return
  const enemy = state.players[other(view.owner)]
  const memory = enemy.merlinKnowledge ??= []
  for (const card of view.seenCards) {
    if (!enemy.hand.some(item => item.id === card.id) && enemy.deck[0]?.id !== card.id) continue
    const index = memory.findIndex(item => item.id === card.id)
    if (index >= 0) memory[index] = { ...card }
    else memory.push({ ...card })
  }
}

export function forgetMerlinCard(state: GameState, seat: PlayerId, id?: string) {
  const player = state.players[seat]
  if (player.merlinKnowledge) {
    player.merlinKnowledge = player.merlinKnowledge.filter(card => id ? card.id !== id :
      player.hand.some(item => item.id === card.id))
  }
}

export function merlinKnownCards(state: GameState, seat: PlayerId) {
  const enemy = state.players[other(seat)]
  const visibleLocations = new Set([...enemy.hand.map(card => card.id), enemy.deck[0]?.id])
  const known = new Map<string, Card>(enemy.merlinKnowledge?.filter(card => visibleLocations.has(card.id))
    .map(card => [card.id, card]))
  if (state.pendingChoice?.owner === seat) {
    for (const card of state.pendingChoice.seenCards) known.set(card.id, card)
  }
  return known
}
