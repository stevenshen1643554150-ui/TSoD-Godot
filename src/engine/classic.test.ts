import { describe, expect, it } from 'vitest'
import { classicCards, classicCatalog, classicUnits } from '../data/classic'
import { battleCatalog } from '../data/collection'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { validate } from './actions'
import { damage } from './effects'
import { act, createMatch, event, resolve } from './game'
import { createView, viewOperation, visibleViewOptions } from './view'
import { attackOf, burdenCost, maxHealthOf, type Action, type GameState, type Lane } from './model'

const catalog = { units: prototypeCatalog.units, cards: { ...prototypeCatalog.cards, ...classicCatalog.cards } }
const list = {
  ...prototypeDeck,
  cards: Object.keys(classicCatalog.cards).slice(0, 10).flatMap(id => [id, id]),
}
const match = () => createMatch(catalog, { p1: list, p2: list }, 12)
function run(state: GameState, action: Action, rules = catalog) {
  const result = act(state, rules, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function field(state: GameState, id: GameState['active'], lane: Lane) {
  const player = state.players[id]
  const unit = player.units.find(item => item.id === player.slots[lane])!
  unit.status = 'ALIVE'
  return unit
}
function hand(state: GameState, definitionId: string) {
  const id = 'classic-test-copy'
  state.players.p1.hand = [{ id, definitionId }]
  return { type: 'PLAY_CARD', cardId: id } as const
}

const attachedStatuses = {
  stun: 2, silencedUntilCleanse: true, silencedUntil: 'p2', silencedThroughTurn: 2,
  frenzy: true, prudent: true, evade: true, taunt: true, block: true, cunning: true,
  keen: true, cardImmune: true, tough: true, sweep: true, chain: true,
  attackLockedTurn: 1, extraAttacks: { turn: 1, count: 1 },
  pellinoreKeywords: { turn: 1, sweep: true, prudent: true },
} as const

const clearedStatuses = {
  stun: 0, silencedUntilCleanse: undefined, silencedUntil: undefined, silencedThroughTurn: undefined,
  frenzy: false, prudent: false, evade: false, taunt: false, block: undefined, cunning: undefined,
  keen: undefined, cardImmune: undefined, tough: undefined, sweep: undefined, chain: undefined,
  attackLockedTurn: undefined, extraAttacks: undefined, pellinoreKeywords: undefined,
}

describe('随从状态重置', () => {
  it('阵亡后触发仍可读到原状态，事后处理清除状态且保留属性增减', () => {
    const state = match()
    const observer = field(state, 'p1', 'left')
    const target = field(state, 'p1', 'middle')
    const base = catalog.units[observer.definitionId]
    const rules = { ...catalog, units: { ...catalog.units, [base.id]: { ...base, skills: { passive: [{
      event: 'DEATH' as const, stage: 'after' as const, scope: 'owner' as const, effect: { handler: 'draw', amount: 1 },
    }] } } } }
    Object.assign(target, attachedStatuses, { temporaryAttackModifier: 3 })
    const seen: Partial<typeof target>[] = []
    resolve(state, rules, [event('DEATH', 'p1', target.id, [target.id], { destroy: true })], undefined, null, (_, record) => {
      if (record.type === 'DRAW' && record.status !== 'skipped') seen.push({ ...target })
    })
    expect(seen).not.toHaveLength(0)
    expect(seen[0]).toMatchObject({ ...attachedStatuses, status: 'DORMANT' })
    const reset = Object.fromEntries(Object.keys(clearedStatuses).map(key => [key, target[key as keyof typeof target]]))
    expect(reset).toEqual(clearedStatuses)
    expect(target.temporaryAttackModifier).toBe(3)
  })

  it('退场和唤醒保留附着状态，正常入场清除状态', () => {
    const state = match()
    const target = field(state, 'p1', 'left')
    const transition = (type: 'LEAVE' | 'ENTER' | 'WAKE') =>
      resolve(state, catalog, [event(type, 'p1', target.id, [target.id])])
    Object.assign(target, attachedStatuses)
    transition('LEAVE')
    expect(target).toMatchObject({ ...attachedStatuses, status: 'NOT_DEPLOYED' })
    transition('ENTER')
    const reset = Object.fromEntries(Object.keys(clearedStatuses).map(key => [key, target[key as keyof typeof target]]))
    expect(reset).toEqual(clearedStatuses)
    expect(target.status).toBe('ALIVE')
    Object.assign(target, attachedStatuses, { status: 'DORMANT', sleep: 0, currentHealth: 0 })
    transition('WAKE')
    expect(target).toMatchObject({ ...attachedStatuses, status: 'ALIVE' })
  })

  it('零层休眠在阵亡清理后自动唤醒', () => {
    const state = match()
    const target = field(state, 'p1', 'left')
    Object.assign(target, attachedStatuses, { baseSleep: 0 })
    const seen: boolean[] = []
    resolve(state, catalog, [event('DEATH', 'p1', target.id, [target.id], { destroy: true })], undefined, null, (_, record) => {
      if (record.type === 'WAKE') seen.push(target.prudent)
    })
    expect(seen).toEqual([false])
    expect(target).toMatchObject({ status: 'ALIVE', prudent: false, stun: 0 })
  })

  it.each(['DEATH', 'ENTER'] as const)('%s 清除该随从的延迟效果，保留其他目标的效果', type => {
    const state = match()
    const ally = field(state, 'p1', 'middle')
    const target = type === 'DEATH' ? field(state, 'p1', 'left') : state.players.p1.units[0]
    const destroy = { handler: 'destroyUnit', target: 'selected' } as const
    const pending = { id: 1, playerId: 'p1', sourceId: 'test-card', targetId: target.id, effect: destroy } as const
    const allyEffect = { ...pending, turnOwner: 'p2' as const, targetId: ally.id }
    const playerEffect = { ...pending, kind: 'turnStart' as const, turn: 1, targetId: 'p1' }
    state.turnEndEffects = [{ ...pending, turnOwner: 'p2' }, { ...pending, turnOwner: 'p2', stage: 'after' }, allyEffect]
    state.timedEffects = [{ ...playerEffect, targetId: target.id }, playerEffect]
    resolve(state, catalog, [event(type, 'p1', target.id, [target.id], { destroy: true })])
    expect(state.turnEndEffects).toEqual([allyEffect])
    expect(state.timedEffects).toEqual([playerEffect])
  })
})

describe('次元召唤卡包的第一批可执行定义', () => {
  it('保留原始四名随从和十八张游戏牌，并登记芙提雅、小瑶及衍生密文', () => {
    expect(classicCards.map(card => card.number)).toEqual(Array.from({ length: 18 }, (_, index) => index + 1))
    expect(classicUnits.map(unit => [unit.tag, unit.attack, unit.health, unit.sleep]))
      .toEqual([['as', 6, 6, 3], ['kc', 0, 6, 3], ['js', 6, 6, 3], ['fansuo', 4, 8, 3], ['futiya', 4, 8, 3], ['duoluolisi', 2, 2, 3]])
    const state = match()
    expect([...state.players.p1.hand, ...state.players.p1.deck]).toHaveLength(20)
    expect(Object.values(classicCatalog.cards).filter(card => card.derivedOnly)).toHaveLength(3)
  })

  it('能源解锁通过抽牌事件抽两张牌', () => {
    const state = match()
    const next = run(state, hand(state, 'classic-01'))
    expect(next.players.p1.hand.map(card => card.id)).toEqual(state.players.p1.deck.slice(0, 2).map(card => card.id))
    const draws = next.history.slice(state.history.length).filter(event => event.type === 'DRAW')
    expect(draws).toHaveLength(2)
    expect(draws[0].parentId).toBe(draws[1].parentId)
  })

  it('军用口粮返还数值处理后的实付费用', () => {
    const base = catalog.units.sentinel
    const rules = { ...catalog, units: { ...catalog.units, sentinel: { ...base, skills: { passive: [{
      event: 'SPEND_ENERGY' as const, stage: 'numeric' as const, scope: 'owner' as const,
      effect: { handler: 'modifyEventValue', operation: 'add' as const, amount: 1 },
    }] } } } }
    const state = match()
    field(state, 'p1', 'left')
    const next = run(state, hand(state, 'classic-04'), rules)
    expect(next.players.p1.energy).toBe(2)
    expect(next.history.findLast(item => item.type === 'SPEND_ENERGY')).toMatchObject({
      originalValue: 1, pendingValue: 2, settledValue: 2,
    })
  })

  it('军用望远镜恢复后先完成未选中的战意及唤醒链，再抽所选牌，最后处理根队列', () => {
    const state = match()
    const dormant = field(state, 'p1', 'middle')
    dormant.status = 'DORMANT'
    dormant.sleep = 1
    const definitions = ['classic-17', 'classic-01', 'classic-02', 'classic-03', 'classic-04', 'classic-05']
    state.players.p1.deck = definitions.map((definitionId, index) => ({ id: 'deck-' + index, definitionId }))
    const paused = run(state, hand(state, 'classic-11'))
    expect(visibleViewOptions(paused.pendingChoice!).map(option => option.id))
      .toEqual(['deck-0', 'deck-1', 'deck-2', 'deck-3'])
    const historySize = paused.history.length
    resolve(paused, catalog, [event('HEAL', 'p1', 'queued', ['p1'], { amount: 1 })])
    expect(paused.history).toHaveLength(historySize)
    expect(paused.eventQueue).toMatchObject([{ sourceId: 'queued', status: 'queued' }])
    expect(paused.players.p1.units[1]).toMatchObject({ sleep: 1, status: 'DORMANT' })
    const resumed = run(paused, { type: 'CHOOSE_OPTION', optionId: 'deck-2' })
    expect(resumed.pendingChoice).toBeUndefined()
    expect(resumed.eventQueue).toEqual([])
    expect(resumed.players.p1.units[1]).toMatchObject({ sleep: 0, status: 'ALIVE' })
    expect(resumed.players.p1.hand.map(card => card.id)).toEqual(['deck-2'])
    expect(resumed.players.p1.deck.map(card => card.id)).toEqual(['deck-4', 'deck-5', 'deck-0', 'deck-1', 'deck-3'])
    expect(resumed.players.p1.discard.map(card => card.definitionId)).toEqual(['classic-11'])
    const types = resumed.history.slice(historySize).map(item => item.type)
    expect(types).toEqual(['CARD_EFFECT', 'REMOVE_SLEEP', 'WAKE', 'CARD_EFFECT', 'DECK_REORDER', 'DRAW', 'HAND_INSERT', 'DISCARD_INSERT', 'HEAL'])
    expect(new Set(resumed.history.map(item => item.id)).size).toBe(resumed.history.length)
  })

  it('军用望远镜空牌堆不抽牌，普通抽到战意不触发查看后释放', () => {
    const state = match()
    state.players.p1.deck = []
    const empty = run(state, hand(state, 'classic-11'))
    expect(empty.phase).toBe('action')
    expect(empty.pendingChoice).toBeUndefined()
    expect(empty.players.p1.discard.map(card => card.definitionId)).toEqual(['classic-11'])
    empty.players.p1.deck = [{ id: 'draw-only', definitionId: 'classic-17' }]
    const dormant = field(empty, 'p1', 'left')
    dormant.status = 'DORMANT'
    dormant.sleep = 2
    resolve(empty, catalog, [event('DRAW', 'p1')])
    expect(dormant.sleep).toBe(2)
    expect(empty.players.p1.hand.map(card => card.id)).toEqual(['draw-only'])
    empty.players.p1.energy = 7
    const cast = run(empty, { type: 'PLAY_CARD', cardId: 'draw-only' })
    expect(cast.players.p1.units[0].sleep).toBe(1)
  })

  it('望远镜获得本局查看增量后查看五张牌，抽一张并按原顺序将其余四张置底', () => {
    const state = match()
    const player = state.players.p1
    resolve(state, catalog, [event('CARD_EFFECT', 'p1', 'fixture-bonus', [], {
      effects: [{ handler: 'gainViewOptions', amount: 1 }],
    })])
    expect(player.viewOptionBonus).toBe(1)
    expect(state.players.p2.viewOptionBonus).toBeUndefined()
    player.deck = Array.from({ length: 7 }, (_, index) => ({ id: 'telescope-' + index, definitionId: 'classic-01' }))
    const viewed = run(state, hand(state, 'classic-11'))
    expect(viewOperation(viewed.pendingChoice!)).toBe('查看')
    expect(visibleViewOptions(viewed.pendingChoice!).map(option => option.id))
      .toEqual(player.deck.slice(0, 5).map(card => card.id))
    const chosen = run(viewed, { type: 'CHOOSE_OPTION', optionId: 'telescope-0' })
    expect(chosen.players.p1.hand.map(card => card.id)).toEqual(['telescope-0'])
    expect(chosen.players.p1.deck.map(card => card.id))
      .toEqual([5, 6, 1, 2, 3, 4].map(index => 'telescope-' + index))
    expect(chosen.players.p1.viewOptionBonus).toBe(1)
  })

  it('只用于展示的卡牌选项不登记查看后释放', () => {
    const state = match()
    state.pendingChoice = createView({
      owner: 'p1', title: '展示', continuation: { kind: 'none' },
      options: [{ kind: 'card', role: 'display', id: 'preview', card: { id: 'preview', definitionId: 'classic-17' } }],
    })
    expect(viewOperation(state.pendingChoice)).toBe('展示')
    expect(state.pendingChoice.seenCards).toEqual([])
    const chosen = run(state, { type: 'CHOOSE_OPTION', optionId: 'preview' })
    expect(chosen.history.some(item => item.payload.viewedCard)).toBe(false)
  })

  it('查看最多显示八项，翻页始终保留确认和取消并对实际看过的牌只登记一次', () => {
    const state = match()
    state.players.p2.health = 30
    state.pendingChoice = createView({
      owner: 'p2', title: '混合选项', continuation: { kind: 'none' },
      options: [
        ...Array.from({ length: 13 }, (_, index) => ({
          id: 'option-' + index, kind: 'card' as const, card: { id: 'viewed-' + index, definitionId: 'classic-17' },
        })),
        { id: 'unit', kind: 'unit', definitionId: 'sentinel' },
        { id: 'confirm', kind: 'text', label: '确认', action: 'confirm', effects: [{ handler: 'heal', amount: 2 }] },
        { id: 'cancel', kind: 'text', label: '取消', action: 'cancel' },
      ],
    })
    expect(viewOperation(state.pendingChoice)).toBe('查看与展示')
    expect(act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'confirm' }).ok).toBe(true)
    const hidden = run(state, { type: 'CHOOSE_OPTION', optionId: 'option-0' })
    expect(hidden.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.viewedCard).map(item => item.sourceId))
      .toEqual(['viewed-3', 'viewed-2', 'viewed-1', 'viewed-0'])
    const page = (state: GameState, id: string) => run(state, { type: 'CHOOSE_OPTION', optionId: 'view:' + id })
    const middle = page(state, 'next')
    expect(visibleViewOptions(middle.pendingChoice!)).toHaveLength(8)
    expect(visibleViewOptions(middle.pendingChoice!).map(option => option.id).slice(-4))
      .toEqual(['confirm', 'cancel', 'view:previous', 'view:next'])
    expect(middle.history).toEqual(state.history)
    const last = page(page(page(page(middle, 'previous'), 'next'), 'next'), 'next')
    expect(last.pendingChoice!.seenCards).toHaveLength(13)
    expect(visibleViewOptions(last.pendingChoice!).map(option => option.kind))
      .toEqual(['card', 'unit', 'text', 'text', 'text'])
    expect(run(last, { type: 'CHOOSE_OPTION', optionId: 'cancel' }).players.p2.health).toBe(30)
    const confirmed = run(last, { type: 'CHOOSE_OPTION', optionId: 'confirm' })
    expect(confirmed.players.p2.health).toBe(32)
    expect(confirmed.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.viewedCard).map(item => item.sourceId))
      .toEqual(Array.from({ length: 13 }, (_, index) => 'viewed-' + (12 - index)))
  })

  it('军用无人机允许双方角色，过滤免疫目标并将基础 5 点与牌手伤害加成一起结算', () => {
    const state = match()
    const ally = field(state, 'p1', 'left')
    const enemy = field(state, 'p2', 'middle')
    enemy.cardImmune = true
    state.players.p1.cardDamageBonus = 1
    const action = hand(state, 'classic-02')
    expect(validate(state, catalog, action).candidates?.map(target => target.unitId ?? target.playerId))
      .toEqual(['p1', ally.id, 'p2'])
    const next = run(state, { ...action, targetId: 'p2' })
    expect(next.players.p2.health).toBe(34)
    expect(next.history.findLast(event => event.type === 'RECEIVE_DAMAGE')).toMatchObject({
      sourceId: 'p1', payload: { amount: 6, damageSource: 'CARD_DAMAGE' },
    })
    expect(next.history.some(event => event.type === 'DEAL_DAMAGE')).toBe(false)
  })

  it('战场扫荡同批击倒双方牌手时判平局，所有角色的受伤和阵亡先结算', () => {
    const state = match()
    state.players.p1.health = 2
    state.players.p2.health = 3
    const ally = field(state, 'p1', 'middle')
    const rival = field(state, 'p2', 'right')
    ally.currentHealth = 1
    const action = hand(state, 'classic-03')
    const draw = run(state, action)
    expect(draw).toMatchObject({ phase: 'ended', winner: null, players: { p1: { health: -1 }, p2: { health: 0 } } })
    expect(draw.history.slice(state.history.length).filter(event => event.type === 'RECEIVE_DAMAGE')).toHaveLength(4)
    expect(draw.players.p1.units[1]).toMatchObject({ status: 'DORMANT', sleep: 3 })
    expect(draw.players.p2.units[2].currentHealth).toBe(rival.currentHealth - 3)
    expect(draw.players.p1.discard.at(-1)?.definitionId).toBe('classic-03')
    expect(act(draw, catalog, { type: 'END_TURN' }).ok).toBe(false)

    state.players.p1.health = 4
    expect(run(state, action)).toMatchObject({ phase: 'ended', winner: 'p1', players: { p1: { health: 1 } } })
  })

  it('战场扫荡按三路交错结算每个随从的伤害及阵亡，然后结算回合外和回合内牌手', () => {
    const state = match()
    const { p1: inside, p2: outside } = state.players
    for (const player of [inside, outside]) {
      player.slots = { left: player.slots.right, middle: player.slots.middle, right: player.slots.left }
      for (const lane of ['left', 'middle', 'right'] as const) field(state, player.id, lane).currentHealth = 3
      player.health = 3
    }
    const next = run(state, hand(state, 'classic-03'))
    const order = [
      outside.slots.left, inside.slots.left, outside.slots.middle, inside.slots.middle,
      outside.slots.right, inside.slots.right, outside.id, inside.id,
    ]
    const events = next.history.slice(state.history.length).filter(event =>
      event.type === 'RECEIVE_DAMAGE' || event.type === 'DEATH' || event.type === 'PLAYER_DEATH')
    expect(events.map(event => [event.type, event.targets[0]])).toEqual(order.flatMap((target, index) => [
      ['RECEIVE_DAMAGE', target], [index < 6 ? 'DEATH' : 'PLAYER_DEATH', target],
    ]))
    expect(next).toMatchObject({ phase: 'ended', winner: null })
  })

  it('军用口粮返还该牌实际支付的费用，折半下一次出牌负担并回复 4 点', () => {
    const state = match()
    state.players.p1.health = 33
    state.players.p1.burden.PLAY_CARD = 1
    const next = run(state, hand(state, 'classic-04'))
    expect(next.players.p1).toMatchObject({ health: 37, energy: 2 })
    expect(burdenCost(next.players.p1, 'PLAY_CARD')).toBe(2)
    const last = next.history.slice(state.history.length).map(event => event.type)
    expect(last).toEqual(['SPEND_ENERGY', 'PLAY_CARD', 'CARD_STAGE', 'CARD_EFFECT', 'HEAL', 'DISCARD_INSERT'])
  })

  it('军用强心剂给存活随从 +2/+3，普通唤醒恢复基础属性', () => {
    let state = match()
    const unit = field(state, 'p1', 'left')
    state = run(state, { ...hand(state, 'classic-05'), targetId: unit.id })
    expect(state.players.p1.units[0]).toMatchObject({
      currentHealth: 11, temporaryAttackModifier: 2, temporaryHealthModifier: 3,
    })
    resolve(state, catalog, [damage('p2', 'p2', unit.id, 11, 'CARD_DAMAGE')])
    expect(state.players.p1.units[0]).toMatchObject({ status: 'DORMANT', temporaryAttackModifier: 2, temporaryHealthModifier: 3 })
    for (let i = 0; i < 6; i++) state = run(state, { type: 'END_TURN' })
    const woke = state.players.p1.units[0]
    expect(woke).toMatchObject({ status: 'ALIVE', currentHealth: 8 })
    expect([attackOf(woke), maxHealthOf(woke)]).toEqual([5, 8])
  })

  it('换岗选中存活随从后交换同阵营另外两个随从的位置，包括休眠与待入场', () => {
    const state = match()
    const selected = field(state, 'p2', 'middle')
    const p2 = state.players.p2
    p2.units[0].status = 'DORMANT'
    p2.units[0].sleep = 2
    const next = run(state, { ...hand(state, 'classic-06'), targetId: selected.id })
    expect(next.players.p2.slots).toEqual({ left: p2.units[2].id, middle: selected.id, right: p2.units[0].id })
    expect(next.players.p2.units[0]).toMatchObject({ lane: 'right', status: 'DORMANT', sleep: 2 })
    expect(next.players.p2.units[2]).toMatchObject({ lane: 'left', status: 'NOT_DEPLOYED' })
    expect(next.players.p1.burden).toMatchObject({ PLAY_CARD: 1, SWAP: 0 })
    const swap = next.history.findLast(event => event.type === 'SWAP')!
    expect(next.history.find(event => event.id === swap.parentId)?.type).toBe('CARD_EFFECT')
  })

  it('基因改良的 +1/+1 永久保留，阵亡再唤醒后仍生效', () => {
    let state = match()
    const unit = field(state, 'p1', 'left')
    state = run(state, { ...hand(state, 'classic-07'), targetId: unit.id })
    resolve(state, catalog, [damage('p2', 'p2', unit.id, 9, 'CARD_DAMAGE')])
    for (let i = 0; i < 6; i++) state = run(state, { type: 'END_TURN' })
    const woke = state.players.p1.units[0]
    expect(woke).toMatchObject({ status: 'ALIVE', currentHealth: 9, permanentAttackModifier: 1, permanentHealthModifier: 1 })
    expect(attackOf(woke)).toBe(6)
  })

  it('密谋禁令清除临时属性和状态，沉默持续到施法方下个回合开始', () => {
    const striker = catalog.units.striker
    const rules = {
      ...catalog, units: {
        ...catalog.units,
        striker: { ...striker, skills: { ...striker.skills, passive: [{
          event: 'TURN_START' as const, scope: 'owner' as const, effect: { handler: 'heal', amount: 2 },
        }] } },
      },
    }
    let state = createMatch(rules, { p1: list, p2: list }, 12)
    const target = field(state, 'p2', 'middle')
    Object.assign(target, {
      permanentAttackModifier: 1, permanentHealthModifier: 2, temporaryAttackModifier: 4,
      temporaryHealthModifier: 3, currentHealth: 10, stun: 2, frenzy: true, prudent: true, evade: true, taunt: true,
    })
    state.players.p2.health = 30
    state = run(state, { ...hand(state, 'classic-08'), targetId: target.id }, rules)
    expect(state.players.p2.units[1]).toMatchObject({
      currentHealth: 8, permanentAttackModifier: 1, permanentHealthModifier: 2,
      temporaryAttackModifier: 0, temporaryHealthModifier: 0, stun: 0,
      frenzy: false, prudent: false, evade: false, taunt: false, silencedUntil: 'p1',
    })
    const active = { type: 'ACTIVE_SKILL', unitId: target.id } as const
    state = run(state, { type: 'END_TURN' }, rules)
    expect(validate(state, rules, active)).toMatchObject({ ok: false, reason: '随从处于沉默。' })
    expect(state.players.p2.health).toBe(30)
    state = run(state, { type: 'END_TURN' }, rules)
    expect(state.players.p2.units[1].silencedUntil).toBeUndefined()
    state = run(state, { type: 'END_TURN' }, rules)
    expect(state.players.p2.health).toBe(32)
    expect(validate(state, rules, active).ok).toBe(true)
  })

  it('应急包扎可治疗对手角色并遵守生命上限', () => {
    const state = match()
    const unit = field(state, 'p2', 'right')
    unit.currentHealth = 7
    const next = run(state, { ...hand(state, 'classic-10'), targetId: unit.id })
    expect(next.players.p2.units[2].currentHealth).toBe(12)
    expect(next.history.findLast(event => event.type === 'HEAL')).toMatchObject({ sourceId: 'p1', payload: { amount: 8 } })
  })

  it('军用加工厂生成的衍生牌先进入弃牌堆，再通过销毁子事件移出', () => {
    const state = match()
    state.players.p1.image = { card: { id: 'factory', definitionId: 'classic-09' }, durability: 2 }
    const original = hand(state, 'classic-01')
    const supplied = run(run(state, original), { type: 'ACTIVE_IMAGE', cardId: 'factory' })
    const generated = supplied.players.p1.hand.find(card => card.derived)
    expect(generated).toMatchObject({ definitionId: 'classic-04', derived: true, phantom: true })
    supplied.players.p1.energy = 7
    const placements: boolean[] = []
    const result = act(supplied, catalog, { type: 'PLAY_CARD', cardId: generated!.id }, undefined, (current, event) => {
      if (event.position === 0 && event.result?.cardId === generated!.id &&
        (event.type === 'DISCARD_INSERT' || event.type === 'CARD_DESTROY')) {
        placements.push(current.players.p1.discard.some(card => card.id === generated!.id))
      }
    })
    expect(result.ok).toBe(true)
    const used = result.state
    expect(placements).toEqual([true, false])
    expect(used.players.p1.discard.map(card => card.id)).toEqual([original.cardId])
    const discarded = used.history.findLast(event => event.type === 'DISCARD_INSERT')!
    expect(discarded.result).toMatchObject({ cardId: generated!.id, destination: 'discard' })
    expect(used.history.findLast(event => event.type === 'CARD_DESTROY'))
      .toMatchObject({ parentId: discarded.id, sourceId: generated!.id, status: 'resolved', result: { destination: 'destroyed' } })
    expect(used.players.p1.destroyed.filter(card => card.id === generated!.id)).toEqual([generated])
  })

  it('仅有幻影标记的牌沿用正常弃置，衍生和幻影可同时保留到销毁区', () => {
    const state = match()
    const phantom = { id: 'phantom', definitionId: 'classic-04', phantom: true } as const
    const both = { ...phantom, id: 'both', derived: true } as const
    state.players.p1.hand = [phantom, both]
    resolve(state, catalog, [phantom, both].map(card => event('DISCARD', 'p1', card.id, [card.id], { card, fromHand: true })))
    expect(state.players.p1.discard).toEqual([phantom])
    expect(state.players.p1.destroyed).toEqual([both])
    expect(state.history.filter(event => event.type === 'CARD_DESTROY').map(event => event.sourceId)).toEqual([both.id])
  })

  it('移出对局区保留双方所属和无所属记录，牌区与销毁区独立', () => {
    const state = match()
    const card = (id: string) => ({ id, definitionId: 'classic-04' })
    state.players.p1.hand = [card('one')]
    state.players.p2.hand = [card('two')]
    resolve(state, catalog, [
      event('CARD_REMOVE', 'p1', 'one', ['one'], { card: card('one'), fromHand: true }),
      event('CARD_REMOVE', 'p2', 'two', ['two'], { card: card('two'), fromHand: true }),
      event('CARD_REMOVE', 'p1', 'neutral', ['neutral'], { card: card('neutral'), unowned: true }),
    ])
    expect(state.removedCards).toEqual([{ card: card('one'), owner: 'p1' }, { card: card('two'), owner: 'p2' }, { card: card('neutral') }])
    expect(state.players.p1.hand).toEqual([])
    expect(state.players.p2.hand).toEqual([])
    expect(state.players.p1.destroyed).toEqual([])
    expect(state.players.p2.destroyed).toEqual([])
  })

  it('医疗后援只在拥有者回合结束前为己方在场角色回血 2，最后一层耐久仍会触发', () => {
    const state = match()
    state.players.p1.health = 30
    state.players.p2.health = 30
    const ally = field(state, 'p1', 'middle')
    ally.currentHealth = 3
    state.players.p1.image = { card: { id: 'medical', definitionId: 'classic-12' }, durability: 1 }
    const next = run(state, { type: 'END_TURN' })
    expect(next.players.p1).toMatchObject({ health: 32, image: null, units: [{}, { currentHealth: 5 }, {}] })
    expect(next.players.p2.health).toBe(30)
    const followUp = next.history.slice(state.history.length)
    expect(followUp.filter(event => event.type === 'HEAL').map(event => [event.targets[0], event.payload.amount]))
      .toEqual([[ally.id, 2], ['p1', 2]])
    expect(followUp.findLastIndex(event => event.type === 'HEAL'))
      .toBeLessThan(followUp.findIndex(event => event.type === 'IMAGE_DECAY'))
  })

  it('命不该绝在攻击和反伤结算后，仅给仍存活的己方攻击者 +1/+1', () => {
    const state = match()
    const attacker = field(state, 'p1', 'left')
    const defender = field(state, 'p2', 'left')
    state.players.p1.image = { card: { id: 'projection', definitionId: 'classic-14' }, durability: 3 }
    const attack = { type: 'ATTACK', unitId: attacker.id } as const
    const survived = run(state, attack)
    expect(survived.players.p1.units[0]).toMatchObject({ currentHealth: 4, temporaryAttackModifier: 1, temporaryHealthModifier: 1 })
    const history = survived.history.slice(state.history.length)
    const stage = history.findIndex(event => event.type === 'CARD_EFFECT')
    expect(history.filter(event => event.type === 'RECEIVE_DAMAGE')).toHaveLength(2)
    expect(stage).toBeGreaterThan(history.findLastIndex(event => event.type === 'RECEIVE_DAMAGE'))
    defender.temporaryAttackModifier = 4
    const killed = run(state, attack)
    expect(killed.players.p1.units[0]).toMatchObject({ status: 'DORMANT', temporaryAttackModifier: 0 })
  })

  it('生不逢时唤醒任一方休眠随从，并在敌方下个回合结束时消灭，随后移除延迟效果', () => {
    let state = match()
    const unit = field(state, 'p1', 'right')
    unit.status = 'DORMANT'
    unit.sleep = 3
    unit.currentHealth = 0
    const action = hand(state, 'classic-15')
    expect(validate(state, catalog, action).candidates).toEqual([{ playerId: 'p1', unitId: unit.id }])
    state = run(state, { ...action, targetId: unit.id })
    expect(state.players.p1.units[2]).toMatchObject({ status: 'ALIVE', sleep: 0, currentHealth: 12 })
    state = run(state, { type: 'END_TURN' })
    expect(state.players.p1.units[2].status).toBe('ALIVE')
    expect(state.turnEndEffects).toHaveLength(1)
    state = run(state, { type: 'END_TURN' })
    expect(state.turnEndEffects).toHaveLength(0)
    expect(state.players.p1.units[2]).toMatchObject({ status: 'DORMANT', currentHealth: 0, sleep: 2 })
    const death = state.history.findLast(event => event.type === 'DEATH')
    expect(state.history.find(event => event.id === death?.parentId)?.type).toBe('CARD_EFFECT')
  })

  it('生不逢时的目标提前阵亡再唤醒，敌方回合结束时不会再次被消灭', () => {
    let state = match()
    const unit = field(state, 'p1', 'right')
    Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
    state = run(state, { ...hand(state, 'classic-15'), targetId: unit.id })
    expect(state.turnEndEffects).toHaveLength(1)
    resolve(state, catalog, [
      event('DEATH', 'p1', unit.id, [unit.id], { destroy: true }),
      event('WAKE', 'p1', unit.id, [unit.id], { forced: true }),
    ])
    expect(state.turnEndEffects).toHaveLength(0)
    state = run(run(state, { type: 'END_TURN' }), { type: 'END_TURN' })
    expect(state.players.p1.units[2].status).toBe('ALIVE')
  })

  it('次元召唤同页展示八个不同随从，第八个选项也能完成替换', () => {
    const state = match()
    const target = field(state, 'p1', 'right')
    const rules = { ...catalog, units: { ...catalog.units, ...battleCatalog.units } }
    const pending = run(state, { ...hand(state, 'classic-18'), targetId: target.id }, rules)
    const options = visibleViewOptions(pending.pendingChoice!)
    expect(options).toHaveLength(8)
    expect(new Set(options.map(option => option.id)).size).toBe(8)
    expect(options.every(option => option.kind === 'unit')).toBe(true)
    expect(classicCatalog.cards['classic-18'].description).toContain('查看八个随从')
    const resumed = run(pending, { type: 'CHOOSE_OPTION', optionId: options[7].id }, rules)
    expect(resumed.players.p1.units[2]).toMatchObject({ definitionId: options[7].id, status: 'NOT_DEPLOYED' })
  })

  it.each(['ALIVE', 'DORMANT', 'NOT_DEPLOYED'] as const)(
    '次元召唤跨卡包选取替换随从，原状态为 %s 时也以未入场状态开始', priorStatus => {
    const state = match()
    const target = field(state, 'p1', 'right')
    target.baseSleep = 1
    target.status = priorStatus
    target.sleep = priorStatus === 'DORMANT' ? 2 : 0
    target.currentHealth = priorStatus === 'DORMANT' ? 0 : 2
    const action = { ...hand(state, 'classic-18'), targetId: target.id }
    const fixture = { ...prototypeCatalog.units.sentinel, baseAttack: 9, baseMaxHealth: 10 }
    const registered = Object.fromEntries(['a', 'b', 'c'].map(id => [id, { ...fixture, id, name: id, pack: 'classic-test' }]))
    const addedPack = { ...fixture, id: 'new-pack-unit', name: '新卡包测试随从', pack: 'future-pack-test' }
    const rules = { ...catalog, units: { ...catalog.units, ...registered, [addedPack.id]: addedPack } }
    expect(validate(state, catalog, action).reason).toBe('当前生成池没有已实装随从。')
    const before = run(state, action, { ...catalog, units: { ...catalog.units, ...registered } })
    expect(new Set(before.pendingChoice!.options.map(option => option.id))).toEqual(new Set(['a', 'b', 'c']))
    const pending = run(state, action, rules)
    const choice = pending.pendingChoice!
    expect(new Set(choice.options.map(option => option.id))).toEqual(new Set(['a', 'b', 'c', addedPack.id]))
    expect(run(state, action, rules).pendingChoice?.options).toEqual(choice.options)
    expect(pending.players.p1).toMatchObject({ hand: [], discard: [], energy: 1 })
    const effect = pending.history.find(event => event.id === choice.eventId)!
    expect(effect).toMatchObject({ type: 'CARD_EFFECT', status: 'paused', stage: 'resolve' })
    expect(pending.history.find(event => event.id === effect.parentId)?.status).toBe('paused')
    expect(act(pending, rules, { type: 'END_TURN' }).ok).toBe(false)
    expect(act(pending, rules, { type: 'CHOOSE_OPTION', optionId: 'sentinel' }).ok).toBe(false)

    const selected = { type: 'CHOOSE_OPTION', optionId: addedPack.id } as const
    const resumed = run(pending, selected, rules)
    expect(run(JSON.parse(JSON.stringify(pending)) as GameState, selected, rules)).toEqual(resumed)
    expect(resumed.pendingChoice).toBeUndefined()
    expect(resumed.players.p1.units[2]).toMatchObject({
      id: target.id, lane: 'right', definitionId: addedPack.id, baseAttack: 9, baseMaxHealth: 10, baseSleep: 0,
      status: 'NOT_DEPLOYED', sleep: 0, currentHealth: 10, enteredTurn: null,
    })
    expect(resumed.players.p1.slots.right).toBe(target.id)
    expect(resumed.history.slice(state.history.length).some(event => event.type === 'ENTER' || event.type === 'WAKE')).toBe(false)
    expect(resumed.history.find(event => event.id === effect.parentId)?.status).toBe('resolved')
    expect(resumed.history.find(event => event.parentId === effect.id)?.type).toBe('CARD_EFFECT')
    expect(resumed.history.slice(state.history.length).filter(event => event.type === 'SPEND_ENERGY')).toHaveLength(1)
    expect(resumed.players.p1.discard.map(card => card.definitionId)).toEqual(['classic-18'])
    const deployed = run(resumed, { type: 'ENTER', unitId: target.id, lane: 'right' }, rules)
    expect(deployed.players.p1.units[2]).toMatchObject({ status: 'ALIVE', enteredTurn: deployed.turn })
    expect(deployed.players.p1).toMatchObject({ energy: 0, burden: { PLAY_CARD: 1, ENTER: 1 } })
  })
})
