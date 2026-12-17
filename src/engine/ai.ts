import { currentAttack, hasFrenzy, unitKeyword } from './auras'
import { inactiveSkills } from './avalonEffects'
import { growsWhenHealed } from './deckSynergy'
import { attackTargets, decisionOwner, validate } from './actions'
import { dieChoiceOptions, dieChoiceView } from './capitalEffects'
import { archiveActionValue, archiveKnowledgeEvents, transferredAncient } from './aiArchive'
import { breaksRepeatReserve, comboValue, directDamage, finaleReady, ultimatum } from './aiCombos'
import { remainingAiDeck } from './aiDeck'
import { aiCipherChoices } from './aiCipher'
import { battlePlan, forecast } from './aiHorizon'
import { deckStrategy, planTurn } from './aiStrategy'
import { debtCardId, debtLiability, knownDeckDebts } from './aiDebt'
import { discoverRepeatablePayoffs, payoffActionValue, payoffFollowUps, payoffPositionValue } from './aiPayoffs'
import { analyzeDeckTactics, type DeckTactic } from './deckTactics'
import { vitalPointDefense } from './aiVitalPoint'
import type { AiSearchContext } from './aiExperience'
import { merlinKnownCards } from './aiKnowledge'
import { monteCarloValues } from './aiTree'
import { liveAiSearchBudget, rolloutTurnLine, searchTurn, turnRolloutActions, turnRolloutLines, turnRolloutSamples } from './aiTurnSearch'
import { preferredBurdenOption } from './aiBurden'
import type { PlayerId, SeatMap } from './events'
import { act, legalActions } from './game'
import { currentHealthValue, distinctDiscardedAudio, finiteEvaluation, isLiving, isSilenced, isStunned, lanes, other, recoverableDiscardCiphers,
  type Action, type Card, type CardDefinition, type Catalog, type GameState, type Player, type Unit } from './model'
import { createUnit } from './setup'
import { opponentOf, ownerOfUnit, sameSide, teammateOf, teamSeats, unitAtSeat, wonMatch } from './teamBattle'
import { visibleViewOptions } from './view'

export type SeatControl = 'human' | 'ai'
export type MatchSeats = SeatMap<SeatControl>
export const humanSeats: MatchSeats = { p1: 'human', p2: 'human' }
export type AiPolicy = { health: number; field: number; resources: number; pressure: number }
export const baselinePolicy: AiPolicy = { health: 1, field: 1, resources: 1, pressure: 1 }

export { decisionOwner } from './actions'

function cardValue(definition: CardDefinition): number {
  if (definition.id === debtCardId) return 0
  const effects = definition.active?.effects ?? definition.effects
  if (effects.some(effect => ['playerCardDamage', 'modifyStats', 'drawAndFreeAction', 'freeNextPlay'].includes(effect.handler))) return 2.5
  if (effects.some(effect => ['crusade', 'rebuildFromRemoved'].includes(effect.handler))) return 1.45
  if (definition.type === 'plugin' && definition.derivedOnly && !definition.pluginUpgrade) return 3
  return definition.type === 'audio' ? 2 : 1.8
}

function damageCard(definition: CardDefinition) {
  return definition.effects.some(effect => ['playerCardDamage', 'allCharacterDamage', 'lowestEnemyDamage'].includes(effect.handler) ||
    effect.handler === 'star' && ['ember', 'meteorRoll', 'meteorShower'].includes(effect.star ?? ''))
}

function publicSimulation(state: GameState, catalog: Catalog, seat: PlayerId, sample = 0, context?: AiSearchContext) {
  const simulation = structuredClone({ ...state, eventTrace: [], history: compactSimulationHistory(state) })
  const ordinary = Object.values(catalog.cards).filter(card => !card.derivedOnly && !card.onDraw?.length && !card.onViewed?.length)
  const generic = (ordinary.length ? ordinary : Object.values(catalog.cards)).map(card => card.id)
  const seats = state.teamBattle ? teamSeats : ['p1', 'p2'] as const
  // Mask unrevealed cards and the live RNG. The engine only sees a reproducible hypothetical deal.
  simulation.randomState = (Math.imul(state.turn, 2246822519) + Math.imul(sample, 3266489917) + 127) >>> 0
  let drawSample = simulation.randomState
  const revealed = merlinKnownCards(state, seat)
  const transferred = transferredAncient(state, seat)
  if (transferred) revealed.set(transferred.card.id, transferred.card)
  const own = state.players[seat]
  if (own.deck.length === 1) {
    const lastId = own.deck[0].id
    const insertion = state.history.findLast(record => record.playerId === seat && record.status === 'resolved' &&
      record.result?.cardId === lastId && (record.type === 'TRANSFORM_CARD' ||
        record.type === 'DECK_INSERT' && record.payload.revealInsertion))
    const card = insertion?.type === 'DECK_INSERT' ? insertion.payload.card as Card | undefined : undefined
    if (card) revealed.set(card.id, card)
  }
  const knownDeck = context?.deck && remainingAiDeck(state, seat, context.deck).filter(id => !!catalog.cards[id])
  const drawIndex = (length: number) => {
    drawSample = (Math.imul(drawSample, 1664525) + 1013904223) >>> 0
    return drawSample % length
  }
  const mask = (cards: Card[], prefix: string, hideIds = false, composition?: string[], publicDebts: Card[] = []) => {
    const unexplored = publicDebts.length ? cards.flatMap((card, index) => revealed.has(card.id) ? [] : [index]) : []
    const debts = new Map<number, Card>()
    const remapped = new Map<string, string>()
    for (const debt of publicDebts) {
      if (revealed.has(debt.id) || !unexplored.length) continue
      const index = unexplored.splice(drawIndex(unexplored.length), 1)[0]
      const id = prefix + index
      debts.set(index, { ...debt, id })
      remapped.set(debt.id, id)
    }
    for (const [index, card] of cards.entries()) {
      const shown = revealed.get(card.id) ?? debts.get(index)
      if (shown) { cards[index] = shown; continue }
      const definitionId = composition?.length ? composition.splice(drawIndex(composition.length), 1)[0] : generic[drawIndex(generic.length)]
      cards[index] = { id: hideIds ? prefix + index : card.id, definitionId }
    }
    return remapped
  }
  // Preserve the public number of face-down slots without executing their
  // actual effects in speculative branches.
  const inert = ordinary.find(card => card.type === 'audio' && !card.triggers.length)
  const placeholder = Object.values(catalog.units)[0]
  for (const enemy of seats.filter(id => !sameSide(state, id, seat))) {
    const secret = simulation.players[enemy]
    mask(secret.hand, 'hidden-hand-')
    const cipherPrefix = state.teamBattle ? 'hidden-cipher-' + enemy + '-' : 'hidden-cipher-'
    secret.ciphers = inert ? secret.ciphers.map((_, index) => ({ id: cipherPrefix + index, definitionId: inert.id })) : []
    if (placeholder) secret.units = secret.units.map(unit => unit.status === 'NOT_DEPLOYED'
      ? createUnit(placeholder, unit.id, unit.order, unit.lane) : unit)
  }
  for (const side of seats) {
    // The recorded insertions give a count, never the positions in the live shuffled deck.
    const player = simulation.players[side]
    const debtIds = mask(player.deck, 'hidden-deck-' + side + '-', true,
      side === seat ? knownDeck?.filter(id => id !== debtCardId) : undefined, knownDeckDebts(state.players[side], seat))
    for (const viewer of seats) {
      for (const note of player.deckKnowledge?.[viewer] ?? []) {
        const sampled = note.cardId && debtIds.get(note.cardId)
        if (sampled) note.cardId = sampled
      }
    }
  }
  return simulation
}

export function compactSimulationHistory(state: GameState) {
  if (state.pendingChoice || state.eventStack.length || state.eventQueue.length) return state.history
  const highest = state.history.reduce((max, event) => Math.max(max, event.sequence), 0)
  const known = new Set(archiveKnowledgeEvents(state.history))
  // Some cards count plays across the entire match.
  const publicInsertions = new Set(state.history.filter(event => event.type === 'DECK_INSERT' && event.payload.revealInsertion ||
    event.type === 'TRANSFORM_CARD' && event.payload.fromDeck).slice(-12))
  return state.history.filter(event => event.type === 'PLAY_CARD' || publicInsertions.has(event) ||
    event.type === 'CIPHER_TRIGGER' && event.message?.endsWith('公开并触发死穴') ||
    event.sequence === highest || known.has(event))
}

function skillProgress(unit: Unit, catalog: Catalog) {
  const count = unit.marks?.count ?? 0
  const limit = unit.marks?.limit
  const definition = catalog.units[unit.definitionId]
  if (limit && limit > 0 && definition.marks?.onLimit?.length) {
    const remaining = Math.max(0, limit - count)
    return 2 * (1 - remaining / limit) + 7 / (remaining + 1) - 7 / (limit + 1)
  }
  return definition.marks ? Math.min(6, count) * .45 : 0
}

function imageValue(player: Player, catalog: Catalog, teamBattle: boolean) {
  const image = player.image
  if (!image) return 0
  const definition = catalog.cards[image.card.definitionId]
  if (teamBattle && definition.triggers?.some(trigger => trigger.effect.handler === 'factorySupply')) {
    // The factory can spend a charge later for the same card. An unused phantom in hand expires this turn.
    return 2 + image.durability * 5
  }
  if (definition.triggers?.some(trigger => trigger.effect.handler === 'setDiscardCipher')) {
    const targets = new Set(recoverableDiscardCiphers(player, catalog).map(card => catalog.cards[card.definitionId].name))
    const uses = Math.min(image.durability, targets.size, 4 - player.ciphers.length)
    // An empty discard pile gives the image only speculative future value.
    return uses > 0 ? 2 + uses * .8 : .35
  }
  return 2 + image.durability * .5
}

function pluginValue(state: GameState, catalog: Catalog, player: Player, unit: Unit, power: number) {
  const plugin = unit.plugin
  if (!plugin || (plugin.durability !== null && plugin.durability <= 0)) return 0
  const enemySeat = opponentOf(state, player.id, unit.id)
  const opposite = unitAtSeat(state, enemySeat, unit.lane)
  const enemy = (state.teamBattle && opposite && ownerOfUnit(state, opposite.id)) || state.players[enemySeat]
  const reflect = isLiving(opposite) && !isStunned(opposite) ? currentAttack(state, enemy, opposite, catalog) : 0
  const remaining = .65 + Math.min(plugin.durability ?? 4, 4) * .0875
  let value: number
  switch (plugin.card.definitionId) {
    case 'potato-18':
      value = -Math.max(1.5, Math.min(7, reflect))
      break
    case 'wulin-4':
    case 'wulin-4.1':
      // The opponent's stun and silence are already scored on their side.
      value = isLiving(opposite) ? 1.5 : .25
      break
    case 'wulin-6':
    case 'wulin-6.1':
      value = 1.4 + Number(!!(isLiving(opposite) ? opposite.block : enemy.block)) * 2.6 +
        (unit.block ? plugin.card.definitionId === 'wulin-6.1' ? 2 : 1.3 : 0)
      break
    case 'wulin-7.1':
      return 0 // The blade's attack is already scored through currentAttack.
    case 'wulin-7.2':
      return (plugin.durability ?? 0) * .85
    case 'wulin-11':
    case 'wulin-11.1': {
      const { skills, marks } = catalog.units[unit.definitionId]
      const repeatable = skills.active || skills.passive?.length || marks?.onLimit?.length
      value = !repeatable || inactiveSkills(unit, catalog) ? .15 : plugin.card.definitionId === 'wulin-11.1' ? 5 : 3.4
      break
    }
    case 'wulin-14':
    case 'wulin-14.1':
      value = 2.45 + Math.min(6, Math.max(0, power)) * .2 + Math.min(6, Math.max(0, reflect)) * .28
      if (unit.definitionId === 'wulin-muguiying' && !isSilenced(unit)) value += 1.3
      break
    case 'wulin-16':
    case 'wulin-16.1':
      value = 1.5 + (isLiving(opposite) ? enemy.units.filter(target => isLiving(target) &&
        Math.abs(lanes.indexOf(target.lane) - lanes.indexOf(opposite.lane)) === 1).length * Math.min(2.4, Math.max(0, power) * .55) : 0)
      break
    case 'wulin-17':
    case 'wulin-17.1':
      value = (plugin.card.definitionId === 'wulin-17.1' ? 3.8 : 3) + Math.min(6, Math.max(0, reflect)) * .16
      break
    default:
      return 0
  }
  return value * remaining
}

function sideHealth(state: GameState, seat: PlayerId) {
  const health = state.players[seat].health
  return state.teamBattle ? Math.max(0, health) + Math.max(0, state.players[teammateOf(seat)].health) : health
}

function healthToDefeat(state: GameState, seat: PlayerId) {
  const health = state.players[seat].health
  return state.teamBattle ? Math.min(health, state.players[teammateOf(seat)].health) : health
}

function positionValue(state: GameState, catalog: Catalog, seat: PlayerId, policy: AiPolicy) {
  if (state.phase === 'ended') return state.winner === null ? 0 : wonMatch(state, seat) ? 10_000 : -10_000
  const evaluate = (id: PlayerId) => {
    const player = state.players[id]
    const health = state.teamBattle ? Math.max(0, player.health) : player.health
    const heroValue = health * .9 - Math.max(0, 12 - health) * 1.65
    if (state.teamBattle && health === 0) return heroValue * policy.health
    const allied = sameSide(state, id, seat)
    const handValue = allied ? player.hand.reduce((sum, card) => sum + cardValue(catalog.cards[card.definitionId]), 0)
      : player.hand.reduce((sum, card) => sum + (card.definitionId === debtCardId ? 0 : 2), 0)
    const support = imageValue(player, catalog, !!state.teamBattle) + player.ciphers.length * 2.7
    const ammunition = allied ? player.hand.filter(card => damageCard(catalog.cards[card.definitionId])).length : 0
    const resources = handValue + support + Math.min(6, player.deck.length) * .4 + (state.active === id ? player.energy * .4 : 0) +
      Number(!!player.freeAction) * 1.5 + Number(player.freePlayTurn === state.turn) * 2 +
      (player.cardDamageBonus ?? 0) * (1.45 + Math.min(3, ammunition) * .45) -
      Math.max(0, player.burden.PLAY_CARD - 1) * .6 - Math.max(0, 3 - player.deck.length) * 2 -
      debtLiability(state, catalog, player, seat)
    const field = player.units.reduce((sum, unit) => {
      const definition = catalog.units[unit.definitionId]
      const progress = skillProgress(unit, catalog) + (definition.discardAudioThreshold
        ? Math.min(1, distinctDiscardedAudio(player, catalog) / definition.discardAudioThreshold) ** 2 * 5 : 0)
      if (unit.status !== 'ALIVE' || unit.currentHealth <= 0) {
        return sum + progress * .35 - (unit.status === 'DORMANT' ? unit.sleep * 1.4 : 0)
      }
      const attack = currentAttack(state, player, unit, catalog)
      const power = finiteEvaluation(attack)
      const health = currentHealthValue(unit)
      const cardAura = definition.aura === 'firstCardDamage' || definition.aura === 'extraCardDamage'
      const scheduledGrowth = growsWhenHealed(definition) ? state.turnEndEffects.filter(effect =>
        effect.playerId === id && effect.targetId === unit.id && (effect.effect.gods === 'relief' || effect.effect.handler === 'heal')).length * 1.8 : 0
      const engine = isSilenced(unit) ? progress * .45 : progress + scheduledGrowth + (cardAura ? 1.8 + Math.min(3, ammunition) * 1.1 : 0)
      const stunned = isStunned(unit)
      const stats = 5 + power * 1.05 + finiteEvaluation(health) * .72 + (unit.block ? 2 : 0) +
        (hasFrenzy(state, catalog, id, unit) ? power * .3 : 0) + (unit.evade ? .6 : 0) +
        (unitKeyword(state, catalog, id, unit, 'keen') ? 2 : 0) - (stunned ? Math.max(1, unit.stun) * 1.5 : 0) -
        (isSilenced(unit) ? 1.25 : 0) + engine + pluginValue(state, catalog, player, unit, power)
      const targets = attackTargets(state, id, unit, catalog)
      const pressure = stunned ? 0 : targets.reduce((total, target) => {
        if (!target.unitId) return total + power * (hasFrenzy(state, catalog, id, unit) ? .72 : .36)
        const defender = state.players[target.playerId].units.find(item => item.id === target.unitId)!
        const defenderHealth = currentHealthValue(defender)
        const losesAttacker = !unitKeyword(state, catalog, id, unit, 'prudent') && !isStunned(defender) &&
          currentAttack(state, state.players[target.playerId], defender, catalog) >= health
        // A visible one-sided trade on the reply matters more than a mutual kill.
        const cleanKill = !defender.block && attack >= defenderHealth && !losesAttacker
        return total + finiteEvaluation(Math.min(defenderHealth, attack)) * .2 +
          (cleanKill ? 3.5 : attack >= defenderHealth ? 1.25 : 0) - (losesAttacker ? 1.25 : 0)
      }, 0) / (targets.length || 1)
      return sum + stats * policy.field + pressure * policy.pressure
    }, 0)
    return heroValue * policy.health + resources * policy.resources + field
  }
  const score = evaluate(seat) - evaluate(other(seat)) + vitalPointDefense(state, seat)
  if (!state.teamBattle) return score
  const ally = teammateOf(seat)
  return score + evaluate(ally) - evaluate(other(ally)) +
    (state.players[ally].health > 0 ? vitalPointDefense(state, ally) : 0)
}

function choices(state: GameState, catalog: Catalog, context?: AiSearchContext) {
  const legal = legalActions(state, catalog)
  const preferred = preferredBurdenOption(state, catalog)
  const burdenChoice = preferred && legal.find(action => action.type === 'CHOOSE_OPTION' && action.optionId === preferred)
  if (burdenChoice) return [burdenChoice]
  if (!state.pendingChoice) return legal.filter(action => action.type !== 'PLAY_CARD' ||
    state.players[state.active].hand.find(card => card.id === action.cardId)?.definitionId !== ultimatum ||
    finaleReady(state, catalog, state.active, context?.deck))
  const continuation = state.pendingChoice.continuation
  if (continuation.kind === 'capitalChoice' && continuation.plan.choice === 'die' && continuation.plan.selected !== undefined) {
    return legal.filter(action => action.type !== 'CHOOSE_OPTION' || action.optionId === dieChoiceOptions.confirm || action.optionId === dieChoiceOptions.cancel)
  }
  const navigation = new Set(visibleViewOptions(state.pendingChoice).flatMap(option =>
    option.kind === 'text' && (option.action === 'next' || option.action === 'previous') ? [option.id] : []))
  const options = legal.filter(action => action.type !== 'CHOOSE_OPTION' || !navigation.has(action.optionId))
  return aiCipherChoices(state, options)
}

type Candidate = { action: Action; next?: GameState; value: number; uncertain: boolean }

function candidateValue(state: GameState, catalog: Catalog, seat: PlayerId, action: Action, policy: AiPolicy,
  context?: AiSearchContext, discovered?: readonly DeckTactic[]) {
  const result = act(state, catalog, action)
  if (!result.ok) return { value: -Infinity, next: undefined, uncertain: false }
  const next = result.state
  const uncertain = next.randomState !== state.randomState || next.history.slice(state.history.length).some(event =>
    event.type === 'DRAW' || event.type === 'DECK_SHUFFLE')
  let value = action.type === 'END_TURN' && next.phase !== 'ended'
    ? positionValue(state, catalog, seat, policy) : positionValue(next, catalog, seat, policy)
  if (next.phase === 'ended') {
    if (wonMatch(next, seat) && uncertain) value = positionValue(state, catalog, seat, policy) + 14
    return { value, next, uncertain }
  }
  if (action.type === 'SWAP') value -= .85
  if (action.type === 'PLAY_CARD') {
    if (next.pendingChoice?.owner === seat) value += 1.75
    const player = state.players[seat]
    const card = player.hand.find(item => item.id === action.cardId)
    if (card && catalog.cards[card.definitionId].pluginUpgrade && player.units.some(unit =>
      catalog.units[unit.definitionId].skills.active?.effects.some(effect => effect.wulin === 'smith') &&
      validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: unit.id }).ok)) value -= 3.5
  }
  if (action.type === 'CHOOSE_OPTION' && state.pendingChoice?.mode === 'cipher' && action.optionId !== 'cipher:decline') value -= .3
  value += archiveActionValue(state, next, catalog, seat, action)
  value += comboValue(state, next, catalog, seat, action, context?.deck, discovered)
  const payoffs = context?.deck && !context.ignoreDiscoveredTactics ? discoverRepeatablePayoffs(catalog, context.deck) : []
  if (payoffs.length) {
    value += payoffActionValue(state, next, seat, action, payoffs)
    if (!uncertain && next.turn === state.turn) value += payoffPositionValue(next, catalog, seat, payoffs)
  }
  return { value, next, uncertain }
}

const unknownChoice = (state: GameState) => state.pendingChoice?.continuation.kind === 'starChoice' &&
  state.pendingChoice.continuation.choice === 'astrology'

function tacticalPriority(state: GameState, catalog: Catalog, seat: PlayerId, action: Action) {
  if (action.type === 'PLAY_CARD') {
    if (action.targetId === other(seat) || state.teamBattle && action.targetId === other(teammateOf(seat))) return 9
    const card = state.players[seat].hand.find(item => item.id === action.cardId)
    if (card && damageCard(catalog.cards[card.definitionId])) return 6
  }
  if (action.type === 'ATTACK') return 8
  if (action.type === 'CHOOSE_OPTION' || action.type === 'ACTIVE_SKILL' || action.type === 'ACTIVE_IMAGE') return 7
  return action.type === 'END_TURN' ? 0 : 4
}

// Attributes such as lastAttackTurn and effectOrigins are inserted in play
// order. Compare records by field and arrays by index, preserving infinities.
function sameOutcome(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameOutcome(v, b[i]))
  }
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every(k => Object.hasOwn(right, k) && sameOutcome(left[k], right[k]))
}

// A narrow search can explore "card, command" but miss the reverse order.
// Compare resolved public positions, not card names or nominal command costs.
function savesCard(state: GameState, play: Candidate, command: Candidate) {
  const { action, next } = play
  const alternative = command.next
  if (action.type !== 'PLAY_CARD' || !next || !alternative || play.uncertain !== command.uncertain ||
      next.pendingChoice || alternative.pendingChoice || next.phase !== 'action' || next.turn !== state.turn ||
      (command.action.type !== 'ENTER' && command.action.type !== 'SWAP' && command.action.type !== 'ATTACK')) return false
  const seat = state.active
  const before = state.players[seat]
  const paid = next.players[seat]
  const kept = alternative.players[seat]
  const card = before.hand.find(item => item.id === action.cardId)
  if (!card || card.phantom || kept.energy < paid.energy || paid.discard.at(-1)?.id !== card.id ||
      kept.hand.length !== before.hand.length || paid.hand.length !== kept.hand.length - 1 ||
      !sameOutcome(kept.hand, before.hand) || !sameOutcome(kept.discard, before.discard) ||
      !sameOutcome(kept.units, paid.units)) return false
  // Only ignore the ordinary hand -> discard transfer, play counter and
  // corresponding burden increments. Preserve triggered effects on any seat.
  const type = command.action.type
  if (paid.burden[type] !== before.burden[type] || kept.burden.PLAY_CARD !== before.burden.PLAY_CARD ||
      kept.burden[type] - paid.burden[type] > paid.burden.PLAY_CARD - kept.burden.PLAY_CARD ||
      paid.cardsUsedThisTurn !== (kept.cardsUsedThisTurn ?? 0) + 1) return false
  // A shared entry trigger can itself sample the deck (e.g. Kai). Only
  // accept the same event sequence and RNG state, never a lucky card roll.
  if (play.uncertain) {
    const sequence = (s: GameState) => s.history.slice(state.history.length)
      .filter(e => !['PLAY_CARD', 'CARD_STAGE', 'CARD_EFFECT', 'DISCARD_INSERT'].includes(e.type))
      .map(e => [e.type, e.playerId, e.type === 'ENTER' ? e.sourceId : e.targets, e.status])
    if (!sameOutcome(sequence(next), sequence(alternative))) return false
  }
  const normalized = { ...kept, energy: paid.energy, hand: kept.hand.filter(item => item.id !== card.id),
    discard: [...kept.discard, card], cardsUsedThisTurn: paid.cardsUsedThisTurn,
    burden: { ...kept.burden, [type]: paid.burden[type], PLAY_CARD: paid.burden.PLAY_CARD } }
  return sameOutcome(next, { ...alternative, history: next.history, eventTrace: next.eventTrace,
    players: { ...alternative.players, [seat]: normalized } })
}

function tactics(state: GameState, catalog: Catalog, seat: PlayerId, policy: AiPolicy, roots: Candidate[], deep: boolean,
  context?: AiSearchContext, discovered?: readonly DeckTactic[]) {
  type Line = { root: Candidate; state?: GameState; value: number; uncertain: boolean; opensAttack?: boolean }
  const order = new Map<Candidate, number>()
  const betterPrefix = new Map<Candidate, Set<Candidate>>()
  const followUp = new Map<Candidate, Candidate>()
  const enemy = other(seat)
  const start: Line[] = roots.map(root => ({ root, state: root.next, value: root.value, uncertain: root.uncertain }))
  const wins = new Set(roots.filter(root => !root.uncertain && wonMatch(root.next, seat)))
  const best = new Map(start.map(line => [line.root, line]))
  if (wins.size) return { wins, best, order, followUp, betterPrefix }
  // Compare both orders on the same masked deal before pruning low-scoring
  // setup actions. Never depend on a newly drawn card to complete the pair.
  const pairs: Line[] = []
  if (!state.pendingChoice && context?.trainingDepth !== 1) {
    let budget = deep ? 12 : 5
    for (const strike of roots) {
      if (strike.action.type !== 'ATTACK') continue
      const { unitId } = strike.action
      const before = state.players[seat].units.find(unit => unit.id === unitId)
      if (!before) continue
      const power = currentAttack(state, state.players[seat], before, catalog)
      for (const setup of roots) {
        const next = setup.next
        if (!budget || !next || next.turn !== state.turn || next.pendingChoice || next.phase === 'ended' ||
            decisionOwner(next) !== seat || setup.action.type === 'ATTACK' || setup.action.type === 'END_TURN') continue
        const unit = next.players[seat].units.find(item => item.id === unitId)
        if (!unit || !isLiving(unit) || (next.players[seat].image?.card.id === state.players[seat].image?.card.id &&
            currentAttack(next, next.players[seat], unit, catalog) <= power &&
            currentHealthValue(unit) <= currentHealthValue(before) && !(unit.block && !before.block) &&
            next.players[seat].burden.ATTACK >= state.players[seat].burden.ATTACK)) continue
        if (!validate(next, catalog, strike.action).ok) continue
        budget--
        const step = candidateValue(next, catalog, seat, strike.action, policy, context, discovered)
        if (!step.next) continue
        const uncertain = setup.uncertain || step.uncertain
        if (!uncertain && wonMatch(step.next, seat)) wins.add(setup)
        const value = uncertain && wonMatch(step.next, seat) ? setup.value + 14 : step.value
        const line = { root: setup, state: step.next, value, uncertain, opensAttack: true }
        pairs.push(line)
        if (value > best.get(setup)!.value) best.set(setup, line)
        const after = strike.next
        if (!after || after.turn !== state.turn || after.pendingChoice || after.phase === 'ended' ||
            decisionOwner(after) !== seat || !validate(after, catalog, setup.action).ok) continue
        const reverse = act(after, catalog, setup.action)
        if (!reverse.ok || reverse.state.pendingChoice || step.next.pendingChoice ||
            reverse.state.randomState !== step.next.randomState || reverse.state.turn !== step.next.turn ||
            reverse.state.phase !== step.next.phase || wonMatch(reverse.state, seat)) continue
        // Compare the completed pair before the immediate reward for attacking
        // can outweigh the full line. A different cost or trigger invalidates it.
        // A setup may also draw. Both orders must leave the *same* masked
        // draw in hand. Neither the attack nor its score requires playing it.
        if (!state.teamBattle && !strike.uncertain && step.next.randomState === state.randomState &&
            step.next.turn === state.turn &&
            step.next.players[enemy].health < reverse.state.players[enemy].health &&
            !reverse.state.history.slice(after.history.length).some(e => e.type === 'DECK_SHUFFLE')) {
          const outcome = (s: GameState) => [s.players[seat], { ...s.players[enemy], health: 0 },
            s.timedEffects, s.turnEndEffects, s.removedCards, s.active, s.eventStack]
          if (sameOutcome(outcome(step.next), outcome(reverse.state))) {
            const prefixes = betterPrefix.get(strike) ?? new Set<Candidate>()
            prefixes.add(setup)
            betterPrefix.set(strike, prefixes)
          }
        }
        const gain = positionValue(step.next, catalog, seat, policy) - positionValue(reverse.state, catalog, seat, policy)
        if (gain <= .1 || value < strike.value - .5) continue
        const bonus = Math.min(3, .75 + gain)
        // The better prefix spends the same attack. Credit its tempo once.
        if (sideHealth(step.next, enemy) < sideHealth(reverse.state, enemy) &&
            (!followUp.has(setup) || strike.value > followUp.get(setup)!.value)) followUp.set(setup, strike)
        order.set(setup, Math.max(order.get(setup) ?? 0, bonus))
        order.set(strike, Math.min(order.get(strike) ?? 0, -bonus * .5))
        if (!uncertain && !strike.uncertain) context?.reviewOrder?.(setup.action, strike.action, gain)
      }
    }
  }
  const payoffs = context?.deck && !context.ignoreDiscoveredTactics && context.trainingDepth !== 1
    ? discoverRepeatablePayoffs(catalog, context.deck) : []
  if (payoffs.length) {
    let remaining = 6
    for (const line of [...start].sort((a, b) => b.value - a.value)) {
      const position = line.state
      if (!remaining) break
      if (!position || line.uncertain || position.turn !== state.turn) continue
      for (const action of payoffFollowUps(position, catalog, seat, payoffs)) {
        const step = candidateValue(position, catalog, seat, action, policy, context, discovered)
        if (!step.uncertain && step.next &&
            (step.next.players[seat].cardDamageBonus ?? 0) > (position.players[seat].cardDamageBonus ?? 0)) {
          if (wonMatch(step.next, seat)) wins.add(line.root)
          if (step.value > best.get(line.root)!.value) best.set(line.root, { ...line, state: step.next, value: step.value })
        }
        if (--remaining === 0) break
      }
    }
  }
  // A swap can look like a small change until the unit actually attacks.
  // Check newly opened attacks before discarding swap branches by their immediate score.
  if (context?.trainingDepth !== 1) {
    for (const line of start) {
      const position = line.state
      if (line.root.action.type !== 'SWAP' || !position || position.pendingChoice || position.phase === 'ended' ||
          position.turn !== state.turn || decisionOwner(position) !== seat) continue
      for (const unit of position.players[seat].units.filter(isLiving)) {
        const before = state.players[seat].units.find(ally => ally.id === unit.id)
        if (!before || before.lane === unit.lane) continue
        const attack = { type: 'ATTACK', unitId: unit.id } as const
        const targets = attackTargets(position, seat, unit, catalog)
        if (targets.length !== 1 || targets[0].unitId || attackTargets(state, seat, before, catalog).some(target => !target.unitId) ||
            !validate(position, catalog, attack).ok) continue
        const step = candidateValue(position, catalog, seat, attack, policy, context, discovered)
        const uncertain = line.uncertain || step.uncertain
        if (!uncertain && wonMatch(step.next, seat)) wins.add(line.root)
        if (step.next && step.value > best.get(line.root)!.value) {
          const opensAttack = !uncertain && sideHealth(step.next, enemy) < sideHealth(position, enemy)
          best.set(line.root, { root: line.root, state: step.next, value: step.value, uncertain, opensAttack })
        }
      }
    }
  }
  if (wins.size) return { wins, best, order, followUp, betterPrefix }
  let frontier = start
  const close = healthToDefeat(state, enemy) <= 12
  const extend = context?.deck && !state.teamBattle && !context.ignoreDiscoveredTactics && !state.pendingChoice
  const budgets = extend && deep ? (close ? [54, 36, 24, 16, 10, 6] : [48, 30, 18, 12, 8]) : deep ? (close ? [60, 36, 16] : [60, 36]) : (close ? [10, 8] : [10])
  for (const budget of context?.trainingDepth ? budgets.slice(0, context.trainingDepth - 1) : budgets) {
    const next: Line[] = frontier === start ? [...pairs] : []
    const open = frontier.filter(line => line.state?.phase !== 'ended' && line.state?.turn === state.turn &&
      decisionOwner(line.state) === seat && !unknownChoice(line.state!))
    const width = deep ? 6 : 3
    const pressure = open.filter(line => !line.uncertain).sort((a, b) =>
      healthToDefeat(a.state!, enemy) - healthToDefeat(b.state!, enemy) || b.value - a.value)
    const field = open.sort((a, b) => b.value - a.value)
    // Keep a branch with resources left for a multi-step payoff, even when
    // a cheap setup cannot compete with the best immediate hit.
    const setup = extend && deep ? open.filter(line => !line.uncertain && line.state!.players[seat].energy > 0)
      .sort((a, b) => b.state!.players[seat].energy - a.state!.players[seat].energy || b.value - a.value).slice(0, 1) : []
    const lines = [...new Set([...pressure.slice(0, width >> 1), ...setup, ...field])].slice(0, width)
    if (!lines.length) break
    const perLine = Math.floor(budget / lines.length)
    for (const line of lines) {
      const position = line.state!
      const seen = new Set<string>()
      const moves = choices(position, catalog, context)
        .filter(action => {
          if (!extend) return true
          if (action.type === 'END_TURN') return false
          if (action.type !== 'PLAY_CARD') return true
          const card = position.players[seat].hand.find(item => item.id === action.cardId)
          if (!card || line.uncertain && !state.players[seat].hand.some(item => item.id === card.id)) return false
          const key = JSON.stringify([{ ...card, id: undefined }, action.targetId])
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        .map(action => ({ action, priority: tacticalPriority(position, catalog, seat, action) }))
        .sort((a, b) => b.priority - a.priority)
      for (const { action } of moves.slice(0, perLine)) {
        const step = candidateValue(position, catalog, seat, action, policy, context, discovered)
        if (!step.next) continue
        const uncertain = line.uncertain || step.uncertain
        const continuation = { root: line.root, state: step.next, value: step.value, uncertain }
        if (!uncertain && wonMatch(step.next, seat)) wins.add(line.root)
        const value = uncertain && wonMatch(step.next, seat) ? Math.min(line.root.value + 14, step.value) : step.value
        if (value > best.get(line.root)!.value) best.set(line.root, { ...continuation, value })
        next.push({ ...continuation, value })
      }
    }
    if (wins.size) break
    frontier = next
  }
  return { wins, best, order, followUp, betterPrefix }
}

function publicLethal(state: GameState | undefined, catalog: Catalog, seat: PlayerId, maxDepth = 3): boolean {
  if (!state) return false
  if (state.phase === 'ended') return wonMatch(state, other(seat))
  const enemy = decisionOwner(state)
  if (sameSide(state, enemy, seat) || state.opening || state.pendingChoice) return false
  const player = state.players[enemy]
  const known = merlinKnownCards(state, seat)
  const damage = player.hand.filter(card => known.has(card.id) &&
    directDamage(catalog.cards[card.definitionId]) > 0).map(card => card.id)
  const attackers = player.units.filter(isLiving)
  const power = attackers.reduce((sum, unit) => sum + Math.max(0, currentAttack(state, player, unit, catalog)) * (hasFrenzy(state, catalog, enemy, unit) ? 2 : 1), 0)
  if (healthToDefeat(state, seat) > power && !damage.length && !player.image &&
      !attackers.some(unit => catalog.units[unit.definitionId].skills.active)) return false

  let budget = 26
  let frontier = [state]
  for (let depth = 0; depth < Math.min(3, maxDepth) && budget > 0; depth++) {
    const next: GameState[] = []
    for (const position of frontier) {
      const options = legalActions(position, catalog).filter(action =>
        action.type === 'ATTACK' || action.type === 'ACTIVE_SKILL' || action.type === 'ACTIVE_IMAGE' || action.type === 'SWAP' ||
        action.type === 'PLAY_CARD' && damage.includes(action.cardId))
        .sort((a, b) => Number(b.type === 'PLAY_CARD') - Number(a.type === 'PLAY_CARD'))
      for (const action of options.slice(0, budget)) {
        budget--
        const result = act(position, catalog, action)
        if (!result.ok) continue
        if (result.state.randomState !== position.randomState ||
            result.state.history.slice(position.history.length).some(event => event.type === 'DRAW' || event.type === 'DECK_SHUFFLE')) continue
        if (wonMatch(result.state, enemy)) return true
        if (result.state.phase !== 'ended' && decisionOwner(result.state) === enemy && !result.state.pendingChoice) next.push(result.state)
      }
      if (budget <= 0) break
    }
    frontier = next.sort((a, b) => healthToDefeat(a, seat) - healthToDefeat(b, seat) ||
      b.players[enemy].energy - a.players[enemy].energy).slice(0, 3)
  }
  return false
}

function loseAfterPassing(state: GameState | undefined, catalog: Catalog, seat: PlayerId, maxDepth?: number) {
  if (!state || state.phase === 'ended' || decisionOwner(state) !== seat) return publicLethal(state, catalog, seat, maxDepth)
  if (state.pendingChoice) return false
  const result = act(state, catalog, { type: 'END_TURN' })
  return result.ok && publicLethal(result.state, catalog, seat, maxDepth)
}

function survivesPassing(state: GameState | undefined, catalog: Catalog, seat: PlayerId, maxDepth?: number) {
  return !!state && !state.pendingChoice && !loseAfterPassing(state, catalog, seat, maxDepth)
}

type RankedAction = { action: Action; entry?: Candidate; win?: boolean; safe?: boolean }

function rankedActions(state: GameState, catalog: Catalog, policy: AiPolicy, lookahead: boolean, context?: AiSearchContext): RankedAction[] {
  if (state.eventsHalted || state.phase === 'ended') return []
  const seat = decisionOwner(state)
  const discovered = context?.deck && !context.ignoreDiscoveredTactics ? analyzeDeckTactics(catalog, context.deck) : []
  if (state.opening) {
    const hand = state.players[seat].hand.map(card => catalog.cards[card.definitionId])
    const payoffs = context?.deck && !context.ignoreDiscoveredTactics ? discoverRepeatablePayoffs(catalog, context.deck) : []
    const targets = new Set([...discovered, ...payoffs].map(plan => plan.card))
    const offers = state.opening.offers?.[seat]
    if (offers) {
      const plan = context?.deck && !context.ignoreDiscoveredTactics ? deckStrategy(catalog, context.deck) : undefined
      const ranked = offers.groups.map(({ cards, replaced }, group) => {
        const score = cards.reduce((total, card) => total + cardValue(catalog.cards[card.definitionId]) +
          (targets.has(card.definitionId) ? 4 : 0), 0) + (plan?.opening(cards) ?? 0)
        return { group, score, replaced }
      }).sort((a, b) => b.score - a.score)
      const replacements = ranked.filter(group => !group.replaced).reverse()
      const choose: RankedAction[] = ranked.map(({ group }) => ({ action: { type: 'KEEP_OPENING', group } }))
      const redraw: RankedAction[] = replacements.map(({ group }) => ({ action: { type: 'REDRAW_OPENING', group } }))
      return ranked[0]?.score < (targets.size ? 8 : 3.5) ? [...redraw, ...choose] : [...choose, ...redraw]
    }
    const wantsCombo = targets.size > 0 && !hand.some(card => targets.has(card.id)) &&
      hand.filter(card => card.effects.some(effect => effect.handler === 'draw' || effect.handler === 'offerDeckView')).length < 2
    const preferred = state.opening.redrawsLeft[seat] > 2 && (wantsCombo || hand.every(card => cardValue(card) < 2))
      ? 'REDRAW_OPENING' : 'KEEP_OPENING'
    return legalActions(state, catalog).sort((a, b) => Number(b.type === preferred) - Number(a.type === preferred)).map(action => ({ action }))
  }
  const view = state.pendingChoice
  if (view?.continuation.kind === 'avalonChoice' && view.continuation.choice === 'merlin') {
    const enemy = state.players[other(seat)]
    const visible = visibleViewOptions(view)
    const forward = visible.find(option => option.id === 'view:next')
    if (forward && view.seenCards.length < view.options.filter(option => option.kind === 'card').length) {
      return [{ action: { type: 'CHOOSE_OPTION', optionId: forward.id } }]
    }
    const risk = (id: string, definition: CardDefinition) => {
      if ((enemy.avalonMerlinLocks?.[id] ?? -1) >= enemy.ownTurns + 1) return -1
      const damage = directDamage(definition)
      const priorities: Record<string, number> = { 'potato-16': 7, 'wulin-18': 5, 'constellations-10': 6, 'avalon-11': 5 }
      return cardValue(definition) + damage + (damage >= state.players[seat].health ? 15 : 0) +
        (priorities[definition.id] ?? 0) + Number(enemy.hand.some(card => card.id === id))
    }
    const known = view.seenCards.map(card => ({ id: card.id, score: risk(card.id, catalog.cards[card.definitionId]) }))
      .sort((a, b) => b.score - a.score)
    const best = known.find(item => visible.some(option => option.id === item.id))
    const back = visible.find(option => option.id === 'view:previous')
    const optionId = back && known[0] && (!best || known[0].score > best.score) ? back.id : best?.id
    if (optionId) return [{ action: { type: 'CHOOSE_OPTION', optionId } }]
  }
  const die = view?.continuation.kind === 'capitalChoice' && view.continuation.plan.choice === 'die' ? view.continuation.plan : undefined
  if (view && die?.size !== undefined && die.selected !== undefined) {
    const simulation = publicSimulation(state, catalog, seat)
    const { cancel, confirm, maximum, minimum, plus, minus } = dieChoiceOptions
    const original = state.history.find(event => event.id === die.eventId)?.settledValue ?? die.selected
    let desired = original
    let best = candidateValue(simulation, catalog, seat, { type: 'CHOOSE_OPTION', optionId: cancel }, policy).value
    for (let face = 1; face <= die.size; face++) {
      if (face === original) continue
      const pendingChoice = dieChoiceView(seat, view.eventId, die.eventId, die.size, face)
      const value = candidateValue({ ...simulation, pendingChoice }, catalog, seat, { type: 'CHOOSE_OPTION', optionId: confirm }, policy).value
      if (value > best) { best = value; desired = face }
    }
    const optionId = desired === original ? cancel : desired === die.selected ? confirm : desired === die.size ? maximum
      : desired === 1 ? minimum : desired > die.selected ? plus : minus
    return [{ action: { type: 'CHOOSE_OPTION', optionId } }]
  }
  const actions = choices(state, catalog, context)
  if (actions.length <= 1) return actions.map(action => ({ action }))
  // Astrology shuffles its options. The answer stored in the continuation is hidden from the deciding player.
  const continuation = state.pendingChoice?.continuation
  if (continuation?.kind === 'starChoice' && continuation.choice === 'astrology') return actions.map(action => ({ action }))
  const simulation = publicSimulation(state, catalog, seat, 0, context)
  const width = lookahead ? 7 : 4
  const priority = [...actions].sort((a, b) =>
    tacticalPriority(simulation, catalog, seat, b) - tacticalPriority(simulation, catalog, seat, a))
  const pass = actions.find(action => action.type === 'END_TURN')
  const representative = priority.filter((action, index) => priority.findIndex(item => item.type === action.type) === index)
  const explored = [...new Set([...(pass ? [pass] : []), ...representative, ...priority])].slice(0, width)
  const base = positionValue(simulation, catalog, seat, policy)
  const tree = !state.pendingChoice
    ? monteCarloValues(explored, seat, lookahead ? 24 : 10, {
      sample: index => index === 0 ? simulation : publicSimulation(state, catalog, seat, index, context),
      owner: decisionOwner,
      moves: position => choices(position, catalog, decisionOwner(position) === seat ? context : undefined).sort((a, b) =>
        tacticalPriority(position, catalog, decisionOwner(position), b) - tacticalPriority(position, catalog, decisionOwner(position), a)).slice(0, 5),
      step: (position, action) => {
        const result = act(position, catalog, action)
        if (!result.ok) return
        result.state.eventTrace = []
        result.state.history = compactSimulationHistory(result.state)
        return result.state
      },
      value: position => Math.tanh((positionValue(position, catalog, seat, policy) - base) / 20),
    }, context?.trainingDepth) : []
  const explorationValue = (entry: Candidate) => (tree[explored.indexOf(entry.action)] ?? 0) * 2
  const ranked: Candidate[] = actions.map(action => ({ action, ...candidateValue(simulation, catalog, seat, action, policy, context, discovered) }))
    .sort((a, b) => b.value - a.value)
  const finish = ranked.find(entry => entry.action.type === 'END_TURN')
  const ordered = [...ranked].sort((a, b) => b.value + explorationValue(b) - a.value - explorationValue(a))
  const { wins, best, order, followUp, betterPrefix } = tactics(simulation, catalog, seat, policy, ordered, lookahead, context, discovered)
  const live = context?.liveSearch
  const extra = live?.depth && !wins.size && !state.pendingChoice ? searchTurn(simulation, catalog, seat,
    position => positionValue(position, catalog, seat, policy), undefined,
    { maxDepth: live.depth, budget: liveAiSearchBudget, rootActions: actions, deadline: live.deadline }) : undefined
  const extraWin = extra?.win && ranked.find(entry => entry.action === extra.win)
  if (extraWin) wins.add(extraWin)
  const extraLines = new Map(extra?.lines.map(line => [line.path[0], line]))
  const threatened = !wins.size && (lookahead || healthToDefeat(simulation, seat) <= 15) &&
    (finish ? publicLethal(finish.next, catalog, seat, context?.trainingDepth) : loseAfterPassing(simulation, catalog, seat, context?.trainingDepth))
  const assessed = new Set(threatened ? [...ranked.slice(0, lookahead ? 7 : 4), ...(finish ? [finish] : []),
    ...ranked.filter(entry => entry.next && sideHealth(entry.next, seat) > sideHealth(simulation, seat)).slice(0, 3)] : [])
  // A safe board can become lethal after paying health or losing a blocker.
  // Check the continuation as well, so temporary exposure is not a veto.
  const exposed = new Set<Candidate>()
  if (!wins.size && !threatened && finish && !simulation.pendingChoice && context?.trainingDepth !== 1) {
    const blockers = simulation.players[seat].units.filter(isLiving)
    for (const entry of ordered.slice(0, lookahead ? 6 : 3)) {
      const after = entry.next
      if (!after || after.turn !== simulation.turn || after.pendingChoice || healthToDefeat(after, seat) > 18 ||
          (sideHealth(after, seat) >= sideHealth(simulation, seat) && entry.action.type !== 'SWAP' &&
            blockers.every(unit => after.players[seat].units.some(live => live.id === unit.id && live.lane === unit.lane && isLiving(live))))) continue
      const line = best.get(entry)!
      if (loseAfterPassing(after, catalog, seat, context?.trainingDepth) &&
          (line.state === after || line.uncertain || !survivesPassing(line.state, catalog, seat, context?.trainingDepth))) exposed.add(entry)
    }
  }
  // Price draws from the remaining multiset, never from the identity of the
  // next card in the live deck or from the outcome of one sampled shuffle.
  const strategy = context?.deck && !context.ignoreDiscoveredTactics ? planTurn(state, catalog, seat, context.deck) : undefined
  const horizon = strategy && !simulation.teamBattle && !simulation.pendingChoice && context?.trainingDepth !== 1
    ? battlePlan(simulation, catalog, seat) : undefined
  const stock = strategy?.stock ?? []
  const reach = healthToDefeat(simulation, other(seat))
  const outs = stock.filter(id => catalog.cards[id] && directDamage(catalog.cards[id]) > 0 &&
    directDamage(catalog.cards[id]) + (simulation.players[seat].cardDamageBonus ?? 0) >= reach).length
  const scored = ranked.map(entry => {
    const line = best.get(entry)!
    const safe = threatened && assessed.has(entry) && (survivesPassing(entry.next, catalog, seat, context?.trainingDepth) ||
      !line.uncertain && line.state !== entry.next && survivesPassing(line.state, catalog, seat, context?.trainingDepth))
    const breaksLoop = !!entry.next && breaksRepeatReserve(discovered, simulation, entry.next, seat)
    const extraLine = extraLines.get(entry.action)
    const extraValue = extraLine && extraLine.path.length > 1 && entry.next
      ? Math.min(12, Math.max(0, extraLine.value - positionValue(entry.next, catalog, seat, policy))) * .5 : 0
    const draws = entry.next?.turn === simulation.turn ? Math.max(0, simulation.players[seat].deck.length - entry.next.players[seat].deck.length) : 0
    let miss = 1
    for (let i = 0; i < Math.min(draws, stock.length) && miss > 0; i++) miss *= Math.max(0, 1 - outs / (stock.length - i))
    const attack = followUp.get(entry)
    const strategicValue = strategy?.score(entry.action, entry.next) ?? 0
    const tempo = attack && strategy ? strategy.score(attack.action, attack.next) : strategicValue
    const planValue = horizon && entry.next && entry.next.turn === state.turn && entry.next.phase !== 'ended'
      ? horizon.value(entry.next) : 0
    return { entry, win: wins.has(entry), safe, breaksLoop,
      value: entry.value + planValue + Math.min(line.opensAttack ? 28 : 16, line.value - entry.value) * (line.opensAttack ? .75 : .5) +
        (order.get(entry) ?? 0) + 4 * (1 - miss) - (exposed.has(entry) ? 32 : 0) +
        Math.max(tempo, strategicValue) + extraValue + explorationValue(entry) +
        (context?.preference?.(entry.action, entry.uncertain ? undefined : entry.next, simulation) ?? 0) }
  })
  const compare = (a: typeof scored[number], b: typeof scored[number]) =>
    Number(b.win) - Number(a.win) || Number(b.safe) - Number(a.safe) ||
    Number(a.breaksLoop) - Number(b.breaksLoop) || b.value - a.value
  scored.sort(compare)
  if (horizon && lookahead && !wins.size && !context?.trainingDepth && finish && !simulation.opening) {
    const ownCards = new Set(simulation.players[seat].hand.map(card => card.id))
    const evaluate = (p: GameState) => positionValue(p, catalog, seat, policy) + horizon.value(p)
    const threshold = scored[0].value - 9
    for (const candidate of scored.slice(0, 4)) {
      if (candidate.value < threshold || candidate.safe !== scored[0].safe) continue
      const line = best.get(candidate.entry)!
      const end = line.uncertain ? candidate.entry.next : line.state
      if (!end || end.pendingChoice || end.phase === 'ended' || end.turn !== simulation.turn && candidate.entry !== finish) continue
      const prediction = forecast(end, catalog, seat, horizon.opponent, evaluate, ownCards)
      candidate.value += prediction.value * (line.uncertain ? .15 : .34)
    }
    scored.sort(compare)
  }
  const first = scored[0]
  const prefixes = first && !first.win && betterPrefix.get(first.entry)
  if (prefixes) {
    const index = scored.findIndex(item => item.safe === first.safe && !item.breaksLoop &&
      !exposed.has(item.entry) && prefixes.has(item.entry) && best.get(item.entry)!.value >= best.get(first.entry)!.value)
    if (index > 0) scored.unshift(...scored.splice(index, 1))
  }
  const choice = scored[0]
  if (choice?.entry.action.type === 'PLAY_CARD' && !choice.win && !state.pendingChoice) {
    const index = scored.findIndex(item => item.safe === choice.safe && !item.breaksLoop &&
      !exposed.has(item.entry) && savesCard(simulation, choice.entry, item.entry))
    if (index > 0) scored.unshift(...scored.splice(index, 1))
  }
  return scored.map(({ entry, win, safe }) => ({ action: entry.action, entry, win, safe }))
}

export function rankAiActions(state: GameState, catalog: Catalog, policy = baselinePolicy, lookahead = true, context?: AiSearchContext): Action[] {
  return rankedActions(state, catalog, policy, lookahead, context).map(item => item.action)
}

export type AiAdvice = {
  action: Action
  cost: number
  reason?: 'lethal' | 'lethal-line' | 'survival' | 'only-action' | 'unknown-choice'
  uncertain?: true
  effect?: {
    ownHealth: number; enemyHealth: number; ownUnits: number; enemyUnits: number
    ownUnitHealth: number; enemyUnitHealth: number; hand: number; energy: number
    marks: number; markSkills: number; images: number; ciphers: number
  }
}

export function explainAiActions(state: GameState, catalog: Catalog, seat: PlayerId, policy = baselinePolicy): AiAdvice[] {
  if (state.opening) {
    if (state.opening.kept?.[seat] || !state.opening.kept && seat !== state.opening.playerId) return []
    state = { ...state, opening: { ...state.opening, playerId: seat } }
  }
  if (decisionOwner(state) !== seat || state.pendingTurnStart) return []
  const enemy = other(seat)
  // The tutorial may be generated from the authoritative state. Limit evaluation to information the learner can read.
  const players = { ...state.players }
  const enemies = state.teamBattle ? [enemy, other(teammateOf(seat))] : [enemy]
  for (const id of enemies) players[id] = { ...players[id], starPenalties: undefined, diceRewards: undefined }
  state = { ...state, players,
    timedEffects: state.timedEffects?.filter(effect => effect.playerId === seat),
    turnEndEffects: state.turnEndEffects.filter(effect => effect.playerId === seat || effect.recurring) }
  const ranked = rankedActions(state, catalog, policy, true)
  const passIndex = ranked.findIndex(item => item.action.type === 'END_TURN')
  const count = passIndex < 0 ? 2 : Math.min(2, passIndex + 1)
  return ranked.slice(0, count).map(({ action, entry, win, safe }) => {
    const cost = validate(state, catalog, action).cost
    const preview = entry ?? (ranked.length === 1 && !state.opening && !unknownChoice(state) && action.type !== 'END_TURN'
      ? candidateValue(publicSimulation(state, catalog, seat), catalog, seat, action, policy) : undefined)
    const reason = !preview?.uncertain && wonMatch(preview?.next, seat) ? 'lethal' : win ? 'lethal-line' : safe ? 'survival'
      : unknownChoice(state) ? 'unknown-choice' : ranked.length === 1 ? 'only-action' : undefined
    if (preview?.uncertain) return { action, cost, reason, uncertain: true }
    const next = preview?.next
    if (!next || action.type === 'END_TURN') return { action, cost, reason }
    const before = state.players[seat], after = next.players[seat]
    const previousEnemy = state.players[enemy], nextEnemy = next.players[enemy]
    const living = (player: GameState['players'][PlayerId]) => player.units.filter(isLiving).length
    const boardHealth = (player: GameState['players'][PlayerId]) =>
      player.units.filter(isLiving).reduce((sum, unit) => sum + finiteEvaluation(currentHealthValue(unit)), 0)
    const marks = (player: GameState['players'][PlayerId]) => player.units.reduce((sum, unit) => sum + (unit.marks?.count ?? 0), 0)
    return { action, cost, reason, effect: {
      ownHealth: after.health - before.health, enemyHealth: nextEnemy.health - previousEnemy.health,
      ownUnits: living(after) - living(before), enemyUnits: living(nextEnemy) - living(previousEnemy),
      ownUnitHealth: boardHealth(after) - boardHealth(before), enemyUnitHealth: boardHealth(nextEnemy) - boardHealth(previousEnemy),
      hand: after.hand.length - before.hand.length, energy: after.energy - before.energy, marks: marks(after) - marks(before),
      markSkills: after.units.filter(unit => {
        const old = before.units.find(item => item.id === unit.id)
        return old?.marks && (unit.marks?.count ?? 0) > old.marks.count && !!catalog.units[unit.definitionId].marks?.onLimit?.length
      }).length,
      images: Number(!!after.image) - Number(!!before.image), ciphers: after.ciphers.length - before.ciphers.length,
    } }
  })
}

export function chooseAiAction(state: GameState, catalog: Catalog, policy = baselinePolicy, lookahead = true, context?: AiSearchContext) {
  return rankAiActions(state, catalog, policy, lookahead, context)[0]
}

export function benchmarkFullAiSearch(state: GameState, catalog: Catalog, depth: number, context: AiSearchContext,
  limits: { budget: number; deadline: number }) {
  const seat = decisionOwner(state)
  const simulation = publicSimulation(state, catalog, seat, 0, context)
  return searchTurn(simulation, catalog, seat, position => positionValue(position, catalog, seat, baselinePolicy), undefined,
    { ...limits, maxDepth: depth, stopOnWin: false })
}

export function chooseTrainingAction(state: GameState, catalog: Catalog, policy: AiPolicy, context: AiSearchContext,
  observe?: (search: { explored: number; depth: number; limited: boolean }) => void) {
  const burden = preferredBurdenOption(state, catalog)
  if (burden) return { type: 'CHOOSE_OPTION', optionId: burden } as const
  if (state.opening || unknownChoice(state) || legalActions(state, catalog).length <= 1) {
    return chooseAiAction(state, catalog, policy, false, context)
  }
  const seat = decisionOwner(state)
  const deals = [publicSimulation(state, catalog, seat, 0, context)]
  const payoffs = context.deck && !context.ignoreDiscoveredTactics ? discoverRepeatablePayoffs(catalog, context.deck) : []
  const value = (position: GameState) => positionValue(position, catalog, seat, policy) + payoffPositionValue(position, catalog, seat, payoffs)
  const search = searchTurn(deals[0], catalog, seat, value, context.preference, { maxDepth: context.trainingDepth })
  observe?.(search)
  if (search.win) return search.win
  const candidates = search.lines.slice(0, turnRolloutLines)
  if (!candidates.length) return chooseAiAction(state, catalog, policy, false, context)
  if (candidates.length === 1) return candidates[0].path[0]
  for (let sample = 1; sample < turnRolloutSamples; sample++) deals.push(publicSimulation(state, catalog, seat, sample, context))
  const score = (line: typeof candidates[number]) => {
    const remaining = context.trainingDepth === undefined ? turnRolloutActions :
      Math.max(0, Math.min(turnRolloutActions, context.trainingDepth - line.path.length))
    const longTerm = deals.reduce((sum, deal) => sum + rolloutTurnLine(line.path, deal, catalog, seat, value, remaining), 0) / deals.length
    return longTerm * .7 + Math.max(-65, Math.min(65, line.value)) * .3 + Math.max(-2, Math.min(2, line.preference)) * .3
  }
  return candidates.map(line => ({ line, score: score(line) }))
    .sort((a, b) => b.score - a.score || b.line.preference - a.line.preference)[0].line.path[0]
}
