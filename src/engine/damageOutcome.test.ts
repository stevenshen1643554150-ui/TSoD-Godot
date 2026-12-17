import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { damageOutcomeOf, damageOutcomesOf, primaryAttackOutcome } from './damageOutcome'
import { defaultEffects, type EffectHandler } from './effects'
import { act, createMatch, event, resolve } from './game'
import { exportTesterSnapshot, importTesterSnapshot } from './tester'
import type { Action, Catalog, GameState, Trigger, Unit } from './model'

const makeAlive = (unit: Unit, hp: number, attack = unit.baseAttack) =>
  Object.assign(unit, { status: 'ALIVE' as const, currentHealth: hp, baseAttack: attack })
function match(unitId = 'classic-kc', catalog = battleCatalog) {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: [unitId, 'classic-as', 'classic-js'] }, p2: { ...sampleDeck, units: [...sampleDeck.units].reverse() } }, 38)
  state.history = []
  state.players.p1.hand = []
  state.players.p2.hand = []
  const attacker = makeAlive(state.players.p1.units[0], 7, 1)
  const target = makeAlive(state.players.p2.units[0], 1, 0)
  return { state, attacker, target }
}
function withPassive(definitionId: string, ...passive: Trigger[]): Catalog {
  const unit = battleCatalog.units[definitionId]
  return { ...battleCatalog, units: { ...battleCatalog.units, [definitionId]: { ...unit, skills: { passive } } } }
}
const wakeOnDeath: Trigger = { event: 'DEATH', stage: 'after', scope: 'owner', effect: { handler: 'testWake' } }
const testWake: EffectHandler = (_effect, { observedEvent }) => observedEvent
  ? [event('WAKE', observedEvent.playerId, observedEvent.sourceId, [observedEvent.sourceId], { forced: true })] : []
const handlers: Readonly<Record<string, EffectHandler>> = { ...defaultEffects, testWake }
const received = (state: GameState, targetId: string) => state.history.find(item => item.type === 'RECEIVE_DAMAGE' && item.targets[0] === targetId)
function perform(state: GameState, action: Action, catalog = battleCatalog, effects = handlers) {
  const result = act(state, catalog, action, effects)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, definitionId: string, targetId?: string, catalog = battleCatalog, effects = handlers) {
  state.players.p1.hand.push({ id: 'played', definitionId })
  return perform(state, { type: 'PLAY_CARD', cardId: 'played', targetId }, catalog, effects)
}

it('余热精确击杀后即使由另一随从立刻唤醒，仍获得奖励和同一个阵亡事件凭据', () => {
  const catalog = withPassive('classic-kc', wakeOnDeath)
  const { state, target } = match('classic-kc', catalog)
  makeAlive(state.players.p2.units[1], 6)
  const next = play(state, 'constellations-16', target.id, catalog)
  const impact = received(next, target.id)!
  const death = next.history.find(item => item.type === 'DEATH')!
  const wake = next.history.find(item => item.type === 'WAKE')!
  expect(next.players.p2.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 6 })
  expect(impact.damageOutcome).toMatchObject({ healthBefore: 1, healthAfterDamage: 0, lifeLost: 1,
    kill: { eventId: death.id, cause: 'lethalDamage', exact: true } })
  expect(wake.parentId).not.toBeNull()
  expect(next.players.p1.cardDamageBonus).toBe(1)
})

it.each([false, true])('余热在过量伤害或坚韧时不给刚好击杀奖励，坚韧 %s', tough => {
  const { state, target } = match()
  target.tough = tough
  if (!tough) state.players.p1.cardDamageBonus = 1
  const next = play(state, 'constellations-16', target.id)
  const impact = received(next, target.id)!
  expect(impact.damageOutcome?.kill?.exact).toBe(tough ? undefined : false)
  expect(impact.damageOutcome?.savedByTough).toBe(tough)
  expect(next.players.p1.hand).toEqual([])
  expect(next.players.p1.cardDamageBonus).toBe(tough ? undefined : 1)
  if (tough) {
    expect(next.players.p2.units[0]).toMatchObject({ currentHealth: 1, status: 'ALIVE' })
    expect(next.history.some(item => ['DEATH', 'ENTER', 'WAKE'].includes(item.type))).toBe(false)
  } else {
    expect(next.players.p2.units[0]).toMatchObject({ currentHealth: -1, status: 'DORMANT' })
    expect(impact.damageOutcome).toMatchObject({ lifeLost: 2, healthAfterDamage: -1, kill: { cause: 'lethalDamage' } })
  }
})

it('刚好击杀比较数值处理修改后的伤害和受击前生命', () => {
  const { state, target } = match()
  state.players.p1.health = 5
  state.players.p1.ciphers = [{ id: 'eye', definitionId: 'gods-21.3' }]
  target.currentHealth = 100
  state.active = 'p2'
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', 'released-ember', [], {
    releasedCard: { id: 'released-ember', definitionId: 'constellations-16' }, fixedTarget: target.id,
  })], handlers)
  const waiting = state
  const next = perform(waiting, { type: 'CHOOSE_OPTION', optionId: waiting.pendingChoice!.options[0].id })
  expect(received(next, target.id)?.damageOutcome).toMatchObject({
    amount: 100, healthBefore: 100, lifeLost: 100, kill: { exact: true },
  })
  expect(next.players.p1.cardDamageBonus).toBe(1)
})

it('伤害与阵亡之间的快照可继续，已经确认的击杀不因暂停或恢复丢失', () => {
  const catalog = withPassive('classic-kc', { event: 'DEATH', stage: 'after', scope: 'any',
    effect: { handler: 'offerDeckView', amount: 2 } })
  const { state, target } = match('classic-kc', catalog)
  const waiting = play(state, 'constellations-16', target.id, catalog)
  expect(waiting.pendingChoice).toBeDefined()
  const before = received(waiting, target.id)?.damageOutcome
  expect(before?.kill?.exact).toBe(true)
  const restored = importTesterSnapshot(exportTesterSnapshot(waiting), catalog)
  const next = perform(restored, { type: 'CHOOSE_OPTION', optionId: restored.pendingChoice!.options[0].id }, catalog)
  expect(received(next, target.id)?.damageOutcome).toEqual(before)
  expect(next.players.p1.cardDamageBonus).toBe(1)
})

it('一次攻击可以同时确认本体打击与反伤击杀，两者按各自目标记录', () => {
  const { state, attacker, target } = match()
  attacker.currentHealth = 1
  target.baseAttack = 1
  resolve(state, battleCatalog, [event('ATTACK', 'p1', attacker.id)])
  const attack = state.history.find(item => item.type === 'ATTACK')
  expect(damageOutcomesOf(state, attack!).map(hit => hit.targetId)).toEqual([target.id, attacker.id])
  expect(primaryAttackOutcome(state, attack)).toMatchObject({ targetId: target.id, reflected: false, kill: { exact: true } })
  expect(received(state, attacker.id)?.damageOutcome).toMatchObject({ sourceId: target.id, reflected: true, kill: { exact: true } })
})

it('穿心消灭有剩余生命的目标是击杀，保留此前生命损失且不算刚好击杀', () => {
  const { state, attacker, target } = match()
  target.currentHealth = 4
  target.tough = true
  attacker.keen = true
  resolve(state, battleCatalog, [event('ATTACK', 'p1', attacker.id)])
  expect(target.status).toBe('DORMANT')
  expect(received(state, target.id)?.damageOutcome).toMatchObject({
    healthAfterDamage: 3, lifeLost: 1, savedByTough: false, kill: { cause: 'attackExecution', exact: false },
  })
})

it('直接消灭绕过坚韧且没有归因到伤害事件', () => {
  const { state, target } = match()
  target.tough = true
  resolve(state, battleCatalog, [event('DEATH', 'p2', target.id, [target.id], { destroy: true })])
  expect(target.status).toBe('DORMANT')
  expect(received(state, target.id)).toBeUndefined()
})

it('背水一战识别被攻击击杀后立即醒来的目标', () => {
  const catalog = withPassive('classic-kc', wakeOnDeath)
  const { state, attacker, target } = match('classic-kc', catalog)
  makeAlive(state.players.p2.units[1], 6)
  const top = state.players.p1.deck[0]
  const next = play(state, 'potato-8', attacker.id, catalog)
  expect(next.players.p2.units[0].status).toBe('ALIVE')
  expect(next.players.p1.hand).toContainEqual(top)
  expect(primaryAttackOutcome(next, next.history.find(item => item.type === 'ATTACK'))?.kill?.exact).toBe(true)
  expect(received(next, target.id)?.damageOutcome?.kill).toBeDefined()
})

it('背水一战不把另一个攻击后技能的伤害归给普通攻击', () => {
  const catalog = withPassive('classic-kc', { event: 'ATTACK', stage: 'after', scope: 'owner', selfTarget: true,
    effect: { handler: 'testFollowUp' } })
  const testFollowUp: EffectHandler = (_effect, { observedEvent, sourceId }) => [
    event('RECEIVE_DAMAGE', 'p1', sourceId, observedEvent?.targets, { amount: 4, damageSource: 'SKILL_DAMAGE' }),
  ]
  const { state, attacker, target } = match('classic-kc', catalog)
  target.currentHealth = 5
  const top = state.players.p1.deck[0]
  const next = play(state, 'potato-8', attacker.id, catalog, { ...handlers, testFollowUp })
  expect(next.players.p1.discard).toContainEqual(top)
  expect(next.players.p1.hand).not.toContainEqual(top)
  expect(next.players.p2.units[0].status).toBe('DORMANT')
  expect(primaryAttackOutcome(next, next.history.find(item => item.type === 'ATTACK'))?.kill).toBeUndefined()
})

it('别西卜攻击已击杀的敌人即使立即活着回到场上，也不会追加自伤', () => {
  const catalog = withPassive('classic-kc', wakeOnDeath)
  const { state, attacker } = match('gods-biexibu', catalog)
  makeAlive(state.players.p2.units[1], 6)
  resolve(state, catalog, [event('ATTACK', 'p1', attacker.id)], handlers)
  expect(state.players.p2.units[0].status).toBe('ALIVE')
  expect(attacker.currentHealth).toBe(7)
  expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE')).toHaveLength(1)
})

it('牌手脱离濒死不记击杀，下一次确认败北的打击可记精确击杀', () => {
  const catalog = withPassive('classic-kc', { event: 'PLAYER_DEATH', stage: 'when', scope: 'owner', perTurn: 1,
    effect: { handler: 'heal', amount: 1, target: 'self' } })
  const { state } = match('classic-kc', catalog)
  makeAlive(state.players.p2.units[1], 6)
  state.players.p2.health = 1
  const hit = event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 1, damageSource: 'CARD_DAMAGE' })
  resolve(state, catalog, [hit])
  expect(state.phase).toBe('action')
  expect(received(state, 'p2')?.damageOutcome?.kill).toBeUndefined()
  resolve(state, catalog, [hit])
  expect(state.winner).toBe('p1')
  const final = state.history.findLast(item => item.type === 'RECEIVE_DAMAGE')
  expect(damageOutcomeOf(state, final)?.kill).toMatchObject({ cause: 'playerDefeat', exact: true })
})

it.each([[3, 0, 'ended'], [4, 1, 'action']])('牌手从负生命治疗 %i 点至 %i，进入 %s', (amount, health, phase) => {
  const catalog = withPassive('classic-kc', { event: 'PLAYER_DEATH', stage: 'when', scope: 'owner',
    effect: { handler: 'heal', amount, target: 'self' } })
  const { state } = match('classic-kc', catalog)
  makeAlive(state.players.p2.units[1], 6)
  state.players.p2.health = 2
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 5, damageSource: 'CARD_DAMAGE' })])
  expect(state).toMatchObject({ phase, players: { p2: { health } } })
  const impact = received(state, 'p2')?.damageOutcome
  expect(impact).toMatchObject({ healthAfterDamage: -3, lifeLost: 5 })
  if (health === 0) expect(impact?.kill).toMatchObject({ cause: 'playerDefeat', exact: false })
  else expect(impact?.kill).toBeUndefined()
})

it('同一批伤害打败双方的每条伤害都留下判负归因', () => {
  const { state } = match()
  state.players.p1.health = 2
  state.players.p2.health = 3
  const next = play(state, 'classic-03')
  expect(next.phase).toBe('ended')
  expect(next.winner).toBeNull()
  expect(received(next, 'p1')?.damageOutcome).toMatchObject({ healthAfterDamage: -1, kill: { cause: 'playerDefeat', exact: false } })
  expect(received(next, 'p2')?.damageOutcome).toMatchObject({ healthAfterDamage: 0, kill: { cause: 'playerDefeat', exact: true } })
})
