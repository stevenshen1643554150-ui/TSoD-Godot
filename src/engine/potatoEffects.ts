import { enemySeats, opponentOf, unitAtSeat, unscopedEffectState } from './teamBattle'
import { primaryAttackOutcome } from './damageOutcome'
import { currentAttack } from './auras'
import { deckInsertion, deckOrder, handInsertion, publicDeckInsertion, type CardSource, type EffectEnv } from './effectRuntime'
import { damage, damageValuePayload, type EffectChange } from './effects'
import type { EventInput, GameEvent, PlayerId, TriggerStage } from './events'
import { charactersInResolutionOrder, currentHealthValue, handLimitOf, isLiving, lanes, playersInResolutionOrder, unitAt,
  type Card, type Effect, type Unit } from './model'

type Change = Extract<EffectChange, { change: 'potato' }>
type Rule = (env: EffectEnv, change: Change) => EventInput | void
const owner = (env: EffectEnv) => env.state.players[env.source.playerId]
const enemy = (env: EffectEnv) => env.state.players[opponentOf(env.state, env.source.playerId, env.source.sourceId)]
const rule = (potato: PotatoRule): Effect => ({ handler: 'potato', potato })
const follow = (env: EffectEnv, potato: PotatoRule, targets: string[] = [], payload: EventInput['payload'] = {}) =>
  env.emit('CARD_EFFECT', targets, { effects: [rule(potato)], effectOrigin: env.origin, ...payload })
const batch = (env: EffectEnv, events: EventInput[]) => events.length
  ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined

const token = (env: EffectEnv, number: number, index = 0): Card =>
  ({ id: 'generated-card-' + env.source.id + '-' + index, definitionId: 'potato-' + number, derived: true })
const copy = (env: EffectEnv, card: Card): Card =>
  ({ ...card, id: 'generated-card-' + env.source.id, derived: true })
const addToHand = (env: EffectEnv, card: Card) => env.emit('CARD_EFFECT', [], { addToHand: card })
const discardDeck = (env: EffectEnv, card: Card) => env.emit('DISCARD', [card.id], { card, fromDeck: true })
const ownUnit = (env: EffectEnv) => env.findUnit(env.source.sourceId)?.unit
const attack = (playerId: PlayerId, unit: Unit, target: Unit, allowFriendly = false): EventInput => ({
  type: 'ATTACK', playerId, sourceId: unit.id, targets: [target.id],
  payload: { forced: true, forcedTarget: target.id, allowFriendly },
})
const opposed = (env: EffectEnv, id: string | undefined) => {
  const attacker = id && env.findUnit(id)
  if (!attacker || !isLiving(attacker.unit)) return
  const target = unitAt(env.state.players[opponentOf(env.state, attacker.playerId, attacker.unit.id)], attacker.unit.lane)
  if (isLiving(target)) return { ...attacker, target }
}
const capture = (env: EffectEnv, card: Card, from: CardSource) =>
  handInsertion(owner(env).id, env.source.sourceId, card, from)
const recycle = (env: EffectEnv, count: number) => {
  const player = owner(env)
  return batch(env, player.discard.slice(-count).reverse().map(card =>
    deckInsertion(player.id, env.source.sourceId, card, 'random', { playerId: player.id, zone: 'discard' })))
}
const loadPowder = (env: EffectEnv, count: number) => {
  return batch(env, Array.from({ length: count }, (_, index) => publicDeckInsertion(enemy(env).id, env.source.sourceId, token(env, 20, index))))
}
function cardDamage(env: EffectEnv, playerId: PlayerId, targets: string[], amount: number) {
  return batch(env, targets.map(id => ({
    type: 'RECEIVE_DAMAGE', playerId, sourceId: playerId, targets: [id],
    payload: { amount, damageSource: 'CARD_DAMAGE' },
  })))
}
const seats = (env: EffectEnv) => playersInResolutionOrder(env.state).map(id => env.state.players[id])

export function edgeAttackLanes(hand: readonly Card[], cardId: string) {
  const edges: ('left' | 'right')[] = []
  if (hand[0]?.id === cardId) edges.push('left')
  if (hand.at(-1)?.id === cardId) edges.push('right')
  return edges
}

const rules: Record<PotatoRule, Rule> = {
  undertakerEnter(env) {
    const source = ownUnit(env)
    if (!source || env.observed?.type !== 'ENTER') return
    const attack = currentAttack(env.state, owner(env), source, env.catalog)
    if (attack > 0) env.stats(env.observed.sourceId, attack)
  },
  undertakerWake(env) {
    const wake = env.observed
    const target = wake && env.findUnit(wake.sourceId)
    const source = ownUnit(env)
    if (!source || wake?.type !== 'WAKE' || target?.playerId !== env.source.playerId ||
      target.unit.status !== 'DORMANT' || !target.unit.sleep) return
    const attack = currentAttack(env.state, owner(env), source, env.catalog)
    if (attack <= 0) return
    // Apply the new bonus after the wake clears old temporary modifiers.
    const effects = (wake.context.afterWakeEffects ??= []) as EventInput[]
    effects.push(env.emit('CARD_EFFECT', [target.unit.id], {
      effects: [{ handler: 'modifyStats', target: 'selected', stats: attack === Infinity
        ? { attack: 0, health: 0, infiniteAttack: 'gain' } : { attack, health: 0 } }], effectOrigin: env.origin,
    }))
  },
  elementalist(env) {
    const player = owner(env)
    const played = player.hand.find(card => card.id === env.observed?.sourceId)
    if (played) return publicDeckInsertion(player.id, env.source.sourceId, copy(env, played), 'bottom')
  },
  edgeAttack(env) {
    const play = env.observed
    const unit = ownUnit(env)
    if (!isLiving(unit) || !play) return
    return batch(env, edgeAttackLanes(owner(env).hand, play.sourceId).map(lane => follow(env, 'edgeStrike', [unit.id], { edgeLane: lane })))
  },
  edgeStrike(env) {
    const unit = ownUnit(env)
    const lane = env.source.payload.edgeLane
    if (!isLiving(unit) || (lane !== 'right' && lane !== 'left')) return
    const target = unitAtSeat(unscopedEffectState(env.state), enemy(env).id, lane)
    if (!isLiving(target)) return
    return attack(owner(env).id, unit, target)
  },
  soulAfterAttack(env) {
    const unit = ownUnit(env)
    if (!isLiving(unit)) return
    const player = owner(env)
    const previous = handLimitOf(player)
    if (previous <= 1) {
      env.stats(unit.id, 1, 2)
      return
    }
    player.handLimit = previous - 1
    env.source.message = (player.id === 'p1' ? '玩家一' : '玩家二') + '的手牌上限降至 ' + player.handLimit
    env.source.result = { previous, handLimit: player.handLimit }
    const pending = new Set(env.state.eventStack)
    const submittedCards = new Set(env.state.history.filter(event =>
      pending.has(event.id) && event.type === 'PLAY_CARD' && event.playerId === player.id).map(event => event.sourceId))
    const overflow = player.hand.filter(card => !submittedCards.has(card.id)).slice(player.handLimit)
    return batch(env, overflow.map(card => env.emit('CARD_DESTROY', [card.id], { card, fromHand: true, cause: 'handLimit' })))
  },
  firewalker(env) {
    const targets = charactersInResolutionOrder(env.state).filter(id => id !== env.source.sourceId)
    return batch(env, targets.map(id => damage(env.source.sourceId, owner(env).id, id, 1, 'SKILL_DAMAGE')))
  },
  prince(env) {
    const unit = ownUnit(env)
    if (!isLiving(unit)) return
    const left = lanes[lanes.indexOf(unit.lane) - 1]
    const ally = left && unitAt(owner(env), left)
    if (ally && isLiving(ally)) {
      ally.taunt = true
      env.stats(ally.id, 1, 1)
    } else env.stats(unit.id, 2, 2)
  },
  tamelaBurst(env) {
    const unit = ownUnit(env)
    if (!unit?.marks) return
    unit.marks.count -= 4
    return batch(env, [damage(unit.id, owner(env).id, enemy(env).id, 4, 'SKILL_DAMAGE'),
      { type: 'DRAW', playerId: enemy(env).id, sourceId: env.source.sourceId }])
  },
  powderOne(env) { return loadPowder(env, 1) },
  powderTwo(env) {
    return batch(env, enemySeats(env.state, owner(env).id).flatMap((id, i) =>
      [0, 1].map(j => publicDeckInsertion(id, env.source.sourceId, token(env, 20, 2 * i + j)))))
  },
  jackDiscard(env) {
    const card = owner(env).deck[0]
    if (card) return batch(env, [discardDeck(env, card), follow(env, 'jackDamage')])
  },
  jackDamage(env) {
    const unit = ownUnit(env)
    if (unit) return damage(unit.id, owner(env).id, enemy(env).id, currentAttack(env.state, owner(env), unit, env.catalog), 'SKILL_DAMAGE')
  },
  cloudBuff(env) {
    const unit = env.random(owner(env).units.filter(unit => isLiving(unit) && unit.id !== env.source.sourceId))
    if (unit) env.stats(unit.id, 4, 4)
  },
  war(env) {
    if (Number(env.source.payload.paidEnergy ?? 0) < 4) return
    return follow(env, 'warAttack')
  },
  warAttack(env) {
    const participants = seats(env).flatMap(player => player.units.filter(isLiving).map(unit => ({ player, unit })))
    const acted = (env.source.payload.acted ?? []) as string[]
    if (participants.length < 2) return
    const source = env.random(participants.filter(({ unit }) => !acted.includes(unit.id)))
    if (!source) return
    const target = env.random(participants.filter(({ unit }) => source.unit !== unit))!
    return batch(env, [attack(source.player.id, source.unit, target.unit, true),
      follow(env, 'warAttack', [], { acted: [...acted, source.unit.id] })])
  },
  recycleOne(env) { return recycle(env, 1) },
  recycleThree(env) { return recycle(env, 3) },
  salvageTop(env) {
    const pile = owner(env).discard
    const card = pile.at(-1)
    if (card) return capture(env, card, { playerId: owner(env).id, zone: 'discard' })
  },
  shield(env, change) {
    const unit = change.targetId && env.findUnit(change.targetId)?.unit
    if (unit && isLiving(unit)) {
      unit.block = true
      if (env.origin) (unit.effectOrigins ??= {}).block = env.origin
    }
  },
  oppositeAttack(env, change) {
    const match = opposed(env, change.targetId)
    if (match) return attack(match.playerId, match.unit, match.target)
  },
  returnHand(env) {
    const player = owner(env)
    const cards = [...player.hand]
    return batch(env, [
      ...cards.map(card => deckInsertion(player.id, env.source.sourceId, card, 'random', { playerId: player.id, zone: 'hand' })),
      ...cards.map(() => env.emit('DRAW')),
    ])
  },
  lastStand(env, change) {
    const card = owner(env).deck[0]
    const match = opposed(env, change.targetId)
    if (!card) return
    return batch(env, [discardDeck(env, card), ...(match ? [
      attack(match.playerId, match.unit, match.target),
      follow(env, 'recoverDiscard', [match.target.id], { foldedId: card.id }),
    ] : [])])
  },
  recoverDiscard(env) {
    const parent = env.state.history.find(record => record.id === env.source.parentId)
    const target = env.source.targets[0]
    const strike = env.state.history.find(record => record.type === 'ATTACK' && record.parentId === parent?.id && record.targets[0] === target)
    const causedDeath = primaryAttackOutcome(env.state, strike)?.kill
    const pile = owner(env).discard
    const card = causedDeath && pile.find(card => card.id === env.source.payload.foldedId)
    if (card) return capture(env, card, { playerId: owner(env).id, zone: 'discard' })
  },
  reap(env, change) {
    const source = change.targetId && env.findUnit(change.targetId)?.unit
    if (!source || !isLiving(source)) return
    const candidates = enemy(env).units.filter(isLiving)
    const weakest = Math.min(...candidates.map(currentHealthValue))
    const target = env.random(candidates.filter(unit => currentHealthValue(unit) === weakest))
    if (target) return attack(owner(env).id, source, target)
  },
  stealTop(env) {
    if (env.state.fullField) {
      const seats = enemySeats(env.state, owner(env).id)
      const cards = seats.flatMap(playerId => {
        const card = env.state.players[playerId].deck[0]
        return card ? [capture(env, card, { playerId, zone: 'deck' })] : []
      })
      return batch(env, [...cards, ...seats.map((id, i) =>
        publicDeckInsertion(id, env.source.sourceId, token(env, 10, i), 'top'))])
    }
    const pile = enemy(env).deck
    if (!pile[0]) return
    return batch(env, [capture(env, pile[0], { playerId: enemy(env).id, zone: 'deck' }), follow(env, 'replaceStolen')])
  },
  replaceStolen(env) {
    const pile = enemy(env).deck
    if (pile.length < 40) return publicDeckInsertion(enemy(env).id, env.source.sourceId, token(env, 10), 'top')
  },
  portals(env) {
    for (const player of seats(env)) player.pendingExtraTurns = (player.pendingExtraTurns ?? 0) + 1
  },
  grantExtraTurns(env) {
    const player = owner(env)
    const granted = player.pendingExtraTurns ?? 0
    player.extraTurns = (player.extraTurns ?? 0) + granted
    env.source.result = { granted, extraTurns: player.extraTurns }
    env.source.message = (player.id === 'p1' ? '玩家一' : '玩家二') + '获得 ' + granted + ' 个额外回合'
    delete player.pendingExtraTurns
  },
  shatterImages(env) {
    const images = seats(env).flatMap<EventInput>(player => player.image
      ? [{ type: 'IMAGE_DESTROY', playerId: player.id, sourceId: env.source.sourceId, targets: [player.image.card.id] }] : [])
    return batch(env, [...images, ...images.map(image => follow(env, 'imageSalvage', image.targets))])
  },
  imageSalvage(env, change) {
    const imageId = env.source.targets[0]
    if (env.state.history.some(record => record.parentId === env.source.parentId &&
        record.type === 'IMAGE_DESTROY' && record.targets[0] === imageId && record.status === 'resolved')) return rules.salvageTop(env, change)
  },
  setCipher(env) {
    const player = owner(env)
    const names = new Set(player.ciphers.map(card => env.catalog.cards[card.definitionId].name))
    const card = env.random(player.deck.filter(card => env.catalog.cards[card.definitionId].type === 'cipher' &&
      !names.has(env.catalog.cards[card.definitionId].name)))
    if (card && player.ciphers.length < 4) return env.emit('PLACE_CIPHER', [card.id], { card, fromDeck: true })
  },
  bringPowderToTop(env) {
    const orders = enemySeats(env.state, owner(env).id).flatMap(id => {
      const deck = env.state.players[id].deck
      const powder = deck.filter(card => card.definitionId === 'potato-20')
      return powder.length ? [deckOrder(id, env.source.sourceId,
        [...powder, ...deck.filter(card => card.definitionId !== 'potato-20')])] : []
    })
    return orders.length > 1 ? batch(env, orders) : orders[0]
  },
  drawBoth(env) {
    return batch(env, seats(env).map(player => ({ type: 'DRAW', playerId: player.id, sourceId: env.source.sourceId })))
  },
  makePhantom(env) {
    const player = owner(env)
    player.hand.forEach(card => { card.phantom = true })
    const casts = player.phantomCopies?.turn === env.state.turn ? player.phantomCopies.count : 0
    player.phantomCopies = { turn: env.state.turn, count: Math.min(7, casts + 1) }
  },
  copyPhantom(env) {
    const { card } = env.source.payload as { card: Card }
    const clone = copy(env, card)
    delete clone.phantom
    return addToHand(env, clone)
  },
  backlash(env, change) {
    const target = change.targetId && env.findUnit(change.targetId)
    if (target && isLiving(target.unit)) {
      const power = currentAttack(env.state, env.state.players[target.playerId], target.unit, env.catalog)
      return batch(env, [target.unit.id, owner(env).id].map(id => ({
        type: 'DEAL_DAMAGE', playerId: target.playerId, sourceId: target.unit.id, targets: [id],
        payload: { ...damageValuePayload(power), damageSource: 'CARD_DAMAGE' },
      })))
    }
  },
  voodooDamage(env) {
    if (!env.observed?.settledValue) return
    const outcome = env.observed.damageOutcome
    const amount = outcome?.infinite && !outcome.savedByTough ? Infinity : env.observed.settledValue
    return damage(env.source.sourceId, owner(env).id, owner(env).id, amount, 'CARD_DAMAGE')
  },
  burnPowder(env) {
    const card = (env.source.payload.drawnCard ?? env.source.payload.card) as Card | undefined
    if (!card) return
    const fromHand = env.source.payload.drawnCard !== undefined
    if (!fromHand) {
      const play = env.state.history.find(record => record.id === env.source.parentId && record.type === 'PLAY_CARD')
      if (play) play.context.destroyedByEffect = true
    }
    return env.emit('CARD_DESTROY', [card.id], { card, fromHand })
  },
}

export type PotatoRule = 'undertakerEnter' | 'undertakerWake' | 'elementalist' | 'edgeAttack' | 'edgeStrike' | 'soulAfterAttack'
  | 'firewalker' | 'prince' | 'tamelaBurst' | 'powderOne' | 'powderTwo' | 'jackDiscard' | 'jackDamage' | 'cloudBuff'
  | 'war' | 'warAttack' | 'recycleOne' | 'recycleThree' | 'salvageTop' | 'shield' | 'oppositeAttack' | 'returnHand'
  | 'lastStand' | 'recoverDiscard' | 'reap' | 'stealTop' | 'replaceStolen' | 'portals' | 'grantExtraTurns' | 'shatterImages'
  | 'imageSalvage' | 'setCipher' | 'bringPowderToTop' | 'drawBoth' | 'makePhantom' | 'copyPhantom' | 'backlash'
  | 'voodooDamage' | 'burnPowder'

export function applyPotatoEffect(env: EffectEnv, effect: Change) {
  return rules[effect.rule](env, effect)
}

export function potatoReactions(env: EffectEnv, record: GameEvent, stage: TriggerStage): EventInput[] {
  if (record.type === 'TURN_START' && stage === 'after' && owner(env).pendingExtraTurns) {
    return [follow(env, 'grantExtraTurns')]
  }
  if (record.type === 'PLAY_CARD' && stage === 'when') {
    const player = env.state.players[record.playerId]
    const card = player.hand.find(item => item.id === record.sourceId)
    const copies = player.phantomCopies
    if (card?.phantom && copies?.turn === env.state.turn) {
      return Array.from({ length: copies.count }, () => follow(env, 'copyPhantom', [], { card }))
    }
  }
  if (record.type === 'RECEIVE_DAMAGE' && stage === 'after' && (record.settledValue ?? 0) > 0) {
    const card = record.context.voodooPlugin as Card | undefined
    const playerId = record.context.damagedOwner as PlayerId | undefined
    if (card && playerId) return [{
      type: 'CARD_EFFECT', playerId, sourceId: card.id, targets: [playerId],
      payload: { effects: [rule('voodooDamage')], observedEventId: record.id, card,
        cardActivation: { card, owner: playerId, publicReveal: true } },
    }]
  }
  return []
}
