import { alliedPlayers, opponentOf, unscopedEffectState } from './teamBattle'
import { damage, hasInfiniteDamage, type EffectChange } from './effects'
import { currentAttack } from './auras'
import { forgeOptions, trumpOptions, vitalPointOptions, wulinMasterId } from '../data/wulin'
import { wulinPluginFamilies } from './matchCardUsage'
import { cardOption, deckInsertion, handInsertion, publicDeckInsertion, sample, type EffectEnv } from './effectRuntime'
import type { EventInput, GameEvent, PlayerId, TriggerStage } from './events'
import { charactersInResolutionOrder, currentHealthValue, isLiving, isLivingPlayer, isSilenced, nunchucksKind, other,
  unitAt, unitsInResolutionOrder, type Card, type Catalog, type GameState, type Player, type Unit } from './model'
import { createView, type PendingView, type ViewOption } from './view'

type WulinChange = Extract<EffectChange, { change: 'wulin' }>
type Rule = (env: EffectEnv, change: WulinChange) => void | EventInput
type Choice = Extract<PendingView['continuation'], { kind: 'wulinChoice' }>

const ownerOf = (env: EffectEnv) => env.state.players[env.source.playerId]
const enemyOf = (env: EffectEnv) => env.state.players[opponentOf(env.state, env.source.playerId, env.source.sourceId)]
const sourceUnit = (env: EffectEnv) => env.findUnit(env.source.sourceId)?.unit
const generated = (env: EffectEnv, definitionId: string, index = 0): Card =>
  ({ definitionId, id: 'generated-card-' + env.source.id + '-' + index, derived: true })
const batch = (env: EffectEnv, events: EventInput[]) => events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const cardDamage = (env: EffectEnv, target: string, amount: number) =>
  damage(env.source.sourceId, env.source.playerId, target, amount + env.cardDamageBonus, 'CARD_DAMAGE')
const buff = (env: EffectEnv, target: Unit, amount: number) => env.stats(target.id, amount, amount)
const text = (id: string, label: string): ViewOption => ({ id, kind: 'text', label, action: 'confirm' })
function atEnd(env: EffectEnv, wulin: 'releaseBottom' | 'replaceDart'): EventInput | undefined {
  const ending = env.state.history.findLast(event => event.type === 'TURN_END' && env.state.eventStack.includes(event.id))
  const effect = { handler: 'wulin', wulin }
  if (ending?.stage === 'after' || ending?.stage === 'post') {
    return env.emit('CARD_EFFECT', [], { effects: [effect], effectOrigin: env.origin })
  }
  env.state.turnEndEffects.push({ id: env.source.id, turnOwner: env.state.active, playerId: env.source.playerId,
    sourceId: env.source.sourceId, targetId: env.source.playerId, stage: ending ? 'after' : 'when', origin: env.origin, effect })
}
const view = (env: EffectEnv, owner: PlayerId, title: string, options: ViewOption[], continuation: Omit<Choice, 'kind'>) => {
  if (options.length) env.state.pendingChoice = createView({ owner, title, options,
    continuation: { kind: 'wulinChoice', ...continuation } }, env.source.id)
}

function attack(playerId: PlayerId, unit: Unit, target?: string): EventInput {
  return { type: 'ATTACK', playerId, sourceId: unit.id, payload: { forced: true, ...(target && { forcedTarget: target }) } }
}

export function migrateGrandmasterStats(state: GameState, catalog: Catalog) {
  const definition = catalog.units[wulinMasterId]
  if (!definition?.infiniteAttack || !definition.infiniteHealth) return
  for (const { unit } of unitsInResolutionOrder(state)) {
    if (unit.definitionId !== wulinMasterId) continue
    unit.infiniteAttack ??= 'infinite'
    if (!unit.infiniteHealth) {
      unit.infiniteHealth = true
      if (Number.isSafeInteger(unit.currentHealth) && unit.currentHealth > 0) unit.currentHealth = 1
      delete unit.healthAuraModifier
    }
  }
}

export function wulinMasterOffer(state: GameState, catalog: Catalog): EventInput | undefined {
  const player = state.players[state.active]
  const required = 7
  if (player.hand.length < required || player.wulinMasterOffered || !catalog.units[wulinMasterId] ||
      !isLivingPlayer(state, player.id)) return
  const held = new Set(player.hand.filter(card => {
    const definition = catalog.cards[card.definitionId]
    return definition?.pack === 'wulin' && definition.type === 'plugin'
  }).map(card => card.definitionId))
  if (held.size < required) return
  const distinct = wulinPluginFamilies(catalog).filter(({ ids }) => ids.some(id => held.has(id))).length
  if (distinct < required) return
  return { type: 'CARD_EFFECT', playerId: player.id, sourceId: player.id, payload: { effects: [{ handler: 'wulin', wulin: 'masterOffer' }] } }
}

function waterfall(env: EffectEnv, remaining: number) {
  const owner = ownerOf(env)
  const options = sample(owner.deck, 3, env.random).map((card, index) =>
    cardOption({ ...card, id: generated(env, card.definitionId, index).id, derived: true, phantom: true }))
  view(env, owner.id, '瀑布修行 · 选择一张幻影复制置于牌堆底', options, { choice: 'waterfall', remaining })
}

function removePlugin(env: EffectEnv, targetId?: string): EventInput | undefined {
  const target = env.findUnit(targetId ?? '')
  if (target?.unit.plugin) return { type: 'PLUGIN_DESTROY', playerId: target.playerId, sourceId: env.source.sourceId,
    targets: [target.unit.id], payload: { pluginId: target.unit.plugin.card.id } }
}

const rules = {
  kamiizumiMark(env) {
    const unit = sourceUnit(env)
    if (unit?.marks) unit.marks.count++
  },
  kamiizumiAttack(env) {
    const unit = sourceUnit(env)
    if (!unit?.marks || unit.marks.count < 3) return
    unit.marks.count -= 3
    return attack(env.source.playerId, unit)
  },
  bayardMark(env) {
    const unit = sourceUnit(env)
    if (!unit?.marks) return
    const volley = env.state.history.some(event => env.state.eventStack.includes(event.id) && event.type === 'SKILL_EFFECT' &&
      event.sourceId === unit.id && (event.context.effects as readonly { wulin?: WulinRule }[] | undefined)?.some(effect => effect.wulin === 'bayardVolley'))
    unit.marks.count += volley ? 2 : 1
  },
  bayardVolley(env) {
    const unit = sourceUnit(env)
    const count = unit?.marks?.count ?? 0
    if (!unit?.marks || !count) return
    unit.marks.count = 0
    return batch(env, Array.from({ length: count }, () => env.emit('CARD_EFFECT', [], {
      effects: [{ handler: 'wulin', wulin: 'bayardPoint' }], effectOrigin: env.origin,
    })))
  },
  bayardPoint(env) {
    const target = env.random(charactersInResolutionOrder(env.state, enemyOf(env).id))
    if (target) return damage(env.source.sourceId, env.source.playerId, target, 1, 'SKILL_DAMAGE')
  },
  smith(env) {
    for (const card of ownerOf(env).hand) {
      const upgrade = env.catalog.cards[card.definitionId].pluginUpgrade
      if (!upgrade) continue
      card.definitionId = upgrade
      card.derived = false
    }
  },
  quixote(env) {
    const unit = sourceUnit(env)
    if (!unit) return
    const owner = ownerOf(env)
    if (env.observed?.targets[0] === owner.id) unit.block = true
    else owner.block = true
  },
  huangdongDamage(env) {
    const unit = sourceUnit(env)
    const { observed } = env
    if (!unit || !observed || observed.pendingValue === undefined || hasInfiniteDamage(observed)) return
    const attack = currentAttack(env.state, ownerOf(env), unit, env.catalog)
    if (attack === Infinity) observed.payload = { ...observed.payload, infiniteDamage: true }
    else observed.pendingValue += Math.max(0, attack)
  },
  muguiying(env) {
    const unit = sourceUnit(env)
    const victimOwner = env.state.fullField
      ? (env.observed?.context.damagedOwner as PlayerId | undefined) ?? env.findUnit(env.observed?.targets[0] ?? '')?.playerId
      : enemyOf(env).id
    if (unit && victimOwner) return attack(env.source.playerId, unit, victimOwner)
  },
  malgana(env) { return publicDeckInsertion(env.source.playerId, env.source.sourceId, generated(env, 'wulin-20')) },
  morganTransfer(env) {
    const unit = sourceUnit(env)
    if (!unit?.plugin) return
    const recipient = env.random(ownerOf(env).units.filter(ally => ally !== unit && isLiving(ally) && !ally.plugin))
    if (recipient) return env.emit('PLUGIN_TRANSFER', [recipient.id], { fromUnitId: unit.id })
  },
  ronin(env) { return atEnd(env, 'releaseBottom') },
  releaseBottom(env) {
    const card = ownerOf(env).deck.at(-1)
    if (card) return env.emit('CARD_EFFECT', [], { releasedCard: { ...card, ...generated(env, card.definitionId) }, randomAnyTarget: true })
  },
  waterfall(env) { waterfall(env, 3) },
  waterfallNext(env) { waterfall(env, Number(env.source.payload.remaining)) },
  disarm(env, change) {
    const target = env.findUnit(change.targetId ?? '')
    if (!target || !isLiving(target.unit)) return
    const stun: EventInput = { type: 'ADD_STUN', sourceId: env.source.sourceId, playerId: target.playerId,
      targets: [target.unit.id], payload: { add: 1, effectOrigin: env.origin } }
    const destroy = removePlugin(env, target.unit.id)
    return destroy ? batch(env, [stun, destroy]) : stun
  },
  overcome(env, change) {
    const target = env.findUnit(change.targetId ?? '')
    if (target) return { type: 'DEATH', playerId: target.playerId, sourceId: target.unit.id,
      targets: [target.unit.id], payload: { destroy: true, effectOrigin: env.origin } }
  },
  trump(env) {
    const owner = ownerOf(env)
    view(env, owner.id, '杀手锏 · 选择如何处理手牌', trumpOptions.map(option => ({
      ...text(option.id, option.label), artwork: option.artwork,
    })), { choice: 'trump' })
  },
  forge(env) {
    const owner = ownerOf(env)
    const hasCopies = owner.deck.some(card => card.definitionId === 'wulin-7')
    const options = hasCopies ? forgeOptions : forgeOptions.slice(0, 1)
    view(env, owner.id, '锻刀 · 选择一项', options.map(option => ({
      ...text(option.id, option.label), artwork: option.artwork,
    })), { choice: 'forge' })
  },
  recover(env) {
    const owner = ownerOf(env)
    const image = owner.image
    if (!image) return
    if (image.recordedHealth === undefined) image.recordedHealth = owner.health
    else owner.health = Math.min(owner.maxHealth, image.recordedHealth)
  },
  vitalPoint(env) {
    const enemy = env.state.fullField ? env.state.players[env.state.active] : enemyOf(env)
    view(env, enemy.id, '死穴 · 选择一项', vitalOptions(env, enemy), { choice: 'vitalPoint' })
  },
  practice(env, change) {
    const target = env.findUnit(change.targetId ?? '')
    if (!target || !isLiving(target.unit)) return
    return env.emit('CARD_EFFECT', [target.unit.id], { wulinPractice: 1 + env.cardDamageBonus, targetOwner: target.playerId })
  },
  sharpen(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (!isLiving(target) || !target.plugin) return
    const plugin = target.plugin
    plugin.durability = plugin.maxDurability
    ownerOf(env).burden.PLAY_CARD = 0
  },
  hotBlood(env) {
    const target = env.random(ownerOf(env).units.filter(isLiving))
    if (target) buff(env, target, 1)
  },
  honor(env) {
    const play = env.observed
    if (!play || play.context.replacedPlay || play.context.returnPlayedCardToDeck) return
    play.context.replacedPlay = true
    play.context.wulinInterceptBy = env.source.playerId
  },
  truce(env) {
    for (const player of Object.values(env.state.players)) {
      if (isLivingPlayer(env.state, player.id)) player.block = true
      for (const unit of player.units.filter(isLiving)) unit.block = true
    }
  },
  ultimatum(env) {
    const owner = ownerOf(env)
    if (owner.id !== env.state.active) return
    if ((owner.wulinPhantomThroughOwnTurn ?? -1) < owner.ownTurns) delete owner.wulinPhantomPlays
    owner.wulinPhantomThroughOwnTurn = owner.ownTurns + 1
  },
  dart(env) {
    const enemy = enemyOf(env)
    const drawn = env.source.payload.drawnCard as Card | undefined
    const replacement = atEnd(env, 'replaceDart')
    const candidates = [
      ...enemy.units.filter(isLiving).map(unit => ({ id: unit.id, health: currentHealthValue(unit) })),
      ...(isLivingPlayer(env.state, enemy.id) ? [{ id: enemy.id, health: enemy.health }] : []),
    ]
    const minimum = Math.min(...candidates.map(item => item.health))
    const target = env.random(candidates.filter(item => item.health === minimum))
    return batch(env, [
      ...(drawn ? [env.emit('CARD_DESTROY', [drawn.id], { card: drawn, fromHand: true })] : []),
      ...(target ? [cardDamage(env, target.id, 1)] : []),
      env.emit('DRAW'),
      ...(replacement ? [replacement] : []),
    ])
  },
  replaceDart(env) { return publicDeckInsertion(env.source.playerId, env.source.sourceId, generated(env, 'wulin-20')) },
  masterOffer(env) {
    const owner = ownerOf(env)
    if (owner.wulinMasterOffered) return
    owner.wulinMasterOffered = true
    const options: ViewOption[] = unitsInResolutionOrder(unscopedEffectState(env.state), owner.id).map(({ unit }) => ({
      id: unit.id, unitId: unit.id, definitionId: unit.definitionId, kind: 'unit', role: 'display',
    }))
    options.push({ id: 'grandmaster:decline', kind: 'text', label: '无事发生', action: 'cancel', role: 'control' })
    view(env, owner.id, '宗师 · 选择要替换的己方随从', options, { choice: 'grandmaster' })
  },
} satisfies Record<string, Rule>

export type WulinRule = keyof typeof rules
export function applyWulinEffect(env: EffectEnv, change: WulinChange) {
  const rule: Rule = rules[change.rule]
  return rule(env, change)
}

function vitalUnits(env: EffectEnv, owner: Player) {
  return alliedPlayers(env.state, owner.id).flatMap(p =>
    p.units.filter(isLiving).map(unit => ({ unit, playerId: p.id })))
}

function vitalOptions(env: EffectEnv, enemy: Player) {
  const available = { energy: enemy.energyCap >= 4, discard: enemy.hand.length >= 4,
    units: vitalUnits(env, enemy).length >= 2, surrender: true }
  return vitalPointOptions.filter(option => available[option.id]).map(option => ({
    ...text(option.id, option.label), artwork: option.artwork,
  }))
}

export function resolveWulinChoice(env: EffectEnv, plan: Choice, option: ViewOption): EventInput | undefined {
  const owner = ownerOf(env)
  if (plan.choice === 'grandmaster') {
    const target = option.kind === 'unit' && unscopedEffectState(env.state).players[owner.id].units.find(unit => unit.id === option.unitId)
    if (target) return { type: 'REPLACE_UNIT', playerId: owner.id, sourceId: target.id, targets: [target.id],
      payload: { definitionId: wulinMasterId, expectedDefinitionId: target.definitionId, allowInactiveReplacement: true,
        retainAttackCount: true } }
    return
  }
  if (plan.choice === 'waterfall' && option.kind === 'card') {
    return batch(env, [deckInsertion(owner.id, env.source.sourceId, option.card, 'bottom'),
      ...((plan.remaining ?? 1) > 1 ? [env.emit('CARD_EFFECT', [], { remaining: plan.remaining! - 1,
        effects: [{ handler: 'wulin', wulin: 'waterfallNext' }] })] : []),
    ])
  }
  if (plan.choice === 'trump') {
    const removed = env.state.removedCards.filter(item => item.owner === owner.id)
    return batch(env, [
      ...owner.hand.map(card => env.emit('CARD_REMOVE', [card.id], { card, fromHand: true })),
      ...(option.id === 'exchange' ? removed.map(({ card }) =>
        handInsertion(owner.id, env.source.sourceId, card, { playerId: owner.id, zone: 'removed' })) : []),
    ])
  }
  if (plan.choice === 'forge') {
    if (option.id === 'copies') return batch(env, [0, 1].map(index =>
      deckInsertion(owner.id, env.source.sourceId, generated(env, 'wulin-7', index), 'bottom')))
    const copies = owner.deck.filter(card => card.definitionId === 'wulin-7')
    const blade = { ...generated(env, 'wulin-7.1'), pluginDurability: copies.length }
    if (copies.length) return batch(env, [
      ...copies.map(card => env.emit('CARD_DESTROY', [card.id], { card, fromDeck: true })),
      handInsertion(owner.id, env.source.sourceId, blade),
    ])
  }
  if (plan.choice === 'vitalPoint' && vitalOptions(env, owner).some(item => item.id === option.id)) {
    if (option.id === 'energy') {
      owner.energyCap -= 4
      owner.energy = Math.min(owner.energy, owner.energyCap)
      owner.wulinEnergyCapPenalty = (owner.wulinEnergyCapPenalty ?? 0) + 4
    }
    if (option.id === 'discard') return batch(env, sample(owner.hand, 4, env.random)
      .map(card => env.emit('DISCARD', [card.id], { card, fromHand: true })))
    if (option.id === 'units') return batch(env, sample(vitalUnits(env, owner), 2, env.random).map(({ unit, playerId }) => ({
      type: 'DEATH', playerId, sourceId: unit.id, targets: [unit.id], payload: { destroy: true },
    })))
    if (option.id === 'surrender') return env.emit('PLAYER_DEATH', [owner.id], { surrender: true })
  }
}

export function wulinTriggerMatches(env: EffectEnv, rule: WulinRule, record: GameEvent, owner: PlayerId, sourceId?: string) {
  const player = env.state.players[owner]
  const target = record.targets[0]
  const blocked = target === 'p1' || target === 'p2' ? env.state.players[target].block : env.findUnit(target)?.unit.block
  const played = player.hand.find(card => card.id === record.sourceId) ?? record.context.card as Card | undefined
  switch (rule) {
    case 'kamiizumiMark':
      return target === sourceId && !record.context.replacedPlay && !record.context.invalidTarget &&
        !!played && env.catalog.cards[played.definitionId].pack === 'wulin'
    case 'bayardMark': return !!blocked && (record.pendingValue ?? 0) > 0
    case 'quixote': return (target === owner || target === sourceId) && !!blocked && (record.pendingValue ?? 0) > 0
    case 'muguiying': return record.sourceId === sourceId && ['wulin-14', 'wulin-14.1'].includes(
      env.findUnit(sourceId ?? '')?.unit.plugin?.card.definitionId ?? '')
    case 'ronin': return !!played?.phantom && !record.context.replacedPlay
    case 'morganTransfer': return !!env.findUnit(sourceId ?? '')?.unit.plugin
    case 'honor': return !record.context.replacedPlay && !record.context.returnPlayedCardToDeck
    case 'ultimatum': return owner === env.state.active
    default: return true
  }
}

export function syncPluginStatuses(state: GameState) {
  for (const player of Object.values(state.players)) for (const unit of player.units) {
    const opponent = unitAt(state.players[other(player.id)], unit.lane)
    const emblem = isLiving(opponent) && opponent.plugin?.card.definitionId
    if (isLiving(unit) && (emblem === 'wulin-4' || emblem === 'wulin-4.1')) unit.stunnedByPlugin = true
    else if (unit.stunnedByPlugin) delete unit.stunnedByPlugin
    if (isLiving(unit) && emblem === 'wulin-4.1') unit.silencedByPlugin = true
    else if (unit.silencedByPlugin) delete unit.silencedByPlugin
  }
}

export function wulinReactions(env: EffectEnv, record: GameEvent, stage: TriggerStage): EventInput[] {
  const target = env.findUnit(record.targets[0])
  const attacker = env.findUnit(record.sourceId)
  if (record.type === 'ATTACK' && stage === 'when') {
    const nunchucks = nunchucksKind(attacker?.unit.plugin?.card.definitionId)
    const victim = record.targets[0]
    const block = victim === 'p1' || victim === 'p2' ? env.state.players[victim].block : target?.unit.block
    if (attacker && isLiving(attacker.unit) && block && nunchucks) {
      return [{ type: 'CARD_EFFECT', playerId: attacker.playerId, sourceId: attacker.unit.id, targets: [victim], payload: {
        wulinNunchucks: nunchucks, observedEventId: record.id,
      } }]
    }
  }
  if (record.type === 'RECEIVE_DAMAGE' && target) {
    const plugin = target.unit.plugin
    const amount = record.pendingValue ?? 0
    if (!plugin || !isLiving(target.unit) || amount <= 0 || record.context.replaced) return []
    const definition = plugin.card.definitionId
    if (stage === 'when' && definition === 'wulin-7.2') {
      record.context.replaced = true
      return [{ type: 'PLUGIN_DECAY', playerId: target.playerId, sourceId: target.unit.id,
        targets: [target.unit.id], payload: { amount: hasInfiniteDamage(record) ? plugin.durability ?? 0 : amount, pluginId: plugin.card.id } }]
    }
    if (stage === 'when' && (definition === 'wulin-17' || definition === 'wulin-17.1')) {
      const count = plugin.guardUses?.turn === env.state.turn ? plugin.guardUses.count : 0
      if (count < 2) return [{ type: 'CARD_EFFECT', playerId: target.playerId, sourceId: target.unit.id,
        targets: [target.unit.id], payload: { wulinArmorRoll: plugin.card.id } }]
    }
  }
  if (record.type === 'SKILL_EFFECT' && stage === 'numeric' && !record.payload.replay && !record.payload.skillFollowUp && isLiving(attacker?.unit)) {
    const plugin = attacker.unit.plugin
    if (plugin?.card.definitionId === 'wulin-11' || plugin?.card.definitionId === 'wulin-11.1') {
      record.pendingValue = (record.pendingValue ?? 1) + 1
      if (plugin.card.definitionId === 'wulin-11') record.context.wulinManual = plugin.card.id
    }
  }
  if (record.type === 'DEATH' && stage === 'post' && attacker?.unit.plugin) {
    const dispose = removePlugin(env, attacker.unit.id)
    return dispose ? [dispose] : []
  }
  return []
}

export function wulinDamageWear(env: EffectEnv, record: GameEvent): EventInput[] {
  if (!(Number(record.settledValue) > 0)) return []
  const target = env.findUnit(record.targets[0])
  const unit = target?.unit
  if (!target || !isLiving(unit) || !unit.plugin || unit.plugin.card.id !== record.context.wulinDamagePlugin) return []
  return [{ type: 'PLUGIN_DECAY', playerId: target.playerId, sourceId: unit.id, targets: [unit.id],
    payload: { amount: record.settledValue, pluginId: unit.plugin.card.id } }]
}
