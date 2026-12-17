import { battleCatalog as catalog } from '../src/data/collection'
import { currentAttack } from '../src/engine/auras'
import { knownDeckCards } from '../src/engine/deckKnowledge'
import type { PlayerId } from '../src/engine/events'
import { commands, currentHealthValue, effectiveBurdenCost, isDerivedCard, lanes, maxHealthValue, statLabel, type GameState, type OpeningOffers } from '../src/engine/model'
import { ownerOfUnit, teamOf, teamSeats, unitAtSeat } from '../src/engine/teamBattle'
import { isConcealedUnit } from '../src/ui/battleVisibility'
import type { PlayerNames } from '../src/ui/playerSkins'
import { unitArtworkId } from '../src/ui/unitArtworkId'
import { displayCardDescription, displayCardName } from '../src/ui/cardLanguage'
import { t } from '../src/ui/language'
import { describeBattleCard, ownCipherSlots, playerDetails, unitBattleDetails } from './battleDetails'
import { diceOddsDetails } from './localMatchPresentation'

export const duelSeats = ['p1', 'p2'] as const
export const boardSeats = (state: Pick<GameState, 'teamBattle'>): readonly PlayerId[] => state.teamBattle ? teamSeats : duelSeats
export const defaultNames = { p1: '你', p2: '训练对手', p3: '队友', p4: '对手', draw: '平局' }
export const laneNames = { left: '左路', middle: '中路', right: '右路' }
export const describeCard = (card: Parameters<typeof describeBattleCard>[0]) => describeBattleCard(card, catalog)

export function describeOpening(offer?: OpeningOffers) {
  if (!offer) return
  return {
    groups: offer.groups.map(group => ({ cards: group.cards.map(describeCard), replaced: !!group.replaced })),
    selected: offer.selected,
  }
}

export type BoardPerspective = {
  viewer: PlayerId
  names?: PlayerNames
  avatars?: Partial<Record<PlayerId, string>>
  openInformation?: boolean
  revealTeammateHand?: boolean
  blind?: boolean
}

export function projectBoard(state: GameState, { viewer, names = defaultNames, avatars,
  openInformation = false, revealTeammateHand = false, blind = false }: BoardPerspective) {
  const seats = boardSeats(state)
  const friendly = (seat: PlayerId) => state.teamBattle ? teamOf(seat) === teamOf(viewer) : seat === viewer
  const visible = (seat: PlayerId) => !blind && (openInformation || viewer === seat)
  const handVisible = (seat: PlayerId) => visible(seat) || (!blind && revealTeammateHand && !!state.teamBattle && friendly(seat))
  const hand = (seat: PlayerId) => handVisible(seat) && state.players[seat].hand.every(card => !card.id.startsWith('hidden-'))
    ? state.players[seat].hand.map(describeCard) : []
  return {
    team: !!state.teamBattle,
    handSeat: viewer,
    removedCards: state.removedCards.map(({ card, owner }) => ({
      ...describeCard(card), ownerName: owner ? t(names[owner]) : undefined,
    })),
    players: Object.fromEntries(seats.map(seat => {
      const player = state.players[seat]
      return [seat, { id: seat, friendly: friendly(seat), controlled: viewer === seat, name: t(names[seat]),
        avatar: player.battleSkin ? 'battle-skin-' + player.battleSkin : avatars?.[seat] ?? (friendly(seat) ? 'avatar' : 'opponent-avatar'),
        health: player.health, maxHealth: player.maxHealth, energy: player.energy,
        energyCap: player.energyCap, energyLimit: player.energyLimit ?? 7, deck: player.deck.length,
        knownDeck: blind ? [] : knownDeckCards(player, viewer).flatMap(({ definitionId, count, uncertain }) =>
          catalog.cards[definitionId] ? [{ ...describeCard({ id: definitionId, definitionId }), count, uncertain }] : []),
        dice: diceOddsDetails(player),
        discard: player.discard.filter(card => !isDerivedCard(card)).map(describeCard),
        burdens: Object.fromEntries(commands.map(command => [command, effectiveBurdenCost(state, player, command)])),
        handCount: player.hand.length, cipherCount: player.ciphers.length,
        ciphers: visible(seat) && player.ciphers.every(card => !card.id.startsWith('hidden-')) ? ownCipherSlots(player, catalog, seat) : [],
        conditions: playerDetails(player, state, catalog),
        image: player.image ? { ...describeCard(player.image.card), durability: player.image.durability } : null,
        units: lanes.map(lane => {
          const unit = unitAtSeat(state, seat, lane)
          if (!unit) return { lane: laneNames[lane], laneKey: lane, name: '空位' }
          const owner = state.teamBattle ? ownerOfUnit(state, unit.id)! : player
          if (isConcealedUnit(unit, !visible(owner.id))) return { id: unit.id, concealed: true, lane: laneNames[lane], laneKey: lane, name: '未入场随从' }
          const definition = catalog.units[unit.definitionId]
          return { id: unit.id, owner: owner.id, name: displayCardName(definition.name, definition.id), lane: t(laneNames[lane]), laneKey: lane,
            art: unitArtworkId(unit, { state, catalog }), description: displayCardDescription(definition.description ?? '', definition.id),
            details: unitBattleDetails(unit, owner, state, catalog, viewer),
            status: unit.status, sleep: unit.sleep, attack: String(statLabel(currentAttack(state, owner, unit, catalog))),
            health: String(statLabel(currentHealthValue(unit))), maxHealth: String(statLabel(maxHealthValue(unit))) }
        }),
      }]
    })),
    hands: Object.fromEntries(seats.filter(handVisible).map(seat => [seat, hand(seat)])),
    hand: hand(viewer),
  }
}
