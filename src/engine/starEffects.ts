import { alliedPlayers, enemyCharacters, enemySeats, opponentOf, seatOfUnit, teammateOf, unitAtSeat } from './teamBattle'
import { currentDrawnCard } from './operationOutcome'
import { cardDamageBonus } from './auras'
import { dieSize, weightHigherFaces } from './dice'
import { cardOption, deckInsertion, deckOrder, generatedPool, publicDeckInsertion, sample, type EffectEnv } from './effectRuntime'
import { damage, type EffectChange } from './effects'
import { recordTrace, type EventInput, type GameEvent, type PlayerId } from './events'
import { isLiving, isLivingPlayer, lanes, maxHealthOf, unitAt,
  type Card, type Command, type Effect, type GameState, type Unit } from './model'
import { createView, viewOptionCount, type PendingView, type ViewOption } from './view'

type Env = EffectEnv
type Change = Extract<EffectChange, { change: 'star' }>
type Rule = (env: Env, effect: Change) => EventInput | void
type View = Extract<PendingView['continuation'], { kind: 'starChoice' }>
const rule = (star: StarRule, extra: Partial<Effect> = {}): Effect => ({ handler: 'star', star, ...extra })
const owner = (env: Env) => env.state.players[env.source.playerId]
const enemy = (env: Env) => env.state.players[opponentOf(env.state, env.source.playerId, env.source.sourceId)]
const sourceUnit = (env: Env) => env.findUnit(env.source.sourceId)?.unit
const points = (env: Env) => env.observed?.settledValue ?? 0
const batch = (env: Env, events: EventInput[]) => events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const makeCard = (env: Env, definitionId: string, i = 0): Card =>
  ({ id: 'generated-card-' + env.source.id + '-' + i, definitionId, derived: true })
const toHand = (env: Env, card: Card) => env.emit('CARD_EFFECT', [], { addToHand: card })
const unitEvent = (unit: Unit, type: EventInput['type'], playerId: PlayerId, payload?: EventInput['payload']): EventInput =>
  ({ type, sourceId: unit.id, targets: [unit.id], playerId, payload })

// Original ma/jinniuzuo checks a sleeping right neighbor and an opposing recover score of exactly 1.
export function taurusTargets(state: GameState, playerId: PlayerId, unit: Unit): EventInput[] {
  const right = lanes[lanes.indexOf(unit.lane) + 1]
  const neighbor = right && unitAt(state.players[playerId], right)
  const rival = opponentOf(state, playerId, unit.id)
  const opposite = unitAt(state.players[rival], unit.lane)
  const children: EventInput[] = []
  if (neighbor?.status === 'DORMANT' && neighbor.sleep > 0) children.push(unitEvent(neighbor, 'REMOVE_SLEEP', playerId))
  if (opposite?.status === 'DORMANT' && opposite.sleep === 1) children.push(unitEvent(opposite, 'ADD_SLEEP', rival, { onlyAt: 1 }))
  return children
}
const dice = (env: Env, playerId: PlayerId, followUp?: StarRule, targets: string[] = [], extras: EventInput['payload'] = {}): EventInput =>
  ({ type: 'ROLL_DICE', playerId, sourceId: env.source.sourceId, targets, payload: {
    ...(followUp && { followUp: rule(followUp, targets.length ? { target: 'selected' } : {}), effectOrigin: env.origin }), ...extras,
  } })
const hit = (env: Env, target: string, amount: number, skill = false) =>
  damage(env.source.sourceId, env.source.playerId, target, amount, skill ? 'SKILL_DAMAGE' : 'CARD_DAMAGE')
const oneDamage = (env: Env, target: string, amount: number, skill = false) => ({
  ...hit(env, target, amount, skill), type: 'RECEIVE_DAMAGE' as const,
})

function present(env: Env, title: string, options: ViewOption[], choice: View['choice'], answerId?: string) {
  if (options.length) env.state.pendingChoice = createView({
    owner: env.source.playerId, title, options, continuation: { kind: 'starChoice', choice, answerId },
  }, env.source.id)
}
function queueReward(env: Env, definitionId: string, faces: number[], zone: 'hand' | 'deck' | 'cipher') {
  const rewards = owner(env).diceRewards ??= []
  rewards.push({ id: env.source.id, definitionId, faces, zone })
}
function sleepReduction(env: Env, side = owner(env)) {
  const unit = env.random(side.units.filter(unit => unit.status === 'DORMANT' && unit.sleep > 0))
  if (unit) return unitEvent(unit, 'REMOVE_SLEEP', side.id)
}
function pickUnplacedCipher(env: Env, pile: Card[], reserved?: Card) {
  const player = owner(env)
  if (player.ciphers.length + Number(!!reserved) >= 4) return
  const existing = new Set(player.ciphers.map(card => env.catalog.cards[card.definitionId].name))
  if (reserved) existing.add(env.catalog.cards[reserved.definitionId].name)
  return env.random(pile.filter(card => {
    const definition = env.catalog.cards[card.definitionId]
    return definition.type === 'cipher' && !existing.has(definition.name)
  }))
}
function reducePending(env: Env, receipt: GameEvent, amount: number) {
  const before = receipt.pendingValue ?? 0
  if (receipt.context.replaced || before <= 0) return
  receipt.pendingValue = Math.max(0, before - amount)
  recordTrace(env.state, receipt, 'value', { sourceId: env.source.sourceId, before, after: receipt.pendingValue })
}
export const adjacentUnits = (state: EffectEnv['state'], playerId: PlayerId, unit: Unit) => {
  const position = lanes.indexOf(unit.lane)
  if (state.fullField && state.teamBattle) {
    const seat = seatOfUnit(state, unit.id) ?? playerId
    const right = seat === 'p3' || seat === 'p4'
    const leftSeat = right ? teammateOf(seat) : seat
    const column = position + (right ? lanes.length : 0)
    return [column - 1, column + 1].flatMap(i => {
      if (i < 0 || i >= 2 * lanes.length) return []
      const target = unitAtSeat(state, i < lanes.length ? leftSeat : teammateOf(leftSeat), lanes[i % lanes.length])
      return isLiving(target) ? [target] : []
    })
  }
  return [lanes[position - 1], lanes[position + 1]].flatMap(lane => {
    const target = lane && unitAt(state.players[playerId], lane)
    return isLiving(target || undefined) ? [target as Unit] : []
  })
}

const rules = {
  sagittarius(env) {
    const unit = sourceUnit(env)
    const target = unit && unitAt(enemy(env), unit.lane)
    if (!unit || !isLiving(target)) return
    const marks = unit.marks ??= { count: 0 }
    marks.count++
    const arrow = hit(env, target.id, marks.count, true)
    if (marks.count < 4 || unit.sagittariusArtUnlocked) return arrow
    return { ...arrow, payload: { ...arrow.payload, unlockSagittariusArtOnKill: true } }
  },
  capricorn(env) { return toHand(env, makeCard(env, 'constellations-20')) },
  aquariusGain(env) {
    const unit = sourceUnit(env)
    if (unit) (unit.marks ??= { count: 0 }).count++
  },
  aquariusShield(env) {
    const unit = sourceUnit(env)
    const receipt = env.observed
    if (!unit?.marks || !receipt || receipt.context.replaced) return
    const spent = Math.max(0, Math.min(unit.marks.count, receipt.pendingValue ?? 0))
    unit.marks.count -= spent
    reducePending(env, receipt, spent)
  },
  leo(env) {
    const unit = sourceUnit(env)
    const target = env.observed && env.findUnit(env.observed.targets[0])
    if (!unit || !target || !isLiving(target.unit) || target.playerId === env.source.playerId) return
    return batch(env, adjacentUnits(env.state, owner(env).id, unit).map(ally => ({
      type: 'ATTACK', playerId: owner(env).id, sourceId: ally.id, targets: [target.unit.id], payload: { forced: true, forcedTarget: target.unit.id },
    })))
  },
  taurus(env) {
    const unit = sourceUnit(env)
    if (unit) return batch(env, taurusTargets(env.state, env.source.playerId, unit))
  },
  gemini(env) {
    const value = points(env)
    if (value > 0) return env.emit('HEAL', [owner(env).id], { amount: value })
  },
  pisces(env) {
    const player = owner(env)
    const hand = pickUnplacedCipher(env, player.hand)
    const discard = player.health <= 20 ? pickUnplacedCipher(env, player.discard, hand) : undefined
    return batch(env, [
      ...(hand ? [env.emit('PLACE_CIPHER', [hand.id], { card: hand, fromHand: true })] : []),
      ...(discard ? [env.emit('PLACE_CIPHER', [discard.id], { card: discard, fromDiscard: true })] : []),
    ])
  },
  // Saved battles can still have this follow-up queued from the previous rules.
  piscesDiscard(env) {
    const player = owner(env)
    if (player.health > 20) return
    const card = pickUnplacedCipher(env, player.discard)
    if (card) return env.emit('PLACE_CIPHER', [card.id], { card, fromDiscard: true })
  },
  virgoSix(env) {
    const unit = sourceUnit(env)
    if (!unit) return
    unit.block = true
    if (env.origin) (unit.effectOrigins ??= {}).block = env.origin
    return env.emit('SKILL_EFFECT', [], { skillFollowUp: true, effects: [{ handler: 'addMarks', target: 'source', amount: 6 }] })
  },
  virgoFinish(env) {
    const unit = sourceUnit(env)
    if (!unit?.marks) return
    unit.virgoFinisherArt = true
    unit.marks.count -= 36
    const rival = enemy(env)
    rival.health = 0
    return { type: 'PLAYER_DEATH', playerId: rival.id, sourceId: unit.id, targets: [rival.id] }
  },
  scorpio(env) {
    const used = owner(env).hand.find(card => card.id === env.observed?.sourceId)
    if (used) {
      const copy = makeCard(env, used.definitionId)
      return { ...env.emit('CARD_EFFECT', [], { releasedCard: copy, fixedTarget: env.source.sourceId }), sourceId: copy.id }
    }
  },
  cancer(env) {
    if (!env.observed || env.observed.context.replaced) return
    env.observed.context.replaced = true
    return dice(env, owner(env).id)
  },
  cancerScatter(env) {
    return batch(env, Array.from({ length: points(env) }, () => env.emit('SKILL_EFFECT', [], {
      skillFollowUp: true, silentSkillVisual: true, effects: [rule('scatterEnemyPoint')],
    })))
  },
  scatterEnemyPoint(env) {
    const rival = enemy(env)
    const target = env.random([...rival.units.filter(isLiving).map(unit => unit.id),
      ...(isLivingPlayer(env.state, rival.id) ? [rival.id] : [])])
    if (target) return oneDamage(env, target, 1, true)
  },
  execution(env) {
    const rival = enemy(env)
    const target = env.random(rival.units.filter(isLiving))
    if (target) return unitEvent(target, 'DEATH', rival.id, { destroy: true, effectSourceId: env.source.sourceId })
  },
  shroud(env) {
    if (env.observed) return dice(env, owner(env).id, 'shroudAfter', [], { protectedEventId: env.observed.id })
  },
  shroudAfter(env) {
    const receipt = env.state.history.find(item => item.id === env.observed?.payload.protectedEventId)
    if (receipt) reducePending(env, receipt, points(env))
    queueReward(env, 'constellations-2', [2, 3, 5], 'cipher')
  },
  butterfly(env) {
    if (points(env) > 0) return hit(env, enemy(env).id, points(env) + cardDamageBonus(env.state, owner(env).id, env.catalog))
  },
  wolf(env) {
    return batch(env, [owner(env).id, enemy(env).id].map(id => dice(env, id, 'wolfAfter')))
  },
  wolfAfter(env) {
    if (points(env) < 4) return
    const reduction = sleepReduction(env)
    if (reduction) return batch(env, [reduction, dice(env, owner(env).id, 'wolfAfter')])
  },
  wolfReward(env) { queueReward(env, 'constellations-4', [6], 'hand') },
  diana(env) {
    const player = owner(env)
    const top = player.deck.slice(0, viewOptionCount(player, 2))
    if (top.length > 1) present(env, '狄安娜之辉 · 选择牌堆顶', top.map(cardOption), 'diana')
  },
  deformRoll(env, change) {
    if (change.targetId) return dice(env, owner(env).id, 'deformAfter', [change.targetId])
  },
  deformAfter(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    queueReward(env, 'constellations-6', [1, 3, 5, 7, 9, 11, 13, 15, 17, 19], 'deck')
    if (isLiving(target)) return env.emit('SET_LOST_HEALTH', [target.id], { amount: points(env) })
  },
  aurora(env) {
    const pool = generatedPool(env.catalog)
    const choices = (['cipher', 'image'] as const).flatMap(type => env.random(pool.filter(card => card.type === type)) ?? [])
    return batch(env, choices.map((value, i) => toHand(env, makeCard(env, value.id, i))))
  },
  meteorRoll(env, change) {
    if (change.targetId) return dice(env, owner(env).id, 'meteorAfter', [change.targetId])
  },
  meteorAfter(env, change) {
    queueReward(env, 'constellations-8', [2, 4, 6], 'deck')
    if (change.targetId) return hit(env, change.targetId, points(env) + cardDamageBonus(env.state, owner(env).id, env.catalog))
  },
  meteorShower(env) {
    return batch(env, Array.from({ length: 8 + cardDamageBonus(env.state, owner(env).id, env.catalog) }, () => env.emit('CARD_EFFECT', [], {
      effects: [rule('showerPoint')],
    })))
  },
  showerPoint(env) {
    const target = env.random(enemy(env).units.filter(isLiving))
    if (target) return hit(env, target.id, 1)
  },
  disaster(env) {
    const hands = enemySeats(env.state, env.source.playerId, env.source.sourceId).flatMap(id => env.state.players[id].hand)
    const cards = sample(hands.filter(card => env.catalog.cards[card.definitionId].type === 'audio'),
      viewOptionCount(owner(env), 3), env.random)
    present(env, '灾星 · 查看敌方音轨', cards.map(cardOption), 'disaster')
  },
  astrology(env) {
    const rival = enemy(env)
    const rivalCards = [...rival.deck, ...rival.hand]
    const known = env.random(rivalCards)
    if (!known) return
    const real = makeCard(env, known.definitionId)
    const rivalDefinitions = new Set(rivalCards.map(card => card.definitionId))
    const decoys = sample(generatedPool(env.catalog).filter(card => !rivalDefinitions.has(card.id)), viewOptionCount(owner(env), 2), env.random)
      .map((card, index) => makeCard(env, card.id, index + 1))
    const candidates = [real, ...decoys]
    present(env, '占星 · 猜测来自敌方的牌', sample(candidates, candidates.length, env.random).map(cardOption), 'astrology', real.id)
  },
  penalty(env) {
    present(env, '星罚 · 猜测敌方下回合的第一项付费行动', [
      { id: 'ATTACK', label: '攻击' }, { id: 'SWAP', label: '换位' }, { id: 'PLAY_CARD', label: '出牌' },
    ].map(item => ({ ...item, kind: 'text', action: 'confirm' })), 'penalty')
  },
  starMovement(env) {
    const image = owner(env).image
    if (!image || image.card.id !== env.source.sourceId) return
    const drawn = currentDrawnCard(env.state, env.observed)
    if (!drawn) return
    const steps = env.catalog.cards[drawn.definitionId].type === 'audio' ? 1 : 2
    return batch(env, Array.from({ length: steps }, () => env.emit('IMAGE_DECAY', [image.card.id])))
  },
  starImpact(env) { return hit(env, env.state.active, 15 + cardDamageBonus(env.state, owner(env).id, env.catalog)) },
  guardian(env) {
    const player = owner(env)
    const face = points(env)
    const size = dieSize(env.observed?.result?.dieSize)
    if (face < 1 || face > size) return
    weightHigherFaces(player, face, size)
    const raisedFaces = Array.from({ length: size - face }, (_, index) => face + index + 1)
    env.source.result = { ...env.source.result, guardianRaisedFaces: raisedFaces }
    if (player.image?.card.id === env.source.sourceId) {
      env.source.logCard = { definitionId: player.image.card.definitionId, action: 'release' }
    }
    const name = player.id === 'p1' ? '玩家一' : '玩家二'
    env.source.message = name + '的守护星发动，' + (raisedFaces.length
      ? '点数 ' + raisedFaces.join('、') + ' 的投掷权重各增加 1' : '本次掷出最高点数，概率不变')
  },
  starlight(env) {
    return batch(env, Array.from({ length: 1 + alliedPlayers(env.state, owner(env).id).flatMap(p => p.ciphers).length }, () => env.emit('CARD_EFFECT', [], {
      effects: [rule('oneSleep')],
    })))
  },
  oneSleep(env) {
    const target = env.random(alliedPlayers(env.state, owner(env).id).flatMap(player =>
      player.units.filter(unit => unit.status === 'DORMANT' && unit.sleep > 0).map(unit => ({ unit, id: player.id }))))
    if (target) return unitEvent(target.unit, 'REMOVE_SLEEP', target.id)
  },
  ember(env, change) {
    if (!change.targetId) return
    return env.emit('CARD_EFFECT', [change.targetId], {
      exactKillDamage: 1 + cardDamageBonus(env.state, owner(env).id, env.catalog),
    })
  },
  emberReward(env) {
    const player = owner(env)
    player.cardDamageBonus = (player.cardDamageBonus ?? 0) + 1
    return toHand(env, makeCard(env, 'constellations-16'))
  },
  wish(env) {
    return batch(env, Array.from({ length: 5 }, (_, i) => publicDeckInsertion(owner(env).id, env.source.sourceId, makeCard(env, 'constellations-17.1', i))))
  },
  destroyDrawnBlessing(env) {
    const drawn = env.source.payload.drawnCard as Card | undefined
    if (drawn) return env.emit('CARD_DESTROY', [drawn.id], { card: drawn, fromHand: true })
    const played = env.state.history.find(event => event.id === env.source.parentId && event.type === 'PLAY_CARD')
    const card = played?.context.card as Card | undefined
    if (played && card) {
      played.context.destroyedByEffect = true
      return env.emit('CARD_DESTROY', [card.id], { card })
    }
  },
} satisfies Record<string, Rule>

export type StarRule =
  | 'sagittarius' | 'capricorn' | 'aquariusGain' | 'aquariusShield' | 'leo' | 'taurus' | 'gemini' | 'pisces' | 'piscesDiscard'
  | 'virgoSix' | 'virgoFinish' | 'scorpio' | 'cancer' | 'cancerScatter' | 'scatterEnemyPoint' | 'execution'
  | 'shroud' | 'shroudAfter' | 'butterfly' | 'wolf' | 'wolfAfter' | 'wolfReward' | 'diana'
  | 'deformRoll' | 'deformAfter' | 'aurora' | 'meteorRoll' | 'meteorAfter' | 'meteorShower' | 'showerPoint'
  | 'disaster' | 'astrology' | 'penalty' | 'starMovement' | 'starImpact' | 'guardian' | 'starlight' | 'oneSleep'
  | 'ember' | 'emberReward' | 'wish' | 'destroyDrawnBlessing'

export function applyStarEffect(env: Env, effect: Change): EventInput | void {
  return rules[effect.rule](env, effect)
}

export function diceRewardEvents(env: Env, roll: GameEvent) {
  const player = env.state.players[roll.playerId]
  const rewards = player.diceRewards ?? []
  const number = roll.settledValue ?? 0
  const matched = rewards.filter(reward => reward.faces.includes(number))
  if (matched.length) player.diceRewards = rewards.filter(reward => !matched.includes(reward))
  return matched.flatMap((reward, index): EventInput[] => {
    const card = makeCard(env, reward.definitionId, index)
    if (reward.zone === 'cipher') return [env.emit('PLACE_CIPHER', [card.id], { card })]
    if (reward.zone === 'hand') return [toHand(env, card)]
    return [publicDeckInsertion(owner(env).id, env.source.sourceId, card)]
  })
}

export function resolveStarChoice(env: Env, view: PendingView, choice: ViewOption): EventInput[] {
  const plan = view.continuation
  if (plan.kind !== 'starChoice') return []
  if (plan.choice === 'penalty' && choice.kind === 'text') {
    const target = enemy(env)
    const penalties = target.starPenalties ??= []
    penalties.push({ id: env.source.id, sourceId: env.source.sourceId, command: choice.id as Command, ownTurn: target.ownTurns + 1 })
  }
  if (choice.kind !== 'card') return []
  const player = owner(env)
  const rival = enemy(env)
  if (plan.choice === 'diana') {
    const seen = new Set(view.options.flatMap(option => option.kind === 'card' ? [option.card.id] : []))
    const top = player.deck.find(card => card.id === choice.card.id)
    if (top) return [deckOrder(player.id, env.source.sourceId, [top, ...player.deck.filter(card => !seen.has(card.id)),
      ...player.deck.filter(card => seen.has(card.id) && card.id !== top.id)])]
  } else if (plan.choice === 'disaster') {
    const holder = enemySeats(env.state, player.id, env.source.sourceId)
      .map(id => env.state.players[id]).find(p => p.hand.some(item => item.id === choice.card.id))
    const card = holder?.hand.find(item => item.id === choice.card.id)
    if (holder && card) return [
      { type: 'CARD_EFFECT', playerId: holder.id, sourceId: card.id, payload: { releasedCard: card, randomAnyTarget: true } },
      { type: 'DISCARD', playerId: holder.id, sourceId: card.id, targets: [card.id], payload: { card, fromHand: true } },
    ]
  } else if (plan.choice === 'astrology' && plan.answerId === choice.id) {
    const inserts = view.options.flatMap(option => option.kind === 'card' ? [deckInsertion(player.id, env.source.sourceId, option.card)] : [])
    const targets = enemyCharacters(env.state, player.id)
    const amount = 3 + cardDamageBonus(env.state, player.id, env.catalog)
    return [...inserts, ...targets.map(id => oneDamage(env, id, amount))]
  }
  return []
}
