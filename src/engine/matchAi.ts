import { chooseAiAction, type AiPolicy } from './ai'
import type { AiSearchContext } from './aiExperience'
import type { DeckList } from './deck'
import type { PlayerId } from './events'
import type { Catalog, GameState } from './model'

// Only use the initial roster and the multiset of cards registered to this seat.
// Opening offers overlap the deck. Never count them again or retain draw order.
export function initialAiDeck(initial: GameState, seat: PlayerId): DeckList {
  const player = initial.players[seat]
  return {
    units: [...player.units].sort((a, b) => a.order - b.order).map(unit => unit.definitionId),
    cards: [...player.hand, ...player.deck].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
      .map(card => card.definitionId),
  }
}

type MatchOptions = {
  deck?: DeckList
  context?: AiSearchContext
  policy?: AiPolicy
  background?: boolean
}

export function chooseMatchAiAction(state: GameState, catalog: Catalog, options: MatchOptions) {
  const { deck, context, policy, background } = options
  const search = state.controlSwapped ? undefined : context?.deck || !deck ? context : { ...context, deck }
  return chooseAiAction(state, catalog, policy, !state.teamBattle && !background, search)
}
