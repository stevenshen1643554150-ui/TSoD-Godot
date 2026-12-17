import type { Action, GameState } from './model'
import { declineCipherOption } from './view'

// Compare activating with the result of declining the entire chain. A plain
// decline otherwise looks artificially safe because it pauses at the next hit.
export function aiCipherChoices(state: GameState, actions: Action[]): Action[] {
  const view = state.pendingChoice
  if (view?.mode !== 'cipher') return actions
  const owner = state.players[view.owner]
  const otherArmed = owner.ciphers.some(card => !owner.mutedCipherIds?.includes(card.id) &&
    !view.options.some(option => option.id === card.id))
  const candidates = actions.filter(action => action.type !== 'CHOOSE_OPTION' || action.optionId !== declineCipherOption)
  candidates.push({ type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })
  // Another cipher can be the rescue for a later window. Keep that option
  // available, with chain mute first on equal scores.
  if (otherArmed) candidates.push({ type: 'CHOOSE_OPTION', optionId: declineCipherOption })
  return candidates
}
