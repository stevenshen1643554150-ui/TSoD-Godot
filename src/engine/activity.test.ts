import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { eligibleActivityResult, type ActivityRule } from '../data/activity'
import { act, createOpeningMatch, event, resolve } from './game'
import { burdenCost, gainEnergy, handLimitOf, type Action, type Card, type GameState } from './model'
import { declineCipherOption, visibleViewOptions } from './view'

function setup(rule: ActivityRule) {
  const state = createOpeningMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 340, { activityRule: rule })
  state.phase = 'action'
  delete state.opening
  return state
}

function run(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('空手牌在波次结束后抽牌，牌库为零按正常抽牌失败处理', () => {
  const state = setup('emptyHand')
  const first = state.players.p1
  first.hand = []
  resolve(state, battleCatalog, [])
  expect(first.hand).toHaveLength(1)
  expect(state.history.at(-1)?.type).toBe('HAND_INSERT')
  first.hand = []
  first.deck = []
  resolve(state, battleCatalog, [])
  expect(state.winner).toBe('p2')
})

it('负担费用到 2 后继续支付 2，其他模式照常增长', () => {
  const state = setup('burdenCap')
  state.players.p1.energy = 12
  state.players.p1.hand = Array.from({ length: 3 }, (_, index) => ({ id: 'test-' + index, definitionId: 'classic-01' }))
  let next = state
  for (const card of state.players.p1.hand) next = run(next, { type: 'PLAY_CARD', cardId: card.id })
  expect(burdenCost(next.players.p1, 'PLAY_CARD')).toBe(2)
  const payments = next.history.filter(event => event.type === 'SPEND_ENERGY').map(event => event.settledValue)
  expect(payments).toEqual([1, 2, 2])
})

it('第 6 轮查看三个不同牌实例并复制三份，第 7 轮停止', () => {
  const state = setup('deckCopies')
  state.round = 6
  resolve(state, battleCatalog, [event('TURN_START', 'p1')])
  const options = state.pendingChoice!.options
  expect(new Set(options.map(option => option.id)).size).toBe(3)
  const next = run(state, { type: 'CHOOSE_OPTION', optionId: options[0].id })
  const card = options[0].kind === 'card' && options[0].card
  expect(next.players.p1.deck.filter(item => item.derived && card && item.definitionId === card.definitionId)).toHaveLength(3)
  expect(next.pendingChoice).toBeUndefined()
  next.round = 7
  resolve(next, battleCatalog, [event('TURN_START', 'p1')])
  expect(next.pendingChoice).toBeUndefined()
})

it('影像只有从手牌置于场上才以双倍耐久入场', () => {
  const state = setup('imageDurability')
  const card = { id: 'factory', definitionId: 'classic-09' }
  state.players.p1.hand = [card]
  state.players.p1.energy = 7
  const next = run(state, { type: 'PLAY_CARD', cardId: card.id })
  expect(next.players.p1.image?.durability).toBe(battleCatalog.cards[card.definitionId].durability! * 2)
  resolve(next, battleCatalog, [event('PLACE_IMAGE', 'p2', 'direct', ['image'], {
    card: { ...card, id: 'image' },
  })])
  expect(next.players.p2.image?.durability).toBe(battleCatalog.cards[card.definitionId].durability)
})

it.each([
  { handler: 'offerDeckView', count: 8 },
  { handler: 'offerReplacement', count: 8 },
  { handler: 'offerDeckTops', count: 2 },
])('查看额外机遇可分页并独立释放，原选项仍可正常处理（$handler）', ({ handler, count }) => {
  const state = setup('viewOpportunity')
  state.players.p1.energy = 0
  const target = state.players.p1.units[0]
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', 'activity-test', [target.id], {
    effects: [{ handler, amount: count, target: 'selected' }],
  })])
  const view = state.pendingChoice!
  expect(view.options).toHaveLength(count + 1)
  const id = view.activityBonusId!
  const regular = visibleViewOptions(view).find(option => option.kind !== 'text')!
  const regularResult = run(state, { type: 'CHOOSE_OPTION', optionId: regular.id })
  expect(regularResult.pendingChoice?.activityBonusId).toBeUndefined()
  let viewState = state
  if (!visibleViewOptions(view).some(option => option.id === id)) viewState = run(state, { type: 'CHOOSE_OPTION', optionId: 'view:next' })
  const next = run(viewState, { type: 'CHOOSE_OPTION', optionId: id })
  expect(next.pendingChoice).toBeUndefined()
  expect(next.players.p1.energy).toBe(1)
  expect(next.players.p1.hand.some(card => card.id === id)).toBe(false)
  expect(next.history.filter(record => (record.payload.viewedCard as Card | undefined)?.id === id)).toHaveLength(1)
})

it('只展示文字按钮、只展示随从和密文询问均不添加机遇', () => {
  const state = setup('viewOpportunity')
  const unit = state.players.p1.units[0]
  unit.marks = { count: 40 }
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', unit.id, [], {
    effects: [{ handler: 'offerCopy', amount: 40 }],
  })])
  expect(state.pendingChoice?.activityBonusId).toBeUndefined()
  const selected = state.pendingChoice!.options[0]
  let next = run(state, { type: 'CHOOSE_OPTION', optionId: selected.id })
  next = runEffect(next, { handler: 'capital', capital: 'restructure' })
  expect(next.pendingChoice?.activityBonusId).toBeUndefined()
  const defending = setup('viewOpportunity')
  defending.players.p2.ciphers = [{ id: 'cipher', definitionId: 'classic-13' }]
  resolve(defending, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 1, damageSource: 'CARD_DAMAGE' })])
  expect(defending.pendingChoice?.options.map(option => option.id)).toEqual(['cipher', declineCipherOption])
})

it.each([
  { handler: 'knight', rule: 'lakeLady' },
  { handler: 'knight', rule: 'defenses' },
  { handler: 'knight', rule: 'infiltrate' },
  { handler: 'star', star: 'diana' },
  { handler: 'star', star: 'disaster' },
  { handler: 'star', star: 'astrology' },
  { handler: 'capital', capital: 'bribeChoice' },
  { handler: 'capital', capital: 'gamble' },
])('卡包查看的机遇可单独选，原始选项按原效果继续 %#', effect => {
  const state = setup('viewOpportunity')
  state.players.p1.energy = 0
  state.players.p2.units[0].status = 'ALIVE'
  state.players.p2.hand = [{ id: 'enemy-audio', definitionId: 'classic-01' }]
  runEffect(state, effect)
  const view = state.pendingChoice!
  const bonus = view.activityBonusId!
  expect(bonus).toBeTruthy()
  const other = visibleViewOptions(view).find(option => option.kind !== 'text' && option.id !== bonus)!
  expect(run(state, { type: 'CHOOSE_OPTION', optionId: other.id }).history.some(record =>
    (record.payload.viewedCard as Card | undefined)?.id === bonus)).toBe(true)
  const afterBonus = run(state, { type: 'CHOOSE_OPTION', optionId: bonus })
  expect(afterBonus.players.p1.energy).toBe(1)
  expect(afterBonus.pendingChoice).toBeUndefined()
})

it('活动投降门槛以轮为准，任何一轮自然阵亡都有效', () => {
  const early = setup('expanded')
  early.turn = 15
  early.round = 6
  const surrender = run(early, { type: 'SURRENDER', playerId: 'p1' })
  expect(eligibleActivityResult(surrender)).toBe(false)
  expect(eligibleActivityResult({ ...surrender, round: 7 })).toBe(true)
  resolve(early, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 100, damageSource: 'CARD_DAMAGE' })])
  expect(early.phase).toBe('ended')
  expect(eligibleActivityResult(early)).toBe(true)
})

it('加荷里斯不把额外机遇当第三张替代牌，同时保留取消按钮', () => {
  const state = setup('viewOpportunity')
  Object.assign(state.players.p1.units[0], { definitionId: 'knights-jiahelisi', status: 'ALIVE' })
  state.players.p1.energy = 2
  state.players.p1.hand = [{ id: 'play', definitionId: 'knights-5', derived: true }]
  const next = run(state, { type: 'PLAY_CARD', cardId: 'play', targetId: 'p1' })
  const view = next.pendingChoice!
  const bonus = view.activityBonusId!
  expect(view.options).toContainEqual(expect.objectContaining({ id: 'gaheris:cancel' }))
  const regular = view.options.find(option => option.kind === 'card' && option.id !== bonus)!
  const chosen = run(next, { type: 'CHOOSE_OPTION', optionId: regular.id })
  expect(chosen.history.some(item => (item.payload.viewedCard as Card | undefined)?.id === bonus)).toBe(true)
  expect(chosen.history.some(item => (item.payload.releasedCard as Card | undefined)?.id === bonus)).toBe(false)
})

it('神抽不可能把额外机遇误当成牌堆中的真实牌', () => {
  const state = setup('viewOpportunity')
  Object.assign(state.players.p1.units[0], { definitionId: 'capital-10.2', status: 'ALIVE' })
  state.players.p1.energy = 0
  state.players.p1.diceWeights = [0, 1, 0, 0, 0, 0]
  resolve(state, battleCatalog, [event('DRAW', 'p1')])
  const view = state.pendingChoice!
  const bonus = view.activityBonusId!
  const normal = view.options.find(option => option.kind === 'card' && option.id !== bonus)!
  const chosen = run(state, { type: 'CHOOSE_OPTION', optionId: normal.id })
  expect(chosen.players.p1.hand.some(card => card.id === normal.id)).toBe(true)
  expect(chosen.players.p1.hand.some(card => card.id === bonus)).toBe(false)
  expect(run(state, { type: 'CHOOSE_OPTION', optionId: bonus }).players.p1.energy).toBe(1)
})

function runEffect(state: GameState, effect: object) {
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', 'test', [], { effects: [effect] })])
  return state
}

it('第二十次正式销毁才修改所有己方随从的基础休眠和阵亡剩余休眠', () => {
  const state = setup('destructionSleep')
  const [dormant, living, undeployed] = state.players.p1.units
  Object.assign(dormant, { status: 'DORMANT', sleep: 4 })
  living.status = 'ALIVE'
  const destroy = (id: number) => event('CARD_DESTROY', 'p1', 'test', [], {
    card: { id: 'burn-' + id, definitionId: 'classic-01' },
  })
  for (let i = 0; i < 19; i++) resolve(state, battleCatalog, [destroy(i)])
  expect(dormant.sleep).toBe(4)
  resolve(state, battleCatalog, [destroy(19)])
  expect(state.players.p1.units.map(unit => unit.baseSleep)).toEqual([1, 1, 1])
  expect([dormant.sleep, living.sleep, undeployed.sleep]).toEqual([1, 0, 0])
  expect(state.players.p2.units.map(unit => unit.baseSleep)).not.toEqual([1, 1, 1])
})

it('大资源赛制开放 10 手牌、15 能量上限和 60 点牌手生命', () => {
  const state = setup('expanded')
  const player = state.players.p1
  expect(player.health).toBe(60)
  expect(player.maxHealth).toBe(60)
  expect(handLimitOf(player)).toBe(10)
  player.ownTurns = 20
  resolve(state, battleCatalog, [event('TURN_START', 'p1')])
  expect(player.energyCap).toBe(15)
  gainEnergy(state, player, 12)
  expect(player.energy).toBe(15)
})
