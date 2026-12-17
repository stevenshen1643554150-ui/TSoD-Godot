import type { CardMatchSample } from '../data/cardStatistics'
import type { DeckList } from './deck'
import { isDuelPlayerId, type PlayerId, type SeatMap, type DuelPlayerId } from './events'
import type { SettlementObserver } from './game'
import { roundNumber, type Card } from './model'

export function collectCardMatch(decks: SeatMap<DeckList>) {
  const firstPlayed = { p1: new Map<string, number>(), p2: new Map<string, number>() }
  const pending: [DuelPlayerId, string, number][] = []
  const observe: SettlementObserver = (state, event) => {
    if (event.status === 'skipped' || event.position !== 0 || !isDuelPlayerId(event.playerId)) return
    const side = state.players[event.playerId]
    let id: string | undefined
    switch (event.type) {
      case 'PLAY_CARD':
        if (event.result?.cardType) id = (event.context.card as Card | undefined)?.definitionId
        break
      case 'ENTER': case 'WAKE': case 'REPLACE_UNIT': {
        const unit = side.units.find(unit => unit.id === event.sourceId)
        if (unit?.status === 'ALIVE' && event.message) id = unit.definitionId
        break
      }
      case 'PLACE_IMAGE':
        if (event.result?.destination === 'image') id = side.image?.card.definitionId
        break
      case 'PLACE_CIPHER':
        if (event.result?.destination === 'cipher') id = side.ciphers.find(card => card.id === event.result?.cardId)?.definitionId
        break
      case 'PLACE_PLUGIN':
        if (event.result?.destination === 'plugin') id = side.units.find(unit => unit.id === event.result?.unitId)?.plugin?.card.definitionId
        break
      case 'TRANSFORM_CARD':
        if (event.payload.image && typeof event.result?.after === 'string') id = event.result.after
        break
      case 'CARD_EFFECT':
        if (event.message) id = ((event.payload.drawnCard ?? event.payload.viewedCard ?? event.payload.discardedCard ??
          event.payload.releasedCard) as Card | undefined)?.definitionId
        break
    }
    if (id && !firstPlayed[event.playerId].has(id)) pending.push([event.playerId, id, roundNumber(state)])
  }
  const settleAction = (ok: boolean) => {
    if (ok) for (const [seat, id, round] of pending) {
      if (!firstPlayed[seat].has(id)) firstPlayed[seat].set(id, round)
    }
    pending.length = 0
  }
  const finish = (winner: PlayerId | null): CardMatchSample => ({
    seats: (['p1', 'p2'] as const).map(seat => ({
      won: winner === seat,
      included: [...new Set([...decks[seat].units, ...decks[seat].cards])],
      played: [...firstPlayed[seat]],
    })),
  })
  return { observe, settleAction, finish }
}
