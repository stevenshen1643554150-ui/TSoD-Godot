import { validate, type Verdict } from '../engine/actions'
import { auraSources } from '../engine/auras'
import { diceWeightsFor } from '../engine/dice'
import { isLiving, other, unitsInResolutionOrder, type Card, type Catalog, type GameState, type Unit } from '../engine/model'

function hasBonusTarget(state: GameState, play: Verdict, matches: (unit: Unit) => boolean) {
  return play.candidates?.some(target => {
    const unit = state.players[target.playerId].units.find(candidate => candidate.id === target.unitId)
    return !!unit && matches(unit)
  }) ?? false
}

function hasReadyBonus(state: GameState, catalog: Catalog, card: Card, play: Verdict): boolean {
  const player = state.players[state.active]
  switch (card.definitionId) {
    case 'yuepunk-6':
      return hasBonusTarget(state, play, unit => unit.stun > 0)
    case 'yuepunk-15':
      return play.cost >= 2 && player.deck.length >= 2 && !auraSources(player, catalog, 'freezePlayBurden').length
    case 'yuepunk-16':
      return state.removedCards.length > 0
    case 'knights-5':
      return player.discard.length > 0
    case 'knights-7':
    case 'knights-12':
    case 'knights-16':
      return !!player.image
    case 'knights-10': {
      const enemy = state.players[other(player.id)]
      return !!player.image && (enemy.deck.length > 0 || enemy.discard.length > 0)
    }
    case 'constellations-15':
      return player.ciphers.length > 0 && player.units
        .reduce((sleep, unit) => sleep + (unit.status === 'DORMANT' ? unit.sleep : 0), 0) >= 2
    case 'potato-1':
      return play.cost >= 4 && unitsInResolutionOrder(state).filter(({ unit }) => isLiving(unit)).length >= 2
    case 'capital-2':
      return diceWeightsFor(player).every((weight, index) => weight <= 0 || index + 1 <= play.cost)
    case 'wulin-2':
      return hasBonusTarget(state, play, unit => !!unit.plugin)
    case 'wulin-3':
      return !!play.candidates?.length
    default:
      return false
  }
}

export function handPlayHighlight(state: GameState | undefined, catalog: Catalog, card: Card) {
  if (!state) return undefined
  const play = validate(state, catalog, { type: 'PLAY_CARD', cardId: card.id })
  if (!play.ok && !play.candidates?.length) return undefined
  return hasReadyBonus(state, catalog, card, play) ? 'bonus' : 'playable'
}
