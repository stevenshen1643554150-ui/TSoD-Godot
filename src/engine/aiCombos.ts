import { validate } from './actions'
import { remainingAiDeck } from './aiDeck'
import { tithe, vitalPoint } from './aiVitalPoint'
import type { DeckList } from './deck'
import { tacticPosition, type DeckTactic } from './deckTactics'
import type { PlayerId } from './events'
import { isLiving, isSilenced, naturalEnergyCap, other, ultimatumNextHealthCost, type Action, type CardDefinition, type Catalog, type GameState } from './model'

export const ultimatum = 'wulin-18'
const ritual = 'potato-16'
const waterfall = 'wulin-1'
const finaleHealthCost = (phantomPlays: number) => phantomPlays * (phantomPlays + 1) / 2

export function tacticNeedsCard(tactic: DeckTactic, state: GameState, seat: PlayerId) {
  const { own, unit, copies } = tacticPosition(tactic, state, seat)
  return !!unit && copies < (tactic.kind === 'repeat' && !own.extraTurns && own.deck.length > 1 ? 2 : 1)
}

function missingComponents(state: GameState, seat: PlayerId, catalog: Catalog, list: DeckList | undefined, tactics: readonly DeckTactic[]) {
  const self = state.players[seat]
  if (!list || !self.deck.length) return new Set<string>()
  const has = (id: string) => self.hand.some(card => card.definitionId === id)
  const parts = tactics.filter(tactic => tacticNeedsCard(tactic, state, seat)).map(tactic => tactic.card)
  if (list.units.includes('wulin-ronin') && list.cards.includes(ultimatum)) {
    parts.push(...[ultimatum, ritual, waterfall, 'avalon-11'].filter(id => !has(id)))
  } else if (list.cards.includes('yuepunk-16') && list.cards.includes('constellations-10') && list.cards.includes('capital-9')) {
    parts.push(...['yuepunk-16', 'constellations-10', 'capital-9'].filter(id => !has(id)))
    if (!has('potato-15') && !has('yuepunk-3')) parts.push('potato-15', 'yuepunk-3')
  } else if (list.cards.includes(vitalPoint) && list.cards.includes(tithe)) {
    parts.push(...[tithe, vitalPoint].filter(id => !has(id) && !self.ciphers.some(card => card.definitionId === id)))
    if (!self.image && !self.hand.some(card => catalog.cards[card.definitionId].type === 'image')) {
      parts.push(...list.cards.filter(id => catalog.cards[id]?.type === 'image'))
    }
  }
  if (!parts.length) return new Set<string>()
  const remaining = new Set(remainingAiDeck(state, seat, list))
  return new Set(parts.filter(id => remaining.has(id)))
}

export function directDamage(definition: CardDefinition) {
  return definition.effects.reduce((sum, effect) => sum + (
    effect.handler === 'allCharacterDamage' ||
    effect.handler === 'playerCardDamage' && effect.target !== 'self' && effect.target !== 'source'
      ? Number(effect.amount ?? 0) : 0), 0)
}

export function finaleReady(state: GameState, catalog: Catalog, seat: PlayerId, list?: DeckList) {
  const self = state.players[seat]
  const { hand, units, health, deck, cardDamageBonus } = self
  const enemy = state.players[other(seat)]
  if (health <= 1 || deck.length < 2 || !hand.some(card => card.definitionId === ritual) ||
      enemy.damageImmune || enemy.cardImmune) return false
  const wisdom = hand.some(card => card.definitionId === 'avalon-11')
  const ronin = units.some(unit => unit.definitionId === 'wulin-ronin' && isLiving(unit) && !isSilenced(unit))
  const shots = hand.filter(card => !card.phantom).map(card => {
    const base = directDamage(catalog.cards[card.definitionId])
    return base > 0 ? base + (cardDamageBonus ?? 0) : 0
  }).filter(shot => shot > 0).sort((a, b) => b - a)
  const damage = shots.reduce((sum, shot) => sum + shot, 0)
  // Dark Ritual makes a non-phantom copy. Keep energy for one paid follow-up
  // after the Ritual itself raises Play burden.
  const followUp = naturalEnergyCap(self, self.ownTurns + (catalog.cards[ultimatum].durability ?? 3)) >= 3 ? shots[0] ?? 0 : 0
  const multiplier = wisdom && enemy.hand.length >= 3 ? 2 : 1
  const threshold = enemy.health + Number(!!enemy.block) * 5
  let combined = followUp
  for (const [index, shot] of shots.entries()) {
    combined += shot
    const healthCost = finaleHealthCost(index + 1 + Number(multiplier > 1))
    if (combined * multiplier >= threshold && health > healthCost) return true
  }
  const sweeps = list ? remainingAiDeck(state, seat, list).filter(id => id === 'classic-03').length : 0
  const sweepDamage = 3 + (cardDamageBonus ?? 0)
  // Waterfall can place only three copies on the bottom, and needs to find a sweep.
  return ronin && deck.length <= 5 && sweeps > 0 && hand.some(card => card.definitionId === waterfall) &&
    health > 3 * sweepDamage + finaleHealthCost(shots.length + 1 + Number(multiplier > 1)) &&
    (damage + followUp + 3 * sweepDamage) * multiplier >= threshold
}

function discoveredValue(tactics: readonly DeckTactic[], state: GameState, next: GameState, catalog: Catalog, seat: PlayerId, action: Action) {
  const after = next.players[seat]
  let score = 0
  for (const tactic of tactics) {
    const { own, unit, copies, available } = tacticPosition(tactic, state, seat)
    if (!unit) continue
    const card = action.type === 'PLAY_CARD' ? own.hand.find(item => item.id === action.cardId) : undefined
    const updated = after.units.find(item => item.id === unit.id)
    if (tactic.kind === 'refresh') {
      if (card?.definitionId === tactic.card && action.type === 'PLAY_CARD') {
        score += action.targetId === unit.id ? unit.marks ? -18 : 12 : copies === 1 ? -10 : 0
      } else if (unit.marks && after.health > 8 && updated?.definitionId === unit.definitionId) {
        score += !updated.marks ? 12 : Math.max(0, updated.marks.count - unit.marks.count) * 2
      }
    } else {
      if (action.type === 'ENTER' && action.unitId === unit.id) score += 2
      if (available && own.deck.length >= 2 && own.deck.length <= 6 &&
          after.deck.length < own.deck.length && own.units.some(source => source.status === 'DORMANT' &&
            after.units.some(woke => woke.id === source.id && isLiving(woke)))) score += 6
      if (available && (own.extraTurns || own.pendingExtraTurns) && own.deck.length <= 3 &&
          own.units.some(source => isLiving(source) && after.units.some(lost => lost.id === source.id && lost.status === 'DORMANT'))) score -= 9
      if (card?.definitionId !== tactic.card) {
        if (available && copies > 0 && own.extraTurns && !own.deck.length && action.type !== 'END_TURN') {
          const held = own.hand.find(item => item.definitionId === tactic.card)!
          const play = { type: 'PLAY_CARD', cardId: held.id } as const
          if (validate(state, catalog, play).ok && (after.deck.length > 0 || !validate(next, catalog, play).ok)) score -= 24
        }
        continue
      }
      const copied = after.deck.length > own.deck.length
      if (available && copied && (own.extraTurns ?? 0) > 0) score += own.deck.length <= 1 ? 26 : 9
      else if (available && copied && !own.pendingExtraTurns && own.health >= 11 &&
          (own.deck.length <= 1 || copies >= 2 && own.deck.length <= 7)) score += 9
      else score -= 11
    }
  }
  return score
}

export function breaksRepeatReserve(tactics: readonly DeckTactic[], state: GameState, next: GameState, seat: PlayerId) {
  const own = state.players[seat]
  if (!own.extraTurns || !own.pendingExtraTurns || own.deck.length !== 1 || next.turn !== state.turn ||
      !tactics.some(tactic => tactic.kind === 'repeat' && tacticPosition(tactic, state, seat).available)) return false
  const view = next.pendingChoice
  return !next.players[seat].deck.length || view?.owner === seat && view.continuation.kind === 'drawViewed' &&
    view.options.every(option => option.kind === 'card')
}

export function comboValue(state: GameState, next: GameState, catalog: Catalog, seat: PlayerId, action: Action,
  deck?: DeckList, tactics: readonly DeckTactic[] = []) {
  const own = state.players[seat]
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.continuation.kind === 'wulinChoice' &&
      state.pendingChoice.continuation.choice === 'waterfall' && own.units.some(unit => unit.definitionId === 'wulin-ronin' && isLiving(unit))) {
    const option = state.pendingChoice.options.find(item => item.id === action.optionId)
    if (option?.kind === 'card') return Math.min(7, directDamage(catalog.cards[option.card.definitionId]) * 2)
  }
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.continuation.kind === 'wulinChoice' &&
      state.pendingChoice.continuation.choice === 'vitalPoint' && action.optionId === 'energy') return -12
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.continuation.kind === 'drawViewed') {
    const option = state.pendingChoice.options.find(item => item.id === action.optionId)
    if (option?.kind === 'card' && missingComponents(state, seat, catalog, deck, tactics).has(option.card.definitionId)) return 8
  }
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.continuation.kind === 'replaceUnit') {
    const option = state.pendingChoice.options.find(item => item.id === action.optionId)
    if (option?.kind === 'unit') {
      const unit = catalog.units[option.definitionId]
      const skills = Number(!!unit.aura) + Number(!!unit.skills.active) + Number(!!unit.skills.passive?.length) +
        Number(!!unit.marks?.onLimit?.length)
      return unit.baseAttack * .35 + unit.baseMaxHealth * .28 + Math.min(3, skills) -
        (unit.aura === 'morganaCiphers' && !own.ciphers.length ? 4 : 0)
    }
  }
  const discovered = discoveredValue(tactics, state, next, catalog, seat, action)
  if (action.type !== 'PLAY_CARD') return discovered
  const card = own.hand.find(item => item.id === action.cardId)
  if (!card) return 0
  const definition = catalog.cards[card.definitionId]
  const morgana = own.units.some(unit => unit.definitionId === 'avalon-morgana' && isLiving(unit) && !isSilenced(unit))
  if (definition.type === 'cipher' && morgana && own.ciphers.length < 4) return 2
  if (card.definitionId === tithe || card.definitionId === vitalPoint) {
    const otherPiece = card.definitionId === tithe ? vitalPoint : tithe
    if (own.image && own.ciphers.some(item => item.definitionId === otherPiece)) return 7
    if (!own.image && !own.hand.some(item => catalog.cards[item.definitionId].type === 'image')) return -5
  }
  if (definition.effects.some(effect => effect.handler === 'draw' || effect.handler === 'offerDeckView') &&
      own.hand.length < 6) {
    const missing = missingComponents(state, seat, catalog, deck, tactics)
    if (missing.size) return discovered + Math.min(7, 2 + missing.size + 10 / Math.max(3, own.deck.length))
  }
  if (card?.definitionId === ultimatum) return finaleReady(state, catalog, seat, deck) ? 5 : -30
  const free = ultimatumNextHealthCost(own) > 0
  if (card?.definitionId === ritual && free) return next.players[seat].hand.filter(item => item.phantom).length * 2
  if (card?.definitionId === ritual && own.hand.some(item => item.definitionId === ultimatum)) return -8
  if (!free && own.hand.some(item => item.definitionId === ultimatum) && finaleReady(state, catalog, seat, deck) &&
      [waterfall, 'avalon-11'].includes(card.definitionId)) return -7
  return discovered
}
