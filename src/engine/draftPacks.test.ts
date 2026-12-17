import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, sampleDeck } from '../data/collection'
import { decodeDeck, encodeDeck, sortDeckCards } from '../data/deckCode'
import { eligibleMatchGold } from '../data/matchRewards'
import { projectOnlineGame } from '../online/projection'
import { validate } from './actions'
import { healthAura } from './auras'
import { currentAttack, unitKeyword } from './auras'
import { act, createMatch, event, resolve } from './game'
import { damage } from './effects'
import { wulinPluginProgress } from './matchCardUsage'
import { cardAuraDiscount, gainEnergy, isDerivedCard, isSilenced, isStunned, maxHealthOf, originalHealthOf, type Action, type Card, type GameState } from './model'

const card = (definitionId: string, id = definitionId): Card => ({ id, definitionId })
function match(units: string[] = [], enemies: string[] = []) {
  const list = (units: string[]) => ({ ...sampleDeck, units: [...units, ...sampleDeck.units].slice(0, 3) })
  const state = createMatch(catalog, { p1: list(units), p2: list(enemies) }, 251)
  for (const player of Object.values(state.players)) {
    player.hand = []
    player.energy = 100
    for (const unit of player.units) if (unit.definitionId !== 'avalon-morgana') unit.status = 'ALIVE'
  }
  return state
}
function action(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, definitionId: string, targetId?: string) {
  const id = definitionId + '-play-' + state.history.length
  state.players[state.active].hand.push(card(definitionId, id))
  return action(state, { type: 'PLAY_CARD', cardId: id, targetId })
}
function choose(state: GameState, id?: string) {
  return action(state, { type: 'CHOOSE_OPTION', optionId: id ?? state.pendingChoice!.options[0].id })
}
function useSkill(state: GameState, index = 0) {
  return action(state, { type: 'ACTIVE_SKILL', unitId: state.players[state.active].units[index].id })
}
function hit(state: GameState, amount: number, target: string, reflection = false) {
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [target], { amount, reflection })])
}

it('最终通牒只为幻影手牌收取递增生命费用，跨己方回合累计并在到期后清零', () => {
  let state = play(match(), 'wulin-18')
  const image = state.players.p1.image!
  expect(image.durability).toBe(3)
  const shot: Card = { ...card('classic-02', 'phantom-shot'), phantom: true }
  const useShot = { type: 'PLAY_CARD', cardId: shot.id, targetId: 'p2' } as const
  state.players.p1.hand = [shot, { ...shot, id: 'phantom-shot-2' }]
  expect(validate(state, catalog, useShot).ok).toBe(false)
  resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', image.card.id, [image.card.id])])
  Object.assign(state.players.p1, { health: 8, energy: 0, block: true, damageImmune: true })
  state.players.p1.burden.PLAY_CARD = 2
  state.players.p1.hand.push(card('classic-02', 'regular-shot'))
  expect(validate(state, catalog, { ...useShot, cardId: 'regular-shot' }).ok).toBe(false)
  state = action(state, useShot)
  expect(state.players.p1).toMatchObject({ health: 7, energy: 0, burden: { PLAY_CARD: 2 }, block: true, damageImmune: true })
  expect(state.players.p2.health).toBe(35)
  expect(state.history.find(entry => entry.type === 'SPEND_ENERGY' && entry.result?.healthPaid)?.result)
    .toMatchObject({ healthPaid: 1, before: 8, after: 7, burdenIncreased: false })
  expect(state.history.some(entry =>
    ['DEAL_DAMAGE', 'RECEIVE_DAMAGE', 'LOSE_HEALTH'].includes(entry.type) && entry.targets.includes('p1'),
  )).toBe(false)
  state = action(state, { ...useShot, cardId: 'phantom-shot-2' })
  expect(state.players.p1.health).toBe(5)
  state = action(action(state, { type: 'END_TURN' }), { type: 'END_TURN' })
  expect(cardAuraDiscount(state.players.p1, shot, catalog)).toBe(true)
  state.players.p1.hand = [{ ...shot, id: 'phantom-shot-3' }]
  const regular = { ...card('classic-02', 'regular-shot-next') }
  state.players.p1.hand.push(regular)
  state = action(state, { ...useShot, cardId: regular.id })
  expect(state.players.p1.wulinPhantomPlays).toBe(2)
  state = action(state, { ...useShot, cardId: 'phantom-shot-3' })
  expect(state.players.p1.health).toBe(2)
  expect(state.history.filter(entry => entry.type === 'SPEND_ENERGY' && entry.result?.healthPaid)
    .map(entry => entry.result?.healthPaid)).toEqual([1, 2, 3])
  state = action(state, { type: 'END_TURN' })
  expect(cardAuraDiscount(state.players.p1, shot, catalog)).toBe(false)
  expect(state.players.p1.wulinPhantomPlays).toBeUndefined()
})

it('生命不足 4 点仍可打出幻影治疗牌，在扣除生命后完成治疗', () => {
  const state = match()
  const dressing: Card = { ...card('classic-10'), phantom: true }
  Object.assign(state.players.p1, { health: 1, energy: 0, wulinPhantomThroughOwnTurn: state.players.p1.ownTurns, wulinPhantomPlays: 3 })
  state.players.p1.hand = [dressing]
  const result = action(state, { type: 'PLAY_CARD', cardId: dressing.id, targetId: 'p1' })
  expect(result.players.p1.health).toBe(5)
  expect(result.phase).toBe('action')
  expect(result.pendingDefeats).toBeUndefined()
})

it('最终通牒再次摧毁时延长同一段效果，额外回合继续累计费用', () => {
  let state = match()
  const destroyUltimatum = () => {
    state = play(state, 'wulin-18')
    const imageId = state.players.p1.image!.card.id
    resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', imageId, [imageId])])
  }
  const shootPhantom = (id: string) => {
    state.players.p1.hand.push({ ...card('classic-02', id), phantom: true })
    state = action(state, { type: 'PLAY_CARD', cardId: id, targetId: 'p2' })
  }
  destroyUltimatum()
  shootPhantom('first')
  state.players.p1.extraTurns = 1
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  destroyUltimatum()
  shootPhantom('second')
  expect(state.history.filter(record => record.result?.healthPaid).map(record => record.result?.healthPaid)).toEqual([1, 2])
})

it.each([[40, 'p2'], [5, null]] as const)('低生命打出幻影牌后按整张牌的结果判定胜负，敌方起始生命 %i', (enemyHealth, winner) => {
  const state = match()
  const shot: Card = { ...card('classic-02'), phantom: true }
  Object.assign(state.players.p1, { health: 3, energy: 0, wulinPhantomThroughOwnTurn: state.players.p1.ownTurns, wulinPhantomPlays: 3 })
  state.players.p1.hand = [shot]
  state.players.p2.health = enemyHealth
  const result = action(state, { type: 'PLAY_CARD', cardId: shot.id, targetId: 'p2' })
  expect(result.players.p2.health).toBe(enemyHealth - 5)
  expect(result.phase).toBe('ended')
  expect(result.winner).toBe(winner)
})

it('巴亚尔每枚印记造成一笔伤害，击杀后剩余伤害重新选目标', () => {
  const state = match(['wulin-bayard'])
  const [enemy, ...reserves] = state.players.p2.units
  for (const unit of reserves) unit.status = 'NOT_DEPLOYED'
  enemy.currentHealth = 1
  state.players.p1.units[0].marks!.count = 3
  state.randomState = 0
  const result = useSkill(state)
  expect(result.history.filter(record => record.type === 'DEAL_DAMAGE').map(record => record.targets[0]))
    .toEqual([enemy.id, 'p2', 'p2'])
  expect(result.players.p2.health).toBe(state.players.p2.health - 2)
})

it.each([[0, 4], [6, 6]])('回敬比较当前轮数和弃牌数 %i', (discardSize, damage) => {
  const state = match()
  state.round = 4
  state.turn = 8
  state.players.p1.discard = Array.from({ length: discardSize }, (_, index) => card('classic-01', 'discard-' + index))
  const target = state.players.p2.units[0]
  const next = play(state, 'avalon-4.1', target.id)
  expect(next.history.find(entry => entry.type === 'DEAL_DAMAGE' && entry.targets[0] === target.id)?.pendingValue).toBe(damage)
})

it('巴亚尔的格挡只挡住一笔伤害，新获得的印记保留到下次发动', () => {
  const state = match(['wulin-bayard'])
  for (const unit of state.players.p2.units) unit.status = 'NOT_DEPLOYED'
  state.players.p2.block = true
  state.players.p1.units[0].marks!.count = 3
  const result = useSkill(state)
  expect(result.history.filter(record => record.type === 'DEAL_DAMAGE')).toHaveLength(3)
  expect(result.players.p2.health).toBe(state.players.p2.health - 2)
  expect(result.players.p1.units[0].marks?.count).toBe(2)
})

it('愚忠给没有可用技能的己方随从 +2/+2，影像摧毁后收回增益', () => {
  const initial = match(['avalon-balin', 'avalon-pellinore', 'avalon-viviane'])
  const [balin, pellinore] = initial.players.p1.units
  balin.silencedUntilCleanse = true
  pellinore.skillUses = { turn: 1, game: 1 }
  const state = play(initial, 'avalon-16')
  const player = state.players.p1
  const stats = () => player.units.map(unit => [
    currentAttack(state, player, unit, catalog), maxHealthOf(unit),
  ])
  expect(player.image?.durability).toBe(3)
  expect(stats()).toEqual([[6, 18], [7, 6], [3, 5]])
  resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', 'p1', [player.image!.card.id])])
  expect(stats()).toEqual([[4, 16], [5, 4], [3, 5]])
})

it('黄冬按当前攻击力增加自己每个回合的第一笔伤害', () => {
  let state = match(['wulin-huangdong'])
  const [huang, ally] = state.players.p1.units
  expect(catalog.units[huang.definitionId]).toMatchObject({ baseAttack: 4, baseMaxHealth: 5 })
  expect(catalog.units[huang.definitionId].description).not.toMatch(/[【】]/)
  for (const enemy of state.players.p2.units) enemy.status = 'NOT_DEPLOYED'
  const before = state.players.p2.health
  resolve(state, catalog, [damage(ally.id, 'p1', 'p2', 1, 'SKILL_DAMAGE')])
  state = action(state, { type: 'ATTACK', unitId: huang.id })
  expect(state.players.p2.health).toBe(before - 1 - 8)
  resolve(state, catalog, [damage(huang.id, 'p1', 'p2', 2, 'SKILL_DAMAGE')])
  expect(state.players.p2.health).toBe(before - 1 - 8 - 2)

  state = action(state, { type: 'END_TURN' })
  state.players.p1.units[0].permanentAttackModifier = 2
  resolve(state, catalog, [damage(huang.id, 'p1', 'p2', 1, 'SKILL_DAMAGE')])
  expect(state.players.p2.health).toBe(before - 1 - 8 - 2 - 7)
})

it('奥伯伦使用幻影牌后私下随机查看三张不同目标，只将选中的敌方手牌变为幻影', () => {
  let state = match(['avalon-oberon'])
  const oberon = catalog.units['avalon-oberon']
  expect(oberon).toMatchObject({ baseAttack: 5, baseMaxHealth: 5 })
  expect(oberon.description).not.toMatch(/[【】]/)
  const hand = [
    { ...card('classic-05', 'existing-phantom'), phantom: true },
    ...['classic-02', 'classic-03', 'classic-04', 'classic-06', 'classic-07'].map(id => card(id, 'enemy-' + id)),
  ] satisfies Card[]
  state.players.p2.hand = hand
  state = play(state, 'classic-04')
  expect(state.pendingChoice).toBeUndefined()
  state.players.p1.hand.push({ ...card('classic-04', 'phantom-rations'), phantom: true })
  const played = { type: 'PLAY_CARD', cardId: 'phantom-rations' } as const
  const original = state
  state = action(state, played)
  const offered = state.pendingChoice!.options.map(option => option.id)
  expect(offered).toEqual(action(original, played).pendingChoice!.options.map(option => option.id))
  expect(new Set(offered).size).toBe(3)
  expect(offered).not.toContain('existing-phantom')
  expect(projectOnlineGame(state, 'p1').pendingChoice?.options.map(option => option.id)).toEqual(offered)
  expect(projectOnlineGame(state, 'p2').pendingChoice).toBeUndefined()
  expect(projectOnlineGame(state).pendingChoice).toBeUndefined()
  expect(act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'existing-phantom' }).ok).toBe(false)
  const id = offered[1]
  state = choose(state, id)
  expect(state.pendingChoice).toBeUndefined()
  expect(state.players.p2.hand).toEqual(hand.map(item => item.id === id ? { ...item, phantom: true } : item))
  expect(JSON.stringify(projectOnlineGame(state))).not.toContain(id)
})

it.each([0, 1])('奥伯伦遇到只有 %i 张非幻影手牌时只提供实际可选牌', count => {
  const state = match(['avalon-oberon'])
  state.players.p1.hand = [{ ...card('classic-04'), phantom: true }]
  state.players.p2.hand = [{ ...card('classic-08'), phantom: true }, ...[card('classic-07')].slice(0, count)]
  const next = action(state, { type: 'PLAY_CARD', cardId: 'classic-04' })
  expect(next.pendingChoice?.options.map(option => option.id) ?? []).toEqual(count ? ['classic-07'] : [])
})

it('两个卡包可构筑，衍生牌只进入对战牌库', () => {
  for (const [pack, units, cards] of [['avalon', 13, 18], ['wulin', 10, 19]] as const) {
    expect(collection.filter(entry => entry.pack === pack && entry.kind === 'unit')).toHaveLength(units)
    expect(collection.filter(entry => entry.pack === pack && entry.kind !== 'unit')).toHaveLength(cards)
  }
  expect(catalog.cards['avalon-poem-1']).toBeDefined()
  expect(catalog.cards['wulin-7.2']).toBeDefined()
  expect(collection.some(entry => entry.id === 'avalon-poem-1' || entry.id === 'wulin-7.2')).toBe(false)
  const deck = { units: ['avalon-oberon', 'wulin-huangdong', sampleDeck.units[0]],
    cards: [...sampleDeck.cards.slice(0, -3), 'avalon-1', 'wulin-19', 'wulin-14'] }
  expect(decodeDeck(encodeDeck(deck))).toEqual(sortDeckCards(deck))
})

it('忠臣、爪牙、刺客位于奥伯伦之后，是可构筑的阿瓦隆白板随从', () => {
  const units = ['avalon-loyal', 'avalon-minion', 'avalon-assassin']
  const packOrder = collection.filter(entry => entry.pack === 'avalon' && entry.kind === 'unit').map(entry => entry.id)
  expect(packOrder.slice(-4)).toEqual(['avalon-oberon', ...units])
  expect(units.map(id => catalog.units[id])).toMatchObject([
    { baseAttack: 5, baseMaxHealth: 7, baseSleep: 3, description: '无技能。' },
    { baseAttack: 6, baseMaxHealth: 6, baseSleep: 3, description: '无技能。' },
    { baseAttack: 7, baseMaxHealth: 5, baseSleep: 3, description: '无技能。' },
  ])
  for (const id of units) expect(catalog.units[id].skills).toEqual({})
  const deck = { ...sampleDeck, units }
  expect(decodeDeck(encodeDeck(deck))).toEqual(sortDeckCards(deck))
})

it('旧梅林效果的锁定以卡牌实例计算，并在敌方回合结束后到期', () => {
  let state = match(['avalon-merlin'])
  state.players.p2.hand = [card('avalon-8', 'marked'), card('avalon-8', 'same-name')]
  resolve(state, catalog, [event('SKILL_EFFECT', 'p1', state.players.p1.units[0].id, [],
    { effects: [{ handler: 'avalon', avalon: 'merlin' }] })])
  expect(state.pendingChoice!.options).toHaveLength(3)
  state = choose(state, 'marked')
  state = action(state, { type: 'END_TURN' })
  state = action(state, { type: 'PLAY_CARD', cardId: 'marked' })
  expect(state.history.findLast(item => item.type === 'PLAY_CARD')?.context.avalonNullified).toBe(true)
  state = action(state, { type: 'PLAY_CARD', cardId: 'same-name' })
  expect(state.history.findLast(item => item.type === 'PLAY_CARD')?.context.avalonNullified).toBeUndefined()
  state = action(state, { type: 'END_TURN' })
  expect(state.players.p2.avalonMerlinLocks?.marked).toBeUndefined()
})

it('薇薇安按场上影像与密文数量增加阿瓦隆选项并持续沉默对位', () => {
  let state = match(['avalon-viviane'])
  const enemy = state.players.p2.units[0].id
  expect(play(state, 'knights-12').pendingChoice!.options.every(item =>
    item.kind === 'card' && item.card.definitionId.startsWith('knights-'))).toBe(true)
  state = play(state, 'avalon-11')
  state = play(state, 'avalon-4')
  expect(isSilenced(state.players.p2.units[0])).toBe(true)
  state = play(state, 'knights-12')
  expect(state.pendingChoice!.options.filter(item => item.kind === 'card' && item.card.definitionId.startsWith('avalon-'))).toHaveLength(2)
  state = choose(state)
  expect(isSilenced(state.players.p2.units.find(unit => unit.id === enemy)!)).toBe(true)
  state = play(state, 'avalon-5')
  expect(isSilenced(state.players.p2.units[0])).toBe(false)
})

it('绿骑士按已失生命减伤并缩减上限，巴林仅翻倍反弹伤害', () => {
  const state = match(['avalon-green-knight', 'avalon-balin'])
  const [green, balin] = state.players.p1.units
  hit(state, 3, green.id)
  hit(state, 4, green.id)
  expect([green.currentHealth, maxHealthOf(green)]).toEqual([4, 5])
  expect(originalHealthOf(green)).toBe(8)
  hit(state, 2, balin.id)
  hit(state, 2, balin.id, true)
  expect(balin.currentHealth).toBe(10)
})

it('绿骑士重置时只移除上限减益，保留永久增益，唤醒时恢复重置后的生命值', () => {
  const state = match(['avalon-green-knight'])
  const [green] = state.players.p1.units
  Object.assign(green, { permanentHealthModifier: 2, currentHealth: 10 })
  hit(state, 3, green.id)
  hit(state, 4, green.id)
  expect([green.currentHealth, maxHealthOf(green), originalHealthOf(green)]).toEqual([6, 7, 10])
  const cleansed = play(state, 'classic-08', green.id).players.p1.units[0]
  expect([cleansed.currentHealth, maxHealthOf(cleansed), originalHealthOf(cleansed)]).toEqual([6, 10, 10])
  hit(state, 20, green.id)
  expect(green.status).toBe('DORMANT')
  resolve(state, catalog, [event('WAKE', 'p1', green.id, [green.id], { forced: true })])
  expect([green.currentHealth, maxHealthOf(green), originalHealthOf(green)]).toEqual([10, 10, 10])
})

it.each([0, 3])('虚妄记录剩余 %i 点能量，仅在下个己方回合开放能量溢出', remaining => {
  let state = match()
  state.players.p1.ownTurns = 6
  state.players.p1.energy = 7
  state = play(state, 'avalon-6')
  state = action(state, { type: 'END_TURN' })
  state.players.p2.energy = remaining
  state.players.p2.extraTurns = 1
  state = action(state, { type: 'END_TURN' })
  state = choose(state, state.players.p1.ciphers[0].id)
  expect(state.active).toBe('p2')
  expect(state.players.p1.energyOverflowTurn).toBeUndefined()
  expect(state.players.p1.avalonNextTurnEnergy).toBe(remaining)
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.avalonNextTurnEnergy).toBeUndefined()
  expect(state.players.p1.energyCap).toBe(7)
  expect(state.players.p1.energy).toBe(7 + remaining)
  gainEnergy(state, state.players.p1, 2)
  expect(state.players.p1.energy).toBe(9 + remaining)
  state.players.p1.extraTurns = 1
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.energyOverflowTurn).toBeUndefined()
  gainEnergy(state, state.players.p1, 2)
  expect(state.players.p1.energy).toBe(7)
})

it('伊莲恩只在牌堆无重复时补幻影圣杯，阿格规文逐张反转类型', () => {
  let state = match(['avalon-elaine', 'avalon-agravain'])
  state.players.p1.deck = [card('avalon-8'), card('knights-5')]
  state.players.p1.hand = [card('avalon-8')]
  state = useSkill(state, 1)
  const hand = state.players.p1.hand
  expect(hand.map(item => [item.definitionId, isDerivedCard(item), !!item.phantom]))
    .toEqual([['avalon-8', true, false], ['knights-5', true, true]])
  state = useSkill(state, 1)
  expect(state.players.p1.hand.every(item => !isDerivedCard(item))).toBe(true)
  expect(validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: state.players.p1.units[1].id }).ok).toBe(false)
})

it('佩里诺尔要求三张牌并独立授予谨慎和横扫，决一死战交替执行最多六次', () => {
  let state = match(['avalon-pellinore'], ['avalon-balin'])
  const [unit] = state.players.p1.units
  const [enemy] = state.players.p2.units
  expect([unit.baseAttack, unit.baseMaxHealth]).toEqual([5, 4])
  for (const item of [unit, enemy]) { item.baseAttack = 1; item.baseMaxHealth = item.currentHealth = 30 }
  state.players.p1.deck = ['knights-5', 'avalon-1'].map(id => card(id))
  expect(validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: unit.id }).ok).toBe(false)
  state.players.p1.deck.push(card('avalon-2'), card('avalon-2', 'fourth-card'))
  state = useSkill(state)
  expect(state.pendingChoice!.options).toHaveLength(3)
  state = choose(state)
  expect(validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: unit.id }).ok).toBe(false)
  expect(unitKeyword(state, catalog, 'p1', state.players.p1.units[0], 'prudent')).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', state.players.p1.units[0], 'sweep')).toBe(true)
  state = play(state, 'avalon-13', unit.id)
  expect(state.history.filter(item => item.type === 'ATTACK' && item.status === 'resolved').map(item => item.sourceId))
    .toEqual([unit.id, enemy.id, unit.id, enemy.id, unit.id, enemy.id])
})

it.each(['attacker', 'defender'])('决一死战首击后 %s 阵亡，不创建后续攻击事件', fallen => {
  const state = match(['wulin-malgana'], ['avalon-pellinore'])
  const [attacker] = state.players.p1.units
  const [defender] = state.players.p2.units
  const defeated = fallen === 'attacker' ? attacker : defender
  const surviving = fallen === 'attacker' ? defender : attacker
  defeated.currentHealth = 1
  surviving.currentHealth = 20
  const result = play(state, 'avalon-13', attacker.id)
  expect(result.history.filter(item => item.type === 'ATTACK').map(item => [item.sourceId, item.targets[0]]))
    .toEqual([[attacker.id, defender.id]])
  expect(result.players[fallen === 'attacker' ? 'p1' : 'p2'].units[0].status).toBe('DORMANT')
  expect(result.players.p1.deck.filter(item => item.definitionId === 'wulin-20')).toHaveLength(1)
})

it('塔利埃辛的诗歌限选一次，费用随已发动次数增长', () => {
  let state = match(['avalon-taliesin'])
  const firstEnergy = state.players.p1.energy
  state = useSkill(state)
  expect(state.players.p1.energy).toBe(firstEnergy - 1)
  expect(state.pendingChoice!.options).toHaveLength(7)
  state = choose(state)
  expect(state.players.p1.ciphers[0]?.definitionId).toBe('avalon-poem-1')
  const mana = state.players.p1.energy
  state = useSkill(state)
  expect(state.players.p1.energy).toBe(mana - 2)
  expect(state.pendingChoice!.options).toHaveLength(6)
})

it.each(['wulin-11', 'wulin-11.1'])('塔利埃辛用 %s 查看两次只付一次费用，后续费用加2', definitionId => {
  let state = match(['avalon-taliesin'])
  const bard = state.players.p1.units[0]
  state = play(state, definitionId, bard.id)
  state.players.p1.energy = 4
  state = useSkill(state)
  expect(state.players.p1.energy).toBe(3)
  expect(state.pendingChoice?.options).toHaveLength(7)
  state = choose(state)
  expect(state.pendingChoice?.options).toHaveLength(6)
  expect(state.players.p1.energy).toBe(3)
  state = choose(state)
  expect(state.players.p1.ciphers.map(item => item.definitionId)).toEqual(['avalon-poem-1', 'avalon-poem-2'])
  expect(state.players.p1.units[0].skillUses?.game).toBe(2)
  expect(Boolean(state.players.p1.units[0].plugin)).toBe(definitionId.endsWith('.1'))
  expect(validate(state, catalog, { type: 'ACTIVE_SKILL', unitId: bard.id })).toMatchObject({ ok: true, cost: 3 })
})

it('塔利埃辛填满最后一个密文位后，武术秘籍没有第二次查看，加费只计一次', () => {
  let state = match(['avalon-taliesin'])
  const bard = state.players.p1.units[0]
  state = play(state, 'wulin-11', bard.id)
  state.players.p1.ciphers = ['avalon-poem-1', 'avalon-poem-2', 'avalon-poem-3'].map(id => card(id))
  state = choose(useSkill(state))
  expect(state.pendingChoice).toBeUndefined()
  expect(state.players.p1.ciphers).toHaveLength(4)
  expect(state.players.p1.units[0].skillUses?.game).toBe(1)
  expect(state.players.p1.units[0].plugin).toBeUndefined()
})

it('首席诗人永久提高全局能量上限，不立即回能，塔利埃辛存活时才允许溢出', () => {
  let state = match(['avalon-taliesin'])
  state.players.p1.ownTurns = 8
  state.players.p1.energyCap = 7
  state.players.p1.energy = 3
  state = useSkill(state)
  const poem = state.pendingChoice!.options.find(option => option.kind === 'card' && option.card.definitionId === 'avalon-poem-4')!
  state = choose(state, poem.id)
  state.active = 'p2'
  resolve(state, catalog, [event('TURN_END', 'p2')])
  state = choose(state, state.players.p1.ciphers[0].id)
  expect(state.players.p1).toMatchObject({ energyCap: 8, energyLimit: 8, energy: 2 })
  state = action(state, { type: 'END_TURN' })
  const owner = state.players.p1
  expect(owner.energy).toBe(8)
  gainEnergy(state, owner, 2)
  expect(owner.energy).toBe(10)
  Object.assign(owner.units[0], { status: 'DORMANT', sleep: 3 })
  owner.energy = 8
  gainEnergy(state, owner, 2)
  expect(owner.energy).toBe(8)
})

it('莫甘娜开局未入场，持有密文时可正常入场并取得密文生命', () => {
  let state = match(['avalon-morgana'])
  const morgana = state.players.p1.units[0]
  expect(morgana).toMatchObject({ status: 'NOT_DEPLOYED', currentHealth: 0, sleep: 0 })
  expect(state.history.some(event => event.type === 'DEATH' && event.targets.includes(morgana.id))).toBe(false)
  const enter = { type: 'ENTER', unitId: morgana.id, lane: morgana.lane } as const
  expect(validate(state, catalog, enter)).toMatchObject({ ok: false, reason: '需要手牌或场上有密文。' })
  state.players.p1.hand = [card('classic-13')]
  state = play(state, 'avalon-4')
  state = action(state, enter)
  expect(state.players.p1.units[0]).toMatchObject({ status: 'ALIVE', sleep: 0, currentHealth: 2 })
})

it('被效果强制入场的莫甘娜若没有密文，则在入场时才阵亡休眠', () => {
  const state = match(['avalon-morgana'])
  const morgana = state.players.p1.units[0]
  resolve(state, catalog, [event('ENTER', 'p1', morgana.id, [morgana.id])])
  expect(morgana).toMatchObject({ status: 'DORMANT', currentHealth: 0, sleep: morgana.baseSleep })
  expect(state.history.find(entry => entry.type === 'DEATH' && entry.targets.includes(morgana.id))?.status).toBe('resolved')
})

it('莫甘娜免除密文费用，第四张发动后预约额外回合，即使随即阵亡也会兑现', () => {
  let state = match(['avalon-morgana'])
  const morgana = state.players.p1.units[0]
  state.players.p1.hand = ['avalon-4', 'avalon-6', 'avalon-10', 'wulin-9'].map(id => card(id))
  state = action(state, { type: 'ENTER', unitId: morgana.id, lane: morgana.lane })
  expect(state.players.p1.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 4 })
  const energy = state.players.p1.energy
  for (const item of state.players.p1.hand) state = action(state, { type: 'PLAY_CARD', cardId: item.id })
  expect(state.players.p1.energy).toBe(energy)
  expect(state.players.p1.burden.PLAY_CARD).toBe(0)
  expect(state.players.p1.avalonCipherActivations).toBeUndefined()
  expect(state.players.p1.avalonPendingExtraTurns).toBeUndefined()
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p2')
  for (const [index, cipher] of [...state.players.p1.ciphers].entries()) {
    resolve(state, catalog, [event('CIPHER_TRIGGER', 'p1', cipher.id, [], { effects: [] })])
    expect(state.players.p1.avalonCipherActivations).toBe(index + 1)
    expect(state.players.p1.avalonPendingExtraTurns ?? 0).toBe(index === 3 ? 1 : 0)
    expect(state.players.p1.extraTurns ?? 0).toBe(0)
  }
  expect(state.players.p1.units[0]).toMatchObject({ status: 'DORMANT', currentHealth: 0, sleep: morgana.baseSleep })
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.avalonCipherActivations).toBeUndefined()
  expect(state.players.p1.avalonPendingExtraTurns).toBeUndefined()
  expect(state.players.p1.extraTurns).toBe(1)
  state = action(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.extraTurns).toBe(0)
})

it('莫甘娜的密文发动次数按场上回合重置，第五张不会再次预约', () => {
  let state = match(['avalon-morgana'])
  const owner = state.players.p1
  owner.hand = [card('avalon-4', 'reserve')]
  state = action(state, { type: 'ENTER', unitId: owner.units[0].id, lane: owner.units[0].lane })
  const activate = (definitionId: string, id: string) => {
    state.players.p1.ciphers.push(card(definitionId, id))
    resolve(state, catalog, [event('CIPHER_TRIGGER', 'p1', id, [], { effects: [] })])
  }
  activate('wulin-9', 'own-turn-cipher')
  expect(state.players.p1.avalonCipherActivations).toBe(1)
  state = action(state, { type: 'END_TURN' })
  for (let index = 1; index <= 5; index++) {
    activate('avalon-4', 'enemy-turn-cipher-' + index)
    expect(state.players.p1.avalonPendingExtraTurns ?? 0).toBe(index >= 4 ? 1 : 0)
  }
})

it('莫甘娜的密文光环只在场上存活时生效，非伤害减到零也会阵亡', () => {
  let state = match(['avalon-morgana'])
  const cipher = card('classic-13')
  const owner = state.players.p1
  const morgana = owner.units[0]
  owner.hand = [cipher]
  expect(healthAura(state, catalog, 'p1', morgana)).toBe(0)
  expect(healthAura(state, catalog, 'p1', { ...morgana, status: 'ALIVE' })).toBe(0)
  expect(cardAuraDiscount(owner, cipher, catalog)).toBe(false)
  state = action(state, { type: 'ENTER', unitId: morgana.id, lane: morgana.lane })
  expect(cardAuraDiscount(state.players.p1, cipher, catalog)).toBe(true)
  resolve(state, catalog, [event('CARD_EFFECT', 'p2', 'p2', [morgana.id], {
    effects: [{ handler: 'modifyStats', target: 'selected', stats: { attack: 0, health: -1 } }],
  })])
  const fallen = state.players.p1.units[0]
  expect(fallen).toMatchObject({ status: 'DORMANT', currentHealth: 0 })
  expect(healthAura(state, catalog, 'p1', fallen)).toBe(0)
  expect(cardAuraDiscount(state.players.p1, cipher, catalog)).toBe(false)
})

it('基础休眠为零的莫甘娜在零生命唤醒后阵亡一次，凑足生命后正常唤醒', () => {
  const state = match(['avalon-morgana'], ['capital-wolun', 'capital-yifulin'])
  const owner = state.players.p1
  const morgana = owner.units[0]
  Object.assign(morgana, { status: 'DORMANT', sleep: 0, baseSleep: 0 })
  owner.hand = ['classic-13', 'avalon-4', 'avalon-10'].map(id => card(id))
  const wake = () => resolve(state, catalog, [event('WAKE', 'p1', morgana.id, [morgana.id])])
  wake()
  expect(morgana).toMatchObject({ status: 'DORMANT', currentHealth: 0, sleep: 0 })
  expect(state.history.filter(entry => entry.sourceId === morgana.id && ['WAKE', 'DEATH'].includes(entry.type))
    .map(entry => [entry.type, entry.status])).toEqual([['WAKE', 'resolved'], ['DEATH', 'resolved']])
  expect(state.eventsHalted).not.toBe(true)
  owner.hand.push(card('wulin-9'))
  wake()
  expect(morgana).toMatchObject({ status: 'ALIVE', currentHealth: 1 })
})

it('薇薇安的持续沉默下，莫甘娜倒数归零仍会唤醒，随即阵亡并恢复基础休眠', () => {
  const state = match(['avalon-morgana'], ['avalon-viviane'])
  const owner = state.players.p1
  const morgana = owner.units[0]
  Object.assign(morgana, { status: 'DORMANT', sleep: 1 })
  owner.hand = [card('classic-13')]
  state.players.p2.ciphers = [card('avalon-4')]
  const enter = { type: 'ENTER', unitId: morgana.id, lane: morgana.lane } as const
  expect(validate(state, catalog, enter)).toMatchObject({ ok: false, reason: '唤醒后的生命必须大于 0。' })
  resolve(state, catalog, [event('TURN_START', 'p1', 'p1')])
  expect(morgana).toMatchObject({ status: 'DORMANT', currentHealth: 0, sleep: 3 })
  const events = state.history.filter(entry => entry.sourceId === morgana.id)
  expect(events.find(entry => entry.type === 'WAKE')).toMatchObject({ status: 'resolved', result: { status: 'ALIVE', health: 0 } })
  expect(events.find(entry => entry.type === 'DEATH')).toMatchObject({ status: 'resolved', result: { status: 'DORMANT', sleep: 3 } })
  state.players.p2.ciphers = []
  morgana.sleep = 1
  expect(action(state, enter).players.p1.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 1 })
})

it('自裁直接消灭当前牌手；附骨之疽作为第一张牌时仅销毁', () => {
  const defeated = play(match(), 'avalon-7')
  expect(defeated.winner).toBe('p2')
  const freed = play(match(), 'avalon-14.1')
  expect(freed.active).toBe('p1')
  expect(freed.players.p1.destroyed.some(item => item.definitionId === 'avalon-14.1')).toBe(true)
})

it('普通插件与随从各自承受等量伤害，令牌的眩晕随插件消失', () => {
  let state = match(['wulin-pietro'])
  const [unit] = state.players.p1.units
  const energy = state.players.p1.energy
  state = play(state, 'wulin-4', unit.id)
  expect(state.players.p1.energy).toBe(energy)
  expect(state.players.p1.burden.PLAY_CARD).toBe(0)
  expect(isStunned(state.players.p2.units[0])).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', state.players.p1.units[0], 'keen')).toBe(true)
  hit(state, 1, unit.id)
  expect(state.players.p1.units[0].currentHealth).toBe(5)
  expect(state.players.p1.units[0].plugin).toBeUndefined()
  expect(isStunned(state.players.p2.units[0])).toBe(false)
  state = play(state, 'wulin-14', unit.id)
  hit(state, 2, unit.id)
  expect(state.players.p1.units[0].currentHealth).toBe(3)
  expect(state.players.p1.units[0].plugin?.durability).toBe(3)
})

it.each([
  ['wulin-6', false, 4, 3],
  ['wulin-6', true, 0, 3],
  ['wulin-6.1', false, 4, 3],
  ['wulin-6.1', true, 0, 2],
] as const)('双节棍 %s 以攻击前是否有格挡（%s）决定能量和负担', (definitionId, blocked, cost, burden) => {
  let state = match(['wulin-morgan'], ['avalon-balin'])
  const [wearer] = state.players.p1.units
  state = play(state, definitionId, wearer.id)
  const player = state.players.p1
  const [attacker, teammate] = player.units
  const [defender] = state.players.p2.units
  defender.block = true
  defender.stun = 1
  if (blocked) attacker.block = true
  player.burden.ATTACK = 2
  player.energy = 0
  const attack = { type: 'ATTACK', unitId: attacker.id } as const
  expect(validate(state, catalog, attack)).toMatchObject({ ok: blocked, cost })
  teammate.block = true
  expect(validate(state, catalog, { type: 'ATTACK', unitId: teammate.id })).toMatchObject({ ok: false, cost: 4 })
  player.energy = cost
  const next = action(state, attack)
  expect(next.players.p1.energy).toBe(0)
  expect(next.players.p1.burden.ATTACK).toBe(burden)
  expect(next.players.p1.units[0]).toMatchObject({ block: true, plugin: { durability: 4 } })
  expect(unitKeyword(next, catalog, 'p1', next.players.p1.units[0], 'keen')).toBe(false)
  expect(next.players.p2.units[0].block).toBeUndefined()
  expect(next.players.p2.units[0].currentHealth).toBe(10)
})

it.each([true, false])('缴械先施加眩晕，再摧毁存在的插件（已配备：%s）', equipped => {
  let state = match()
  const [target] = state.players.p1.units
  if (equipped) state = play(state, 'wulin-14', target.id)
  state = play(state, 'wulin-2', target.id)
  expect(state.players.p1.units[0]).toMatchObject({ stun: 1, effectOrigins: { stun: { kind: 'card', definitionId: 'wulin-2' } } })
  expect(state.players.p1.units[0].plugin).toBeUndefined()
  expect(state.history.filter(record => record.status === 'resolved' && record.targets.includes(target.id) &&
    (record.type === 'ADD_STUN' || record.type === 'PLUGIN_DESTROY')).map(record => record.type))
    .toEqual(equipped ? ['ADD_STUN', 'PLUGIN_DESTROY'] : ['ADD_STUN'])
})

it.each(['查看', '弃置', '抽到'] as const)('心中的热血在%s后释放，恰好为一个己方随从提供 +1/+1', trigger => {
  let state = match(['avalon-pellinore'])
  const fire = card('wulin-13')
  if (trigger === '查看') {
    state.players.p1.deck = [fire, ...Array.from({ length: 5 }, (_, index) => card('avalon-8', 'view-' + index))]
    state = choose(useSkill(state))
  } else if (trigger === '弃置') {
    state.players.p1.hand = [fire]
    resolve(state, catalog, [event('DISCARD', 'p1', fire.id, [fire.id], { card: fire, fromHand: true })])
  } else {
    state.players.p1.deck = [fire]
    resolve(state, catalog, [event('DRAW', 'p1')])
  }
  const buffs = state.players.p1.units.map(unit => [unit.temporaryAttackModifier, unit.temporaryHealthModifier])
  expect(buffs.filter(([attack, health]) => attack || health)).toEqual([[1, 1]])
  expect(state.players.p2.units.every(unit => !unit.temporaryAttackModifier && !unit.temporaryHealthModifier)).toBe(true)
})

it('摩根受到伤害时插件不衰减，阵亡后保留原耐久转给队友', () => {
  let state = match(['wulin-morgan'])
  const [morgan, recipient, third] = state.players.p1.units
  state = play(state, 'wulin-14', morgan.id)
  state = play(state, 'wulin-4', third.id)
  hit(state, 2, morgan.id)
  expect(state.players.p1.units[0].plugin?.durability).toBe(5)
  hit(state, 5, morgan.id)
  expect(state.players.p1.units[0].plugin).toBeUndefined()
  expect(state.players.p1.units.find(item => item.id === recipient.id)?.plugin?.durability).toBe(5)
})

it.each(['wear', 'death', 'replace'] as const)('插件经 %s 摧毁后先移出桌面，再置入弃牌堆', reason => {
  let state = match()
  const [unit] = state.players.p1.units
  state = play(state, 'wulin-14', unit.id)
  const plugin = state.players.p1.units[0].plugin!.card
  if (reason === 'replace') state = play(state, 'wulin-4', unit.id)
  else resolve(state, catalog, [reason === 'death'
    ? event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })
    : event('PLUGIN_DECAY', 'p1', unit.id, [unit.id], { amount: 5, pluginId: plugin.id })])
  const wearer = state.players.p1.units[0]
  expect(wearer.plugin?.card.definitionId).toBe(reason === 'replace' ? 'wulin-4' : undefined)
  const broken = state.history.filter(item => item.type === 'PLUGIN_DESTROY' && item.result?.cardId === plugin.id)
  expect(broken).toHaveLength(1)
  expect(broken[0].result?.destination).toBe('resolution')
  expect(broken[0].handledTriggers).toContainEqual(expect.objectContaining({ stage: 'post', sourceId: plugin.id }))
  expect(state.history.find(item => item.parentId === broken[0].id)).toMatchObject({
    type: 'DISCARD_INSERT', result: { cardId: plugin.id, destination: 'discard' },
  })
  expect(state.players.p1.discard.filter(item => item.id === plugin.id)).toEqual([plugin])
  expect(state.players.p1.destroyed).not.toContainEqual(plugin)
})

it('衍生的场上牌先在摧毁后入堆，再走独立销毁事件', () => {
  const state = match()
  const image = { ...card('classic-09', 'copied-image'), derived: true }
  state.players.p1.image = { card: image, durability: 1 }
  resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', image.id, [image.id])])
  const broken = state.history.find(item => item.type === 'IMAGE_DESTROY')!
  const discarded = state.history.find(item => item.type === 'DISCARD_INSERT' && item.parentId === broken.id)!
  expect(state.history.find(item => item.type === 'CARD_DESTROY' && item.parentId === discarded.id)).toBeDefined()
  expect(state.players.p1.discard).not.toContainEqual(image)
  expect(state.players.p1.destroyed).toContainEqual(image)
})

it('小瑶进阶后沿用同一件插件，包括耐久和本回合的使用记录', () => {
  let state = match(['classic-duoluolisi'])
  const [unit] = state.players.p1.units
  state = play(state, 'wulin-17', unit.id)
  const wearer = state.players.p1.units[0]
  wearer.marks!.count = 1
  const plugin = wearer.plugin!
  plugin.durability = 4
  plugin.guardUses = { turn: state.turn, count: 2 }
  const opponent = state.players.p2.units[0]
  opponent.status = 'NOT_DEPLOYED'
  resolve(state, catalog, [event('ATTACK', 'p1', wearer.id)])
  const replacement = state.players.p1.units[0]
  expect(replacement.definitionId).toBe('classic-duoluolisi-lucky')
  expect(replacement.plugin).toBe(plugin)
  expect(replacement.plugin).toMatchObject({ durability: 4, maxDurability: 6, guardUses: { count: 2 } })
  hit(state, 1, replacement.id)
  expect(plugin.durability).toBe(3)
})

it.each([
  ['wulin-11', 0, false], ['wulin-11', 1, false],
  ['wulin-11.1', 0, true], ['wulin-11.1', 1, true],
] as const)('小瑶用 %s 从 %s 枚印记进阶，核对装备与下一次攻击', (definitionId, marks, upgraded) => {
  const initial = match(['classic-duoluolisi'])
  const [unit] = initial.players.p1.units
  const state = play(initial, definitionId, unit.id)
  const player = state.players.p1
  player.units[0].marks!.count = marks
  const plugin = player.units[0].plugin!
  plugin.durability = 4
  state.players.p2.units[0].status = 'NOT_DEPLOYED'
  const attack = () => resolve(state, catalog, [event('ATTACK', 'p1', unit.id)])

  attack()
  expect(player.units[0]).toMatchObject({ definitionId: 'classic-duoluolisi-lucky', marks: { count: 0 } })
  expect(player.units[0].plugin).toBe(upgraded ? plugin : undefined)

  attack()
  expect(player.units[0]).toMatchObject({ definitionId: 'classic-duoluolisi-lucky', marks: { count: upgraded ? 2 : 1 } })
  if (upgraded) expect(player.units[0].plugin).toMatchObject({ durability: 4, maxDurability: 6 })
})

it('次元召唤替换随从时保留强化插件和当前耐久，即使新随从尚未入场', () => {
  let state = match()
  const id = state.players.p1.units[0].id
  state = play(state, 'wulin-14.1', id)
  const plugin = state.players.p1.units[0].plugin!
  plugin.durability = 2
  for (const opponent of state.players.p2.units) opponent.status = 'NOT_DEPLOYED'
  const next = choose(play(state, 'classic-18', id))
  const replacement = next.players.p1.units[0]
  expect(replacement.status).toBe('NOT_DEPLOYED')
  expect(replacement.plugin).toEqual(plugin)
  expect(next.players.p1.destroyed.some(item => item.id === plugin.card.id)).toBe(false)
})

it.each([true, false])('繁琐变身只保留自己的插件（变身前有插件 %s）', equipped => {
  let state = match(['classic-fansuo'])
  const [researcher, original] = state.players.p1.units
  if (equipped) state = play(state, 'wulin-14', researcher.id)
  state = play(state, 'wulin-4', original.id)
  state.players.p1.units[0].marks!.count = 40
  const [own, source] = state.players.p1.units.map(item => item.plugin)
  resolve(state, catalog, [event('TURN_START', 'p1')])
  const next = choose(state, original.id)
  expect(next.players.p1.units[0]).toMatchObject({ definitionId: original.definitionId })
  expect(next.players.p1.units[0].plugin).toEqual(own)
  expect(next.players.p1.units[1].plugin).toEqual(source)
})

it('锻刀匠保留卡牌身份和大刀耐久，清除插件的衍生标记', () => {
  let state = match(['wulin-smith'])
  const bearer = state.players.p1.units[1].id
  const blade = card('wulin-7.1', 'generated-card-blade')
  const staff = card('wulin-14', 'original-staff')
  state.players.p1.hand = [{ ...blade, derived: true, pluginDurability: 5 }, { ...staff, phantom: true }]
  state = useSkill(state)
  expect(state.players.p1.hand[0]).toMatchObject({ id: blade.id, definitionId: 'wulin-7.2', pluginDurability: 5 })
  expect(state.players.p1.hand[1]).toMatchObject({ id: staff.id, definitionId: 'wulin-14.1', phantom: true })
  expect(state.players.p1.hand.every(item => !isDerivedCard(item))).toBe(true)
  state = action(state, { type: 'PLAY_CARD', cardId: blade.id, targetId: bearer })
  const target = state.players.p1.units[1]
  const original = target.currentHealth
  const maximum = maxHealthOf(target)
  hit(state, 2, bearer)
  expect(target.plugin?.durability).toBe(3)
  expect(maxHealthOf(target)).toBe(maximum - 2)
  expect(target.currentHealth).toBe(Math.min(original, maximum - 2))
  expect(currentAttack(state, state.players.p1, target, catalog)).toBe(target.baseAttack + target.permanentAttackModifier + target.temporaryAttackModifier + 3)
  expect(state.history.findLast(item => item.type === 'RECEIVE_DAMAGE')?.settledValue ?? 0).toBe(0)
  state = play(state, 'wulin-2', bearer)
  expect(state.players.p1.discard).toContainEqual({ ...blade, definitionId: 'wulin-7.2', derived: false, pluginDurability: 5 })
})

it('修炼按计入卡牌伤害增益后的伤害基数治疗两倍，并向目标牌堆置入一张牌', () => {
  let state = match()
  const target = state.players.p1.units[0]
  target.baseMaxHealth = 20
  target.currentHealth = 10
  state.players.p1.cardDamageBonus = 1
  state = play(state, 'wulin-10', target.id)
  expect(state.players.p1.units[0].currentHealth).toBe(12)
  expect(state.players.p1.deck.filter(item => item.definitionId === 'wulin-10')).toHaveLength(1)
})

it('修炼击杀目标后仍向其所属牌手的牌堆置入一张牌', () => {
  const state = match([], ['wulin-morgan'])
  const target = state.players.p2.units[0]
  target.currentHealth = 1
  const next = play(state, 'wulin-10', target.id)
  expect(next.players.p2.units[0]).toMatchObject({ status: 'DORMANT', currentHealth: 0 })
  expect(next.players.p2.deck.filter(item => item.definitionId === 'wulin-10')).toHaveLength(1)
  expect(next.players.p1.deck.some(item => item.definitionId === 'wulin-10')).toBe(false)
})

it('武德充沛拦截插件，转移原卡且不装备', () => {
  let state = match()
  state.players.p2.ciphers = [card('wulin-15')]
  state = play(state, 'wulin-14', state.players.p1.units[0].id)
  expect(state.players.p1.units[0].plugin).toBeUndefined()
  expect(state.players.p2.hand[0]?.definitionId).toBe('wulin-14')
  expect(wulinPluginProgress(state, catalog, 'p1').used).toBe(0)
  expect(wulinPluginProgress(state, catalog, 'p2').used).toBe(0)
})

it('附骨之疽非本回合首牌时结束回合且只回到牌堆一次', () => {
  let state = match()
  state = play(state, 'avalon-8')
  state = play(state, 'avalon-14.1')
  expect(state.active).toBe('p2')
  expect(state.players.p1.deck.filter(item => item.definitionId === 'avalon-14.1')).toHaveLength(1)
  expect(state.players.p1.discard.some(item => item.definitionId === 'avalon-14.1')).toBe(false)
})

it('死兆等到敌方回合结束才摧毁随从', () => {
  let state = match()
  const enemy = state.players.p2.units[0].id
  state = play(state, 'avalon-1', enemy)
  expect(state.players.p2.units[0].status).toBe('ALIVE')
  state = action(state, { type: 'END_TURN' })
  expect(state.players.p2.units[0].status).toBe('ALIVE')
  state = action(state, { type: 'END_TURN' })
  expect(state.players.p2.units[0].status).toBe('DORMANT')
})

it('大千世界之歌只在塔利埃辛存活时替换空牌堆抽牌', () => {
  const state = match(['avalon-taliesin'])
  const bard = state.players.p1.units[0]
  state.players.p1.deck = []
  state.players.p1.avalonWorlds = true
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(state.phase).toBe('action')
  expect(['avalon', 'knights']).toContain(catalog.cards[state.players.p1.hand[0].definitionId].pack)
  bard.status = 'DORMANT'
  bard.sleep = 3
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(state.winner).toBe('p2')
})

it('锻刀以销毁数量定制大刀耐久，瀑布修行连续执行三轮', () => {
  let state = match()
  state.players.p1.deck = ['wulin-7', 'wulin-7', 'wulin-7', 'avalon-1', 'avalon-2'].map((id, i) => card(id, 'test-deck-' + i))
  state = play(state, 'wulin-7')
  expect(state.pendingChoice?.options).toMatchObject([
    { id: 'copies', artwork: 'wulin/7.option1' },
    { id: 'blade', artwork: 'wulin/7.option2' },
  ])
  state = choose(state, 'blade')
  expect(state.players.p1.hand[0]).toMatchObject({ definitionId: 'wulin-7.1', pluginDurability: 3 })
  expect(state.players.p1.destroyed.filter(item => item.definitionId === 'wulin-7')).toHaveLength(3)
  state = play(state, 'wulin-1')
  for (let count = 0; count < 3; count++) state = choose(state)
  expect(state.pendingChoice).toBeUndefined()
  expect(state.players.p1.deck.slice(-3).every(item => item.phantom && isDerivedCard(item))).toBe(true)
})

it('牌堆没有锻刀时只展示第一项卡绘', () => {
  const state = match()
  state.players.p1.deck = [card('avalon-1')]
  expect(play(state, 'wulin-7').pendingChoice?.options).toMatchObject([
    { id: 'copies', artwork: 'wulin/7.option1' },
  ])
})

it('杀手锏按描述顺序展示移出和替换两张选项图', () => {
  const state = play(match(), 'wulin-5')
  expect(state.pendingChoice?.options).toMatchObject([
    { id: 'remove', artwork: 'wulin/5.option1' },
    { id: 'exchange', artwork: 'wulin/5.option2' },
  ])
})

it('死穴能在己方回合发动，并让对手选择一项可执行的代价', () => {
  let state = match()
  state.players.p1.ciphers = [card('wulin-9')]
  state.players.p1.image = { card: card('wulin-8'), durability: 1 }
  state.players.p2.energy = state.players.p2.energyCap = 6
  resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', 'wulin-8', ['wulin-8'])])
  expect(state.pendingChoice?.owner).toBe('p2')
  expect(state.pendingChoice?.options).toMatchObject([
    { id: 'energy', artwork: 'wulin/9.option1' },
    { id: 'units', artwork: 'wulin/9.option3' },
    { id: 'surrender', artwork: 'wulin/9.option4' },
  ])
  const conceded = choose(state, 'surrender')
  expect(conceded.winner).toBe('p1')
  expect(eligibleMatchGold(conceded)).toBe(true)
  state = choose(state, 'energy')
  expect(state.players.p2.energy).toBe(2)
  expect(state.players.p2.energyCap).toBe(2)
})

it('武术秘籍使技能重复一次，普通版在重复完成后销毁', () => {
  let state = match(['wulin-kamiizumi'])
  const unitId = state.players.p1.units[0].id
  const enemy = state.players.p2.units[0]
  enemy.prudent = false
  enemy.baseAttack = 0
  enemy.baseMaxHealth = enemy.currentHealth = 50
  state.players.p1.units[0].plugin = { card: card('wulin-11'), durability: 6, maxDurability: 6 }
  state.players.p1.units[0].marks!.count = 6
  state = useSkill(state)
  const skills = state.history.filter(item => item.type === 'SKILL_EFFECT' && item.sourceId === unitId)
  expect(skills.filter(item => item.status === 'resolved').map(item => [item.payload.replay ?? false, item.pendingValue])).toEqual([
    [false, 2], [true, 1],
  ])
  expect(state.history.filter(item => item.type === 'ATTACK' && item.sourceId === unitId)).toHaveLength(2)
  expect(state.players.p1.units[0].plugin).toBeUndefined()
})

it('护心铠阻止换位，强化版只在掷骰成功时扣次数', () => {
  const state = match(['wulin-pietro'])
  const player = state.players.p1
  const [unit] = player.units
  const equip = (id: string) => { unit.plugin = { card: card(id), durability: 6, maxDurability: 6 } }
  equip('wulin-17')
  expect(validate(state, catalog, { type: 'SWAP', lane: 'left' }).ok).toBe(false)
  player.diceWeights = [1, 0, 0, 0, 0, 0]
  hit(state, 1, unit.id)
  expect(unit.plugin?.guardUses?.count).toBe(1)
  equip('wulin-17.1')
  expect(validate(state, catalog, { type: 'SWAP', lane: 'left' }).ok).toBe(true)
  hit(state, 1, unit.id)
  expect(unit.plugin?.guardUses?.count).toBe(0)
  player.diceWeights = [0, 0, 0, 1, 0, 0]
  hit(state, 1, unit.id)
  expect(unit.block).toBe(true)
  expect(unit.plugin?.guardUses?.count).toBe(1)
})

it('暗箭抽到后释放并补抽，当前回合结束时重新进牌堆', () => {
  let state = match()
  state.players.p1.deck = [card('wulin-20', 'dart'), card('avalon-8', 'follow-up')]
  state.players.p2.units[1].currentHealth = 2
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(state.players.p2.units[1].currentHealth).toBe(1)
  expect(state.players.p1.hand.map(item => item.id)).toEqual(['follow-up'])
  state = action(state, { type: 'END_TURN' })
  expect(state.players.p1.deck.map(item => item.definitionId)).toEqual(['wulin-20'])
})
