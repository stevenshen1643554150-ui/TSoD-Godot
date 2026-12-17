import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { defaultEffects, type EffectHandler } from './effects'
import { act, createMatch, event, resolve } from './game'
import { drawnDefinitionAtCompletion, matchesEventOutcome } from './operationOutcome'
import { exportTesterSnapshot, importTesterSnapshot } from './tester'
import type { Action, Card, CardDefinition, Catalog, Effect, GameState, Trigger, Unit } from './model'

const unitId = 'classic-kc'
const fixtureId = 'test-condition'
const card = (definitionId: string, id = definitionId): Card => ({ id, definitionId })
const heal = { handler: 'heal', amount: 3 } satisfies Effect
const drawCondition = { handler: 'drawThenMatchPack', pack: 'yuepunk', followUp: heal } satisfies Effect
const wakeCondition = { handler: 'reduceSleepThen', amount: 2, target: 'selected', followUp: heal } satisfies Effect
const targetRules = { side: 'ally', kind: 'unit', unitState: 'dormant' } satisfies CardDefinition['targetRules']
const transform = (definitionId: string, stage: 'after' | 'post' = 'after'): Trigger => ({
  scope: 'owner', event: 'DRAW', stage, effect: { handler: 'transformDrawnCard', definitions: [definitionId] },
})

function fixture(effect: Effect, triggers: Trigger[] = []) {
  const catalog: Catalog = {
    ...battleCatalog,
    units: { ...battleCatalog.units, [unitId]: { ...battleCatalog.units[unitId], skills: { passive: triggers } } },
    cards: { ...battleCatalog.cards, [fixtureId]: { id: fixtureId, name: '条件事件用例', pack: 'test', type: 'audio',
      description: '', effects: [effect], triggers: [], targetRules: effect === wakeCondition ? targetRules : 'none' } },
  }
  const state = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 51)
  state.history = []
  state.players.p1.hand = [card(fixtureId)]
  state.players.p1.health = 30
  const target = state.players.p1.units[0]
  const watcher = state.players[effect === wakeCondition ? 'p2' : 'p1'].units.find(unit => unit.definitionId === unitId)!
  Object.assign(watcher, { status: 'ALIVE', currentHealth: 6 })
  return { catalog, state, target }
}

const asleep = (unit: Unit, sleep: number) => Object.assign(unit, { status: 'DORMANT', currentHealth: 0, sleep })
const foundDraw = (state: GameState, id: string) =>
  state.history.find(item => item.type === 'DRAW' && item.result?.cardId === id)!
function perform(state: GameState, catalog: Catalog, action: Action, custom: Readonly<Record<string, EffectHandler>> = {}) {
  const result = act(state, catalog, action, { ...defaultEffects, ...custom })
  if (!result.ok) throw new Error(result.error)
  return result.state
}
const play = (state: GameState, catalog: Catalog, target?: Unit, custom?: Readonly<Record<string, EffectHandler>>) =>
  perform(state, catalog, { type: 'PLAY_CARD', cardId: fixtureId, targetId: target?.id }, custom)

it('减少两层确实唤醒后，即使敌方在唤醒后立即消灭该随从，仍执行后续奖励', () => {
  const { state, target, catalog } = fixture(wakeCondition, [
    { event: 'WAKE', stage: 'after', scope: 'opponent', effect: { handler: 'destroyUnit', target: 'eventTarget' } },
  ])
  asleep(target, 2)
  const next = play(state, catalog, target)
  const reduction = next.history.find(event => event.type === 'REMOVE_SLEEP')!
  const wake = next.history.find(event => event.type === 'WAKE')!
  expect(reduction.result).toMatchObject({ before: 2, after: 0, wakeEventId: wake.id })
  expect(next.players.p1.units[0].status).toBe('DORMANT')
  expect(next.players.p1.health).toBe(33)
  expect(next.history.findIndex(event => event.type === 'DEATH')).toBeLessThan(next.history.findIndex(event => event.type === 'HEAL'))
})

it('受控减少层数但没到零时，不执行若唤醒的分支', () => {
  const { state, target, catalog } = fixture(wakeCondition)
  asleep(target, 3)
  const next = play(state, catalog, target)
  expect(next.players.p1.units[0].sleep).toBe(1)
  expect(next.players.p1.health).toBe(30)
})

it('层数到零但唤醒被新事件阻止时，条件仍失败', () => {
  const delayWake: EffectHandler = (_effect, { observedEvent }) => [
    event('ADD_SLEEP', 'p1', observedEvent!.sourceId, observedEvent!.targets),
  ]
  const { state, target, catalog } = fixture(wakeCondition, [
    { event: 'WAKE', stage: 'when', scope: 'opponent', effect: { handler: 'testDelayWake' } },
  ])
  asleep(target, 2)
  const next = play(state, catalog, target, { testDelayWake: delayWake })
  const reduction = next.history.find(event => event.type === 'REMOVE_SLEEP')!
  expect(reduction.result).toMatchObject({ before: 2, after: 0 })
  expect(matchesEventOutcome(next, catalog, reduction, { type: 'woke' })).toBe(false)
  expect(next.players.p1.units[0].sleep).toBe(1)
  expect(next.players.p1.health).toBe(30)
})

it('减休眠事件里发生的无关唤醒，不计作该次减休眠唤醒了目标', () => {
  const { state, target, catalog } = fixture(wakeCondition, [
    { event: 'REMOVE_SLEEP', stage: 'after', scope: 'opponent', effect: { handler: 'testOtherWake' } },
  ])
  const other = state.players.p1.units[1]
  asleep(target, 3)
  asleep(other, 2)
  const wakeDifferent: EffectHandler = () => [event('WAKE', 'p1', other.id, [other.id], { forced: true })]
  const next = play(state, catalog, target, { testOtherWake: wakeDifferent })
  expect(next.players.p1.units[1].status).toBe('ALIVE')
  expect(next.players.p1.units[0].sleep).toBe(1)
  expect(next.players.p1.health).toBe(30)
})

it.each([
  ['yuepunk-1', 'classic-01', 30],
  ['classic-01', 'yuepunk-1', 33],
  ['yuepunk-1', 'yuepunk-4', 33],
] as const)('抽牌条件读取连锁结束时的卡包，%s → %s', (first, after, health) => {
  const { catalog, state } = fixture(drawCondition, [transform(after)])
  state.players.p1.deck = [{ ...card(first, 'confirmed-card'), phantom: true, derived: true }]
  const next = play(state, catalog)
  const result = foundDraw(next, 'confirmed-card')
  expect(next.players.p1.hand[0]).toEqual({ ...card(after, 'confirmed-card'), phantom: true, derived: true })
  expect(result.result).toMatchObject({ originalDefinitionId: first, finalDefinitionId: after })
  expect(next.players.p1.health).toBe(health)
  expect(next.history.find(item => item.type === 'TRANSFORM_CARD')?.message).not.toContain(catalog.cards[after].name)

  const original = result.result?.finalDefinitionId
  resolve(next, catalog, [event('TRANSFORM_CARD', 'p1', 'test', ['confirmed-card'], { definitionId: 'gods-1' })])
  expect(drawnDefinitionAtCompletion(next, result)).toBe(original)
})

it('连锁里额外抽牌时，条件仍检查自己的抽牌实例', () => {
  const { catalog, state } = fixture(drawCondition, [
    { event: 'DRAW', stage: 'after', scope: 'owner', perTurn: 1, effect: { handler: 'draw' } },
  ])
  state.players.p1.deck = [card('classic-01', 'original'), card('yuepunk-1', 'extra')]
  const next = play(state, catalog)
  expect(next.players.p1.hand).toHaveLength(2)
  expect(next.players.p1.health).toBe(30)
  expect(foundDraw(next, 'extra').parentId).not.toBeNull()
})

it('抽牌已成功后卡牌自行销毁，仍能读取这次抽到的原实例和身份', () => {
  const { catalog, state } = fixture({ ...drawCondition, pack: 'potato' })
  state.players.p1.deck = [card('potato-20', 'powder'), card('classic-01', 'extra')]
  const next = play(state, catalog)
  expect(next.players.p1.destroyed.map(item => item.id)).toContain('powder')
  expect(next.players.p1.health).toBe(30)
  expect(foundDraw(next, 'powder').result?.finalDefinitionId).toBe('potato-20')
})

it.each(['after', 'post'] as const)('抽到后释放选择在 %s 变形后的新版牌，原牌的效果不释放', stage => {
  const { catalog, state } = fixture(drawCondition, [transform('constellations-7', stage)])
  state.players.p1.deck = [card('potato-20', 'changing')]
  const next = play(state, catalog)
  expect(next.players.p1.health).toBe(30)
  expect(next.players.p1.hand).toHaveLength(3)
  const releases = next.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.drawnCard)
  expect(releases).toHaveLength(1)
  expect(releases[0].payload.drawnCard).toMatchObject(card('constellations-7', 'changing'))
  expect(foundDraw(next, 'changing').handledTriggers.some(item => item.eventId === releases[0].id && item.stage === 'post')).toBe(true)
})

it('斗转星移在既定触发顺序中读取刚抽卡牌的当前类型', () => {
  const { catalog, state } = fixture(drawCondition)
  const mirror: CardDefinition = { ...catalog.cards['constellations-13'], id: 'test-transform-image',
    triggers: [{ event: 'DRAW', stage: 'after', scope: 'opponent',
      effect: { handler: 'transformDrawnCard', definitions: ['classic-12'] } }] }
  const withMirror: Catalog = { ...catalog, cards: { ...catalog.cards, [mirror.id]: mirror } }
  state.players.p2.image = { card: card(mirror.id), durability: 3 }
  state.players.p1.image = { card: card('constellations-13'), durability: 3 }
  state.players.p1.deck = [card('classic-01', 'changing')]
  resolve(state, withMirror, [event('DRAW', 'p1')])
  expect(state.players.p1.image?.durability).toBe(1)
  expect(foundDraw(state, 'changing').result?.finalDefinitionId).toBe('classic-12')
})

it('满手销毁的牌没有成功抽牌记录，因此不检查卡包也不触发变形', () => {
  const { catalog, state } = fixture(drawCondition, [transform('yuepunk-1')])
  state.players.p1.handLimit = 1
  state.players.p1.deck = [card('yuepunk-1', 'overflow')]
  resolve(state, catalog, [event('DRAW', 'p1', 'test')])
  const result = foundDraw(state, 'overflow')
  expect(result.status).toBe('skipped')
  expect(matchesEventOutcome(state, catalog, result, { type: 'drawnPack', pack: 'yuepunk' })).toBe(false)
  expect(state.history.some(event => event.type === 'TRANSFORM_CARD')).toBe(false)
})

it('抽牌后暂停查看再恢复快照，条件仍使用这次抽牌实例变形后的身份', () => {
  const { catalog, state } = fixture(drawCondition, [
    { event: 'DRAW', stage: 'after', scope: 'owner', perTurn: 1, effect: { handler: 'offerDeckView', amount: 2 } },
    transform('classic-01'),
  ])
  state.players.p1.deck = [card('yuepunk-1', 'initial'), card('gods-2', 'extra-a'), card('gods-3', 'extra-b')]
  const paused = play(state, catalog)
  expect(paused.pendingChoice).toBeDefined()
  const restored = importTesterSnapshot(exportTesterSnapshot(paused), catalog)
  const next = perform(restored, catalog, { type: 'CHOOSE_OPTION', optionId: restored.pendingChoice!.options[0].id })
  expect(foundDraw(next, 'initial').result?.finalDefinitionId).toBe('classic-01')
  expect(next.players.p1.health).toBe(30)
})
