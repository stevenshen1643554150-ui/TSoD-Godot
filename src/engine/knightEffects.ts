import { alliedPlayers, opponentOf } from './teamBattle'
import { gainEnergy } from './model'
import { cardTargets } from './actions'
import { auraSources, cardDamageBonus, currentAttack, unitKeyword } from './auras'
import { avalonFieldSize } from './avalonEffects'
import { damage, type EffectChange } from './effects'
import { cardOption, deckInsertion, generatedPool, publicDeckInsertion, sample, type EffectEnv as Env } from './effectRuntime'
import { eventChainStepLimit, type CardActivation, type EventInput, type GameEvent, type PlayerId } from './events'
import { matchPackPlayCount } from './matchCardUsage'
import { distinctDiscardedAudio, isLiving, isLivingPlayer, other, targetIdOf, unitAt, unitsInResolutionOrder,
  type Card, type GameState, type Player, type Unit } from './model'
import { createView, viewOptionCount, viewOptionRole, type PendingView, type ViewOption } from './view'

type KnightChange = Extract<EffectChange, { change: 'knight' }>
type Rule = (env: Env, change: KnightChange) => EventInput | undefined | void
type Choice = Extract<PendingView['continuation'], {kind: 'knightChoice'}>['choice']

const copy = (card: Card, source: GameEvent, index = 0): Card =>
  ({ ...card, id: 'generated-card-' + source.id + '-' + index, derived: true })
const sides = (env: Env) => {
  const owner = env.state.players[env.source.playerId]
  return { owner, enemy: env.state.players[opponentOf(env.state, owner.id, env.source.sourceId)] }
}
const batch = (env: Env, events: EventInput[]) => events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const infiltrationActivation = ({ playerId, sourceId }: NonNullable<Unit['infiltration']>[number]): CardActivation =>
  ({ owner: playerId, card: { id: sourceId, definitionId: 'knights-14' } })
const view = (env: Env, title: string, options: ViewOption[], choice: Choice) => {
  if (options.length) env.state.pendingChoice = createView({
    owner: env.source.playerId, title, options, continuation: { kind: 'knightChoice', choice },
  }, env.source.id)
}
const discard = (env: Env, card: Card | undefined, pile: 'fromHand' | 'fromDeck') =>
  card && env.emit('DISCARD', [card.id], { card, [pile]: true })
const forcedAttack = (env: Env, unitId: string | undefined) => {
  const target = unitId && env.findUnit(unitId)
  if (target && isLiving(target.unit)) return {
    type: 'ATTACK' as const, playerId: target.playerId, sourceId: target.unit.id, targets: [], payload: { forced: true },
  }
}
function setDeckImage(env: Env) {
  const { owner } = sides(env)
  const card = env.random(owner.deck.filter(card => env.catalog.cards[card.definitionId].type === 'image'))
  if (card) return env.emit('PLACE_IMAGE', [card.id], { card, fromDeck: true })
}
function bestAttack(env: Env, units: Unit[]) {
  const attack = (unit: Unit) => currentAttack(env.state, env.state.players[env.findUnit(unit.id)!.playerId], unit, env.catalog)
  const highest = Math.max(...units.map(attack))
  return env.random(units.filter(unit => attack(unit) === highest))
}
export function opposingAttack(state: GameState, player: Player, skill: Unit, combat: GameEvent) {
  const opposite = unitAt(state.players[other(player.id)], skill.lane)
  if (!isLiving(opposite)) return
  if (combat.sourceId === opposite.id ||
    (!combat.context.replaced && combat.sourceId === skill.id && state.active === player.id && combat.targets[0] === opposite.id)) {
    return opposite
  }
}
const rules = {
  kai(env) {
    const { owner } = sides(env)
    if (!owner.image) return setDeckImage(env)
    owner.image.durability++
  },
  cleanseHighestOther(env) {
    const target = bestAttack(env, Object.values(env.state.players).flatMap(player => player.units)
      .filter(isLiving).filter(unit => unit.id !== env.source.sourceId))
    if (!target) return
    env.cleanse(target)
    target.silencedUntilCleanse = true
    if (env.origin) (target.effectOrigins ??= {}).silence = env.origin
  },
  galahad(env) {
    const { owner } = sides(env)
    const skill = owner.units.find(unit => unit.id === env.source.sourceId)
    const combat = env.observed
    if (!skill || !combat) return
    const opposite = opposingAttack(env.state, owner, skill, combat)
    if (!opposite) return
    if (combat.sourceId === opposite.id) {
      env.stats(opposite.id, -2)
    } else {
      combat.context.replaced = true
      return forcedAttack(env, opposite.id)
    }
  },
  comboAttack(env) {
    const attacker = env.findUnit(env.source.targets[0])
    if (attacker?.playerId !== env.source.playerId || !isLiving(attacker.unit)) return
    const { unit } = attacker
    const turn = env.state.turn
    const count = unit.extraAttacks?.turn === turn ? unit.extraAttacks.count : 0
    unit.extraAttacks = { turn, count: count + 1 }
  },
  shrapnel(env) {
    const unit = env.findUnit(env.source.sourceId)?.unit
    if (!unit) return
    return batch(env, Array.from({ length: Math.min(eventChainStepLimit, Math.max(0, currentAttack(env.state, sides(env).owner, unit, env.catalog))) }, () =>
      env.emit('SKILL_EFFECT', [], { selfDeath: true, skillFollowUp: true, silentSkillVisual: true,
        effects: [{ handler: 'knight', rule: 'shrapnelPoint' }] })))
  },
  shrapnelPoint(env) {
    const { owner, enemy } = sides(env)
    const target = env.random([...enemy.units.filter(isLiving).map(unit => unit.id),
      ...(isLivingPlayer(env.state, enemy.id) ? [enemy.id] : [])])
    if (target) return damage(env.source.sourceId, owner.id, target, 1, 'SKILL_DAMAGE')
  },
  discardDeckTop(env) { return discard(env, sides(env).owner.deck[0], 'fromDeck') },
  randomAllyStats(env, change) {
    const target = env.random(sides(env).owner.units.filter(isLiving))
    if (target) env.stats(target.id, change.stats?.attack ?? 0, change.stats?.health)
  },
  bedivere(env) {
    const event = env.observed
    const unit = env.findUnit(env.source.sourceId)?.unit
    if (!event || !isLiving(unit) || event.context.replaced || event.targets[0] === unit.id || (event.pendingValue ?? 0) <= 0) return
    const attack = currentAttack(env.state, sides(env).owner, unit, env.catalog)
    if (attack < 1) return
    if (Number.isFinite(attack)) env.stats(unit.id, Math.floor(attack / 2) - attack)
    event.context.replaced = true
  },
  gaheris(env) {
    const { owner } = sides(env)
    const played = owner.hand.find(card => card.id === env.observed?.sourceId)
    if (!played || env.observed?.context.replacedPlay) return
    const options = sample(generatedPool(env.catalog).filter(card => card.type === env.catalog.cards[played.definitionId].type),
      viewOptionCount(owner, 2), env.random)
    if (options.length < 2) return
    view(env, '加荷里斯 · 选择先释放的牌', [
      ...options.map((def, index) => cardOption(copy({ id: '', definitionId: def.id }, env.source, index))),
      { id: 'gaheris:cancel', kind: 'text', label: '取消', action: 'cancel' },
    ], 'releasePair')
  },
  mordred(env) {
    const { owner, enemy } = sides(env)
    const count = distinctDiscardedAudio(owner, env.catalog)
    env.source.message = '莫德雷德记录了 ' + count + '/20 张不同的音轨牌'
    if (count === env.catalog.units[env.findUnit(env.source.sourceId)?.unit.definitionId ?? '']?.discardAudioThreshold) {
      enemy.health = 0
      return { type: 'PLAYER_DEATH', sourceId: env.source.sourceId, playerId: enemy.id, targets: [enemy.id] }
    }
  },
  arthurSkipDraw(env) {
    if (env.observed) env.observed.context.cancelDraw = true
  },
  arthurGainCard(env) {
    if (env.observed?.context.replacedPlay) return
    const picked = env.random(generatedPool(env.catalog))
    if (picked) return env.emit('CARD_EFFECT', [], { addToHand: copy({ id: '', definitionId: picked.id }, env.source) })
  },
  cityBuild: setDeckImage,
  thrownSword(env) {
    const target = bestAttack(env, sides(env).enemy.units.filter(isLiving))
    if (!target) return
    env.cleanse(target)
    return damage(env.source.sourceId, env.source.playerId, target.id, 5 + cardDamageBonus(env.state, env.source.playerId, env.catalog), 'CARD_DAMAGE')
  },
  discardRandomHand(env) { return discard(env, env.random(sides(env).owner.hand), 'fromHand') },
  grail(env, change) {
    if (change.targetId) return env.emit('HEAL', [change.targetId], { amount: 4 + sides(env).owner.discard.length })
  },
  temple(env) {
    const { owner } = sides(env)
    const prior = matchPackPlayCount(env.state, env.catalog, owner.id, 'knights')
    return batch(env, Array.from({ length: Math.min(prior + 1, eventChainStepLimit) }, () => env.emit('CARD_EFFECT', [], {
      effects: [{ handler: 'knight', rule: 'randomAllyStats', stats: { attack: 1, health: 0 } }], effectOrigin: env.origin,
    })))
  },
  sealCity(env) {
    const { owner } = sides(env)
    if (!owner.image) return
    return batch(env, [env.emit('IMAGE_DECAY', [owner.image.card.id]), env.emit('CARD_EFFECT', [], {
      effects: [{ handler: 'knight', rule: 'sealCityLock' }],
    })])
  },
  sealCityLock(env) {
    const { enemy } = sides(env)
    enemy.handEdgeLockThroughOwnTurn = enemy.ownTurns + 1
  },
  royalPresence(env) {
    const observed = env.observed
    if (!observed) return
    const ids = observed.type === 'ATTACK' ? [observed.sourceId] : observed.targets
    const living = ids.filter(id => isLiving(env.findUnit(id)?.unit))
    for (const id of living) env.stats(id, -1)
    if (living.length) return env.emit('HEAL', [env.source.playerId], { amount: 1 })
  },
  retreatAll(env) {
    const { owner } = sides(env)
    const deployed = unitsInResolutionOrder(env.state, owner.id).map(({ unit }) => unit).filter(unit => unit.status !== 'NOT_DEPLOYED')
    gainEnergy(env.state, owner, deployed.length)
    return batch(env, deployed.map(unit => ({ type: 'LEAVE', playerId: owner.id, sourceId: unit.id, targets: [unit.id] })))
  },
  lakeTrip(env) {
    const { owner } = sides(env)
    const images = alliedPlayers(env.state, owner.id).flatMap(p =>
      p.image ? [{ ...env.emit('IMAGE_DECAY', [p.image.card.id]), playerId: p.id }] : [])
    if (!images.length) return
    return batch(env, [...images, env.emit('CARD_EFFECT', [], {
      effects: [{ handler: 'knight', rule: 'lakeTripCopy' }],
    })])
  },
  lakeTripCopy(env) {
    const { enemy } = sides(env)
    const cards = [enemy.deck[0], enemy.discard.at(-1)].filter((card): card is Card => !!card)
    return batch(env, cards.map((card, index) => env.emit('CARD_EFFECT', [], { addToHand: copy(card, env.source, index) })))
  },
  grantSword(env) {
    return env.emit('CARD_EFFECT', [], { addToHand: copy({ id: '', definitionId: 'knights-11.1' }, env.source) })
  },
  grantImmunity(env, change) {
    const unit = change.targetId && env.findUnit(change.targetId)?.unit
    if (unit && isLiving(unit)) unit.cardImmune = true
  },
  lakeLady(env) {
    const { owner } = sides(env)
    const pool = generatedPool(env.catalog)
    const options = sample(pool.filter(card => card.pack === 'knights'), viewOptionCount(owner, 3), env.random)
    if (auraSources(owner, env.catalog, 'vivianeSilence').length) {
      options.push(...sample(pool.filter(card => card.pack === 'avalon'), avalonFieldSize(owner), env.random))
    }
    view(env, '湖仙子 · 选择一张牌加入手牌', options.map((card, index) =>
      cardOption(copy({ id: '', definitionId: card.id }, env.source, index))), 'lakeLady')
  },
  defenses(env) {
    const { owner } = sides(env)
    if (owner.ciphers.length >= 4) return
    const existing = new Set(owner.ciphers.map(card => env.catalog.cards[card.definitionId].name))
    const options = sample(generatedPool(env.catalog).filter(card => card.type === 'cipher' && !existing.has(card.name)),
      Math.min(4, viewOptionCount(owner, 1 + (owner.image?.durability ?? 0))), env.random)
    view(env, '布防 · 选择一张密文', options.map((card, index) =>
      cardOption(copy({ id: '', definitionId: card.id }, env.source, index))), 'setCipher')
  },
  infiltrate(env) {
    const { owner } = sides(env)
    const options = cardTargets(env.state, owner.id, { side: 'enemy', kind: 'unit' }, env.catalog)
      .flatMap(target => {
        const found = env.findUnit(targetIdOf(target))
        return found ? [{ id: found.unit.id, kind: 'unit' as const, definitionId: found.unit.definitionId, unitId: found.unit.id }] : []
      })
    view(env, '莫德雷德内线 · 秘密选择敌方随从', options, 'infiltrate')
  },
  assault(env, change) { return forcedAttack(env, change.targetId) },
  fortify(env) {
    const { owner } = sides(env)
    const image = owner.image
    if (!image) return
    const base = env.catalog.cards[image.card.definitionId].durability!
    if (image.durability < base) image.durability = base
    else return publicDeckInsertion(owner.id, env.source.sourceId, copy(image.card, env.source))
  },
  ancestralEcho(env) {
    const observed = env.observed
    if (observed?.context.deferredDiscard && observed.context.discard) {
      observed.context.discard = false
      return env.emit('DISCARD', [observed.sourceId], { card: observed.context.card })
    }
  },
  legacyWake(env) {
    const { owner } = sides(env)
    const target = env.random(owner.units.filter(unit => unit.status === 'DORMANT'))
    if (!target) return
    target.silencedThroughTurn = env.state.turn
    if (env.origin) (target.effectOrigins ??= {}).silence = env.origin
    return { type: 'WAKE', playerId: owner.id, sourceId: target.id, targets: [target.id], payload: { forced: true } }
  },
  infiltrationDeath(env, change) {
    const unit = env.findUnit(change.targetId ?? '')?.unit
    const observed = env.observed
    if (!unit?.infiltration?.length || !observed || unit.status !== 'ALIVE' ||
        (unit.currentHealth > 0 && !observed.payload.destroy) ||
        unitKeyword(env.state, env.catalog, env.source.playerId, unit, 'tough')) return
    const { owner } = sides(env)
    const count = unit.infiltration.length * 3
    env.source.context.cardActivation = infiltrationActivation(unit.infiltration[0])
    delete unit.infiltration
    return batch(env, owner.discard.slice(-count).reverse().map(card =>
      deckInsertion(owner.id, env.source.sourceId, card, 'random', { playerId: owner.id, zone: 'discard' })))
  },
} satisfies Record<string, Rule>

export type KnightRule = keyof typeof rules

export function applyKnightEffect(env: Env, change: KnightChange): EventInput | void {
  return rules[change.rule](env, change)
}

export function resolveKnightChoice(env: Env, choice: PendingView, option: ViewOption): EventInput[] {
  if (choice.continuation.kind !== 'knightChoice') return []
  const task = choice.continuation.choice
  const { owner } = sides(env)
  if (option.kind === 'unit' && task === 'infiltrate') {
    const target = env.findUnit(option.unitId ?? '')?.unit
    if (target && isLiving(target)) (target.infiltration ??= []).push({
      playerId: owner.id, sourceId: env.source.sourceId, amount: 3 + cardDamageBonus(env.state, owner.id, env.catalog),
    })
  }
  if (option.kind !== 'card') return []
  if (task === 'setCipher') return [env.emit('PLACE_CIPHER', [option.card.id], { card: option.card })]
  if (task === 'lakeLady') {
    const image = owner.image
    return [env.emit('CARD_EFFECT', [], { addToHand: option.card }), ...(image ? [
      env.emit('IMAGE_DESTROY', [image.card.id]),
      ...choice.options.flatMap(item => item.kind === 'card' && item.id !== option.id ?
        [env.emit('CARD_EFFECT', [], { addToHand: item.card })] : []),
    ] : [])]
  }
  if (task === 'releasePair') {
    const skill = env.state.history.find(record => record.id === choice.eventId)
    const played = env.state.history.find(record => record.id === skill?.payload.observedEventId)
    if (!played) return []
    played.context.replacedPlay = true
    const rest = [...choice.options].reverse().flatMap(item =>
      item.kind === 'card' && item.id !== option.id && viewOptionRole(choice, item) === 'inspect' ? [item.card] : [])
    return [option.card, ...rest].map(card => ({
      ...env.emit('CARD_EFFECT', [], { releasedCard: card, randomAnyTarget: true }), sourceId: card.id,
    }))
  }
  return []
}

export function infiltrationEvents(state: GameState, observed: GameEvent): EventInput[] {
  if (observed.type === 'TURN_END') {
    return state.players[observed.playerId].units.flatMap(unit => (unit.infiltration ?? []).map(effect => {
      const hit = damage(effect.sourceId, effect.playerId, observed.playerId, effect.amount, 'CARD_DAMAGE')
      return { ...hit, payload: { ...hit.payload, cardActivation: infiltrationActivation(effect) } }
    }))
  }
  if (observed.type === 'DEATH') {
    const player = state.players[observed.playerId]
    const unit = player.units.find(unit => unit.id === observed.sourceId)
    if (unit?.infiltration?.length) return [{ type: 'CARD_EFFECT', playerId: player.id, sourceId: observed.sourceId, targets: [unit.id],
      payload: { observedEventId: observed.id, effects: [{ handler: 'knight', rule: 'infiltrationDeath', target: 'selected' }] } }]
  }
  return []
}
