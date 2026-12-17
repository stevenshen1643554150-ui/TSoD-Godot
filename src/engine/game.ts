import { isPlayerId, EventChainLimitError, EventScheduler, cancelPendingEvents, eventChainStepLimit, isSkillEvent, nextEventSequence, recordTrace, type CoreStep, type EventInput, type EventType,
  type GameEvent, type PlayerId, type TriggerStage, type SeatMap } from './events'
import { actionOptions, attackTargets, canSwapUnits, cardTargets, decisionOwner, validate } from './actions'
import { confirmDamageKill, damageOutcomeOf, damageOutcomesOf } from './damageOutcome'
import { chainTransfer, sweepHits, type ChainTrail, type SweepImpact } from './combatPropagation'
import { damage, damageValuePayload, defaultEffects, hasInfiniteDamage, pendingDamageValue, type EffectChange, type EffectHandler } from './effects'
import { auraOf, auraSources, cardDamageBonus, currentAttack, guardsLowHealth, hasActiveCunning, healthAura, morganaArrivalAura, morganaCanWake, preventsPlayBurden, preventsSwapBurden, unitKeyword } from './auras'
import { applyKnightEffect, infiltrationEvents, opposingAttack, resolveKnightChoice } from './knightEffects'
import { applyAvalonEffect, avalonTriggerMatches, completeAvalonOrder, emptyDeckBardCard, isAvalonOrKnight, resolveAvalonChoice, syncVivianeSilence, uniqueDeck } from './avalonEffects'
import { crystalBallOptions, restoreCrystalBall } from './crystalBall'
import { applyWulinEffect, migrateGrandmasterStats, resolveWulinChoice, syncPluginStatuses, wulinDamageWear, wulinMasterOffer, wulinReactions, wulinTriggerMatches } from './wulinEffects'
import { currentDrawnCard, drawnCardId, matchesEventOutcome, type OutcomeCondition } from './operationOutcome'
import { applyGodsEffect, applySavedHealthRecord, claimsPlayedCard, godsReactions, godsTriggerMatches, retainHealthGain } from './godsEffects'
import { applyPotatoEffect, edgeAttackLanes, potatoReactions } from './potatoEffects'
import { adjustDieChoice, applyCapitalEffect, capitalTriggerMatches, resolveCapitalChoice } from './capitalEffects'
import { adjacentUnits, applyStarEffect, diceRewardEvents, resolveStarChoice, taurusTargets } from './starEffects'
import { skillChanges, skillSnapshot, skillSubject } from './skillOutcome'
import { diceWeightsFor, dieSize, systemDieRoll, weightedDieFace } from './dice'
import { deckInsertion, deckOrder, generatedPool, handInsertion, publicDeckInsertion, type CardSource } from './effectRuntime'
import { markDeckKnowledgeUncertain, noteDeckDeparture, noteDeckInsertion } from './deckKnowledge'
import { forgetMerlinCard, rememberMerlinView } from './aiKnowledge'
import { sameSide, unitAtSeat, alliedPlayers, halfOf, nextTeamTurn, opponentOf, scopedEffectState, seatOfUnit, teamOf, teamSeats, teammateOf, teamSwap, teamTurnLimit, unitsOnHalf } from './teamBattle'
import { createState, createUnit, nextRandomState, openingFirstSeat, shuffleDeck, type DeckList } from './setup'
import { automaticViewOptions, continuesInspection, createView, declineCipherOption, moveViewPage, rememberAutomaticView, viewedCardsInReleaseOrder,
  viewOptionCount, viewOptionRole, visibleViewOptions,
  timedTurnView, timeoutViewOption, type PendingView, type ViewOption } from './view'
import { attackOf, consecutiveOperationLimit, controlledSide, currentHealthValue, emptyBurden, gainEnergy, handLimitOf, hasFreePlay, isCardPlayFree, isBurdenIncreaseBlocked, isDerivedCard, isLiving, isLivingPlayer, isSilenced, laneName, lanes, livingUnitsByDefinition, matchRoundLimit, matchTurnLimit, maxHealthOf, other, playersInResolutionOrder, recoverableDiscardCiphers, roundNumber, summonPool, targetIdOf, ultimatumPlayCost, unitAt, unitsInResolutionOrder,
  activeSkillCost, cardAuraDiscount, hasLivingBard, isStunned, locksSwap, naturalEnergyCap, nunchucksAttackWaiver, originalHealthOf, type Action, type Card, type Catalog, type Command, type CostSource, type DamageSource, type Effect, type EffectOrigin, type GameState, type Lane,
  type Player, type Target, type Trigger, type Unit } from './model'

const duelPlayers = ['p1', 'p2'] as const
const names = { p1: '玩家一', p2: '玩家二', p3: '玩家三', p4: '玩家四' }
const logChangeEvents = new Set<EventType>(['ATTACK', 'RECEIVE_DAMAGE', 'DAMAGE_GUARD', 'HEAL', 'LOSE_HEALTH', 'SET_LOST_HEALTH',
  'CARD_EFFECT', 'SKILL_EFFECT', 'HEALTH_AURA', 'ADD_STUN', 'REMOVE_STUN', 'ADD_SLEEP', 'REMOVE_SLEEP',
  'ENTER', 'LEAVE', 'WAKE', 'DEATH', 'TURN_START', 'TURN_END', 'PLACE_IMAGE', 'IMAGE_DESTROY',
  'PLACE_PLUGIN', 'PLUGIN_DESTROY', 'PLUGIN_DECAY', 'PLUGIN_TRANSFER', 'SWAP'])
const logChangeFields = new Set(['攻击', '生命', '生命上限', '印记', '休眠', '眩晕', '格挡', '魔免', '沉默',
  '狡诈', '穿心', '谨慎', '暴走', '玄惑', '回避', '坚韧', '横扫', '连锁', '伤害免疫'])
type Payment = { source: CostSource; cost: number; healthCost?: number; command?: Command; spendEnergy: boolean; increaseBurden: boolean;
  freeAction?: boolean; freePlay?: boolean }

export function applyPayment(player: Player, payment: Payment) {
  if (payment.spendEnergy) player.energy -= payment.cost
  if (payment.increaseBurden && payment.command) {
    player.burden[payment.command] = Math.min(player.burden[payment.command] + 1, player.burdenLimit ?? Infinity)
  }
}

export function event(type: EventType, playerId: PlayerId, sourceId: string = playerId,
  targets: string[] = [], payload: EventInput['payload'] = {}): EventInput {
  return { type, playerId, sourceId, targets, payload }
}

export function elaineGrailEvent(state: GameState, catalog: Catalog): EventInput | undefined {
  const owner = state.players[state.active]
  const elaine = auraSources(owner, catalog, 'elaineGrail')[0]
  if (!elaine || !catalog.cards['knights-5'] || owner.hand.length >= handLimitOf(owner) ||
      owner.hand.some(card => card.definitionId === 'knights-5') || !uniqueDeck(owner.deck)) return
  return event('SKILL_EFFECT', owner.id, elaine.id, [], { effects: [{ handler: 'avalon', avalon: 'elaineGrail' }] })
}

export function triggerOrder(state: GameState) {
  return unitsInResolutionOrder(state).map(({ playerId, unit }) => ({ playerId, sourceId: unit.id }))
}

export function createMatch(catalog: Catalog, lists: SeatMap<DeckList>, seed: number): GameState {
  const state = createState(catalog, lists, seed)
  resolve(state, catalog, [...duelPlayers.flatMap(id => Array.from({ length: 3 }, () => event('DRAW', id, id, [], { openingHand: true }))),
    event('TURN_START', state.active)])
  return state
}

export function createTeamMatch(catalog: Catalog, lists: Record<PlayerId, DeckList>, seed: number, mulligan = false,
  activityRule?: GameState['activityRule'], groupedOpening = false, fullField = false) {
  const state = createState(catalog, lists, seed, { teamBattle: true })
  if (fullField) state.fullField = true
  applyActivityRule(state, activityRule)
  resolve(state, catalog, teamSeats.flatMap(id => openingTransfers(state.players[id])))
  if (mulligan) createOpening(state, true, groupedOpening)
  else resolve(state, catalog, [event('TURN_START', state.active)])
  return state
}

const openingHandSize = 3
const openingRedrawLimit = 5
const openingGroupCount = 3

function createOpening(state: GameState, simultaneous: boolean, grouped: boolean) {
  const seats = state.teamBattle ? teamSeats : duelPlayers
  const redraws = grouped ? openingGroupCount : openingRedrawLimit
  state.opening = {
    playerId: state.active, redrawsLeft: Object.fromEntries(seats.map(id => [id, redraws])) as SeatMap<number>,
    ...(simultaneous && { kept: {} }),
    ...(grouped && { offers: Object.fromEntries(seats.map(id => {
      const { hand, deck } = state.players[id]
      return [id, { groups: [{ cards: hand }, ...Array.from({ length: openingGroupCount - 1 }, (_, index) =>
        ({ cards: deck.slice(index * openingHandSize, (index + 1) * openingHandSize) }))],
        next: (openingGroupCount - 1) * openingHandSize }]
    })) }),
  }
}

function openingTransfers(player: Player) {
  return player.deck.slice(0, openingHandSize).map(card =>
    handInsertion(player.id, player.id, card, { playerId: player.id, zone: 'deck' }, 'opening'))
}

export function createOpeningMatch(catalog: Catalog, lists: SeatMap<DeckList>, seed: number,
  { simultaneous = false, allowRepeatedCards = false, activityRule, firstSeat, groupedOpening = false }: {
    simultaneous?: boolean; allowRepeatedCards?: boolean; activityRule?: GameState['activityRule']; firstSeat?: PlayerId; groupedOpening?: boolean
  } = {}): GameState {
  const state = createState(catalog, lists, seed, { allowRepeatedCards, firstSeat })
  applyActivityRule(state, activityRule)
  resolve(state, catalog, duelPlayers.flatMap(id => openingTransfers(state.players[id])))
  createOpening(state, simultaneous, groupedOpening)
  return state
}

function applyActivityRule(state: GameState, rule: GameState['activityRule']) {
  if (!rule) return
  state.activityRule = rule
  for (const player of Object.values(state.players)) {
    if (rule === 'burdenCap') player.burdenLimit = 1
    if (rule === 'expanded') Object.assign(player, { handLimit: 10, energyLimit: 15, health: 60, maxHealth: 60 })
  }
}

export function legalActions(state: GameState, catalog: Catalog) {
  return actionOptions(state, catalog).flatMap((action): Action[] => {
    const verdict = validate(state, catalog, action)
    if (verdict.ok) return [action]
    if (action.type === 'PLAY_CARD') {
      return (verdict.candidates ?? []).map(target => ({ ...action, targetId: targetIdOf(target) }))
    }
    return []
  })
}

export type SettlementObserver = ((state: Readonly<GameState>, record: Readonly<GameEvent>) => void) & { combatLog?: boolean }

function viewResolution(catalog: Catalog, choice: PendingView, option: ViewOption, sourceId?: string): EventInput[] {
  const events = viewedCardsInReleaseOrder(choice).flatMap(card => {
    const effects = catalog.cards[card.definitionId].onViewed
    return effects?.length ? [event('CARD_EFFECT', choice.owner, card.id, [], { viewedCard: card, effects })] : []
  })
  if (option.id !== choice.activityBonusId && (choice.continuation.kind !== 'none' || option.effects?.length)) {
    const originalChoice = choice.activityBonusId ? { ...choice,
      options: choice.options.filter(item => item.id !== choice.activityBonusId),
      seenCards: choice.seenCards.filter(card => card.id !== choice.activityBonusId) } : choice
    events.push(event('CARD_EFFECT', choice.owner, sourceId, [], { choice: originalChoice, option }))
  }
  return events
}

type ActionExecutionOptions = { pauseForHandoff?: boolean; openingSeat?: PlayerId; turnRemainingMs?: number }

function forcedOperation(state: GameState): Action {
  if (state.teamSurrender) return { type: 'TEAM_SURRENDER', playerId: decisionOwner(state), approve: false }
  if (state.pendingTurnStart) return { type: 'BEGIN_TURN' }
  if (state.opening) return { type: 'KEEP_OPENING' }
  if (state.pendingChoice) {
    // Forced choices must be reproducible when the recorded actions are replayed.
    const chosen = timeoutViewOption(state.pendingChoice, () => 0)
    if (chosen) return { type: 'CHOOSE_OPTION', optionId: chosen.id }
  }
  return { type: 'END_TURN' }
}

function operationActor(state: GameState, action: Action, openingSeat?: PlayerId) {
  switch (action.type) {
    case 'HALT_EVENTS': case 'DISCONNECT_FORFEIT': case 'SET_CIPHER_PROMPT': case 'REQUEST_TEAM_SURRENDER':
      return undefined
    case 'REDRAW_OPENING': case 'KEEP_OPENING': return controlledSide(state, openingSeat ?? decisionOwner(state))
    case 'SURRENDER': case 'TEAM_SURRENDER': return controlledSide(state, action.playerId)
    default: return controlledSide(state, decisionOwner(state))
  }
}

export function act(state: GameState, catalog: Catalog, action: Action, handlers = defaultEffects,
  observeSettlement?: SettlementObserver, options: ActionExecutionOptions = {}) {
  if (action.type === 'CHOOSE_OPTION' && action.cipherSeat) {
    const offer = state.cipherOffers?.[action.cipherSeat]
    if (!offer || offer.owner !== action.cipherSeat || state.pendingChoice?.mode !== 'cipher') {
      return { ok: false as const, state, incident: undefined, error: '当前没有该牌手的密文询问。' }
    }
    state = { ...state, pendingChoice: offer }
  }
  const result = executeAction(state, catalog, action, handlers, observeSettlement, options)
  if (!result.ok) return result
  const actor = operationActor(state, action, options.openingSeat)
  if (!actor) return result
  let next = result.state
  const streak = state.operationStreak
  const count = (streak?.playerId === actor ? streak.count : 0) + 1
  next.operationStreak = { playerId: actor, count }
  const notice = { sequence: (state.operationLimitNotice?.sequence ?? 0) + 1, playerId: actor, count }
  if (count === 30 || count >= 35 && count < consecutiveOperationLimit) {
    next.operationLimitNotice = notice
  }

  const sameDecisionOwner = () => !next.eventsHalted && next.phase !== 'ended' && controlledSide(next, decisionOwner(next)) === actor
  if (count >= consecutiveOperationLimit) {
    // Finish any suspended part of the current event chain before ending turns. An opposing choice hands over control.
    let remaining = eventChainStepLimit
    let notified = false
    for (; sameDecisionOwner() && remaining > 0; remaining--) {
      const forcedAction = forcedOperation(next)
      const forced = executeAction(next, catalog, forcedAction, handlers, observeSettlement,
        { pauseForHandoff: options.pauseForHandoff })
      if (!forced.ok) return { ...forced, state }
      next = forced.state
      if (forcedAction.type === 'END_TURN' && !notified) {
        next.operationLimitNotice = notice
        notified = true
      }
    }
    if (!remaining && sameDecisionOwner()) {
      const error = '连续操作超限后，强制交接超过事件链安全上限。'
      return { ok: false as const, state, error, incident: { partial: next, steps: eventChainStepLimit, limit: eventChainStepLimit, chain: error } }
    }
  }
  if (!sameDecisionOwner()) delete next.operationStreak
  return { ok: true as const, state: next }
}

function executeAction(state: GameState, catalog: Catalog, action: Action, handlers: Readonly<Record<string, EffectHandler>>,
  observeSettlement: SettlementObserver | undefined,
  { pauseForHandoff = false, openingSeat, turnRemainingMs }: ActionExecutionOptions) {
  const verdict = validate(state, catalog, action, openingSeat)
  if (!verdict.ok) return { ok: false as const, state, error: verdict.reason }
  // Trace entries contain only scalars and outnumber gameplay events several
  // times over. Keep independent records without serializing them on every move.
  const next = structuredClone({ ...state, eventTrace: [] as GameState['eventTrace'] })
  next.eventTrace = state.eventTrace.map(entry => ({ ...entry }))
  const id = state.active
  const settle = (inputs: EventInput[], parentId?: number) =>
    resolve(next, catalog, turnRemainingMs === undefined ? inputs : inputs.map(input => ({
      ...input, payload: { ...input.payload, turnRemainingMs },
    })), handlers, parentId, observeSettlement)
  function startPendingTurn() {
    const { playerId, turn } = next.pendingTurnStart!
    delete next.pendingTurnStart
    next.active = playerId
    next.turn = turn
    settle([event('TURN_START', playerId)])
  }
  try {
    if (action.type === 'SET_CIPHER_PROMPT') {
      const player = next.players[action.playerId]
      const muted = new Set(player.mutedCipherIds)
      if (action.ask) muted.delete(action.cardId)
      else muted.add(action.cardId)
      if (muted.size) player.mutedCipherIds = [...muted]
      else delete player.mutedCipherIds
    } else if (action.type === 'HALT_EVENTS') {
      cancelPendingEvents(next)
      delete next.pendingChoice
      delete next.cipherOffers
      delete next.pendingTurnStart
      delete next.pendingTurnAdvance
      delete next.pendingDefeats
      delete next.teamSurrender
      delete next.queuedTeamSurrenders
      delete next.mutedCipherWave
      next.eventsHalted = true
    } else if (action.type === 'DISCONNECT_FORFEIT') {
      cancelPendingEvents(next)
      delete next.pendingChoice
      delete next.cipherOffers
      delete next.pendingDefeats
      delete next.chainSteps
      settle([event('MATCH_RESULT', id, 'match', [], { disconnectForfeits: action.playerIds })])
    } else if (action.type === 'SURRENDER') {
      settle([event('PLAYER_DEATH', action.playerId, action.playerId, [action.playerId], { surrender: true })])
    } else if (action.type === 'REQUEST_TEAM_SURRENDER') {
      if (next.active === action.playerId) next.teamSurrender = { proposer: action.playerId }
      else next.queuedTeamSurrenders = [...(next.queuedTeamSurrenders ?? []), action.playerId]
    } else if (action.type === 'TEAM_SURRENDER') {
      if (action.approve === undefined) next.teamSurrender = { proposer: action.playerId }
      else {
        const proposer = next.teamSurrender!.proposer
        const teammate = teammateOf(proposer)
        delete next.teamSurrender
        if (action.approve) {
          if (next.pendingChoice) {
            cancelPendingEvents(next)
            delete next.pendingChoice
            delete next.cipherOffers
            delete next.pendingTurnAdvance
          }
          settle([event('PLAYER_DEATH', proposer, proposer, [proposer], { surrender: true, teamSurrender: [proposer, teammate] })])
        }
        else if (next.pendingTurnStart) startPendingTurn()
      }
    } else if (action.type === 'BEGIN_TURN') {
      startPendingTurn()
    } else if (action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING') {
      const opening = next.opening!
      const seat = openingSeat ?? opening.playerId
      const offered = opening.offers?.[seat]
      const group = action.group ?? 0
      const player = next.players[seat]
      if (action.type === 'REDRAW_OPENING') {
        if (offered) {
          offered.groups[group] = { cards: player.deck.slice(offered.next, offered.next + openingHandSize), replaced: true }
          offered.next += openingHandSize
        } else {
          settle([...player.hand.map(card => deckInsertion(seat, seat, card, 'bottom', { playerId: seat, zone: 'hand' })),
            event('DECK_SHUFFLE', seat)])
          settle(openingTransfers(player))
        }
        opening.redrawsLeft[seat]--
      } else {
        if (offered) {
          const chosen = offered.groups[group].cards
          const ids = new Set(chosen.map(card => card.id))
          player.deck = [...player.deck, ...player.hand].filter(card => !ids.has(card.id))
          player.hand = [...chosen]
          // Keep the opening shuffle on its own stream so choosing a hand cannot advance combat dice.
          shuffleDeck(player.deck, nextRandomState(next.randomState ^ Math.imul(Number(seat.slice(1)), 0x9e3779b9)))
          offered.selected = group
        }
        if (opening.kept) opening.kept[seat] = true
        const bothKept = opening.kept ? (next.teamBattle ? teamSeats : duelPlayers).every(id => opening.kept?.[id]) : seat !== next.active
        if (bothKept) {
          delete next.opening
          if (pauseForHandoff) next.pendingTurnStart = { playerId: next.active, turn: next.turn }
          else settle([event('TURN_START', next.active)])
        } else if (next.teamBattle) opening.playerId = teamSeats.find(id => !opening.kept?.[id])!
        else if (!opening.kept) opening.playerId = other(seat)
      }
    } else if (action.type === 'CHOOSE_OPTION') {
      const choice = next.pendingChoice!
      rememberMerlinView(next, choice)
      const option = visibleViewOptions(choice).find(option => option.id === action.optionId)!
      if (option.kind === 'text' && (option.action === 'next' || option.action === 'previous')) {
        moveViewPage(choice, option.action)
        return { ok: true as const, state: next }
      }
      const adjustedDie = adjustDieChoice(choice, option.id)
      if (adjustedDie) {
        next.pendingChoice = adjustedDie
        if (choice.sharesInspectionClock) adjustedDie.sharesInspectionClock = true
        return { ok: true as const, state: next }
      }
      delete next.pendingChoice
      if (choice.mode === 'cipher') {
        const cipher = next.history.find(item => item.id === choice.eventId)
        if (!cipher || (cipher.type !== 'CIPHER_TRIGGER' && cipher.type !== 'CIPHER_WINDOW')) throw new Error('密文结算已经失效。')
        if (next.cipherOffers) {
          if (action.muteCipherWave) (next.mutedCipherWave ??= {})[choice.owner] = true
          if (option.kind === 'text') {
            delete next.cipherOffers[choice.owner]
            const remaining = Object.values(next.cipherOffers)[0]
            if (remaining) {
              next.pendingChoice = remaining
              return { ok: true as const, state: next }
            }
          }
          delete next.cipherOffers
        }
        if (cipher.type === 'CIPHER_WINDOW') cipher.context.chosenCipher = option.kind === 'card' ? option.id : false
        else cipher.context.accepted = option.kind === 'card'
        if (action.muteCipherWave) (next.mutedCipherWave ??= {})[choice.owner] = true
        settle([])
        return { ok: true as const, state: next }
      }
      const source = next.history.find(item => item.id === choice.eventId)
      settle(viewResolution(catalog, choice, option, source?.sourceId), choice.eventId ?? next.eventStack.at(-1))
      const continuation = next.pendingChoice as PendingView | undefined
      if (continuation && next.turn === state.turn && timedTurnView(choice, state.active) &&
          continuesInspection(choice, continuation, next.history)) continuation.sharesInspectionClock = true
    } else if (action.type === 'END_TURN') {
      settle([event('TURN_END', id, id, [], { advanceTurn: true, pauseForHandoff })])
    } else if (action.type === 'PASS_CARD') {
      const player = next.players[id]
      const card = player.hand.find(item => item.id === action.cardId)!
      const payment: Payment = { source: 'PASS_CARD', cost: verdict.cost, command: 'PLAY_CARD', spendEnergy: true, increaseBurden: true }
      settle([event('SPEND_ENERGY', id, card.id, [], { payment }),
        handInsertion(teammateOf(id), card.id, card, { playerId: id, zone: 'hand' })])
    } else {
      const sourceId = 'unitId' in action ? action.unitId : 'cardId' in action ? action.cardId : id
      const earlyWake = action.type === 'ENTER' && next.players[id].units
        .some(unit => unit.id === sourceId && unit.status === 'DORMANT')
      const command = action.type === 'ACTIVE_SKILL' || action.type === 'ACTIVE_IMAGE' ? undefined : action.type
      const player = next.players[id]
      const freePlay = action.type === 'PLAY_CARD' && hasFreePlay(next, player)
      const skillUnit = action.type === 'ACTIVE_SKILL' ? [...player.units, ...next.players[other(id)].units].find(unit => unit.id === sourceId) : undefined
      const nativeCost = skillUnit
        ? activeSkillCost(catalog.units[skillUnit.definitionId].skills.active!, skillUnit)
        : action.type === 'ACTIVE_IMAGE' ? catalog.cards[player.image!.card.definitionId].active?.cost : undefined
      const waivedPlay = action.type === 'PLAY_CARD' && isCardPlayFree(next, player, action.cardId, catalog)
      const attackWaiver = action.type === 'ATTACK' ? nunchucksAttackWaiver(player.units.find(unit => unit.id === sourceId)) : undefined
      const playedCard = action.type === 'PLAY_CARD' ? player.hand.find(card => card.id === action.cardId) : undefined
      const healthCost = ultimatumPlayCost(player, playedCard)
      const exemptBurden = playedCard && (playedCard.noPlayBurden || catalog.cards[playedCard.definitionId]?.noPlayBurden ||
        cardAuraDiscount(player, playedCard, catalog) ||
        player.freezePhantomBurdenTurn === next.turn && playedCard.phantom)
      const freeAction = !waivedPlay && !attackWaiver && !!player.freeAction && (!!command || !!nativeCost)
      const payment: Payment = {
        source: earlyWake ? 'EARLY_WAKE' : action.type,
        cost: verdict.cost, command, ...(healthCost && { healthCost }),
        freeAction, freePlay, spendEnergy: !freeAction && !waivedPlay && !attackWaiver,
        increaseBurden: !!command && !freePlay && !exemptBurden && !isBurdenIncreaseBlocked(player, command) &&
          attackWaiver !== 'enhanced' &&
          (command !== 'PLAY_CARD' || !preventsPlayBurden(player, catalog)) &&
          (command !== 'SWAP' || !preventsSwapBurden(player, catalog)),
      }
      const type = action.type === 'ACTIVE_SKILL' ? 'SKILL_EFFECT'
        : action.type === 'ACTIVE_IMAGE' ? 'CARD_EFFECT' : action.type
      const selected = action.type === 'PLAY_CARD' && verdict.target ? [targetIdOf(verdict.target)] : []
      const skillOwner = action.type === 'ACTIVE_SKILL' && !player.units.some(unit => unit.id === sourceId) ? other(id) : id
      const paymentEventId = nextEventSequence(next)
      settle([
        ...(action.type === 'ACTIVE_SKILL' && !nativeCost ? [] : [event('SPEND_ENERGY', id, sourceId, [], { payment })]),
        earlyWake ? event('WAKE', id, sourceId, [sourceId], { early: true, forced: true, paymentEventId })
          : event(type, skillOwner, sourceId, selected, { action, paymentEventId }),
      ])
    }
    return { ok: true as const, state: next }
  } catch (error) {
    if (error instanceof EventChainLimitError) return { ok: false as const, state, error: error.message,
      incident: { partial: next, steps: error.steps, limit: error.limit, chain: error.chain } }
    return { ok: false as const, state, error: error instanceof Error ? error.message : String(error) }
  }
}

export function resolve(state: GameState, catalog: Catalog, inputs: EventInput[],
  handlers: Readonly<Record<string, EffectHandler>> = defaultEffects, parentId: number | null = null,
  observeSettlement?: SettlementObserver) {
  if (state.eventsHalted) return
  const players = state.teamBattle ? teamSeats : duelPlayers
  function observe(record: Readonly<GameEvent>) {
    try { observeSettlement?.(state, record) } catch { /* Observation is outside rule settlement. */ }
  }
  const findUnit = (id: string) => {
    for (const playerId of players) {
      const unit = state.players[playerId].units.find(item => item.id === id)
      if (unit) return { unit, playerId }
    }
  }
  const unitName = (unit: Unit) => catalog.units[unit.definitionId].name
  const canWake = (unit: Unit | undefined, payload: GameEvent['payload']): unit is Unit => {
    if (unit?.status !== 'DORMANT') return false
    if (unit.sleep === 0) return true
    return !!payload.forced && (!payload.early || unit.sleep === 1) &&
      (catalog.units[unit.definitionId].aura !== 'morganaCiphers' ||
        morganaCanWake(state, catalog, findUnit(unit.id)!.playerId, unit))
  }
  // Dimensional Summoning can reduce base sleep to zero. A lethal wake cannot
  // trigger itself again immediately when there is no countdown to restart.
  const canWakeWithoutRepeatingDeath = (unit: Unit, owner: PlayerId) =>
    unit.status === 'DORMANT' && unit.sleep === 0 &&
    (unit.baseSleep > 0 || catalog.units[unit.definitionId].aura !== 'morganaCiphers' ||
      morganaCanWake(state, catalog, owner, unit))
  const targetName = (id: string) => {
    const found = findUnit(id)
    return found ? unitName(found.unit) : names[id as PlayerId]
  }
  function randomItem<T>(items: readonly T[]): T | undefined {
    if (items.length < 2) return items[0]
    state.randomState = nextRandomState(state.randomState)
    return items[Math.floor(state.randomState / 0x100000000 * items.length)]
  }

  const attemptedThresholds = new Set<string>()
  function markLimitEvent(unit: Unit, playerId: PlayerId) {
    const definition = catalog.units[unit.definitionId].marks
    const onLimit = definition?.onLimit
    const marks = unit.marks
    if (onLimit?.length && marks?.limit !== undefined && marks.count >= marks.limit && !marks.thresholdResolved && !isSilenced(unit) &&
        (!definition?.retryWhenEligible || isLiving(unit))) {
      if (definition?.retryWhenEligible) {
        if (attemptedThresholds.has(unit.id)) return
        attemptedThresholds.add(unit.id)
      }
      return event('SKILL_EFFECT', playerId, unit.id, [], {
        effects: onLimit, markThreshold: true, unitDefinitionId: unit.definitionId,
        ...(definition?.followUp && { skillFollowUp: true }),
      })
    }
  }

  function clearUnitConditions(unit: Unit) {
    unit.stun = 0
    delete unit.silencedUntilCleanse
    delete unit.silencedThroughTurn
    delete unit.silencedUntil
    delete unit.infiltration
    if (unit.effectOrigins) {
      delete unit.effectOrigins.stun
      delete unit.effectOrigins.silence
      delete unit.effectOrigins.block
    }
    unit.frenzy = false
    unit.prudent = false
    unit.evade = false
    unit.taunt = false
    delete unit.block
    delete unit.cunning
    delete unit.keen
    delete unit.cardImmune
    delete unit.tough
    delete unit.sweep
    delete unit.pellinoreKeywords
    delete unit.chain
  }

  function resetUnitStatuses(unit: Unit) {
    clearUnitConditions(unit)
    delete unit.virgoFinisherArt
    delete unit.attackLockedTurn
    delete unit.extraAttacks
    if (unit.effectOrigins) delete unit.effectOrigins.attackLock
    state.turnEndEffects = state.turnEndEffects.filter(effect => effect.targetId !== unit.id)
    if (state.timedEffects) {
      state.timedEffects = state.timedEffects.filter(effect => effect.targetId !== unit.id)
    }
  }

  function consumeChain(record: GameEvent, owner: PlayerId, target: Player | Unit) {
    const trail = record.payload.chainTrail as ChainTrail | undefined
    if (!target.chain || record.payload.suppressChain || (record.settledValue ?? 0) <= 0 || trail?.visited.includes(target.id)) return
    delete target.chain
    const position = 'lane' in target ? halfOf(state, owner, target.id) : owner
    record.context.chainTrail = { side: trail?.side ?? position, visited: [...(trail?.visited ?? []), target.id],
      origin: { owner: position, lane: 'lane' in target ? target.lane : undefined },
    } satisfies ChainTrail
  }

  function resetStatModifiers(unit: Unit) {
    applySavedHealthRecord(unit)
    unit.temporaryAttackModifier = 0
    unit.temporaryHealthModifier = 0
    delete unit.lifeStats
    if (unit.effectOrigins) delete unit.effectOrigins.temporaryStats
  }

  function cleanse(unit: Unit) {
    resetStatModifiers(unit)
    unit.currentHealth = Math.min(unit.currentHealth, maxHealthOf(unit))
    clearUnitConditions(unit)
  }

  function effectOrigin(source: GameEvent): EffectOrigin | undefined {
    const payload = source.payload
    if (payload.effectOrigin) return payload.effectOrigin as EffectOrigin
    const card = (payload.card ?? payload.releasedCard ?? payload.viewedCard ?? payload.drawnCard ??
      payload.discardedCard ?? payload.discardAfter) as Card | undefined
    const image = state.players[source.playerId].image?.card
    const definitionId = card?.definitionId ?? (image?.id === source.sourceId ? image?.definitionId : undefined)
    if (definitionId) return { kind: 'card' as const, definitionId }
    if (typeof payload.unitDefinitionId === 'string') return { kind: 'unit', definitionId: payload.unitDefinitionId }
    const unit = findUnit(source.sourceId)?.unit
    if (unit) return { kind: 'unit' as const, definitionId: unit.definitionId }
  }

  function effectEnv(source: GameEvent) {
    return {
      state: scopedEffectState(state, source.playerId, source.sourceId), catalog, source, observed: observedEvent(source), random: randomItem, findUnit, cleanse,
      origin: effectOrigin(source),
      cardDamageBonus: cardDamageBonus(state, source.playerId, catalog),
      emit: (type: EventType, targets: string[] = [], payload: EventInput['payload'] = {}) =>
        event(type, source.playerId, source.sourceId, targets, payload),
      stats: (unitId: string, attack: number, health = 0, duration: boolean | 'untilDeath' = false) => {
        applyEffect({ change: 'stats', unitId, attack, health, permanent: duration === true, untilDeath: duration === 'untilDeath' }, source)
      },
    }
  }

  function applyEffect(change: EffectChange, source: GameEvent) {
    const owner = scopedEffectState(state, source.playerId, source.sourceId).players[source.playerId]
    const observed = observedEvent(source)
    const child = (type: EventType, targets: string[] = [], payload: EventInput['payload'] = {}) =>
      event(type, owner.id, source.sourceId, targets, payload)
    const enemy = scopedEffectState(state, owner.id, source.sourceId).players[opponentOf(state, owner.id, source.sourceId)]
    const copyCard = (card: Card, index = 0): Card => ({ ...card, id: 'generated-card-' + source.id + '-' + index, derived: true })
    switch (change.change) {
      case 'setPlayerDie':
        owner.diceSize = change.size
        return
      case 'replaceSourceUnit': {
        const found = findUnit(source.sourceId)
        if (!found || !isLiving(found.unit)) return
        return event('REPLACE_UNIT', found.playerId, found.unit.id, [found.unit.id], {
          definitionId: change.definitionId, expectedDefinitionId: found.unit.definitionId,
        })
      }
      case 'deployReplacements': {
        const batch = lanes.flatMap(lane => {
          const target = unitAt(owner, lane)
          const definitionId = change.replacements[lane]
          return target && definitionId ? [event('REPLACE_UNIT', owner.id, target.id, [target.id], {
            definitionId, expectedDefinitionId: target.definitionId, deployReplacement: true,
          })] : []
        })
        return child('CARD_EFFECT', [], { batch, effectOrigin: effectOrigin(source) })
      }
      case 'placeDerivedCipher': {
        const batch = change.definitions.map((definitionId, index) => {
          const card: Card = { id: 'generated-card-' + source.id + '-' + index, definitionId, derived: true }
          return child('PLACE_CIPHER', [card.id], { card, force: true })
        })
        return child('CARD_EFFECT', [], { batch, effectOrigin: effectOrigin(source) })
      }
      case 'sacrificeGuard': {
        if (!observed) return
        const guards = lethalDamageGuards(observed, owner.id, change.definitions)
        if (!guards.length) return
        const effectSource = effectOrigin(source)
        observed.context.replaced = true
        source.targets = guards.map(guard => guard.id)
        observed.result = { ...observed.result, replacedBy: [...source.targets] }
        const batch = guards.map(guard => event('DEATH', owner.id, guard.id, [guard.id], {
          destroy: true, effectOrigin: effectSource,
        }))
        return child('CARD_EFFECT', source.targets, { batch, effectOrigin: effectSource })
      }
      case 'continueAfterEvent':
        return child('CARD_EFFECT', source.targets, { continuation: change, effectOrigin: effectOrigin(source) })
      case 'transformDrawnCard': {
        const player = players.find(id => state.players[id].hand.some(card => card.id === change.cardId))
        if (!player) return
        const pool = change.definitions ?? generatedPool(catalog).map(card => card.id)
        const definitionId = randomItem(pool.filter(id => Object.hasOwn(catalog.cards, id)))
        if (definitionId) return event('TRANSFORM_CARD', player, source.sourceId, [change.cardId], { definitionId })
        return
      }
      case 'capital':
        return applyCapitalEffect(effectEnv(source), change) || undefined
      case 'gods':
        return applyGodsEffect(effectEnv(source), change) || undefined
      case 'potato':
        return applyPotatoEffect(effectEnv(source), change) || undefined
      case 'knight':
        return applyKnightEffect(effectEnv(source), change) || undefined
      case 'avalon':
        return applyAvalonEffect(effectEnv(source), change) || undefined
      case 'wulin':
        return applyWulinEffect(effectEnv(source), change) || undefined
      case 'star':
        return applyStarEffect(effectEnv(source), change) || undefined
      case 'reduceAllAlliedSleep': {
        const sleepers = unitsInResolutionOrder(scopedEffectState(state, owner.id, source.sourceId), owner.id)
          .map(({ unit }) => unit).filter(unit => unit.status === 'DORMANT' && unit.sleep > 0)
        return child('CARD_EFFECT', [], { batch: sleepers.map(unit => event('REMOVE_SLEEP', owner.id, unit.id, [unit.id])) })
      }
      case 'copyPlayedCard': {
        const card = observed && observedCard(observed)
        if (card) return handInsertion(owner.id, source.sourceId, copyCard(card))
        return
      }
      case 'offerDeckTops': {
        const tops: Partial<Record<PlayerId, string>> = {}
        const options = [owner, enemy].flatMap(player => {
          const card = player.deck[0]
          if (!card) return []
          tops[player.id] = card.id
          return [{ kind: 'card' as const, id: card.id, card }]
        })
        if (options.length) state.pendingChoice = createView({
          owner: owner.id, title: '选择放入自己牌堆顶的牌', options, continuation: { kind: 'exchangeDeckTops', tops },
        }, source.id)
        return
      }
      case 'freeNextPlay':
        owner.freePlayTurn = state.turn
        return
      case 'freeNextAction':
        owner.freeAction = true
        return
      case 'skipTurnDraw':
        state.players[change.playerId].skipNextTurnDraw = true
        return
      case 'filteredDraw': {
        const card = randomItem(owner.deck.filter(card => {
          const definition = catalog.cards[card.definitionId]
          return (!change.cardType || definition.type === change.cardType) && (!change.pack || definition.pack === change.pack)
        }))
        if (card) return child('DRAW', [owner.id], { cardId: card.id })
        return
      }
      case 'energyPerUndeployed':
        gainEnergy(state, owner, owner.units.filter(unit => unit.status === 'NOT_DEPLOYED').length)
        return
      case 'gainEnergy':
        gainEnergy(state, owner, change.amount)
        return
      case 'gainViewOptions': {
        const total = (owner.viewOptionBonus ?? 0) + change.amount
        if (Number.isSafeInteger(change.amount) && change.amount > 0 && Number.isSafeInteger(total)) {
          owner.viewOptionBonus = total
          source.result = { ...source.result, viewOptionBonus: total }
        }
        return
      }
      case 'atOwnTurnStart': case 'onAlliedSwap': {
        const timed = state.timedEffects ??= []
        timed.push({ id: source.id, kind: change.change === 'atOwnTurnStart' ? 'turnStart' : 'swap',
          playerId: owner.id, sourceId: source.sourceId, targetId: change.unitId, turn: state.turn, effect: change.effect,
          origin: effectOrigin(source) })
        return
      }
      case 'stunOrDestroy': case 'toggleDeployment': case 'leave': case 'stunAndSilenceOpposite': case 'clearMarks': {
        const found = findUnit(change.unitId)
        if (!found) return
        const unit = found.unit
        const unitEvent = (type: EventType, payload: EventInput['payload'] = {}) =>
          event(type, found.playerId, unit.id, [unit.id], payload)
        if (change.change === 'leave') return unitEvent('LEAVE')
        if (change.change === 'toggleDeployment') {
          if (unit.status === 'NOT_DEPLOYED') return unitEvent('ENTER')
          if (isLiving(unit)) return unitEvent('LEAVE')
          return
        }
        if (change.change === 'clearMarks') {
          if (unit.marks) unit.marks.count = 0
          return
        }
        if (change.change === 'stunOrDestroy') {
          if (isLiving(unit)) {
            if (unit.stun > 0) return unitEvent('DEATH', { destroy: true, effectSourceId: source.sourceId })
            unit.stun = 3
            const origin = effectOrigin(source)
            if (origin) (unit.effectOrigins ??= {}).stun = origin
          }
          return
        }
        const opponent = unitAt(enemy, unit.lane)
        if (isLiving(opponent)) {
          opponent.stun = Math.max(3, opponent.stun)
          opponent.silencedUntil = owner.id
          const origin = effectOrigin(source)
          if (origin) Object.assign(opponent.effectOrigins ??= {}, { silence: origin, stun: origin })
        }
        return
      }
      case 'setDiscardCipher': {
        if ((observed?.pendingValue ?? 0) <= 0) return
        const card = randomItem(recoverableDiscardCiphers(owner, catalog))
        if (card) {
          source.message = names[owner.id] + '通过显灵布置了一张密文'
          return child('PLACE_CIPHER', [card.id], { card, fromDiscard: true })
        }
        return
      }
      case 'redirectDamageRandomly': case 'interceptDamage': {
        if (!observed || !hasPendingDamage(observed)) return
        const interceptors = (observed.payload.damageInterceptors as readonly string[] | undefined) ?? []
        const originalDamageId = observed.payload.originalDamageId ?? observed.id
        let target = source.sourceId
        if (change.change === 'redirectDamageRandomly') {
          const candidates = [owner, enemy].flatMap(player => [
            ...player.units.filter(isLiving).map(unit => unit.id), ...(isLivingPlayer(state, player.id) ? [player.id] : []),
          ])
          const picked = randomItem(candidates)
          if (!picked) return
          target = picked
          source.context.targetSearch = { candidates, target }
        } else if (observed.targets[0] === target || interceptors.includes(target) || !isLiving(findUnit(target)?.unit)) {
          return
        } else if (observed.payload.damageSource === 'ATTACK_DAMAGE' && !observed.payload.reflection) {
          const original = state.history.find(record => record.id === originalDamageId)
          const strike = state.history.find(record => record.id === original?.parentId && record.type === 'DEAL_DAMAGE')
          const attack = strike && state.history.find(record => record.id === strike.parentId && record.type === 'ATTACK')
          if (strike && attack) {
            attack.result = { ...attack.result, redirectedFrom: attack.result?.redirectedFrom ?? attack.targets[0] }
            strike.targets = [target]
            attack.targets = [target]
          }
        }
        observed.context.replaced = true
        const { chainFrom: _chainFrom, ...damage } = observed.payload
        return event('RECEIVE_DAMAGE', observed.playerId, observed.sourceId, [target], {
          ...damage, ...damageValuePayload(pendingDamageValue(observed)), originalDamageId, replacesDamageId: observed.id,
          ...(change.change === 'interceptDamage' && { damageInterceptors: [...interceptors, target] }),
          ...(observed.payload.chainTrail ? { suppressChain: true } : {}),
        })
      }
      case 'crusadeRelease': {
        const card = owner.deck.find(card => catalog.cards[card.definitionId].type === 'audio')
        if (card) return child('CARD_EFFECT', [], { deckRelease: card })
        return
      }
      case 'rebuildFromRemoved': {
        const copies = state.removedCards.map((entry, index) => copyCard(entry.card, index))
        return child('CARD_EFFECT', [], { batch: copies.map(card => publicDeckInsertion(owner.id, source.sourceId, card, 'top')) })
      }
      case 'archiveDiscardTop': {
        const card = owner.discard.findLast(card => !isDerivedCard(card))
        if (card) {
          const copy = copyCard(card)
          return child('CARD_REMOVE', [copy.id], { card: copy })
        }
        return
      }
      case 'swapHealthAndDurability': {
        const image = owner.image
        if (!image || image.card.id !== source.sourceId) return
        const alive = enemy.units.filter(isLiving)
        const highest = Math.max(...alive.map(currentHealthValue))
        const unit = randomItem(alive.filter(unit => currentHealthValue(unit) === highest))
        if (!unit || unit.infiniteHealth) return
        const durability = image.durability
        image.durability = unit.currentHealth
        unit.currentHealth = Math.min(maxHealthOf(unit), durability)
        source.result = { ...source.result, healthExchange: unit.id }
        if (unit.currentHealth <= 0) return event('DEATH', enemy.id, unit.id, [unit.id])
        return
      }
      case 'giveRandomBlock': {
        const allies = owner.units.filter(unit => unit.id !== source.sourceId && isLiving(unit))
        const unprotected = allies.filter(unit => !unit.block)
        const unit = randomItem(unprotected.length ? unprotected : allies)
        if (unit) {
          unit.block = true
          const origin = effectOrigin(source)
          if (origin) (unit.effectOrigins ??= {}).block = origin
        }
        return
      }
      case 'paidCardVolley': {
        if (!observed) return
        const amount = energyPaid(observed)
        if (!amount) return
        const preferred = enemy.units.filter(isLiving).map(unit => unit.id)
        const others = [...owner.units.filter(isLiving).map(unit => unit.id),
          ...[owner.id, enemy.id].filter(id => isLivingPlayer(state, id))]
        const batch: EventInput[] = []
        for (let index = 0; index < 3; index++) {
          const pool = preferred.length ? preferred : others
          const target = randomItem(pool)
          if (!target) break
          pool.splice(pool.indexOf(target), 1)
          batch.push(event('RECEIVE_DAMAGE', owner.id, source.sourceId, [target], { amount, damageSource: 'SKILL_DAMAGE' }))
        }
        return child('CARD_EFFECT', [], { batch })
      }
      case 'healSwapPartner': {
        const partner = observed && swapPartner(observed, source.sourceId)
        if (isLiving(partner)) return child('HEAL', [partner.id], { amount: 4 })
        return
      }
    }
    if (change.change === 'decayImage') {
      const image = owner.image
      if (image?.card.id === source.sourceId) return event('IMAGE_DECAY', owner.id, image.card.id, [image.card.id])
      return
    }
    if (change.change === 'factorySupply') {
      const image = owner.image
      const definitionId = image && change.definitions[image.durability - 1]
      if (definitionId && image?.card.id === source.sourceId && observed?.targets[0] === image.card.id &&
        (observed.pendingValue ?? 0) > 0) {
        const card: Card = { definitionId, id: 'generated-card-' + source.id, derived: true, phantom: true }
        source.message = catalog.cards[definitionId].name + '由军用加工厂生成'
        return handInsertion(owner.id, source.sourceId, card)
      }
      return
    }
    if (change.change === 'randomEnemyDamage') {
      const enemy = scopedEffectState(state, owner.id, source.sourceId).players[opponentOf(state, owner.id, source.sourceId)]
      const candidates = [...enemy.units.filter(isLiving).map(unit => unit.id), ...(isLivingPlayer(state, enemy.id) ? [enemy.id] : [])]
      const target = randomItem(candidates)
      if (target) return event('RECEIVE_DAMAGE', owner.id, source.sourceId, [target], { amount: change.amount, damageSource: 'SKILL_DAMAGE' })
      return
    }
    if (change.change === 'lowestEnemyDamage') {
      const candidates = cardTargets(state, owner.id, {
        side: 'enemy', kind: 'character', excludeImmune: true, weakest: true,
      }, catalog, source.sourceId).map(targetIdOf)
      const selected = source.targets[0]
      const target = selected ? (livingTarget(selected) ? selected : undefined) : randomItem(candidates)
      if (target) {
        source.context.targetSearch = { candidates: [...new Set([...candidates, target])], target }
        return event('RECEIVE_DAMAGE', owner.id, owner.id, [target], {
          amount: change.amount + cardDamageBonus(state, owner.id, catalog), damageSource: 'CARD_DAMAGE', healDamageTo: owner.id,
        })
      }
      return
    }
    if (change.change === 'recordSkill') {
      const recorders = state.skillRecorders ??= []
      recorders.push({ id: source.id, playerId: owner.id, sourceId: source.sourceId })
      return
    }
    if (change.change === 'addMarks') {
      const found = findUnit(change.unitId)
      if (!found?.unit.marks) return
      const { unit } = found
      const permitsDormant = unit.status === 'DORMANT' && (source.payload.allowDormantMarks === true ||
        source.payload.selfDeath === true && unit.id === source.sourceId)
      if (!isLiving(unit) && !permitsDormant) return
      const marks = found.unit.marks
      const previous = marks.count
      marks.count = Math.max(0, Math.min(marks.limit ?? Infinity, marks.count + change.amount))
      if (!source.payload.markThreshold && marks.limit !== undefined && previous < marks.limit &&
          marks.count === marks.limit) return markLimitEvent(found.unit, found.playerId)
      return
    }
    if (change.change === 'offerCopy') {
      const unit = findUnit(source.sourceId)?.unit
      if ((unit?.marks?.count ?? 0) < change.minimum) return
      const candidates = (state.fullField ? alliedPlayers(state, owner.id)
        .flatMap(p => lanes.map(lane => unitAtSeat(state, p.id, lane))) : lanes.map(lane => unitAt(owner, lane)))
        .filter(unit => unit && unit.id !== source.sourceId)
      if (candidates.length) state.pendingChoice = createView({
        owner: owner.id, title: '选择要复制的随从',
        options: candidates.map(unit => ({ id: unit!.id, unitId: unit!.id, kind: 'unit', role: 'display', definitionId: unit!.definitionId })),
        continuation: { kind: 'copyUnit', targetId: source.sourceId },
      }, source.id)
      return
    }
    if (change.change === 'gainMarkBuffs') {
      const unit = findUnit(change.unitId)?.unit
      if (!isLiving(unit) || !unit.marks) return
      const options = ['block', 'cardImmune', 'cunning', 'prudent', 'keen', 'frenzy', 'taunt'] as const
      const pool = [...options]
      const granted = []
      while (pool.length && granted.length < unit.marks.count) {
        const buff = randomItem(pool)!
        pool.splice(pool.indexOf(buff), 1)
        unit[buff] = true
        granted.push(buff)
      }
      source.result = { buffs: granted }
      return
    }
    if (change.change === 'offerDeckView') {
      const cards = owner.deck.slice(0, viewOptionCount(owner, change.count))
      if (!cards.length) return
      state.pendingChoice = createView({
        owner: source.playerId, title: '查看牌堆顶，抽其中一张牌',
        options: cards.map(card => ({ id: card.id, kind: 'card', card })),
        continuation: { kind: 'drawViewed', viewedIds: cards.map(card => card.id) },
      }, source.id)
      return
    }
    if (change.change === 'reduceRandomSleep') {
      const dormant = owner.units.filter(unit => unit.status === 'DORMANT' && unit.sleep > 0)
      if (dormant.length) {
        state.randomState = nextRandomState(state.randomState)
        const unit = dormant[Math.floor((state.randomState / 0x100000000) * dormant.length)]
        return event('REMOVE_SLEEP', source.playerId, unit.id, [unit.id])
      }
      return
    }
    if (change.change === 'offerReplacement') {
      const pool = summonPool(catalog)
      const options: string[] = []
      const count = viewOptionCount(owner, change.amount)
      while (pool.length && options.length < count) {
        state.randomState = nextRandomState(state.randomState)
        const index = Math.floor((state.randomState / 0x100000000) * pool.length)
        options.push(pool.splice(index, 1)[0].id)
      }
      if (!options.length) throw new Error('当前生成池没有已实装随从。')
      state.pendingChoice = createView({
        owner: source.playerId, title: '选择替换随从',
        options: options.map(definitionId => ({ id: definitionId, kind: 'unit', definitionId })),
        continuation: { kind: 'replaceUnit', targetId: change.targetId },
      }, source.id)
      return
    }
    if (change.change === 'scheduleTurnEnd') {
      state.turnEndEffects.push({ ...change.entry, id: source.id, origin: effectOrigin(source) })
      return
    }
    if (change.change === 'refundPlay') {
      const player = state.players[change.playerId]
      gainEnergy(state, player, change.amount)
      player.burden.PLAY_CARD = Math.max(0, player.burden.PLAY_CARD - 1)
      return
    }
    if (change.change === 'modifyEventValue') {
      const current = observed?.pendingValue
      if (!observed || observed.stage !== 'numeric' || current === undefined) {
        throw new Error('数值修正只能修改正在数值处理阶段的触发事件。')
      }
      if (observed.payload.infiniteDamage === true) return
      const next = change.operation === 'add' ? current + change.amount
        : change.operation === 'multiply' ? current * change.amount : change.amount
      if (!Number.isFinite(next)) throw new Error('事件数值必须是有限数字。')
      observed.pendingValue = next
      recordTrace(state, observed, 'value', { sourceId: source.sourceId, before: current, after: next })
      return
    }
    const found = findUnit(change.unitId)
    const unit = found?.unit
    if (change.change === 'wake') {
      if (!found || unit?.status !== 'DORMANT') return
      return event('WAKE', found.playerId, unit.id, [unit.id], { forced: true })
    }
    if (!isLiving(unit)) return
    if (change.change === 'cleanseAndSilence') {
      cleanse(unit)
      unit.silencedUntil = source.playerId
      if (unit.effectOrigins) delete unit.effectOrigins.temporaryStats
      const origin = effectOrigin(source)
      if (origin) (unit.effectOrigins ??= {}).silence = origin
      else if (unit.effectOrigins) delete unit.effectOrigins.silence
      return
    }
    const infiniteAttack = change.infiniteAttack ?? (change.attack === Infinity ? 'gain' : change.attack === -Infinity ? 'lose' : undefined)
    const infiniteHealth = change.infiniteHealth ?? (change.health === Infinity ? 'gain' : change.health === -Infinity ? 'lose' : undefined)
    if (infiniteAttack === 'gain') unit.infiniteAttack = 'infinite'
    else if (infiniteAttack === 'lose' && unit.infiniteAttack) unit.infiniteAttack = 'zero'
    if (infiniteHealth === 'gain') {
      unit.infiniteHealth = true
      unit.currentHealth = 1
    }
    if (infiniteHealth === 'lose') unit.currentHealth = 0
    const attack = unit.infiniteAttack ? 0 : infiniteAttack === 'lose' ? -attackOf(unit) : change.attack
    const health = unit.infiniteHealth || infiniteHealth ? 0 : change.health
    if (!attack && !health) {
      if (infiniteHealth === 'lose') return event('DEATH', found!.playerId, unit.id, [unit.id])
      return
    }
    applySavedHealthRecord(unit)
    const lifeStats = change.untilDeath && (attack || health)
      ? unit.lifeStats ??= { attack: 0, health: 0 } : undefined
    if (lifeStats) {
      lifeStats.attack += attack
      lifeStats.health += health
    } else if (change.permanent) {
      unit.permanentAttackModifier += attack
      unit.permanentHealthModifier += health
    } else {
      unit.temporaryAttackModifier += attack
      unit.temporaryHealthModifier += health
    }
    unit.currentHealth += health
    if (auraOf(catalog, unit) === 'retainHealthRecord') retainHealthGain(unit)
    const origin = effectOrigin(source)
    if (origin) {
      const list = lifeStats ? (lifeStats.origins ??= []) : change.permanent
        ? ((unit.effectOrigins ??= {}).permanentStats ??= [])
        : ((unit.effectOrigins ??= {}).temporaryStats ??= [])
      if (!list.some(item => item.kind === origin.kind && item.definitionId === origin.definitionId)) list.push(origin)
    }
    if (infiniteHealth === 'lose') return event('DEATH', found!.playerId, unit.id, [unit.id])
  }
  const isFinished = () => state.phase === 'ended'

  function finishPuzzle(passed: boolean) {
    state.puzzle!.result = passed ? 'passed' : 'failed'
    state.winner = passed ? 'p1' : 'p2'
    state.phase = 'ended'
    delete state.pendingDefeats
    delete state.pendingTurnAdvance
    delete state.pendingTurnStart
  }
  function recordDefeat(id: PlayerId, eventId: number, damageEventId?: number, forced?: boolean) {
    const pending = state.pendingDefeats ??= {}
    if (!pending[id]?.forced) pending[id] = { eventId, damageEventId, forced }
  }
  function observedEvent(record: GameEvent) {
    return state.history.find(item => item.id === record.payload.observedEventId)
  }

  function admitsSkill(input: EventInput) {
    if (input.type !== 'SKILL_EFFECT') return true
    const payload = input.payload
    const caster = findUnit(input.sourceId)
    if (!caster || caster.playerId !== input.playerId) return false
    const { unit, playerId } = caster
    if (isSilenced(unit) || (!(payload?.dormant && unit.status === 'DORMANT') && !isLiving(unit) &&
        !payload?.selfDeath && !payload?.markThreshold) ||
        (payload?.unitDefinitionId && payload.unitDefinitionId !== unit.definitionId)) return false
    const observed = state.history.find(item => item.id === payload?.observedEventId)
    if (payload?.requiredDiceFace !== undefined && observed?.settledValue !== payload.requiredDiceFace) return false
    const local = scopedEffectState(state, playerId, unit.id)
    const owner = local.players[playerId]
    const enemy = local.players[opponentOf(state, playerId, unit.id)]
    const livingAlly = () => owner.units.some(target => target.id !== unit.id && isLiving(target))
    const livingEnemy = () => enemy.units.some(isLiving)
    if ((payload?.action as Action | undefined)?.type === 'ACTIVE_SKILL' &&
        catalog.units[unit.definitionId].skills.active?.useRequiresEnemy && !livingEnemy()) return false
    const effect = (payload?.effects as Effect[] | undefined)?.[0]
    if (!effect) return true
    switch (effect.handler) {
      case 'giveRandomBlock': return livingAlly()
      case 'offerCopy': return (unit.marks?.count ?? 0) >= (effect.amount ?? 0) && owner.units.some(target => target.id !== unit.id)
      case 'interceptDamage': return !!observed && hasPendingDamage(observed) &&
        !(observed.payload.damageInterceptors as readonly string[] | undefined)?.includes(unit.id)
      case 'healSwapAndMark': return !!observed && isLiving(swapPartner(observed, unit.id))
      case 'star': {
        const opposing = unitAt(enemy, unit.lane)
        switch (effect.star) {
          case 'taurus':
            input.targets = taurusTargets(state, playerId, unit).flatMap(child => child.targets ?? [])
            return input.targets.length > 0
          case 'sagittarius': return isLiving(opposing)
          case 'leo': {
            const target = findUnit(observed?.targets[0] ?? '')
            return !!target && target.playerId !== playerId && isLiving(target.unit) &&
              adjacentUnits(state, playerId, unit).length > 0
          }
          case 'aquariusShield': return (unit.marks?.count ?? 0) > 0 && !!observed && hasPendingDamage(observed)
        }
        break
      }
      case 'knight':
        if (effect.rule === 'comboAttack') {
          const attacker = observed && findUnit(observed.sourceId)
          if (attacker?.playerId !== playerId || !isLiving(attacker.unit)) return false
          input.targets = [attacker.unit.id]
          return true
        }
        if (effect.rule === 'cleanseHighestOther') return livingAlly() || livingEnemy()
        if (effect.rule === 'discardDeckTop') return owner.deck.length > 0
        if (effect.rule === 'bedivere') return !!observed && hasPendingDamage(observed) &&
          currentAttack(state, owner, unit, catalog) > 0
        if (effect.rule === 'galahad') return !!observed && !!opposingAttack(state, owner, unit, observed)
        if (effect.rule === 'gaheris') {
          const played = owner.hand.find(card => card.id === observed?.sourceId)
          return !!played && !observed?.context.replacedPlay &&
            generatedPool(catalog).filter(card => card.type === catalog.cards[played.definitionId].type).length >= 2
        }
        break
      case 'potato':
        if (effect.potato === 'undertakerEnter') {
          const target = observed?.type === 'ENTER' && findUnit(observed.sourceId)
          if (!target || target.playerId !== playerId || !isLiving(target.unit)) return false
          input.targets = [target.unit.id]
          return true
        }
        if (effect.potato === 'undertakerWake') {
          if (observed?.type !== 'WAKE' || !observed.payload.forced) return false
          const target = findUnit(observed.sourceId)
          if (target?.playerId !== playerId || target.unit.status !== 'DORMANT' || !target.unit.sleep) return false
          input.targets = [target.unit.id]
          return true
        }
        if (effect.potato === 'elementalist') return owner.hand.some(card => card.id === observed?.sourceId)
        if (effect.potato === 'cloudBuff') return livingAlly()
        if (effect.potato === 'jackDiscard') return owner.deck.length > 0
        if (effect.potato === 'edgeAttack') return !!observed && !observed.context.replacedPlay &&
          edgeAttackLanes(owner.hand, observed.sourceId).some(lane => isLiving(unitAt(enemy, lane)))
        break
      case 'gods':
        if (effect.gods === 'overheal' || effect.gods === 'betrayal') return livingEnemy()
        if (effect.gods === 'wakeShortest') return owner.units.some(target => target.id !== unit.id && target.status === 'DORMANT' && target.sleep > 0)
        if (effect.gods === 'leviathanRelease') return state.removedCards.some(item => item.owner === playerId)
        if (effect.gods === 'gluttony' || effect.gods === 'stunTarget') return isLiving(findUnit(observed?.targets[0] ?? '')?.unit)
        break
    }
    return true
  }

  function observedCard(record: GameEvent): Card | undefined {
    return record.context.card as Card | undefined ??
      state.players[record.playerId].hand.find(card => card.id === record.sourceId)
  }

  function energyPaid(record: GameEvent) {
    return state.history.find(item => item.id === record.payload.paymentEventId)?.settledValue ?? 0
  }

  function swapPartner(record: GameEvent, unitId: string) {
    const pair = record.result?.swapped as string[] | undefined
    if (pair?.includes(unitId)) return findUnit(pair.find(id => id !== unitId) ?? '')?.unit
  }

  function livingTarget(id: string | undefined) {
    return id && players.some(player => player === id) ? isLivingPlayer(state, id as PlayerId) : !!id && isLiving(findUnit(id)?.unit)
  }

  function forcedAttackTarget(record: GameEvent): Target | undefined {
    const id = record.payload.forcedTarget
    if (typeof id !== 'string' || id === record.sourceId || !livingTarget(id)) return
    const playerId = players.find(player => player === id) ?? findUnit(id)?.playerId
    if (!playerId || playerId === record.playerId && !record.payload.allowFriendly) return
    return id === playerId ? { playerId } : { playerId, unitId: id }
  }

  function hasPendingDamage(record: GameEvent) {
    if (record.context.replaced || (record.pendingValue ?? 0) <= 0) return false
    return livingTarget(record.targets[0])
  }

  function lethalDamageGuards(record: GameEvent, owner: PlayerId, definitions: readonly string[]) {
    const player = state.players[owner]
    if (record.targets[0] !== owner || !hasPendingDamage(record) || pendingDamageValue(record) < player.health) return []
    return livingUnitsByDefinition(state, owner, definitions)
  }
  function matches(trigger: Trigger, observed: GameEvent, owner: PlayerId, stage: TriggerStage, sourceId?: string) {
    if (trigger.event !== observed.type || (trigger.stage ?? 'after') !== stage) return false
    if (state.teamBattle && !isLivingPlayer(state, owner)) return false
    if (state.teamBattle && !state.fullField && observed.playerId !== owner && !observed.targets.includes(sourceId ?? owner)) {
      const observedHalf = halfOf(state, observed.playerId, observed.sourceId)
      if (observedHalf !== halfOf(state, owner, sourceId) && observedHalf !== opponentOf(state, owner, sourceId)) return false
    }
    if (state.fullField && trigger.scope === 'opponent' && teamOf(observed.playerId) === teamOf(owner)) return false
    const alliedSource = state.fullField && (trigger.eligible === 'otherAlliedDeparture' || trigger.eligible === 'enemyUnitDamage') &&
      sameSide(state, observed.playerId, owner)
    if (trigger.scope !== 'any' && (trigger.scope === 'owner') !== (observed.playerId === owner || alliedSource ||
      (observed.type === 'SWAP' && observed.payload.exchangeAllies === true && observed.targets.some(id => findUnit(id)?.playerId === owner)))) return false
    if (trigger.capitalGate && !capitalTriggerMatches(effectEnv(observed), trigger.capitalGate, observed, owner, sourceId)) return false
    if (trigger.godsGate && !godsTriggerMatches(effectEnv(observed), trigger.godsGate, observed, owner, sourceId)) return false
    if (trigger.effect.avalon && !avalonTriggerMatches(state, trigger.effect.avalon, observed, owner, sourceId)) return false
    if (trigger.effect.wulin && !wulinTriggerMatches(effectEnv(observed), trigger.effect.wulin, observed, owner, sourceId)) return false
    if (trigger.positiveValue && !(Number(observed.settledValue) > 0)) return false
    if (trigger.playedType) {
      const card = observedCard(observed)
      if ((observed.result?.cardType ?? (card && catalog.cards[card.definitionId]?.type)) !== trigger.playedType) return false
    }
    if (trigger.diceFace !== undefined && observed.settledValue !== trigger.diceFace &&
      !(observed.type === 'ROLL_DICE' && stage === 'after' && state.players[observed.playerId].units.some(unit =>
        isLiving(unit) && !isSilenced(unit) && unit.definitionId === 'capital-10.1'))) return false
    if (trigger.forPlayerOnly && observed.targets[0] !== owner) return false
    if (trigger.derivedPlay && (!observedCard(observed) || !isDerivedCard(observedCard(observed)!))) return false
    if (trigger.attackDamage && (observed.payload.damageSource !== 'ATTACK_DAMAGE' || observed.payload.reflection)) return false
    if (trigger.eligible === 'edgeCard') {
      const hand = state.players[owner].hand
      const foe = opponentOf(state, owner, sourceId)
      if (!edgeAttackLanes(hand, observed.sourceId).some(lane => isLiving(unitAtSeat(state, foe, lane)))) return false
    }
    if (trigger.eligible === 'selfAttacked' && findUnit(sourceId ?? '')?.unit.lastAttackTurn !== state.turn) return false
    if (trigger.eligible === 'nonemptyDeck' && !state.players[owner].deck.length) return false
    if (trigger.eligible === 'remainingEnergy' && state.players[owner].energy <= 0) return false
    if (trigger.eligible === 'lethalGuardDamage' && !lethalDamageGuards(observed, owner, trigger.effect.definitions ?? []).length) return false
    if (trigger.eligible === 'otherAlliedDeparture' && observed.sourceId === sourceId) return false
    if (trigger.eligible === 'paidCard' && energyPaid(observed) <= 0) return false
    if (trigger.eligible === 'handGap' && state.players[owner].hand.length >= state.players[other(owner)].hand.length) return false
    if ((trigger.eligible === 'pendingDamage' || trigger.eligible === 'otherAlliedDamage') && !hasPendingDamage(observed)) return false
    if (trigger.eligible === 'otherAlliedDamage' && observed.targets[0] === sourceId) return false
    if (trigger.eligible === 'selfDamaged' && observed.targets[0] !== sourceId) return false
    if (trigger.eligible === 'explicitDiscard' && observed.payload.usedCardCleanup) return false
    if (trigger.eligible === 'selfSwapped' && !(observed.result?.swapped as string[] | undefined)?.includes(sourceId ?? '')) return false
    if (trigger.eligible === 'enemyLivingUnit' && !state.players[other(owner)].units.some(isLiving)) return false
    if (trigger.eligible === 'alliedUnitCardOther') {
      const target = findUnit(observed.targets[0])
      if (observed.context.replacedPlay || target?.playerId !== owner || target.unit.id === sourceId || !isLiving(target.unit)) return false
    }
    if (trigger.eligible === 'opposingAttack') {
      const unit = sourceId && findUnit(sourceId)?.unit
      if (!unit || !opposingAttack(state, state.players[owner], unit, observed)) return false
    }
    if (trigger.eligible === 'attackKill') {
      const kill = damageOutcomeOf(state, observed)?.kill
      if (!kill || kill.cause === 'playerDefeat' || observed.payload.chainTrail) return false
    }
    if (trigger.eligible === 'livingSwapPartner' && (!sourceId || !isLiving(swapPartner(observed, sourceId)))) return false
    if (trigger.eligible === 'enemyUnitDamage') {
      const sourceOwner = isPlayerId(observed.sourceId) ? observed.sourceId : findUnit(observed.sourceId)?.playerId
      if (!findUnit(observed.targets[0]) || !sourceOwner ||
          !(state.fullField ? sameSide(state, owner, sourceOwner) : owner === sourceOwner)) return false
    }
    if (trigger.targetScope) {
      const id = observed.targets[0]
      const targetOwner = observed.type === 'RECEIVE_DAMAGE' && observed.context.damagedOwner
        ? observed.context.damagedOwner : isPlayerId(id) ? id : findUnit(id)?.playerId
      if (!isPlayerId(targetOwner) || (trigger.targetScope === 'owner') !== (state.fullField ? sameSide(state, owner, targetOwner) : targetOwner === owner)) return false
    }
    if (!trigger.energySource) return true
    const payment = observed.type === 'SPEND_ENERGY' ? observed.payload.payment as Payment : undefined
    return !!payment?.spendEnergy && (observed.settledValue ?? observed.pendingValue ?? 0) > 0 &&
      payment.source === trigger.energySource
  }

  function reactions(observed: GameEvent, stage: TriggerStage): EventInput[] {
    if (isFinished() || observed.type === 'MATCH_RESULT') return []
    if (observed.type === 'PLAYER_DEATH' && observed.payload.surrender === true && stage === 'post') {
      const player = state.players[observed.playerId]
      observed.context.healthBeforeSurrender = player.health
      player.health = 0
    }
    if (observed.type === 'PLAYER_DEATH' && observed.payload.destroyPlayer === true && stage === 'when') {
      state.players[observed.playerId].health = 0
      recordDefeat(observed.playerId, observed.id, undefined, true)
    }
    if (observed.type === 'TURN_END' && stage !== 'post' &&
        state.players[observed.playerId].skipEndSettlementTurn === state.turn) return []
    const result: EventInput[] = []
    const observation = { observedEventId: observed.id }
    const seats = playersInResolutionOrder(state)
    if (observed.type === 'TURN_START' && stage === 'when') {
      for (const id of seats) delete state.players[id].avalonCipherActivations
      const owner = state.players[observed.playerId]
      if (owner.avalonPendingExtraTurns) {
        owner.pendingExtraTurns = (owner.pendingExtraTurns ?? 0) + owner.avalonPendingExtraTurns
        delete owner.avalonPendingExtraTurns
      }
    }
    if (observed.type === 'CARD_STAGE' && stage === 'when' && observed.payload.fromCipher && catalog.units['avalon-morgana']) {
      const owner = state.players[observed.playerId]
      // The confirmed Cipher still grants its health aura until it leaves the field.
      if (owner.ciphers.some(card => card.id === observed.sourceId)) {
        owner.avalonCipherActivations = (owner.avalonCipherActivations ?? 0) + 1
        observed.context.cipherActivationCount = owner.avalonCipherActivations
      }
    }
    if (observed.type === 'PLAY_CARD' && stage === 'when') {
      const owner = state.players[observed.playerId]
      const expires = owner.avalonMerlinLocks?.[observed.sourceId]
      if (expires !== undefined && owner.ownTurns <= expires) {
        observed.context.replacedPlay = true
        observed.context.avalonNullified = true
      }
    }
    if (observed.type === 'TURN_START' && stage === 'when' && state.activityRule === 'deckCopies' &&
        roundNumber(state) < 7 && state.players[observed.playerId].deck.length) {
      result.push(event('CARD_EFFECT', observed.playerId, observed.playerId, [], { activityCopies: true }))
    }
    if (observed.type === 'TURN_START' && stage === 'when' && state.activityRule === 'controlSwap' && roundNumber(state) >= 4) {
      const roll = systemDieRoll(observed.playerId)
      result.push({ ...roll, payload: { ...roll.payload, swapOnSix: true } })
    }
    if (observed.type === 'SYSTEM_ROLL_DICE' && stage === 'post' && state.activityRule === 'controlSwap' &&
        observed.payload.swapOnSix && observed.settledValue === 6) {
      result.push(event('SWAP_CONTROL', observed.playerId, 'system'))
    }
    if (observed.type === 'CARD_DESTROY' && stage === 'post' && state.activityRule === 'destructionSleep' &&
        observed.result?.destination === 'destroyed') {
      const owner = state.players[observed.playerId]
      owner.activityDestroyed = (owner.activityDestroyed ?? 0) + 1
      if (owner.activityDestroyed === 20) result.push(event('CARD_EFFECT', owner.id, owner.id, [], { activitySleep: true }))
    }
    if (observed.type === 'ATTACK' && stage === 'when') {
      const attacker = findUnit(observed.sourceId)?.unit
      if (observed.payload.forcedTarget) {
        const target = forcedAttackTarget(observed)
        observed.targets = target ? [targetIdOf(target)] : []
      } else {
        const target = attacker && randomItem(attackTargets(state, observed.playerId, attacker, catalog))
        if (target) observed.targets = [targetIdOf(target)]
      }
      if (isLiving(attacker) && observed.targets.length) observe(observed)
    }
    if (observed.type === 'SWAP' && stage === 'when' && !observed.payload.effectSwap) {
      const action = observed.payload.action as Extract<Action, { type: 'SWAP' }> | undefined
      const lane = action?.lane
      const player = state.players[observed.playerId]
      if (state.teamBattle && action && 'direction' in action) {
        const pair = teamSwap(state, player, action.unitId, action.direction)
        if (pair && canSwapUnits(pair.own, pair.adjacent)) observed.targets = [pair.own.id, pair.adjacent.id]
      }
      const moving = lane && lane !== 'middle' && unitAt(player, lane)
      const middle = unitAt(player, 'middle')
      if (moving && middle && canSwapUnits(moving, middle)) observed.targets = [moving.id, middle.id]
    }
    if (state.teamBattle && state.fullField) {
      // Both responders share one timing window. The card instances, not their names, identify offers.
      const opponents = seats.filter(seat => teamOf(seat) !== teamOf(state.active))
      const candidates = opponents.flatMap(seat => state.players[seat].ciphers
        .filter(card => !cipherPromptMuted(seat, card.id) && cipherEffects(card, observed, seat, stage).length)
        .map(card => card.id))
      if (candidates.length) result.push(event('CIPHER_WINDOW', opponents[0], opponents[0], [], {
        ...observation, stage, candidates, opponents,
      }))
    } else {
      const offTurn = state.teamBattle ? opponentOf(state, observed.playerId, observed.sourceId) : other(state.active)
      const manualCiphers: string[] = []
      for (const cipher of state.players[offTurn].ciphers) {
        const definition = catalog.cards[cipher.definitionId]
        if (definition.manualCipher && cipherPromptMuted(offTurn, cipher.id)) continue
        const effects = cipherEffects(cipher, observed, offTurn, stage)
        if (!effects.length) continue
        if (definition.manualCipher) {
          if (!manualCiphers.length) result.push(event('CIPHER_WINDOW', offTurn, offTurn, [], {
            ...observation, stage, candidates: manualCiphers,
          }))
          manualCiphers.push(cipher.id)
        } else result.push(event('CIPHER_TRIGGER', offTurn, cipher.id, [], { ...observation, effects }))
      }
      for (const cipher of state.players[state.active].ciphers) {
        if (!catalog.cards[cipher.definitionId].cipherOnOwnTurn) continue
        const effects = cipherEffects(cipher, observed, state.active, stage)
        if (effects.length) result.push(event('CIPHER_TRIGGER', state.active, cipher.id, [], { ...observation, effects }))
      }
    }
    for (const id of seats) {
      const destroyed = observed.type === 'IMAGE_DESTROY' && observed.playerId === id
        ? observed.context.destroyedImage as Card | undefined : undefined
      const image = destroyed ?? state.players[id].image?.card
      if (image) {
        for (const trigger of catalog.cards[image.definitionId].triggers) {
          if (matches(trigger, observed, id, stage) && (!trigger.selfTarget || observed.targets.includes(image.id))) {
            result.push(event('CARD_EFFECT', id, image.id, [], {
              ...observation, effects: [trigger.effect], imageTrigger: true,
              ...(destroyed ? { card: destroyed } : { imageId: image.id }),
            }))
          }
        }
      }
    }
    result.push(...godsReactions(effectEnv(observed), observed, stage))
    result.push(...potatoReactions(effectEnv(observed), observed, stage))
    if (catalog.units['wulin-pietro']) result.push(...wulinReactions(effectEnv(observed), observed, stage))
    // Player effects follow all unit skills in the same window.
    for (const { playerId, sourceId } of triggerOrder(state)) {
      const unit = findUnit(sourceId)!.unit
      const selfDeath = observed.type === 'DEATH' && observed.sourceId === sourceId
      if (isSilenced(unit) || (selfDeath && observed.context.wasSilenced)) continue
      for (const [triggerIndex, trigger] of (catalog.units[unit.definitionId].skills.passive ?? []).entries()) {
        const dormant = unit.status === 'DORMANT' && (trigger.dormantSource === true ||
          (trigger.dormantSource === 'selfWake' && observed.type === 'WAKE' && observed.sourceId === sourceId))
        if (!isLiving(unit) && !selfDeath && !dormant) continue
        if ((unit.triggerUses?.[triggerIndex] ?? 0) >= (trigger.perTurn ?? Infinity)) continue
        if (matches(trigger, observed, playerId, stage, sourceId) && (!trigger.selfTarget || observed.sourceId === sourceId)) {
          result.push(event('SKILL_EFFECT', playerId, sourceId, [], {
            ...observation, effects: [trigger.effect], selfDeath, dormant, deathSkill: selfDeath, unitDefinitionId: unit.definitionId,
            ...(trigger.diceFace !== undefined && { requiredDiceFace: trigger.diceFace }),
            triggerIndex, ...(trigger.perTurn !== undefined && { triggerPerTurn: trigger.perTurn }),
          }))
        }
      }
    }
    if ((observed.type === 'TURN_END' || observed.type === 'DEATH') && stage === 'when') {
      result.push(...infiltrationEvents(state, observed))
    }
    if (observed.type === 'ROLL_DICE' && stage === 'post') {
      const followUp = observed.payload.followUp as Effect | undefined ?? (observed.payload.capitalFollowUp
        ? { handler: 'capital', capital: observed.payload.capitalFollowUp as Effect['capital'] } : undefined)
      result.push(...diceRewardEvents(effectEnv(observed), observed))
      if (followUp) result.push(event('CARD_EFFECT', observed.playerId, observed.sourceId, [...observed.targets], {
        ...observation, effects: [followUp], effectOrigin: observed.payload.effectOrigin,
      }))
    }
    if (observed.type === 'SPEND_ENERGY' && stage === 'numeric' && observed.pendingValue && state.active === observed.playerId) {
      const player = state.players[observed.playerId]
      const eligible = player.starPenalties?.filter(penalty => penalty.ownTurn === player.ownTurns) ?? []
      const payment = observed.payload.payment as Payment
      if (payment.spendEnergy && eligible.length) {
        player.starPenalties = player.starPenalties?.filter(penalty => !eligible.includes(penalty))
        for (const penalty of eligible) {
          if (penalty.command !== payment.command) continue
          result.push(event('CARD_EFFECT', player.id, penalty.sourceId, [], {
            ...observation, starPenalty: penalty.command,
          }))
        }
      }
    }
    if (observed.type === 'TURN_END' && stage === 'after') {
      for (const timed of state.timedEffects ?? []) {
        if (timed.kind !== 'delayedPlayerDeath' || timed.playerId !== observed.playerId ||
            timed.turn > state.players[timed.playerId].ownTurns) continue
        result.push(event('CARD_EFFECT', timed.playerId, timed.sourceId, [timed.targetId], {
          effects: [timed.effect], effectOrigin: timed.origin, consumeTimed: timed.id,
          cardActivation: { owner: timed.playerId, publicReveal: true,
            card: { id: timed.sourceId, definitionId: timed.origin?.kind === 'card' ? timed.origin.definitionId : 'capital-18' } },
        }))
      }
    }
    if (observed.type === 'TURN_END' && (stage === 'when' || stage === 'after')) {
      for (const delayed of state.turnEndEffects.filter(item => item.stage === stage && item.turnOwner === observed.playerId)) {
        result.push(event('CARD_EFFECT', delayed.playerId, delayed.recurring ? delayed.playerId : delayed.sourceId, [delayed.targetId], {
          effects: [delayed.effect], effectOrigin: delayed.origin,
          ...(delayed.recurring ? observation : { consumeTurnEnd: delayed.id }),
        }))
      }
    }
    if (observed.type === 'PLAY_CARD' && stage === 'post' && observed.context.deferredDiscard && observed.context.discard && !observed.context.removedOnUse) {
      result.push(event('DISCARD_INSERT', observed.playerId, observed.sourceId, [], { card: observed.context.card }))
    }
    if ((observed.type === 'SWAP' && stage === 'after') || (observed.type === 'TURN_START' && stage === 'when')) {
      for (const timed of state.timedEffects ?? []) {
        if (timed.playerId !== observed.playerId && !(observed.type === 'SWAP' && observed.payload.exchangeAllies &&
            observed.targets.some(id => findUnit(id)?.playerId === timed.playerId))) continue
        if (observed.type === 'SWAP') {
          if (timed.kind !== 'swap' || timed.turn !== state.turn || !isLiving(swapPartner(observed, timed.targetId))) continue
        } else if (timed.kind !== 'turnStart') continue
        result.push(event('CARD_EFFECT', timed.playerId, timed.sourceId, [timed.targetId], {
          effects: [timed.effect], effectOrigin: timed.origin, ...(timed.kind === 'turnStart' && { consumeTimed: timed.id }),
        }))
      }
    }
    if (observed.type === 'IMAGE_DECAY' && stage === 'post' && observed.settledValue && !state.players[observed.playerId].image?.durability) {
      const image = state.players[observed.playerId].image
      if (image?.card.id === observed.targets[0]) {
        result.push(event('IMAGE_DESTROY', observed.playerId, image.card.id, [image.card.id]))
      }
    }
    if (observed.type === 'DEATH' && stage === 'post' && typeof observed.context.deathPluginId === 'string') {
      const wearer = findUnit(observed.sourceId)
      if (wearer?.unit.plugin?.card.id === observed.context.deathPluginId) {
        result.push(event('PLUGIN_DESTROY', wearer.playerId, observed.sourceId, [observed.sourceId],
          { pluginId: observed.context.deathPluginId }))
      }
    }
    if (observed.type === 'TURN_END' && stage === 'post') {
      const player = state.players[observed.playerId]
      for (const card of player.hand.filter(card => card.phantom)) {
        result.push(event('CARD_DESTROY', player.id, card.id, [card.id], { card, fromHand: true, cause: 'phantomExpired' }))
      }
    }
    if (observed.type === 'RECEIVE_DAMAGE' && stage === 'post') {
      const amount = observed.settledValue ?? 0
      const healTo = observed.payload.healDamageTo as PlayerId | undefined
      if (amount > 0 && healTo) result.push(event('HEAL', healTo, observed.sourceId, [healTo], { amount }))
      const id = observed.targets[0]
      if (players.some(player => player === id) && amount > 0 && (observed.damageOutcome?.healthBefore ?? 0) > 0 &&
        (observed.damageOutcome?.healthAfterDamage ?? 1) <= 0) {
        result.push(event('PLAYER_DEATH', id as PlayerId, id, [id], { damageEventId: observed.id }))
      }
    }
    if (observed.type === 'RECEIVE_DAMAGE' && stage === 'numeric') {
      const id = observed.targets[0]
      const found = findUnit(id)
      const player = state.players[id as PlayerId]
      const guard = player?.units.find(unit => guardsLowHealth(player, catalog, unit))
      if (player && (guard || player.damageImmune || player.block)) {
        result.push(event('DAMAGE_GUARD', player.id, guard?.id ?? player.id, [player.id], { ...observation, seatGuard: true }))
      }
      if (found && (found.unit.block || hasActiveCunning(state, catalog, found.playerId, found.unit))) {
        result.push(event('DAMAGE_GUARD', found.playerId, id, [id], observation))
      }
    }
    if (isSkillEvent(observed.type) && stage === 'numeric' && !observed.payload.replay && !observed.payload.skillFollowUp) {
      if (observed.payload.deathSkill) {
        for (const source of auraSources(state.players[observed.playerId], catalog, 'deathSkillRepeat')) {
          result.push(event('SKILL_RECORD', observed.playerId, source.id, [observed.sourceId], {
            ...observation, deathSkillBonus: true,
          }))
        }
      }
      for (const recorder of state.skillRecorders ?? []) {
        if (recorder.playerId === observed.playerId && recorder.sourceId !== observed.sourceId) {
          result.push(event('SKILL_RECORD', recorder.playerId, recorder.sourceId, [observed.sourceId], {
            ...observation, recorderId: recorder.id,
          }))
        }
      }
    }
    if (isSkillEvent(observed.type) && stage === 'post') {
      const remaining = (observed.pendingValue ?? 1) - 1
      if (remaining >= 1) {
        const { action: _action, ...rest } = observed.payload
        result.push(event(observed.type, observed.playerId, observed.sourceId, [...observed.targets], {
          ...rest, replay: true, skillUses: remaining, effects: observed.context.effects,
        }))
      } else if (observed.payload.markThreshold) {
        const unit = findUnit(observed.sourceId)?.unit
        const next = unit && !catalog.units[unit.definitionId].marks?.retryWhenEligible && markLimitEvent(unit, observed.playerId)
        if (next) result.push(next)
      }
      if (typeof observed.context.wulinManual === 'string') {
        result.push(event('PLUGIN_DESTROY', observed.playerId, observed.sourceId, [observed.sourceId],
          { pluginId: observed.context.wulinManual }))
      }
    }
    return result
  }
  function cipherPromptMuted(owner: PlayerId, cardId: string) {
    return state.mutedCipherWave?.[owner] === true || state.players[owner].mutedCipherIds?.includes(cardId)
  }

  function cipherEffects(card: Card, observed: GameEvent, owner: PlayerId, stage: TriggerStage) {
    const effects = catalog.cards[card.definitionId].triggers
      .filter(trigger => matches(trigger, observed, owner, stage)).map(trigger => trigger.effect)
    if (!effects.length) return effects
    const active = new Set(state.eventStack)
    return state.history.some(item => item.type === 'CIPHER_TRIGGER' && item.sourceId === card.id && active.has(item.id)) ? [] : effects
  }

  function settle(record: GameEvent): CoreStep | undefined {
    const { playerId, sourceId, payload, targets, type, position, context } = record
    const player = state.players[playerId]
    const unit = findUnit(sourceId)?.unit
    const targetId = targets[0]
    const target = findUnit(targetId)?.unit
    const targetPlayer = state.players[targetId as PlayerId]
    const emit = (kind: EventType, ids: string[] = [], data: EventInput['payload'] = {}) =>
      event(kind, playerId, sourceId, ids, data)
    const log = (message: string) => { record.message = message }
    const getCard = (remove: boolean): Card | undefined => {
      const card = payload.card as Card | undefined
      if (!card) return
      if (payload.staged) {
        const staged = state.history.find(item => item.parentId === record.parentId &&
          item.type === 'CARD_STAGE' && item.result?.cardId === card.id && item.status === 'resolved')
        if (!staged || staged.context.moved) return
        if (remove) staged.context.moved = true
        return staged.context.card as Card | undefined
      }
      const zone = payload.fromHand ? 'hand' : payload.fromDiscard ? 'discard' : payload.fromDeck ? 'deck'
        : payload.fromCipher ? 'cipher' : undefined
      const from = payload.from as CardSource | undefined ?? (zone ? { playerId, zone } : undefined)
      if (!from) return card
      if (from.zone === 'removed') {
        const index = state.removedCards.findIndex(item => item.card.id === card.id)
        if (index < 0) return
        return (remove ? state.removedCards.splice(index, 1)[0] : state.removedCards[index]).card
      }
      const owner = state.players[from.playerId]
      if (from.zone === 'image') {
        const image = owner.image
        if (image?.card.id !== card.id) return
        if (remove) owner.image = null
        return image.card
      }
      const pile = from.zone === 'cipher' ? owner.ciphers : owner[from.zone]
      const index = pile.findIndex(item => item.id === card.id)
      if (index < 0) return
      if (!remove) return pile[index]
      const [removed] = pile.splice(index, 1)
      if (from.zone === 'deck') noteDeckDeparture(owner, removed)
      if (from.zone === 'cipher' && owner.mutedCipherIds?.includes(removed.id)) {
        owner.mutedCipherIds = owner.mutedCipherIds.filter(id => id !== removed.id)
        if (!owner.mutedCipherIds.length) delete owner.mutedCipherIds
      }
      return removed
    }
    const takeCard = () => {
      const card = getCard(true)
      if (card) context.logObjectCard = card.definitionId
      return card
    }
    const skip = (): undefined => {
      record.status = 'skipped'
      return undefined
    }
    const execute = (effects: readonly Effect[], skill = false): CoreStep | undefined => {
      const index = Number(context.effectIndex ?? 0)
      if (!context.effectSteps) {
        const effect = effects[index]
        if (!effect) return
        const handler = handlers[effect.handler]
        if (!handler) throw new Error('未注册效果处理器 ' + effect.handler)
        context.effectSteps = handler(effect, {
          state: scopedEffectState(state, playerId, sourceId), sourceId, playerId, targetId, damageSource: skill ? 'SKILL_DAMAGE' : 'CARD_DAMAGE',
          paidEnergy: payload.paidEnergy as number | undefined,
          cardDamageBonus: cardDamageBonus(state, playerId, catalog),
          observedEvent: observedEvent(record),
        })
        context.effectIndex = index + 1
      }
      const steps = context.effectSteps as (EventInput | EffectChange)[]
      const step = steps.shift()
      if (!steps.length) delete context.effectSteps
      const before = step && record.skillLog && 'change' in step ? skillSnapshot(state) : undefined
      const observed = before ? observedEvent(record) : undefined
      const pendingBefore = observed?.pendingValue
      const child = step && ('change' in step ? applyEffect(step, record) : step)
      if (payload.replay && child?.payload?.linkedSkill && child.sourceId === sourceId) return { repeat: true }
      if (record.skillLog) {
        const addTarget = (subject: NonNullable<ReturnType<typeof skillSubject>>) => {
          if (!record.skillLog!.targets.some(target => target.id === subject.id)) record.skillLog!.targets.push(subject)
        }
        if (before) {
          const changes = skillChanges(state, before)
          if (observed && pendingBefore !== undefined && observed.pendingValue !== undefined && observed.pendingValue !== pendingBefore) {
            const subject = skillSubject(state, observed.targets[0] ?? observed.playerId)
            if (subject) changes.push({ subject, changes: [{ field: '待结算数值', before: pendingBefore, after: observed.pendingValue }] })
          }
          for (const change of changes) addTarget(change.subject)
          record.skillLog.changes.push(...changes)
        }
        if (child) {
          const effects = (child.payload?.batch as EventInput[] | undefined) ?? [child]
          for (const effect of effects) {
            record.skillLog.eventTypes.push(effect.type)
            for (const id of effect.targets ?? []) {
              const subject = skillSubject(state, id)
              if (subject) addTarget(subject)
            }
          }
        }
      }
      return child ? { children: [child], repeat: true } : { repeat: true }
    }
    if (position === 0 && isFinished() && !(['DISCARD', 'DISCARD_INSERT', 'CARD_DESTROY'].includes(type) && payload.card)) return skip()

    switch (type) {
      case 'PLAYER_SKIN_CHANGE': {
        const skinId = payload.skinId
        if (typeof skinId !== 'string' || player.battleSkin === skinId) return skip()
        record.result = { before: player.battleSkin, after: skinId }
        player.battleSkin = skinId
        log(names[playerId] + '的牌手皮肤变为' + (payload.skinName ?? skinId))
        break
      }
      case 'MATCH_RESULT': {
        const pending = state.pendingDefeats
        const disconnected = payload.disconnectForfeits as PlayerId[] | undefined
        const defeated = disconnected ?? players.filter(id => pending?.[id] && (pending[id].forced || state.players[id].health <= 0))
        const cap = payload.turnLimit === 'rounds' || payload.turnLimit === 'turns' ? payload.turnLimit : undefined
        const limitDraw = !defeated.length && cap
        delete state.pendingDefeats
        record.targets = defeated
        if (!defeated.length && !limitDraw) {
          record.result = { defeated, winner: null }
          log('双方牌手存活，对局继续')
          break
        }
        for (const id of defeated) {
          confirmDamageKill(state, pending?.[id]?.damageEventId, id, record.id, true)
        }
        if (state.teamBattle) {
          // MATCH_RESULT ends the whole team match. Preserve the final board
          // so public units keep their status and stats in reports and replays.
          for (const id of defeated) state.players[id].health = 0
          const defeatedTeams = new Set(defeated.map(teamOf))
          state.winner = !cap ? players.find(id => !defeatedTeams.has(teamOf(id)) && isLivingPlayer(state, id)) ?? null : null
        } else state.winner = defeated.length === 1 ? other(defeated[0]) : null
        state.phase = 'ended'
        delete state.teamSurrender
        delete state.queuedTeamSurrenders
        delete state.crystalBallRecords
        record.result = { defeated, winner: state.winner,
          ...(limitDraw ? { turnLimit: limitDraw } : disconnected ? { disconnectForfeits: disconnected }
            : { causes: Object.fromEntries(defeated.map(id => [id, pending?.[id]?.eventId])) }) }
        log(limitDraw === 'rounds' ? '已完成 ' + matchRoundLimit + ' 轮，对局平局'
          : limitDraw === 'turns' ? '已完成 ' + (state.teamBattle ? teamTurnLimit : matchTurnLimit) + ' 个牌手回合，对局平局'
          : disconnected ? (defeated.length === 2 ? '双方断线超时，平局' : names[defeated[0]] + '断线超时，判负')
          : state.winner ? names[state.winner] + '获胜' : '双方牌手落败，平局')
        if (state.puzzle) finishPuzzle(state.puzzle.goal === 'lethal' ? state.winner === 'p1'
          : state.puzzle.goal === 'survive' && state.puzzle.impactStarted === true && !defeated.includes('p1') && state.players.p1.health > 0)
        delete state.pendingTurnAdvance
        delete state.pendingTurnStart
        delete state.opening
        break
      }
      case 'TURN_START': {
        if (position === 0) {
          if (state.timedEffects) state.timedEffects = state.timedEffects.filter(item => item.kind !== 'evade' || item.playerId !== playerId)
          player.ownTurns++
          player.cardsUsedThisTurn = 0
          if (player.avalonNextTurnOverflow) {
            player.energyOverflowTurn = state.turn
            delete player.avalonNextTurnOverflow
          }
          log(names[playerId] + '的回合开始')
          return { children: unitsInResolutionOrder(state, playerId).filter(({ unit }) => unit.status === 'DORMANT')
            .map(({ unit }) => event(!unit.sleep && unit.definitionId.startsWith('avalon-') ? 'WAKE' : 'REMOVE_SLEEP',
              playerId, unit.id, [unit.id])) }
        }
        if (position === 1) {
          for (const side of players) {
            for (const item of state.players[side].units) {
              if (item.silencedUntil === playerId) {
                delete item.silencedUntil
                if (item.effectOrigins) delete item.effectOrigins.silence
              }
            }
          }
          player.energyCap = naturalEnergyCap(player)
          // TODO: 后手 3/2 的内部表示及后续增长边界。
          player.energy = playerId !== (state.firstSeat ?? openingFirstSeat) && player.ownTurns === 1 ? 3 : player.energyCap
          if (player.avalonNextTurnEnergy !== undefined) {
            gainEnergy(state, player, player.avalonNextTurnEnergy)
            delete player.avalonNextTurnEnergy
          }
          player.burden = emptyBurden()
          for (const item of player.units) item.attacks = 0
          const skipDraw = player.skipNextTurnDraw
          delete player.skipNextTurnDraw
          return { children: state.turn === 1 || skipDraw ? [] : [emit('DRAW')] }
        }
        if (!isFinished()) state.phase = 'action'
        break
      }
      case 'TURN_END': {
        if (position > 0 && player.skipEndSettlementTurn === state.turn) {
          state.turnEndEffects = state.turnEndEffects.filter(item => item.recurring || item.turnOwner !== playerId)
          break
        }
        if (position === 0) {
          log(names[playerId] + '结束回合')
          return {}
        }
        if (position === 1) {
          const index = state.turnEndEffects.findIndex(effect => effect.turnOwner === playerId && !effect.stage)
          if (index < 0) return {}
          const [effect] = state.turnEndEffects.splice(index, 1)
          return { repeat: true, children: [event('CARD_EFFECT', effect.playerId, effect.sourceId, [effect.targetId],
            { effects: [effect.effect], effectOrigin: effect.origin })] }
        }
        if (position === 2) {
          return { children: player.image && !alliedPlayers(state, player.id).some(p => p.avalonChair && hasLivingBard(p)) ?
            [emit('IMAGE_DECAY', [player.image.card.id])] : [] }
        }
        if (position === 3) {
          return { children: unitsInResolutionOrder(state).filter(({ unit }) => unit.stun > 0)
            .map(({ playerId, unit }) => event('REMOVE_STUN', playerId, unit.id, [unit.id])) }
        }
        break
      }
      case 'BATTLEFIELD_REWIND': {
        const snapshot = state.crystalBallRecords?.[playerId]
        if (!snapshot || snapshot.sourceId !== sourceId || state.pendingDefeats) return skip()
        const wasSwapped = !!state.controlSwapped
        delete state.crystalBallRecords![playerId]
        restoreCrystalBall(state, snapshot, playerId, record.id)
        delete state.pendingTurnAdvance
        delete state.pendingTurnStart
        delete state.mutedCipherWave
        record.result = { rewound: true, turnRemainingMs: snapshot.turnRemainingMs,
          ...(wasSwapped !== !!state.controlSwapped && { controlSwapped: !!state.controlSwapped }) }
        log('回溯战场')
        return { stopWave: true }
      }
      case 'DRAW': {
        if (position === 0 && payload.activityEmptyHand && player.hand.length) return skip()
        if (position === 0) {
          if (context.cancelDraw) return skip()
          const selected = payload.cardId ?? context.forcedCardId
          const card = typeof selected === 'string' ? player.deck.find(item => item.id === selected) : player.deck[0]
          if (typeof selected === 'string' && !card) return skip()
          if (!card) {
            const replacement = emptyDeckBardCard(effectEnv(record))
            if (replacement) {
              context.avalonWorlds = true
              return { children: [handInsertion(playerId, sourceId, replacement)] }
            }
            record.result = { emptyDeck: true }
            recordDefeat(playerId, record.id, undefined, true)
            log(names[playerId] + '需要抽牌，牌堆为空，牌手被消灭')
            break
          }
          context.logObjectCard = card.definitionId
          const insertion = handInsertion(playerId, sourceId, card, { playerId, zone: 'deck' }, 'draw')
          return { children: [payload.openingHand ? { ...insertion, payload: { ...insertion.payload, openingHand: true } } : insertion] }
        }
        if (position === 1) {
          if (context.avalonWorlds) break
          const insertion = state.history.find(item => item.parentId === record.id && item.type === 'HAND_INSERT')
          if (!insertion?.result) return skip()
          record.result = insertion.result
          if (insertion.result.destination !== 'hand') {
            log(names[playerId] + '手牌已满，销毁 1 张抽到的牌')
            return skip()
          }
          if (payload.avalonWind) {
            const drawn = player.hand.find(card => card.id === insertion.result?.cardId)
            const pack = drawn && catalog.cards[drawn.definitionId].pack
            if (drawn && pack === 'avalon') drawn.freeEnergy = true
            if (drawn && pack === 'knights') drawn.noPlayBurden = true
          }
          log(names[playerId] + '抽 1 张牌')
        }
        break
      }
      case 'HAND_INSERT': {
        if (position > 0) break
        const card = takeCard()
        if (!card) return skip()
        if (player.hand.length >= handLimitOf(player)) {
          record.result = { cardId: card.id, destination: 'destroyed' }
          log(names[playerId] + '手牌已满，置入手牌改为销毁')
          return { children: [event('CARD_DESTROY', playerId, card.id, [card.id], { card, cause: 'handLimit' })] }
        }
        player.hand.push(card)
        record.result = { cardId: card.id, originalDefinitionId: card.definitionId, destination: 'hand' }
        log(names[playerId] + '将一张牌置入手牌')
        break
      }
      case 'DECK_SHUFFLE':
        if (position > 0) break
        forgetMerlinCard(state, playerId)
        state.randomState = shuffleDeck(player.deck, state.randomState)
        log(names[playerId] + '洗牌')
        break
      case 'DECK_REORDER': {
        if (position > 0) break
        forgetMerlinCard(state, playerId)
        const remaining = new Map(player.deck.map(card => [card.id, card]))
        const ordered = (payload.order as string[]).flatMap(id => {
          const card = remaining.get(id)
          remaining.delete(id)
          return card ? [card] : []
        })
        player.deck = [...ordered, ...remaining.values()]
        log(names[playerId] + '调整了牌堆顺序')
        break
      }
      case 'DECK_INSERT': {
        if (position > 0) break
        const card = takeCard()
        if (!card) return skip()
        if (player.deck.length >= 40) {
          record.result = { cardId: card.id, destination: 'destroyed' }
          log(names[playerId] + '牌堆已满，置入牌堆改为销毁')
          return { children: [event('CARD_DESTROY', playerId, card.id, [card.id], { card, cause: 'deckLimit' })] }
        }
        const placement = payload.placement ?? 'random'
        let index = placement === 'bottom' ? player.deck.length : 0
        if (placement === 'random' && player.deck.length) {
          state.randomState = nextRandomState(state.randomState)
          index = Math.floor(state.randomState / 0x100000000 * (player.deck.length + 1))
        }
        player.deck.splice(index, 0, card)
        const from = payload.from as CardSource | undefined
        const viewers = payload.revealInsertion || from?.zone === 'discard' || from?.zone === 'removed' ? players
          : [payload.knownTo as PlayerId | undefined ?? from?.playerId ?? playerId]
        noteDeckInsertion(player, card, viewers, catalog)
        record.result = { cardId: card.id, destination: 'deck', index }
        log(names[playerId] + '将一张牌置入牌堆')
        break
      }
      case 'TRANSFORM_CARD': {
        if (position > 0) break
        const definitionId = payload.definitionId
        if (payload.image) {
          const image = player.image
          if (!image || image.card.id !== targetId || typeof definitionId !== 'string' ||
              catalog.cards[definitionId]?.type !== 'image' || image.card.definitionId === definitionId) return skip()
          const before = image.card.definitionId
          image.card = { ...image.card, definitionId, ...(payload.derived === true ? { derived: true as const } : {}) }
          record.result = { cardId: image.card.id, before, after: definitionId }
          log(names[playerId] + '的影像变为' + catalog.cards[definitionId].name)
          break
        }
        const inDeck = payload.fromDeck === true
        const pile = inDeck ? player.deck : player.hand
        const index = pile.findIndex(card => card.id === targetId)
        if (index < 0 || typeof definitionId !== 'string' || !Object.hasOwn(catalog.cards, definitionId)) return skip()
        const original = pile[index]
        if (original.definitionId === definitionId) return skip()
        forgetMerlinCard(state, playerId, original.id)
        pile[index] = { ...original, definitionId }
        if (inDeck) markDeckKnowledgeUncertain(player)
        record.result = { cardId: original.id, before: original.definitionId, after: definitionId }
        log(names[playerId] + '的' + (inDeck ? '牌堆中一张牌' : '一张手牌') + '发生变形')
        break
      }
      case 'SYSTEM_ROLL_DICE': {
        const size = dieSize(payload.dieSize)
        state.randomState = nextRandomState(state.randomState)
        const points = Math.floor(state.randomState / 0x100000000 * size) + 1
        record.settledValue = points
        record.result = { points, dieSize: size, system: true, ...(points === 6 && payload.swapOnSix === true && { swapsControl: true }) }
        log('系统掷出 ' + points + ' 点')
        break
      }
      case 'SWAP_CONTROL': {
        state.controlSwapped = !state.controlSwapped
        record.result = { controlSwapped: state.controlSwapped }
        log('双方交换牌手控制权')
        break
      }
      case 'ROLL_DICE': {
        if (position > 0 || !isLivingPlayer(state, playerId)) return skip()
        const size = dieSize(player.diceSize)
        const weights = diceWeightsFor(player, size)
        state.randomState = nextRandomState(state.randomState)
        const points = weightedDieFace(weights, state.randomState / 0x100000000)
        player.hasRolledDice = true
        if (player.battleSkin) context.logRollerSkin = player.battleSkin
        record.settledValue = points
        record.result = { points, dieSize: size }
        log(names[playerId] + '掷出 ' + points + ' 点')
        break
      }
      case 'SPEND_ENERGY': {
        const payment = payload.payment as Payment
        const cost = payment.spendEnergy ? Math.max(0, record.pendingValue!) : 0
        if (payment.spendEnergy && cost > player.energy && !context.starPenalty && !context.allowEnergyOverdraft) throw new Error('能量不足以支付调整后的费用。')
        applyPayment(player, { ...payment, cost })
        if (payment.freeAction) delete player.freeAction
        if (payment.freePlay) delete player.freePlayTurn
        record.settledValue = payment.spendEnergy ? cost : 0
        record.result = { burdenIncreased: payment.increaseBurden && payment.command !== undefined }
        if (payment.healthCost) {
          const before = player.health
          player.health -= payment.healthCost
          player.wulinPhantomPlays = (player.wulinPhantomPlays ?? 0) + 1
          record.result = { ...record.result, healthPaid: payment.healthCost, before, after: player.health }
          if (player.health <= 0) {
            const pending = state.pendingDefeats ??= {}
            if (!pending[playerId]?.forced) pending[playerId] = { eventId: record.id, healthPayment: true }
          }
          log(names[playerId] + '支付 ' + payment.healthCost + ' 点生命')
        }
        if (payment.spendEnergy) log(names[playerId] + '消耗 ' + cost + ' 点能量')
        break
      }
      case 'ENTER': {
        if (position > 0) break
        if (!unit) return skip()
        const lane = (payload.action as Extract<Action, { type: 'ENTER' }> | undefined)?.lane ?? unit.lane
        const boardSeat = state.teamBattle ? seatOfUnit(state, unit.id) : playerId
        if (unit.status !== 'NOT_DEPLOYED' || unit.lane !== lane || !boardSeat || state.players[boardSeat].slots[lane] !== unit.id) return skip()
        resetUnitStatuses(unit)
        unit.status = 'ALIVE'
        unit.sleep = 0
        unit.enteredTurn = state.turn
        if (unit.currentHealth <= 0) {
          resetStatModifiers(unit)
          unit.currentHealth = originalHealthOf(unit)
        }
        log(names[playerId] + '的' + unitName(unit) + '入场至' + laneName[lane] + '路')
        if (catalog.units[unit.definitionId].aura === 'morganaCiphers') {
          unit.healthAuraModifier = morganaArrivalAura(state, catalog, playerId, unit)
          unit.currentHealth = maxHealthOf(unit)
          if (unit.currentHealth <= 0) return { children: [emit('DEATH', [unit.id])] }
        }
        break
      }
      case 'REPLACE_UNIT': {
        const definition = catalog.units[String(payload.definitionId)]
        if (!unit || (!payload.deployReplacement && !payload.allowInactiveReplacement && !isLiving(unit)) || !definition ||
            unit.definitionId !== payload.expectedDefinitionId) return skip()
        const index = player.units.indexOf(unit)
        const replacement = createUnit(definition, unit.id, unit.order, unit.lane)
        if (unit.plugin) replacement.plugin = unit.plugin
        replacement.status = payload.deployReplacement ? 'ALIVE' : unit.status
        replacement.enteredTurn = payload.deployReplacement ? state.turn : unit.enteredTurn
        if (payload.retainAttackCount || payload.rememberGrandmasterOriginal) replacement.attacks = unit.attacks
        if (replacement.status === 'DORMANT') {
          replacement.sleep = unit.sleep
          replacement.currentHealth = 0
        }
        player.units[index] = replacement
        const hiddenPrevious = unit.status === 'NOT_DEPLOYED' && payload.allowInactiveReplacement
        record.result = { ...(!hiddenPrevious && { before: unit.definitionId }), after: definition.id, replacedUnitId: replacement.id }
        const previousName = (payload.deployReplacement || payload.allowInactiveReplacement) && unit.status === 'NOT_DEPLOYED'
          ? names[playerId] + '的' + laneName[unit.lane] + '路未公开随从' : unitName(unit)
        log(previousName + '变为' + definition.name)
        break
      }
      case 'LEAVE': {
        if (!unit || unit.status === 'NOT_DEPLOYED') return skip()
        unit.status = 'NOT_DEPLOYED'
        resetStatModifiers(unit)
        unit.currentHealth = originalHealthOf(unit)
        record.result = { status: unit.status }
        log(unitName(unit) + '退场')
        break
      }
      case 'HEALTH_AURA': {
        if (!unit) return skip()
        if (unit.infiniteHealth) {
          delete unit.healthAuraModifier
          return skip()
        }
        const previous = unit.healthAuraModifier ?? 0
        const desired = healthAura(state, catalog, playerId, unit)
        if (previous === desired) return skip()
        if (desired) unit.healthAuraModifier = desired
        else delete unit.healthAuraModifier
        if (!isLiving(unit)) break
        const before = unit.currentHealth
        // Removing bonus maximum health only trims current health above the new cap.
        const lostBonus = Math.max(0, previous - Math.max(0, desired))
        unit.currentHealth = Math.min(maxHealthOf(unit), before + desired - previous + lostBonus)
        record.result = { before, after: unit.currentHealth, modifier: desired }
        log(unitName(unit) + (previous > 0 || desired > 0 ? '的生命光环发生变化' : '受伊芙琳的光环影响'))
        if (unit.currentHealth <= 0) return { children: [emit('DEATH', [unit.id])] }
        break
      }
      case 'SWAP': {
        const action = payload.action as Extract<Action, { type: 'SWAP' }> | undefined
        if (state.teamBattle && action && 'direction' in action) {
          const pair = teamSwap(state, player, action.unitId, action.direction)
          if (!pair || !isLiving(pair.own) || isStunned(pair.own) || !canSwapUnits(pair.own, pair.adjacent)) return skip()
          const from = pair.own.lane
          state.players[pair.seat].slots[from] = pair.adjacent.id
          state.players[pair.to].slots[pair.lane] = pair.own.id
          pair.own.lane = pair.lane
          pair.adjacent.lane = from
          record.result = { swapped: [pair.own.id, pair.adjacent.id], from, to: pair.lane, ...(pair.aroundEdges && { aroundEdges: true }) }
          log(unitName(pair.own) + '和' + unitName(pair.adjacent) + '换位')
          break
        }
        if (!payload.exchangeAllies) {
          const lane = (payload.action as Extract<Action, { type: 'SWAP' }> | undefined)?.lane
          const [first, second] = payload.effectSwap
            ? targets.map(id => state.teamBattle ? findUnit(id)?.unit : player.units.find(unit => unit.id === id))
            : [lane && lane !== 'middle' ? unitAt(player, lane) : undefined, unitAt(player, 'middle')]
          if (!first || !second || first === second || locksSwap(first) || locksSwap(second) ||
              (!payload.effectSwap && !canSwapUnits(first, second))) return skip()
          const from = first.lane
          const to = second.lane
          const firstSeat = state.teamBattle ? seatOfUnit(state, first.id) : playerId
          const secondSeat = state.teamBattle ? seatOfUnit(state, second.id) : playerId
          if (!firstSeat || !secondSeat) return skip()
          if (firstSeat !== secondSeat && !(state.fullField && payload.effectSwap &&
              player.units.includes(first) && player.units.includes(second))) return skip()
          state.players[firstSeat].slots[from] = second.id
          state.players[secondSeat].slots[to] = first.id
          first.lane = to
          second.lane = from
          record.result = { swapped: [first.id, second.id], from, to }
          log(names[playerId] + '交换' + laneName[from] + '路和' + laneName[to] + '路随从')
          break
        }
        const first = findUnit(targets[0])
        const second = findUnit(targets[1])
        if (!first || !second || first.playerId === second.playerId || !isLiving(first.unit) ||
            (payload.allowInactiveOpposite !== true && !isLiving(second.unit)) ||
            first.unit.lane !== second.unit.lane || locksSwap(first.unit) || locksSwap(second.unit)) return skip()
        const fromSeat = halfOf(state, first.playerId, first.unit.id)
        const toSeat = halfOf(state, second.playerId, second.unit.id)
        const from = state.players[first.playerId]
        const to = state.players[second.playerId]
        const a = from.units.indexOf(first.unit)
        const b = to.units.indexOf(second.unit)
        state.players[fromSeat].slots[first.unit.lane] = second.unit.id
        state.players[toSeat].slots[second.unit.lane] = first.unit.id
        ;[first.unit.lane, second.unit.lane] = [second.unit.lane, first.unit.lane]
        ;[first.unit.order, second.unit.order] = [second.unit.order, first.unit.order]
        from.units[a] = second.unit
        to.units[b] = first.unit
        record.result = { swapped: [first.unit.id, second.unit.id], exchangeAllies: true, ...(state.teamBattle && { moves: [
          { id: first.unit.id, from: fromSeat, to: toSeat }, { id: second.unit.id, from: toSeat, to: fromSeat },
        ] }) }
        log(unitName(first.unit) + '和' + unitName(second.unit) + '交换阵营与槽位')
        break
      }
      case 'ATTACK': {
        if (position > 0) break
        if (!isLiving(unit) || (!payload.forced && (isStunned(unit) || unit.attackLockedTurn === state.turn))) return skip()
        if (!payload.forced) unit.attacks++
        if (context.replaced) {
          unit.lastAttackTurn = state.turn
          record.result = { attacks: unit.attacks, replaced: true }
          return skip()
        }
        const choices = attackTargets(state, playerId, unit, catalog)
        const chosen = payload.forcedTarget ? forcedAttackTarget(record)
          : choices.find(candidate => targetIdOf(candidate) === targetId) ?? randomItem(choices)
        if (!chosen) return skip()
        const defenderId = targetIdOf(chosen)
        const defender = chosen.unitId ? findUnit(defenderId)?.unit : undefined
        record.targets = [defenderId]
        unit.lastAttackTurn = state.turn
        const bonus = !unit.infiniteAttack && defender && isStunned(defender)
          ? 3 * auraSources(player, catalog, 'attackStunned').filter(source => source !== unit).length : 0
        const attack = Math.max(0, currentAttack(state, player, unit, catalog) + bonus)
        const reflect = defender && !isStunned(defender) && !unitKeyword(state, catalog, playerId, unit, 'prudent') ? currentAttack(state, state.players[chosen.playerId], defender, catalog) : 0
        record.result = { attack: attack === Infinity ? '∞' : attack, reflect: reflect === Infinity ? '∞' : reflect, attacks: unit.attacks }
        record.logSource = skillSubject(state, sourceId)
        log(unitName(unit) + '攻击' + targetName(defenderId))
        const hit = damage(sourceId, playerId, defenderId, attack, 'ATTACK_DAMAGE')
        const strikes: EventInput[] = [
          unitKeyword(state, catalog, playerId, unit, 'sweep') ? { ...hit, payload: { ...hit.payload, sweepPrimary: true } } : hit,
        ]
        if (reflect > 0) {
          strikes.push(event('RECEIVE_DAMAGE', chosen.playerId, defenderId, [sourceId], {
            ...damageValuePayload(reflect), damageSource: 'ATTACK_DAMAGE', reflection: true,
          }))
        }
        return { children: strikes }
      }
      case 'DEAL_DAMAGE': {
        if (position > 0) {
          record.settledValue = damageOutcomesOf(state, record)[0]?.lifeLost ?? 0
          break
        }
        return { children: [emit('RECEIVE_DAMAGE', targets, { ...payload, amount: record.pendingValue })] }
      }
      case 'RECEIVE_DAMAGE': {
        if (position > 0) break
        const infinite = hasInfiniteDamage(record)
        const amount = record.pendingValue!
        if (context.replaced || !(amount > 0)) return skip()
        let before: number
        let savedByTough = false
        if (targetPlayer) {
          before = targetPlayer.health
          savedByTough = before > 0 && (infinite || amount >= before) && !!targetPlayer.tough
          targetPlayer.health = savedByTough ? 1 : infinite ? 0 : before - amount
          if (savedByTough) {
            delete targetPlayer.tough
            record.result = { tough: true }
          }
        } else if (isLiving(target)) {
          before = target.currentHealth
          const owner = findUnit(target.id)!.playerId
          if (target.plugin) {
            if (target.plugin.durability !== null && auraOf(catalog, target) !== 'morganPlugins') {
              record.context.wulinDamagePlugin = target.plugin.card.id
            }
            if (target.plugin.card.definitionId === 'potato-18') record.context.voodooPlugin = target.plugin.card
          }
          const tough = (infinite || (!target.infiniteHealth && amount >= before)) && unitKeyword(state, catalog, owner, target, 'tough')
          target.currentHealth = tough ? 1 : infinite ? 0 : target.infiniteHealth ? before : before - amount
          if (tough) {
            savedByTough = true
            delete target.tough
            record.result = { tough: true }
          }
        } else return skip()
        const after = targetPlayer?.health ?? target!.currentHealth
        const damagedOwner = targetPlayer?.id ?? findUnit(targetId)!.playerId
        record.context.damagedOwner = damagedOwner
        record.result = { ...record.result, before, after }
        record.settledValue = before - after
        consumeChain(record, damagedOwner, targetPlayer ?? target!)
        if (target && payload.sweepPrimary && record.settledValue > 0) {
          record.context.sweepImpact = { owner: halfOf(state, damagedOwner, target.id), lane: target.lane } satisfies SweepImpact
        }
        record.damageOutcome = {
          eventId: record.id, sourceId, targetId, amount, damageSource: payload.damageSource as DamageSource | undefined,
          healthBefore: before, healthAfterDamage: after,
          lifeLost: record.settledValue, reflected: !!payload.reflection, savedByTough,
          ...(infinite && { infinite: true }),
          ...(target?.infiniteHealth && { infiniteHealth: true }),
        }
        record.logSource = skillSubject(state, sourceId)
        const damageSubject = skillSubject(state, targetId)
        if (damageSubject) record.logSubjects = [damageSubject]
        if (targetPlayer && before > 0 && after <= 0 && unit) record.context.sourceUnitDefinitionId = unit.definitionId
        log(targetName(targetId) + '受到 ' + (infinite ? '∞' : amount) + ' 点伤害')
        const attacker = findUnit(sourceId)
        const keen = payload.damageSource === 'ATTACK_DAMAGE' && !payload.reflection && !payload.chainTrail &&
          attacker && unitKeyword(state, catalog, attacker.playerId, attacker.unit, 'keen') && record.settledValue > 0
        if (!targetPlayer && (after <= 0 || keen)) {
          record.context.deathStarted = true
          if (payload.unlockSagittariusArtOnKill && before >= originalHealthOf(target!)) context.unlockSagittariusArtOnKill = true
          const owner = findUnit(target!.id)!.playerId
          return { children: [event('DEATH', owner, target!.id, [target!.id], { damageEventId: record.id, destroy: !!keen })] }
        }
        if (target && payload.damageSource === 'ATTACK_DAMAGE' && !payload.reflection && !payload.chainTrail && record.settledValue > 0 &&
          auraOf(catalog, findUnit(sourceId)?.unit) === 'heavyStrike') {
          return { children: [event('ADD_STUN', findUnit(targetId)!.playerId, sourceId, [targetId], { minimum: 3 })] }
        }
        break
      }
      case 'ADD_STUN': {
        if (!isLiving(target)) return skip()
        const stun = Math.max(target.stun + Number(payload.add ?? 0), Number(payload.minimum ?? 0))
        if (stun === target.stun) return skip()
        target.stun = stun
        const origin = effectOrigin(record)
        if (origin) (target.effectOrigins ??= {}).stun = origin
        log(unitName(target) + '眩晕至 ' + target.stun + ' 层')
        break
      }
      case 'LOSE_HEALTH': {
        if (position > 0) break
        if (!isLiving(target)) return skip()
        const infinite = payload.amount === 'infinite' || payload.infiniteDamage === true
        if (target.infiniteHealth && !infinite) return skip()
        const before = target.currentHealth
        target.currentHealth = infinite ? 0 : before - Number(payload.amount)
        record.settledValue = before - target.currentHealth
        record.result = { before, after: target.currentHealth }
        log(unitName(target) + '失去 ' + (infinite && target.infiniteHealth ? '∞' : record.settledValue) + ' 点生命')
        if (target.currentHealth <= 0) {
          return { children: [event('DEATH', findUnit(target.id)!.playerId, target.id, [target.id])] }
        }
        break
      }
      case 'SET_LOST_HEALTH': {
        if (position > 0) break
        const amount = payload.amount
        if (!isLiving(target) || target.infiniteHealth || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) return skip()
        const maximum = maxHealthOf(target)
        const before = target.currentHealth
        target.currentHealth = maximum - amount
        record.settledValue = before - target.currentHealth
        record.result = { before, after: target.currentHealth, requestedLostHealth: amount, lostHealth: maximum - target.currentHealth }
        log(unitName(target) + '的已损失生命按 ' + amount + ' 点设定，当前生命为 ' + target.currentHealth)
        if (target.currentHealth <= 0) {
          return { children: [event('DEATH', findUnit(target.id)!.playerId, target.id, [target.id])] }
        }
        break
      }
      case 'DAMAGE_GUARD': {
        const observed = observedEvent(record)
        const before = observed?.pendingValue ?? 0
        if (!observed || observed.stage !== 'numeric' || before <= 0) return skip()
        if (targetPlayer?.damageImmune) {
          observed.pendingValue = 0
        } else if (payload.seatGuard && targetPlayer && guardsLowHealth(targetPlayer, catalog, unit)) {
          observed.pendingValue = 0
          log(names[playerId] + '受到迈德战士保护')
        } else if ((targetPlayer ?? unit)?.block) {
          if (targetPlayer) delete targetPlayer.block
          else if (unit) {
            delete unit.block
            if (unit.effectOrigins) delete unit.effectOrigins.block
          }
          observed.pendingValue = 0
        } else if (unit && !hasInfiniteDamage(observed) && hasActiveCunning(state, catalog, playerId, unit)) {
          observed.pendingValue = Math.min(1, before)
          if (before > observed.pendingValue) observed.context.cunningReduced = true
        }
        recordTrace(state, observed, 'value', { sourceId, before, after: observed.pendingValue })
        break
      }
      case 'HEAL': {
        const amount = record.pendingValue!
        if (context.replaced || !(amount > 0)) return skip()
        const before = targetPlayer?.health ?? target?.currentHealth ?? 0
        if (isLiving(target)) {
          target.currentHealth = Math.min(maxHealthOf(target), target.currentHealth + amount)
          if (auraOf(catalog, target) === 'retainHealthRecord') retainHealthGain(target)
        }
        else if (targetPlayer) targetPlayer.health = Math.min(targetPlayer.maxHealth, targetPlayer.health + amount)
        else return skip()
        const after = targetPlayer?.health ?? target!.currentHealth
        const healedOwner = targetPlayer?.id ?? findUnit(targetId)!.playerId
        record.context.healedOwner = healedOwner
        record.result = { before, after }
        record.settledValue = after - before
        consumeChain(record, healedOwner, targetPlayer ?? target!)
        log(targetName(targetId) + '获得治疗 ' + amount)
        break
      }
      case 'PLAYER_DEATH':
        if (payload.destroyPlayer) player.health = 0
        if (player.health > 0) return skip()
        if (unit) record.context.sourceUnitDefinitionId = unit.definitionId
        log(names[playerId] + '进入濒死')
        break
      case 'DEATH':
        if (position > 0) break
        if (!unit || unit.status !== 'ALIVE' || (unit.currentHealth > 0 && !payload.destroy)) return skip()
        record.context.wasSilenced = isSilenced(unit)
        context.deathDefinitionId = unit.definitionId
        if (unit.plugin) context.deathPluginId = unit.plugin.card.id
        unit.currentHealth = Math.min(0, unit.currentHealth)
        unit.status = 'DORMANT'
        unit.sleep = unit.baseSleep
        record.result = { status: unit.status, sleep: unit.sleep }
        if (payload.damageEventId === record.parentId) {
          const impact = confirmDamageKill(state, payload.damageEventId, unit.id, record.id)
          if (impact?.context.unlockSagittariusArtOnKill && impact.damageOutcome?.kill?.cause === 'lethalDamage') {
            const archer = findUnit(impact.sourceId)?.unit
            if (archer?.definitionId === 'constellations-sheshouzuo') archer.sagittariusArtUnlocked = true
          }
        }
        log(unitName(unit) + '阵亡，原位休眠 ' + unit.sleep + ' 层')
        break
      case 'REMOVE_SLEEP':
        if (position > 0) break
        if (!unit || unit.status !== 'DORMANT' || unit.sleep < 1) return skip()
        record.settledValue = Math.min(unit.sleep, Math.max(0, record.pendingValue!))
        const before = unit.sleep
        unit.sleep -= record.settledValue
        record.result = { unitId: unit.id, before, after: unit.sleep }
        const parent = state.history.find(item => item.id === record.parentId)
        const reason = parent?.type === 'TURN_START' ? '回合开始'
          : parent && isSkillEvent(parent.type) ? '随从技能' : ''
        log(unitName(unit) + '休眠剩余 ' + unit.sleep + ' 层（' + (reason ? reason + '，' : '') + before + ' → ' + unit.sleep + '）')
        if (!unit.sleep) return { children: [emit('WAKE', [unit.id], { early: payload.early === true })] }
        break
      case 'ADD_SLEEP':
        if (position > 0 || !unit || unit.status !== 'DORMANT' || (payload.onlyAt !== undefined && unit.sleep !== payload.onlyAt)) return skip()
        record.settledValue = Math.max(0, record.pendingValue ?? 1)
        unit.sleep += record.settledValue
        log(unitName(unit) + '休眠增加到 ' + unit.sleep + ' 层')
        break
      case 'REMOVE_STUN':
        if (!unit || unit.stun < 1) return skip()
        record.settledValue = Math.min(unit.stun, Math.max(0, record.pendingValue!))
        unit.stun -= record.settledValue
        if (!unit.stun && unit.effectOrigins) delete unit.effectOrigins.stun
        log(unitName(unit) + '眩晕剩余 ' + unit.stun + ' 层')
        break
      case 'WAKE':
        if (position > 0) break
        if (!canWake(unit, payload)) return skip()
        const remainingSleep = unit.sleep
        resetStatModifiers(unit)
        unit.status = 'ALIVE'
        unit.sleep = 0
        unit.attacks = 0
        if (catalog.units[unit.definitionId].aura === 'morganaCiphers') {
          unit.healthAuraModifier = morganaArrivalAura(state, catalog, playerId, unit)
        }
        unit.currentHealth = maxHealthOf(unit)
        record.result = { status: unit.status, health: unit.currentHealth, unitId: unit.id, remainingSleep }
        const reduction = state.history.find(item => item.id === record.parentId && item.type === 'REMOVE_SLEEP' && item.sourceId === unit.id)
        if (reduction) reduction.result = { ...reduction.result, wakeEventId: record.id }
        log(unitName(unit) + (payload.early || remainingSleep > 0 ? '提前唤醒' : '自动唤醒'))
        if (unit.currentHealth <= 0 && catalog.units[unit.definitionId].aura === 'morganaCiphers') {
          return { children: [emit('DEATH', [unit.id])] }
        }
        if (context.afterWakeEffects) {
          const children = context.afterWakeEffects as EventInput[]
          delete context.afterWakeEffects
          return { children }
        }
        break
      case 'PLAY_CARD': {
        if (position === 0) {
          const card = player.hand.find(item => item.id === sourceId)
          if (!card || player.image?.card.definitionId === 'wulin-18') return skip()
          const def = catalog.cards[card.definitionId]
          record.result = { cardId: card.id, cardType: def.type }
          record.logCard = { definitionId: card.definitionId, action: 'play' }
          context.card = card
          const interception = context.wulinInterceptBy as PlayerId | undefined
          if (interception) {
            log(names[playerId] + '的' + def.name + '被武德充沛夺走')
            return { children: [handInsertion(interception, sourceId, card, { playerId, zone: 'hand' })] }
          }
          if (context.returnPlayedCardToDeck) {
            log(names[playerId] + '的' + def.name + '被洗礼无效')
            const insert = def.type === 'cipher' ? deckInsertion : publicDeckInsertion
            return { children: [insert(playerId, sourceId, card, 'top', { playerId, zone: 'hand' })] }
          }
          context.discard = !!context.replacedPlay || def.type === 'audio'
          context.invalidTarget = def.targetRules !== 'none' && !cardTargets(state, playerId, def.targetRules, catalog)
            .some(candidate => targetIdOf(candidate) === targetId)
          log(context.avalonNullified ? names[playerId] + '的' + def.name + '被梅林无效'
            : context.replacedPlay ? names[playerId] + '的' + def.name + '被加荷里斯替换'
            : names[playerId] + '使用' + (def.type === 'cipher' ? '了一张密文' : def.name) +
              (context.invalidTarget ? '，目标已失效' : ''))
          if (!context.discard) {
            context.placingPlay = true
            if (def.type === 'plugin') return context.invalidTarget ? skip() :
              { children: [emit('PLACE_PLUGIN', targets, { card, fromHand: true })] }
            return { children: [emit(def.type === 'image' ? 'PLACE_IMAGE' : 'PLACE_CIPHER', [card.id], { card, fromHand: true })] }
          }
          context.stagedPlay = true
          return { children: [emit('CARD_STAGE', [card.id], { card, fromHand: true })] }
        }
        if (context.returnPlayedCardToDeck || context.wulinInterceptBy) break
        if (context.placingPlay) {
          const placed = state.history.find(item => item.parentId === record.id &&
            (item.result?.destination === 'image' || item.result?.destination === 'cipher' || item.result?.destination === 'plugin'))
          if (!placed) return skip()
          if (position === 1 && playerId === state.active && isAvalonOrKnight(catalog.cards[(context.card as Card).definitionId])) {
            player.avalonOrKnightsPlayedTurn = state.turn
          }
          break
        }
        if (position === 1 && context.stagedPlay) {
          const staged = state.history.find(item => item.parentId === record.id && item.type === 'CARD_STAGE' && item.status === 'resolved')
          const card = staged?.context.card as Card | undefined
          if (!card) return skip()
          context.card = card
          const def = catalog.cards[card.definitionId]
          if (context.replacedPlay || context.invalidTarget) return {}
          if (def.targetRules !== 'none' && !cardTargets(state, playerId, def.targetRules, catalog)
            .some(candidate => targetIdOf(candidate) === targetId)) {
            context.invalidTarget = true
            return {}
          }
          const payment = state.history.find(item => item.id === payload.paymentEventId)
          if (playerId === state.active && isAvalonOrKnight(def)) player.avalonOrKnightsPlayedTurn = state.turn
          return { children: [emit('CARD_EFFECT', targets, { effects: def.effects, paidEnergy: payment?.settledValue, card })] }
        }
        if (position !== (context.stagedPlay ? 2 : 1)) break
        const card = context.card as Card
        if (context.discard) {
          if (context.destroyedByEffect) break
          if (claimsPlayedCard(effectEnv(record), record) && !context.replacedPlay ||
            player.image && catalog.cards[player.image.card.definitionId].discardUsedAudio &&
              catalog.cards[card.definitionId].type === 'audio') {
            context.deferredDiscard = true
            break
          }
          return { children: [emit('DISCARD_INSERT', [card.id], { card })] }
        }
        if (!context.stagedPlay && catalog.cards[card.definitionId].type === 'image') {
          return { children: [emit('PLACE_IMAGE', [card.id], { card })] }
        }
        break
      }
      case 'CIPHER_WINDOW': {
        if (playerId === state.active || context.chosenCipher === false) return
        const observed = observedEvent(record)
        const stage = observed?.stage
        if (!observed || !stage || stage === 'resolve' || stage !== payload.stage || observed.status === 'skipped' ||
            (observed.type === 'PLAYER_DEATH' && state.players[observed.playerId].health > 0) ||
            (observed.type === 'RECEIVE_DAMAGE' && observed.context.replaced)) return
        const tried = (context.triedCiphers ??= []) as string[]
        const candidates = payload.candidates as string[]
        const opponents = (payload.opponents as PlayerId[] | undefined) ?? [playerId]
        const options = opponents.flatMap(seat => state.players[seat].ciphers.flatMap(card => {
          if (!candidates.includes(card.id) || tried.includes(card.id) || cipherPromptMuted(seat, card.id)) return []
          const effects = cipherEffects(card, observed, seat, stage)
          return effects.length ? [{ seat, id: card.id, kind: 'card' as const, card, effects }] : []
        }))
        const selected = context.chosenCipher
        delete context.chosenCipher
        if (typeof selected === 'string') {
          tried.push(selected)
          const option = options.find(item => item.id === selected)
          if (option) return { repeat: true, children: [event('CIPHER_TRIGGER', option.seat, selected, [], {
            observedEventId: observed.id, effects: option.effects,
          })] }
        }
        if (!options.length) return
        const offers: Partial<Record<PlayerId, PendingView>> = {}
        for (const seat of opponents) {
          const own = options.filter(option => option.seat === seat).map(({ seat: _seat, ...option }) => option)
          if (own.length) offers[seat] = createView({
            owner: seat, mode: 'cipher', title: own.length === 1 ? '是否发动这张密文？' : '选择要发动的密文',
            options: [...own, { id: declineCipherOption, kind: 'text', label: '放弃发动', action: 'cancel' }],
            continuation: { kind: 'none' },
          }, record.id)
        }
        state.pendingChoice = Object.values(offers)[0]
        if (state.fullField) state.cipherOffers = offers
        return { repeat: true }
      }
      case 'CIPHER_TRIGGER': {
        const activation = payload.optional ? 1 : 0
        if (position === activation + 1 && context.stagingCipher) {
          const staged = state.history.find(item => item.parentId === record.id && item.type === 'CARD_STAGE' && item.status === 'resolved')
          const card = staged?.context.card as Card | undefined
          if (!card) return skip()
          return { children: [emit('CARD_EFFECT', [], {
            observedEventId: payload.observedEventId, effects: payload.effects, discardAfter: card,
          })] }
        }
        if (position > activation) break
        const index = player.ciphers.findIndex(card => card.id === sourceId)
        if (index < 0) return skip()
        if (state.fullField && teamOf(playerId) === teamOf(state.active)) return skip()
        if (playerId === state.active && !catalog.cards[player.ciphers[index].definitionId].cipherOnOwnTurn) return skip()
        if (payload.optional && position === 0) {
          if (cipherPromptMuted(playerId, sourceId)) return skip()
          const card = player.ciphers[index]
          const observed = observedEvent(record)
          const stage = observed?.stage
          if (observed && stage && stage !== 'resolve' && !catalog.cards[card.definitionId].triggers.some(trigger =>
            matches(trigger, observed, playerId, stage))) return skip()
          state.pendingChoice = createView({
            owner: playerId, mode: 'cipher', title: '是否发动这张密文？',
            options: [
              { id: card.id, kind: 'card', card },
              { id: declineCipherOption, kind: 'text', label: '放弃发动', action: 'cancel' },
            ], continuation: { kind: 'none' },
          }, record.id)
          return {}
        }
        if (payload.optional && !context.accepted) return skip()
        const card = player.ciphers[index]
        context.stagingCipher = true
        record.logCard = { definitionId: card.definitionId, action: 'release' }
        log(names[playerId] + '公开并触发' + catalog.cards[card.definitionId].name)
        return { children: [emit('CARD_STAGE', [card.id], { card, fromCipher: true })] }
      }
      case 'IMAGE_DECAY':
        if (position > 0) break
        if (!player.image || player.image.card.id !== targetId) return skip()
        context.logObjectCard = player.image.card.definitionId
        record.settledValue = Math.min(player.image.durability, Math.max(0, record.pendingValue!))
        player.image.durability -= record.settledValue
        log(names[playerId] + '的影像剩余 ' + player.image.durability + ' 耐久')
        break
      case 'IMAGE_DESTROY': {
        if (position > 0) break
        if (!player.image || player.image.card.id !== targetId) return skip()
        const card = player.image.card
        context.destroyedImage = card
        player.image = null
        record.result = { cardId: card.id, destination: 'resolution' }
        log(names[playerId] + '的影像「' + catalog.cards[card.definitionId].name + '」被摧毁')
        break
      }
      case 'CIPHER_DESTROY': {
        if (position > 0) break
        const index = player.ciphers.findIndex(card => card.id === targetId)
        if (index < 0) return skip()
        const [card] = player.ciphers.splice(index, 1)
        if (player.mutedCipherIds) {
          player.mutedCipherIds = player.mutedCipherIds.filter(id => id !== card.id)
          if (!player.mutedCipherIds.length) delete player.mutedCipherIds
        }
        context.destroyedCipher = card
        record.result = { cardId: card.id, destination: 'resolution' }
        log(names[playerId] + '的密文「' + catalog.cards[card.definitionId].name + '」被摧毁')
        break
      }
      case 'PLACE_PLUGIN': {
        const wearer = findUnit(targetId)
        const candidate = getCard(false)
        const definition = candidate && catalog.cards[candidate.definitionId]
        if (!wearer || !isLiving(target) || definition?.type !== 'plugin' ||
            !cardTargets(state, playerId, definition.targetRules, catalog).some(choice => choice.unitId === target.id)) return skip()
        const previous = target.plugin?.card
        if (previous) return position > 0 ? skip() : { children: [
          event('PLUGIN_DESTROY', wearer.playerId, sourceId, [target.id], { pluginId: previous.id }),
        ] }
        const card = takeCard()!
        const durability = definition.durability === null ? null : card.pluginDurability ?? definition.durability!
        target.plugin = { card, durability, maxDurability: durability }
        record.result = { cardId: card.id, destination: 'plugin', unitId: target.id }
        log(unitName(target) + '装备了' + catalog.cards[card.definitionId].name)
        break
      }
      case 'PLUGIN_DECAY': {
        if (position > 0) break
        const plugin = target?.plugin
        if (!target || !plugin || plugin.durability === null || plugin.card.id !== payload.pluginId) return skip()
        context.logObjectCard = plugin.card.definitionId
        const worn = Math.min(plugin.durability, Math.max(0, Number(payload.amount ?? 0)))
        plugin.durability -= worn
        record.settledValue = worn
        log(catalog.cards[plugin.card.definitionId].name + '剩余 ' + plugin.durability + ' 耐久')
        if (plugin.durability <= 0) return { children: [emit('PLUGIN_DESTROY', [target.id], { pluginId: plugin.card.id })] }
        break
      }
      case 'PLUGIN_DESTROY': {
        if (position > 0) break
        if (!target?.plugin || target.plugin.card.id !== payload.pluginId) return skip()
        const { card } = target.plugin
        context.destroyedPlugin = card
        delete target.plugin
        record.result = { cardId: card.id, destination: 'resolution' }
        log(catalog.cards[card.definitionId].name + '被摧毁')
        break
      }
      case 'PLUGIN_TRANSFER': {
        const from = findUnit(String(payload.fromUnitId))
        if (position > 0 || !from?.unit.plugin || !isLiving(target) || target.plugin || from.playerId !== playerId ||
            findUnit(target.id)?.playerId !== playerId) return skip()
        target.plugin = from.unit.plugin
        delete from.unit.plugin
        context.logObjectCard = target.plugin.card.definitionId
        log(catalog.cards[target.plugin.card.definitionId].name + '转给' + unitName(target))
        break
      }
      case 'PLACE_IMAGE': case 'PLACE_CIPHER': {
        const candidate = getCard(false)
        if (!candidate) return skip()
        const definition = catalog.cards[candidate.definitionId]
        if (type === 'PLACE_CIPHER') {
          if (position > 0) return skip() // The forced attempt disposed of the card without setting it.
          if (player.ciphers.length >= 4 || player.ciphers.some(placed => catalog.cards[placed.definitionId].name === definition.name)) {
            return payload.force ? { children: [emit('CARD_DESTROY', [candidate.id], { ...payload, card: candidate })] } : skip()
          }
          const card = takeCard()!
          player.ciphers.push(card)
          record.result = { cardId: card.id, destination: 'cipher' }
          log(names[playerId] + '置了一张密文于场上')
          break
        }
        if (player.image) {
          if (player.image.card.id === candidate.id) return skip()
          return { children: [emit('IMAGE_DESTROY', [player.image.card.id])] }
        }
        const card = takeCard()!
        player.image = { card, durability: definition.durability! *
          (state.activityRule === 'imageDurability' && (payload.fromHand || (payload.from as CardSource | undefined)?.zone === 'hand') ? 2 : 1) }
        record.result = { cardId: card.id, destination: 'image' }
        log(names[playerId] + '将' + definition.name + '置于场上')
        break
      }
      case 'DISCARD': {
        const card = payload.card as Card | undefined
        if (!card) return skip()
        if (position === 0) {
          const present = getCard(false)
          if (!present) return skip()
          context.logObjectCard = present.definitionId
          log(catalog.cards[present.definitionId].name + '被弃置')
          return { children: [emit('DISCARD_INSERT', [card.id], { ...payload, formalDiscard: true })] }
        }
        if (position === 1) {
          const insertion = state.history.find(item => item.parentId === record.id && item.type === 'DISCARD_INSERT')
          if (insertion?.status !== 'resolved') return record.result ? undefined : skip()
          record.result = insertion.result
        }
        break
      }
      case 'CARD_STAGE': {
        if (position > 0) break
        const card = takeCard()
        if (!card) return skip()
        context.card = card
        record.result = { cardId: card.id, destination: 'resolution' }
        log(names[playerId] + '将一张牌移入结算区')
        break
      }
      case 'DISCARD_INSERT': case 'CARD_DESTROY': case 'CARD_REMOVE': {
        if (position > 0) break
        const card = takeCard()
        if (!card) return skip()
        if (type === 'CARD_REMOVE') {
          const owner = payload.unowned ? undefined : playerId
          state.removedCards.push(owner ? { card, owner } : { card })
          record.result = { cardId: card.id, destination: 'removed' }
          log(catalog.cards[card.definitionId].name + '被移出对局')
          break
        }
        const destination = type === 'CARD_DESTROY' ? 'destroyed' : 'discard'
        player[destination].push(card)
        record.result = { cardId: card.id, destination }
        const outcome = destination === 'discard' ? '被置入弃牌堆'
          : payload.cause === 'handLimit' ? '因手牌已满被销毁'
            : payload.cause === 'deckLimit' ? '因牌堆已满被销毁'
              : payload.cause === 'phantomExpired' ? '在回合结束后因幻影消散被销毁' : '被销毁'
        log(catalog.cards[card.definitionId].name + outcome)
        if (type === 'DISCARD_INSERT' && isDerivedCard(card)) {
          return { children: [event('CARD_DESTROY', playerId, card.id, [card.id], { card, fromDiscard: true })] }
        }
        break
      }
      case 'CARD_EFFECT': {
        if (payload.crystalBallChoice) {
          if (position > 0) break
          if (state.pendingDefeats || state.crystalBallRecords?.[playerId]?.sourceId !== sourceId) return skip()
          state.pendingChoice = createView({ owner: playerId, title: '回溯战场',
            options: crystalBallOptions.map(({ file: _file, ...option }) => option),
            continuation: { kind: 'avalonChoice', choice: 'crystalBall' },
          }, record.id)
          break
        }
        if (payload.avalonDuel) {
          if (position >= 6) break
          const attacker = findUnit(targets[position % 2])
          const defender = findUnit(targets[1 - position % 2])
          // Each child finishes, including its reactions, before the next strike is created.
          if (!attacker || !defender || !isLiving(attacker.unit) || !isLiving(defender.unit)) break
          return { children: [event('ATTACK', attacker.playerId, attacker.unit.id, [defender.unit.id], {
            forced: true, forcedTarget: defender.unit.id, allowFriendly: true,
          })] }
        }
        if (typeof payload.wulinPractice === 'number') {
          const amount = payload.wulinPractice
          const targetOwner = payload.targetOwner as PlayerId
          if (position === 0) return isLiving(target)
            ? { children: [damage(sourceId, playerId, targetId, amount, 'CARD_DAMAGE')] } : skip()
          if (position === 1) return { children: [deckInsertion(targetOwner, sourceId, {
            id: 'generated-card-' + record.id + '-0', definitionId: 'wulin-10', derived: true,
          })] }
          if (position === 2 && isLiving(target)) return { children: [event('HEAL', playerId, playerId, [targetId], { amount: 2 * amount })] }
          break
        }
        if (payload.wulinNunchucks) {
          if (position === 0) return { children: [damage(sourceId, playerId, targetId, 1 + cardDamageBonus(state, playerId, catalog), 'CARD_DAMAGE')] }
          if (position === 1 && isLiving(unit)) unit.block = true
          break
        }
        if (typeof payload.wulinArmorRoll === 'string') {
          const plugin = unit?.plugin
          if (!isLiving(unit) || !plugin || plugin.card.id !== payload.wulinArmorRoll) return skip()
          const uses = plugin.guardUses?.turn === state.turn ? plugin.guardUses : { turn: state.turn, count: 0 }
          const enhanced = plugin.card.definitionId === 'wulin-17.1'
          if (position === 0) {
            if (uses.count >= 2) return skip()
            plugin.guardUses = uses
            if (!enhanced) uses.count++
            return { children: [emit('ROLL_DICE', [unit.id])] }
          }
          const roll = state.history.find(item => item.parentId === record.id && item.type === 'ROLL_DICE')
          if (position === 1 && (roll?.settledValue ?? 0) >= 4) {
            unit.block = true
            if (enhanced) uses.count++
          }
          break
        }
        if (payload.activityCopies) {
          if (position > 0) break
          const pool = [...player.deck]
          const options: ViewOption[] = []
          while (pool.length && options.length < 3) {
            const card = randomItem(pool)!
            pool.splice(pool.indexOf(card), 1)
            options.push({ id: card.id, kind: 'card', card })
          }
          if (!options.length) return skip()
          state.pendingChoice = createView({ owner: playerId, title: '查看牌堆，选一张复制三份',
            options, continuation: { kind: 'activityCopy' } }, record.id)
          break
        }
        if (payload.activitySleep) {
          if (position > 0) break
          for (const unit of player.units) {
            unit.baseSleep = 1
            if (unit.status === 'DORMANT') unit.sleep = 1
          }
          record.targets = player.units.map(unit => unit.id)
          log(names[playerId] + '累计销毁二十张牌，己方随从休眠设为 1')
          break
        }
        if (payload.releasedCard) {
          const released = payload.releasedCard as Card
          const definition = catalog.cards[released.definitionId]
          if (position === 0) {
            record.logCard = { definitionId: released.definitionId, action: 'release' }
            if (definition.targetRules !== 'none') {
              const legal = cardTargets(state, playerId, definition.targetRules, catalog)
              const allies = legal.filter(candidate => candidate.playerId === playerId)
              const preferred = legal.find(candidate => targetIdOf(candidate) === (payload.fixedTarget ?? payload.preferredTarget))
              const selected = preferred ?? (!payload.fixedTarget ? randomItem(!payload.randomAnyTarget && allies.length ? allies : legal) : undefined)
              if (!selected) return skip()
              record.targets = [targetIdOf(selected)]
            }
            log(definition.type === 'cipher' ? names[playerId] + '布置了一张密文' : definition.name + '被释放')
            if (definition.type !== 'audio') {
              const card = payload.copyOnPlace ? { ...released, id: 'generated-card-' + record.id, derived: true } : released
              if (definition.type === 'plugin') return { children: [emit('PLACE_PLUGIN', record.targets, { card })] }
              return { children: [emit(definition.type === 'image' ? 'PLACE_IMAGE' : 'PLACE_CIPHER', [card.id], { card })] }
            }
            return {}
          }
          return execute(definition.effects)
        }
        if (payload.viewedCard || payload.drawnCard || payload.discardedCard) {
          if (position === 0) {
            const card = (payload.viewedCard ?? payload.drawnCard ?? payload.discardedCard) as Card
            log(catalog.cards[card.definitionId].name + (payload.drawnCard ? '抽到后释放' : payload.discardedCard ? '弃置后释放' : '查看后释放'))
            return {}
          }
          return execute(payload.effects as readonly Effect[])
        }
        if (payload.starPenalty) {
          const receipt = observedEvent(record)
          if (!receipt || receipt.stage !== 'numeric' || !receipt.pendingValue) return skip()
          const before = receipt.pendingValue
          receipt.context.starPenalty = true
          receipt.pendingValue = before + 1
          const command = payload.starPenalty as Command
          player.burden[command] = Math.min(player.burden[command] + 1, player.burdenLimit ?? Infinity)
          player.starPenaltyActive = true
          recordTrace(state, receipt, 'value', { sourceId, before, after: receipt.pendingValue })
          log(names[playerId] + '触发星罚')
          break
        }
        if (payload.continuation) {
          const { cause, condition, followUp } = payload.continuation as { cause: EventInput; condition: OutcomeCondition; followUp: Effect }
          if (position === 0) return { children: [cause] }
          const finished = state.history.find(item => item.parentId === record.id && item.type === cause.type)
          if (finished && matchesEventOutcome(state, catalog, finished, condition)) return execute([followUp])
          break
        }
        if (payload.exactKillDamage !== undefined) {
          if (position === 0) return { children: [event('RECEIVE_DAMAGE', playerId, playerId, targets,
            { amount: payload.exactKillDamage, damageSource: 'CARD_DAMAGE' })] }
          const impact = state.history.find(item => item.parentId === record.id && item.type === 'RECEIVE_DAMAGE')
          if (position === 1 && damageOutcomeOf(state, impact)?.kill?.exact) {
            return { children: [emit('CARD_EFFECT', [], { effects: [{ handler: 'star', star: 'emberReward' }] })] }
          }
          break
        }
        if (payload.insertGenerated) {
          if (position > 0) break
          return { children: [deckInsertion(playerId, sourceId, payload.insertGenerated as Card)] }
        }
        if (payload.addToHand) {
          if (position > 0) break
          return { children: [handInsertion(playerId, sourceId, payload.addToHand as Card)] }
        }
        if (payload.batch) {
          if (position === 0) return { children: payload.batch as EventInput[] }
          break
        }
        if (payload.deckRelease) {
          const card = payload.deckRelease as Card
          if (position === 0) return { children: [event('CARD_DESTROY', playerId, card.id, [card.id], { card, fromDeck: true })] }
          if (position === 1 && state.history.some(item => item.parentId === record.id && item.type === 'CARD_DESTROY' &&
            item.result?.cardId === card.id && item.status === 'resolved')) {
            return { children: [event('CARD_EFFECT', playerId, card.id, [], { releasedCard: card })] }
          }
          break
        }
        if (position === 0 && payload.imageId && player.image?.card.id !== payload.imageId) return skip()
        if (payload.choice) {
          const { continuation } = payload.choice as PendingView
          const option = payload.option as ViewOption
          if (position > 0) return option.effects && execute(option.effects)
          if (continuation.kind === 'knightChoice') {
            return { children: resolveKnightChoice(effectEnv(record), payload.choice as PendingView, option) }
          }
          if (continuation.kind === 'avalonChoice') {
            const child = resolveAvalonChoice(effectEnv(record), continuation.choice, option)
            return child ? { children: [child] } : {}
          }
          if (continuation.kind === 'phantomizeViewed' && option.kind === 'card') {
            const hand = state.players[continuation.playerId].hand
            const index = hand.findIndex(card => card.id === option.card.id && !card.phantom)
            if (index >= 0) hand[index] = { ...hand[index], phantom: true }
          }
          if (continuation.kind === 'wulinChoice') {
            const child = resolveWulinChoice(effectEnv(record), continuation, option)
            return child ? { children: [child] } : {}
          }
          if (continuation.kind === 'capitalChoice') {
            return { children: resolveCapitalChoice(effectEnv(record), continuation.plan, option) }
          }
          if (continuation.kind === 'starChoice') {
            return { children: resolveStarChoice(effectEnv(record), payload.choice as PendingView, option) }
          }
          if (continuation.kind === 'replaceUnit' && option.kind === 'unit') {
            const target = findUnit(continuation.targetId)
            const definition = catalog.units[option.definitionId]
            if (!target || !definition) return skip()
            const { unit: previous } = target
            const units = state.players[target.playerId].units
            const replacement = createUnit(definition, previous.id, previous.order, previous.lane)
            if (previous.plugin) replacement.plugin = previous.plugin
            replacement.baseSleep = Math.max(0, previous.baseSleep - 1)
            units[units.indexOf(previous)] = replacement
            record.result = { before: previous.definitionId, after: definition.id, replacedUnitId: replacement.id }
            log(unitName(previous) + '被替换为' + definition.name)
          }
          if (continuation.kind === 'copyUnit' && option.kind === 'unit' && option.unitId) {
            const index = player.units.findIndex(unit => unit.id === continuation.targetId)
            const copyFrom = alliedPlayers(state, player.id).flatMap(p => p.units).find(unit => unit.id === option.unitId)
            if (index < 0 || !copyFrom) return skip()
            const replaced = player.units[index]
            const seat = state.teamBattle ? seatOfUnit(state, replaced.id) ?? playerId : playerId
            const copy = { ...structuredClone(copyFrom), id: 'unit-copy-' + record.id, lane: replaced.lane, order: replaced.order }
            if (replaced.plugin) copy.plugin = replaced.plugin
            else delete copy.plugin
            player.units[index] = copy
            state.players[seat].slots[copy.lane] = copy.id
            state.turnEndEffects.push(...state.turnEndEffects.filter(effect => effect.targetId === copyFrom.id)
              .map(effect => ({ ...structuredClone(effect), targetId: copy.id })))
            const timed = state.timedEffects
            if (timed) timed.push(...timed.filter(effect => effect.targetId === copyFrom.id)
              .map(effect => ({ ...structuredClone(effect), targetId: copy.id })))
            record.result = { before: replaced.definitionId, after: copy.definitionId, replacedUnitId: copy.id }
            log(unitName(replaced) + '被替换为' + unitName(copy) + '的复制')
          }
          if (continuation.kind === 'activityCopy' && option.kind === 'card') {
            return { children: Array.from({ length: 3 }, (_, index) => deckInsertion(playerId, sourceId, {
              id: 'generated-card-' + record.id + '-' + index, definitionId: option.card.definitionId, derived: true,
            }, 'random')) }
          }
          if (continuation.kind === 'drawViewed' && option.kind === 'card') {
            const viewed = player.deck.filter(card => continuation.viewedIds.includes(card.id))
            const selected = viewed.find(card => card.id === option.card.id)
            if (!selected) throw new Error('选中的牌已离开牌堆。')
            const remaining = player.deck.filter(card => !continuation.viewedIds.includes(card.id))
            return { children: [deckOrder(playerId, sourceId, [selected, ...remaining, ...viewed.filter(card => card !== selected)]),
              emit('DRAW', [playerId])] }
          }
          if (continuation.kind === 'exchangeDeckTops' && option.kind === 'card') {
            const originals = players.flatMap(id => {
              const card = state.players[id].deck.find(item => item.id === continuation.tops[id])
              return card ? [{ id, card }] : []
            })
            return { children: [
              ...originals.map(({ id, card }) => event('CARD_STAGE', id, sourceId, [card.id], { card, fromDeck: true })),
              ...[...originals].sort((a, b) => Number(b.card.id === option.card.id) - Number(a.card.id === option.card.id))
                .map(({ card }) => event('DECK_INSERT', card.id === option.card.id ? playerId : other(playerId), sourceId,
                  [card.id], { card, placement: 'top', staged: true, knownTo: playerId })),
              ...playersInResolutionOrder(state).map(id => event('DRAW', id)),
            ] }
          }
          return {}
        }
        if (position === 0) {
          if (typeof payload.consumeTurnEnd === 'number') {
            const index = state.turnEndEffects.findIndex(item => item.id === payload.consumeTurnEnd && item.targetId === targetId)
            if (index < 0) return skip()
            state.turnEndEffects.splice(index, 1)
          }
          if (typeof payload.consumeTimed === 'number') {
            const pending = state.timedEffects
            const effectTarget = targetId ?? playerId
            const index = pending?.findIndex(item => item.id === payload.consumeTimed && item.targetId === effectTarget) ?? -1
            if (!pending || index < 0) return skip()
            pending.splice(index, 1)
          }
          let effects = (payload.effects ?? []) as readonly Effect[]
          if (payload.imageTrigger) {
            const image = (payload.card as Card | undefined) ?? player.image?.card
            const definition = image && catalog.cards[image.definitionId]
            if (image && definition) {
              record.logCard = { definitionId: image.definitionId, action: 'release' }
              log(names[playerId] + '的' + definition.name + '发动')
            }
          }
          if ((payload.action as Action | undefined)?.type === 'ACTIVE_IMAGE') {
            const image = player.image
            if (!image || image.card.id !== sourceId) return skip()
            const { card } = image
            const definition = catalog.cards[card.definitionId]
            if (!definition.active) return skip()
            if (image.activeUse?.turn !== state.turn) image.activeUse = { turn: state.turn, count: 0 }
            const use = image.activeUse
            if (use.count >= (definition.active.perTurn ?? Infinity)) return skip()
            use.count++
            record.logCard = { definitionId: card.definitionId, action: 'release' }
            log(names[playerId] + '主动释放' + definition.name)
            effects = definition.active.effects
          }
          context.effects = effects
          return {}
        }
        if (position === 1) {
          const step = execute((context.effects ?? payload.effects ?? []) as readonly Effect[])
          if (step) return step
          return { children: payload.discardAfter ? [emit('DISCARD_INSERT', [], { card: payload.discardAfter })] : [] }
        }
        break
      }
      case 'SKILL_RECORD': {
        const skill = observedEvent(record)
        const candidate = findUnit(targetId)
        const recorders = state.skillRecorders ?? []
        const index = recorders.findIndex(item => item.id === payload.recorderId)
        if (!skill || skill.stage !== 'numeric' || (!payload.deathSkillBonus && index < 0) || !candidate || candidate.playerId !== playerId ||
          isSilenced(candidate.unit) || (!isLiving(candidate.unit) && !skill.payload.selfDeath && !skill.payload.markThreshold) ||
          (skill.payload.unitDefinitionId && skill.payload.unitDefinitionId !== candidate.unit.definitionId)) return skip()
        if (payload.deathSkillBonus && auraOf(catalog, unit) !== 'deathSkillRepeat') return skip()
        const before = skill.pendingValue ?? 1
        skill.pendingValue = before + 1
        recordTrace(state, skill, 'value', { sourceId, before, after: skill.pendingValue })
        if (!payload.deathSkillBonus) recorders.splice(index, 1)
        break
      }
      case 'SKILL_EFFECT': {
        if (position === 0) {
          if (!unit || isSilenced(unit) || (!(payload.dormant && unit.status === 'DORMANT') && !isLiving(unit) && !payload.selfDeath && !payload.markThreshold) ||
            (payload.unitDefinitionId && payload.unitDefinitionId !== unit.definitionId)) return skip()
          if ((record.pendingValue ?? 1) < 1) return skip()
          if (payload.markThreshold && catalog.units[unit.definitionId].marks?.once && unit.marks) {
            if (unit.marks.thresholdResolved) return skip()
            unit.marks.thresholdResolved = true
          }
          if (typeof payload.triggerIndex === 'number' && !payload.replay) {
            const uses = unit.triggerUses ??= {}
            const count = uses[payload.triggerIndex] ?? 0
            if (count >= Number(payload.triggerPerTurn ?? Infinity)) return skip()
            uses[payload.triggerIndex] = count + 1
          }
          if ((payload.action as Action | undefined)?.type === 'ACTIVE_SKILL') {
            const uses = unit.skillUses ??= { turn: 0, game: 0 }
            const skill = catalog.units[unit.definitionId].skills.active
            if (!skill || uses.turn >= (skill.perTurn ?? Infinity) || uses.game >= (skill.perGame ?? Infinity)) return skip()
            if (skill.useRequiresEnemy && !unitsOnHalf(state, opponentOf(state, playerId, sourceId)).some(isLiving)) return skip()
            if (!skill.tradeUses) {
              uses.turn++
              uses.game++
            }
            log(unitName(unit) + '发动主动技能')
          }
          context.effects = payload.effects ?? catalog.units[unit.definitionId].skills.active?.effects ?? []
          const source = skillSubject(state, sourceId)
          if (source) record.skillLog = { source, targets: targets.flatMap(id => skillSubject(state, id) ?? []),
            changes: [], eventTypes: [] }
          if (catalog.units[unit.definitionId].trackSkillActivations) unit.skillActivations = (unit.skillActivations ?? 0) + 1
          record.settledValue = 1
          return {}
        }
        return execute(context.effects as readonly Effect[], true)
      }
      default:
        // TODO: 后续卡包的特殊事件。
        return skip()
    }
  }
  migrateGrandmasterStats(state, catalog)
  new EventScheduler(state, {
    settle: record => {
      const prior = state.pendingChoice
      const { type, payload, position } = record
      const logSubjects = position === 0 && (type === 'PLAY_CARD' || type === 'CARD_EFFECT' && payload.releasedCard)
      const before = observeSettlement?.combatLog && logChangeEvents.has(type) ? skillSnapshot(state, catalog) : undefined
      const result = settle(record)
      if (catalog.units['wulin-pietro']) syncPluginStatuses(state)
      syncVivianeSilence(state, catalog)
      if (type === 'BATTLEFIELD_REWIND') migrateGrandmasterStats(state, catalog)
      if (logSubjects && record.targets.length) {
        record.logSubjects = record.targets.flatMap(id => skillSubject(state, id) ?? [])
      }
      if (before && record.status !== 'skipped') {
        const changes = skillChanges(state, before, catalog).filter(change => change.changes.some(item => logChangeFields.has(item.field)))
        if (changes.length) (record.logChanges ??= []).push(...changes.map(change => ({ ...change,
          changes: change.changes.filter(item => logChangeFields.has(item.field)),
        })))
      }
      const created = state.pendingChoice
      if (!created || created === prior) return result
      if (created.options.some(option => viewOptionRole(created, option) === 'inspect')) record.context.logInspection = true
      if (!created.title.trim()) {
        const origin = effectOrigin(record)
        const name = origin && (origin.kind === 'unit' ? catalog.units : catalog.cards)[origin.definitionId]?.name
        created.title = name ?? '效果触发的展示'
      }
      let choice = created
      if (state.activityRule === 'viewOpportunity' &&
          catalog.cards['capital-8'] && created.options.some(option => viewOptionRole(created, option) === 'inspect')) {
        const id = 'generated-card-activity-' + record.id
        choice = createView({ ...choice, options: [...choice.options,
          { id, kind: 'card', role: 'inspect', card: { id, definitionId: 'capital-8', derived: true } }] }, choice.eventId)
        choice.activityBonusId = id
        state.pendingChoice = choice
      }
      const option = randomItem(automaticViewOptions(choice, state.active))
      if (!option) return result
      rememberAutomaticView(choice, option)
      rememberMerlinView(state, choice)
      delete state.pendingChoice
      record.context.automaticViewOptionId = option.id
      return { ...result, children: [...(result?.children ?? []), ...viewResolution(catalog, choice, option, record.sourceId)] }
    },
    listeners: reactions, admit: admitsSkill, suspended: () => !!state.pendingChoice,
    observeSettlement: observeSettlement ? observe : undefined,
    afterListeners: (record, stage) => {
      if (stage === 'post' && record.type === 'DEATH' && record.result?.status === 'DORMANT') {
        const unit = findUnit(record.sourceId)?.unit
        if (unit && (!record.context.deathDefinitionId || unit.definitionId === record.context.deathDefinitionId)) {
          resetUnitStatuses(unit)
          if (!isFinished() && canWakeWithoutRepeatingDeath(unit, record.playerId)) {
            return [event('WAKE', record.playerId, unit.id, [unit.id])]
          }
        }
      }
      if (stage === 'post' && record.result?.destination === 'resolution') {
        const card = (record.type === 'IMAGE_DESTROY' ? record.context.destroyedImage
          : record.type === 'PLUGIN_DESTROY' ? record.context.destroyedPlugin
          : record.type === 'CIPHER_DESTROY' ? record.context.destroyedCipher : undefined) as Card | undefined
        if (card) return [event('DISCARD_INSERT', record.playerId, card.id, [card.id], { card, fromTableDestroy: true })]
      }
      if (stage === 'after' && !isFinished() && record.type !== 'MATCH_RESULT') {
        const updates = unitsInResolutionOrder(state).filter(({ playerId, unit }) =>
          (unit.healthAuraModifier ?? 0) !== healthAura(state, catalog, playerId, unit))
          .map(({ playerId, unit }) => event('HEALTH_AURA', playerId, unit.id, [unit.id]))
        if (updates.length) return updates
      }
      if (stage !== 'post' || isFinished()) return
      if (record.type === 'RECEIVE_DAMAGE' || record.type === 'HEAL') {
        const trail = record.context.chainTrail as ChainTrail | undefined
        const sweep = record.context.sweepImpact as SweepImpact | undefined
        const transfer = trail && chainTransfer(state, record, trail)
        const wear = record.context.wulinDamagePlugin ? wulinDamageWear(effectEnv(record), record) : []
        return [...wear, ...(transfer ? [transfer] : []), ...(sweep ? sweepHits(state, record, sweep) : [])]
      }
      if (record.type === 'DISCARD' && record.status !== 'skipped' && record.result?.destination === 'discard') {
        const card = record.payload.card as Card | undefined
        const effects = card && catalog.cards[card.definitionId].onDiscard
        if (card && effects?.length && !state.history.some(item => item.parentId === record.id && item.payload.discardedCard)) {
          return [event('CARD_EFFECT', record.playerId, card.id, [], { discardedCard: card, effects })]
        }
      }
      if (record.type !== 'DRAW') return
      const card = currentDrawnCard(state, record)
      const effects = card && catalog.cards[card.definitionId].onDraw
      if (!card || !effects?.length || state.history.some(item => item.parentId === record.id &&
          item.type === 'CARD_EFFECT' && item.payload.drawnCard)) return
      return [event('CARD_EFFECT', record.playerId, card.id, [], { drawnCard: { ...card }, effects, observedEventId: record.id })]
    },
    cancel: record => {
      const pending = state.pendingDefeats?.[record.playerId]
      const targetId = record.targets[0]
      if (record.type === 'ATTACK' && record.stage === 'when' && record.position === 0) {
        const attacker = findUnit(record.sourceId)?.unit
        if (!isLiving(attacker) || !(record.payload.forcedTarget ? forcedAttackTarget(record)
          : attackTargets(state, record.playerId, attacker, catalog).length)) return true
      }
      if ((record.type === 'RECEIVE_DAMAGE' || record.type === 'HEAL') &&
          (record.stage === 'numeric' ||
            (record.stage === 'when' || record.stage === 'resolve') && record.position === 0) &&
          !livingTarget(targetId)) {
        const canRescuePlayer = record.type === 'HEAL' && record.payload.allowDyingPlayer === true &&
          players.some(id => id === targetId) && !state.pendingDefeats?.[targetId as PlayerId]?.forced
        if (!canRescuePlayer) return true
      }
      return (record.type === 'DRAW' && pending?.forced === true && pending.eventId !== record.id) ||
        (record.type === 'WAKE' && record.stage === 'when' && !canWake(findUnit(record.sourceId)?.unit, record.payload)) ||
        (record.type === 'PLAYER_DEATH' && (record.payload.surrender === true || record.payload.destroyPlayer === true
          ? isFinished() : state.players[record.playerId].health > 0)) ||
        (record.payload.requiredDiceFace !== undefined && observedEvent(record)?.settledValue !== record.payload.requiredDiceFace)
    },
    complete: record => {
      const avalonPlayer = state.players[record.playerId]
      const skippedTurnEnd = record.type === 'TURN_END' && avalonPlayer.skipEndSettlementTurn === state.turn
      if ((avalonPlayer.avalonOrders || avalonPlayer.avalonMerlinLocks) && completeAvalonOrder(avalonPlayer, record) && !isFinished()) {
        recordDefeat(avalonPlayer.id, record.id, undefined, true)
      }
      if (state.puzzle && record.type === 'TURN_START' && record.playerId === 'p2' && record.status === 'resolved')
        state.puzzle.deadlineReached = true
      if (record.type === 'ATTACK' && record.status === 'resolved') observe(record)
      for (const player of Object.values(state.players)) {
        if (auraSources(player, catalog, 'phantomDebt').length) {
          for (const card of player.hand) if (card.definitionId === 'capital-20') card.phantom = true
        }
      }
      if (record.status === 'resolved' && drawnCardId(record)) {
        record.result = { ...record.result, finalDefinitionId: currentDrawnCard(state, record)?.definitionId ?? null }
      }
      if (record.type === 'PLAY_CARD' && record.status === 'resolved' && !record.context.replacedPlay) {
        const player = state.players[record.playerId]
        player.cardsUsedThisTurn = (player.cardsUsedThisTurn ?? 0) + 1
        // The finished card can change state-dependent artwork after its last settlement step.
        observe(record)
      }
      if (record.type === 'PLAYER_DEATH' && record.status === 'resolved' && record.payload.surrender === true && !isFinished()) {
        const player = state.players[record.playerId]
        player.health = 0
        record.result = { before: record.context.healthBeforeSurrender, after: 0, surrender: true }
        record.message = names[record.playerId] + '举起白旗，投降'
        delete state.pendingTurnStart
        delete state.opening
        recordDefeat(record.playerId, record.id, undefined, true)
        try { observeSettlement?.(state, record) } catch { /* Observation is outside rule settlement. */ }
      }
      if (record.type === 'PLAYER_DEATH' && record.status === 'resolved' && record.payload.surrender !== true &&
        state.players[record.playerId].health <= 0 &&
        !isFinished()) {
        const impactId = record.payload.damageEventId
        recordDefeat(record.playerId, record.id, typeof impactId === 'number' ? impactId : undefined, record.payload.destroyPlayer === true)
      }
      if (record.type === 'TURN_END' && record.status === 'resolved') {
        if (state.timedEffects) state.timedEffects = state.timedEffects.filter(effect => !['swap', 'nextHeal', 'turnPlay'].includes(effect.kind) || effect.turn > state.turn)
        for (const player of Object.values(state.players)) {
          if (player.freePlayTurn === state.turn) delete player.freePlayTurn
          if (player.freeLeftPlayTurn === state.turn) delete player.freeLeftPlayTurn
          if (player.freezePhantomBurdenTurn === state.turn) delete player.freezePhantomBurdenTurn
          if (player.energyOverflowTurn === state.turn) {
            delete player.energyOverflowTurn
            gainEnergy(state, player, 0)
          }
          if (player.skipEndSettlementTurn === state.turn) delete player.skipEndSettlementTurn
          for (const unit of player.units) {
            if (unit.attackLockedTurn !== state.turn) continue
            delete unit.attackLockedTurn
            if (unit.effectOrigins) delete unit.effectOrigins.attackLock
          }
          for (const unit of player.units) if (unit.skillUses) unit.skillUses.turn = 0
          for (const unit of player.units) {
            delete unit.triggerUses
            if (unit.silencedThroughTurn === state.turn) {
              delete unit.silencedThroughTurn
              if (!isSilenced(unit) && unit.effectOrigins) delete unit.effectOrigins.silence
            }
          }
        }
        const owner = state.players[record.playerId]
        if ((owner.wulinPhantomThroughOwnTurn ?? Infinity) <= owner.ownTurns) {
          delete owner.wulinPhantomThroughOwnTurn
          delete owner.wulinPhantomPlays
        }
        for (const player of Object.values(state.players)) {
          if (player.phantomCopies?.turn === state.turn) delete player.phantomCopies
        }
        if (owner.starPenalties) owner.starPenalties = owner.starPenalties.filter(penalty => penalty.ownTurn > owner.ownTurns)
        delete owner.starPenaltyActive
        if ((owner.handEdgeLockThroughOwnTurn ?? Infinity) <= owner.ownTurns) delete owner.handEdgeLockThroughOwnTurn
      }
      if (record.type === 'TURN_END' && record.payload.advanceTurn && record.status === 'resolved' && !isFinished()) {
        state.pendingTurnAdvance = { playerId: record.playerId, pauseForHandoff: record.payload.pauseForHandoff === true }
      }
      if (record.type === 'TURN_END' && record.status === 'resolved' && !skippedTurnEnd && !state.pendingDefeats && !isFinished()) {
        const snapshot = state.crystalBallRecords?.[record.playerId]
        if (snapshot) {
          return [event('CARD_EFFECT', record.playerId, snapshot.sourceId, [], { crystalBallChoice: true })]
        }
      }
      return []
    },
    endWave: () => {
      delete state.mutedCipherWave
      if (isFinished()) return []
      // The paid card settles before a player is declared dying from its Health cost.
      for (const seat of players) {
        const defeat = state.pendingDefeats?.[seat]
        if (!defeat?.healthPayment) continue
        if (state.players[seat].health <= 0) {
          delete defeat.healthPayment
          return [event('PLAYER_DEATH', seat, seat, [seat])]
        }
        delete state.pendingDefeats![seat]
      }
      if (state.pendingDefeats) {
        if (Object.keys(state.pendingDefeats).length) return [event('MATCH_RESULT', state.active, 'match')]
        delete state.pendingDefeats
      }
      const units = unitsInResolutionOrder(state)
      const fallen = units.filter(({ unit }) => unit.status === 'ALIVE' &&
        unit.currentHealth <= 0 && catalog.units[unit.definitionId].aura === 'morganaCiphers')
      if (fallen.length) return fallen.map(({ playerId, unit }) => event('DEATH', playerId, unit.id, [unit.id]))
      for (const { unit, playerId } of units) {
        if (!catalog.units[unit.definitionId].marks?.retryWhenEligible) continue
        const next = markLimitEvent(unit, playerId)
        if (next) return [next]
      }
      if (state.activityRule === 'emptyHand' && state.phase === 'action' && !state.pendingTurnStart && !state.opening) {
        const draws = playersInResolutionOrder(state).filter(id => !state.players[id].hand.length)
          .map(id => event('DRAW', id, id, [id], { activityEmptyHand: true }))
        if (draws.length) return draws
      }
      const puzzle = state.puzzle
      if (puzzle?.goal === 'survive' && (puzzle.deadlineReached || puzzle.impactStarted)) {
        if (!puzzle.impactStarted) {
          puzzle.impactStarted = true
          return [damage('p2', 'p2', 'p1', puzzle.damage, 'SKILL_DAMAGE')]
        }
        finishPuzzle(state.players.p1.health > 0)
        return []
      }
      if (puzzle?.deadlineReached && (puzzle.goal === 'lethal' || puzzle.goal === 'clear')) {
        finishPuzzle(puzzle.goal === 'clear' && unitsInResolutionOrder(state).every(({ unit }) =>
          unit.status === 'DORMANT' || unit.status === 'NOT_DEPLOYED'))
        return []
      }
      const advance = state.pendingTurnAdvance
      if (!advance && state.phase === 'action' && !state.pendingTurnStart && !state.opening) {
        const master = wulinMasterOffer(state, catalog)
        if (master) return [master]
        const owner = state.players[state.active]
        const morgana = owner.units.find(unit => catalog.units[unit.definitionId].aura === 'morganaCiphers' &&
          canWakeWithoutRepeatingDeath(unit, owner.id))
        if (morgana) return [event('WAKE', owner.id, morgana.id, [morgana.id])]
        const grail = elaineGrailEvent(state, catalog)
        if (grail) return [grail]
      }
      if (!advance) return []
      delete state.pendingTurnAdvance
      const current = state.players[advance.playerId]
      const teamNext = state.teamBattle ? nextTeamTurn(state, current.id) : undefined
      const nextPlayer = current.extraTurns && isLivingPlayer(state, current.id) ? current.id : teamNext?.candidate ?? other(advance.playerId)
      const newRound = nextPlayer !== current.id && (teamNext?.newRound ?? nextPlayer === (state.firstSeat ?? openingFirstSeat))
      if (!puzzle) {
        const turnLimit = newRound && roundNumber(state) >= matchRoundLimit ? 'rounds'
          : state.turn >= (state.teamBattle ? teamTurnLimit : matchTurnLimit) ? 'turns' : undefined
        if (turnLimit) return [event('MATCH_RESULT', state.active, 'match', [], { turnLimit })]
      }
      if (current.extraTurns) current.extraTurns--
      state.round = roundNumber(state) + Number(newRound)
      if (state.queuedTeamSurrenders?.includes(nextPlayer)) {
        state.queuedTeamSurrenders = state.queuedTeamSurrenders.filter(seat => seat !== nextPlayer)
        if (!state.queuedTeamSurrenders.length) delete state.queuedTeamSurrenders
        state.active = nextPlayer
        state.turn++
        state.pendingTurnStart = { playerId: nextPlayer, turn: state.turn }
        state.teamSurrender = { proposer: nextPlayer }
        return []
      }
      if (advance.pauseForHandoff && nextPlayer !== current.id) {
        state.pendingTurnStart = { playerId: nextPlayer, turn: state.turn + 1 }
        return []
      }
      state.active = nextPlayer
      state.turn++
      return [event('TURN_START', state.active)]
    },
  }).run(inputs, parentId)
}
