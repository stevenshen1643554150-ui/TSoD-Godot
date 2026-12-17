import type { DeckList } from './deck'
import type { PlayerId } from './events'
import { other, type Card, type GameState } from './model'

// Subtract cards whose location the controller can identify. The shuffled
// deck is intentionally never consulted for card identities or ordering.
export function remainingAiDeck(state: GameState, seat: PlayerId, list: DeckList) {
  const self = state.players[seat]
  const enemy = state.players[other(seat)]
  const known = (player: typeof self): Card[] => [
    ...player.discard, ...player.destroyed, ...(player.image ? [player.image.card] : []),
    ...player.units.flatMap(unit => unit.plugin ? [unit.plugin.card] : []),
  ]
  const outside = [...self.hand, ...self.ciphers, ...known(self), ...known(enemy),
    ...state.removedCards.map(item => item.card)]
  const prefix = seat + '-card-'
  const departed = new Set(outside.filter(card => card.id.startsWith(prefix)).map(card => card.id))
  const remaining = list.cards.filter((_, index) => !departed.has(prefix + index))
  const generated = (self.deckKnowledge?.[seat] ?? []).filter(note => !note.uncertain).map(note => note.definitionId)
  return [...remaining, ...generated]
}
