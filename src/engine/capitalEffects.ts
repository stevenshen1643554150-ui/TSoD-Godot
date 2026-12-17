import { alliedPlayers, sameSide, opponentOf, unitAtSeat, unscopedEffectState } from './teamBattle'
import { currentAttack, auraSources } from './auras'
import { cardOption, deckInsertion, deckOrder, generatedPool, publicDeckInsertion, sample, type EffectEnv as Env } from './effectRuntime'
import { damage, type EffectChange } from './effects'
import { isPlayerId, recordTrace, type EventInput, type GameEvent, type PlayerId } from './events'
import { currentDrawnCard } from './operationOutcome'
import { dieSize, type DiceSize } from './dice'
import { createView, viewOptionCount, type PendingView, type ViewOption } from './view'
import { commands, gainEnergy, isLiving, isLivingPlayer, lanes, maxHealthOf, unitsInResolutionOrder,
  type Card, type Command, type Effect, type EffectOrigin, type Player } from './model'

type Change = Extract<EffectChange, { change: 'capital' }>
type Rule = (env: Env, change: Change) => EventInput | void
export type CapitalRule = 'charlie' | 'charlieGift' | 'haltClose' | 'durability' | 'gini' | 'trade' | 'gordon' | 'gordonResult' | 'loadedDie' | 'divineDraw' | 'divineDrawResult' |
  'risk' | 'angel' | 'angelResult' | 'bull' | 'bullFinish' | 'bullTransform' | 'overdraft' | 'burnOne' | 'forecast' | 'closingRefund' | 'closingChoice' | 'closingRepeat' |
  'gamble' | 'gambleDamage' | 'opportunity' | 'bribe' | 'bribeChoice' | 'bubble' | 'bear' | 'credit' | 'spread' | 'spreadOthers' |
  'restructure' | 'barrier' | 'deadCat' | 'closeDebt' | 'marketStart' | 'marketResult' | 'debt' | 'recall'
const own = (env: Env) => env.state.players[env.source.playerId]
const foe = (env: Env) => env.state.players[opponentOf(env.state, env.source.playerId, env.source.sourceId)]
const effect = (capital: CapitalRule, target?: Effect['target']): Effect => ({ handler: 'capital', capital, target })
const paid = (env: Env) => Number(env.source.payload.paidEnergy ?? 0)
const points = (env: Env) => env.observed?.settledValue ?? 0
const closed = (env: Env) => env.state.phase === 'ended'
const market = (player: Player) => player.image?.card.definitionId
const rising = 'capital-5.1'
const falling = 'capital-5.2'
const debtId = 'capital-20'
const unit = (env: Env) => env.findUnit(env.source.sourceId)?.unit
const token = (env: Env, definitionId: string, index = 0): Card =>
  ({ id: 'generated-card-' + env.source.id + '-' + index, definitionId, derived: true })
const draw = (env: Env, playerId = env.source.playerId): EventInput => ({ type: 'DRAW', playerId, sourceId: env.source.sourceId })
const add = (env: Env, card: Card) => env.emit('CARD_EFFECT', [], { addToHand: card })
const follow = (env: Env, key: CapitalRule, payload: EventInput['payload'] = {}) =>
  env.emit('CARD_EFFECT', [], { effects: [effect(key)], effectOrigin: env.origin, ...payload })
const batch = (env: Env, events: EventInput[]) => events.length ? env.emit('CARD_EFFECT', [], { batch: events }) : undefined
const pay = (env: Env, cost: number, source: 'ACTIVE_SKILL' | 'CARD_EFFECT') =>
  env.emit('SPEND_ENERGY', [], { payment: { source, cost, spendEnergy: true, increaseBurden: false } })
const roll = (env: Env, key: CapitalRule, params: EventInput['payload'] = {}) =>
  env.emit('ROLL_DICE', [], { capitalFollowUp: key, effectOrigin: env.origin, ...params })
const heal = (env: Env, player: Player, amount: number) =>
  env.emit('HEAL', [player.id], { amount })
const burn = (env: Env, card: Card) =>
  env.emit('CARD_DESTROY', [card.id], { card, fromDeck: true })
function changeMarkets(env: Env, from: string, to: string) {
  if (!env.state.fullField) return market(own(env)) === from ? transformImage(env, to) : undefined
  return batch(env, alliedPlayers(env.state, own(env).id).flatMap(p =>
    p.image && market(p) === from ? [{ ...env.emit('TRANSFORM_CARD', [p.image.card.id],
      { definitionId: to, image: true, derived: true }), playerId: p.id }] : []))
}
const transformImage = (env: Env, definitionId: string) => {
  const image = own(env).image
  if (image) return env.emit('TRANSFORM_CARD', [image.card.id],
    { definitionId, image: true, derived: true })
}
const text = (id: string, label: string, action: 'confirm' | 'cancel' = 'confirm', artwork?: string): ViewOption =>
  ({ id, kind: 'text', label, action, ...(artwork && { artwork }) })
export type CapitalChoice =
  | { choice: 'trade'; unitId: string }
  | { choice: 'gordon'; unitId: string }
  | { choice: 'die'; eventId: number; size?: DiceSize; selected?: number }
  | { choice: 'divineDraw'; eventId: number; ids: string[] }
  | { choice: 'predict'; imageId: string; unitId: string }
  | { choice: 'closing'; cardId: string }
  | { choice: 'gamble'; cards: Card[]; remaining: number }
  | { choice: 'bribe'; cardId: string }
  | { choice: 'burden'; from?: Command; exchanges?: number }
const show = (env: Env, title: string, options: ViewOption[], plan: CapitalChoice, titleValues?: Record<string, string | number>) => {
  env.state.pendingChoice = createView({ owner: own(env).id, title, options, titleValues,
    ...(plan.choice === 'burden' && { sharesInspectionClock: true }),
    continuation: { kind: 'capitalChoice', plan } }, env.source.id)
}

export const dieChoiceOptions = {
  plus: 'die:plus', minus: 'die:minus', maximum: 'die:max', minimum: 'die:min', confirm: 'die:confirm', cancel: 'die:cancel',
} as const

export function dieChoiceView(owner: PlayerId, sourceEventId: number | undefined, rollId: number, size: DiceSize, selected: number) {
  const { plus, minus, maximum, minimum, confirm, cancel } = dieChoiceOptions
  const options = [
    selected < size && text(plus, '+1', 'confirm', 'common/add'),
    selected > 1 && text(minus, '−1', 'confirm', 'common/subtract'),
    selected < size && text(maximum, '最大', 'confirm', 'common/up'),
    selected > 1 && text(minimum, '最小', 'confirm', 'common/down'),
    text(confirm, '确认', 'confirm', 'common/confirm'),
    text(cancel, '取消', 'cancel'),
  ].filter(option => option !== false)
  return createView({ owner, title: '鬼手·戈登 · 当前设置点数 {points}', titleValues: { points: selected }, options,
    releaseViewed: false, continuation: { kind: 'capitalChoice', plan: { choice: 'die', eventId: rollId, size, selected } },
  }, sourceEventId)
}

export function adjustDieChoice(view: PendingView, optionId: string) {
  const { continuation } = view
  if (continuation.kind !== 'capitalChoice' || continuation.plan.choice !== 'die') return
  const { selected, size, eventId } = continuation.plan
  if (selected === undefined || size === undefined) return
  const { plus, minus, maximum, minimum } = dieChoiceOptions
  const values: Readonly<Record<string, number>> = { [plus]: selected + 1, [minus]: selected - 1, [maximum]: size, [minimum]: 1 }
  if (Object.hasOwn(values, optionId) && values[optionId] >= 1 && values[optionId] <= size) {
    return dieChoiceView(view.owner, view.eventId, eventId, size, values[optionId])
  }
}
function debts(env: Env, player: Player, count: number) {
  return Array.from({ length: count }, (_, i) => publicDeckInsertion(player.id, env.source.sourceId, token(env, debtId, i)))
}
function schedule(env: Env, player: Player, targetId: string, next: Effect) {
  (env.state.timedEffects ??= []).push({ id: env.source.id, kind: 'turnStart', playerId: player.id, sourceId: env.source.sourceId,
    targetId, turn: env.state.turn, effect: next, origin: env.origin })
}
function allegiance(env: Env, id: string, allowInactiveOpposite = false) {
  const found = env.findUnit(id)
  if (!found || !isLiving(found.unit)) return
  const state = unscopedEffectState(env.state)
  const oppositeSeat = opponentOf(state, found.playerId, found.unit.id)
  const opposite = unitAtSeat(state, oppositeSeat, found.unit.lane)
  if (!opposite || !allowInactiveOpposite && !isLiving(opposite)) return
  return { type: 'SWAP', playerId: found.playerId, sourceId: found.unit.id,
    targets: [found.unit.id, opposite.id],
    payload: { effectSwap: true, exchangeAllies: true, ...(allowInactiveOpposite && { allowInactiveOpposite: true }) } } satisfies EventInput
}
const selectRandomCard = (env: Env, definitions = generatedPool(env.catalog)) =>
  env.random(definitions)?.id
const capitalPool = (env: Env) => generatedPool(env.catalog).filter(card => card.pack === 'capital')
const commandNames: Record<Command, string> = { PLAY_CARD: '出牌', ATTACK: '攻击', SWAP: '换位', ENTER: '入场' }
const restructureExchangeLimit = 10
function loanDie(env: Env, imageId: string, predictorId?: string, prediction?: boolean) {
  return roll(env, 'marketResult', { imageId, predictorId, prediction })
}

const rules: Record<CapitalRule, Rule> = {
  charlie(env) {
    const player = env.state.players[env.state.active]
    return batch(env, [...debts(env, player, 1), follow(env, 'charlieGift')])
  },
  charlieGift(env) {
    const player = env.state.players[env.state.active]
    const definition = selectRandomCard(env)
    if (definition) return { type: 'CARD_EFFECT', playerId: player.id, sourceId: env.source.sourceId,
      payload: { addToHand: { ...token(env, definition, 1), phantom: true } } }
  },
  haltClose(env) { own(env).skipEndSettlementTurn = env.state.turn },
  durability(env) {
    for (const player of alliedPlayers(env.state, own(env).id)) if (player.image) player.image.durability++
  },
  gini(env) {
    const exchange = allegiance(env, env.source.sourceId)
    if (!exchange) return
    const previousOwner = env.findUnit(exchange.targets[1])?.playerId
    if (!previousOwner) return
    return batch(env, [publicDeckInsertion(previousOwner, env.source.sourceId, token(env, 'capital-21')), exchange])
  },
  trade(env) {
    const actor = unit(env)
    if (!actor?.marks) return
    const options = [
      ...(own(env).energy >= 1 ? [text('buy', '购入', 'confirm', 'capital/22')] : []),
      ...(actor.marks.count > 0 ? [text('sell', '卖出', 'confirm', 'capital/23')] : []),
    ]
    const plan = { choice: 'trade', unitId: actor.id } as const
    if (options.length === 1) return batch(env, resolveCapitalChoice(env, plan, options[0]))
    if (options.length === 2) show(env, '刘姐 · 资产交易', [...options, text('cancel', '取消', 'cancel')], plan)
  },
  gordon(env) { return roll(env, 'gordonResult', { unitId: env.source.sourceId }) },
  gordonResult(env) {
    const actor = env.findUnit(String(env.observed?.payload.unitId))?.unit
    if (points(env) === 6 && isLiving(actor) && actor.definitionId === 'capital-gedeng') {
      show(env, '戈登 · 选择变身',
        ['10.1', '10.2'].map(id => ({ id, kind: 'unit', role: 'display', definitionId: 'capital-' + id })),
        { choice: 'gordon', unitId: actor.id })
    }
  },
  loadedDie(env) {
    const rx = env.observed
    if (!rx || rx.settledValue === undefined) return
    env.state.pendingChoice = dieChoiceView(own(env).id, env.source.id, rx.id, dieSize(rx.result?.dieSize), rx.settledValue)
  },
  divineDraw(env) {
    if (env.observed && own(env).deck.length) return roll(env, 'divineDrawResult', { drawId: env.observed.id })
  },
  divineDrawResult(env) {
    const player = own(env)
    const drawn = player.deck.slice(0, viewOptionCount(player, points(env)))
    const eventId = Number(env.observed?.payload.drawId)
    if (eventId && drawn.length) show(env, '神抽·戈登 · 选牌或置底',
      [...drawn.map(cardOption), text('bottom', '取消抽牌并将所查看的牌置底', 'cancel')],
      { choice: 'divineDraw', eventId, ids: drawn.map(card => card.id) })
  },
  risk(env, change) {
    if (change.targetId) schedule(env, own(env), change.targetId, {
      handler: 'modifyStats', target: 'selected', stats: { attack: 4, health: 4, untilDeath: true },
    })
  },
  angel(env) { return roll(env, 'angelResult', { paid: paid(env) }) },
  angelResult(env) {
    if (points(env) > 0 && points(env) <= Number(env.observed?.payload.paid ?? 0)) own(env).freeLeftPlayTurn = env.state.turn
  },
  bull(env) {
    const phantoms = Array.from({ length: 3 }, (_, i) => {
      const id = selectRandomCard(env)
      return id ? [add(env, { ...token(env, id, i), phantom: true })] : []
    }).flat()
    return batch(env, [...phantoms, follow(env, 'bullFinish')])
  },
  bullFinish(env) {
    return batch(env, [...debts(env, own(env), 1), follow(env, 'bullTransform')])
  },
  bullTransform(env) {
    return changeMarkets(env, falling, rising)
  },
  overdraft(env) { return batch(env, Array.from({ length: 3 }, () => follow(env, 'burnOne'))) },
  burnOne(env) {
    const pile = own(env).deck
    const owing = pile.filter(card => card.definitionId === debtId)
    const selected = env.random(owing.length ? owing : pile)
    if (selected) return burn(env, selected)
  },
  forecast(env) {
    const image = own(env).image
    if (image) return loanDie(env, image.card.id)
  },
  closingRefund(env) { if (market(own(env)) === rising) gainEnergy(env.state, own(env), paid(env)) },
  closingChoice(env) {
    const card = own(env).hand[0]
    if (!card || own(env).energy < 1 || closed(env)) return
    const preview = { ...card, derived: true as const, phantom: true as const }
    show(env, '收盘 · 支付 1 能量复制最左侧手牌', [{ ...cardOption(preview), role: 'display' }, text('cancel', '取消', 'cancel')],
      { choice: 'closing', cardId: card.id })
  },
  closingRepeat(env) {
    const player = own(env)
    const card = player.hand[0]
    if (!card || card.id !== env.source.payload.cardId) return
    return batch(env, [deckInsertion(player.id, env.source.sourceId, card, 'bottom', { playerId: player.id, zone: 'hand' }),
      add(env, { ...card, ...token(env, card.definitionId), phantom: true }), follow(env, 'closingChoice')])
  },
  gamble(env) {
    const cards = Array.from({ length: viewOptionCount(own(env), 4) }, (_, i) => {
      const id = selectRandomCard(env, capitalPool(env))
      return id ? [token(env, id, i)] : []
    }).flat()
    showGamble(env, cards, 3)
  },
  gambleDamage(env) {
    const rival = foe(env)
    const target = env.random([...(isLivingPlayer(env.state, rival.id) ? [rival.id] : []), ...rival.units.filter(isLiving).map(unit => unit.id)])
    if (target) return damage(own(env).id, own(env).id, target, 10 + env.cardDamageBonus, 'CARD_DAMAGE')
  },
  opportunity(env) { gainEnergy(env.state, own(env), 1) },
  bribe(env) {
    const player = own(env)
    const receiver = foe(env)
    const first = player.hand[0]
    if (!first) return
    schedule(env, receiver, receiver.id, effect('bribeChoice'))
    return deckInsertion(receiver.id, env.source.sourceId, first, 'top', { playerId: player.id, zone: 'hand' })
  },
  bribeChoice(env) {
    const top = own(env).deck[0]
    show(env, '贿赂 · 选择如何处理堆顶', [
      ...(top ? [cardOption(top)] : []),
      text('leave', '为对手恢复 16 点生命', 'confirm', 'common/cancel'),
    ],
      { choice: 'bribe', cardId: top?.id ?? '' })
  },
  bubble(env) {
    const play = env.observed
    if (play) {
      const player = env.state.players[play.playerId]
      return batch(env, Array.from({ length: (player.cardsUsedThisTurn ?? 0) + 1 }, () => draw(env, player.id)))
    }
  },
  bear(env) {
    own(env).freezePhantomBurdenTurn = env.state.turn
    return changeMarkets(env, rising, falling)
  },
  credit(env) {
    const player = own(env)
    player.energyOverflowTurn = env.state.turn
    gainEnergy(env.state, player, paid(env))
    player.burden.PLAY_CARD = Math.max(0, player.burden.PLAY_CARD - 1)
    return batch(env, debts(env, player, 3))
  },
  spread(env, change) {
    const target = env.findUnit(change.targetId ?? '')?.unit
    if (!isLiving(target)) return
    const others = unitsInResolutionOrder(env.state).map(({ unit }) => unit).filter(unit => unit.id !== target.id && isLiving(unit))
    env.stats(target.id, others.length, others.length, 'untilDeath')
    return batch(env, [...debts(env, own(env), others.length),
      ...others.map(unit => follow(env, 'spreadOthers', { targetId: unit.id }))])
  },
  spreadOthers(env) {
    const found = env.findUnit(String(env.source.payload.targetId))
    if (!found || !isLiving(found.unit)) return
    env.stats(found.unit.id, -1, -1, 'untilDeath')
    if (found.unit.currentHealth <= 0) return { type: 'DEATH', playerId: found.playerId, sourceId: found.unit.id, targets: [found.unit.id] }
  },
  restructure(env) {
    const from = env.source.payload.from as Command | undefined
    const exchanges = Number(env.source.payload.exchanges ?? 0)
    show(env, from ? '资产重组 · 交换「' + commandNames[from] + '」负担 · 还可交换 {remaining} 次' : '资产重组 · 选择一种负担 · 还可交换 {remaining} 次',
      [...commands.filter(command => command !== from).map(command => text(command, commandNames[command])),
        ...(!from ? [text('pass', '结束调整', 'cancel')] : [])], { choice: 'burden', from, exchanges },
      { remaining: restructureExchangeLimit - exchanges })
  },
  barrier(env) {
    const target = env.findUnit(env.observed?.sourceId ?? '')?.unit
    if (isLiving(target)) {
      target.attackLockedTurn = env.state.turn
      if (env.origin) (target.effectOrigins ??= {}).attackLock = env.origin
    }
  },
  deadCat(env) {
    const player = own(env)
    ;(env.state.timedEffects ??= []).push({
      kind: 'delayedPlayerDeath', id: env.source.id, playerId: player.id, sourceId: env.source.sourceId,
      targetId: player.id, turn: player.ownTurns + 1, effect: effect('closeDebt'), origin: env.origin,
    })
    return env.emit('HEAL', [player.id], { amount: player.maxHealth, allowDyingPlayer: true })
  },
  closeDebt(env) {
    const player = own(env)
    player.health = 0
    return env.emit('PLAYER_DEATH', [player.id])
  },
  marketStart(env) {
    const player = own(env)
    const image = player.image
    if (!image) return
    const predictor = auraSources(player, env.catalog, 'predictMarket')[0]
    if (!predictor) return loanDie(env, image.card.id)
    const currentlyRising = image.card.definitionId === rising
    show(env, '詹妮弗 · 预测风向', [
      text('change', '会改变', 'confirm', currentlyRising ? 'common/down' : 'common/up'),
      text('stable', '不会改变', 'confirm', currentlyRising ? 'common/up' : 'common/down'),
    ],
      { choice: 'predict', imageId: image.card.id, unitId: predictor.id })
  },
  marketResult(env) {
    const player = own(env)
    const image = player.image
    const params = env.observed?.payload
    if (!image || image.card.id !== params?.imageId || !points(env)) return
    const previous = image.card.definitionId
    const next = previous === rising ? (points(env) < image.durability ? falling : rising)
      : previous === falling ? (points(env) > image.durability ? rising : falling)
        : points(env) >= image.durability ? rising : falling
    const change = previous !== next
    const predictor = env.findUnit(String(params.predictorId))?.unit
    if (isLiving(predictor) && params.prediction === change) {
      const before = predictor.currentHealth
      env.stats(predictor.id, change ? currentAttack(env.state, player, predictor, env.catalog) : 1,
        change ? maxHealthOf(predictor) : 1, 'untilDeath')
      if (change && !predictor.infiniteHealth) predictor.currentHealth = before * 2
    }
    if (change) return transformImage(env, next)
  },
  debt(env) {
    const player = own(env)
    if (player.energy < 1) return
    player.energy--
    return draw(env)
  },
  recall(env, change) { if (change.targetId) return allegiance(env, change.targetId, true) },
}

function showGamble(env: Env, cards: Card[], remaining: number) {
  const title = remaining ? '碰碰运气 · 替换一张牌（剩余 ' + remaining + ' 次）' : '碰碰运气 · 确认最终牌面'
  const finish = remaining ? text('stop', '结束替换', 'cancel') : text('stop', '确认', 'confirm', 'common/confirm')
  show(env, title, [...cards.map(cardOption), finish],
    { choice: 'gamble', cards, remaining })
}
function pairCount(cards: readonly Card[]) {
  const totals = new Map<string, number>()
  let pairs = 0
  for (const card of cards) {
    const matches = totals.get(card.definitionId) ?? 0
    pairs += matches
    totals.set(card.definitionId, matches + 1)
  }
  return pairs
}
export function resolveCapitalChoice(env: Env, plan: CapitalChoice, option: ViewOption): EventInput[] {
  const player = own(env)
  switch (plan.choice) {
    case 'trade': {
      const unit = env.findUnit(plan.unitId)?.unit
      if (!isLiving(unit) || !unit.marks) return []
      if (!((option.id === 'buy' && player.energy >= 1) || (option.id === 'sell' && unit.marks.count))) return []
      const uses = unit.skillUses ??= { turn: 0, game: 0 }
      uses.turn++
      uses.game++
      if (option.id === 'buy') {
        return [pay(env, 1, 'ACTIVE_SKILL'), env.emit('CARD_EFFECT', [unit.id], {
          effects: [{ handler: 'addMarks', amount: market(player) === falling ? 2 : 1, target: 'selected' }], effectOrigin: env.origin,
        })]
      }
      if (option.id === 'sell' && unit.marks.count) {
        unit.marks.count--
        gainEnergy(env.state, player, market(player) === rising ? 2 : 1)
      }
      return []
    }
    case 'gordon': {
      const source = env.findUnit(plan.unitId)?.unit
      if (!isLiving(source) || source.definitionId !== 'capital-gedeng' || option.kind !== 'unit') return []
      return [{ type: 'REPLACE_UNIT', playerId: player.id, sourceId: source.id, targets: [source.id],
        payload: { definitionId: option.definitionId, expectedDefinitionId: source.definitionId } }]
    }
    case 'die': {
      if (option.id === dieChoiceOptions.cancel || option.id === 'keep') return []
      const roll = env.state.history.find(record => record.id === plan.eventId && record.type === 'ROLL_DICE')
      const value = option.id === dieChoiceOptions.confirm ? plan.selected : plan.selected === undefined ? Number(option.id) : undefined
      if (roll && value !== undefined && Number.isInteger(value) && value >= 1 && value <= dieSize(roll.result?.dieSize) && roll.settledValue !== value) {
        roll.result = { ...roll.result, originalPoints: roll.result?.points, points: value }
        const before = roll.settledValue
        roll.settledValue = value
        recordTrace(env.state, roll, 'value', { sourceId: env.source.sourceId, before, after: value })
        env.source.result = { rollId: roll.id, points: value }
        env.source.message = '鬼手·戈登将骰点改为 ' + value
      }
      return []
    }
    case 'divineDraw': {
      const record = env.state.history.find(record => record.id === plan.eventId && record.type === 'DRAW')
      if (!record) return []
      if (option.kind === 'card') {
        if (player.deck.some(card => card.id === option.card.id)) record.context.forcedCardId = option.card.id
        else record.context.cancelDraw = true
      } else {
        const original = player.deck.filter(card => plan.ids.includes(card.id))
        record.context.cancelDraw = true
        return [deckOrder(player.id, env.source.sourceId,
          [...player.deck.filter(card => !plan.ids.includes(card.id)), ...sample(original, original.length, env.random)])]
      }
      return []
    }
    case 'predict':
      return [loanDie(env, plan.imageId, plan.unitId, option.id === 'change')]
    case 'closing':
      return option.kind === 'card' && player.energy >= 1 && player.hand[0]?.id === plan.cardId
        ? [pay(env, 1, 'CARD_EFFECT'), follow(env, 'closingRepeat', { cardId: plan.cardId })] : []
    case 'gamble': {
      const cards = [...plan.cards]
      if (plan.remaining > 0 && option.kind === 'card') {
        const index = cards.findIndex(card => card.id === option.card.id)
        const definitionId = selectRandomCard(env, capitalPool(env))
        if (definitionId && index >= 0) cards[index] = token(env, definitionId, index)
        showGamble(env, cards, plan.remaining - 1)
        return []
      }
      return Array.from({ length: pairCount(cards) }, () => follow(env, 'gambleDamage'))
    }
    case 'bribe': {
      const top = player.deck.find(card => card.id === plan.cardId)
      if (option.kind === 'card') return [...(top ? [burn(env, top)] : []), heal(env, foe(env), 8)]
      return [heal(env, foe(env), 16)]
    }
    case 'burden': {
      if (option.id === 'pass') return debts(env, player, 2)
      const selected = option.id as Command
      const from = plan.from
      const exchanges = plan.exchanges ?? 0
      if (!from) return [follow(env, 'restructure', { from: selected, exchanges })]
      ;[player.burden[from], player.burden[selected]] = [player.burden[selected], player.burden[from]]
      return exchanges + 1 >= restructureExchangeLimit ? debts(env, player, 2) : [follow(env, 'restructure', { exchanges: exchanges + 1 })]
    }
  }
}

export function applyCapitalEffect(env: Env, effect: Change) { return rules[effect.rule](env, effect) }

export type CapitalGate = 'attackOpposingPlayer' | 'drawnRelease' | 'undirectedDraw' | 'bubble'
export function capitalTriggerMatches(env: Env, gate: CapitalGate, observed: GameEvent, playerId: PlayerId,
  sourceId?: string) {
  switch (gate) {
    case 'attackOpposingPlayer': return isPlayerId(observed.targets[0]) && !sameSide(env.state, playerId, observed.targets[0]) && !observed.context.replaced &&
      !!sourceId && !!allegiance(env, sourceId)
    case 'drawnRelease': {
      const card = currentDrawnCard(env.state, observed)
      return env.state.active === playerId && !!card && !!env.catalog.cards[card.definitionId].onDraw?.length
    }
    case 'undirectedDraw': return !observed.payload.cardId && !observed.context.forcedCardId && !observed.context.cancelDraw &&
      !!env.state.players[playerId].deck.length
    case 'bubble': return !observed.context.replacedPlay &&
      ((env.state.players[observed.playerId].cardsUsedThisTurn ?? 0) === 2 || market(env.state.players[playerId]) === falling)
  }
}
