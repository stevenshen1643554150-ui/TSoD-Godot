import { validate } from './actions'
import { preventsPlayBurden } from './auras'
import type { GameEvent, PlayerId } from './events'
import { effectiveBurdenCost, handLimitOf, hasFreePlay, isBurdenIncreaseBlocked, other,
  type Action, type Card, type Catalog, type GameState } from './model'

const ancient = 'yuepunk-16'
const disaster = 'constellations-10'
const divination = 'yuepunk-3'
const diana = 'constellations-5'
const bribe = 'capital-9'
const mutualDraw = 'potato-15'
const resourceTransfer = 'potato-6'
const binoculars = 'classic-11'
const archivePlays = new Set([ancient, disaster, divination, bribe, mutualDraw, resourceTransfer, binoculars])

export function archiveKnowledgeEvents(history: readonly GameEvent[]) {
  const start = history.findLastIndex(record => record.type === 'TURN_START')
  const current = start < 0 ? history : history.slice(start)
  const firstGift = current.findIndex(record => record.type === 'DECK_INSERT' && record.status === 'resolved' &&
    (record.payload.card as Card | undefined)?.definitionId === ancient)
  return current.filter((record, index) => record.type === 'TURN_START' || firstGift >= 0 && index >= firstGift &&
    (record.type === 'DECK_INSERT' || record.type === 'DECK_REORDER' || record.type === 'DECK_SHUFFLE' ||
      record.type === 'HAND_INSERT' || record.type === 'TRANSFORM_CARD'))
}

export function transferredAncient(state: GameState, seat: PlayerId): { card: Card; zone: 'deck' | 'hand' } | undefined {
  const enemy = other(seat)
  const records = archiveKnowledgeEvents(state.history)
  const transfer = records.findLast(record => record.type === 'DECK_INSERT' && record.status === 'resolved' &&
    record.playerId === enemy && record.result?.destination === 'deck' && record.result.index === 0 &&
    (record.payload.knownTo === seat || (record.payload.from as { playerId?: PlayerId } | undefined)?.playerId === seat) &&
    (record.payload.card as Card | undefined)?.definitionId === ancient)
  if (!transfer) return
  const card = transfer.payload.card as Card
  if (records.some(record => record.id > transfer.id && record.type === 'TRANSFORM_CARD' &&
      record.result?.cardId === card.id)) return
  const received = records.findLast(record => record.id > transfer.id && record.type === 'HAND_INSERT' &&
    record.playerId === enemy && record.result?.cardId === card.id)
  if (received) {
    if (received.result?.destination === 'hand' && state.players[enemy].hand.some(item => item.id === card.id)) {
      return { card, zone: 'hand' }
    }
    return
  }
  const moved = records.some(record => record.id > transfer.id && record.playerId === enemy && record.status === 'resolved' &&
    (record.type === 'DECK_SHUFFLE' || record.type === 'DECK_REORDER' ||
      record.type === 'DECK_INSERT' && record.result?.index === 0))
  if (!moved && state.players[enemy].deck[0]?.id === card.id) return { card, zone: 'deck' }
}

function handHas(cards: readonly Card[], definitionId: string) {
  return cards.some(card => card.definitionId === definitionId)
}

// The first action has already paid. Estimate the next one or two ordinary plays.
function canFollow(state: GameState, catalog: Catalog, seat: PlayerId, more: 1 | 2) {
  const player = state.players[seat]
  const cost = effectiveBurdenCost(state, player, 'PLAY_CARD')
  if (more === 1) return player.energy >= cost
  const free = hasFreePlay(state, player)
  const rises = !free && !isBurdenIncreaseBlocked(player, 'PLAY_CARD') && !preventsPlayBurden(player, catalog)
  return player.energy >= cost + (free ? 0 : 2 ** Math.min(player.burden.PLAY_CARD + Number(rises), player.burdenLimit ?? Infinity))
}

export function archiveActionValue(state: GameState, next: GameState, catalog: Catalog, seat: PlayerId, action: Action) {
  if (action.type !== 'PLAY_CARD' && action.type !== 'CHOOSE_OPTION') return 0
  const self = state.players[seat]
  const played = action.type === 'PLAY_CARD' && self.hand.find(card => card.id === action.cardId)?.definitionId
  const firstInHand = action.type === 'PLAY_CARD' && self.hand[0]?.id === action.cardId
  if (action.type === 'PLAY_CARD' && (!played || !archivePlays.has(played) && !firstInHand)) return 0
  const view = state.pendingChoice
  if (action.type === 'CHOOSE_OPTION' && view?.continuation.kind !== 'exchangeDeckTops' &&
      view?.continuation.kind !== 'starChoice' && view?.continuation.kind !== 'drawViewed') return 0
  const enemy = state.players[other(seat)]
  const archive = state.removedCards.length
  const hasDisaster = handHas(self.hand, disaster)
  const hasAncient = handHas(self.hand, ancient)
  const enemyCanDraw = enemy.hand.length < handLimitOf(enemy)
  const usefulBurn = archive <= 2 && enemy.deck.length > archive
  const handHasBribe = handHas(self.hand, bribe)
  const hasDivination = handHas(self.hand, divination)
  const hasMutualDraw = handHas(self.hand, mutualDraw)
  const hasDiana = handHas(self.hand, diana) || self.image?.card.definitionId === diana
  const knowsRoute = hasAncient || hasDivination || handHasBribe || hasDiana
  const combo = hasDisaster && usefulBurn && knowsRoute
  if (action.type === 'CHOOSE_OPTION') {
    const option = view?.options.find(item => item.id === action.optionId)
    if (option?.kind !== 'card') return 0
    if (view?.continuation.kind === 'exchangeDeckTops' && hasDisaster && usefulBurn &&
        transferredAncient(next, seat)?.zone === 'hand') {
      const anotherPlay = next.players[seat].hand.find(card => card.definitionId === disaster)
      if (anotherPlay && validate({ ...next, pendingChoice: undefined }, catalog,
        { type: 'PLAY_CARD', cardId: anotherPlay.id }).ok) return 16
    }
    if (view?.continuation.kind === 'starChoice') {
      if (view.continuation.choice === 'disaster' && option.card.definitionId === ancient &&
          next.players[enemy.id].deck.length < enemy.deck.length) {
        return Math.min(20, (enemy.deck.length - next.players[enemy.id].deck.length) * 1.5 + (archive === 0 ? 8 : 0))
      }
      if (view.continuation.choice === 'diana' && combo && self.deck.length === 2 && enemyCanDraw &&
          hasDivination && option.card.definitionId !== ancient &&
          view.options.some(item => item.kind === 'card' && item.card.definitionId === ancient)) return 8
    }
    if (usefulBurn && (hasDisaster || hasDiana || handHasBribe) &&
      (view?.continuation.kind === 'drawViewed' ||
        view?.continuation.kind === 'starChoice' && view.continuation.choice === 'diana')) {
      const { definitionId } = option.card
      if (!handHas(self.hand, definitionId)) {
        if (definitionId === disaster && knowsRoute) return 7
        if (definitionId === ancient && handHasBribe) return 7
        if (definitionId === bribe && hasAncient) return 6
        if (definitionId === mutualDraw && handHasBribe) return 6
        if (definitionId === divination && (hasDisaster || hasDiana)) return 5
      }
    }
    return 0
  }
  if (played === ancient) {
    const lost = self.deck.length - Math.min(40, archive)
    return lost > 0 ? -(3 + lost * 2.5 + (combo ? 6 : 0)) : archive > self.deck.length ? Math.min(8, (archive - self.deck.length) * 2) : 0
  }
  if (played === disaster && usefulBurn) {
    return transferredAncient(state, seat)?.zone === 'hand' ? 16 : combo ? -6 : 0
  }
  if ((played === mutualDraw || played === divination) && hasDisaster && usefulBurn && self.deck.length > 0 && enemyCanDraw &&
      transferredAncient(state, seat)?.zone === 'deck' && canFollow(next, catalog, seat, 1)) return 16
  if (played === binoculars && usefulBurn && (combo || hasDiana)) return 3
  if (!combo) return 0
  if (played === bribe) {
    const left = self.hand.find(card => card.id !== action.cardId)
    return left?.definitionId === ancient && (hasMutualDraw || hasDivination) && self.deck.length > 0 && enemyCanDraw &&
      canFollow(next, catalog, seat, 2) ? 16 : -4
  }
  if (firstInHand && hasAncient && handHasBribe && (hasMutualDraw || hasDivination)) {
    const spare = typeof played === 'string' && self.hand.filter(card => card.definitionId === played).length > 1
    if (played === mutualDraw || played === divination) {
      if (spare || hasMutualDraw && hasDivination) return 6
    } else if (typeof played === 'string' && !archivePlays.has(played)) {
      return 5
    }
  }
  if (played === divination) {
    if (!enemyCanDraw || !canFollow(next, catalog, seat, 1)) return -6
    if (self.deck.length <= 1 || self.image?.card.definitionId === diana && self.deck.length <= 4) return 5
    return -2
  }
  if (played === mutualDraw && (hasAncient || handHasBribe)) return -5
  if (played === resourceTransfer && (hasAncient || hasDivination || handHasBribe)) {
    const left = self.hand.find(card => card.id !== action.cardId)?.definitionId
    const locked = left === disaster || left === mutualDraw && !hasDivination || left === divination && !hasMutualDraw
    return handHasBribe && hasAncient && locked && self.hand.length >= 5 ? 2 : -6
  }
  return 0
}
