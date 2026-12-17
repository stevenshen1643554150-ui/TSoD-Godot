import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, sampleDeck } from '../data/collection'
import { validate } from './actions'
import { currentAttack, unitKeyword } from './auras'
import { dieChoiceOptions as dieOption } from './capitalEffects'
import { baselinePolicy, chooseAiAction, chooseTrainingAction } from './ai'
import { searchTurn } from './aiTurnSearch'
import { act, createMatch, event, legalActions, resolve } from './game'
import { attackOf, maxHealthOf, unitAt, type Action, type Card, type GameState, type Unit } from './model'
import { viewOperation, visibleViewOptions } from './view'

const card = (number: string | number, id = 'capital-' + number): Card => ({ id, definitionId: 'capital-' + number })
const base = (id: string): Card => ({ id, definitionId: sampleDeck.cards[0] })
function match(...units: string[]) {
  const state = createMatch(catalog, {
    p1: { units: [...units.map(id => 'capital-' + id), ...sampleDeck.units].slice(0, 3), cards: sampleDeck.cards },
    p2: sampleDeck,
  }, 91)
  state.history = []
  state.eventTrace = []
  for (const player of Object.values(state.players)) {
    player.energy = 7
    player.hand = []
  }
  return state
}
function use(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw Error(result.error)
  return result.state
}
function play(state: GameState, played: Card, targetId?: string) {
  state.players[state.active].hand.push(played)
  return use(state, { type: 'PLAY_CARD', cardId: played.id, targetId })
}
function choose(state: GameState, optionId: string) {
  expect(state.pendingChoice?.options.map(option => option.id)).toContain(optionId)
  return use(state, { type: 'CHOOSE_OPTION', optionId })
}
function alive(unit: Unit, definitionId = unit.definitionId) {
  Object.assign(unit, { status: 'ALIVE', definitionId, enteredTurn: null })
  return unit
}
function dice(state: GameState, face: number) {
  state.players.p1.diceWeights = Array.from({ length: 6 }, (_, index) => index + 1 === face ? 1 : 0)
}
function image(state: GameState, number: number | string, durability: number) {
  state.players.p1.image = { card: card(number, 'market'), durability }
}
const debts = (cards: Card[]) => cards.filter(item => item.definitionId === 'capital-20')
const start = (state: GameState) => resolve(state, catalog, [event('TURN_START', 'p1')])
const draw = (state: GameState) => resolve(state, catalog, [event('DRAW', 'p1')])

it('全部正式卡可混合构筑，四张衍生牌和两种戈登形态只在对战内出现', () => {
  const entries = collection.filter(entry => entry.pack === 'capital')
  expect(entries.filter(entry => entry.playable && entry.kind === 'unit')).toHaveLength(10)
  expect(entries.filter(entry => entry.playable && entry.kind !== 'unit')).toHaveLength(18)
  expect(['5.1', '5.2', '20', '21'].every(id => catalog.cards['capital-' + id].derivedOnly)).toBe(true)
  expect(['10.1', '10.2'].every(id => catalog.units['capital-' + id].derivedOnly)).toBe(true)
})

it('亨利支付2加耐久，风向标变形保留实例与耐久，上涨等于阈值时保持', () => {
  let state = match('hengli')
  const henry = alive(state.players.p1.units[0])
  expect(validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: henry.id }).ok).toBe(false)
  state = play(state, card(5))
  state = use(state, { type: 'ACTIVE_SKILL', unitId: henry.id })
  expect(state.players.p1.energy).toBe(4)
  expect(state.players.p1.image?.durability).toBe(7)
  dice(state, 6)
  state = use(state, { type: 'ACTIVE_IMAGE', cardId: card(5).id })
  expect(state.players.p1.image).toMatchObject({ card: { ...card('5.2', card(5).id), derived: true }, durability: 7 })
  image(state, '5.1', 4)
  dice(state, 4)
  start(state)
  expect(state.players.p1.image?.card.definitionId).toBe('capital-5.1')
  dice(state, 1)
  start(state)
  expect(state.players.p1.image?.card).toMatchObject({ id: 'market', definitionId: 'capital-5.2' })
})

it('当前行动方可以发动敌方查理，三次共用同一个技能次数账本', () => {
  let state = match()
  const charlie = alive(state.players.p2.units[0], 'capital-chali')
  const action = { type: 'ACTIVE_SKILL', unitId: charlie.id } as const
  expect(legalActions(state, catalog)).toContainEqual(action)
  const count = state.players.p1.deck.length
  for (let i = 0; i < 3; i++) state = use(state, action)
  expect(state.players.p2.units[0].skillUses).toEqual({ turn: 3, game: 3 })
  expect(state.players.p1.deck).toHaveLength(count + 3)
  expect(debts(state.players.p1.deck)).toHaveLength(3)
  expect(state.players.p1.hand.every(item => item.phantom && item.derived)).toBe(true)
  expect(state.players.p1.hand).toHaveLength(3)
  expect(state.players.p2.hand).toHaveLength(0)
  expect(validate(state, catalog, action).ok).toBe(false)
})

it('詹姆斯读取四种负担费用，伊丽莎白和伊芙琳授予关键词，生命光环退去时恢复上限', () => {
  const state = match('wolun', 'yifulin', 'yilishabai')
  const [warren, evelyn, elizabeth] = state.players.p1.units.map(unit => alive(unit))
  const rival = alive(state.players.p2.units[0], 'capital-zhanmusi')
  const owner = state.players.p2
  owner.burden = { PLAY_CARD: 0, ATTACK: 2, SWAP: 1, ENTER: 0 }
  expect(currentAttack(state, owner, rival, catalog)).toBe(8)
  expect(unitKeyword(state, catalog, 'p1', elizabeth, 'evade')).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', elizabeth, 'cardImmune')).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', evelyn, 'cunning')).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', evelyn, 'prudent')).toBe(true)
  expect(currentAttack(state, state.players.p1, evelyn, catalog)).toBe(10)
  const hp = rival.currentHealth
  const max = maxHealthOf(rival)
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  expect(rival.currentHealth).toBe(hp - 3)
  expect(maxHealthOf(rival)).toBe(max - 3)
  resolve(state, catalog, [event('LEAVE', 'p1', warren.id)])
  expect(rival.currentHealth).toBe(hp)
  expect(maxHealthOf(rival)).toBe(max)
})

it('龙鸣书斋将詹姆斯读取的出牌负担暂时降为零，出牌后恢复原值', () => {
  const placed = play(match('zhanmusi'), { id: 'study', definitionId: 'yuepunk-4' })
  const player = placed.players.p1
  const james = alive(player.units[0])
  player.burden = { PLAY_CARD: 1, ATTACK: 0, SWAP: 0, ENTER: 1 }
  expect(currentAttack(placed, player, james, catalog)).toBe(6)

  const waived = use(placed, { type: 'ACTIVE_IMAGE', cardId: 'study' })
  expect(currentAttack(waived, waived.players.p1, waived.players.p1.units[0], catalog)).toBe(4)
  expect(waived.players.p1.burden.PLAY_CARD).toBe(1)

  const played = play(waived, { id: 'first-card', definitionId: 'yuepunk-1' })
  expect(played.players.p1.energy).toBe(player.energy)
  expect(played.players.p1.burden.PLAY_CARD).toBe(1)
  expect(currentAttack(played, played.players.p1, played.players.p1.units[0], catalog)).toBe(6)
})

it.each([[5, 6], [3, 8], [1, 8], [9, 2]])('受到 %i 点伤害后失去 +3 生命光环，当前生命为 %i', (damage, remaining) => {
  const state = match()
  const target = alive(state.players.p1.units[0])
  Object.assign(target, { baseMaxHealth: 8, currentHealth: 11, healthAuraModifier: 3 })
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [target.id], { amount: damage, damageSource: 'CARD_DAMAGE' })])
  expect(maxHealthOf(target)).toBe(8)
  expect(target).toMatchObject({ currentHealth: remaining, status: 'ALIVE' })
  expect(state.history.filter(entry => entry.type === 'RECEIVE_DAMAGE')).toHaveLength(1)
  expect(state.history.find(entry => entry.type === 'HEALTH_AURA')?.result)
    .toEqual({ before: 11 - damage, after: remaining, modifier: 0 })
})

it('伊芙琳的光环致死走正式阵亡事件，沃伦标记手里的债务为衍生幻影', () => {
  const state = match('wolun', 'yifulin')
  state.players.p1.units.slice(0, 2).forEach(unit => alive(unit))
  const target = alive(state.players.p2.units[0])
  target.currentHealth = 3
  state.players.p1.hand = [{ ...card(20), derived: true }]
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  expect(state.players.p1.hand[0]).toMatchObject({ phantom: true, derived: true })
  expect(target.status).toBe('DORMANT')
  const death = state.history.find(entry => entry.type === 'DEATH')
  expect(state.history.find(entry => entry.id === death?.parentId)?.type).toBe('HEALTH_AURA')
  expect(state.history.some(entry => entry.type === 'RECEIVE_DAMAGE')).toBe(false)
})

it('基尼在对位回避时打牌手并交换两名随从的阵营与位置，召回用相同事件', () => {
  let state = match('jini')
  const gini = alive(state.players.p1.units[0])
  const rival = alive(state.players.p2.units[0], 'classic-as')
  rival.evade = true
  state = use(state, { type: 'ATTACK', unitId: gini.id })
  expect(unitAt(state.players.p1, 'left')?.id).toBe(rival.id)
  expect(unitAt(state.players.p2, 'left')?.id).toBe(gini.id)
  expect(state.players.p2.deck.some(item => item.definitionId === 'capital-21' && item.derived)).toBe(true)
  state = play(state, { ...card(21), derived: true }, gini.id)
  expect(unitAt(state.players.p1, 'left')?.id).toBe(gini.id)
  expect(state.players.p1.destroyed.map(item => item.definitionId)).toContain('capital-21')
})

it.each(['NOT_DEPLOYED', 'DORMANT'] as const)('召回可与 %s 的对位随从换位，基尼仍要求对位随从存活', status => {
  let state = match('jini')
  const friendly = unitAt(state.players.p1, 'left')!
  const enemy = alive(unitAt(state.players.p2, 'left')!)
  Object.assign(friendly, { status, sleep: status === 'DORMANT' ? 2 : 0 })
  state = play(state, card(21), enemy.id)
  expect(unitAt(state.players.p1, 'left')?.id).toBe(enemy.id)
  expect(unitAt(state.players.p2, 'left')).toMatchObject({ id: friendly.id, status, sleep: friendly.sleep })

  state = match('jini')
  const gini = alive(unitAt(state.players.p1, 'left')!)
  unitAt(state.players.p2, 'left')!.status = status
  state = use(state, { type: 'ATTACK', unitId: gini.id })
  expect(unitAt(state.players.p1, 'left')?.id).toBe(gini.id)
  expect(state.players.p2.deck.some(item => item.definitionId === 'capital-21')).toBe(false)
})

it('刘姐在下跌购入2枚印记、上涨卖出返还2点，詹妮弗预测变化时翻倍', () => {
  let state = match('liujie', 'zhannifu')
  const [liu, jennifer] = state.players.p1.units.map(unit => alive(unit))
  image(state, '5.2', 2)
  state = use(state, { type: 'ACTIVE_SKILL', unitId: liu.id })
  expect(state.players.p1.energy).toBe(6)
  expect(state.players.p1.units[0].marks?.count).toBe(2)
  dice(state, 4)
  start(state)
  state = choose(state, 'change')
  expect(state.players.p1.units[1].currentHealth).toBe(jennifer.currentHealth * 2)
  expect(state.players.p1.image?.card.definitionId).toBe('capital-5.1')
  state.players.p1.energy = 3
  state.players.p1.viewOptionBonus = 1
  const trading = use(state, { type: 'ACTIVE_SKILL', unitId: liu.id })
  expect(viewOperation(trading.pendingChoice!)).toBe('展示')
  expect(trading.pendingChoice?.options.map(option => [option.id, option.role]))
    .toEqual([['buy', 'control'], ['sell', 'control'], ['cancel', 'control']])
  expect(trading.pendingChoice?.options.flatMap(option => option.kind === 'text' && option.artwork ? [option.artwork] : []))
    .toEqual(['capital/22', 'capital/23'])
  state = choose(trading, 'cancel')
  expect(state.players.p1.units[0].skillUses?.turn).toBe(1)
  state = choose(use(state, { type: 'ACTIVE_SKILL', unitId: liu.id }), 'sell')
  expect(state.players.p1.energy).toBe(5)
  expect(state.players.p1.units[0].marks?.count).toBe(1)
})

it.each([
  ['5.1', 'common/down', 'common/up'],
  ['5.2', 'common/up', 'common/down'],
])('詹妮弗的预测图展示当前风向 %s 下各选项对应的结果', (current, change, stable) => {
  const state = match('zhannifu')
  alive(state.players.p1.units[0])
  image(state, current, 2)
  start(state)
  expect(state.pendingChoice?.options).toMatchObject([
    { id: 'change', artwork: change },
    { id: 'stable', artwork: stable },
  ])
})

it.each([
  ['change', 4, 3],
  ['stable', 1, 1],
] as const)('詹妮弗预测 %s 的成长跨回合，唤醒时清除', (prediction, face, bonus) => {
  const state = match('zhannifu')
  const original = alive(state.players.p1.units[0])
  image(state, '5.2', 2)
  dice(state, face)
  start(state)
  const next = use(choose(state, prediction), { type: 'END_TURN' })
  const jennifer = next.players.p1.units[0]
  expect(attackOf(jennifer)).toBe(original.baseAttack + bonus)
  expect(maxHealthOf(jennifer)).toBe(original.baseMaxHealth + bonus)
  resolve(next, catalog, [event('DEATH', 'p1', jennifer.id, [jennifer.id], { destroy: true })])
  expect(jennifer.lifeStats).toMatchObject({ attack: bonus, health: bonus })
  resolve(next, catalog, [event('WAKE', 'p1', jennifer.id, [jennifer.id], { forced: true })])
  expect(jennifer.lifeStats).toBeUndefined()
  expect(attackOf(jennifer)).toBe(original.baseAttack)
  expect(jennifer.currentHealth).toBe(original.baseMaxHealth)
})

it('戈登观察抽到后释放，鬼手修改实际骰点并在测试追踪中记录前后值', () => {
  let state = match('gedeng')
  const gordon = alive(state.players.p1.units[0])
  state.players.p1.deck = [card(20)]
  state.players.p1.energy = 0
  dice(state, 6)
  draw(state)
  state = choose(state, '10.1')
  expect(state.players.p1.units[0]).toMatchObject({ id: gordon.id, definitionId: 'capital-10.1', currentHealth: 6 })
  image(state, 5, 5)
  dice(state, 1)
  state = use(state, { type: 'ACTIVE_IMAGE', cardId: 'market' })
  state = choose(choose(state, dieOption.maximum), dieOption.confirm)
  expect(state.eventTrace).toContainEqual(expect.objectContaining({ kind: 'value', before: 1, after: 6 }))
  expect(state.players.p1.image?.card.definitionId).toBe('capital-5.1')
})

it('神抽·戈登沿原抽牌事件定向抽取，取消时随机排列所查看的牌并置底', () => {
  let state = match('gedeng')
  alive(state.players.p1.units[0], 'capital-10.2')
  state.players.p1.deck = [base('first'), base('second'), base('third')]
  dice(state, 2)
  draw(state)
  state = choose(state, 'second')
  expect(state.players.p1.hand.map(item => item.id)).toEqual(['second'])
  state.players.p1.deck.unshift(base('fresh'))
  draw(state)
  state = choose(state, 'bottom')
  expect(state.players.p1.deck[0].id).toBe('third')
  expect(state.players.p1.deck.slice(1).map(item => item.id).sort()).toEqual(['first', 'fresh'])
  expect(state.players.p1.hand).toHaveLength(1)
})

it.each([4, 6, 8, 12, 20] as const)('鬼手的 %i 面骰使用展示卡编辑，只有确认才改变点数', size => {
  let state = match('gedeng')
  alive(state.players.p1.units[0], 'capital-10.1')
  state.players.p1.diceSize = size
  state.players.p1.diceWeights = [1, ...Array(size - 1).fill(0)]
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  const originalEvent = state.pendingChoice?.eventId
  const points = () => state.history.find(event => event.type === 'ROLL_DICE')?.settledValue
  const options = () => visibleViewOptions(state.pendingChoice!).map(option => option.id)
  expect(viewOperation(state.pendingChoice!)).toBe('展示')
  expect(state.pendingChoice?.titleValues?.points).toBe(1)
  expect(options()).toEqual([dieOption.plus, dieOption.maximum, dieOption.confirm, dieOption.cancel])
  expect(act(state, catalog, { type: 'CHOOSE_OPTION', optionId: dieOption.minus }).ok).toBe(false)
  expect(act(state, catalog, { type: 'CHOOSE_OPTION', optionId: String(size) }).ok).toBe(false)
  state = choose(state, dieOption.maximum)
  expect(state.pendingChoice?.titleValues?.points).toBe(size)
  expect(options()).toEqual([dieOption.minus, dieOption.minimum, dieOption.confirm, dieOption.cancel])
  state = choose(state, dieOption.minus)
  expect(state.pendingChoice?.titleValues?.points).toBe(size - 1)
  expect(options()).toHaveLength(6)
  expect(state.pendingChoice?.eventId).toBe(originalEvent)
  expect(points()).toBe(1)
  expect(choose(state, dieOption.cancel).history.find(event => event.type === 'ROLL_DICE')?.settledValue).toBe(1)
  expect(choose(state, dieOption.minimum).pendingChoice?.titleValues?.points).toBe(1)
  state = choose(choose(choose(state, dieOption.minimum), dieOption.plus), dieOption.confirm)
  expect(state.pendingChoice).toBeUndefined()
  expect(points()).toBe(2)
})

it('风险投资仅在下一个己方回合加4，天使投资动态免除最左手牌费用', () => {
  let state = match()
  const target = alive(state.players.p1.units[0])
  state = play(state, card(1), target.id)
  expect(state.players.p1.units[0].currentHealth).toBe(target.currentHealth)
  start(state)
  expect(state.players.p1.units[0].currentHealth).toBe(target.currentHealth + 4)
  dice(state, 1)
  state.players.p1.hand = [
    { id: 'first', definitionId: 'classic-01' },
    { id: 'second', definitionId: 'classic-01' },
  ]
  state = play(state, card(2))
  const initial = state.players.p1.energy
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'second' }).cost).toBe(2)
  state = use(state, { type: 'PLAY_CARD', cardId: 'first' })
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'second' }).cost).toBe(0)
  state = use(state, { type: 'PLAY_CARD', cardId: 'second' })
  expect(state.players.p1.energy).toBe(initial)
  expect(state.players.p1.burden.PLAY_CARD).toBe(3)
})

it('风险投资的 +4/+4 跨回合保留，唤醒时清除', () => {
  const state = match()
  const target = alive(state.players.p1.units[0])
  const played = play(state, card(1), target.id)
  start(played)
  const next = use(played, { type: 'END_TURN' })
  const unit = next.players.p1.units[0]
  expect(attackOf(unit)).toBe(target.baseAttack + 4)
  expect(maxHealthOf(unit)).toBe(target.baseMaxHealth + 4)
  resolve(next, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
  expect(unit.lifeStats).toMatchObject({ attack: 4, health: 4 })
  resolve(next, catalog, [event('WAKE', 'p1', unit.id, [unit.id], { forced: true })])
  expect(unit.lifeStats).toBeUndefined()
  expect(attackOf(unit)).toBe(target.baseAttack)
  expect(unit.currentHealth).toBe(target.baseMaxHealth)
})

it('牛市制造3张衍生幻影和1张债务，熊市反向翻转并只冻结幻影出牌负担', () => {
  let state = match()
  image(state, '5.2', 4)
  state = play(state, card(3))
  expect(state.players.p1.image?.card.definitionId).toBe('capital-5.1')
  expect(state.players.p1.hand).toHaveLength(3)
  expect(state.players.p1.hand.every(item => item.phantom && item.derived)).toBe(true)
  expect(debts(state.players.p1.deck)).toHaveLength(1)
  state = play(state, card(11))
  expect(state.players.p1.image?.card.definitionId).toBe('capital-5.2')
  const phantom = { ...card(8, 'phantom'), derived: true, phantom: true } as const
  state = play(state, phantom)
  expect(state.players.p1.burden.PLAY_CARD).toBe(2)
  expect(state.players.p1.destroyed).toContainEqual(phantom)
})

it('透支先抽三张，再逐次优先销毁债务；抽到债务时支付1并额外抽牌', () => {
  let state = match()
  state.players.p1.deck = [base('a'), base('b'), base('c'), card(20, 'd'), card(20, 'e'), base('f')]
  state = play(state, card(4))
  expect(state.players.p1.hand.map(item => item.id)).toEqual(['a', 'b', 'c'])
  expect(state.players.p1.destroyed.slice(0, 2).map(item => item.definitionId)).toEqual(['capital-20', 'capital-20'])
  expect(state.players.p1.deck).toHaveLength(0)
  state.players.p1.deck = [{ ...card(20, 'new-debt'), derived: true }, base('bonus')]
  const energy = state.players.p1.energy
  draw(state)
  expect(state.players.p1.hand.map(item => item.id).slice(-2)).toEqual(['new-debt', 'bonus'])
  expect(state.players.p1.energy).toBe(energy - 1)
})

it.each([0, 1])('以 %i 点能量抽到债务时仅在有能量的情况下扣除并补抽，负担不变', energy => {
  const state = match()
  const player = state.players.p1
  player.energy = energy
  player.burden.PLAY_CARD = 2
  player.deck = [card(20, 'debt'), base('bonus')]
  draw(state)
  expect(player.energy).toBe(0)
  expect(player.hand.map(item => item.id)).toEqual(energy > 0 ? ['debt', 'bonus'] : ['debt'])
  expect(player.burden.PLAY_CARD).toBe(2)
})

it('从手牌使用债务不增加负担，旧卡牌实例也生效', () => {
  const state = match()
  state.players.p1.burden.PLAY_CARD = 1
  state.players.p1.deck = [base('bonus')]
  const player = play(state, card(20)).players.p1
  expect(player.energy).toBe(4)
  expect(player.burden.PLAY_CARD).toBe(1)
  expect(player.hand.map(item => item.id)).toEqual(['bonus'])
})

it('收盘退款、将最左原牌置底并插入带两个标记的复制，可取消后续选项', () => {
  let state = match()
  image(state, '5.1', 5)
  state.players.p1.energy = 4
  state.players.p1.hand = [card(8, 'first'), card(7, 'second')]
  state = play(state, card(6))
  expect(state.players.p1.energy).toBe(4)
  state = choose(state, 'first')
  expect(state.players.p1.energy).toBe(3)
  expect(state.players.p1.deck.at(-1)?.id).toBe('first')
  expect(state.players.p1.hand.at(-1)).toMatchObject({ definitionId: 'capital-8', phantom: true, derived: true })
  state = choose(state, 'cancel')
  expect(state.pendingChoice).toBeUndefined()
})

it('机遇从手牌使用不消耗能量，在零能量时也能获得一点并结算出牌负担', () => {
  const state = match()
  const player = state.players.p1
  player.energy = 0
  player.burden.PLAY_CARD = 2
  player.hand = [card(8)]
  const action = { type: 'PLAY_CARD', cardId: card(8).id } as const
  expect(validate(state, catalog, action)).toMatchObject({ ok: true, cost: 0 })
  expect(legalActions(state, catalog)).toContainEqual(action)
  const next = use(state, action)
  expect(next.players.p1).toMatchObject({ energy: 1, burden: { PLAY_CARD: 3 }, discard: [card(8)] })
  expect(next.history.find(item => item.type === 'SPEND_ENERGY')).toMatchObject({
    settledValue: 0, payload: { payment: { spendEnergy: false } },
  })
})

it('望远镜查看机遇，即使选择了另一张牌，机遇也免费释放并留在牌堆', () => {
  const state = match()
  const player = state.players.p1
  player.energy = 3
  player.deck = [card(8), base('take'), base('other-1'), base('other-2')]
  const viewed = play(state, { id: 'scope', definitionId: 'classic-11' })
  expect(viewed.players.p1.energy).toBe(2)
  const next = choose(viewed, 'take')
  expect(next.players.p1.energy).toBe(3)
  expect(next.players.p1.hand.map(item => item.id)).toEqual(['take'])
  expect(next.players.p1.deck).toContainEqual(card(8))
  expect(next.history.filter(item => item.type === 'SPEND_ENERGY').map(item => item.settledValue)).toEqual([1])
  expect(next.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.viewedCard)).toHaveLength(1)
})

it('碰碰运气按组合计数并触发查看后释放，三张同牌产生三次伤害', () => {
  const original = match()
  const minCatalog = { ...catalog, cards: {
    'capital-7': catalog.cards['capital-7'],
    'capital-8': { ...catalog.cards['capital-8'], derivedOnly: true },
  } }
  original.players.p1.hand = [card(7)]
  const first = act(original, minCatalog, { type: 'PLAY_CARD', cardId: card(7).id })
  if (!first.ok) throw Error(first.error)
  expect(first.state.pendingChoice?.options.filter(option => option.kind === 'card')).toHaveLength(4)
  const view = first.state.pendingChoice!
  const slots = view.options.filter(option => option.kind === 'card')
  slots[3].card.definitionId = 'capital-8'
  const picked = act(first.state, minCatalog, { type: 'CHOOSE_OPTION', optionId: 'stop' })
  if (!picked.ok) throw Error(picked.error)
  expect(picked.state.players.p1.energy).toBe(7)
  expect(picked.state.players.p2.health).toBe(10)
  expect(picked.state.history.filter(item => item.type === 'RECEIVE_DAMAGE')).toHaveLength(3)
})

it('贿赂在对手回合抓牌之前展示实际堆顶，选中时先销毁后治疗', () => {
  let state = match()
  state.players.p1.health = 20
  state.players.p1.hand = [card(8, 'gift')]
  state = play(state, card(9))
  expect(state.players.p2.deck[0].id).toBe('gift')
  state = use(state, { type: 'END_TURN' })
  expect(state.pendingChoice?.owner).toBe('p2')
  expect(state.history.filter(item => item.type === 'DRAW')).toHaveLength(0)
  state = choose(state, 'gift')
  expect(state.players.p1.health).toBe(28)
  expect(state.players.p2.destroyed.map(item => item.id)).toContain('gift')
  expect(state.history.find(item => item.type === 'CARD_DESTROY' && item.sourceId === 'capital-9')?.id ?? Infinity)
    .toBeLessThan(state.history.find(item => item.type === 'HEAL')!.id)
})

it('泡沫在第三次使用时令敌方抽三张并遵守真正的密文选择', () => {
  let state = match()
  state.players.p2.ciphers = [card(10)]
  state.players.p1.cardsUsedThisTurn = 2
  state.players.p1.deck = [base('a'), base('b'), base('c'), base('d')]
  state = play(state, card(8))
  expect(state.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  const confirm = state.pendingChoice!.options.find(option => option.kind === 'card')!
  state = choose(state, confirm.id)
  expect(state.players.p1.hand.map(item => item.id)).toEqual(['a', 'b', 'c'])
})

it('熔断跳过回合结束结算和减眩晕，保留幻影销毁、次数重置和回合交接', () => {
  let state = match('hengli')
  const unit = alive(state.players.p1.units[0])
  unit.stun = 2
  unit.skillUses = { turn: 1, game: 1 }
  image(state, 16, 4)
  state.players.p1.hand = [{ ...card(8, 'vanish'), phantom: true }]
  state = play(state, card(12))
  state.turnEndEffects.push({ turnOwner: 'p1', playerId: 'p1', sourceId: 'delayed', targetId: unit.id,
    effect: { handler: 'destroyUnit', target: 'selected' }, stage: 'after' })
  state = use(state, { type: 'END_TURN' })
  expect(state.active).toBe('p2')
  expect(state.players.p1.destroyed.map(item => item.id)).toContain('vanish')
  expect(state.players.p1.image?.durability).toBe(4)
  expect(state.players.p1.units[0]).toMatchObject({ status: 'ALIVE', stun: 2, skillUses: { turn: 0, game: 1 } })
  expect(state.turnEndEffects).toHaveLength(0)
})

it('赊账返还实际付款、将已增加的出牌负担减半，并仅在本回合突破能量上限', () => {
  let state = match()
  state.players.p1.burden.PLAY_CARD = 2
  state = play(state, card(13))
  expect(state.players.p1.energy).toBe(7)
  expect(state.players.p1.burden.PLAY_CARD).toBe(2)
  expect(debts(state.players.p1.deck)).toHaveLength(3)
  resolve(state, catalog, [event('CARD_EFFECT', 'p1', 'bonus', [], { effects: [{ handler: 'gainEnergy', amount: 3 }] })])
  expect(state.players.p1.energy).toBe(10)
  state = use(state, { type: 'END_TURN' })
  expect(state.players.p1.energyOverflowTurn).toBeUndefined()
  expect(state.players.p1.energy).toBe(7)
})

it('蝶式价差按其余存活随从数量增益并生成债务，负债累累使用严格小于的阈值', () => {
  let state = match()
  const ally = alive(state.players.p1.units[0])
  const foe = alive(state.players.p2.units[2], 'classic-as')
  foe.baseAttack = 1
  foe.currentHealth = 1
  state = play(state, card(14), ally.id)
  expect(state.players.p1.units[0].lifeStats).toMatchObject({ attack: 1, health: 1 })
  expect(debts(state.players.p1.deck)).toHaveLength(1)
  expect(state.players.p2.units[2].status).toBe('DORMANT')
  const replacement = alive(state.players.p2.units[1], 'classic-as')
  replacement.baseAttack = 1
  replacement.currentHealth = 2
  state.players.p1.deck = [card(20, 'a'), card(20, 'b'), card(20, 'c')]
  state.players.p1.hand.push(card(17))
  const action = { type: 'PLAY_CARD', cardId: card(17).id, targetId: replacement.id } as const
  expect(validate(state, catalog, action).ok).toBe(false)
  state.players.p1.deck.push(card(20, 'd'))
  expect(validate(state, catalog, action).ok).toBe(true)
  image(state, '5.2', 5)
  state.players.p1.deck = []
  expect(use(state, action).players.p2.units[1].status).toBe('DORMANT')
})

it('蝶式价差跨回合保留，强化与削弱分别在对应随从唤醒时清除', () => {
  const state = match()
  const buffed = alive(state.players.p1.units[0])
  const debuffed = alive(state.players.p2.units[0])
  buffed.permanentAttackModifier = 2
  buffed.permanentHealthModifier = 3
  const initial = [buffed, debuffed].map(unit => ({ attack: attackOf(unit), health: maxHealthOf(unit) }))
  const played = play(state, card(14), buffed.id)
  const next = use(played, { type: 'END_TURN' })
  expect(next.players.p1.units[0].lifeStats).toMatchObject({ attack: 1, health: 1 })
  expect(next.players.p2.units[0].lifeStats).toMatchObject({ attack: -1, health: -1 })
  for (const [index, seat] of (['p1', 'p2'] as const).entries()) {
    const unit = next.players[seat].units[0]
    resolve(next, catalog, [event('DEATH', seat, unit.id, [unit.id], { destroy: true })])
    expect(unit.lifeStats).toBeDefined()
    resolve(next, catalog, [event('REMOVE_SLEEP', seat, unit.id, [unit.id], { amount: unit.sleep })])
    expect(unit.lifeStats).toBeUndefined()
    expect({ attack: attackOf(unit), health: maxHealthOf(unit) }).toEqual(initial[index])
    expect(unit).toMatchObject({ status: 'ALIVE', currentHealth: initial[index].health })
  }
})

it('蝶式价差先插入债务，再按实际槽位交错削弱并结算阵亡', () => {
  const state = match()
  const { p1, p2 } = state.players
  for (const player of [p1, p2]) {
    const [right, middle, left] = player.units
    right.lane = 'right'
    left.lane = 'left'
    player.slots = { left: left.id, middle: middle.id, right: right.id }
    for (const unit of player.units) alive(unit, 'classic-as').currentHealth = 1
  }
  const next = play(state, card(14), p1.slots.middle)
  const chain = next.history.filter(item => item.type === 'DECK_INSERT' || item.type === 'DEATH')
  expect(chain.map(item => item.type)).toEqual([...Array(5).fill('DECK_INSERT'), ...Array(5).fill('DEATH')])
  expect(chain.slice(5).map(item => item.targets[0]))
    .toEqual([p2.slots.left, p1.slots.left, p2.slots.middle, p2.slots.right, p1.slots.right])
})

it('资产重组可反复选择两种负担交换，结束时生成两张债务', () => {
  const state = match()
  state.players.p1.burden = { PLAY_CARD: 0, ATTACK: 2, SWAP: 3, ENTER: 4 }
  const opening = play(state, card(15))
  const canceled = choose(opening, 'pass')
  expect(canceled.players.p1.burden).toEqual({ PLAY_CARD: 1, ATTACK: 2, SWAP: 3, ENTER: 4 })
  expect(debts(canceled.players.p1.deck)).toHaveLength(2)
  const result = ['ATTACK', 'SWAP', 'ENTER', 'PLAY_CARD', 'pass'].reduce(choose, opening)
  expect(result.players.p1.burden).toEqual({ PLAY_CARD: 4, ATTACK: 3, SWAP: 2, ENTER: 1 })
  expect(debts(result.players.p1.deck)).toHaveLength(2)
})

it('重训练为资产重组选一次有收益的交换，然后结束调整', () => {
  let state = match()
  state.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  for (const unit of state.players.p1.units) Object.assign(unit, { status: 'DORMANT', sleep: 3 })
  state.players.p2.health = 5
  state.players.p1.burden = { PLAY_CARD: 0, ATTACK: 2, SWAP: 0, ENTER: 3 }
  state = play(state, card(15))
  const context = { trainingDepth: 6 }
  for (const optionId of ['PLAY_CARD', 'SWAP', 'pass']) {
    const expected = { type: 'CHOOSE_OPTION', optionId }
    expect(chooseTrainingAction(state, catalog, baselinePolicy, context)).toEqual(expected)
    if (optionId !== 'pass') {
      expect(searchTurn(state, catalog, 'p1', () => 0, undefined, { maxDepth: 6 }).lines.map(line => line.path[0]))
        .toEqual([expected])
    }
    state = choose(state, optionId)
  }
  expect(state.pendingChoice).toBeUndefined()
  expect(state.players.p1.burden).toMatchObject({ PLAY_CARD: 0, SWAP: 1 })
  expect(debts(state.players.p1.deck)).toHaveLength(2)
})

it('资产重组会优先降攻击负担来完成可用的斩杀', () => {
  let state = match()
  const attacker = alive(state.players.p1.units[0])
  state.players.p1.energy = 2
  state.players.p1.burden = { PLAY_CARD: 0, ATTACK: 2, SWAP: 0, ENTER: 3 }
  state.players.p2.health = 1
  state = play(state, card(15))
  const context = { trainingDepth: 6 }
  for (const optionId of ['ATTACK', 'SWAP', 'pass']) {
    expect(chooseTrainingAction(state, catalog, baselinePolicy, context)).toEqual({ type: 'CHOOSE_OPTION', optionId })
    state = choose(state, optionId)
  }
  expect(use(state, { type: 'ATTACK', unitId: attacker.id }).winner).toBe('p1')
})

it('资产重组只在第二层扣次数，第十次交换直接结算两张债务', () => {
  let state = play(match(), card(15))
  for (let remaining = 10; remaining >= 1; remaining--) {
    expect(state.pendingChoice?.titleValues?.remaining).toBe(remaining)
    state = choose(state, 'ATTACK')
    expect(state.pendingChoice?.titleValues?.remaining).toBe(remaining)
    state = choose(state, 'SWAP')
  }
  expect(state.pendingChoice).toBeUndefined()
  expect(debts(state.players.p1.deck)).toHaveLength(2)
})

it('进入壁垒挡提前唤醒并锁攻击，死猫反弹可退出濒死并在下一己方回合后消灭牌手', () => {
  let state = match()
  state = play(state, card(16))
  const enemy = state.players.p2.units[2]
  Object.assign(enemy, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  state.active = 'p2'
  expect(validate(state, catalog, { type: 'ENTER', unitId: enemy.id, lane: enemy.lane }).ok).toBe(false)
  resolve(state, catalog, [event('REMOVE_SLEEP', 'p2', enemy.id, [enemy.id])])
  expect(enemy.attackLockedTurn).toBe(state.turn)
  expect(validate(state, catalog, { type: 'ATTACK', unitId: enemy.id }).ok).toBe(false)
  state.players.p1.ciphers = [card(18)]
  state.players.p1.health = 0
  resolve(state, catalog, [event('PLAYER_DEATH', 'p1', 'p1', ['p1'])])
  const accept = state.pendingChoice!.options.find(option => option.kind === 'card')!
  state = choose(state, accept.id)
  expect(state.players.p1.health).toBe(40)
  expect(state.phase).toBe('action')
  state = use(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.health).toBe(40)
  state = use(state, { type: 'END_TURN' })
  expect(state.winner).toBe('p2')
})

it('鬼手骰点按同时触发顺序影响后续处女座，前面已满足的触发重新核对骰点', () => {
  let state = match('gedeng')
  alive(state.players.p1.units[0], 'capital-10.1')
  const virgo = alive(state.players.p1.units[1], 'constellations-chunvzuo')
  virgo.marks = { count: 0, limit: 36 }
  dice(state, 2)
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  state = choose(choose(state, dieOption.maximum), dieOption.confirm)
  expect(state.players.p1.units[1].marks?.count).toBe(6)
  dice(state, 6)
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  state = choose(choose(choose(state, dieOption.minimum), dieOption.plus), dieOption.confirm)
  expect(state.players.p1.units[1].marks?.count).toBe(6)
})

it('AI considers an intermediate face on a twenty-sided die and completes the selection', () => {
  let state = match('gedeng')
  alive(state.players.p1.units[0], 'capital-10.1')
  const virgo = alive(state.players.p1.units[1], 'constellations-chunvzuo')
  virgo.marks = { count: 0, limit: 36 }
  state.players.p1.diceSize = 20
  state.players.p1.diceWeights = Array.from({ length: 20 }, (_, index) => Number(index === 4))
  resolve(state, catalog, [event('ROLL_DICE', 'p1')])
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'CHOOSE_OPTION', optionId: dieOption.plus })
  state = use(state, chooseAiAction(state, catalog)!)
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'CHOOSE_OPTION', optionId: dieOption.confirm })
  state = use(state, chooseAiAction(state, catalog)!)
  expect(state.players.p1.units[1].marks?.count).toBe(6)
})

it('召回进入正常换位窗口，可引起另一卡包的金牛座技能', () => {
  let state = match()
  const bull = alive(state.players.p2.units[0], 'constellations-jinniuzuo')
  alive(state.players.p1.units[0], 'classic-as')
  Object.assign(state.players.p1.units[1], { status: 'DORMANT', sleep: 2 })
  state = play(state, { ...card(21), derived: true }, bull.id)
  const swap = state.history.find(item => item.type === 'SWAP')
  expect(swap?.result).toMatchObject({ exchangeAllies: true })
  expect(state.history.some(item => item.parentId === swap?.id && item.type === 'SKILL_EFFECT' && item.sourceId === bull.id)).toBe(true)
})

const filledDeck = (size = 40) => Array.from({ length: size }, (_, index) => base('deck-' + index))
const deckOverflows = (state: GameState) =>
  state.history.filter(record => record.type === 'CARD_DESTROY' && record.payload.cause === 'deckLimit')

it('只有风向标有主动入口，上涨和下跌的卡面也只显示回合开始效果', () => {
  const state = match()
  for (const form of ['5.1', '5.2']) {
    image(state, form, 4)
    expect(catalog.cards['capital-' + form].description).not.toContain('主动')
    expect(catalog.cards['capital-' + form].active).toBeUndefined()
    expect(validate(state, catalog, { type: 'ACTIVE_IMAGE', cardId: 'market' }).ok).toBe(false)
  }
  image(state, 5, 4)
  expect(validate(state, catalog, { type: 'ACTIVE_IMAGE', cardId: 'market' }).ok).toBe(true)
})

it('赊账填入最后一个位置，剩余两张债务逐张进入正式销毁窗口', () => {
  let state = match()
  state.players.p1.deck = filledDeck(39)
  state = play(state, card(13))
  expect(state.players.p1.deck).toHaveLength(40)
  expect(debts(state.players.p1.deck)).toHaveLength(1)
  expect(debts(state.players.p1.destroyed)).toHaveLength(2)
  expect(state.players.p1.deck.filter(item => item.definitionId !== 'capital-20')).toEqual(filledDeck(39))
  expect(deckOverflows(state)).toHaveLength(2)
  for (const death of deckOverflows(state)) {
    expect(death.message).toBe('债务因牌堆已满被销毁')
    expect(state.history.find(record => record.id === death.parentId)?.type).toBe('DECK_INSERT')
  }
})

it('收盘在满牌堆销毁原手牌，幻影复制和后续选择照常结算', () => {
  let state = match()
  state.players.p1.deck = filledDeck()
  state.players.p1.hand = [card(8, 'original')]
  state = choose(play(state, card(6)), 'original')
  expect(state.players.p1.deck).toEqual(filledDeck())
  expect(state.players.p1.destroyed.map(item => item.id)).toContain('original')
  expect(state.players.p1.hand).toEqual([expect.objectContaining({ definitionId: 'capital-8', phantom: true, derived: true })])
  expect(state.players.p1.hand[0].id).not.toBe('original')
  expect(deckOverflows(state)).toHaveLength(1)
  expect(state.pendingChoice?.options.some(option => option.id === 'cancel')).toBe(true)
})

it('贿赂在对方牌堆已满时销毁原手牌，对方下回合仍能选择实际堆顶', () => {
  let state = match()
  state.players.p2.deck = filledDeck()
  state.players.p1.hand = [card(8, 'gift')]
  state = play(state, card(9))
  expect(state.players.p1.hand).toHaveLength(0)
  expect(state.players.p2.deck).toEqual(filledDeck())
  expect(state.players.p2.destroyed).toContainEqual(card(8, 'gift'))
  expect(deckOverflows(state)).toHaveLength(1)
  state = use(state, { type: 'END_TURN' })
  expect(state.pendingChoice?.options.some(option => option.id === 'deck-0')).toBe(true)
})

it('满牌堆规则也适用于其他卡包的衍生牌和从弃牌堆回收的原牌', () => {
  let state = match()
  state.players.p1.deck = filledDeck()
  state.players.p1.discard = [base('recycled')]
  state = play(state, { id: 'potato-recycle', definitionId: 'potato-5' })
  expect(state.players.p1.destroyed.map(item => item.id)).toContain('recycled')
  expect(state.players.p1.discard.map(item => item.id)).not.toContain('recycled')
  state = play(state, { id: 'wish', definitionId: 'constellations-17' })
  expect(deckOverflows(state)).toHaveLength(6)
  expect(state.players.p1.destroyed.filter(item => item.definitionId === 'constellations-17.1')).toHaveLength(5)
  expect(state.players.p1.deck).toEqual(filledDeck())
})
