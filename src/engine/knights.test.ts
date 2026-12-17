import { expect, it } from 'vitest'
import { battleCatalog, collection, sampleDeck } from '../data/collection'
import { validate } from './actions'
import { compactSimulationHistory } from './ai'
import { currentAttack, currentAttackLimit, unitKeyword } from './auras'
import { deckErrors } from './deck'
import { act, createMatch, event, resolve } from './game'
import { attackOf, maxHealthOf, type Action, type Card, type GameState, type Player } from './model'

const catalog = battleCatalog
const card = (definitionId: string, id = definitionId): Card => ({ id, definitionId })
const knight = (tag: string) => 'knights-' + tag
function match(tags: string[] = []): GameState {
  const units = [...tags.map(knight), ...sampleDeck.units].slice(0, 3)
  const state = createMatch(catalog, { p1: { ...sampleDeck, units }, p2: sampleDeck }, 77)
  for (const player of Object.values(state.players)) {
    player.hand = []
    player.energy = 100
  }
  return state
}
function apply(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, number: string | number, targetId?: string, derived = false) {
  const numeric = knight(String(number))
  const id = numeric + '-' + state.history.length
  state.players[state.active].hand.unshift({ ...card(numeric, id), ...(derived && { derived: true as const }) })
  return apply(state, { type: 'PLAY_CARD', cardId: id, targetId })
}
function image(player: Player, id = 'knights-8', durability = 3) {
  player.image = { card: card(id), durability }
}
function attack(state: GameState, player: Player, index = 0) {
  const unit = player.units[index]
  resolve(state, catalog, [event('ATTACK', player.id, unit.id)])
}
function harm(state: GameState, player: Player, targetId: string, amount: number) {
  resolve(state, catalog, [event('RECEIVE_DAMAGE', player.id, player.id, [targetId], { amount, damageSource: 'CARD_DAMAGE' })])
}

it('登记十六名随从、十八张可构筑游戏牌和不可直接构筑的圣剑', () => {
  const entries = collection.filter(entry => entry.pack === 'knights')
  expect(entries.filter(entry => entry.kind === 'unit' && entry.playable)).toHaveLength(16)
  expect(entries.filter(entry => entry.kind !== 'unit' && entry.playable)).toHaveLength(18)
  const mixed = { units: [knight('kai'), 'yuepunk-akai', 'classic-js'], cards: [
    ...sampleDeck.cards.slice(0, -2), 'knights-2', 'yuepunk-1',
  ] }
  expect(deckErrors(catalog, mixed)).toEqual([])
  expect(deckErrors(catalog, { ...mixed, cards: [...mixed.cards.slice(1), 'knights-11.1'] })).toContain('未知卡牌 knights-11.1')
})

it('凯入场从牌堆布置影像，唤醒时为现有影像增加耐久', () => {
  const state = match(['kai'])
  const unit = state.players.p1.units[0]
  state.players.p1.deck.unshift(card('knights-11'))
  const entered = apply(state, { type: 'ENTER', unitId: unit.id, lane: unit.lane })
  expect(entered.players.p1.image).toMatchObject({ card: { definitionId: 'knights-11' }, durability: 3 })
  expect(entered.players.p1.deck.some(card => card.definitionId === 'knights-11')).toBe(false)
  const sleeper = entered.players.p1.units[0]
  sleeper.status = 'DORMANT'
  sleeper.sleep = 0
  resolve(entered, catalog, [event('WAKE', 'p1', sleeper.id, [sleeper.id])])
  expect(entered.players.p1.image?.durability).toBe(4)
})

it('兰马洛克只响应自身受伤，净化攻击力最高的其他随从并持续沉默', () => {
  const state = match(['lanmaluoke'])
  const [knight, other] = state.players.p1.units
  knight.status = other.status = 'ALIVE'
  other.temporaryAttackModifier = 5
  other.block = true
  harm(state, state.players.p2, knight.id, 1)
  expect(other).toMatchObject({ temporaryAttackModifier: 0, silencedUntilCleanse: true })
  expect(other.block).toBeUndefined()
  resolve(state, catalog, [event('TURN_START', 'p1')])
  expect(other.silencedUntilCleanse).toBe(true)
})

it('兰斯洛特在其他己方随从攻击后给牌手回能', () => {
  const state = match(['lansiluote'])
  state.players.p1.energy = 4
  state.players.p1.units.slice(0, 2).forEach(unit => { unit.status = 'ALIVE' })
  attack(state, state.players.p1, 1)
  expect(state.players.p1.energy).toBe(5)
})

it('加拉哈德让对位替代攻击，并在对位攻击时降低其攻击', () => {
  const state = match(['jialahade'])
  const source = state.players.p1.units[0]
  const opposing = state.players.p2.units[0]
  source.status = opposing.status = 'ALIVE'
  attack(state, state.players.p1)
  const attacks = state.history.filter(event => event.type === 'ATTACK')
  expect(attacks).toHaveLength(2)
  expect(attacks[0]).toMatchObject({ sourceId: source.id, status: 'skipped' })
  expect(attacks[1]).toMatchObject({ sourceId: opposing.id, status: 'resolved' })
  expect(source.attacks).toBe(1)
  expect(opposing.attacks).toBe(0)
  expect(attackOf(opposing)).toBe(opposing.baseAttack - 2)
})

it('特里斯坦每次攻击击杀增加一次本回合的攻击上限，额外攻击照常支付负担', () => {
  const state = match(['telisitan'])
  const unit = state.players.p1.units[0]
  const [first, second] = state.players.p2.units
  unit.status = first.status = second.status = 'ALIVE'
  unit.prudent = true
  first.currentHealth = unit.baseAttack
  second.currentHealth = 2
  const action = { type: 'ATTACK', unitId: unit.id } as const
  const once = apply(state, action)
  expect(once.players.p2.units[0].status).toBe('DORMANT')
  expect(once.players.p1.units[0]).toMatchObject({ attacks: 1, extraAttacks: { turn: state.turn, count: 1 } })
  expect(validate(once, catalog, action)).toMatchObject({ ok: true, cost: 2 })

  once.players.p2.units[1].taunt = true
  const twice = apply(once, action)
  expect(twice.players.p2.units[1].status).toBe('DORMANT')
  expect(twice.players.p1.units[0]).toMatchObject({ attacks: 2, extraAttacks: { turn: state.turn, count: 2 } })
  expect(twice.players.p2.health).toBe(40)
  const third = apply(twice, action)
  expect(third.players.p2.health).toBe(35)
  expect(validate(third, catalog, action).ok).toBe(false)

  const next = apply(apply(third, { type: 'END_TURN' }), { type: 'END_TURN' })
  expect(next.players.p1.units[0].attacks).toBe(0)
  expect(currentAttackLimit(next, catalog, 'p1', next.players.p1.units[0])).toBe(1)
})

it('特里斯坦只给仍存活的己方击杀者追加攻击次数，也允许击杀己方随从', () => {
  const state = match(['telisitan'])
  const [tristan, attacker, ally] = state.players.p1.units
  const enemy = state.players.p2.units[1]
  tristan.status = attacker.status = ally.status = enemy.status = 'ALIVE'
  attacker.currentHealth = ally.currentHealth = enemy.currentHealth = 1
  attacker.baseAttack = enemy.baseAttack = 3
  attacker.prudent = true
  resolve(state, catalog, [event('ATTACK', 'p1', attacker.id, [ally.id], {
    forced: true, forcedTarget: ally.id, allowFriendly: true,
  })])
  expect(ally.status).toBe('DORMANT')
  expect(attacker.extraAttacks?.count).toBe(1)

  attacker.prudent = false
  resolve(state, catalog, [event('ATTACK', 'p1', attacker.id, [enemy.id], {
    forced: true, forcedTarget: enemy.id,
  })])
  expect(attacker.status).toBe('DORMANT')
  expect(enemy.status).toBe('DORMANT')
  const triggers = state.history.filter(record => record.type === 'SKILL_EFFECT' && record.sourceId === tristan.id)
  expect(triggers).toHaveLength(2)
  const reflection = state.history.findLast(record => record.type === 'RECEIVE_DAMAGE' && record.payload.reflection)
  expect(state.history.indexOf(triggers[1])).toBeLessThan(state.history.indexOf(reflection!))
  expect(attacker.extraAttacks).toBeUndefined()
})

it.each(['block', 'tough'] as const)('特里斯坦攻击的目标被 %s 救下时没有追加次数', protection => {
  const state = match(['telisitan'])
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  attacker.status = defender.status = 'ALIVE'
  defender.currentHealth = 2
  defender[protection] = true
  attacker.prudent = true
  attack(state, state.players.p1)
  expect(state.players.p2.health).toBe(40)
  expect(defender.status).toBe('ALIVE')
  expect(attacker.extraAttacks).toBeUndefined()
})

it('特里斯坦将次数发给实际击杀者，无论是狮子座还是追击者', () => {
  const units = ['constellations-shizizuo', knight('telisitan'), sampleDeck.units[0]]
  const state = createMatch(catalog, { p1: { ...sampleDeck, units }, p2: sampleDeck }, 77)
  const [lion, tristan] = state.players.p1.units
  const defender = state.players.p2.units[0]
  lion.status = tristan.status = defender.status = 'ALIVE'
  lion.prudent = tristan.prudent = true

  defender.currentHealth = 2
  const action = { type: 'ATTACK', unitId: lion.id } as const
  state.players.p1.energy = 7
  const lionKill = apply(state, action)
  expect(lionKill.players.p1.units[0]).toMatchObject({ attacks: 1, extraAttacks: { turn: state.turn, count: 1 } })
  expect(lionKill.players.p1.units[1].extraAttacks).toBeUndefined()

  defender.currentHealth = 6
  const tristanKill = apply(state, action)
  expect(tristanKill.players.p2.units[0].status).toBe('DORMANT')
  expect(tristanKill.players.p1.units[0].extraAttacks).toBeUndefined()
  expect(tristanKill.players.p1.units[1]).toMatchObject({ attacks: 0, extraAttacks: { turn: state.turn, count: 1 } })
  expect(currentAttackLimit(tristanKill, catalog, 'p1', tristanKill.players.p1.units[1])).toBe(2)
})

it.each([['横扫', 2], ['连锁', 1]] as const)('特里斯坦的攻击经%s波及第二个随从时累计 %s 次', (effect, count) => {
  const state = match(['telisitan'])
  const attacker = state.players.p1.units[0]
  const [first, second] = state.players.p2.units
  attacker.status = first.status = second.status = 'ALIVE'
  attacker.prudent = true
  first.currentHealth = second.currentHealth = 2
  if (effect === '横扫') attacker.sweep = true
  else first.chain = second.chain = true
  attack(state, state.players.p1)
  expect([first.status, second.status]).toEqual(['DORMANT', 'DORMANT'])
  expect(attacker.extraAttacks?.count).toBe(count)
})

it('高文保护正在攻击的己方随从，致死反伤保留1点生命', () => {
  const state = match(['gaowen'])
  const [aura, attacker] = state.players.p1.units
  const defender = state.players.p2.units[1]
  aura.status = attacker.status = defender.status = 'ALIVE'
  defender.temporaryAttackModifier = 3
  attacker.currentHealth = 1
  attack(state, state.players.p1, 1)
  expect(attacker).toMatchObject({ status: 'ALIVE', currentHealth: 1 })
  expect(state.history.some(event => event.type === 'RECEIVE_DAMAGE' && event.result?.tough)).toBe(true)
})

it('加雷斯阵亡后把攻击力对应的点数逐点结算', () => {
  const state = match(['jialeisi'])
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  resolve(state, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
  expect(state.players.p2.health).toBe(40 - unit.baseAttack)
  expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.targets[0] === 'p2')).toHaveLength(unit.baseAttack)
})

it('达戈尼特攻击后弃置堆顶，弃置事件再提高己方随从生命值', () => {
  const state = match(['dagenite'])
  const player = state.players.p1
  const knight = player.units[0]
  knight.status = 'ALIVE'
  const deckTop = player.deck[0]
  attack(state, player)
  expect(player.discard).toContainEqual(deckTop)
  expect(maxHealthOf(knight)).toBe(knight.baseMaxHealth + 2)
  const next = play(state, 5, 'p1')
  expect(maxHealthOf(next.players.p1.units[0])).toBe(knight.baseMaxHealth + 2)
})

it('贝德维尔用攻击力折半替代其他己方角色受到的伤害', () => {
  const state = match(['beideweier'])
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  harm(state, state.players.p2, 'p1', 11)
  expect(state.players.p1.health).toBe(40)
  expect(attackOf(unit)).toBe(2)
  harm(state, state.players.p2, unit.id, 1)
  expect(unit.currentHealth).toBe(5)
})

it('帕西维尔仅在回合外给其他己方随从提供魔免', () => {
  const state = match(['paxiweier'])
  const [paladin, protectedUnit] = state.players.p1.units
  paladin.status = protectedUnit.status = 'ALIVE'
  state.active = 'p2'
  state.players.p2.hand = [card('knights-4')]
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'knights-4', targetId: protectedUnit.id }).ok).toBe(false)
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'knights-4', targetId: paladin.id }).ok).toBe(true)
  paladin.silencedUntil = 'p2'
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: 'knights-4', targetId: protectedUnit.id }).ok).toBe(true)
})

it('加荷里斯的取消保留原牌效果，选牌则替换并依选择顺序释放两张', () => {
  const state = match(['jiahelisi'])
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.health = 20
  const viewed = play(state, 5, 'p1', true)
  const [first, second, cancel] = viewed.pendingChoice!.options
  expect(first.kind).toBe('card')
  expect(second.kind).toBe('card')
  let canceled = apply(viewed, { type: 'CHOOSE_OPTION', optionId: cancel.id })
  expect(canceled.players.p1.health).toBe(24)
  expect(canceled.players.p1.destroyed.some(item => item.definitionId === 'knights-5')).toBe(true)
  canceled = apply(viewed, { type: 'CHOOSE_OPTION', optionId: second.id })
  const released = canceled.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.releasedCard)
  expect(released.map(item => item.sourceId)).toEqual([second.id, first.id])
  expect(canceled.history.find(item => item.type === 'PLAY_CARD')?.context.replacedPlay).toBe(true)
})

it('加荷里斯的查看数量加一后仍有取消，先释放所选牌，再从右到左释放其余牌', () => {
  const state = match(['jiahelisi'])
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.health = 20
  state.players.p1.viewOptionBonus = 1
  const viewed = play(state, 5, 'p1', true)
  const [left, middle, right, cancel] = viewed.pendingChoice!.options
  expect([left, middle, right, cancel].map(option => option.role)).toEqual(['inspect', 'inspect', 'inspect', 'control'])
  const original = apply(viewed, { type: 'CHOOSE_OPTION', optionId: cancel.id })
  expect(original.players.p1.health).toBe(24)
  const chose = apply(viewed, { type: 'CHOOSE_OPTION', optionId: middle.id })
  const released = chose.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.releasedCard)
  expect(released.map(item => item.sourceId)).toEqual([middle.id, right.id, left.id])
})

it('杰兰特仅强化攻击眩晕敌人的其他己方随从', () => {
  const state = match(['jielante'])
  const [aura, attacker] = state.players.p1.units
  const target = state.players.p2.units[1]
  aura.status = attacker.status = target.status = 'ALIVE'
  attacker.prudent = true
  target.stun = 1
  attack(state, state.players.p1, 1)
  expect(state.history.find(event => event.type === 'ATTACK')?.result?.attack).toBe(attackOf(attacker) + 3)
  expect(attacker.temporaryAttackModifier).toBe(0)
})

it('鲍斯是 2/8，始终拥有玄惑和狡诈，扣血后仍可吸引攻击', () => {
  const state = match(['baosi'])
  const baosi = state.players.p1.units[0]
  const rival = state.players.p2.units[0]
  expect([baosi.baseAttack, baosi.baseMaxHealth]).toEqual([2, 8])
  baosi.status = rival.status = 'ALIVE'
  rival.prudent = true
  attack(state, state.players.p2)
  expect(state.history.find(event => event.type === 'ATTACK')?.targets).toEqual([baosi.id])
  expect(baosi.currentHealth).toBe(baosi.baseMaxHealth - 1)
  expect(unitKeyword(state, catalog, 'p1', baosi, 'cunning')).toBe(true)
  expect(unitKeyword(state, catalog, 'p1', baosi, 'taunt')).toBe(true)
})

it.each([19, 20, 21])('莫德雷德阵亡时检查弃牌堆音轨种数 %i', count => {
  const state = match(['modeleide'])
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  state.players.p1.discard = Object.values(catalog.cards).filter(card => card.type === 'audio' && !card.derivedOnly)
    .slice(0, count).map(def => card(def.id))
  expect(state.players.p1.discard).toHaveLength(count)
  resolve(state, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
  expect(state.winner).toBe(count === 20 ? 'p1' : null)
  expect(state.history.some(event => event.type === 'PLAYER_DEATH' && event.playerId === 'p2')).toBe(count === 20)
})

it('艾克特的原版禁攻门槛为大于20而非远高于半血', () => {
  const state = match(['aikete'])
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  state.players.p1.health = 21
  const playerAttack = { type: 'ATTACK', unitId: unit.id } as const
  expect(validate(state, catalog, playerAttack).ok).toBe(false)
  state.players.p1.health = 20
  expect(validate(state, catalog, playerAttack).ok).toBe(true)
})

it('军用无人机可以打伤兰马洛克，使其沉默艾克特并解开高生命禁攻', () => {
  const state = match(['lanmaluoke', 'aikete', 'lansiluote'])
  const player = state.players.p1
  const [lamorak, ector] = player.units
  player.units.forEach(unit => { unit.status = 'ALIVE' })
  expect(validate(state, catalog, { type: 'ATTACK', unitId: ector.id }).ok).toBe(false)
  player.hand.push(card('classic-02'))

  const result = apply(state, { type: 'PLAY_CARD', cardId: 'classic-02', targetId: lamorak.id })

  expect(result.players.p1.units[0].currentHealth).toBe(2)
  expect(result.players.p1.units[1].silencedUntilCleanse).toBe(true)
  expect(validate(result, catalog, { type: 'ATTACK', unitId: ector.id }).ok).toBe(true)
})

it('亚瑟取消抽牌，使用牌后生成一张衍生牌，负担为2时耗能但不再增长', () => {
  const state = match(['yase'])
  const player = state.players.p1
  player.units[0].status = 'ALIVE'
  player.burden.PLAY_CARD = 1
  const top = player.deck[0]
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(player.deck[0]).toEqual(top)
  expect(state.history.at(-2)?.status).toBe('skipped')
  const used = play(state, 5, 'p1')
  expect(used.players.p1).toMatchObject({ burden: { PLAY_CARD: 1 }, energy: 98, hand: [{ derived: true }] })
})

it('城建在回合结束后从牌堆布置随机影像', () => {
  let state = match()
  state.players.p1.deck = [card('knights-11')]
  state = play(state, 1)
  expect(state.players.p1.image).toBeNull()
  state = apply(state, { type: 'END_TURN' })
  expect(state.players.p1.image).toMatchObject({ card: { definitionId: 'knights-11' }, durability: 3 })
  const end = state.history.find(event => event.type === 'TURN_END')!
  expect(end.handledTriggers.some(trigger => trigger.stage === 'after')).toBe(true)
})

it('骑行剑术强化目标再抽牌', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  const next = play(state, 2, unit.id)
  expect(next.players.p1.units[0]).toMatchObject({ temporaryAttackModifier: 1, temporaryHealthModifier: 2 })
  expect(next.players.p1.hand).toEqual([state.players.p1.deck[0]])
})

it('掷剑净化最高攻击的敌方随从，随后造成5点卡牌伤害', () => {
  const state = match()
  const [target, weaker] = state.players.p2.units
  target.status = weaker.status = 'ALIVE'
  target.temporaryAttackModifier = 7
  target.block = true
  const next = play(state, 3)
  expect(next.players.p2.units[0]).toMatchObject({ temporaryAttackModifier: 0, currentHealth: target.baseMaxHealth - 5 })
  expect(next.players.p2.units[1].currentHealth).toBe(weaker.baseMaxHealth)
})

it('通缉令消灭目标并随机弃置另一张己方手牌', () => {
  const state = match()
  const unit = state.players.p2.units[0]
  unit.status = 'ALIVE'
  state.players.p1.hand = [card('classic-03')]
  const next = play(state, 4, unit.id)
  expect(next.players.p2.units[0].status).toBe('DORMANT')
  expect(next.players.p1.discard.map(card => card.definitionId)).toEqual(['classic-03', 'knights-4'])
})

it('圣杯的治疗量按当前弃牌堆计算', () => {
  const state = match()
  state.players.p1.health = 20
  state.players.p1.discard = [card('classic-03'), card('classic-04')]
  expect(play(state, 5, 'p1').players.p1.health).toBe(26)
})

it('圣殿之光跨回合统计己方此前使用的圆桌骑士牌，模拟压缩历史后仍有效', () => {
  let state = match()
  state.players.p1.units[0].status = 'ALIVE'
  state = play(state, 5, 'p1')
  state = apply(state, { type: 'END_TURN' })
  state.players.p2.energy = 100
  state = play(state, 5, 'p2')
  state = apply(state, { type: 'END_TURN' })
  state.players.p1.energy = 100
  state.players.p1.hand.unshift(card('classic-01'))
  state = apply(state, { type: 'PLAY_CARD', cardId: 'classic-01' })
  state = play(state, 5, 'p1')
  state.history = compactSimulationHistory(state)
  const first = play(state, 6)
  expect(first.players.p1.units[0].temporaryAttackModifier).toBe(3)
  const second = play(first, 6)
  expect(second.players.p1.units[0].temporaryAttackModifier).toBe(7)
})

it('封城先降低影像耐久，锁住中间手牌直到敌方回合结束', () => {
  const state = match()
  image(state.players.p1)
  let next = play(state, 7)
  expect(next.players.p1.image?.durability).toBe(2)
  next = apply(next, { type: 'END_TURN' })
  next.players.p2.hand = [card('classic-03', 'left'), card('classic-04', 'middle'), card('classic-05', 'right')]
  expect(validate(next, catalog, { type: 'PLAY_CARD', cardId: 'middle' }).reason).toMatch(/封城/)
  expect(validate(next, catalog, { type: 'PLAY_CARD', cardId: 'left' }).reason).not.toMatch(/封城/)
  expect(apply(next, { type: 'END_TURN' }).players.p2.handEdgeLockThroughOwnTurn).toBeUndefined()
})

it('君威在攻击时弱化攻击者，换位时弱化双方，每次行动治疗1点', () => {
  const state = match()
  const player = state.players.p1
  player.units.slice(0, 2).forEach(unit => { unit.status = 'ALIVE' })
  player.health = 20
  image(player)
  attack(state, player)
  expect(player.units[0].temporaryAttackModifier).toBe(-1)
  const swapped = apply(state, { type: 'SWAP', lane: 'left' })
  expect(swapped.players.p1.units.slice(0, 2).map(unit => unit.temporaryAttackModifier)).toEqual([-2, -1])
  expect(swapped.players.p1.health).toBe(22)
})

it('收队会让存活及休眠随从退场并按数量回能', () => {
  const state = match()
  state.players.p1.energy = 4
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.units[1].status = 'DORMANT'
  const [right, middle, left] = state.players.p1.units
  right.lane = 'right'
  left.lane = 'left'
  state.players.p1.slots = { left: left.id, middle: middle.id, right: right.id }
  const next = play(state, 9)
  expect(next.players.p1.units.map(unit => unit.status)).toEqual(['NOT_DEPLOYED', 'NOT_DEPLOYED', 'NOT_DEPLOYED'])
  expect(next.players.p1.energy).toBe(5)
  expect(next.history.filter(item => item.type === 'LEAVE').map(item => item.targets[0])).toEqual([middle.id, right.id])
})

it('湖心之旅降低耐久并复制对方牌堆顶与弃牌堆顶', () => {
  const state = match()
  image(state.players.p1)
  state.players.p2.deck.unshift(card('classic-03'))
  state.players.p2.discard.push(card('classic-04'))
  const next = play(state, 10)
  expect(next.players.p1.image?.durability).toBe(2)
  expect(next.players.p1.hand.map(item => [item.definitionId, item.derived])).toEqual([['classic-03', true], ['classic-04', true]])
})

it('传说之湖在减耐久和销毁窗口分别强化随从与生成圣剑', () => {
  const state = match()
  const owner = state.players.p1
  owner.units[0].status = 'ALIVE'
  image(owner, 'knights-11', 1)
  resolve(state, catalog, [event('IMAGE_DECAY', 'p1', 'knights-11', ['knights-11'])])
  expect(owner.units[0]).toMatchObject({ temporaryAttackModifier: 1, temporaryHealthModifier: 1 })
  expect(owner.image).toBeNull()
  expect(owner.hand).toEqual([expect.objectContaining({ definitionId: 'knights-11.1', derived: true })])
})

it('圣剑无限耐久，仍会在装备者阵亡时摧毁', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  const next = play(state, '11.1', unit.id, true)
  const owner = next.players.p1
  const wearer = owner.units[0]
  expect(wearer.plugin).toMatchObject({ durability: null, maxDurability: null, card: { definitionId: 'knights-11.1', derived: true } })
  expect(currentAttack(next, owner, wearer, catalog)).toBe(attackOf(unit) + 2)
  expect(maxHealthOf(wearer)).toBe(maxHealthOf(unit) + 2)
  expect(unitKeyword(next, catalog, 'p1', wearer, 'cardImmune')).toBe(true)
  expect(next.players.p1.discard).toHaveLength(0)
  harm(next, next.players.p2, wearer.id, 3)
  expect(wearer.plugin?.durability).toBeNull()
  const pluginId = wearer.plugin!.card.id
  resolve(next, catalog, [event('PLUGIN_DECAY', 'p1', wearer.id, [wearer.id], { amount: 99, pluginId })])
  expect(wearer.plugin?.durability).toBeNull()
  expect(currentAttack(next, owner, wearer, catalog)).toBe(attackOf(unit) + 2)
  expect(unitKeyword(next, catalog, 'p1', wearer, 'cardImmune')).toBe(true)
  resolve(next, catalog, [event('DEATH', 'p1', wearer.id, [wearer.id], { destroy: true })])
  expect(wearer.plugin).toBeUndefined()
  expect(currentAttack(next, owner, wearer, catalog)).toBe(attackOf(unit))
  expect(maxHealthOf(wearer)).toBe(maxHealthOf(unit))
  expect(unitKeyword(next, catalog, 'p1', wearer, 'cardImmune')).toBe(false)
  expect(next.players.p1.destroyed).toContainEqual(expect.objectContaining({ id: pluginId, definitionId: 'knights-11.1' }))
})

it('湖仙子无影像时只获得选牌，有影像时销毁后再获得未选牌', () => {
  const state = match()
  const viewed = play(state, 12)
  const options = viewed.pendingChoice!.options
  expect(options).toHaveLength(3)
  expect(apply(viewed, { type: 'CHOOSE_OPTION', optionId: options[0].id }).players.p1.hand).toHaveLength(1)
  const another = match()
  image(another.players.p1)
  const withImage = play(another, 12)
  const result = apply(withImage, { type: 'CHOOSE_OPTION', optionId: withImage.pendingChoice!.options[0].id })
  expect(result.players.p1.hand).toHaveLength(3)
  expect(result.players.p1.image).toBeNull()
})

it('布防按影像耐久查看最多四张不同密文，所选牌直接置场', () => {
  const state = match()
  image(state.players.p1, 'knights-8', 8)
  state.players.p1.ciphers = [card('classic-13')]
  const viewed = play(state, 13)
  const options = viewed.pendingChoice!.options
  const available = Object.values(catalog.cards).filter(card => card.type === 'cipher' && card.id !== 'classic-13').length
  expect(options).toHaveLength(Math.min(4, available))
  expect(options.every(option => option.kind === 'card' && option.card.definitionId !== 'classic-13')).toBe(true)
  const result = apply(viewed, { type: 'CHOOSE_OPTION', optionId: options[0].id })
  expect(result.players.p1.ciphers.at(-1)).toMatchObject({ id: options[0].id, derived: true })
  expect(result.players.p1.hand).toHaveLength(0)
})

it('莫德雷德内线在目标所属回合结束时持续伤害，阵亡时将其弃牌堆顶三张移回牌堆', () => {
  const state = match()
  const enemy = state.players.p2
  enemy.units[0].status = 'ALIVE'
  enemy.discard = [card('classic-02'), card('classic-03'), card('classic-04'), card('classic-05')]
  const viewed = play(state, 14)
  const chosen = apply(viewed, { type: 'CHOOSE_OPTION', optionId: enemy.units[0].id })
  resolve(chosen, catalog, [event('TURN_END', 'p1'), event('TURN_END', 'p2'), event('TURN_END', 'p2')])
  expect(chosen.players.p2.health).toBe(34)
  const target = chosen.players.p2.units[0]
  resolve(chosen, catalog, [event('DEATH', 'p2', target.id, [target.id], { destroy: true })])
  expect(chosen.players.p2.discard.map(item => item.id)).toEqual(['classic-02'])
  expect(chosen.players.p2.deck).toEqual(expect.arrayContaining(enemy.discard.slice(1)))
  resolve(chosen, catalog, [event('TURN_END', 'p2')])
  expect(chosen.players.p2.health).toBe(34)
})

it('突袭先弃置堆顶，再命令目标攻击，效果攻击不扣普通攻击次数', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  unit.attacks = 1
  const next = play(state, 15, unit.id)
  expect(next.players.p1.discard[0]).toEqual(state.players.p1.deck[0])
  expect(next.players.p1.units[0].attacks).toBe(1)
  expect(next.players.p2.health).toBe(40 - attackOf(unit))
})

it('加固城墙先回能，低于初始耐久恢复，否则复制影像到牌堆', () => {
  const state = match()
  state.players.p1.energy = 4
  image(state.players.p1, 'knights-11', 1)
  const restored = play(state, 16)
  expect(restored.players.p1).toMatchObject({ energy: 4, image: { durability: 3 } })
  const duplicated = play(restored, 16)
  expect(duplicated.players.p1.deck.filter(card => card.definitionId === 'knights-11')).toEqual([expect.objectContaining({ derived: true })])
})

it('故人的回声在用牌后正式弃置音轨并联动达戈尼特', () => {
  const state = match(['dagenite'])
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  image(state.players.p1, 'knights-17')
  const next = play(state, 5, 'p1')
  expect(next.players.p1.discard).toHaveLength(1)
  expect(next.players.p1.units[0].temporaryHealthModifier).toBe(2)
  const played = next.history.find(event => event.type === 'PLAY_CARD')!
  expect(played.handledTriggers).toEqual([expect.objectContaining({ stage: 'after' })])
})

it('传承令指定随从退场并唤醒另一名随从，沉默当回合内禁止唤醒技能', () => {
  const state = match(['kai'])
  const [sleeper, target] = state.players.p1.units
  sleeper.status = 'DORMANT'
  sleeper.sleep = 3
  target.status = 'ALIVE'
  state.players.p1.deck.unshift(card('knights-11'))
  const next = play(state, 18, target.id)
  expect(next.players.p1.units[1].status).toBe('NOT_DEPLOYED')
  expect(next.players.p1.units[0]).toMatchObject({ status: 'ALIVE', silencedThroughTurn: 1 })
  expect(next.players.p1.image).toBeNull()
  expect(apply(next, { type: 'END_TURN' }).players.p1.units[0].silencedThroughTurn).toBeUndefined()
})
