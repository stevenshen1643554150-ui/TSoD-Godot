import { describe, expect, it } from 'vitest'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { actionOptions, validate } from './actions'
import { damage } from './effects'
import { EventScheduler, type EventState } from './events'
import { act, applyPayment, createMatch, event, legalActions, resolve } from './game'
import { attackOf, burdenCost, controlledSide, lanes, type Action, type GameState, type Catalog, type Lane } from './model'

const lists = { p1: prototypeDeck, p2: prototypeDeck }
const game = (catalog = prototypeCatalog) => createMatch(catalog, lists, 42)
function play(state: GameState, action: Action, catalog = prototypeCatalog) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
it('preserves independent trace entries across actions', () => {
  const state = game()
  const next = play(state, { type: 'END_TURN' })
  expect(state.eventTrace.length).toBeGreaterThan(0)
  expect(next.eventTrace.slice(0, state.eventTrace.length)).toEqual(state.eventTrace)
  expect(next.eventTrace[0]).not.toBe(state.eventTrace[0])
})

function place(state: GameState, id: 'p1' | 'p2', index: number, lane: Lane) {
  const player = state.players[id]
  const unit = player.units[index]
  const occupant = player.units.find(item => item.id === player.slots[lane])!
  player.slots[unit.lane] = occupant.id
  occupant.lane = unit.lane
  unit.status = 'ALIVE'
  unit.lane = lane
  player.slots[lane] = unit.id
  return unit
}

describe('阶段一的对局与指令', () => {
  it('从第四轮开始每个回合独立投系统骰，额外回合也投，只有六点交换控制权', () => {
    let state = game()
    state.activityRule = 'controlSwap'
    state.round = 3
    state.turn = 5
    state.players.p1.diceSize = 20
    state.players.p1.diceWeights = [1, ...Array(19).fill(0)]
    state.randomState = 1600
    state = play(state, { type: 'END_TURN' })
    expect(state.history.some(event => event.type === 'SYSTEM_ROLL_DICE')).toBe(false)
    const hands = Object.values(state.players).map(player => player.hand.map(card => card.id))
    state = play(state, { type: 'END_TURN' })
    expect(state).toMatchObject({ round: 4, active: 'p1', controlSwapped: true })
    expect(controlledSide(state, 'p1')).toBe('p2')
    expect(state.players.p1.hand.slice(0, hands[0].length).map(card => card.id)).toEqual(hands[0])
    expect(state.players.p2.hand.map(card => card.id)).toEqual(hands[1])
    expect(state.players.p1.hasRolledDice).toBeFalsy()
    expect(state.pendingChoice).toBeUndefined()
    const roll = state.history.find(event => event.type === 'SYSTEM_ROLL_DICE')!
    const exchange = state.history.find(event => event.type === 'SWAP_CONTROL')!
    const draw = state.history.find(event => event.type === 'DRAW' && event.sequence > exchange.sequence)!
    expect(roll).toMatchObject({ sourceId: 'system', settledValue: 6, result: { dieSize: 6, system: true } })
    expect(draw.playerId).toBe('p1')

    state.players.p1.extraTurns = 1
    state.randomState = 0
    state = play(state, { type: 'END_TURN' })
    expect(state).toMatchObject({ round: 4, active: 'p1', controlSwapped: true })
    state.randomState = 1600
    state = play(state, { type: 'END_TURN' })
    expect(state).toMatchObject({ round: 4, active: 'p2', controlSwapped: false })
    expect(state.history.filter(event => event.type === 'SYSTEM_ROLL_DICE').map(event => event.settledValue)).toEqual([6, 2, 6])
    expect(state.history.some(event => event.type === 'ROLL_DICE')).toBe(false)
  })

  it('按构筑要求创建独立实例、初始抽牌和先后手能量，常规上限为 7', () => {
    let state = game()
    expect(state.players.p1).toMatchObject({ health: 40, energy: 2, energyCap: 2 })
    expect(state.players.p2.health).toBe(40)
    for (const player of Object.values(state.players)) {
      expect(player.hand).toHaveLength(3)
      expect(player.deck).toHaveLength(17)
      expect(new Set([...player.hand, ...player.deck].map(card => card.id)).size).toBe(20)
      expect(player.units.map(unit => unit.order)).toEqual([0, 1, 2])
    }
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p2).toMatchObject({ energy: 3, energyCap: 2 })
    expect(state.players.p2.hand).toHaveLength(4)
    for (let i = 0; i < 12; i++) state = play(state, { type: 'END_TURN' })
    expect(state.players.p2).toMatchObject({ energy: 7, energyCap: 7 })
    expect(() => createMatch(prototypeCatalog, { ...lists, p1: { ...prototypeDeck, cards: Array(20).fill('audio-1') } }, 42))
      .toThrow('同名游戏牌')
    expect(() => createMatch(prototypeCatalog, { ...lists, p1: { ...prototypeDeck, units: Array(3).fill('sentinel') } }, 42))
      .toThrow('三个不同')
  })

  it('构筑顺序决定初始三路，待入场随从直接在所处槽位入场', () => {
    const state = createMatch(prototypeCatalog, {
      p1: { ...prototypeDeck, units: ['warden', 'sentinel', 'striker'] },
      p2: prototypeDeck,
    }, 42)
    const player = state.players.p1
    expect(lanes.map(lane => player.units.find(unit => unit.id === player.slots[lane])?.definitionId))
      .toEqual(['warden', 'sentinel', 'striker'])
    expect(Object.values(state.players).every(side => side.units.every(unit => unit.status === 'NOT_DEPLOYED'))).toBe(true)
    const action = { type: 'ENTER', unitId: player.slots.left, lane: 'left' } as const
    expect(actionOptions(state).filter(option => option.type === 'ENTER')).toHaveLength(3)
    expect(validate(state, prototypeCatalog, { ...action, lane: 'middle' }).ok).toBe(false)
    const next = play(state, action)
    expect(next.players.p1.units[0]).toMatchObject({ lane: 'left', status: 'ALIVE' })
    expect(next.players.p1.slots).toEqual(player.slots)
  })

  it('独立计算四种负担，第三次费用 4 且仍校验攻击资格，回合开始重置', () => {
    let state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p1', 1, 'middle')
    const c = state.players.p1.units[2]
    state.players.p1.energy = 7
    state.players.p1.hand = [1, 2, 3].map(i => ({ id: 'test-' + i, definitionId: 'audio-' + (i + 1) }))
    expect(validate(state, prototypeCatalog, { type: 'PLAY_CARD', cardId: 'test-1' }).cost).toBe(1)
    state = play(state, { type: 'PLAY_CARD', cardId: 'test-1' })
    expect(validate(state, prototypeCatalog, { type: 'PLAY_CARD', cardId: 'test-2' }).cost).toBe(2)
    state = play(state, { type: 'PLAY_CARD', cardId: 'test-2' })
    expect(burdenCost(state.players.p1, 'PLAY_CARD')).toBe(4)
    expect(validate(state, prototypeCatalog, { type: 'ATTACK', unitId: a.id }).cost).toBe(1)
    state = play(state, { type: 'ATTACK', unitId: a.id })
    state = play(state, { type: 'SWAP', lane: 'left' })
    state = play(state, { type: 'ENTER', unitId: c.id, lane: 'right' })
    expect(state.players.p1.burden).toEqual({ PLAY_CARD: 2, ATTACK: 1, SWAP: 1, ENTER: 1 })
    expect(state.players.p1.energy).toBe(1)
    expect(state.players.p1.slots.middle).toBe(a.id)
    expect(state.players.p1.slots.left).toBe(b.id)
    state.players.p1.burden.ATTACK = 2
    expect(validate(state, prototypeCatalog, { type: 'ATTACK', unitId: c.id })).toMatchObject({ ok: false, cost: 4, reason: expect.stringContaining('刚入场') })
    state = play(play(state, { type: 'END_TURN' }), { type: 'END_TURN' })
    expect(state.players.p1.burden).toEqual({ PLAY_CARD: 0, ATTACK: 0, SWAP: 0, ENTER: 0 })
    expect(validate(state, prototypeCatalog, { type: 'ATTACK', unitId: a.id }).ok).toBe(true)
  })

  it('换位只枚举两条外路，右路指令自动与中路交换并保留左路', () => {
    const state = game()
    for (const [index, lane] of lanes.entries()) place(state, 'p1', index, lane)
    expect(actionOptions(state).filter(option => option.type === 'SWAP'))
      .toEqual([{ type: 'SWAP', lane: 'left' }, { type: 'SWAP', lane: 'right' }])
    expect(act(state, prototypeCatalog, { type: 'SWAP', lane: 'middle' }))
      .toMatchObject({ ok: false, state })
    const { left, middle, right } = state.players.p1.slots
    const next = play(state, { type: 'SWAP', lane: 'right' })
    expect(next.players.p1.slots).toEqual({ left, middle: right, right: middle })
    expect(next.players.p1.units.map(unit => unit.lane)).toEqual(['left', 'right', 'middle'])
    expect(next.players.p1).toMatchObject({ energy: 1, burden: { SWAP: 1 } })
  })

  it('被免加负担的指令照常支付当前费用，效果移除后恢复递增', () => {
    let state = game()
    const player = state.players.p1
    player.energy = 7
    player.burden.ENTER = 1
    player.burdenIncreaseBlocked.ENTER = true
    const enter = (lane: Lane): Action => ({ type: 'ENTER', lane, unitId: player.slots[lane] })
    state = play(state, enter('left'))
    state = play(state, enter('middle'))
    expect(state.players.p1).toMatchObject({ energy: 3, burden: { ENTER: 1, SWAP: 0 } })
    expect(state.history.findLast(item => item.type === 'SPEND_ENERGY')?.payload.payment)
      .toMatchObject({ cost: 2, spendEnergy: true, increaseBurden: false })
    expect(state.players.p2.burdenIncreaseBlocked.ENTER).toBeUndefined()

    state = play(state, { type: 'SWAP', lane: 'left' })
    expect(state.players.p1.burden).toMatchObject({ ENTER: 1, SWAP: 1 })
    delete state.players.p1.burdenIncreaseBlocked.ENTER
    state = play(state, enter('right'))
    expect(state.players.p1.energy).toBe(0)
    expect(burdenCost(state.players.p1, 'ENTER')).toBe(4)
  })

  it('左对左，回避让行，单个玄惑优先且不能指定非法目标', () => {
    const state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p2', 0, 'left')
    const c = place(state, 'p2', 1, 'middle')
    const attack: Action = { type: 'ATTACK', unitId: a.id }
    expect(validate(state, prototypeCatalog, attack).target?.unitId).toBe(b.id)
    expect(validate(state, prototypeCatalog, { ...attack, targetId: 'p2' }).ok).toBe(false)
    b.evade = true
    expect(validate(state, prototypeCatalog, attack).target).toEqual({ playerId: 'p2' })
    c.taunt = true
    c.evade = true
    expect(validate(state, prototypeCatalog, attack).target?.unitId).toBe(c.id)
  })

  it.each(['p1', 'p2'] as const)('从 %s 出发，三路攻击都锁定敌方同列随从', playerId => {
    const state = playerId === 'p2' ? play(game(), { type: 'END_TURN' }) : game()
    const rivalId = playerId === 'p1' ? 'p2' : 'p1'
    for (const [index, lane] of lanes.entries()) {
      place(state, playerId, index, lane)
      place(state, rivalId, index, lane)
    }
    for (const lane of lanes) {
      const attack = { type: 'ATTACK', unitId: state.players[playerId].slots[lane] } as const
      expect(validate(state, prototypeCatalog, attack).target).toEqual({ playerId: rivalId, unitId: state.players[rivalId].slots[lane] })
    }
  })

  it('多名玄惑候选在攻击结算时使用对局随机状态选择，回避不排除玄惑目标', () => {
    const state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p2', 1, 'middle')
    const c = place(state, 'p2', 2, 'right')
    b.taunt = c.taunt = b.evade = true
    const attack = { type: 'ATTACK', unitId: a.id } as const
    const verdict = validate(state, prototypeCatalog, attack)
    expect(verdict.candidates?.map(item => item.unitId)).toEqual([b.id, c.id])
    expect(verdict.target).toBeUndefined()
    expect(validate(state, prototypeCatalog, { ...attack, targetId: b.id }).ok).toBe(false)
    const hit = (seed: number) => play({ ...state, randomState: seed }, attack)
      .history.find(item => item.type === 'ATTACK')?.targets
    expect(hit(0)).toEqual([b.id])
    expect(hit(1000)).toEqual([c.id])
    expect(hit(0)).toEqual([b.id])
  })

  it('两个存活的相邻随从换位时至少有一个未眩晕', () => {
    const state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p1', 1, 'middle')
    const swap = { type: 'SWAP', lane: 'left' } as const
    a.stun = b.stun = 1
    expect(validate(state, prototypeCatalog, swap)).toMatchObject({ ok: false, reason: expect.stringContaining('眩晕') })
    b.stun = 0
    const next = play(state, swap)
    expect(next.players.p1.slots).toMatchObject({ left: b.id, middle: a.id })
    expect(next.players.p1.energy).toBe(1)
  })

  it('存活未眩晕随从可以与相邻的休眠随从换位，休眠随从在新位置唤醒', () => {
    const state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p1', 1, 'middle')
    b.status = 'DORMANT'
    b.sleep = 1
    const swap = { type: 'SWAP', lane: 'left' } as const
    const wake = { type: 'ENTER', unitId: b.id, lane: 'left' } as const
    a.stun = 1
    expect(validate(state, prototypeCatalog, swap).ok).toBe(false)
    a.stun = 0
    const next = play(state, swap)
    expect(next.players.p1.units[1]).toMatchObject({ lane: 'left', status: 'DORMANT', sleep: 1 })
    expect(next.players.p1.slots).toMatchObject({ left: b.id, middle: a.id })
    expect(validate(next, prototypeCatalog, { ...wake, lane: 'middle' }).ok).toBe(false)
    expect(play(next, wake).players.p1.units[1]).toMatchObject({ lane: 'left', status: 'ALIVE' })
  })

  it('任一回合结束时双方各减一层眩晕，减层先于下一回合开始', () => {
    let state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p2', 0, 'right')
    a.stun = 2
    b.stun = 1
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p1.units[0].stun).toBe(1)
    expect(state.players.p2.units[0].stun).toBe(0)
    expect(state.history.slice(-6).map(item => item.type))
      .toEqual(['TURN_END', 'REMOVE_STUN', 'REMOVE_STUN', 'TURN_START', 'DRAW', 'HAND_INSERT'])
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p1.units[0].stun).toBe(0)
    expect(state.history.filter(item => item.type === 'REMOVE_STUN')).toHaveLength(3)
  })

  it('第 25 轮结算完毕后判平，不开启第 26 轮', () => {
    const state = Object.assign(game(), { firstSeat: 'p1' as const, active: 'p1' as const, round: 25, turn: 49 })
    const last = play(state, { type: 'END_TURN' })
    expect(last).toMatchObject({ phase: 'action', active: 'p2', round: 25, turn: 50 })
    const draw = play(last, { type: 'END_TURN' })
    expect(draw).toMatchObject({ phase: 'ended', winner: null, round: 25, turn: 50 })
    expect(draw.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', result: { turnLimit: 'rounds', winner: null } })
  })

  it('第 60 个牌手回合结束后判平，额外回合和该回合之后的抽牌不再执行', () => {
    const state = Object.assign(game(), { round: 11, turn: 60 })
    const owner = state.players[state.active]
    owner.extraTurns = 2
    owner.deck = []
    const draw = play(state, { type: 'END_TURN' })
    expect(draw).toMatchObject({ phase: 'ended', winner: null, round: 11, turn: 60 })
    expect(draw.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', result: { turnLimit: 'turns', winner: null } })
  })

  it('回合结束时已经产生斩杀则先结算胜负', () => {
    const state = Object.assign(game(), { firstSeat: 'p1' as const, active: 'p2' as const, round: 25, turn: 50 })
    state.players.p1.health = 1
    resolve(state, prototypeCatalog, [event('TURN_END', 'p2', 'p2', [], { advanceTurn: true }),
      damage('p2', 'p2', 'p1', 1, 'SKILL_DAMAGE')])
    expect(state).toMatchObject({ phase: 'ended', winner: 'p2' })
    expect(state.history.at(-1)?.result?.turnLimit).toBeUndefined()
  })

  it('谜题仍在敌方回合开始时按谜题条件判定', () => {
    const state = Object.assign(game(), { active: 'p1' as const, round: 25, turn: 60 })
    state.puzzle = { title: '斩杀谜题', goal: 'lethal' }
    const next = play(state, { type: 'END_TURN' })
    expect(next).toMatchObject({ phase: 'ended', winner: 'p2', puzzle: { result: 'failed' } })
    expect(next.history.some(event => event.result?.turnLimit)).toBe(false)
  })

  it('回合自动减眩晕按双方槽位交错，下一回合只按自己槽位减休眠', () => {
    const state = game()
    for (const id of ['p1', 'p2'] as const) {
      place(state, id, 2, 'left')
      for (const unit of state.players[id].units) Object.assign(unit, { stun: 1, status: 'DORMANT', sleep: 2, currentHealth: 0 })
    }
    const { p1, p2 } = state.players
    const next = play(state, { type: 'END_TURN' })
    expect(next.history.filter(item => item.type === 'REMOVE_STUN').map(item => item.sourceId)).toEqual([
      p2.slots.left, p1.slots.left, p2.slots.middle, p1.slots.middle, p2.slots.right, p1.slots.right,
    ])
    expect(next.history.filter(item => item.type === 'REMOVE_SLEEP').map(item => item.sourceId))
      .toEqual([p2.slots.left, p2.slots.middle, p2.slots.right])
  })

  it('先命中攻击目标再结算已快照的反伤，双方原位休眠，仅在所属牌手回合开始时递减并自动唤醒', () => {
    let state = game()
    const a = place(state, 'p1', 0, 'left')
    const b = place(state, 'p2', 0, 'left')
    a.permanentAttackModifier = 2
    a.temporaryAttackModifier = 1
    a.permanentHealthModifier = 2
    b.permanentAttackModifier = 5
    state = play(state, { type: 'ATTACK', unitId: a.id })
    expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE')
      .map(item => [item.payload.damageSource, !!item.payload.reflection]))
      .toEqual([['ATTACK_DAMAGE', false], ['ATTACK_DAMAGE', true]])
    expect(state.players.p1.units[0]).toMatchObject({ status: 'DORMANT', sleep: 3, lane: 'left' })
    expect(state.players.p2.units[0]).toMatchObject({ status: 'DORMANT', sleep: 3, lane: 'left' })
    for (const [p1Sleep, p2Sleep] of [[3, 2], [2, 2], [2, 1], [1, 1], [1, 0], [0, 0]]) {
      state = play(state, { type: 'END_TURN' })
      expect(state.players.p1.units[0].sleep).toBe(p1Sleep)
      expect(state.players.p2.units[0].sleep).toBe(p2Sleep)
      expect(state.players.p1.units[0].status).toBe(p1Sleep ? 'DORMANT' : 'ALIVE')
      expect(state.players.p2.units[0].status).toBe(p2Sleep ? 'DORMANT' : 'ALIVE')
    }
    expect(state.history.filter(item => item.type === 'REMOVE_SLEEP').map(item => item.sourceId))
      .toEqual([b.id, a.id, b.id, a.id, b.id, a.id])
    expect(state.players.p1.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 10, lane: 'left' })
    expect(attackOf(state.players.p1.units[0])).toBe(7)
  })

  it('普通反伤取防守随从的当前攻击力，眩晕目标和谨慎攻击者不会产生反伤', () => {
    const state = game()
    const attacker = place(state, 'p1', 0, 'left')
    const defender = place(state, 'p2', 1, 'left')
    defender.temporaryAttackModifier = -4
    const attack = { type: 'ATTACK', unitId: attacker.id } as const
    const first = play(state, attack)
    expect(first.players.p1.units[0].currentHealth).toBe(5)
    expect(first.players.p2.units[1].currentHealth).toBe(1)
    expect(first.history.filter(item => item.type === 'DEAL_DAMAGE')).toHaveLength(1)
    defender.stun = 1
    expect(play(state, attack).players.p1.units[0].currentHealth).toBe(8)
    defender.stun = 0
    attacker.prudent = true
    expect(play(state, attack).players.p1.units[0].currentHealth).toBe(8)
  })

  it('仅能花费入场负担原位提前唤醒 1 层休眠随从', () => {
    const state = game()
    const unit = place(state, 'p1', 0, 'middle')
    unit.status = 'DORMANT'
    const action = { type: 'ENTER', unitId: unit.id, lane: 'middle' } as const
    for (const sleep of [3, 2, 0]) {
      unit.sleep = sleep
      expect(validate(state, prototypeCatalog, action).ok).toBe(false)
    }
    unit.sleep = 1
    expect(validate(state, prototypeCatalog, { ...action, lane: 'left' }).ok).toBe(false)
    const next = play(state, action)
    expect(next.players.p1).toMatchObject({ energy: 1, burden: { ENTER: 1, ATTACK: 0 } })
    expect(next.players.p1.units[0]).toMatchObject({ sleep: 0, status: 'ALIVE' })
    const events = next.history.slice(state.history.length)
    expect(events.map(item => item.type)).toEqual(['SPEND_ENERGY', 'WAKE'])
    expect(events[0].payload.payment).toMatchObject({ source: 'EARLY_WAKE', command: 'ENTER' })
    expect(events[1].payload).toMatchObject({ early: true, forced: true })
    expect(events[1].result?.remainingSleep).toBe(1)
    expect(validate(next, prototypeCatalog, { type: 'ATTACK', unitId: unit.id }).ok).toBe(true)
  })

  it('造成牌手致命伤后终局，且原状态与被拒绝的动作保持不变', () => {
    const state = game()
    state.players.p2.health = 4
    const unit = place(state, 'p1', 0, 'left')
    const next = play(state, { type: 'ATTACK', unitId: unit.id })
    expect(state.players.p2.health).toBe(4)
    expect(next).toMatchObject({ phase: 'ended', winner: 'p1', players: { p2: { health: -1 } } })
    expect(act(next, prototypeCatalog, { type: 'END_TURN' })).toMatchObject({ ok: false, state: next })
  })
})

describe('牌区和事件调度', () => {
  it('定向手牌只提供合法目标，选中后才消耗卡牌和出牌负担', () => {
    const state = game()
    const ally = place(state, 'p1', 0, 'left')
    const enemy = place(state, 'p2', 0, 'left')
    const dormant = place(state, 'p2', 1, 'middle')
    dormant.status = 'DORMANT'
    const action = { type: 'PLAY_CARD', cardId: 'targeted' } as const
    state.players.p1.hand = [{ id: action.cardId, definitionId: 'audio-1' }]
    expect(validate(state, prototypeCatalog, action)).toMatchObject({
      ok: false, candidates: [{ playerId: 'p2' }, { playerId: 'p2', unitId: enemy.id }],
    })
    for (const targetId of [undefined, ally.id, dormant.id]) {
      expect(act(state, prototypeCatalog, { ...action, targetId })).toMatchObject({ ok: false, state })
    }
    expect(legalActions(state, prototypeCatalog).filter(item => item.type === 'PLAY_CARD')).toEqual([
      { ...action, targetId: 'p2' }, { ...action, targetId: enemy.id },
    ])
    const next = play(state, { ...action, targetId: enemy.id })
    expect(next.players.p2.units[0].currentHealth).toBe(5)
    expect(next.players.p2.health).toBe(40)
    expect(next.players.p1).toMatchObject({ energy: 1, hand: [], burden: { PLAY_CARD: 1 } })
    const targeted = prototypeCatalog.cards['audio-1']
    const respectsImmunity: Catalog = { ...prototypeCatalog, cards: { ...prototypeCatalog.cards,
      'audio-1': { ...targeted, targetRules: { kind: 'character', side: 'enemy', excludeImmune: true } } } }
    enemy.cardImmune = true
    state.players.p2.cardImmune = true
    expect(validate(state, respectsImmunity, action)).toMatchObject({ candidates: [], reason: '当前没有合法目标。' })
    state.players.p1.energy = 0
    expect(validate(state, prototypeCatalog, action).candidates).toBeUndefined()
  })

  it('主动释放当前影像，无需目标并使用独立的费用来源', () => {
    let state = game()
    state.players.p1.health = 34
    state.players.p1.hand = [{ id: 'projection', definitionId: 'image-1' }]
    const activate = { type: 'ACTIVE_IMAGE', cardId: 'projection' } as const
    expect(act(state, prototypeCatalog, activate).ok).toBe(false)
    state = play(state, { type: 'PLAY_CARD', cardId: activate.cardId })
    expect(act(state, prototypeCatalog, { ...activate, cardId: 'other' }).ok).toBe(false)
    expect(legalActions(state, prototypeCatalog)).toContainEqual(activate)
    const next = play(state, activate)
    expect(next.players.p1).toMatchObject({
      health: 36, energy: 0, burden: { PLAY_CARD: 1 }, image: { durability: 2, card: { id: 'projection' } },
    })
    expect(next.history.findLast(item => item.type === 'SPEND_ENERGY')?.payload.payment)
      .toMatchObject({ source: 'ACTIVE_IMAGE', increaseBurden: false })
    expect(act(next, prototypeCatalog, activate).ok).toBe(false)
  })

  it('手牌满时销毁抽到的牌，空牌堆记录败北并停止该牌手后续抽牌', () => {
    const state = game()
    const p = state.players.p1
    p.hand.push(...p.deck.splice(0, 4))
    p.deck.splice(1)
    resolve(state, prototypeCatalog, [event('DRAW', 'p1'), event('DRAW', 'p1'), event('DRAW', 'p1')])
    expect(p.hand).toHaveLength(7)
    expect(p.destroyed).toHaveLength(1)
    expect(state.winner).toBe('p2')
    expect(state.history.at(-2)).toMatchObject({ type: 'DRAW', status: 'skipped' })
    expect(state.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', status: 'resolved', result: { winner: 'p2' } })
  })

  it('新影像替换并摧毁旧影像，仅自己回合结束损耗，归零发出摧毁事件', () => {
    let state = game()
    state.players.p1.energy = 7
    state.players.p1.hand = ['old', 'new'].map(id => ({ id, definitionId: 'image-1' }))
    state = play(state, { type: 'PLAY_CARD', cardId: 'old' })
    state = play(state, { type: 'PLAY_CARD', cardId: 'new' })
    expect(state.players.p1.discard.map(card => card.id)).toEqual(['old'])
    expect(state.players.p1.destroyed).toEqual([])
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p1.image?.durability).toBe(1)
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p1.image?.durability).toBe(1)
    state = play(state, { type: 'END_TURN' })
    expect(state.players.p1.image).toBeNull()
    expect(state.history.filter(item => item.type === 'IMAGE_DESTROY').map(item => item.targets[0])).toEqual(['old', 'new'])
    expect(state.players.p1.discard.map(card => card.id)).toEqual(['old', 'new'])
  })

  it('限制密文数量和同名布置，触发时只结算一次且进入弃牌堆', () => {
    let state = game()
    state.players.p1.hand = ['a', 'b'].map(id => ({ id, definitionId: 'cipher-1' }))
    state = play(state, { type: 'PLAY_CARD', cardId: 'a' })
    expect(validate(state, prototypeCatalog, { type: 'PLAY_CARD', cardId: 'b' }).reason).toContain('同名')
    state.players.p1.ciphers.push(...['c', 'd', 'e'].map(id => ({ id, definitionId: 'cipher-1' })))
    expect(validate(state, prototypeCatalog, { type: 'PLAY_CARD', cardId: 'b' }).reason).toContain('已满')
    state.players.p1.ciphers.splice(1)
    state = play(state, { type: 'END_TURN' })
    const a = place(state, 'p2', 0, 'left')
    state = play(state, { type: 'ATTACK', unitId: a.id })
    expect(state.players.p1.health).toBe(37)
    expect(state.players.p1.ciphers).toEqual([])
    expect(state.players.p1.discard.map(card => card.id)).toEqual(['a'])
    expect(state.history.filter(item => item.type === 'CIPHER_TRIGGER')).toHaveLength(1)
  })

  it('子事件与后代完整结算后才恢复父事件，兄弟按登记顺序结算，并诊断循环', () => {
    const steps: string[] = []
    const empty = (): EventState => ({ history: [], eventTrace: [], eventQueue: [], eventStack: [] })
    const state = empty()
    new EventScheduler(state, {
      listeners: () => [],
      settle: item => {
        steps.push(item.sourceId + item.position)
        if (item.position > 0) return
        if (item.sourceId === 'root') return { children: [event('TURN_END', 'p1', 'first'), event('ATTACK', 'p1', 'second')] }
        if (item.sourceId === 'first') {
          expect(state.history[0].status).toBe('paused')
          return { children: [event('ATTACK', 'p1', 'nested')] }
        }
      },
    }).run([event('ATTACK', 'p1', 'root'), event('REMOVE_STUN', 'p1', 'unrelated')])
    expect(steps).toEqual(['root0', 'first0', 'nested0', 'first1', 'second0', 'root1', 'unrelated0'])
    const [root, first, nested, second, unrelated] = state.history
    expect([first.parentId, nested.parentId, second.parentId, unrelated.parentId]).toEqual([root.id, first.id, root.id, null])
    expect(state.history.every(item => item.status === 'resolved')).toBe(true)
    expect(state.eventTrace.filter(item => item.eventId === root.id && item.kind !== 'stage')
      .map(item => [item.kind, item.position])).toEqual([
        ['paused', 1], ['resumed', 1], ['paused', 1], ['resumed', 1], ['resolved', 0],
      ])
    expect(() => new EventScheduler(empty(), {
      listeners: () => [], settle: () => ({ children: [event('TURN_END', 'p1')] }),
    }, 30).run([event('TURN_END', 'p1')])).toThrow(/安全上限.*TURN_END\/resolve/)
  })

  it('实际阵亡触发遗留卡牌和六个槽位，顺序按双方自身视角', () => {
    const scope = 'any' as const
    const chainCatalog: Catalog = {
      units: Object.fromEntries(Object.entries(prototypeCatalog.units).map(([id, unit]) => [id, {
        ...unit, skills: { passive: [{ event: 'DEATH', scope, effect: { handler: 'probe' } }] },
      }])),
      cards: { ...prototypeCatalog.cards, 'image-1': { ...prototypeCatalog.cards['image-1'],
        triggers: [{ event: 'DEATH', scope, effect: { handler: 'probe' } }],
      } },
    }
    const state = game(chainCatalog)
    for (const player of ['p1', 'p2'] as const) lanes.forEach((lane, i) => place(state, player, i, lane))
    state.players.p1.image = { card: { id: 'legacy', definitionId: 'image-1' }, durability: 2 }
    const order: string[] = []
    resolve(state, chainCatalog, [damage('fixture', 'p1', 'p2-unit-0', 99, 'CARD_DAMAGE')], {
      probe: (_, context) => { order.push(context.sourceId); return [] },
    })
    expect(order).toEqual(['legacy', 'p2-unit-0', 'p1-unit-0', 'p2-unit-1', 'p1-unit-1', 'p2-unit-2', 'p1-unit-2'])
    const types = state.history.slice(-9).map(item => item.type)
    expect(types.slice(0, 4)).toEqual(['RECEIVE_DAMAGE', 'DEATH', 'CARD_EFFECT', 'SKILL_EFFECT'])
  })

  it('区分主动技能和四种基本来源，免能量与免负担独立', () => {
    const catalog = { ...prototypeCatalog, units: { ...prototypeCatalog.units,
      sentinel: { ...prototypeCatalog.units.sentinel, skills: {
        active: { cost: 1, effects: [] },
        passive: [{ event: 'SPEND_ENERGY' as const, scope: 'owner' as const, energySource: 'ATTACK' as const,
          effect: { handler: 'marker' } }],
      } },
    } }
    const state = game(catalog)
    const unit = place(state, 'p1', 0, 'left')
    const next = play(state, { type: 'ACTIVE_SKILL', unitId: unit.id }, catalog)
    expect(next.history.find(item => item.type === 'SPEND_ENERGY')?.payload.payment).toMatchObject({ source: 'ACTIVE_SKILL' })
    expect(next.players.p1.energy).toBe(1)
    expect(next.players.p1.burden.ATTACK).toBe(0)
    const notices: string[] = []
    const attack = act(next, catalog, { type: 'ATTACK', unitId: unit.id }, {
      marker: (_, context) => { notices.push(context.sourceId); return [] },
    })
    expect(attack.ok).toBe(true)
    expect(notices).toEqual([unit.id])
    const player = next.players.p1
    applyPayment(player, { source: 'ATTACK', command: 'ATTACK', cost: 1, spendEnergy: false, increaseBurden: true })
    expect(player.energy).toBe(1)
    expect(player.burden.ATTACK).toBe(1)
    applyPayment(player, { source: 'ATTACK', command: 'ATTACK', cost: 1, spendEnergy: true, increaseBurden: false })
    expect(player.energy).toBe(0)
    expect(player.burden.ATTACK).toBe(1)
  })
})
