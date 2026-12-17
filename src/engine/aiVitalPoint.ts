import type { PlayerId } from './events'
import { merlinKnownCards } from './aiKnowledge'
import { isLiving, other, type GameState } from './model'

export const vitalPoint = 'wulin-9'
export const tithe = 'gods-17'

export function vitalPointDefense(state: GameState, seat: PlayerId) {
  const self = state.players[seat]
  const rival = state.players[other(seat)]
  const exposed = rival.discard.some(card => card.definitionId === vitalPoint) ||
    state.history.some(event => event.playerId === rival.id && event.type === 'CIPHER_TRIGGER' &&
      event.message?.endsWith('公开并触发死穴'))
  const knownHand = [...merlinKnownCards(state, seat).values()].some(card => card.definitionId === vitalPoint)
  if (!exposed && !knownHand && (!rival.image || !rival.ciphers.length)) return 0
  const suspicion = exposed ? 1 : knownHand ? .65 : rival.ciphers.length >= 2 ? .18 : .08
  const urgency = !rival.image || !rival.ciphers.length ? .5 : rival.image.durability <= 1 ? 1 : .75
  const bodies = self.units.filter(isLiving).length
  const distance = Math.min(Math.max(0, 4 - self.hand.length), Math.max(0, 2 - bodies) * 1.5)
  if (!distance) return 0
  // With a healthy cap there is a costly escape. Once it is below four,
  // preserving either of the other exits can be worth an entire turn.
  return -suspicion * urgency * (self.energyCap >= 4 ? 5 + distance * 1.5 : 15 + distance * 4)
}
