import { teammateOf, enemySeats, opponentOf } from './teamBattle'
import { currentDrawnCard } from './operationOutcome'
import type { OutcomeCondition } from './operationOutcome'
import type { EventInput, GameEvent, PlayerId } from './events'
import { charactersInResolutionOrder, isLiving, roundNumber, type CardDefinition, type DamageSource, type Effect, type GameState } from './model'

export type EffectContext = {
  state: Readonly<GameState>
  playerId: PlayerId
  sourceId: string
  damageSource: DamageSource
  targetId?: string
  observedEvent?: Readonly<GameEvent>
  paidEnergy?: number
  cardDamageBonus?: number
}
export type EffectChange =
  | { change: 'continueAfterEvent'; cause: EventInput; condition: OutcomeCondition; followUp: Effect }
  | { change: 'transformDrawnCard'; cardId: string; definitions?: readonly string[] }
  | { change: 'knight'; rule: NonNullable<Effect['rule']>; targetId?: string; stats?: Effect['stats'] }
  | { change: 'avalon'; rule: NonNullable<Effect['avalon']>; targetId?: string }
  | { change: 'wulin'; rule: NonNullable<Effect['wulin']>; targetId?: string }
  | { change: 'capital'; rule: NonNullable<Effect['capital']>; targetId?: string }
  | { change: 'gods'; rule: NonNullable<Effect['gods']>; targetId?: string }
  | { change: 'potato'; rule: NonNullable<Effect['potato']>; targetId?: string }
  | { change: 'star'; rule: NonNullable<Effect['star']>; targetId?: string; amount?: number; definitions?: readonly string[] }
  | ({ change: 'stats'; unitId: string } & NonNullable<Effect['stats']>)
  | { change: 'refundPlay'; playerId: PlayerId; amount: number }
  | { change: 'wake'; unitId: string }
  | { change: 'scheduleTurnEnd'; entry: GameState['turnEndEffects'][number] }
  | { change: 'offerReplacement'; targetId: string; amount: number }
  | { change: 'offerDeckView'; count: number }
  | { change: 'reduceRandomSleep' }
  | { change: 'cleanseAndSilence'; unitId: string }
  | { change: 'modifyEventValue'; operation: 'add' | 'multiply' | 'set'; amount: number }
  | { change: 'randomEnemyDamage'; amount: number }
  | { change: 'lowestEnemyDamage'; amount: number }
  | { change: 'decayImage' }
  | { change: 'factorySupply'; definitions: readonly string[] }
  | { change: 'recordSkill' }
  | { change: 'addMarks'; unitId: string; amount: number }
  | { change: 'setPlayerDie'; size: NonNullable<Effect['diceSize']> }
  | { change: 'replaceSourceUnit'; definitionId: string }
  | { change: 'deployReplacements'; replacements: NonNullable<Effect['replacements']> }
  | { change: 'placeDerivedCipher' | 'sacrificeGuard'; definitions: readonly string[] }
  | { change: 'offerCopy'; minimum: number }
  | { change: 'gainMarkBuffs'; unitId: string }
  | { change: 'filteredDraw'; cardType?: CardDefinition['type']; pack?: string }
  | { change: 'toggleDeployment' | 'leave' | 'stunOrDestroy' | 'stunAndSilenceOpposite' | 'clearMarks'; unitId: string }
  | { change: 'gainEnergy'; amount: number }
  | { change: 'gainViewOptions'; amount: number }
  | { change: 'skipTurnDraw'; playerId: PlayerId }
  | { change: 'atOwnTurnStart' | 'onAlliedSwap'; unitId: string; effect: Effect }
  | { change: 'reduceAllAlliedSleep' | 'copyPlayedCard' | 'offerDeckTops' | 'freeNextPlay' |
      'setDiscardCipher' | 'redirectDamageRandomly' | 'crusadeRelease' | 'energyPerUndeployed' | 'rebuildFromRemoved' |
      'swapHealthAndDurability' | 'archiveDiscardTop' | 'freeNextAction' | 'giveRandomBlock' | 'interceptDamage' |
      'paidCardVolley' | 'healSwapPartner' }
export type EffectHandler = (effect: Effect, context: EffectContext) => (EventInput | EffectChange)[]

function recipient(effect: Effect, context: EffectContext) {
  if (effect.target === 'opponent') return opponentOf(context.state, context.playerId, context.sourceId)
  if (effect.target === 'source') return context.sourceId
  if (effect.target === 'eventSource') {
    if (!context.observedEvent) throw new Error('效果缺少触发事件来源。')
    return context.observedEvent.sourceId
  }
  if (effect.target === 'eventTarget') {
    const target = context.observedEvent?.targets[0]
    if (!target) throw new Error('效果缺少触发事件目标。')
    return target
  }
  if (effect.target === 'selected') {
    if (!context.targetId) throw new Error('效果缺少已选目标。')
    return context.targetId
  }
  return context.playerId
}

export const damageValuePayload = (amount: number) => amount === Infinity
  ? { amount: 1, infiniteDamage: true } : { amount }
export const hasInfiniteDamage = (event: GameEvent) =>
  event.payload.infiniteDamage === true && (event.pendingValue ?? 0) > 0
export const pendingDamageValue = (event: GameEvent) => hasInfiniteDamage(event) ? Infinity : event.pendingValue ?? 0

export function damage(sourceId: string, playerId: PlayerId, targetId: string, amount: number, damageSource: DamageSource): EventInput {
  return { type: 'DEAL_DAMAGE', sourceId: damageSource === 'CARD_DAMAGE' ? playerId : sourceId,
    playerId, targets: [targetId], payload: { ...damageValuePayload(amount), damageSource } }
}

function directCardDamage(context: EffectContext, target: string, base: number): EventInput {
  return {
    type: 'RECEIVE_DAMAGE', sourceId: context.playerId, playerId: context.playerId, targets: [target],
    payload: {
      amount: base + (context.cardDamageBonus ?? context.state.players[context.playerId].cardDamageBonus ?? 0),
      damageSource: 'CARD_DAMAGE',
    },
  }
}

export const defaultEffects: Readonly<Record<string, EffectHandler>> = {
  reduceSleepThen: (effect, context) => {
    if (!effect.followUp) return []
    const unitId = recipient(effect, context)
    const owner = Object.values(context.state.players).find(player => player.units.some(unit => unit.id === unitId))
    if (!owner) return []
    return [{ change: 'continueAfterEvent', condition: { type: 'woke' }, followUp: effect.followUp,
      cause: { type: 'REMOVE_SLEEP', playerId: owner.id, sourceId: unitId, targets: [unitId], payload: { amount: effect.amount ?? 1 } } }]
  },
  drawThenMatchPack: (effect, context) => effect.pack && effect.followUp ? [{
    change: 'continueAfterEvent', condition: { type: 'drawnPack', pack: effect.pack }, followUp: effect.followUp,
    cause: { type: 'DRAW', sourceId: context.sourceId, playerId: context.playerId },
  }] : [],
  transformDrawnCard: (effect, context) => {
    const card = currentDrawnCard(context.state, context.observedEvent)
    return card ? [{ change: 'transformDrawnCard', cardId: card.id, definitions: effect.definitions }] : []
  },
  capital: (effect, context) => effect.capital ? [{ change: 'capital', rule: effect.capital,
    targetId: effect.target ? recipient(effect, context) : undefined }] : [],
  gods: (effect, context) => effect.gods ? [{ change: 'gods', rule: effect.gods,
    targetId: effect.target ? recipient(effect, context) : undefined }] : [],
  potato: (effect, context) => effect.potato ? [{ change: 'potato', rule: effect.potato,
    targetId: effect.target ? recipient(effect, context) : undefined }] : [],
  star: (effect, context) => effect.star ? [{ change: 'star', rule: effect.star, amount: effect.amount, definitions: effect.definitions,
    targetId: effect.target ? recipient(effect, context) : undefined }] : [],
  avalon: (effect, context) => effect.avalon ? [{ change: 'avalon', rule: effect.avalon,
    targetId: effect.target && recipient(effect, context) }] : [],
  wulin: (effect, context) => effect.wulin ? [{ change: 'wulin', rule: effect.wulin,
    targetId: effect.target && recipient(effect, context) }] : [],
  knight: (effect, context) => effect.rule ? [{ change: 'knight', rule: effect.rule,
    targetId: effect.target ? recipient(effect, context) : undefined, stats: effect.stats }] : [],
  randomDamagePerEnergy: (_, context) => Array.from({ length: Math.max(0, Math.floor(context.observedEvent?.settledValue ?? 0)) },
    () => ({ change: 'randomEnemyDamage', amount: 1 })),
  lowestEnemyDamage: effect => [{ change: 'lowestEnemyDamage', amount: effect.amount ?? 0 }],
  decayImage: () => [{ change: 'decayImage' }],
  factorySupply: effect => [{ change: 'factorySupply', definitions: effect.definitions ?? [] }],
  premeditation: (_, context) => {
    const receipt = context.observedEvent
    const damaged = receipt?.targets[0]
    const amount = receipt?.settledValue ?? 0
    if (!damaged || amount <= 0) return []
    const unit = context.state.players[context.playerId].units.find(item => item.id === damaged)
    const targets = !receipt?.context.deathStarted && isLiving(unit) ? [damaged, context.playerId] : [context.playerId]
    return targets.map(target => ({
      type: 'HEAL', sourceId: context.sourceId, playerId: context.playerId, targets: [target],
      payload: { amount, ...(target === context.playerId && { allowDyingPlayer: true }) },
    }))
  },
  recordSkill: () => [{ change: 'recordSkill' }],
  addMarks: (effect, context) => [{ change: 'addMarks', unitId: recipient(effect, context), amount: effect.amount ?? 0 }],
  setPlayerDie: effect => effect.diceSize ? [{ change: 'setPlayerDie', size: effect.diceSize }] : [],
  replaceSourceUnit: effect => effect.definitions?.[0] ? [{ change: 'replaceSourceUnit', definitionId: effect.definitions[0] }] : [],
  marksPerRemainingEnergy: (_, context) => [{
    change: 'addMarks', unitId: context.sourceId, amount: context.state.players[context.playerId].energy,
  }],
  deployReplacements: effect => [{ change: 'deployReplacements', replacements: effect.replacements ?? {} }],
  placeDerivedCipher: effect => [{ change: 'placeDerivedCipher', definitions: effect.definitions ?? [] }],
  sacrificeGuard: effect => [{ change: 'sacrificeGuard', definitions: effect.definitions ?? [] }],
  changePlayerSkin: (effect, context) => effect.skinId ? [{
    type: 'PLAYER_SKIN_CHANGE', playerId: context.playerId, sourceId: context.sourceId,
    targets: [context.playerId], payload: { skinId: effect.skinId, skinName: effect.skinName },
  }] : [],
  recordDamageMarks: (_, context) => [{ change: 'addMarks', unitId: context.sourceId, amount: context.observedEvent?.settledValue ?? 0 }],
  offerCopy: effect => [{ change: 'offerCopy', minimum: effect.amount ?? 0 }],
  gainMarkBuffs: (_, context) => [{ change: 'gainMarkBuffs', unitId: context.sourceId }],
  modifyEventValue: effect => {
    if (effect.operation === undefined || effect.amount === undefined) throw new Error('数值修正缺少运算或数值。')
    return [{ change: 'modifyEventValue', operation: effect.operation, amount: effect.amount }]
  },
  damage: (effect, context) => [
    damage(context.sourceId, context.playerId, recipient(effect, context),
      (effect.amount ?? 0) + (context.damageSource === 'CARD_DAMAGE' ? context.cardDamageBonus ?? 0 : 0), context.damageSource),
  ],
  playerCardDamage: (effect, context) => [directCardDamage(context, recipient(effect, context), effect.amount ?? 0)],
  allCharacterDamage: (effect, context) => charactersInResolutionOrder(context.state)
    .map(id => directCardDamage(context, id, effect.amount ?? 0)),
  heal: (effect, context) => {
    const target = recipient(effect, context)
    const observed = context.observedEvent
    return [{
      type: 'HEAL', sourceId: effect.credit === 'player' ? context.playerId : context.sourceId, playerId: context.playerId,
      targets: [target], payload: { amount: effect.amount ?? 0,
        ...(observed?.type === 'PLAYER_DEATH' && observed.playerId === target && { allowDyingPlayer: true }) },
    }]
  },
  healAllies: (effect, context) => {
    const player = context.state.players[context.playerId]
    return charactersInResolutionOrder(context.state, player.id).map(id => ({
      type: 'HEAL', sourceId: player.id, playerId: player.id, targets: [id], payload: { amount: effect.amount ?? 0 },
    }))
  },
  draw: (effect, context) => Array.from({ length: effect.amount ?? 1 }, () => ({
    type: 'DRAW', sourceId: context.sourceId, playerId: context.playerId, targets: [context.playerId],
  })),
  modifyStats: (effect, context) => effect.stats ? [{
    change: 'stats', unitId: recipient(effect, context), ...effect.stats,
  }] : [],
  refundPlay: (_, context) => [{ change: 'refundPlay', playerId: context.playerId, amount: context.paidEnergy ?? 0 }],
  wake: (effect, context) => [{ change: 'wake', unitId: recipient(effect, context) }],
  offerReplacement: (effect, context) => [{ change: 'offerReplacement', targetId: recipient(effect, context), amount: effect.amount ?? 4 }],
  offerDeckView: effect => [{ change: 'offerDeckView', count: effect.amount ?? 4 }],
  reduceRandomSleep: () => [{ change: 'reduceRandomSleep' }],
  cleanseAndSilence: (effect, context) => [{ change: 'cleanseAndSilence', unitId: recipient(effect, context) }],
  atOpponentTurnEnd: (effect, context) => effect.followUp ? [{
    change: 'scheduleTurnEnd', entry: { turnOwner: context.state.fullField ? teammateOf(opponentOf(context.state, context.playerId)) : opponentOf(context.state, context.playerId, context.sourceId), playerId: context.playerId,
      sourceId: context.sourceId, targetId: recipient(effect, context), effect: effect.followUp },
  }] : [],
  atOwnTurnEnd: (effect, context) => effect.followUp ? [{
    change: 'scheduleTurnEnd', entry: { turnOwner: context.playerId, playerId: context.playerId, sourceId: context.sourceId,
      targetId: context.playerId, effect: effect.followUp, stage: 'after', ...(effect.recurring && { recurring: true }) },
  }] : [],
  destroyUnit: (effect, context) => {
    const unitId = recipient(effect, context)
    const owner = Object.values(context.state.players).find(player => player.units.some(unit => unit.id === unitId))
    return owner ? [{
      type: 'DEATH', sourceId: unitId, playerId: owner.id, targets: [unitId],
      payload: { destroy: true, effectSourceId: context.sourceId },
    }] : []
  },
  swapOtherUnits: (effect, context) => {
    const target = recipient(effect, context)
    for (const player of Object.values(context.state.players)) {
      if (!player.units.some(unit => unit.id === target)) continue
      const swap = player.units.filter(unit => unit.id !== target)
      if (swap.length !== 2) return []
      return [{
        type: 'SWAP', sourceId: context.sourceId, playerId: player.id, targets: swap.map(unit => unit.id),
        payload: { effectSwap: true },
      }]
    }
    return []
  },
  reduceAllAlliedSleep: () => [{ change: 'reduceAllAlliedSleep' }],
  copyPlayedCard: () => [{ change: 'copyPlayedCard' }],
  offerDeckTops: () => [{ change: 'offerDeckTops' }],
  freeNextPlay: () => [{ change: 'freeNextPlay' }],
  skipTurnDraw: (effect, context) => (effect.target === 'opponent'
    ? enemySeats(context.state, context.playerId, context.sourceId) : [context.playerId])
    .map(playerId => ({ change: 'skipTurnDraw' as const, playerId })),
  filteredDraw: effect => [{ change: 'filteredDraw', cardType: effect.cardType, pack: effect.pack }],
  stunOrDestroy: (effect, context) => [{ change: 'stunOrDestroy', unitId: recipient(effect, context) }],
  toggleDeployment: (effect, context) => [{ change: 'toggleDeployment', unitId: recipient(effect, context) }],
  leave: (effect, context) => [{ change: 'leave', unitId: recipient(effect, context) }],
  atOwnTurnStart: (effect, context) => effect.followUp ? [{ change: 'atOwnTurnStart',
    unitId: context.playerId, effect: effect.followUp }] : [],
  drawHandGap: (_, context) => Array.from({ length: Math.max(0, context.state.players[opponentOf(context.state, context.playerId, context.sourceId)].hand.length -
    context.state.players[context.playerId].hand.length) }, () => ({ type: 'DRAW', sourceId: context.sourceId, playerId: context.playerId })),
  setDiscardCipher: () => [{ change: 'setDiscardCipher' }],
  replaceDamageWithCard: () => [{ change: 'redirectDamageRandomly' }],
  crusade: (_, context) => Array.from({ length: roundNumber(context.state) },
    () => ({ change: 'crusadeRelease' })),
  energyPerUndeployed: () => [{ change: 'energyPerUndeployed' }],
  stunAndSilenceOpposite: (effect, context) => [{ change: 'stunAndSilenceOpposite', unitId: recipient(effect, context) }],
  drawPaidEnergy: (_, context) => Array.from({ length: context.paidEnergy ?? 0 },
    () => ({ type: 'DRAW', sourceId: context.sourceId, playerId: context.playerId })),
  destroyDeck: (_, context) => context.state.players[context.playerId].deck.map(card => ({
    type: 'CARD_DESTROY' as const, sourceId: context.sourceId, playerId: context.playerId, targets: [card.id],
    payload: { card, fromDeck: true },
  })),
  rebuildFromRemoved: () => [{ change: 'rebuildFromRemoved' }],
  swapHealthAndDurability: () => [{ change: 'swapHealthAndDurability' }],
  onAlliedSwap: (effect, context) => effect.followUp ? [{ change: 'onAlliedSwap',
    unitId: recipient(effect, context), effect: effect.followUp }] : [],
  archiveDiscardTop: () => [{ change: 'archiveDiscardTop' }],
  drawAndFreeAction: (_, context) => [
    { type: 'DRAW', sourceId: context.sourceId, playerId: context.playerId },
    { change: 'freeNextAction' },
  ],
  gainEnergy: effect => [{ change: 'gainEnergy', amount: effect.amount ?? 0 }],
  gainViewOptions: effect => [{ change: 'gainViewOptions', amount: effect.amount ?? 1 }],
  giveRandomBlock: () => [{ change: 'giveRandomBlock' }],
  interceptDamage: () => [{ change: 'interceptDamage' }],
  paidCardVolley: () => [{ change: 'paidCardVolley' }],
  healSwapAndMark: (_, context) => [
    { change: 'healSwapPartner' }, { change: 'addMarks', unitId: context.sourceId, amount: 1 },
  ],
  clearMarks: (effect, context) => [{ change: 'clearMarks', unitId: recipient(effect, context) }],
}
