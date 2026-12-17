import { alliedPlayers, enemyCharacters, enemySeats, sameSide, opponentOf } from './teamBattle'
import { cardTargets } from './actions'
import { currentAttack } from './auras'
import { sample, type EffectEnv as Env } from './effectRuntime'
import { primaryAttackOutcome } from './damageOutcome'
import { damage, type EffectChange } from './effects'
import type { EventInput, GameEvent, PlayerId, TriggerStage } from './events'
import { charactersInResolutionOrder, currentHealthValue, isLiving, isLivingPlayer, maxHealthOf, other, roundNumber, targetIdOf, unitsInResolutionOrder,
  type Card, type Effect, type GameState, type Player, type Unit } from './model'

type Change = Extract<EffectChange, { change: 'gods' }>
type Rule = (env: Env, change: Change) => EventInput | void
export type GodsRule = 'transformLucifer' | 'luciferStrike' | 'leviathanClaim' | 'leviathanBurst' | 'transformLeviathan' |
  'leviathanRelease' | 'overheal' | 'stunTarget' | 'bottle' | 'gluttony' | 'betrayal' | 'smiteEnemies' | 'reduceOwnSleep' |
  'healingRain' | 'healingRainPoint' | 'wakeShortest' | 'eyes' | 'remielWake' | 'remielDeath' |
  'scheduleRelief' | 'relief' | 'sin' | 'sinCopy' | 'seal' | 'doubleCost' | 'descend' | 'armageddon' | 'divineWill' | 'manna' |
  'eden' | 'forbiddenFruit' | 'baptism' | 'protection' | 'flamingSword' | 'rearmSword' | 'arbitration' |
  'killPlayedTarget' | 'brand' | 'divineGaze' | 'tithe' | 'divineAid' | 'copyEnemyCiphers' |
  'bottledSpirit' | 'blessingEye' | 'graceEye' | 'judgementEye' | 'executionEye'

export function remielDeathSleepChange(state: Pick<GameState, 'round' | 'turn'>, unit: Unit) {
  return { added: roundNumber(state), removed: unit.marks?.count ?? 0 }
}

const owner = (env: Env) => env.state.players[env.source.playerId]
const enemy = (env: Env) => env.state.players[opponentOf(env.state, env.source.playerId, env.source.sourceId)]
const unit = (env: Env) => env.findUnit(env.source.sourceId)?.unit
const effect = (gods: GodsRule, target?: Effect['target']): Effect => ({ handler: 'gods', gods, target })
const follow = (env: Env, gods: GodsRule, targets: string[] = [], payload: EventInput['payload'] = {}) =>
  env.emit('CARD_EFFECT', targets, { effects: [effect(gods, targets.length ? 'selected' : undefined)], effectOrigin: env.origin, ...payload })
const batch = (env: Env, events: EventInput[]) =>
  events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const chars = (env: Env, player: Player) => [...player.units.filter(isLiving).map(unit => unit.id),
  ...(isLivingPlayer(env.state, player.id) ? [player.id] : [])]
const cardDamage = (env: Env, target: string, base: number) =>
  damage(owner(env).id, owner(env).id, target, base + env.cardDamageBonus, 'CARD_DAMAGE')
const skillDamage = (env: Env, target: string, amount: number) =>
  damage(env.source.sourceId, owner(env).id, target, amount, 'SKILL_DAMAGE')
const heal = (env: Env, id: string, amount: number) => env.emit('HEAL', [id], { amount })
const forUnit = (env: Env, type: EventInput['type'], target: Unit, payload?: EventInput['payload']): EventInput =>
  ({ type, sourceId: target.id, playerId: env.findUnit(target.id)!.playerId, targets: [target.id], payload })
const death = (env: Env, target: Unit) => forUnit(env, 'DEATH', target, { destroy: true, effectSourceId: env.source.sourceId })
const mark = (env: Env, target: Unit, allowDormantMarks = false) => env.emit('CARD_EFFECT', [target.id], {
  effects: [{ handler: 'addMarks', amount: 1, target: 'selected' }], effectOrigin: env.origin, allowDormantMarks,
})
const token = (env: Env, number: string | number, index = 0): Card => ({
  id: 'generated-card-' + env.source.id + '-' + index, definitionId: 'gods-' + number, derived: true,
})
const clone = (env: Env, card: Card, index: number): Card =>
  ({ ...card, id: 'generated-card-' + env.source.id + '-' + index, derived: true })
const cipher = (env: Env, card: Card, force = false) => env.emit('PLACE_CIPHER', [card.id], { card, force })
const add = (env: Env, card: Card) => env.emit('CARD_EFFECT', [], { addToHand: card })
const rearm = (env: Env, number: string | number) => cipher(env, token(env, number))
const destroyCipher = (env: Env, player: Player, card: Card): EventInput =>
  ({ type: 'CIPHER_DESTROY', playerId: player.id, sourceId: card.id, targets: [card.id], payload: { card, fromCipher: true } })
const transform = (env: Env, target: Unit, definitionId: string) =>
  forUnit(env, 'REPLACE_UNIT', target, { definitionId, expectedDefinitionId: target.definitionId })

function schedule(env: Env, gods: GodsRule, targetId: string, turnOwner = env.state.active, stage: 'when' | 'after' = 'after') {
  env.state.turnEndEffects.push({
    id: env.source.id, turnOwner, playerId: owner(env).id, sourceId: env.source.sourceId, targetId,
    effect: effect(gods, 'selected'), origin: env.origin, stage,
  })
}
function arm(env: Env, kind: 'nextHeal' | 'turnPlay' | 'evade', targetId: string, gods?: GodsRule) {
  (env.state.timedEffects ??= []).push({
    id: env.source.id, kind, playerId: owner(env).id, turn: env.state.turn, sourceId: env.source.sourceId,
    targetId, origin: env.origin, effect: effect(gods ?? 'divineGaze'),
  })
}

const rules: Record<GodsRule, Rule> = {
  transformLucifer(env) {
    const source = unit(env)
    if (isLiving(source)) return transform(env, source, 'gods-1.1')
  },
  luciferStrike(env) {
    const source = unit(env)
    if (!source?.marks) return
    source.marks.count = 0
    return skillDamage(env, enemy(env).id, 7)
  },
  leviathanClaim(env) {
    const play = env.observed
    const source = unit(env)
    const original = play?.context.card as Card | undefined
    if (!isLiving(source) || !play || !original || play.context.removedOnUse) return
    play.context.removedOnUse = true
    return batch(env, [env.emit('CARD_REMOVE', [original.id], { card: original }), mark(env, source)])
  },
  leviathanBurst(env) {
    const source = unit(env)
    if (!isLiving(source)) return
    const rival = enemy(env)
    const targets = charactersInResolutionOrder(env.state, rival.id)
    const damageBatch = batch(env, targets.map(target => skillDamage(env, target, 3)))
    return batch(env, [...(damageBatch ? [damageBatch] : []), follow(env, 'transformLeviathan')])
  },
  transformLeviathan(env) {
    const source = unit(env)
    if (isLiving(source) && source.definitionId === 'gods-liweitan') return transform(env, source, 'gods-2.1')
  },
  leviathanRelease(env) {
    const removed = env.random(env.state.removedCards.filter(item => item.owner === owner(env).id))?.card
    if (removed) {
      return { type: 'CARD_EFFECT', playerId: owner(env).id, sourceId: removed.id,
        payload: { releasedCard: removed, preferredTarget: env.source.sourceId, randomAnyTarget: true, copyOnPlace: true } }
    }
  },
  overheal(env) {
    const amount = overflow(env, env.observed)
    const target = env.random(enemy(env).units.filter(isLiving))
    if (target && amount > 0) return skillDamage(env, target.id, amount)
  },
  stunTarget(env) {
    const target = env.findUnit(env.observed?.targets[0] ?? '')
    if (target && isLiving(target.unit)) {
      return { type: 'ADD_STUN', sourceId: env.source.sourceId, playerId: target.playerId, targets: [target.unit.id],
        payload: { add: 1, effectOrigin: env.origin } }
    }
  },
  bottle(env) { return add(env, token(env, 20)) },
  gluttony(env) {
    const defender = env.findUnit(env.observed?.targets[0] ?? '')
    if (!defender || !isLiving(defender.unit)) return
    const attackerId = env.source.sourceId
    const defenderId = defender.unit.id
    const amount = currentHealthValue(defender.unit)
    const strikes = unitsInResolutionOrder(env.state).flatMap(({ unit }) => {
      if (unit.id === defenderId) return [skillDamage(env, defenderId, amount)]
      if (unit.id === attackerId) return [damage(defenderId, defender.playerId, attackerId, amount, 'SKILL_DAMAGE')]
      return []
    })
    return batch(env, strikes)
  },
  betrayal(env) {
    const player = enemy(env)
    const attacker = env.random(player.units.filter(isLiving))
    const target = attacker && env.random(chars(env, player).filter(id => id !== attacker.id))
    if (attacker && target) return { type: 'ATTACK', playerId: player.id, sourceId: attacker.id, targets: [target],
      payload: { forced: true, forcedTarget: target, allowFriendly: true } }
  },
  smiteEnemies(env) {
    const targets = unitsInResolutionOrder(env.state, enemy(env).id).map(({ unit }) => unit).filter(isLiving)
    return batch(env, targets.map(target => death(env, target)))
  },
  reduceOwnSleep(env) {
    const source = unit(env)
    if (source?.status === 'DORMANT') return forUnit(env, 'REMOVE_SLEEP', source)
  },
  healingRain(env) {
    return batch(env, Array.from({ length: 3 }, () => follow(env, 'healingRainPoint')))
  },
  healingRainPoint(env) {
    const player = owner(env)
    const all = chars(env, player)
    const wounded = all.filter(target => missingHealth(env, target) > 0)
    const target = env.random(wounded.length ? wounded : all)
    if (target) return heal(env, target, 2)
  },
  wakeShortest(env) {
    const candidates = owner(env).units.filter(item => item.id !== env.source.sourceId && item.status === 'DORMANT')
    const minimum = Math.min(...candidates.map(item => item.sleep))
    const target = env.random(candidates.filter(item => item.sleep === minimum))
    if (target) return forUnit(env, 'WAKE', target, { forced: true })
  },
  eyes(env) {
    const source = unit(env)
    if (!source?.marks) return
    delete source.marks
    return batch(env, ['21', '21.1', '21.2', '21.3'].map((number, index) => cipher(env, token(env, number, index), true)))
  },
  remielWake(env) {
    const source = unit(env)
    if (!source) return
    return batch(env, [mark(env, source, true), ...(source.status === 'DORMANT' && env.observed?.sourceId !== source.id
      ? [forUnit(env, 'REMOVE_SLEEP', source)] : [])])
  },
  remielDeath(env) {
    const source = unit(env)
    if (!source || source.status !== 'DORMANT') return
    const { added, removed } = remielDeathSleepChange(env.state, source)
    return batch(env, [forUnit(env, 'ADD_SLEEP', source, { amount: added }),
      ...(removed ? [forUnit(env, 'REMOVE_SLEEP', source, { amount: removed })] : [])])
  },
  scheduleRelief(env, change) {
    if (change.targetId) schedule(env, 'relief', change.targetId, env.state.active, 'when')
  },
  relief(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (isLiving(target)) return heal(env, target.id, maxHealthOf(target))
  },
  sin(env) { return batch(env, [follow(env, 'sinCopy'), follow(env, 'sinCopy')]) },
  sinCopy(env) {
    const original = env.random(enemySeats(env.state, owner(env).id).flatMap(id => env.state.players[id].deck))
    if (original) return add(env, clone(env, original, 0))
  },
  seal(env) {
    const target = env.random(enemy(env).units.filter(item => item.status === 'DORMANT'))
    if (target) return forUnit(env, 'ADD_SLEEP', target)
  },
  doubleCost(env) {
    const receipt = env.observed
    if (!receipt) return
    receipt.context.allowEnergyOverdraft = true
    return env.emit('CARD_EFFECT', [], { effects: [{ handler: 'modifyEventValue', operation: 'multiply', amount: 2 }],
      observedEventId: receipt.id, effectOrigin: env.origin })
  },
  descend(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (target?.status === 'DORMANT' && target.sleep <= 2) return forUnit(env, 'WAKE', target, { forced: true })
  },
  armageddon(env) {
    const allies = owner(env).units.filter(isLiving)
    const opponents = sample(enemy(env).units.filter(isLiving), allies.length, env.random)
    const selected = new Set([...allies, ...opponents].map(target => target.id))
    const targets = unitsInResolutionOrder(env.state).map(({ unit }) => unit).filter(unit => selected.has(unit.id))
    return batch(env, targets.map(target => death(env, target)))
  },
  divineWill(env) {
    const player = enemy(env)
    const selected = sample(player.ciphers, 2, env.random)
    const ciphers = player.ciphers.filter(card => selected.includes(card))
    return batch(env, [...ciphers.map(card => destroyCipher(env, player, card)), ...(player.image
      ? [{ type: 'IMAGE_DESTROY' as const, playerId: player.id, sourceId: player.image.card.id, targets: [player.image.card.id] }]
      : [])])
  },
  manna(env) { arm(env, 'nextHeal', owner(env).id) },
  eden(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (!isLiving(target)) return
    target.taunt = true
    env.stats(target.id, 0, 3)
  },
  forbiddenFruit(env) {
    const target = env.observed?.targets[0]
    if (target) return cardDamage(env, target, 7)
  },
  baptism(env) {
    const play = env.observed
    if (!play || !env.state.players[play.playerId].hand.some(card => card.id === play.sourceId)) return
    play.context.replacedPlay = true
    play.context.returnPlayedCardToDeck = true
  },
  protection(env) {
    if (!env.observed || env.observed.context.replaced) return
    env.observed.context.replaced = true
    return cardDamage(env, owner(env).id, 4)
  },
  flamingSword(env) {
    const target = env.random(env.state.fullField ? enemyCharacters(env.state, owner(env).id) : chars(env, enemy(env)))
    if (!target) return
    return batch(env, [cardDamage(env, target, 4), follow(env, 'rearmSword')])
  },
  rearmSword(env) {
    if (env.source.targets.length) return rearm(env, 13)
    if (alliedPlayers(env.state, owner(env).id).some(p => p.ciphers.length)) schedule(env, 'rearmSword', owner(env).id)
  },
  arbitration(env) { arm(env, 'turnPlay', owner(env).id, 'killPlayedTarget') },
  killPlayedTarget(env) {
    const target = env.findUnit(env.observed?.targets[0] ?? '')?.unit
    if (isLiving(target)) return death(env, target)
  },
  brand(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (target) return mark(env, target)
  },
  divineGaze(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (isLiving(target)) arm(env, 'evade', target.id)
  },
  tithe(env) {
    const image = owner(env).image
    if (image && env.observed && !env.observed.context.replaced) {
      env.observed.context.replaced = true
      return env.emit('IMAGE_DECAY', [image.card.id])
    }
  },
  divineAid(env) {
    return batch(env, [...owner(env).ciphers.map(card => destroyCipher(env, owner(env), card)), follow(env, 'copyEnemyCiphers')])
  },
  copyEnemyCiphers(env) { return batch(env, enemySeats(env.state, owner(env).id).flatMap(id => env.state.players[id].ciphers).map((card, index) => cipher(env, clone(env, card, index)))) },
  bottledSpirit(env, change) {
    if (change.targetId === owner(env).id) return heal(env, owner(env).id, 5)
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (isLiving(target)) target.tough = true
  },
  blessingEye(env) {
    if (!env.observed || env.observed.context.replaced) return
    env.observed.context.replaced = true
    return batch(env, [cardDamage(env, owner(env).id, 4), rearm(env, 21)])
  },
  graceEye(env) {
    const target = env.random(owner(env).deck.filter(card => env.catalog.cards[card.definitionId].type === 'audio'))
    return batch(env, [...(target ? [env.emit('DRAW', [], { cardId: target.id })] : []), rearm(env, '21.1')])
  },
  judgementEye(env) {
    const target = env.random(env.state.fullField ? enemyCharacters(env.state, owner(env).id) : chars(env, enemy(env)))
    return batch(env, [...(target ? [cardDamage(env, target, 4)] : []), rearm(env, '21.2')])
  },
  executionEye(env) {
    if (!env.observed) return
    return batch(env, [env.emit('CARD_EFFECT', [], { effects: [{ handler: 'modifyEventValue', operation: 'add', amount: 99 }],
      observedEventId: env.observed.id, effectOrigin: env.origin }), rearm(env, '21.3')])
  },
}

export function applyGodsEffect(env: Env, change: Change) { return rules[change.rule](env, change) }

function missingHealth(env: Env, id: string) {
  const player = env.state.players[id as PlayerId]
  if (player) return player.maxHealth - player.health
  const target = env.findUnit(id)?.unit
  return isLiving(target) ? maxHealthOf(target) - target.currentHealth : Infinity
}
function overflow(env: Env, record?: GameEvent) {
  return record ? Math.max(0, (record.pendingValue ?? 0) - Math.max(0, missingHealth(env, record.targets[0]))) : 0
}
export type GodsGate = 'selfTargetedPlay' | 'overheal' | 'enemyUnit' | 'attackMissedKill' | 'enemyTurn' | 'selfHeal' | 'shaliyeMark' | 'energyTwo' |
  'enemyCharacter' | 'moreCiphers' | 'attackPending' | 'health15' | 'imageDamage' | 'attackHealth20' | 'health15Damage' |
  'health10' | 'health5Damage'

export function godsTriggerMatches(env: Env, gate: GodsGate, observed: GameEvent, playerId: PlayerId, sourceId?: string) {
  const player = env.state.players[playerId]
  const target = observed.targets[0]
  const found = env.findUnit(target)
  const targetPlayer = env.state.players[target as PlayerId]
  const pending = (observed.pendingValue ?? 0) > 0 && !observed.context.replaced
  switch (gate) {
    case 'selfTargetedPlay': return target === sourceId && !observed.context.invalidTarget && !observed.context.replacedPlay && !!observed.context.card &&
      !observed.context.removedOnUse
    case 'overheal': return target !== sourceId && overflow(env, observed) > 0
    case 'enemyUnit': return !observed.context.replaced && found?.playerId === other(playerId) && isLiving(found.unit)
    case 'attackMissedKill': return !observed.context.replaced && found?.playerId === other(playerId) &&
      isLiving(found.unit) && !primaryAttackOutcome(env.state, observed)?.kill
    case 'enemyTurn': return env.state.active !== playerId
    case 'selfHeal': return target === sourceId && (observed.pendingValue ?? 0) > 0
    case 'shaliyeMark': return env.state.active === playerId && !!env.findUnit(sourceId ?? '')?.unit.marks
    case 'energyTwo': return (observed.pendingValue ?? 0) >= 2
    case 'enemyCharacter': return !observed.context.invalidTarget && !observed.context.replacedPlay && (targetPlayer?.id === other(playerId) ||
      (found?.playerId === other(playerId) && isLiving(found.unit)))
    case 'moreCiphers': {
      const opponent = env.state.players[env.state.fullField ? observed.playerId : other(playerId)]
      const played = opponent.hand.find(card => card.id === observed.sourceId)
      return !!played && !observed.context.replacedPlay && env.catalog.cards[played.definitionId].type !== 'cipher' &&
        alliedPlayers(env.state, playerId).flatMap(p => p.ciphers).length > alliedPlayers(env.state, opponent.id).flatMap(p => p.ciphers).length
    }
    case 'attackPending': return !!target && !observed.context.replaced
    case 'health15': return player.health <= 15
    case 'imageDamage': return pending && !!player.image?.durability
    case 'attackHealth20': return !!target && !observed.context.replaced && player.health <= 20
    case 'health15Damage': return pending && player.health <= 15
    case 'health10': return player.health <= 10
    case 'health5Damage': return pending && player.health <= 5
  }
}

export function godsReactions(env: Env, event: GameEvent, stage: TriggerStage): EventInput[] {
  const reactions: EventInput[] = []
  const target = event.targets[0]
  const targetOwner = env.state.players[target as PlayerId]?.id ?? env.findUnit(target)?.playerId
  for (const timed of env.state.timedEffects ?? []) {
    const common = { observedEventId: event.id, effectOrigin: timed.origin }
    if (timed.kind === 'turnPlay' && timed.turn === env.state.turn && event.type === 'PLAY_CARD' && stage === 'after' &&
        timed.playerId === event.playerId && !event.context.invalidTarget && !event.context.replacedPlay && isLiving(env.findUnit(target)?.unit)) {
      reactions.push({ type: 'CARD_EFFECT', playerId: timed.playerId, sourceId: timed.sourceId, targets: [target],
        payload: { ...common, effects: [timed.effect] } })
    }
    if (timed.kind === 'nextHeal' && timed.turn === env.state.turn && event.type === 'HEAL' && stage === 'numeric' &&
        targetOwner && (env.state.fullField ? sameSide(env.state, timed.playerId, targetOwner) : timed.playerId === targetOwner) && (event.pendingValue ?? 0) > 0) {
      reactions.push({ type: 'CARD_EFFECT', playerId: timed.playerId, sourceId: timed.sourceId,
        payload: { ...common, consumeTimed: timed.id, effects: [{ handler: 'modifyEventValue', operation: 'multiply', amount: 2 }] } })
    }
  }
  return reactions
}

export function claimsPlayedCard(env: Env, record: GameEvent) {
  const receiver = env.findUnit(record.targets[0])
  return receiver?.playerId === record.playerId && isLiving(receiver.unit) &&
    env.catalog.units[receiver.unit.definitionId].skills.passive?.some(trigger => trigger.godsGate === 'selfTargetedPlay')
}

function raiseOriginalHealth(unit: Unit, health: number) {
  const gain = health - (unit.baseMaxHealth + unit.permanentHealthModifier)
  if (gain <= 0) return
  unit.baseMaxHealth += gain
  const transfer = Math.min(gain, Math.max(0, unit.temporaryHealthModifier + (unit.lifeStats?.health ?? 0)))
  const lifeTransfer = Math.min(transfer, Math.max(0, unit.lifeStats?.health ?? 0))
  if (unit.lifeStats) unit.lifeStats.health -= lifeTransfer
  unit.temporaryHealthModifier -= transfer - lifeTransfer
}

export function applySavedHealthRecord(unit: Unit) {
  if (unit.infiniteHealth) return
  if (unit.healthRecord === undefined) return
  raiseOriginalHealth(unit, unit.healthRecord)
  delete unit.healthRecord
}

export function retainHealthGain(unit: Unit) {
  if (unit.infiniteHealth) return
  applySavedHealthRecord(unit)
  raiseOriginalHealth(unit, unit.currentHealth - (unit.healthAuraModifier ?? 0))
}
