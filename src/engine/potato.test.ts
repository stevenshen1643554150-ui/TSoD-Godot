import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, sampleDeck, waitingForBattle } from '../data/collection'
import { attackTargets } from './actions'
import { currentAttack } from './auras'
import { act, createMatch, event, resolve } from './game'
import { attackOf, handLimitOf, maxHealthOf, type Action, type Card, type GameState, type Unit } from './model'
import type { PlayerId } from './events'

const id = (value: string | number) => 'potato-' + value
const card = (value: string | number, instance?: string): Card => ({
  id: instance ?? id(value), definitionId: typeof value === 'string' ? value : id(value),
})
function match(...tags: string[]) {
  const units = [...tags.map(id), ...sampleDeck.units].slice(0, 3)
  const state = createMatch(catalog, { p1: { units, cards: sampleDeck.cards }, p2: sampleDeck }, 81)
  state.history = []
  for (const player of Object.values(state.players)) {
    player.energy = 100
    player.hand = []
  }
  return state
}
function perform(state: GameState, action: Action, pauseForHandoff = false) {
  const result = act(state, catalog, action, undefined, undefined, { pauseForHandoff })
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, number: number, targetId?: string) {
  const current = card(number, id(number) + '-' + state.history.length)
  state.players[state.active].hand.push(current)
  return perform(state, { type: 'PLAY_CARD', cardId: current.id, targetId })
}
function hit(state: GameState, target: string, amount: number, source: PlayerId = 'p2') {
  resolve(state, catalog, [event('RECEIVE_DAMAGE', source, source, [target], { amount, damageSource: 'CARD_DAMAGE' })])
}
function alive(unit: Unit, health = unit.baseMaxHealth, attack = unit.baseAttack) {
  Object.assign(unit, { status: 'ALIVE', currentHealth: health, baseAttack: attack })
  return unit.id
}
function setupImage(state: GameState, player: PlayerId, number: number, durability = 3) {
  state.players[player].image = { card: card(number, player + '-image'), durability }
  return state.players[player].image!.card.id
}
function enemyUnit(state: GameState, slot = 2, health = 7, attack = 1) {
  const enemy = state.players.p2.units[slot]
  enemy.definitionId = 'classic-as'
  alive(enemy, health, attack)
  return enemy
}

it('十三名随从及18张普通牌可参与正式构筑，火药为衍生牌', () => {
  const entries = collection.filter(item => item.pack === 'potato')
  expect(entries.filter(item => item.playable && item.kind === 'unit')).toHaveLength(13)
  expect(entries.filter(item => item.playable && item.kind !== 'unit')).toHaveLength(18)
  expect(waitingForBattle({ ...sampleDeck, cards: ['potato-14', 'potato-1'] })).toEqual([])
  expect(catalog.cards['potato-20'].derivedOnly).toBe(true)
})

it('送葬者自己入场时获得攻击力，后续己方入场按更新后的攻击力增益', () => {
  const state = match('songzangzhe')
  const [undertaker, ally] = state.players.p1.units
  state.players.p1.energy = 7
  const entered = perform(state, { type: 'ENTER', unitId: undertaker.id, lane: undertaker.lane })
  expect(entered.players.p1.units[0]).toMatchObject({ status: 'ALIVE', baseAttack: 2, temporaryAttackModifier: 2 })
  const reinforced = perform(entered, { type: 'ENTER', unitId: ally.id, lane: ally.lane })
  expect(reinforced.players.p1.units[1].temporaryAttackModifier).toBe(4)
})

it.each(['gods-5', 'classic-15'])('送葬者响应 %s 的直接唤醒，在旧增益清除后按自身攻击强化', definitionId => {
  const state = match('songzangzhe')
  const [undertaker, ally] = state.players.p1.units
  alive(undertaker)
  undertaker.temporaryAttackModifier = 3
  Object.assign(ally, { status: 'DORMANT', sleep: 2, currentHealth: 0, temporaryAttackModifier: 5 })
  state.players.p1.hand.push({ id: 'wake-card', definitionId })
  const result = perform(state, { type: 'PLAY_CARD', cardId: 'wake-card', targetId: ally.id })
  expect(result.players.p1.units[1]).toMatchObject({ status: 'ALIVE', sleep: 0, temporaryAttackModifier: 5 })
  const wake = result.history.find(item => item.type === 'WAKE')!
  expect(wake.result?.remainingSleep).toBe(2)
  expect(wake.handledTriggers).toContainEqual(expect.objectContaining({ stage: 'when', sourceId: undertaker.id }))
  expect(result.history.find(item => item.parentId === wake.id && item.type === 'SKILL_EFFECT')?.targets).toEqual([ally.id])
  expect(result.history.some(item => item.type === 'REMOVE_SLEEP')).toBe(false)
})

it('送葬者自身休眠时可随付费提前唤醒发动，不能响应其他己方随从的唤醒', () => {
  const state = match('songzangzhe')
  const [undertaker, ally] = state.players.p1.units
  for (const unit of [undertaker, ally]) Object.assign(unit, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  resolve(state, catalog, [event('WAKE', 'p1', ally.id, [ally.id], { forced: true })])
  expect(ally.temporaryAttackModifier).toBe(0)
  const next = perform(state, { type: 'ENTER', unitId: undertaker.id, lane: undertaker.lane })
  expect(next.players.p1.units[0]).toMatchObject({ status: 'ALIVE', baseAttack: 2, currentHealth: 7, temporaryAttackModifier: 2 })
  expect(next.players.p1.burden.ENTER).toBe(1)
  const wake = next.history.find(item => item.type === 'WAKE' && item.sourceId === undertaker.id)!
  expect(wake.result?.remainingSleep).toBe(1)
  expect(wake.handledTriggers).toContainEqual(expect.objectContaining({ stage: 'when', sourceId: undertaker.id }))
})

it.each(['turn-start', 'yuepunk-1', 'constellations-15'])('送葬者不会响应 %s 减至零的唤醒', cause => {
  const state = match('songzangzhe')
  const [undertaker, ally] = state.players.p1.units
  alive(undertaker)
  Object.assign(ally, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  let next = state
  if (cause === 'turn-start') resolve(next, catalog, [event('TURN_START', 'p1')])
  else {
    state.players.p1.hand.push({ id: 'reduce-sleep', definitionId: cause })
    next = perform(state, { type: 'PLAY_CARD', cardId: 'reduce-sleep' })
  }
  expect(next.players.p1.units[1]).toMatchObject({ status: 'ALIVE', sleep: 0, temporaryAttackModifier: 0 })
  expect(next.history.find(item => item.type === 'WAKE')?.result?.remainingSleep).toBe(0)
  expect(next.history.some(item => item.type === 'SKILL_EFFECT' && item.sourceId === undertaker.id)).toBe(false)
})

it('敌方随从直接唤醒与沉默中的送葬者都无法获得送葬者增益', () => {
  const state = match('songzangzhe')
  const [undertaker, ally] = state.players.p1.units
  alive(undertaker)
  const rival = state.players.p2.units[0]
  Object.assign(rival, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  resolve(state, catalog, [event('WAKE', 'p2', rival.id, [rival.id], { forced: true })])
  expect(rival.temporaryAttackModifier).toBe(0)
  undertaker.silencedUntil = 'p2'
  Object.assign(ally, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  resolve(state, catalog, [event('WAKE', 'p1', ally.id, [ally.id], { forced: true })])
  expect(ally.temporaryAttackModifier).toBe(0)
  expect(state.history.some(item => item.type === 'SKILL_EFFECT' && item.sourceId === undertaker.id)).toBe(false)
})

it('风行者使己方随从的阵亡技能重复一次，不重复阵亡本身', () => {
  const state = match('fengxingzhe', 'xieyunjuan')
  const [wind, cloud] = state.players.p1.units
  alive(wind)
  hit(state, alive(cloud), 8)
  expect(attackOf(wind)).toBe(10)
  expect(maxHealthOf(wind)).toBe(14)
  expect(state.history.filter(item => item.type === 'DEATH' && item.sourceId === cloud.id)).toHaveLength(1)
  expect(state.history.find(item => item.type === 'SKILL_RECORD')?.sourceId).toBe(wind.id)
})

it('冰封雷塞的重击需要实际攻击伤害，格挡不眩晕，反伤不造成重击', () => {
  const state = match('bingfengleisai')
  const own = alive(state.players.p1.units[0])
  const defender = enemyUnit(state, 0, 20)
  defender.block = true
  const attack = event('ATTACK', 'p1', own, [defender.id])
  resolve(state, catalog, [attack])
  expect(defender.stun).toBe(0)
  resolve(state, catalog, [attack])
  expect(defender.stun).toBe(3)
  expect(state.history.filter(item => item.type === 'ADD_STUN')).toHaveLength(1)
})

it('元素使将用过的音轨复制到牌堆底，每回合限一次', () => {
  const state = match('yuansushi')
  alive(state.players.p1.units[0])
  const next = play(play(state, 4), 4)
  expect(next.players.p1.deck.at(-1)).toMatchObject({ definitionId: 'potato-4', derived: true })
  expect(next.players.p1.deck.filter(card => card.definitionId === 'potato-4')).toHaveLength(1)
  expect(next.players.p1.units[0].triggerUses?.[0]).toBe(1)
})

it('邪魂叁按手牌边缘指定敌方左右侧，永久减手牌上限且销毁溢出', () => {
  const state = match('xiehunsan')
  const player = state.players.p1
  alive(player.units[0], 20)
  const enemy = enemyUnit(state, 0)
  const leftmost = card(4)
  player.hand = [leftmost, ...Array.from({ length: 5 }, (_, index) => card('classic-02', 'extra-' + index))]
  player.handLimit = 5
  const next = perform(state, { type: 'PLAY_CARD', cardId: leftmost.id })
  expect(next.history.find(item => item.type === 'ATTACK')?.targets).toEqual([enemy.id])
  expect(handLimitOf(next.players.p1)).toBe(4)
  expect(next.players.p1.hand).toHaveLength(4)
  expect(next.players.p1.destroyed).toHaveLength(1)
  expect(next.players.p1.discard.some(item => item.id === leftmost.id)).toBe(true)
})

it('邪魂叁在唯一手牌同时占两侧时，先攻击敌方左位再攻击右位', () => {
  const state = match('xiehunsan')
  alive(state.players.p1.units[0], 20)
  const left = enemyUnit(state, 0)
  const right = enemyUnit(state, 2)
  state.players.p1.handLimit = 2
  const next = play(state, 4)
  expect(next.history.filter(item => item.type === 'ATTACK').map(item => item.targets[0])).toEqual([left.id, right.id])
  expect(handLimitOf(next.players.p1)).toBe(1)
  expect(next.players.p1.units[0]).toMatchObject({ temporaryAttackModifier: 1, temporaryHealthModifier: 2 })
})

it('邪魂叁使用右边缘牌只攻击敌方右位，缺少右位目标时不结算技能二', () => {
  const state = match('xiehunsan')
  alive(state.players.p1.units[0])
  enemyUnit(state, 0)
  state.players.p1.hand = [card('classic-02', 'left'), card(4, 'right')]
  const action = { type: 'PLAY_CARD', cardId: 'right' } as const
  const missing = perform(state, action)
  expect(missing.history.some(event => event.type === 'ATTACK')).toBe(false)
  expect(handLimitOf(missing.players.p1)).toBe(7)
  const right = enemyUnit(state, 2)
  const next = perform(state, action)
  expect(next.history.find(event => event.type === 'ATTACK')?.targets).toEqual([right.id])
  expect(handLimitOf(next.players.p1)).toBe(6)
})

it('邪魂叁普通攻击也结算技能二，手牌上限为1时获得属性', () => {
  const state = match('xiehunsan')
  const unitId = alive(state.players.p1.units[0])
  expect(maxHealthOf(state.players.p1.units[0])).toBe(8)
  const action = { type: 'ATTACK', unitId } as const
  expect(handLimitOf(perform(state, action).players.p1)).toBe(6)
  state.players.p1.handLimit = 1
  const next = perform(state, action)
  expect(handLimitOf(next.players.p1)).toBe(1)
  expect(next.players.p1.units[0]).toMatchObject({ currentHealth: 10, temporaryAttackModifier: 1, temporaryHealthModifier: 2 })
})

it('迈德战士只在牌手已处于20生命或以下时免除伤害，沉默后失效', () => {
  const state = match('maidezhanshi')
  const player = state.players.p1
  alive(player.units[0])
  player.health = 21
  hit(state, 'p1', 3)
  expect(player.health).toBe(18)
  hit(state, 'p1', 3)
  expect(player.health).toBe(18)
  player.units[0].silencedThroughTurn = state.turn
  hit(state, 'p1', 3)
  expect(player.health).toBe(15)
})

it('火焰行者在己方回合结束、唤醒、阵亡后三次造成全场伤害，排除自身', () => {
  const state = match('huoyanxingzhe')
  const player = state.players.p1
  const fire = player.units[0]
  alive(fire)
  const ally = player.units[1]
  alive(ally, 10)
  resolve(state, catalog, [event('TURN_END', 'p1')])
  expect(fire.currentHealth).toBe(6)
  expect(ally.currentHealth).toBe(9)
  hit(state, fire.id, 9)
  expect(ally.currentHealth).toBe(8)
  resolve(state, catalog, [event('WAKE', 'p1', fire.id, [fire.id], { forced: true })])
  expect(ally.currentHealth).toBe(7)
  expect(state.players.p2.health).toBe(37)
  expect(player.health).toBe(37)
})

it.each(['p1', 'p2'] as const)('火焰行者按当前槽位逐路结算伤害及阵亡，最后结算双方牌手（%s 的回合）', active => {
  const state = match('huoyanxingzhe')
  if (active === 'p2') {
    state.players.p1.units[0].definitionId = state.players.p2.units[0].definitionId
    state.players.p2.units[0].definitionId = id('huoyanxingzhe')
  }
  state.active = active
  const inside = state.players[active]
  const outside = state.players[active === 'p1' ? 'p2' : 'p1']
  for (const player of [inside, outside]) {
    for (const unit of player.units) alive(unit)
    const [middle, left, right] = player.units
    middle.lane = 'middle'
    left.lane = 'left'
    player.slots = { left: left.id, middle: middle.id, right: right.id }
  }
  outside.units[1].currentHealth = 1
  const next = perform(state, { type: 'END_TURN' }, true)
  const order = [outside.slots.left, inside.slots.left, outside.slots.middle,
    outside.slots.right, inside.slots.right, outside.id, inside.id]
  const damage = next.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.sourceId === inside.slots.middle)
  expect(damage.map(item => item.targets[0])).toEqual(order)
  const death = next.history.find(item => item.type === 'DEATH' && item.targets[0] === outside.slots.left)!
  const end = (eventId: number) => next.eventTrace.findIndex(item => item.kind === 'resolved' && item.eventId === eventId)
  expect(end(death.id)).toBeGreaterThan(-1)
  expect(end(death.id)).toBeLessThan(next.eventTrace.findIndex(item => item.eventId === damage[1].id))
})

it.each(['p1', 'p2'] as const)('%s 的土豆亲王在本回合攻击后强化左邻，左邻缺席时强化自己', playerId => {
  const deck = { ...sampleDeck, units: ['potato-fengxingzhe', 'potato-tudouqinwang', 'classic-as'] }
  const state = createMatch(catalog, { p1: deck, p2: deck }, 81)
  state.active = playerId
  const [left, middle, right] = state.players[playerId].units
  alive(left)
  alive(middle)
  alive(right)
  middle.lastAttackTurn = state.turn
  resolve(state, catalog, [event('TURN_END', playerId)])
  expect(left.taunt).toBe(true)
  expect(attackOf(left)).toBe(3)
  expect(attackOf(middle)).toBe(2)
  expect(right.taunt).toBeFalsy()
  state.turn++
  middle.lastAttackTurn = state.turn
  left.status = 'DORMANT'
  resolve(state, catalog, [event('TURN_END', playerId)])
  expect(attackOf(middle)).toBe(4)
})

it('塔梅拉第四次成功抽牌后清除印记、伤害敌方并令其抽牌', () => {
  const state = match('tameila')
  const tamela = state.players.p1.units[0]
  alive(tamela)
  tamela.marks!.count = 3
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(tamela.marks!.count).toBe(0)
  expect(state.players.p2.health).toBe(36)
  expect(state.players.p2.hand).toHaveLength(1)
})

it('酷蕾帕只为卡牌伤害加2，火药伤害也读取持有者的光环', () => {
  const state = match('kuleipa')
  alive(state.players.p1.units[0])
  state.players.p1.deck.unshift(card(20))
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(state.players.p1.health).toBe(35)
  expect(state.players.p2.health).toBe(40)
})

it('潜行爆徒在有其他存活随从时回避，其他随从退场和阵亡各塞一张火药', () => {
  const state = match('qianxingbaotu')
  const [rogue, ally, third] = state.players.p1.units
  alive(rogue)
  alive(ally)
  const enemy = enemyUnit(state, 0)
  expect(attackTargets(state, 'p2', enemy, catalog)).toEqual([{ playerId: 'p1' }])
  resolve(state, catalog, [event('LEAVE', 'p1', ally.id, [ally.id])])
  expect(attackTargets(state, 'p2', enemy, catalog)).toEqual([{ playerId: 'p1', unitId: rogue.id }])
  hit(state, alive(third), 10)
  expect(state.players.p2.deck.filter(card => card.definitionId === 'potato-20')).toHaveLength(2)
})

it('黑杰克每回合一次，在攻击后先弃牌再按当前攻击力伤害敌方牌手', () => {
  const state = match('heijieke')
  const jack = state.players.p1.units[0]
  alive(jack, 20)
  const enemy = enemyUnit(state, 0, 20)
  const top = state.players.p1.deck[0]
  const attack = event('ATTACK', 'p1', jack.id, [enemy.id])
  resolve(state, catalog, [attack, attack])
  expect(state.players.p1.discard).toEqual([top])
  expect(state.players.p2.health).toBe(36)
  const events = state.history.filter(item => ['DISCARD', 'RECEIVE_DAMAGE'].includes(item.type))
  expect(events.find(item => item.type === 'DISCARD')!.sequence)
    .toBeLessThan(events.find(item => item.targets[0] === 'p2')!.sequence)
})

it('土豆战争按实际费用检查4点门槛，场上随从可攻击同阵营随从', () => {
  const state = match()
  const [first, second] = state.players.p1.units
  alive(first, 20, 2)
  alive(second, 20, 2)
  expect(play(state, 1).history.filter(item => item.type === 'ATTACK')).toHaveLength(0)
  state.players.p1.burden.PLAY_CARD = 2
  const next = play(state, 1)
  const attacks = next.history.filter(item => item.type === 'ATTACK')
  expect(attacks.map(item => item.sourceId).sort()).toEqual([first.id, second.id].sort())
  expect(attacks.every(item => item.targets[0] !== item.sourceId && item.status === 'resolved')).toBe(true)
})

it('济世折冰木在摧毁后的效果中回收原弃牌堆顶，事后才将自身置入弃牌堆', () => {
  const state = match()
  const [second, top] = [card('classic-02', 'second'), card('classic-04', 'top')]
  const player = state.players.p1
  player.discard = [second, top]
  const image = setupImage(state, 'p1', 2, 1)
  resolve(state, catalog, [event('IMAGE_DECAY', 'p1', image, [image])])
  expect(player.image).toBeNull()
  expect(player.deck).toContainEqual(top)
  expect(player.hand).toContainEqual(second)
  expect(player.discard).toEqual([card('potato-2', image)])
  const reclaim = state.history.find(item => item.type === 'HAND_INSERT' && item.result?.cardId === second.id)
  const discard = state.history.find(item => item.type === 'DISCARD_INSERT' && item.result?.cardId === image)
  expect(reclaim!.sequence).toBeLessThan(discard!.sequence)
})

it('盾击给选定随从格挡，随后强制攻击其对位目标', () => {
  const state = match()
  const ours = state.players.p1.units[0]
  const enemy = enemyUnit(state, 0, 20, 3)
  const next = play(state, 3, alive(ours, 10))
  expect(next.players.p1.units[0].currentHealth).toBe(10)
  expect(next.players.p1.units[0].block).toBeUndefined()
  expect(next.players.p2.units[0].currentHealth).toBe(20 - ours.baseAttack)
  expect(next.history.find(item => item.type === 'ATTACK')?.targets[0]).toBe(enemy.id)
})

it('小心脚下把两张不同实例的衍生火药置入敌方牌堆', () => {
  const next = play(match(), 4)
  const powder = next.players.p2.deck.filter(card => card.definitionId === 'potato-20')
  expect(powder).toHaveLength(2)
  expect(new Set(powder.map(card => card.id)).size).toBe(2)
  expect(powder.every(card => card.derived)).toBe(true)
})

it('空投发放回收弃牌堆顶的三张原牌', () => {
  const state = match()
  const cards = Array.from({ length: 5 }, (_, index) => card('classic-02', 'discarded-' + index))
  state.players.p1.discard = [...cards]
  const player = play(state, 5).players.p1
  expect(player.discard.filter(card => card.id.startsWith('discarded-'))).toEqual(cards.slice(0, 2))
  expect(player.deck.filter(card => card.id.startsWith('discarded-'))).toEqual(expect.arrayContaining(cards.slice(2)))
})

it('资源传输移回除本牌外的手牌实例并触发等量真正抽牌', () => {
  const state = match()
  const existing = card('classic-02', 'returned')
  state.players.p1.hand = [existing]
  const next = play(state, 6)
  expect(next.players.p1.hand).toHaveLength(1)
  expect([...next.players.p1.hand, ...next.players.p1.deck]).toContainEqual(existing)
  expect(next.history.filter(item => item.type === 'DRAW')).toHaveLength(1)
})

it('声势浩荡动态提供2攻击，摧毁影像后恢复', () => {
  const state = play(match(), 7)
  const player = state.players.p1
  const unit = player.units[0]
  expect(currentAttack(state, player, unit, catalog)).toBe(unit.baseAttack + 2)
  const imageId = player.image!.card.id
  resolve(state, catalog, [event('IMAGE_DESTROY', 'p1', imageId, [imageId])])
  expect(currentAttack(state, player, unit, catalog)).toBe(unit.baseAttack)
})

it('背水一战击杀时拿回刚弃的原牌，没击杀则留在弃牌堆', () => {
  const state = match()
  const actor = state.players.p1.units[0]
  alive(actor, 20)
  enemyUnit(state, 0, 1)
  const top = state.players.p1.deck[0]
  const wins = play(structuredClone(state), 8, actor.id)
  expect(wins.players.p1.hand).toContainEqual(top)
  state.players.p2.units[0].currentHealth = 20
  const fails = play(state, 8, actor.id)
  expect(fails.players.p1.discard).toContainEqual(top)
  expect(fails.players.p1.hand).not.toContainEqual(top)
})

it('完成收割只会在最低生命的敌方随从中挑选，越过空位和玄惑', () => {
  const state = match()
  const selected = alive(state.players.p1.units[0], 20)
  enemyUnit(state, 2, 8).taunt = true
  const weakest = enemyUnit(state, 0, 3)
  const next = play(state, 9, selected)
  expect(next.history.find(item => item.type === 'ATTACK')?.targets[0]).toBe(weakest.id)
})

it('火种偷取敌方原堆顶、用衍生火种替代，空牌堆时落空', () => {
  const state = match()
  const top = state.players.p2.deck[0]
  const next = play(state, 10)
  expect(next.players.p1.hand).toContainEqual(top)
  expect(next.players.p2.deck[0]).toMatchObject({ definitionId: 'potato-10', derived: true })
  state.players.p2.deck = []
  expect(play(state, 10).players.p2.deck).toEqual([])
})

it('传送门等待双方各自下一回合，额外回合正常开始且同席不交接', () => {
  const state = play(match(), 11)
  const turn = (state: GameState) => perform(state, { type: 'END_TURN' })
  const current = turn(state)
  expect(current.active).toBe('p2')
  expect(current.players.p2.extraTurns).toBe(1)
  const repeat = perform(current, { type: 'END_TURN' }, true)
  expect(repeat.active).toBe('p2')
  expect(repeat.pendingTurnStart).toBeUndefined()
  const p1 = turn(repeat)
  expect(p1.active).toBe('p1')
  expect(p1.players.p1.extraTurns).toBe(1)
  const p1Repeat = turn(p1)
  expect(p1Repeat.active).toBe('p1')
  expect(p1Repeat.players.p1.extraTurns).toBe(0)
})

it('不断释放传送门可连续行动，停止补充后交给对手完整结算存下的额外回合', () => {
  const end = (state: GameState) => perform(state, { type: 'END_TURN' }, true)
  let state = end(play(match(), 11))
  expect(state.pendingTurnStart?.playerId).toBe('p2')
  state = perform(state, { type: 'BEGIN_TURN' })
  const repeats = 10
  for (let index = 0; index < repeats; index++) {
    expect(state.players.p2.extraTurns).toBe(1)
    state = play(state, 11)
    state = end(state)
    expect(state.active).toBe('p2')
    expect(state.pendingTurnStart).toBeUndefined()
  }
  expect(state.players.p1.pendingExtraTurns).toBe(repeats + 1)
  // One credit has already been earned from the previous Portal and is spent to start the last bonus turn.
  state = end(state)
  expect(state.active).toBe('p2')
  expect(state.players.p2.extraTurns).toBe(0)
  state = end(state)
  expect(state.pendingTurnStart?.playerId).toBe('p1')
  state = perform(state, { type: 'BEGIN_TURN' })
  expect(state.players.p1.extraTurns).toBe(repeats + 1)
  for (let remaining = repeats; remaining >= 0; remaining--) {
    // A full hand only destroys the draw, so it does not prevent a bonus turn.
    state = end(state)
    expect(state.active).toBe('p1')
    expect(state.players.p1.extraTurns).toBe(remaining)
    expect(state.pendingTurnStart).toBeUndefined()
  }
  state = end(state)
  expect(state.pendingTurnStart?.playerId).toBe('p2')
})

it('结·葬两张影像摧毁后从己方弃牌堆回收两张，然后抽牌', () => {
  const state = match()
  const self = setupImage(state, 'p1', 7)
  setupImage(state, 'p2', 7)
  const cards = [card('classic-04', 'first'), card('classic-02', 'last')]
  state.players.p1.discard = cards
  const top = state.players.p1.deck[0]
  const next = play(state, 12)
  expect(next.players.p1.image).toBeNull()
  expect(next.players.p2.image).toBeNull()
  expect(next.players.p1.hand).toEqual([card('potato-7', self), cards[1], top])
  expect(next.players.p1.discard).toContainEqual(cards[0])
})

it('守株待兔先受到卡牌伤害，再从己方牌堆直接布置两张不同密文', () => {
  const state = match()
  const first = card('constellations-1', 'cipher-one')
  const second = card('classic-13', 'cipher-two')
  state.players.p1.deck = [first, second]
  const next = play(state, 13)
  expect(next.players.p1.health).toBe(36)
  expect(next.players.p1.deck).toEqual([])
  expect(next.players.p1.ciphers).toEqual(expect.arrayContaining([first, second]))
  expect(next.history.find(item => item.type === 'RECEIVE_DAMAGE')!.sequence)
    .toBeLessThan(next.history.find(item => item.type === 'PLACE_CIPHER')!.sequence)
})

it('殉爆只移动敌方牌堆的火药到顶，保持各组相对顺序，并只跳过敌方下次回合开始的抽牌', () => {
  const state = match()
  const topPowder = { ...card(20, 'first-powder'), derived: true as const }
  const nextPowder = { ...card(20, 'second-powder'), derived: true as const }
  const elsewhere = card(20, 'hand-powder')
  const discarded = card(20, 'discard-powder')
  const ownPowder = card(20, 'own-powder')
  const first = card('classic-02', 'first-normal')
  const second = card('classic-04', 'second-normal')
  state.players.p1.deck = [ownPowder]
  state.players.p2.deck = [first, topPowder, second, nextPowder]
  state.players.p2.hand = [elsewhere]
  state.players.p2.discard = [discarded]
  const next = play(state, 14)
  const foe = next.players.p2
  expect(foe.deck).toEqual([topPowder, nextPowder, first, second])
  expect(foe.hand).toEqual([elsewhere])
  expect(foe.discard).toEqual([discarded])
  expect(next.players.p1.deck).toEqual([ownPowder])
  expect(next.players.p1.skipNextTurnDraw).toBeUndefined()
  expect(foe.skipNextTurnDraw).toBe(true)
  next.turn = 2
  resolve(next, catalog, [event('TURN_START', 'p2')])
  expect(foe.deck).toEqual([topPowder, nextPowder, first, second])
  expect(foe.skipNextTurnDraw).toBeUndefined()
  resolve(next, catalog, [event('DRAW', 'p2')])
  expect(foe.health).toBe(34)
  expect(foe.hand.at(-1)).toEqual(first)
  next.turn = 4
  resolve(next, catalog, [event('TURN_START', 'p2')])
  expect(foe.hand.at(-1)).toEqual(second)
})

it('殉爆没有火药时仍应用和百宝箱相同的一次性禁抽，空牌堆先免于抽牌失败', () => {
  const state = match()
  state.players.p2.deck = []
  const next = play(state, 14)
  expect(next.players.p2.skipNextTurnDraw).toBe(true)
  next.turn = 2
  resolve(next, catalog, [event('TURN_START', 'p2')])
  expect(next.players.p2.skipNextTurnDraw).toBeUndefined()
  expect(next.phase).toBe('action')
  next.turn = 4
  resolve(next, catalog, [event('TURN_START', 'p2')])
  expect(next.winner).toBe('p1')
})

it('通敌按回合外牌手先抽，再让当前牌手抽', () => {
  const state = play(match(), 15)
  expect(state.history.filter(item => item.type === 'DRAW').map(item => item.playerId)).toEqual(['p2', 'p1'])
})

it('黑暗祭祀让手牌获得幻影，使用时复制非幻影衍生牌，剩余幻影按原版在回合结束后销毁', () => {
  const state = match()
  const audio = card(4)
  const remaining = card('classic-02', 'remaining')
  state.players.p1.hand = [audio, remaining]
  const phantom = play(state, 16)
  expect(phantom.players.p1.hand.every(card => card.phantom)).toBe(true)
  const used = perform(phantom, { type: 'PLAY_CARD', cardId: audio.id })
  const clone = used.players.p1.hand.find(item => item.definitionId === audio.definitionId && item.id !== audio.id)
  expect(clone).toMatchObject({ derived: true })
  expect(clone?.phantom).toBeUndefined()
  resolve(used, catalog, [event('TURN_END', 'p1')])
  expect(used.players.p1.hand).toContainEqual(clone)
  expect(used.players.p1.destroyed.map(item => item.id)).toContain(remaining.id)
  expect(used.players.p1.discard.some(card => card.id === remaining.id)).toBe(false)
  const removal = used.history.filter(event => event.targets.includes(remaining.id))
  expect(removal.map(event => event.type)).toEqual(['CARD_DESTROY'])
})

it('反噬由敌方随从对自身和用牌者造成等于其当前攻击力的伤害', () => {
  const state = match()
  setupImage(state, 'p2', 7)
  const enemy = enemyUnit(state, 2, 10, 3)
  state.players.p1.cardDamageBonus = 3
  state.players.p2.cardDamageBonus = 2
  const next = play(state, 17, enemy.id)
  expect(next.players.p1.health).toBe(35)
  expect(next.players.p2.units[2].currentHealth).toBe(5)
  expect(next.history.filter(item => item.type === 'RECEIVE_DAMAGE').map(item => [item.sourceId, item.playerId, item.targets[0], item.settledValue]))
    .toEqual([[enemy.id, 'p2', enemy.id, 5], [enemy.id, 'p2', 'p1', 5]])
})

it.each([3, 10])('巫毒之咒跳过格挡，承受实际伤害后反映等量并移除插件（初始生命 %i）', health => {
  const state = match()
  const enemy = enemyUnit(state, 2, health)
  state.players.p2.cardDamageBonus = 5
  const next = play(state, 18, enemy.id)
  const wearer = next.players.p2.units[2]
  expect(wearer.plugin).toMatchObject({ durability: 1, card: { definitionId: 'potato-18' } })
  wearer.block = true
  hit(next, enemy.id, 3, 'p1')
  expect(next.players.p2.health).toBe(40)
  expect(wearer.plugin?.durability).toBe(1)
  hit(next, enemy.id, 4, 'p1')
  expect(next.players.p2.health).toBe(36)
  expect(wearer.plugin).toBeUndefined()
  expect(next.history.find(item => item.type === 'RECEIVE_DAMAGE' && item.targets[0] === 'p2')?.sourceId).toBe('p2')
  hit(next, enemy.id, 2, 'p1')
  expect(next.players.p2.health).toBe(36)
})

it('巫毒之咒可以装备己方随从，受伤后由己方牌手承受等量伤害', () => {
  const state = match()
  const ally = state.players.p1.units[0]
  ally.definitionId = 'classic-as'
  alive(ally, 7)
  const next = play(state, 18, ally.id)
  expect(next.players.p1.units[0].plugin?.card.definitionId).toBe('potato-18')
  hit(next, ally.id, 3)
  expect(next.players.p1.health).toBe(37)
  expect(next.players.p2.health).toBe(40)
  expect(next.players.p1.units[0].plugin).toBeUndefined()
})

it('简易火药先造成伤害，再销毁自己腾出手牌槽并继续补抽', () => {
  const state = match()
  const player = state.players.p1
  const first = { ...card(20, 'powder-1'), derived: true as const }
  const second = { ...card(20, 'powder-2'), derived: true as const }
  const hand = Array.from({ length: handLimitOf(player) - 1 }, (_, index) => card('classic-07', 'held-' + index))
  const top = player.deck[0]
  player.hand = [...hand]
  player.deck.unshift(first, second)
  resolve(state, catalog, [event('DRAW', 'p1')])
  const events = state.history.filter(item => ['DRAW', 'CARD_DESTROY', 'RECEIVE_DAMAGE'].includes(item.type))
  expect(events.map(item => item.type)).toEqual([
    'DRAW', 'RECEIVE_DAMAGE', 'CARD_DESTROY', 'DRAW', 'RECEIVE_DAMAGE', 'CARD_DESTROY', 'DRAW',
  ])
  expect(player.hand).toEqual([...hand, top])
  expect(player.destroyed).toEqual([first, second])
  expect(player.health).toBe(34)
})
