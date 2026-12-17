import { expect, it } from 'vitest'
import { classicCatalog, classicUnits } from '../data/classic'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { validate } from './actions'
import { defaultEffects } from './effects'
import { act, createMatch, event, resolve } from './game'
import type { Action, Catalog, GameState } from './model'

const catalog: Catalog = { units: { ...prototypeCatalog.units, ...classicCatalog.units },
  cards: { ...prototypeCatalog.cards, ...classicCatalog.cards } }
const seat = { ...prototypeDeck, units: ['classic-as', 'classic-kc', 'classic-js'] }
const match = (p1 = seat) => createMatch(catalog, { p1, p2: prototypeDeck }, 32)
function run(state: GameState, action: Action, rules = catalog) {
  const result = act(state, rules, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('正式首包全部随从和十八张游戏牌都已注册', () => {
  expect(Object.values(classicCatalog.units).filter(unit => !unit.derivedOnly).map(unit => unit.id)).toEqual(classicUnits.map(unit => unit.id))
  expect(Object.values(classicCatalog.cards).filter(card => !card.derivedOnly)).toHaveLength(18)
})

it('加工厂以零能量依次生产四张幻影军用牌，最后产出无人机再摧毁', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'rations', definitionId: 'classic-04' }]
  const startingDurability = catalog.cards['classic-09'].durability!
  expect(startingDurability).toBe(4)
  state.players.p1.image = { card: { id: 'factory', definitionId: 'classic-09' }, durability: startingDurability }
  const played = run(state, { type: 'PLAY_CARD', cardId: 'rations' })
  expect(played.players.p1.image?.durability).toBe(4)
  expect(played.players.p1.hand).toEqual([])
  played.players.p1.energy = 0
  const active = { type: 'ACTIVE_IMAGE', cardId: 'factory' } as const
  const used = run(run(played, active), active)
  const p = used.players.p1
  expect(p.energy).toBe(0)
  expect(p.image?.durability).toBe(2)
  expect(p.hand.map(card => card.definitionId)).toEqual(['classic-11', 'classic-05'])
  expect(p.hand.every(card => card.derived && card.phantom)).toBe(true)
  const full = structuredClone(used)
  full.players.p1.hand.push(...full.players.p1.deck.splice(0, 5))
  const decay = () => event('IMAGE_DECAY', 'p1', 'factory', ['factory'])
  resolve(full, catalog, [decay(), decay()])
  const final = full.players.p1
  expect(final.destroyed.map(card => card.definitionId)).toEqual(['classic-04', 'classic-02'])
  expect(final.image).toBeNull()
  expect(final.discard.at(-1)).toMatchObject({ id: 'factory', definitionId: 'classic-09' })
  expect(full.history.at(-1)).toMatchObject({ type: 'DISCARD_INSERT', result: { cardId: 'factory', destination: 'discard' } })
  expect(new Set(final.destroyed.map(card => card.id)).size).toBe(2)

  const completed = run(run(used, active), active)
  expect(completed.players.p1.hand.map(card => card.definitionId)).toEqual(['classic-11', 'classic-05', 'classic-04', 'classic-02'])
  expect(completed.players.p1.hand.every(card => card.derived && card.phantom)).toBe(true)
  expect(completed.players.p1.image).toBeNull()

  const endedTurn = run(used, { type: 'END_TURN' })
  expect(endedTurn.players.p1.image?.durability).toBe(1)
  for (const card of p.hand) {
    expect(endedTurn.players.p1.hand).not.toContainEqual(card)
    expect(endedTurn.players.p1.destroyed).toContainEqual(card)
  }
})

it('斩草除根手动目标限最低合法者，查看后释放并按实际扣血治疗', () => {
  const state = match()
  const p = state.players.p1
  const [target, immune] = state.players.p2.units
  Object.assign(target, { status: 'ALIVE', currentHealth: 1 })
  Object.assign(immune, { status: 'ALIVE', currentHealth: 1, cardImmune: true })
  p.health = 20
  p.hand = [{ id: 'slash', definitionId: 'classic-16' }]
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'slash' }).candidates)
    .toEqual([{ playerId: 'p2', unitId: target.id }])
  p.hand = [{ id: 'scope', definitionId: 'classic-11' }]
  p.deck[0] = { id: 'viewed-slash', definitionId: 'classic-16' }
  const pending = run(state, { type: 'PLAY_CARD', cardId: 'scope' })
  const next = run(pending, { type: 'CHOOSE_OPTION', optionId: p.deck[1].id })
  expect(next.players.p1.health).toBe(22)
  expect(next.players.p2.units[0]).toMatchObject({ status: 'DORMANT', currentHealth: -1 })
  expect(next.players.p2.units[1].status).toBe('ALIVE')
  expect(next.history.findLast(item => item.type === 'HEAL')).toMatchObject({ originalValue: 2, settledValue: 2 })
})

it('预谋由持有者选择，可使牌手脱离濒死，放弃会保留密文并正常判负', () => {
  const state = match()
  state.players.p2.health = 3
  state.players.p2.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 12 })])
  expect(state.phase).toBe('action')
  expect(state.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  expect(state.players.p2.health).toBe(-9)
  const used = run(state, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  expect(used.players.p2).toMatchObject({ health: 3, ciphers: [], discard: [{ id: 'premeditation' }] })
  expect(used.history.find(item => item.type === 'PLAYER_DEATH')?.status).toBe('skipped')
  expect(used.history.filter(item => item.type === 'HEAL')).toHaveLength(1)
  const declined = run(state, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline' })
  expect(declined).toMatchObject({ phase: 'ended', winner: 'p1', players: { p2: { health: -9 } } })
  expect(declined.players.p2.ciphers.map(card => card.id)).toEqual(['premeditation'])
  const stopped = run(state, { type: 'HALT_EVENTS' })
  expect(stopped).toMatchObject({ eventsHalted: true, eventStack: [], eventQueue: [] })
  expect(stopped.pendingChoice).toBeUndefined()
  expect(stopped.history.slice(-2).map(item => item.result?.outcome)).toEqual(['halted', 'halted'])
  expect(act(stopped, catalog, { type: 'END_TURN' }).ok).toBe(false)
})

it('己方随从受到非致死伤害后发动预谋，按实际伤害分别治疗随从和牌手', () => {
  const state = match()
  const owner = state.players.p2
  const unit = owner.units[0]
  owner.health = 25
  owner.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  Object.assign(unit, { status: 'ALIVE', currentHealth: 5 })
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', [unit.id], { amount: 2 })])
  expect(state.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  const used = run(state, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  expect(used.players.p2.health).toBe(27)
  expect(used.players.p2.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 5 })
  expect(used.history.filter(item => item.type === 'HEAL').map(item => [item.targets[0], item.settledValue]))
    .toEqual([[unit.id, 2], ['p2', 2]])
})

it.each([3, 0])('己方随从致死时仍可发动预谋，仅治疗牌手，即使随从已唤醒（基础休眠 %i）', baseSleep => {
  const state = match()
  const owner = state.players.p2
  const unit = owner.units[0]
  owner.health = 25
  owner.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  Object.assign(unit, { status: 'ALIVE', currentHealth: 2, baseSleep })
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', [unit.id], { amount: 7 })])
  expect(state.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  expect(state.history.find(item => item.type === 'DEATH')).toMatchObject({ status: 'resolved' })
  const used = run(state, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  expect(used.players.p2.health).toBe(32)
  expect(used.players.p2.units[0]).toEqual(unit)
  expect(used.history.filter(item => item.type === 'HEAL').map(item => item.targets)).toEqual([['p2']])
})

it('约翰按实付能量逐点安排随机伤害，第一击阵亡后第二击重选目标', () => {
  const state = match()
  state.randomState = 0
  state.players.p1.units[2].status = 'ALIVE'
  const target = state.players.p2.units[0]
  Object.assign(target, { status: 'ALIVE', currentHealth: 1 })
  state.players.p2.energy = 2
  resolve(state, catalog, [event('SPEND_ENERGY', 'p2', 'p2', [], {
    payment: { cost: 2, spendEnergy: true, increaseBurden: false, source: 'OTHER' },
  })])
  expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE').map(item => [item.targets[0], item.settledValue]))
    .toEqual([[target.id, 1], ['p2', 1]])
  expect(state.players.p2.health).toBe(39)
})

it('凯文在技能数值处理增加次数，事后重放该技能，直接连锁技能只执行一次', () => {
  const state = match()
  const [ally, kevin] = state.players.p1.units
  ally.status = kevin.status = 'ALIVE'
  const skill = { type: 'ACTIVE_SKILL', unitId: kevin.id } as const
  const armed = run(state, skill)
  expect(armed.players.p1.energy).toBe(state.players.p1.energy)
  expect(validate(armed, catalog, skill).ok).toBe(false)
  resolve(armed, catalog, [event('SKILL_EFFECT', 'p1', ally.id, [], { skillFollowUp: true, effects: [] })])
  expect(armed.skillRecorders).toHaveLength(1)
  resolve(armed, catalog, [event('SKILL_EFFECT', 'p1', ally.id, [], { effects: [{ handler: 'launch' }] })], {
    ...defaultEffects,
    launch: () => [event('SKILL_EFFECT', 'p1', ally.id, [], { skillFollowUp: true, linkedSkill: true, effects: [] })],
  })
  const first = armed.history.filter(item => item.type === 'SKILL_EFFECT' && item.sourceId === ally.id && !item.payload.skillFollowUp)
  expect(first.map(item => [item.pendingValue, item.settledValue, item.payload.replay])).toEqual([[2, 1, undefined], [1, 1, true]])
  expect(armed.history.filter(item => item.type === 'SKILL_EFFECT' && item.payload.linkedSkill)).toHaveLength(1)
  expect(armed.skillRecorders).toEqual([])
  resolve(armed, catalog, [event('TURN_END', 'p1')])
  expect(armed.players.p1.units[1].skillUses).toEqual({ turn: 0, game: 1 })
  expect(validate(armed, catalog, skill).ok).toBe(true)
  armed.players.p1.units[1].skillUses!.game = 4
  expect(validate(armed, catalog, skill).reason).toContain('本局')
})

it('茶和歌阵亡计印记，满七枚上限后唤醒抽到七种彼此不同的增益', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  Object.assign(unit, { status: 'ALIVE', marks: { count: 6, limit: 7 } })
  const from = state.history.length
  resolve(state, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
  expect(unit.marks).toEqual({ count: 7, limit: 7 })
  expect(state.history.slice(from).map(item => item.type)).toEqual(['DEATH', 'SKILL_EFFECT'])
  unit.sleep = 0
  resolve(state, catalog, [event('WAKE', 'p1', unit.id, [unit.id])])
  expect(state.history.slice(from).map(item => item.type)).toEqual(['DEATH', 'SKILL_EFFECT', 'WAKE', 'SKILL_EFFECT'])
  expect(unit).toMatchObject({ block: true, cardImmune: true, cunning: true, prudent: true, keen: true, frenzy: true, taunt: true })
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 5, damageSource: 'ATTACK_DAMAGE' })])
  expect(unit.block).toBeUndefined()
  expect(unit.currentHealth).toBe(6)
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 5, damageSource: 'ATTACK_DAMAGE' })])
  expect(unit.currentHealth).toBe(5)
})

it('茶和歌保持固定七枚上限，减少后仍可由阵亡补回', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  unit.marks!.count = 7
  const changeMarks = (amount: number) => event('SKILL_EFFECT', 'p1', unit.id, [], {
    effects: [{ handler: 'addMarks', target: 'source', amount }],
  })
  resolve(state, catalog, [changeMarks(2)])
  expect(unit.marks).toEqual({ count: 7, limit: 7 })
  resolve(state, catalog, [changeMarks(-1)])
  expect(unit.marks).toEqual({ count: 6, limit: 7 })
  resolve(state, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
  expect(unit.marks).toEqual({ count: 7, limit: 7 })
  expect(state.history.some(item => item.payload.markThreshold)).toBe(false)
})

it('达到印记上限的技能若不断触发，则触发上限并保留故障瞬间的场面', () => {
  const base = catalog.units['classic-as']
  const rules: Catalog = {
    ...catalog, units: { ...catalog.units, [base.id]: { ...base, marks: { limit: 1, onLimit: [{ handler: 'probe' }] },
      skills: { active: { cost: 0, effects: [{ handler: 'addMarks', target: 'source', amount: 1 }] } } } },
  }
  const state = createMatch(rules, { p1: seat, p2: prototypeDeck }, 5)
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  const result = act(state, rules, { type: 'ACTIVE_SKILL', unitId: unit.id }, { ...defaultEffects, probe: () => [] })
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('事件链超过安全上限') })
  expect(unit.marks?.count).toBe(0)
  if (result.ok || !result.incident) throw new Error('缺少事件链故障数据')
  expect(result.incident).toMatchObject({ steps: 2001, limit: 2000 })
  expect(result.incident.partial.players.p1.units[0].marks?.count).toBe(1)
  expect(result.incident.partial.eventStack.length).toBeGreaterThan(0)
  expect(result.incident.partial.eventTrace.length).toBeGreaterThan(state.eventTrace.length)
})

it('繁琐累计来源匹配的伤害，复制当前属性与延迟消灭，同时分配独立 UUID', () => {
  const state = match({ ...seat, units: ['classic-fansuo', 'classic-as', 'classic-kc'] })
  const [researcher, original] = state.players.p1.units
  Object.assign(researcher, { status: 'ALIVE', marks: { count: 38 } })
  Object.assign(original, { status: 'ALIVE', currentHealth: 4, stun: 2, cunning: true,
    marks: { count: 3, limit: 7 }, skillUses: { turn: 1, game: 2 } })
  const victim = state.players.p2.units[0]
  victim.status = 'ALIVE'
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', original.id, [victim.id], { amount: 2 })])
  expect(researcher.marks?.count).toBe(40)
  state.turnEndEffects.push({ turnOwner: 'p2', playerId: 'p1', sourceId: 'last-chance', targetId: original.id,
    effect: { handler: 'destroyUnit', target: 'selected' } })
  resolve(state, catalog, [event('TURN_START', 'p1')])
  expect(state.pendingChoice?.continuation).toEqual({ kind: 'copyUnit', targetId: researcher.id })
  const next = run(state, { type: 'CHOOSE_OPTION', optionId: original.id })
  const copy = next.players.p1.units[0]
  expect(copy).toEqual({ ...original, id: copy.id, lane: 'left', order: 0, attacks: 0 })
  expect(copy.id).not.toBe(original.id)
  expect(copy.id).not.toBe(researcher.id)
  expect(next.players.p1.slots.left).toBe(copy.id)
  expect(next.turnEndEffects.map(item => item.targetId)).toEqual([original.id, copy.id])
  resolve(next, catalog, [event('TURN_END', 'p2')])
  expect(next.players.p1.units.slice(0, 2).map(unit => unit.status)).toEqual(['DORMANT', 'DORMANT'])
})
