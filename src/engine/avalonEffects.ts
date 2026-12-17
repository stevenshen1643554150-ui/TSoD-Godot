import { ownerOfUnit, unitAtSeat, alliedPlayers, opponentOf, scopedEffectState } from './teamBattle'
import { damage, type EffectChange } from './effects'
import { crystalBallId, observedMerlinId, recordCrystalBall } from './crystalBall'
import { cardOption, deckInsertion, deckOrder, generatedPool, handInsertion, sample, type EffectEnv } from './effectRuntime'
import type { EventInput, GameEvent, PlayerId } from './events'
import { charactersInResolutionOrder, hasLivingBard, isDerivedCard, isLiving, isSilenced, maxHealthOf, other, roundNumber, unitAt,
  type Card, type CardDefinition, type Catalog, type GameState, type Player, type Unit } from './model'
import { createView, type PendingView, type ViewOption } from './view'

type AvalonChange = Extract<EffectChange, { change: 'avalon' }>
type Rule = (env: EffectEnv, change: AvalonChange) => void | EventInput
type Choice = Extract<PendingView['continuation'], { kind: 'avalonChoice' }>['choice']

const seats = (env: EffectEnv) => {
  const owner = env.state.players[env.source.playerId]
  return { owner, enemy: env.state.players[opponentOf(env.state, owner.id, env.source.sourceId)] }
}
const generated = (env: EffectEnv, definitionId: string): Card =>
  ({ id: 'generated-card-' + env.source.id + '-' + definitionId, definitionId, derived: true })
const batch = (env: EffectEnv, events: EventInput[]) => events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const view = (env: EffectEnv, title: string, options: ViewOption[], choice?: Choice) => {
  if (options.length) env.state.pendingChoice = createView({ owner: env.source.playerId, title, options,
    continuation: choice ? { kind: 'avalonChoice', choice } : { kind: 'none' } }, env.source.id)
}
const selectUnit = (env: EffectEnv, targetId?: string) => env.findUnit(targetId ?? '')
const namedBards = (player: Player) => player.units.filter(unit => unit.definitionId === 'avalon-taliesin')
export const uniqueDeck = (cards: readonly Card[]) => new Set(cards.map(card => card.definitionId)).size === cards.length

function forcedAttack(env: EffectEnv, unitId: string, targetId: string): EventInput | undefined {
  const attacker = selectUnit(env, unitId)
  if (!attacker) return
  return { type: 'ATTACK', playerId: attacker.playerId, sourceId: unitId,
    payload: { forced: true, forcedTarget: targetId, allowFriendly: true } }
}

function reducePlayerMaxHealth(player: Player, amount: number) {
  player.maxHealth = Math.max(1, player.maxHealth - amount)
  player.health = Math.min(player.health, player.maxHealth)
}

function setDamageValue(env: EffectEnv, value: number) {
  if (env.observed && env.observed.payload.infiniteDamage !== true) env.observed.pendingValue = Math.max(0, value)
}

const rules = {
  merlin(env) {
    const { enemy } = seats(env)
    view(env, '梅林 · 选择一张牌使其无效', [...enemy.hand, ...enemy.deck.slice(0, 1)].map(cardOption), 'merlin')
  },
  merlinMarks(env) {
    const unit = selectUnit(env, env.source.sourceId)?.unit
    if (!isLiving(unit) || !unit.marks) return
    unit.marks.count = seats(env).owner.avalonOrKnightsPlayedTurn === env.state.turn
      ? Math.min(unit.marks.limit ?? Infinity, unit.marks.count + 1) : 0
  },
  merlinTransform(env) {
    return env.emit('REPLACE_UNIT', [env.source.sourceId], {
      definitionId: observedMerlinId, expectedDefinitionId: 'avalon-merlin',
    })
  },
  merlinCrystalBall(env) {
    return handInsertion(env.source.playerId, env.source.sourceId, { ...generated(env, crystalBallId), phantom: true })
  },
  recordCrystalBall(env) {
    const card = (env.source.payload.releasedCard ?? env.source.payload.card) as Card | undefined
    recordCrystalBall(env.state, env.source.playerId, env.source.sourceId, card?.id)
  },
  greenKnight(env) {
    const unit = selectUnit(env, env.source.sourceId)?.unit
    if (!isLiving(unit)) return
    const lost = maxHealthOf(unit) - unit.currentHealth
    if (lost <= 0) return
    unit.temporaryHealthModifier -= lost
    setDamageValue(env, (env.observed?.pendingValue ?? 0) - lost)
  },
  elaineGrail(env) {
    const grail = { ...generated(env, 'knights-5'), phantom: true } as const
    return handInsertion(env.source.playerId, env.source.sourceId, grail)
  },
  agravain(env) {
    for (const card of seats(env).owner.hand) card.derived = !isDerivedCard(card)
  },
  pellinore(env) {
    const unit = selectUnit(env, env.source.sourceId)?.unit
    const cards = seats(env).owner.deck.slice(0, 3)
    if (!unit || cards.length < 3) return
    unit.pellinoreKeywords = { turn: env.state.turn, sweep: cards.some(card => card.definitionId === 'knights-5'),
      prudent: uniqueDeck(cards) }
    view(env, '佩里诺尔 · 查看牌堆顶的三张牌', cards.map(cardOption))
  },
  balin(env) { setDamageValue(env, 2 * (env.observed?.pendingValue ?? 0)) },
  taliesin(env) {
    const { owner } = seats(env)
    const unit = selectUnit(env, env.source.sourceId)?.unit
    if (!unit || owner.ciphers.length >= 4) return
    const options = Object.values(env.catalog.cards).filter(card => card.id.startsWith('avalon-poem-') &&
      !unit.taliesinPoems?.includes(card.id) && !owner.ciphers.some(item => item.definitionId === card.id))
    if (!options.length) return
    if (env.source.payload.replay) {
      // The original active action already recorded its use and paid the cost.
      const uses = unit.skillUses ??= { turn: 0, game: 0 }
      const limit = env.catalog.units[unit.definitionId]?.skills.active?.perGame ?? Infinity
      if (uses.game >= limit) return
      uses.turn++
      uses.game++
    }
    view(env, '塔利埃辛 · 选择一张诗歌布置为密文', options.map(card => cardOption(generated(env, card.id))), 'taliesin')
  },
  morganaTurn(env) {
    const { owner } = seats(env)
    owner.avalonPendingExtraTurns = (owner.avalonPendingExtraTurns ?? 0) + 1
  },
  oberon(env) {
    const { owner, enemy } = seats(env)
    const cards = sample(enemy.hand.filter(card => !card.phantom), 3, env.random)
    if (!cards.length) return
    env.state.pendingChoice = createView({ owner: owner.id, title: '奥伯伦 · 选择一张牌变为幻影',
      options: cards.map(cardOption), continuation: { kind: 'phantomizeViewed', playerId: enemy.id } }, env.source.id)
  },
  battleOfTrees(env) {
    for (const unit of alliedPlayers(env.state, seats(env).owner.id).flatMap(namedBards)) unit.permanentAttackModifier += 4
  },
  songOfWind(env) {
    return batch(env, Array.from({ length: 3 }, () => env.emit('DRAW', [], { avalonWind: true })))
  },
  spoilsOfAnnwn(env) {
    for (const unit of alliedPlayers(env.state, seats(env).owner.id).flatMap(namedBards)) unit.baseSleep = Math.max(0, unit.baseSleep - 1)
  },
  chiefBard(env) {
    const { owner } = seats(env)
    owner.energyCap++
    owner.energyLimit = (owner.energyLimit ?? 7) + 1
    owner.avalonEnergyCapBonus = (owner.avalonEnergyCapBonus ?? 0) + 1
    owner.avalonBardOverflow = true
  },
  caerSidi(env) {
    const { owner } = seats(env)
    return batch(env, alliedPlayers(env.state, owner.id).flatMap(player =>
      player.units.filter(unit => unit.status === 'DORMANT').map(unit => ({
        type: 'WAKE' as const, playerId: player.id, sourceId: unit.id, targets: [unit.id], payload: { forced: true },
      }))))
  },
  songOfWorlds(env) { seats(env).owner.avalonWorlds = true },
  chairOfCeridwen(env) { seats(env).owner.avalonChair = true },
  deathOmen(env, change) {
    if (!change.targetId) return
    const { owner, enemy } = seats(env)
    const turnOwner = env.state.fullField ? env.findUnit(change.targetId)?.playerId : enemy.id
    if (!turnOwner) return
    env.state.turnEndEffects.push({ id: env.source.id, turnOwner, playerId: owner.id,
      sourceId: env.source.sourceId, targetId: change.targetId, stage: 'after', origin: env.origin,
      effect: { handler: 'destroyUnit', target: 'selected' } })
  },
  swordInStone(env, change) { if (change.targetId) env.stats(change.targetId, 2, 2, true) },
  strangeBeast(env) {
    const { owner } = seats(env)
    const fallen = selectUnit(env, env.observed?.sourceId)?.unit
    if (!fallen || !owner.image) return
    return batch(env, [
      { type: 'REMOVE_SLEEP', playerId: owner.id, sourceId: fallen.id, targets: [fallen.id] },
      env.emit('IMAGE_DECAY', [owner.image.card.id]),
    ])
  },
  beheadingChallenge(env) { return handInsertion(env.source.playerId, env.source.sourceId, generated(env, 'avalon-4.1')) },
  returnBlow(env, change) {
    const { owner } = seats(env)
    if (change.targetId) return damage(env.source.sourceId, owner.id, change.targetId,
      Math.max(roundNumber(env.state), owner.discard.length) + env.cardDamageBonus, 'CARD_DAMAGE')
  },
  lakeReflection(env) {
    const { owner } = seats(env)
    return batch(env, owner.ciphers.map(card => handInsertion(owner.id, env.source.sourceId, card, { playerId: owner.id, zone: 'cipher' })))
  },
  vanity(env) {
    const { owner, enemy } = seats(env)
    owner.avalonNextTurnEnergy = (owner.avalonNextTurnEnergy ?? 0) + enemy.energy
    owner.avalonNextTurnOverflow = true
  },
  selfDestruct(env) {
    return { type: 'PLAYER_DEATH', playerId: env.state.active, sourceId: env.source.sourceId,
      targets: [env.state.active], payload: { destroyPlayer: true } }
  },
  unforeseenFuture(env) {
    const { owner } = seats(env)
    return deckOrder(owner.id, env.source.sourceId, [...owner.deck.slice(-3), ...owner.deck.slice(0, -3)])
  },
  defy(env) {
    view(env, '抗命意味着毁灭 · 选择敌方牌手必须进行的行为', [
      { id: 'ATTACK', kind: 'text', label: '攻击', action: 'confirm' },
      { id: 'SWAP', kind: 'text', label: '换位', action: 'confirm' },
      { id: 'PLAY_CARD', kind: 'text', label: '使用牌', action: 'confirm' },
    ], 'defy')
  },
  blindLove(env) {
    if (env.observed) return forcedAttack(env, env.observed.targets[0], env.observed.sourceId)
  },
  wisdom(env) { setDamageValue(env, 2 * (env.observed?.pendingValue ?? 0)) },
  pawn(env, change) {
    const attacker = selectUnit(env, change.targetId)
    if (!attacker) return
    const choices = (env.state.fullField ? charactersInResolutionOrder(env.state) : [...charactersInResolutionOrder(env.state, attacker.playerId),
      ...charactersInResolutionOrder(env.state, other(attacker.playerId))]).filter(id => id !== attacker.unit.id)
    const target = env.random(choices)
    if (target) return batch(env, [forcedAttack(env, attacker.unit.id, target),
      forcedAttack(env, attacker.unit.id, env.state.fullField ? opponentOf(env.state, attacker.playerId, attacker.unit.id) : seats(env).enemy.id)].filter((attack): attack is EventInput => !!attack))
  },
  duel(env, change) {
    const attacker = selectUnit(env, change.targetId)
    if (!attacker || !isLiving(attacker.unit)) return
    const opposite = unitAtSeat(env.state, opponentOf(env.state, attacker.playerId, attacker.unit.id), attacker.unit.lane)
    if (!isLiving(opposite)) return
    return env.emit('CARD_EFFECT', [attacker.unit.id, opposite.id], { avalonDuel: true })
  },
  calamity(env) {
    const { enemy } = seats(env)
    if (enemy.hand.some(card => card.definitionId === 'avalon-14.1')) reducePlayerMaxHealth(enemy, Math.ceil(enemy.maxHealth / 2))
    return deckInsertion(enemy.id, env.source.sourceId, generated(env, 'avalon-14.1'))
  },
  maggot(env) {
    const { owner } = seats(env)
    const card = env.source.payload.card as Card | undefined
    const play = env.state.history.find(item => item.id === env.source.parentId && item.type === 'PLAY_CARD')
    if (!play || !card) return
    play.context.destroyedByEffect = true
    if (!owner.cardsUsedThisTurn) return env.emit('CARD_DESTROY', [card.id], { card })
    return batch(env, [env.emit('TURN_END', [], { advanceTurn: true }), deckInsertion(owner.id, env.source.sourceId, card)])
  },
  hex(env, change) {
    const unit = selectUnit(env, change.targetId)?.unit
    if (!isLiving(unit)) return
    unit.silencedUntilCleanse = true
    if (env.origin) (unit.effectOrigins ??= {}).silence = env.origin
    env.stats(unit.id, 3, 3)
  },
  loyalty() {},
  mercy(env, change) {
    const target = selectUnit(env, change.targetId)
    if (target && uniqueDeck(seats(env).owner.deck)) return { type: 'WAKE', playerId: target.playerId,
      sourceId: target.unit.id, targets: [target.unit.id], payload: { forced: true } }
  },
  spellVamp(env) {
    const { owner } = seats(env)
    return { type: 'HEAL', playerId: owner.id, sourceId: owner.id, targets: [owner.id],
      payload: { amount: env.observed?.settledValue ?? 0 } }
  },
} satisfies Record<string, Rule>

export type AvalonRule = keyof typeof rules
export function applyAvalonEffect(env: EffectEnv, change: AvalonChange) {
  const rule: Rule = rules[change.rule]
  return rule(env, change)
}

export function resolveAvalonChoice(env: EffectEnv, choice: Choice, option: ViewOption) {
  const { owner, enemy } = seats(env)
  if (choice === 'crystalBall') {
    if (env.state.crystalBallRecords?.[owner.id]?.sourceId !== env.source.sourceId) return
    if (option.id === 'rewind') return env.emit('BATTLEFIELD_REWIND', [])
    if (env.state.crystalBallRecords) delete env.state.crystalBallRecords[owner.id]
    return
  }
  if (choice === 'merlin' && option.kind === 'card') {
    if (![...enemy.hand, enemy.deck[0]].some(card => card?.id === option.card.id)) return
    const locks = enemy.avalonMerlinLocks ??= {}
    locks[option.card.id] = enemy.ownTurns + 1
  }
  if (choice === 'taliesin' && option.kind === 'card') {
    const unit = selectUnit(env, env.source.sourceId)?.unit
    if (!unit || owner.ciphers.length >= 4) return
    const used = unit.taliesinPoems ??= []
    used.push(option.card.definitionId)
    return env.emit('PLACE_CIPHER', [option.card.id], { card: option.card })
  }
  if (choice === 'defy' && option.kind === 'text' && (option.id === 'ATTACK' || option.id === 'SWAP' || option.id === 'PLAY_CARD')) {
    (enemy.avalonOrders ??= []).push({ id: env.source.id, type: option.id, ownTurn: enemy.ownTurns + 1, fulfilled: false })
  }
}

export function avalonTriggerMatches(state: GameState, rule: AvalonRule, event: GameEvent, owner: PlayerId, sourceId?: string) {
  const target = event.targets[0]
  if (state.fullField && event.type === 'TURN_END' &&
      ['battleOfTrees', 'songOfWind', 'spoilsOfAnnwn', 'chiefBard', 'caerSidi', 'songOfWorlds', 'chairOfCeridwen'].includes(rule))
    return event.playerId === opponentOf(state, owner)
  const ownPlayer = state.players[owner]
  const affected = target === 'p1' || target === 'p2' ? state.players[target] : undefined
  switch (rule) {
    case 'merlinTransform': return (ownPlayer.units.find(unit => unit.id === sourceId)?.marks?.count ?? 0) >= 5
    case 'greenKnight': {
      const unit = ownPlayer.units.find(unit => unit.id === target)
      return target === sourceId && isLiving(unit) && maxHealthOf(unit) > unit.currentHealth
    }
    case 'balin': return target === sourceId && !!event.payload.reflection
    case 'morganaTurn': return event.context.cipherActivationCount === 4
    case 'oberon': return !!(event.context.card as Card | undefined)?.phantom && !event.context.replacedPlay &&
      !event.context.returnPlayedCardToDeck && !event.context.wulinInterceptBy &&
      state.players[opponentOf(state, owner, sourceId)].hand.some(card => !card.phantom)
    case 'beheadingChallenge': return ownPlayer.units.some(unit => unit.id === target && isLiving(unit))
    case 'blindLove': {
      const enemy = state.players[other(owner)]
      const healed = enemy.units.find(unit => unit.id === target)
      return isLiving(healed) && event.sourceId !== target &&
        (event.sourceId === enemy.id || enemy.units.some(unit => unit.id === event.sourceId && isLiving(unit)))
    }
    case 'wisdom': return !!affected && affected.hand.length >= 3
    case 'spellVamp': return event.payload.damageSource === 'CARD_DAMAGE'
    default: return true
  }
}

export function completeAvalonOrder(player: Player, event: GameEvent) {
  if (event.status !== 'resolved') return
  if (event.type === 'TURN_END') {
    for (const order of player.avalonOrders ?? []) {
      if (order.ownTurn === player.ownTurns && !order.fulfilled) {
        player.health = Math.max(0, player.health - 10)
        reducePlayerMaxHealth(player, 10)
      }
    }
    if (player.avalonOrders) {
      const orders = player.avalonOrders.filter(order => order.ownTurn > player.ownTurns)
      if (orders.length) player.avalonOrders = orders
      else delete player.avalonOrders
    }
    if (player.avalonMerlinLocks) {
      for (const [cardId, turn] of Object.entries(player.avalonMerlinLocks)) {
        if (turn <= player.ownTurns) delete player.avalonMerlinLocks[cardId]
      }
    }
    return player.health <= 0
  } else if (event.type === 'SWAP' || event.type === 'PLAY_CARD' || event.type === 'ATTACK') {
    if (!event.payload.action || event.context.replacedPlay) return
    for (const order of player.avalonOrders ?? []) {
      if (order.type === event.type && order.ownTurn === player.ownTurns) order.fulfilled = true
    }
  }
}

export function avalonFieldSize(player: Player) {
  return player.ciphers.length + Number(!!player.image)
}

export function vivianeSilences(enemy: Player, unit: Unit, state?: GameState) {
  const source = state?.fullField ? unitAtSeat(state, enemy.id, unit.lane) : unitAt(enemy, unit.lane)
  const owner = state?.fullField && source ? ownerOfUnit(state, source.id) ?? enemy : enemy
  return avalonFieldSize(owner) > 0 && isLiving(source) && source.definitionId === 'avalon-viviane' &&
    source.silencedUntil === undefined && source.silencedThroughTurn === undefined &&
    !source.silencedUntilCleanse && !source.silencedByPlugin
}

export function syncVivianeSilence(state: GameState, catalog: Catalog) {
  if (!catalog.units['avalon-viviane']) return
  for (const { id, units } of Object.values(state.players)) {
    for (const unit of units) {
      const enemy = scopedEffectState(state, id, unit.id).players[opponentOf(state, id, unit.id)]
      if (isLiving(unit) && vivianeSilences(enemy, unit, state)) {
        unit.silencedByViviane = true
      } else if (unit.silencedByViviane) delete unit.silencedByViviane
    }
  }
}

export function emptyDeckBardCard(env: EffectEnv) {
  const { owner } = seats(env)
  if (!owner.avalonWorlds || !hasLivingBard(owner)) return
  const type = env.random(generatedPool(env.catalog).filter(card => isAvalonOrKnight(card)))
  if (type) return generated(env, type.id)
}

export function isAvalonOrKnight(card: CardDefinition) {
  return card.pack === 'avalon' || card.pack === 'knights'
}

export function inactiveSkills(unit: Unit, catalog: Catalog) {
  if (isSilenced(unit)) return true
  if (unit.definitionId === 'gods-shaliye' && !unit.marks) return true
  const definition = catalog.units[unit.definitionId]
  const threshold = definition?.marks
  if (!definition || definition.aura || (threshold?.onLimit?.length && !(threshold.once && unit.marks?.thresholdResolved))) return false
  const { active, passive } = definition.skills
  const activeSpent = !active || (unit.skillUses?.turn ?? 0) >= (active.perTurn ?? Infinity) ||
    (unit.skillUses?.game ?? 0) >= (active.perGame ?? Infinity)
  const passiveSpent = !passive?.some((trigger, index) => (unit.triggerUses?.[index] ?? 0) < (trigger.perTurn ?? Infinity))
  return activeSpent && passiveSpent
}
