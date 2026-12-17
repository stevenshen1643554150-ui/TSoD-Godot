import { describe, expect, it } from 'vitest'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { defaultEffects } from './effects'
import { act, createMatch, event, resolve } from './game'
import type { Catalog, Trigger } from './model'
import { exportTesterSnapshot, importTesterSnapshot } from './tester'

const lists = { p1: prototypeDeck, p2: prototypeDeck }
const triggerCatalog = (passive: Trigger[]): Catalog => ({
  ...prototypeCatalog,
  units: { ...prototypeCatalog.units, sentinel: { ...prototypeCatalog.units.sentinel, skills: { passive } } },
})

describe('正式事件生命周期', () => {
  it('伤害 4→8，受到伤害时完整结算治疗和后代，再扣血并依次触发后与事后处理', () => {
    const rules = triggerCatalog([
      { event: 'RECEIVE_DAMAGE', stage: 'numeric', scope: 'any', targetScope: 'owner',
        effect: { handler: 'modifyEventValue', operation: 'multiply', amount: 2 } },
      { event: 'RECEIVE_DAMAGE', stage: 'when', scope: 'any', targetScope: 'owner',
        effect: { handler: 'heal', target: 'eventTarget', amount: 3 } },
      { event: 'HEAL', stage: 'post', scope: 'owner', effect: { handler: 'draw', amount: 1 } },
      { event: 'DRAW', stage: 'post', scope: 'owner', effect: { handler: 'probe', amount: 1 } },
      { event: 'RECEIVE_DAMAGE', stage: 'after', scope: 'any', effect: { handler: 'probe', amount: 2 } },
      { event: 'RECEIVE_DAMAGE', stage: 'post', scope: 'any', effect: { handler: 'probe', amount: 3 } },
    ])
    const state = createMatch(rules, lists, 13)
    const unit = state.players.p1.units[0]
    Object.assign(unit, { status: 'ALIVE', baseMaxHealth: 12, currentHealth: 7 })
    const seen: unknown[] = []
    const from = state.history.length
    resolve(state, rules, [event('RECEIVE_DAMAGE', 'p2', 'incoming', [unit.id], { amount: 4 })], {
      ...defaultEffects,
      probe: (effect, context) => {
        seen.push([effect.amount, context.observedEvent?.stage, unit.currentHealth])
        return []
      },
    })
    const records = state.history.slice(from)
    const [damage, multiplier, pre, heal] = records
    const draw = records.find(item => item.type === 'DRAW')!
    expect(damage).toMatchObject({
      originalValue: 4, pendingValue: 8, settledValue: 8, result: { before: 10, after: 2 }, status: 'resolved',
    })
    expect(heal).toMatchObject({ parentId: pre.id, settledValue: 3, result: { before: 7, after: 10 } })
    expect(multiplier.parentId).toBe(damage.id)
    expect(seen).toEqual([[1, 'post', 10], [2, 'after', 2], [3, 'post', 2]])
    const trace = state.eventTrace
    const stageOrder = (id: number) => trace.filter(item => item.eventId === id && item.kind === 'stage').map(item => item.stage)
    expect(stageOrder(damage.id)).toEqual(['numeric', 'when', 'resolve', 'after', 'post'])
    expect(stageOrder(heal.id)).toEqual(stageOrder(damage.id))
    expect(stageOrder(draw.id)).toEqual(['when', 'resolve', 'after', 'post'])
    expect(trace.findIndex(item => item.eventId === draw.id && item.kind === 'resolved')).toBeLessThan(
      trace.findIndex(item => item.eventId === damage.id && item.kind === 'stage' && item.stage === 'resolve'))
    expect(trace.find(item => item.eventId === damage.id && item.kind === 'value')).toMatchObject({
      stage: 'numeric', sourceId: unit.id, before: 4, after: 8,
    })
    expect(damage.handledTriggers.map(item => item.stage)).toEqual(['numeric', 'when', 'after', 'post'])
  })

  it('同一数值窗口逐个执行，每个触发的子事件先完成，数值修正只影响对应实例', () => {
    const rules = triggerCatalog([
      { event: 'RECEIVE_DAMAGE', scope: 'any', stage: 'numeric', effect: { handler: 'modifyEventValue', operation: 'add', amount: 3 } },
      { event: 'RECEIVE_DAMAGE', scope: 'any', stage: 'numeric', effect: { handler: 'draw', amount: 1 } },
      { event: 'RECEIVE_DAMAGE', scope: 'any', stage: 'numeric', effect: { handler: 'modifyEventValue', operation: 'multiply', amount: 2 } },
    ])
    const state = createMatch(rules, lists, 8)
    state.players.p1.units[0].status = 'ALIVE'
    resolve(state, rules, [
      event('RECEIVE_DAMAGE', 'p1', 'first', ['p2'], { amount: 1 }),
      event('RECEIVE_DAMAGE', 'p1', 'second', ['p2'], { amount: 2 }),
    ])
    const [first, second] = state.history.filter(item => item.type === 'RECEIVE_DAMAGE')
    expect([first.settledValue, second.settledValue]).toEqual([8, 10])
    const trace = state.eventTrace
    const firstDraw = state.history.find(item => item.parentId === first.handledTriggers[1].eventId)!
    expect(trace.findIndex(item => item.eventId === firstDraw.id && item.kind === 'resolved')).toBeLessThan(
      trace.findIndex(item => item.eventId === first.handledTriggers[2].eventId && item.kind === 'stage'))
  })

  it('拒绝在普通触发窗口修改数值，并回滚已经扣除的行动费用', () => {
    const rules = triggerCatalog([
      { event: 'RECEIVE_DAMAGE', scope: 'any', stage: 'when', effect: { handler: 'modifyEventValue', operation: 'set', amount: 3 } },
    ])
    const state = createMatch(rules, lists, 8)
    state.players.p1.units[0].status = 'ALIVE'
    const original = structuredClone(state)
    const unitId = state.players.p1.units[0].id
    expect(act(state, rules, { type: 'ATTACK', unitId })).toMatchObject({ ok: false, error: expect.stringContaining('数值处理') })
    expect(state).toEqual(original)
  })

  it('在扣费前使用待结算费用，并在超出能量时回滚整次行动', () => {
    const rules = triggerCatalog([
      { event: 'SPEND_ENERGY', scope: 'owner', stage: 'numeric',
        effect: { handler: 'modifyEventValue', operation: 'add', amount: 1 } },
    ])
    const state = createMatch(rules, lists, 18)
    const unit = state.players.p1.units[0]
    unit.status = 'ALIVE'
    const attack = { type: 'ATTACK', unitId: unit.id } as const
    const next = act(state, rules, attack)
    expect(next.ok).toBe(true)
    expect(next.state.players.p1).toMatchObject({ energy: 0, burden: { ATTACK: 1 } })
    expect(next.state.history.find(item => item.type === 'SPEND_ENERGY'))
      .toMatchObject({ originalValue: 1, pendingValue: 2, settledValue: 2 })
    state.players.p1.energy = 1
    const rejected = act(state, rules, attack)
    expect(rejected).toMatchObject({ ok: false, error: expect.stringContaining('调整后的费用') })
    expect(rejected.state).toBe(state)
    expect(state.players.p1.burden.ATTACK).toBe(0)
  })

  it('事件结算时重查目标，被子事件送入休眠的目标会取消原受伤结算', () => {
    const rules = triggerCatalog([
      { event: 'RECEIVE_DAMAGE', scope: 'owner', stage: 'when', effect: { handler: 'destroyUnit', target: 'eventTarget' } },
    ])
    const state = createMatch(rules, lists, 7)
    state.players.p1.units[0].status = 'ALIVE'
    const target = state.players.p2.units[0]
    target.status = 'ALIVE'
    resolve(state, rules, [event('RECEIVE_DAMAGE', 'p1', 'incoming', [target.id], { amount: 4 })])
    const damage = state.history.find(item => item.type === 'RECEIVE_DAMAGE')!
    expect(damage).toMatchObject({ status: 'skipped', stage: 'resolve', result: { outcome: 'skipped' } })
    expect(target).toMatchObject({ status: 'DORMANT', sleep: 3 })
    expect(state.eventTrace.filter(item => item.eventId === damage.id).map(item => item.kind))
      .toEqual(['stage', 'stage', 'paused', 'resumed', 'stage', 'skipped'])
  })

  it('回合结束时的触发可以暂停并经 JSON 恢复整个栈，只推进一次回合', () => {
    const rules = triggerCatalog([
      { event: 'TURN_END', scope: 'owner', stage: 'when', effect: { handler: 'offerDeckView', amount: 2 } },
    ])
    const state = createMatch(rules, lists, 92)
    state.players.p1.units[0].status = 'ALIVE'
    const paused = act(state, rules, { type: 'END_TURN' }).state
    const [parent, child] = paused.eventStack.map(id => paused.history.find(item => item.id === id)!)
    expect(parent).toMatchObject({ type: 'TURN_END', stage: 'when', position: 1, status: 'paused' })
    expect(child).toMatchObject({ parentId: parent.id, stage: 'resolve', status: 'paused' })
    expect(paused).toMatchObject({ turn: 1, active: 'p1' })
    const action = { type: 'CHOOSE_OPTION', optionId: paused.pendingChoice!.options[0].id } as const
    const restored = importTesterSnapshot(exportTesterSnapshot(paused), rules)
    const next = act(restored, rules, action)
    expect(next.ok).toBe(true)
    expect(next.state).toEqual(act(paused, rules, action).state)
    expect(next.state).toMatchObject({ turn: 2, active: 'p2', eventStack: [], eventQueue: [] })
    expect(next.state.history.find(item => item.id === parent.id)?.handledTriggers).toHaveLength(1)

    const pending = act(state, rules, { type: 'END_TURN' }, undefined, undefined, { pauseForHandoff: true }).state
    const resumed = act(importTesterSnapshot(exportTesterSnapshot(pending), rules), rules, action)
    expect(resumed.ok).toBe(true)
    expect(resumed.state).toMatchObject({ turn: 1, active: 'p1', eventStack: [], eventQueue: [],
      pendingTurnStart: { playerId: 'p2', turn: 2 } })
    expect(resumed.state.players.p2.hand).toEqual(state.players.p2.hand)
  })
})
