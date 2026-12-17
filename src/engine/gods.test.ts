import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, sampleDeck } from '../data/collection'
import { attackTargets, validate } from './actions'
import { currentAttack, hasLoyalty } from './auras'
import { deckErrors } from './deck'
import { act, createMatch, event, resolve } from './game'
import { attackOf, lanes, maxHealthOf, originalHealthOf, roundNumber, summonPool, type Action, type Card, type GameState, type Unit } from './model'
import type { PlayerId } from './events'

const id = (key: string | number) => 'gods-' + key
const card = (key: string | number, instance?: string): Card => ({ definitionId: id(key), id: instance ?? id(key) })
const classic = (number: string, instance = number): Card => ({ id: instance, definitionId: 'classic-' + number })
function match(...tags: string[]) {
  const state = createMatch(catalog, { p1: { units: [...tags.map(id), ...sampleDeck.units].slice(0, 3), cards: sampleDeck.cards }, p2: sampleDeck }, 83)
  state.history = []
  for (const player of Object.values(state.players)) {
    player.energy = 15
    player.hand = []
  }
  return state
}
function use(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, played: Card, targetId?: string) {
  state.players[state.active].hand.push(played)
  return use(state, { type: 'PLAY_CARD', cardId: played.id, targetId })
}
const choose = (state: GameState, position = 0) => use(state, { type: 'CHOOSE_OPTION', optionId: state.pendingChoice!.options[position].id })
const alive = (unit: Unit, hp = unit.baseMaxHealth) => (Object.assign(unit, { currentHealth: hp, status: 'ALIVE' }), unit)
const dormant = (unit: Unit, sleep: number) => (Object.assign(unit, { sleep, currentHealth: 0, status: 'DORMANT' }), unit)
const foes = (state: GameState) => state.players.p2.units
function foe(state: GameState, slot = 2, hp?: number) {
  const target = alive(foes(state)[slot], hp)
  target.definitionId = 'classic-as'
  target.baseAttack = 1
  return target
}
function kill(state: GameState, player: PlayerId, unit: Unit) {
  resolve(state, catalog, [event('DEATH', player, unit.id, [unit.id], { destroy: true })])
}
const hp = (state: GameState, target: string, amount: number, owner: PlayerId = 'p1') =>
  resolve(state, catalog, [event('HEAL', owner, owner, [target], { amount })])
const hit = (state: GameState, target: string, amount: number, owner: PlayerId = 'p1') =>
  resolve(state, catalog, [event('RECEIVE_DAMAGE', owner, owner, [target], { amount, damageSource: 'CARD_DAMAGE' })])
const cipher = (state: GameState, number: string | number, player: PlayerId = 'p1') =>
  state.players[player].ciphers.push(card(number))
function declaredAttack(state: GameState, playerId: PlayerId, unit: Unit) {
  resolve(state, catalog, [event('ATTACK', playerId, unit.id)])
}
function armOwner(state: GameState, playerId: PlayerId) { state.active = playerId }

it('构筑可使用14名随从和18张游戏牌，变身、精魄和权能之眼不进入构筑或通用生成池', () => {
  const gods = collection.filter(item => item.pack === 'gods' && item.playable)
  expect(gods.filter(item => item.kind === 'unit')).toHaveLength(14)
  expect(gods.filter(item => item.kind !== 'unit')).toHaveLength(18)
  expect(deckErrors(catalog, { ...sampleDeck, units: [id('1.1'), ...sampleDeck.units.slice(1)] })).not.toEqual([])
  expect(summonPool(catalog).some(item => item.id === id('2.1'))).toBe(false)
  expect([20, 21, '21.1', '21.2', '21.3'].every(number => catalog.cards[id(number)].derivedOnly)).toBe(true)
})

it('路西法的第四枚印记在原位变身，魔王每次观察敌方阵亡都重置印记并打7点', () => {
  const state = match('luxifa')
  const source = alive(state.players.p1.units[0])
  source.marks!.count = 3
  kill(state, 'p2', foe(state))
  expect(state.players.p1.units[0]).toMatchObject({ id: source.id, definitionId: id('1.1'), currentHealth: 7, status: 'ALIVE' })
  kill(state, 'p2', foe(state, 1))
  expect(state.players.p2.health).toBe(33)
  expect(state.players.p1.units[0].marks?.count).toBe(0)
})

it('烙印在沉默时将路西法叠满，沉默于下一次敌方回合开始解除时补变身', () => {
  let state = match('luxifa')
  const lucifer = alive(state.players.p1.units[0], 1)
  lucifer.marks!.count = 3
  lucifer.silencedUntil = 'p2'
  state = play(state, card(15), lucifer.id)
  expect(state.players.p1.units[0]).toMatchObject({ definitionId: id('luxifa'), marks: { count: 4 }, silencedUntil: 'p2' })
  expect(state.history.some(record => record.type === 'REPLACE_UNIT')).toBe(false)
  state = use(state, { type: 'END_TURN' })
  expect(state.players.p1.units[0]).toMatchObject({ id: lucifer.id, definitionId: id('1.1'), status: 'ALIVE' })
  expect(state.history.filter(record => record.type === 'REPLACE_UNIT' && record.sourceId === lucifer.id)).toHaveLength(1)
})

it('满印记路西法休眠期间保持原样，唤醒后原位补变身', () => {
  const state = match('luxifa')
  const lucifer = dormant(state.players.p1.units[0], 1)
  lucifer.marks!.count = 4
  resolve(state, catalog, [])
  expect(state.players.p1.units[0]).toMatchObject({ definitionId: id('luxifa'), status: 'DORMANT' })
  resolve(state, catalog, [event('WAKE', 'p1', lucifer.id, [lucifer.id], { forced: true })])
  expect(state.players.p1.units[0]).toMatchObject({ id: lucifer.id, definitionId: id('1.1'), status: 'ALIVE' })
})

it('利维坦正常结算最后一张指向牌，再移出而非弃置，造成全场伤害并原位变身', () => {
  const state = match('liweitan')
  const source = alive(state.players.p1.units[0])
  const enemy = foe(state)
  const right = foe(state, 0)
  const middle = foe(state, 1)
  state.players.p2.slots = { left: enemy.id, middle: middle.id, right: right.id }
  enemy.lane = 'left'
  right.lane = 'right'
  source.marks!.count = 4
  const original = { ...classic('07'), derived: true as const }
  const next = play(state, original, source.id)
  expect(next.removedCards).toEqual([{ card: original, owner: 'p1' }])
  expect(next.players.p1.discard).toEqual([])
  expect(next.players.p1.destroyed).toEqual([])
  expect(next.history.some(item => item.type === 'DISCARD' && item.sourceId === original.id)).toBe(false)
  expect(next.players.p2.health).toBe(37)
  expect(next.players.p2.units[2].currentHealth).toBe(enemy.currentHealth - 3)
  expect(next.players.p1.units[0].definitionId).toBe(id('2.1'))
  const chain = next.history.filter(item => (item.type === 'RECEIVE_DAMAGE' && item.sourceId === source.id) || item.type === 'REPLACE_UNIT')
  expect(chain.map(item => item.targets[0])).toEqual([enemy.id, middle.id, right.id, 'p2', source.id])
})

it('深海利维坦优先以自身为目标释放己方移出牌，原生命即时增加且唤醒后保留', () => {
  const state = match()
  const source = alive(state.players.p1.units[0], 7)
  Object.assign(source, { definitionId: id('2.1'), baseMaxHealth: 7, baseAttack: 7 })
  state.removedCards = [{ owner: 'p2', card: classic('02') }, { owner: 'p1', card: classic('05') }]
  resolve(state, catalog, [event('TURN_START', 'p1')])
  expect(source.currentHealth).toBe(10)
  expect(originalHealthOf(source)).toBe(10)
  expect(source.temporaryHealthModifier).toBe(0)
  expect(state.removedCards).toHaveLength(2)
  kill(state, 'p1', source)
  resolve(state, catalog, [event('WAKE', 'p1', source.id, [source.id], { forced: true })])
  expect(maxHealthOf(source)).toBe(10)
  expect(source.currentHealth).toBe(10)
})

it('深海利维坦的原生命受永久减益下调，迁移的旧生命记录也可下调', () => {
  const state = match()
  const source = alive(state.players.p1.units[0], 20)
  Object.assign(source, { definitionId: id('2.1'), baseMaxHealth: 7, healthRecord: 20, temporaryHealthModifier: 13 })
  const attacker = foe(state)
  resolve(state, catalog, [event('CARD_EFFECT', 'p2', attacker.id, [source.id], {
    effects: [{ handler: 'modifyStats', target: 'selected', stats: { attack: -1, health: -1, permanent: true } }],
  })])
  expect(source.healthRecord).toBeUndefined()
  expect(originalHealthOf(source)).toBe(19)
  expect(source.currentHealth).toBe(19)
  hit(state, source.id, 5, 'p2')
  expect(source.currentHealth).toBe(14)
  expect(originalHealthOf(source)).toBe(19)
  kill(state, 'p1', source)
  resolve(state, catalog, [event('WAKE', 'p1', source.id, [source.id], { forced: true })])
  expect(source.currentHealth).toBe(19)
})

it('萨麦尔在其他己方角色治疗时以溢出量伤害敌方随从', () => {
  const state = match('samaier')
  alive(state.players.p1.units[0])
  const enemy = foe(state, 2, 20)
  state.players.p1.health = 38
  hp(state, 'p1', 5)
  expect(enemy.currentHealth).toBe(17)
  expect(state.players.p1.health).toBe(40)
  hp(state, state.players.p1.units[0].id, 5)
  expect(enemy.currentHealth).toBe(17)
})

it('贝尔芬格在以敌方随从为目标的音轨结算前施加眩晕', () => {
  const state = match('beierfenge')
  alive(state.players.p1.units[0])
  const enemy = foe(state, 2, 20)
  const next = play(state, classic('02'), enemy.id)
  expect(next.players.p2.units[2].stun).toBe(1)
  expect(next.history.find(item => item.type === 'ADD_STUN')!.sequence)
    .toBeLessThan(next.history.find(item => item.type === 'RECEIVE_DAMAGE')!.sequence)
})

it('玛门每回合一次先造成技能伤害，随后获得衍生瓶装精魄', () => {
  const state = match('mamen')
  const source = alive(state.players.p1.units[0])
  const action = { type: 'ACTIVE_SKILL', unitId: source.id } as const
  const next = use(state, action)
  expect(next.players.p1.health).toBe(36)
  expect(next.players.p1.hand[0]).toMatchObject({ definitionId: id(20), derived: true })
  expect(validate(next, catalog, action).ok).toBe(false)
})

it('别西卜追击存活目标，双方承受目标的剩余生命值', () => {
  const state = match('biexibu')
  const source = alive(state.players.p1.units[0])
  const enemy = foe(state, 0, 7)
  expect([source.baseAttack, source.baseMaxHealth]).toEqual([3, 8])
  declaredAttack(state, 'p1', source)
  expect(source.currentHealth).toBe(3)
  expect(enemy.status).toBe('DORMANT')
  const hits = state.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.payload.damageSource === 'SKILL_DAMAGE')
  expect(hits.map(item => [item.sourceId, item.playerId, item.targets[0], item.settledValue])).toEqual([
    [source.id, 'p1', enemy.id, 4], [enemy.id, 'p2', source.id, 4],
  ])
})

it('高文让别西卜在同一次攻击中连续扛住致死反伤和技能自伤，攻击结束后失去保护', () => {
  const state = match('biexibu')
  const source = alive(state.players.p1.units[0], 1)
  const gawain = alive(state.players.p1.units[1])
  gawain.definitionId = 'knights-gaowen'
  const enemy = foe(state, 0, 12)

  const next = use(state, { type: 'ATTACK', unitId: source.id })
  const hits = next.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.targets[0] === source.id)
  expect(hits.map(item => item.damageOutcome)).toMatchObject([
    { amount: 1, reflected: true, savedByTough: true },
    { amount: 9, damageSource: 'SKILL_DAMAGE', savedByTough: true },
  ])
  expect(next.players.p1.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: 1 })
  expect(next.players.p2.units.find(unit => unit.id === enemy.id)?.status).toBe('DORMANT')

  hit(next, source.id, 1, 'p2')
  expect(next.players.p1.units[0].status).toBe('DORMANT')
})

it('别西卜与敌方同在中位时，额外伤害按回合外优先结算', () => {
  const state = match('biexibu')
  const source = alive(state.players.p1.units[0])
  const enemy = foe(state, 1, 7)
  const slots = state.players.p1.slots
  state.players.p1.slots = { ...slots, left: slots.middle, middle: slots.left }
  source.lane = 'middle'
  state.players.p1.units[1].lane = 'left'
  declaredAttack(state, 'p1', source)
  const extraDamage = state.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.payload.damageSource === 'SKILL_DAMAGE')
  expect(extraDamage.map(item => item.targets[0])).toEqual([enemy.id, source.id])
  expect(extraDamage.map(item => item.sourceId)).toEqual([source.id, enemy.id])
  expect(extraDamage.map(item => item.settledValue)).toEqual([4, 4])
})

it('阿斯莫德在敌方回合阵亡，可令敌方随从攻击其自己的牌手', () => {
  const state = match('asimode')
  const source = alive(state.players.p1.units[0])
  foe(state)
  armOwner(state, 'p2')
  kill(state, 'p1', source)
  expect(state.players.p2.health).toBe(39)
  expect(state.history.find(item => item.type === 'ATTACK')?.targets).toEqual(['p2'])
})

it('唯一存活的敌方高攻随从被玄惑引来，击杀阿斯莫德后攻击自己的牌手', () => {
  const state = match('asimode')
  const asmodeus = alive(state.players.p1.units[0])
  const attacker = foe(state, 2, 4)
  attacker.baseAttack = 6
  armOwner(state, 'p2')

  expect(asmodeus).toMatchObject({ baseAttack: 2, currentHealth: 5 })
  expect(attackTargets(state, 'p2', attacker, catalog)).toEqual([{ playerId: 'p1', unitId: asmodeus.id }])
  const next = use(state, { type: 'ATTACK', unitId: attacker.id })
  expect(next.players.p1.units[0].status).toBe('DORMANT')
  expect(next.players.p2.units[2]).toMatchObject({ currentHealth: 2, status: 'ALIVE' })
  expect(next.players.p1.health).toBe(40)
  expect(next.players.p2.health).toBe(34)
  expect(next.history.filter(item => item.type === 'ATTACK').map(item => [item.sourceId, item.targets[0]]))
    .toEqual([[attacker.id, asmodeus.id], [attacker.id, 'p2']])
})

it('米迦勒每次收到治疗后永久获得攻击和生命，复苏后保留', () => {
  const state = match('mijiale')
  const source = alive(state.players.p1.units[0])
  hp(state, source.id, 2)
  expect(source.permanentAttackModifier).toBe(1)
  expect(source.skillActivations).toBe(1)
  kill(state, 'p1', source)
  resolve(state, catalog, [event('WAKE', 'p1', source.id, [source.id], { forced: true })])
  expect([attackOf(source), source.currentHealth]).toEqual([5, 5])
  expect(source.skillActivations).toBe(1)
})

it.each([5, 2, 1])('米迦勒受到 %i 点伤害后发动预谋，只有存活时才获得治疗并触发被动', damage => {
  const state = match('mijiale')
  const michael = alive(state.players.p1.units[0], 2)
  state.active = 'p2'
  state.players.p1.health = 25
  state.players.p1.ciphers = [classic('13', 'premeditation')]
  hit(state, michael.id, damage, 'p2')
  expect(michael.currentHealth).toBe(2 - damage)
  expect(state.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p1' })

  const used = use(state, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  const unit = used.players.p1.units[0]
  const healing = used.history.filter(item => item.type === 'HEAL').map(item => [item.targets[0], item.settledValue])
  const skills = used.history.filter(item => item.type === 'SKILL_EFFECT' && item.sourceId === michael.id)
  expect(used.players.p1.health).toBe(25 + damage)
  if (damage >= 2) {
    expect(state.history.find(item => item.type === 'DEATH' && item.sourceId === michael.id)?.status).toBe('resolved')
    expect(healing).toEqual([['p1', damage]])
    expect(unit).toMatchObject({ status: 'DORMANT', currentHealth: 2 - damage, sleep: 3 })
    expect([attackOf(unit), maxHealthOf(unit), unit.skillActivations]).toEqual([4, 4, undefined])
    expect(skills).toHaveLength(0)
  } else {
    expect(healing).toEqual([[michael.id, 1], ['p1', 1]])
    expect([attackOf(unit), maxHealthOf(unit), unit.currentHealth, unit.skillActivations]).toEqual([5, 5, 3, 1])
    expect(skills).toHaveLength(1)
  }
})

it('米迦勒的计数只随实际发动增加，并计入额外发动', () => {
  const state = match('mijiale')
  const source = alive(state.players.p1.units[0])
  source.silencedThroughTurn = state.turn
  hp(state, source.id, 2)
  expect(source.skillActivations).toBeUndefined()
  delete source.silencedThroughTurn
  hp(state, source.id, 0)
  expect(source.skillActivations).toBeUndefined()
  resolve(state, catalog, [event('SKILL_EFFECT', 'p1', source.id, [], {
    skillUses: 2, effects: catalog.units[source.definitionId].skills.passive!.map(trigger => trigger.effect),
  })])
  expect(source.skillActivations).toBe(2)
  hp(state, source.id, 1)
  expect(source.skillActivations).toBe(3)
})

it('加百列读取轮数和有效攻击力，达到门槛后每局最多发动两次', () => {
  let state = match('jiabailie')
  const source = alive(state.players.p1.units[0])
  const action = { type: 'ACTIVE_SKILL', unitId: source.id } as const
  state.round = 6
  expect(validate(state, catalog, action).ok).toBe(false)
  state.round = 7
  expect(validate(state, catalog, action).ok).toBe(false)
  expect(state.history.some(event => event.type === 'SKILL_EFFECT' && event.sourceId === source.id)).toBe(false)
  expect(state.players.p1.units[0].skillUses?.game ?? 0).toBe(0)
  for (let index = 0; index < 2; index++) {
    foe(state)
    state = use(state, action)
    expect(state.players.p2.units[2].status).toBe('DORMANT')
  }
  expect(validate(state, catalog, action).ok).toBe(false)
})

it('加百列按敌方当前槽位从左至右消灭存活随从', () => {
  const state = match('jiabailie')
  const source = alive(state.players.p1.units[0])
  const [right, middle, left] = [foe(state, 0), foe(state, 1), foe(state, 2)]
  right.lane = 'right'
  left.lane = 'left'
  state.players.p2.slots = { left: left.id, middle: middle.id, right: right.id }
  state.round = 7
  const next = use(state, { type: 'ACTIVE_SKILL', unitId: source.id })
  expect(next.history.filter(item => item.type === 'DEATH').map(item => item.targets[0]))
    .toEqual([left.id, middle.id, right.id])
})

it('轮数在双方正常行动后增加，连续额外回合沿用同一轮', () => {
  const state = match()
  const end = { type: 'END_TURN' } as const
  state.players.p2.extraTurns = 1
  const p2 = use(state, end)
  expect(roundNumber(p2)).toBe(1)
  const extra = use(p2, end)
  expect(extra.active).toBe('p2')
  expect(roundNumber(extra)).toBe(1)
  expect(roundNumber(use(extra, end))).toBe(2)
})

it('乌列阵亡先进入三层休眠，技能发动后才减至两层', () => {
  const state = match('wulie')
  const source = alive(state.players.p1.units[0])
  kill(state, 'p1', source)
  const [death, skill, reduction] = state.history
  expect(death).toMatchObject({ type: 'DEATH', result: { sleep: 3 } })
  expect(skill).toMatchObject({ type: 'SKILL_EFFECT', parentId: death.id, sourceId: source.id })
  expect(reduction).toMatchObject({ type: 'REMOVE_SLEEP', parentId: skill.id, result: { before: 3, after: 2 } })
  expect(source.sleep).toBe(2)
  const opponentTurn = use(state, { type: 'END_TURN' })
  expect(opponentTurn.players.p1.units[0].sleep).toBe(2)
  const ownerTurn = use(opponentTurn, { type: 'END_TURN' })
  expect(ownerTurn.players.p1.units[0].sleep).toBe(1)
  const tick = ownerTurn.history.findLast(item => item.type === 'REMOVE_SLEEP')!
  expect(tick.message).toContain('回合开始')
  expect(ownerTurn.history.find(item => item.id === tick.parentId)?.type).toBe('TURN_START')
})

it('拉斐尔回合结束后逐次选目标和治疗，优先给受伤者', () => {
  const state = match('lafeier')
  alive(state.players.p1.units[0])
  state.players.p1.health = 20
  resolve(state, catalog, [event('TURN_END', 'p1')])
  expect(state.players.p1.health).toBe(26)
  expect(state.history.filter(item => item.type === 'HEAL')).toHaveLength(3)
})

it('拉贵尔只唤醒休眠最短的另一名己方随从', () => {
  const state = match('laguier')
  const [source, long, short] = state.players.p1.units
  dormant(long, 3)
  dormant(short, 1)
  kill(state, 'p1', alive(source))
  expect(short.status).toBe('ALIVE')
  expect(long.status).toBe('DORMANT')
})

it('沙利叶仅在本方回合的实际伤害后记录，六印记各布置一张权能之眼并关闭技能', () => {
  const state = match('shaliye')
  const source = alive(state.players.p1.units[0])
  source.marks!.count = 5
  armOwner(state, 'p2')
  hit(state, 'p1', 1, 'p2')
  expect(source.marks?.count).toBe(5)
  armOwner(state, 'p1')
  hit(state, 'p1', 1, 'p2')
  expect(source.marks).toBeUndefined()
  expect(state.players.p1.ciphers.map(item => item.definitionId)).toEqual([21, '21.1', '21.2', '21.3'].map(id))
})

it('沙利叶结算第六枚印记前没有愚忠加成，技能关闭后立即获得 +2/+2', () => {
  const initial = match('shaliye')
  alive(initial.players.p1.units[0]).marks!.count = 5
  const state = play(initial, { id: 'loyalty', definitionId: 'avalon-16' })
  const owner = state.players.p1
  const source = owner.units[0]
  const stats = () => [currentAttack(state, owner, source, catalog), maxHealthOf(source), source.currentHealth]
  expect(hasLoyalty(owner, source, catalog)).toBe(false)
  expect(stats()).toEqual([6, 6, 6])

  hit(state, 'p1', 1, 'p2')
  expect(source.marks).toBeUndefined()
  expect(owner.ciphers).toHaveLength(4)
  expect(hasLoyalty(owner, source, catalog)).toBe(true)
  expect(stats()).toEqual([8, 8, 8])
})

it('沙利叶在密文区接近满位时按原码保留已布置牌，销毁无法放置的权能之眼', () => {
  const state = match('shaliye')
  const source = alive(state.players.p1.units[0])
  source.marks!.count = 5
  for (const number of [10, 11, 13]) cipher(state, number)
  hit(state, 'p1', 1, 'p2')
  expect(state.players.p1.ciphers.map(card => card.definitionId)).toEqual([10, 11, 13, 21].map(id))
  expect(state.players.p1.destroyed.map(card => card.definitionId)).toEqual(['21.1', '21.2', '21.3'].map(id))
})

it('雷米尔在休眠中监听唤醒、获得印记，阵亡按轮数和印记加减休眠', () => {
  const state = match('leimier')
  const target = dormant(state.players.p1.units[0], 2)
  const other = dormant(state.players.p1.units[1], 2)
  resolve(state, catalog, [event('WAKE', 'p1', other.id, [other.id], { forced: true })])
  expect(target.marks!.count).toBe(1)
  expect(target.sleep).toBe(1)
  state.round = 4
  kill(state, 'p1', alive(target))
  expect(target.sleep).toBe(6)
})

it.each([[0, 8], [3, 5], [7, 1], [8, 0], [9, 0]])('雷米尔在第五轮带 %i 枚印记阵亡，结算后休眠为 %i', (marks, sleep) => {
  const state = match('leimier')
  const remiel = alive(state.players.p1.units[0])
  state.round = 5
  remiel.marks!.count = marks
  hit(state, remiel.id, remiel.currentHealth, 'p2')
  const sequence = state.history.filter(record => record.sourceId === remiel.id &&
    ['DEATH', 'ADD_SLEEP', 'REMOVE_SLEEP', 'WAKE'].includes(record.type))
  expect(sequence.map(record => record.type)).toEqual([
    'DEATH', 'ADD_SLEEP', ...(marks ? ['REMOVE_SLEEP'] : []), ...(sleep === 0 ? ['WAKE'] : []),
  ])
  expect(sequence[0].result?.sleep).toBe(3)
  expect(sequence[1].settledValue).toBe(5)
  expect(remiel.sleep).toBe(sleep)
  expect(remiel.status).toBe(sleep === 0 ? 'ALIVE' : 'DORMANT')
  expect(remiel.marks!.count).toBe(marks + Number(sleep === 0))
})

it('敌方的合法唤醒可连锁唤醒雷米尔，每次真实唤醒只结算一枚印记', () => {
  const state = match('leimier')
  const remiel = dormant(state.players.p1.units[0], 1)
  const rival = dormant(foes(state)[0], 2)
  resolve(state, catalog, [event('WAKE', 'p2', rival.id, [rival.id], { forced: true })])
  expect(remiel.status).toBe('ALIVE')
  expect(rival.status).toBe('ALIVE')
  expect(remiel.marks!.count).toBe(2)
})

it('无效唤醒事件不能给雷米尔印记或减少休眠', () => {
  const state = match('leimier')
  const remiel = dormant(state.players.p1.units[0], 2)
  const rival = dormant(foes(state)[0], 2)
  const living = alive(foes(state)[1])
  resolve(state, catalog, [
    event('WAKE', 'p2', rival.id, [rival.id]),
    event('WAKE', 'p2', living.id, [living.id], { forced: true }),
  ])
  expect(state.history.filter(record => record.type === 'WAKE').map(record => record.status)).toEqual(['skipped', 'skipped'])
  expect(remiel.marks!.count).toBe(0)
  expect(remiel.sleep).toBe(2)
})

it('雷米尔沉默时，即使印记够用也不能以阵亡技能立刻唤醒', () => {
  const state = match('leimier')
  const remiel = alive(state.players.p1.units[0])
  state.round = 5
  remiel.marks!.count = 8
  remiel.silencedUntilCleanse = true
  kill(state, 'p1', remiel)
  expect(remiel).toMatchObject({ status: 'DORMANT', sleep: 3, marks: { count: 8 } })
  expect(state.history.some(record => record.type === 'WAKE')).toBe(false)
})

it('天使的救济在释放和当前回合结束时各治疗等于目标生命上限的量', () => {
  const state = match()
  const target = alive(state.players.p1.units[0], 1)
  const next = play(state, card(1), target.id)
  expect(next.players.p1.units[0].currentHealth).toBe(target.baseMaxHealth)
  next.players.p1.units[0].currentHealth = 1
  resolve(next, catalog, [event('TURN_END', 'p1')])
  expect(next.players.p1.units[0].currentHealth).toBe(target.baseMaxHealth)
})

it('原罪两次独立抽样，敌方只剩一张牌时可以复制同一张两次', () => {
  const state = match()
  const originals = [classic('05')]
  state.players.p2.deck = originals
  const next = play(state, card(2))
  expect(next.players.p2.deck).toEqual(originals)
  expect(next.players.p1.hand.map(item => item.definitionId).sort()).toEqual(['classic-05', 'classic-05'])
  expect(next.players.p1.hand.every(item => item.derived)).toBe(true)
})

it('永恒封印可以增加任意正层数的休眠，然后照常减少耐久', () => {
  const state = play(match(), card(3))
  const enemy = dormant(foes(state)[0], 3)
  resolve(state, catalog, [event('TURN_END', 'p1')])
  expect(enemy.sleep).toBe(4)
  expect(state.players.p1.image?.durability).toBe(2)
})

it('裁决在费用数值窗口翻倍，按原码可让二点余能支付四点', () => {
  const state = match()
  cipher(state, 4)
  armOwner(state, 'p2')
  state.players.p2.burden.PLAY_CARD = 1
  state.players.p2.energy = 2
  const waiting = play(state, classic('01'))
  expect(waiting.pendingChoice?.owner).toBe('p1')
  const next = choose(waiting)
  expect(next.players.p2.energy).toBe(-2)
  expect(next.history.find(item => item.type === 'SPEND_ENERGY')).toMatchObject({ originalValue: 2, settledValue: 4 })
})

it('下凡只允许唤醒不超过两层的目标', () => {
  const state = match()
  const eligible = dormant(state.players.p1.units[0], 2)
  const illegal = dormant(state.players.p1.units[1], 3)
  state.players.p1.hand.push(card(5))
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: id(5), targetId: illegal.id }).ok).toBe(false)
  const next = use(state, { type: 'PLAY_CARD', cardId: id(5), targetId: eligible.id })
  expect(next.players.p1.units[0].status).toBe('ALIVE')
})

it('哈米吉多顿按己方存活数抽同量敌方目标，直接消灭无视坚韧', () => {
  const state = match()
  alive(state.players.p1.units[0]).tough = true
  foe(state, 0)
  foe(state, 1)
  const next = play(state, card(6))
  expect(next.players.p1.units[0].status).toBe('DORMANT')
  expect(next.players.p2.units.filter(unit => unit.status === 'DORMANT')).toHaveLength(1)
})

it.each(['p1', 'p2'] as const)('哈米吉多顿从回合外左位开始交错结算六次阵亡（%s 的回合）', active => {
  const state = match()
  state.active = active
  const inside = state.players[active]
  const outside = state.players[active === 'p1' ? 'p2' : 'p1']
  for (const player of [inside, outside]) {
    for (const unit of player.units) alive(unit)
    player.slots = { left: player.slots.right, middle: player.slots.left, right: player.slots.middle }
    for (const lane of lanes) player.units.find(unit => unit.id === player.slots[lane])!.lane = lane
  }
  const next = play(state, card(6))
  const deaths = next.history.filter(item => item.type === 'DEATH')
  expect(deaths.map(item => item.targets[0])).toEqual([
    outside.slots.left, inside.slots.left, outside.slots.middle, inside.slots.middle, outside.slots.right, inside.slots.right,
  ])
  expect(deaths.every(item => item.status === 'resolved' && item.payload?.destroy === true)).toBe(true)
  const deathIds = new Set(deaths.map(item => item.id))
  const trace = next.eventTrace.slice(state.eventTrace.length).filter(item => deathIds.has(item.eventId) &&
    (item.kind === 'resolved' || item.kind === 'stage' && item.stage === 'when'))
  expect(trace.map(item => [item.eventId, item.kind])).toEqual(deaths.flatMap(item => [[item.id, 'stage'], [item.id, 'resolved']]))
  expect(Object.values(next.players).flatMap(player => player.units).map(unit => unit.status)).toEqual(Array(6).fill('DORMANT'))
})

it('神的旨意摧毁两个密文和敌方影像并送入各自弃牌堆', () => {
  const state = match()
  for (const number of [4, 10, 17]) cipher(state, number, 'p2')
  state.players.p2.image = { card: card(3), durability: 3 }
  const next = play(state, card(7))
  expect(next.players.p2.ciphers).toHaveLength(1)
  expect(next.players.p2.image).toBeNull()
  expect(next.history.filter(item => item.type === 'CIPHER_DESTROY')).toHaveLength(2)
  expect(next.history.filter(item => item.type === 'CARD_DESTROY')).toHaveLength(0)
  expect(next.players.p2.discard).toHaveLength(3)
})

it('吗哪雨只在本回合把首次己方正值治疗翻倍', () => {
  const state = play(match(), card(8))
  state.players.p1.health = 20
  hp(state, 'p2', 2)
  hp(state, 'p1', 2)
  hp(state, 'p1', 2)
  expect(state.players.p1.health).toBe(26)
})

it('坚守伊甸大门增加3生命并授予玄惑', () => {
  const state = match()
  const target = alive(state.players.p1.units[0])
  const next = play(state, card(9), target.id)
  expect(next.players.p1.units[0].taunt).toBe(true)
  expect(maxHealthOf(next.players.p1.units[0])).toBe(maxHealthOf(target) + 3)
})

it('禁果在敌方对其自己阵营使用牌后造成7点卡牌伤害', () => {
  const state = match()
  cipher(state, 10)
  armOwner(state, 'p2')
  state.players.p2.health = 20
  const waiting = play(state, classic('10'), 'p2')
  expect(waiting.players.p2.health).toBe(28)
  expect(choose(waiting).players.p2.health).toBe(21)
})

it('洗礼按发动前密文数量判定，取消音轨并把同一实例放回其牌堆', () => {
  const state = match()
  cipher(state, 11)
  armOwner(state, 'p2')
  const played = classic('01', 'baptized')
  const waiting = play(state, played)
  const next = choose(waiting)
  expect(next.players.p2.deck).toContainEqual(played)
  expect(next.players.p2.hand).toEqual([])
  expect(next.players.p2.discard).toEqual([])
  expect(next.history.some(item => item.type === 'DRAW')).toBe(false)
})

it('洗礼遇到满牌堆时销毁被无效的牌，后续步骤不会布置为影像', () => {
  const state = match()
  cipher(state, 11)
  armOwner(state, 'p2')
  state.players.p2.deck = Array.from({ length: 40 }, (_, index) => classic('01', 'deck-' + index))
  const negated = classic('01', 'returned-to-full-deck')
  const next = choose(play(state, negated))
  expect(next.players.p2.deck).toHaveLength(40)
  expect(next.players.p2.destroyed).toEqual([negated])
  expect(next.players.p2.image).toBeNull()
})

it('圣光庇佑取消敌方攻击并改为牌手来源的4点伤害', () => {
  const state = match()
  armOwner(state, 'p2')
  cipher(state, 12)
  const target = alive(state.players.p1.units[0])
  declaredAttack(state, 'p2', foe(state))
  const next = choose(state)
  expect(next.players.p1.units[0].currentHealth).toBe(target.currentHealth)
  expect(next.players.p1.health).toBe(36)
  expect(next.history.find(item => item.type === 'RECEIVE_DAMAGE')?.sourceId).toBe('p1')
})

it('烈焰之剑在低血且敌方付款后造成伤害，场上另有密文时回合末重新布置', () => {
  const state = match()
  cipher(state, 13)
  cipher(state, 17)
  armOwner(state, 'p2')
  state.players.p1.health = 15
  const next = choose(play(state, classic('01')))
  expect(next.players.p2.health).toBe(36)
  resolve(next, catalog, [event('TURN_END', 'p2')])
  expect(next.players.p1.ciphers.at(-1)).toMatchObject({ definitionId: id(13), derived: true })
})

it('仲裁之刻在己方指向牌完成后触发消灭，并随回合结束失效', () => {
  let state = match()
  const target = alive(state.players.p1.units[0])
  state = play(state, card(14))
  state = play(state, classic('07'), target.id)
  expect(state.players.p1.units[0].status).toBe('DORMANT')
  resolve(state, catalog, [event('TURN_END', 'p1')])
  expect(state.timedEffects).toEqual([])
})

it('烙印给有印记上限的随从加一枚印记并抽一张牌', () => {
  const state = match('luxifa')
  const unit = alive(state.players.p1.units[0])
  const next = play(state, card(15), unit.id)
  expect(next.players.p1.units[0].marks!.count).toBe(1)
  expect(next.players.p1.hand).toHaveLength(1)
})

it('烙印可以给没有印记上限的巴亚尔加印记，但不能指定没有印记栏的随从', () => {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['wulin-bayard', 'knights-kai', 'gods-luxifa'] }, p2: sampleDeck,
  }, 83)
  const [bayard, kai, lucifer] = state.players.p1.units.map(unit => alive(unit))
  lucifer.cardImmune = true
  state.players.p1.hand = [card(15)]
  state.players.p1.energy = 9
  const verdict = validate(state, catalog, { type: 'PLAY_CARD', cardId: id(15) })
  expect(verdict.candidates).toEqual([{ playerId: 'p1', unitId: bayard.id }])
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: id(15), targetId: kai.id }).ok).toBe(false)
  const next = use(state, { type: 'PLAY_CARD', cardId: id(15), targetId: bayard.id })
  expect(next.players.p1.units[0].marks).toMatchObject({ count: 1, limit: undefined })
  expect(next.players.p1.hand).toHaveLength(1)
})

it.each([19, 20])('烙印可指定莫德雷德，阵亡时仍按弃牌堆中实际的 %i 种音轨结算', count => {
  const state = createMatch(catalog, {
    p1: sampleDeck, p2: { ...sampleDeck, units: ['knights-modeleide', ...sampleDeck.units.slice(0, 2)] },
  }, 83)
  const mordred = alive(state.players.p2.units[0])
  state.players.p1.hand = []
  state.players.p1.energy = 9
  state.players.p2.discard = Object.values(catalog.cards).filter(def => def.type === 'audio' && !def.derivedOnly)
    .slice(0, count).map(def => ({ id: def.id, definitionId: def.id }))
  const next = play(state, card(15), mordred.id)
  const target = next.players.p2.units[0]
  expect(target.marks).toBeUndefined()
  expect(next.players.p1.hand).toHaveLength(1)
  kill(next, 'p2', target)
  expect(next.winner).toBe(count === 20 ? 'p2' : null)
})

it('神明的注视给予回避直到释放者回合开始', () => {
  const state = match()
  const source = alive(state.players.p1.units[0])
  const attacker = foe(state, 0)
  const next = play(state, card(16), source.id)
  expect(attackTargets(next, 'p2', attacker, catalog)).toEqual([{ playerId: 'p1' }])
  resolve(next, catalog, [event('TURN_START', 'p1')])
  expect(attackTargets(next, 'p2', attacker, catalog)[0].unitId).toBe(source.id)
})

it('十一税在实际扣血前替代伤害并使影像走减耐久事件', () => {
  const state = match()
  armOwner(state, 'p2')
  cipher(state, 17)
  state.players.p1.image = { card: card(3), durability: 2 }
  hit(state, 'p1', 7, 'p2')
  const next = choose(state)
  expect(next.players.p1.health).toBe(40)
  expect(next.players.p1.image?.durability).toBe(1)
})

it('神助摧毁本方剩余密文，复制包括刚布置者在内的敌方密文', () => {
  const state = match()
  cipher(state, 18)
  cipher(state, 10)
  cipher(state, 4, 'p2')
  armOwner(state, 'p2')
  const next = choose(play(state, card(13)))
  expect(next.players.p1.discard.map(item => item.definitionId)).toContain(id(10))
  expect(next.players.p1.ciphers.map(item => item.definitionId)).toEqual([id(4), id(13)])
  expect(next.players.p2.ciphers.map(item => item.definitionId)).toEqual([id(4), id(13)])
  expect(next.players.p1.ciphers.every(item => item.derived)).toBe(true)
})

it('瓶装精魄可治疗自己或给予合法随从一次坚韧', () => {
  const state = match()
  state.players.p1.health = 20
  const self = play(structuredClone(state), card(20), 'p1')
  expect(self.players.p1.health).toBe(25)
  const foeUnit = foe(state)
  const ally = play(state, card(20), foeUnit.id)
  expect(ally.players.p2.units[2].tough).toBe(true)
})

it('庇佑在低血时替代攻击并重布同名密文', () => {
  const state = match()
  armOwner(state, 'p2')
  state.players.p1.health = 20
  cipher(state, 21)
  declaredAttack(state, 'p2', foe(state))
  const next = choose(state)
  expect(next.players.p1.health).toBe(16)
  expect(next.players.p1.ciphers.map(item => item.definitionId)).toEqual([id(21)])
})

it('恩泽在受到伤害时抽音轨并重布同名密文', () => {
  const state = match()
  armOwner(state, 'p2')
  state.players.p1.health = 15
  cipher(state, '21.1')
  state.players.p1.deck = [classic('12'), classic('01')]
  hit(state, 'p1', 1, 'p2')
  const next = choose(state)
  expect(next.players.p1.hand.map(item => item.definitionId)).toEqual(['classic-01'])
  expect(next.players.p1.ciphers.map(item => item.definitionId)).toEqual([id('21.1')])
})

it('降罚响应任一方抽牌并重布同名密文', () => {
  const state = match()
  armOwner(state, 'p2')
  state.players.p1.health = 10
  cipher(state, '21.2')
  resolve(state, catalog, [event('DRAW', 'p2')])
  const next = choose(state)
  expect(next.players.p2.health).toBe(36)
  expect(next.players.p1.ciphers.map(item => item.definitionId)).toEqual([id('21.2')])
  expect(next.players.p2.hand).toHaveLength(1)
})

it('绝杀修改当前伤害的数值，重新布置后不在同一次事件上重复触发', () => {
  const state = match()
  armOwner(state, 'p2')
  state.players.p1.health = 5
  const target = foe(state, 2, 120)
  cipher(state, '21.3')
  hit(state, target.id, 1)
  const next = choose(state)
  expect(next.players.p2.units[2].currentHealth).toBe(20)
  expect(next.players.p1.ciphers.map(item => item.definitionId)).toEqual([id('21.3')])
  expect(next.history.filter(item => item.type === 'CIPHER_TRIGGER')).toHaveLength(1)
})
