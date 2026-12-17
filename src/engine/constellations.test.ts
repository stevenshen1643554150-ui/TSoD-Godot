import { expect, it } from 'vitest'
import { battleCatalog, collection, sampleDeck } from '../data/collection'
import { readDecks } from '../data/localDecks'
import { validate } from './actions'
import { chooseAiAction } from './ai'
import { diceChances, diceWeightsFor, dieSize, dieWeightsWithProbability, weightedDieFace, weightHigherFaces, type DiceSize } from './dice'
import { act, createMatch, event, resolve } from './game'
import { attackOf, maxHealthOf, type Action, type Card, type GameState, type Player } from './model'
import type { PlayerId } from './events'
import { exportTesterSnapshot, importTesterSnapshot, runTesterEvent } from './tester'
import { unitArtworkId } from '../ui/unitArtworkId'

const catalog = battleCatalog
const pack = (number: string | number) => 'constellations-' + number
const card = (definitionId: string, id = definitionId): Card => ({ id, definitionId })
function match(tag?: string) {
  const units = tag ? [pack(tag), ...sampleDeck.units.slice(0, 2)] : sampleDeck.units
  const state = createMatch(catalog, { p1: { ...sampleDeck, units }, p2: sampleDeck }, 48)
  for (const player of Object.values(state.players)) {
    player.energy = 100
    player.hand = []
  }
  return state
}
function perform(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, number: string | number, targetId?: string) {
  const id = pack(number) + '-' + state.history.length
  state.players[state.active].hand.unshift(card(pack(number), id))
  return perform(state, { type: 'PLAY_CARD', cardId: id, targetId })
}
function choose(state: GameState, id = state.pendingChoice!.options[0].id) {
  return perform(state, { type: 'CHOOSE_OPTION', optionId: id })
}
function force(player: Player, face: number) {
  player.diceWeights = Array.from({ length: dieSize(player.diceSize) }, (_, index) => Number(index + 1 === face))
}
function roll(state: GameState, playerId: PlayerId = 'p1') { resolve(state, catalog, [event('ROLL_DICE', playerId)]) }

it('骰点可设置精确百分比，剩余点数维持原有相对概率，投骰按小数权重采样', () => {
  const state = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 19)
  const player = state.players.p1
  player.diceWeights = [0, 2, 1, 1, 1, 1]
  player.diceWeights = dieWeightsWithProbability(player, 1, .4)
  const chances = diceChances(player)
  expect(chances[0]).toMatchObject({ face: 1, probability: expect.closeTo(.4) })
  expect(chances[1].probability / chances[2].probability).toBeCloseTo(2)
  expect(weightedDieFace(diceWeightsFor(player), .399)).toBe(1)
  expect(weightedDieFace(diceWeightsFor(player), .401)).toBe(2)
  expect(state.players.p2.diceWeights).toBeUndefined()
})

it('骰点可以设为必出，缩小骰子时若没有可投出的点数则使用等概率', () => {
  const state = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 19)
  const player = state.players.p1
  player.diceSize = 20
  player.diceWeights = dieWeightsWithProbability(player, 20, 1)
  roll(state, 'p1')
  expect(state.history.find(record => record.type === 'ROLL_DICE')?.settledValue).toBe(20)
  player.diceSize = 6
  expect(diceWeightsFor(player)).toEqual(Array(6).fill(1))
  player.diceSize = 20
  player.diceWeights = dieWeightsWithProbability(player, 20, .5)
  expect(diceChances(player)[19].probability).toBeCloseTo(.5)
  expect(diceChances(player)[0].probability).toBeCloseTo(.5 / 19)
})
function setupImage(player: Player, id: number, durability = 3) { player.image = { card: card(pack(id)), durability } }
function setupCipher(player: Player, id: number) { player.ciphers = [card(pack(id))] }
function harm(state: GameState, targetId: string, amount: number) {
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [targetId], { amount, damageSource: 'CARD_DAMAGE' })])
}

it('构筑可使用十二星座普通牌，独立衍生牌和创世之灵不在构筑池', () => {
  const entries = collection.filter(entry => entry.pack === 'constellations')
  expect(entries.filter(entry => entry.kind === 'unit' && entry.playable)).toHaveLength(12)
  expect(entries.filter(entry => entry.kind !== 'unit' && entry.playable)).toHaveLength(18)
  expect(catalog.cards[pack('17.1')].derivedOnly).toBe(true)
  expect(catalog.cards[pack('20')].derivedOnly).toBe(true)
  const saved = JSON.stringify([{ id: 'one', name: '旧套牌', units: ['gods-chuangshizhiling', pack('jvxiezuo')], cards: [] }])
  const storage = { getItem: () => saved, setItem: () => {} }
  expect(readDecks(storage)[0].units).toEqual([pack('jvxiezuo')])
})

it('初始骰子等权1至6，测试员投骰归指定牌手且可由快照和种子复现', () => {
  const state = match()
  const weights = diceWeightsFor(state.players.p1)
  expect(Array.from({ length: 6 }, (_, i) => weightedDieFace(weights, (i + .5) / 6))).toEqual([1, 2, 3, 4, 5, 6])
  const saved = importTesterSnapshot(exportTesterSnapshot(state), catalog)
  const request = { type: 'ROLL_DICE', playerId: 'p2', targetId: 'p2', amount: 1 } as const
  const next = runTesterEvent(state, catalog, request)
  expect(next).toEqual(runTesterEvent(saved, catalog, request))
  const result = next.history.at(-1)!
  expect(result).toMatchObject({ type: 'ROLL_DICE', playerId: 'p2', status: 'resolved', result: { dieSize: 6 } })
  expect(result.settledValue).toBeGreaterThanOrEqual(1)
  expect(result.settledValue).toBeLessThanOrEqual(6)
  expect(next.eventTrace.filter(trace => trace.eventId === result.id && trace.kind === 'stage').map(trace => trace.stage))
    .toEqual(['when', 'resolve', 'after', 'post'])
})

it('射手座换位后增加印记，对新的对位随从造成印记数伤害', () => {
  const state = match('sheshouzuo')
  const ally = state.players.p1.units[0]
  const target = state.players.p2.units[1]
  ally.status = target.status = 'ALIVE'
  const next = perform(state, { type: 'SWAP', lane: 'left' })
  expect(next.players.p1.units[0].marks?.count).toBe(1)
  expect(next.players.p2.units[1].currentHealth).toBe(target.baseMaxHealth - 1)
})

it.each([
  [3, false, false], [4, false, true], [5, false, true], [4, true, false],
] as const)('射手座技能命中 %i 生命的目标，格挡 %s，第三张卡绘解锁 %s', (health, block, unlock) => {
  const state = match('sheshouzuo')
  const archer = state.players.p1.units[0]
  const target = state.players.p2.units[1]
  Object.assign(archer, { status: 'ALIVE', marks: { count: 4 } })
  Object.assign(target, { status: 'ALIVE', baseMaxHealth: 4, currentHealth: health, block,
    temporaryHealthModifier: Math.max(0, health - 4) })
  const next = perform(state, { type: 'SWAP', lane: 'left' })
  const finished = next.players.p1.units[0]
  expect(finished.sagittariusArtUnlocked).toBe(unlock ? true : undefined)
  expect(unitArtworkId(finished)).toBe(pack(unlock ? 'sheshouzuo-art-3' : 'sheshouzuo-art-2'))
  if (unlock) {
    finished.marks!.count = 0
    expect(unitArtworkId(finished)).toBe(pack('sheshouzuo-art-3'))
  }
})

it('摩羯座在阵亡后生成点缀星云，点缀星云强化目标', () => {
  const state = match('mojiezuo')
  const [unit, ally] = state.players.p1.units
  unit.status = ally.status = 'ALIVE'
  harm(state, unit.id, 20)
  const token = state.players.p1.hand[0]
  expect(token).toMatchObject({ definitionId: pack(20), derived: true })
  const used = perform(state, { type: 'PLAY_CARD', cardId: token.id, targetId: ally.id })
  expect(used.players.p1.units[1]).toMatchObject({ temporaryAttackModifier: 2, temporaryHealthModifier: 4 })
})

it('水瓶座从己方治疗获得印记，在伤害数值窗口消耗印记保护其他角色', () => {
  const state = match('shuipingzuo')
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  state.players.p1.health = 30
  resolve(state, catalog, [event('HEAL', 'p1', 'p1', ['p1'], { amount: 2 })])
  expect(unit.marks?.count).toBe(1)
  harm(state, 'p1', 3)
  expect(state.players.p1.health).toBe(30)
  expect(unit.marks?.count).toBe(0)
  const hit = state.history.find(item => item.type === 'RECEIVE_DAMAGE')!
  expect(hit.handledTriggers).toEqual([expect.objectContaining({ stage: 'numeric' })])
})

it('狮子座在无存活相邻随从时有暴走，有相邻随从时命令其攻打同一目标', () => {
  const state = match('shizizuo')
  const [lion, ally] = state.players.p1.units
  const enemy = state.players.p2.units[0]
  lion.status = 'ALIVE'
  Object.assign(enemy, { status: 'ALIVE', definitionId: 'classic-as', baseAttack: 1, currentHealth: 20 })
  lion.attacks = 1
  const action = { type: 'ATTACK', unitId: lion.id } as const
  expect(validate(state, catalog, action).ok).toBe(true)
  ally.status = 'ALIVE'
  expect(validate(state, catalog, action).ok).toBe(false)
  lion.attacks = 0
  const next = perform(state, action)
  const strikes = next.history.filter(item => item.type === 'ATTACK')
  expect(strikes.map(item => [item.sourceId, item.targets[0]])).toEqual([[lion.id, enemy.id], [ally.id, enemy.id]])
})

it('金牛座换位后对右邻减休眠，将恰好一层休眠的敌方对位增加一层', () => {
  const state = match('jinniuzuo')
  const own = state.players.p1.units
  const enemy = state.players.p2.units[1]
  own[0].status = 'ALIVE'
  own[2].status = enemy.status = 'DORMANT'
  own[2].sleep = 3
  enemy.sleep = 1
  const next = perform(state, { type: 'SWAP', lane: 'left' })
  expect(next.players.p1.units[2].sleep).toBe(2)
  expect(next.players.p2.units[1].sleep).toBe(2)
  expect(next.history.find(item => item.type === 'SKILL_EFFECT' && item.sourceId === own[0].id)?.targets)
    .toEqual([own[2].id, enemy.id])
})

it('金牛座无有效换位目标时不创建技能事件，也不消耗凯文博士的记录器', () => {
  const state = match('jinniuzuo')
  const bull = state.players.p1.units[0]
  const doctor = state.players.p1.units[1]
  const neighbor = state.players.p1.units[2]
  const opposite = state.players.p2.units[1]
  bull.status = 'ALIVE'
  Object.assign(doctor, { definitionId: 'classic-kc', status: 'ALIVE' })
  neighbor.status = opposite.status = 'DORMANT'
  neighbor.sleep = 0
  opposite.sleep = 2
  const armed = perform(state, { type: 'ACTIVE_SKILL', unitId: doctor.id })
  expect(armed.skillRecorders).toHaveLength(1)
  const next = perform(armed, { type: 'SWAP', lane: 'left' })
  expect(next.history.some(item => item.type === 'SKILL_EFFECT' && item.sourceId === bull.id)).toBe(false)
  expect(next.history.some(item => item.type === 'SKILL_RECORD')).toBe(false)
  expect(next.skillRecorders).toEqual(armed.skillRecorders)
})

it('白羊座在己方密文成功置场后成长，包括从弃牌堆置场', () => {
  const state = match('baiyangzuo')
  expect(state.players.p1.units[0]).toMatchObject({ baseAttack: 4, baseMaxHealth: 7 })
  state.players.p1.units[0].status = 'ALIVE'
  const after = play(state, 1)
  expect(after.players.p1.units[0]).toMatchObject({ temporaryAttackModifier: 1, temporaryHealthModifier: 1 })
  const discarded = card(pack(3))
  after.players.p1.discard.push(discarded)
  resolve(after, catalog, [event('PLACE_CIPHER', 'p1', 'p1', [discarded.id], { card: discarded, fromDiscard: true })])
  const enemyCipher = card(pack(2))
  resolve(after, catalog, [event('PLACE_CIPHER', 'p2', 'p2', [enemyCipher.id], { card: enemyCipher })])
  expect(after.players.p1.units[0]).toMatchObject({ temporaryAttackModifier: 2, temporaryHealthModifier: 2 })
  expect(after.players.p1.ciphers.map(item => item.definitionId)).toEqual([pack(1), pack(3)])
  expect(after.players.p2.ciphers).toHaveLength(1)
})

it.each([false, true])('密文满场，置场尝试触发置场时但不触发白羊座（强制置场：%s）', force => {
  const state = match('baiyangzuo')
  const player = state.players.p1
  const [aries, watcher] = player.units
  aries.status = watcher.status = 'ALIVE'
  player.ciphers = [pack(1), pack(2), pack(3), 'classic-13'].map(id => card(id))
  const attempted = card('wulin-9')
  const manual = card('wulin-9', 'manual-cipher')
  player.hand.push(manual)
  expect(validate(state, catalog, { type: 'PLAY_CARD', cardId: manual.id })).toMatchObject({ ok: false, reason: '密文区已满。' })
  const listenerCatalog = {
    ...catalog, units: {
      ...catalog.units, [watcher.definitionId]: { ...catalog.units[watcher.definitionId], skills: {
        passive: [{ event: 'PLACE_CIPHER', stage: 'when', scope: 'owner',
          effect: { handler: 'modifyStats', target: 'source', stats: { attack: 1, health: 0 } } }],
      } },
    },
  } satisfies typeof catalog
  resolve(state, listenerCatalog, [event('PLACE_CIPHER', 'p1', 'p1', [attempted.id], { card: attempted, force })])
  expect(watcher.temporaryAttackModifier).toBe(1)
  expect(aries).toMatchObject({ temporaryAttackModifier: 0, temporaryHealthModifier: 0 })
  expect(player.ciphers).toHaveLength(4)
  expect(player.destroyed.some(item => item.id === attempted.id)).toBe(force)
  expect(state.history.find(item => item.type === 'PLACE_CIPHER')).toMatchObject({ status: 'skipped' })
})

it('双子座以攻击造成的生命损失为牌手治疗', () => {
  const state = match('shuangzizuo')
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  state.players.p1.health = 22
  const next = perform(state, { type: 'ATTACK', unitId: unit.id })
  expect(next.players.p1.health).toBe(28)
})

it('天秤座只为本回合第一张牌提供4点卡牌伤害', () => {
  const state = match('tianchengzuo')
  const unit = state.players.p2.units[0]
  unit.status = 'ALIVE'
  unit.currentHealth = 18
  unit.permanentHealthModifier = 12
  state.players.p1.units[0].status = 'ALIVE'
  force(state.players.p1, 2)
  const first = play(state, 8, unit.id)
  const second = play(first, 8, unit.id)
  expect(first.players.p2.units[0].currentHealth).toBe(12)
  expect(second.players.p2.units[0].currentHealth).toBe(10)
})

it('双鱼座在一次技能中选好手牌和弃牌堆的密文，且每次置场各触发一次', () => {
  const state = match('shuangyuzuo')
  const player = state.players.p1
  const [pisces, watcher, aries] = player.units
  pisces.status = watcher.status = aries.status = 'ALIVE'
  aries.definitionId = pack('baiyangzuo')
  const listenerCatalog = {
    ...catalog, units: {
      ...catalog.units, [watcher.definitionId]: { ...catalog.units[watcher.definitionId], skills: {
        passive: [{ event: 'PLACE_CIPHER', stage: 'after', scope: 'owner', effect: { handler: 'heal', amount: 2 } }],
      } },
    },
  } satisfies typeof catalog
  player.health = 20
  player.hand.push(card(pack(1)))
  player.discard.push(card(pack(1), 'duplicate-cipher'), card(pack(3)))

  const enemyCipher = card(pack(2), 'enemy-cipher')
  state.players.p2.hand.push(enemyCipher)
  resolve(state, listenerCatalog, [event('PLACE_CIPHER', 'p2', 'p2', [enemyCipher.id], { card: enemyCipher, fromHand: true })])
  expect(player.health).toBe(20)

  const result = act(state, listenerCatalog, { type: 'END_TURN' })
  if (!result.ok) throw new Error(result.error)
  const after = result.state
  expect(after.players.p1.ciphers.map(item => item.definitionId)).toEqual([pack(1), pack(3)])
  expect(after.players.p1.hand).toHaveLength(0)
  expect(after.players.p1.discard.map(item => item.id)).toEqual(['duplicate-cipher'])
  expect(after.history.filter(item => item.type === 'SKILL_EFFECT' && item.sourceId === pisces.id)).toHaveLength(1)
  expect(after.history.filter(item => item.type === 'HEAL' && item.sourceId === watcher.id)).toHaveLength(2)
  expect(after.players.p1.units[2]).toMatchObject({ temporaryAttackModifier: 2, temporaryHealthModifier: 2 })
  expect(after.players.p1.health).toBe(24)
})

it.each([
  { health: 21, existing: [], expected: [pack(1)] },
  { health: 20, existing: [pack(2), 'classic-13', 'wulin-9'], expected: [pack(2), 'classic-13', 'wulin-9', pack(1)] },
])('双鱼座事先根据 $health 点生命和当前槽位确定置场数量', ({ health, existing, expected }) => {
  const state = match('shuangyuzuo')
  const player = state.players.p1
  const pisces = player.units[0]
  pisces.status = 'ALIVE'
  player.health = health
  player.hand.push(card(pack(1)))
  player.discard.push(card(pack(3)))
  player.ciphers = existing.map(id => card(id))
  const after = perform(state, { type: 'END_TURN' })
  expect(after.players.p1.ciphers.map(item => item.definitionId)).toEqual(expected)
  expect(after.players.p1.discard.map(item => item.definitionId)).toEqual([pack(3)])
  expect(after.history.filter(item => item.type === 'PLACE_CIPHER' && item.sourceId === pisces.id)).toHaveLength(1)
})

it('处女座只监听所属牌手的6点，满36枚印记另开技能事件消灭敌方', () => {
  const state = match('chunvzuo')
  const player = state.players.p1
  player.units[0].status = 'ALIVE'
  force(player, 6)
  force(state.players.p2, 6)
  roll(state, 'p2')
  expect(player.units[0].marks?.count).toBe(0)
  for (let i = 0; i < 5; i++) roll(state)
  expect(player.units[0]).toMatchObject({ block: true, marks: { count: 30, limit: 36 } })
  roll(state)
  expect(state.winner).toBe('p1')
})

it('天蝎座复制其他己方随从收到的音轨，并严格限制每回合一次', () => {
  const state = match('tianxiezuo')
  const [scorpio, target] = state.players.p1.units
  scorpio.status = target.status = 'ALIVE'
  const first = perform({
    ...state, players: { ...state.players, p1: { ...state.players.p1, hand: [card('knights-2')] } },
  }, { type: 'PLAY_CARD', cardId: 'knights-2', targetId: target.id })
  expect(first.players.p1.units[0].temporaryAttackModifier).toBe(1)
  first.players.p1.hand.push(card('knights-2', 'second-use'))
  const next = perform(first, { type: 'PLAY_CARD', cardId: 'second-use', targetId: target.id })
  expect(next.players.p1.units[0].temporaryAttackModifier).toBe(1)
  expect(next.players.p1.units[1].temporaryAttackModifier).toBe(2)
})

it('下凡唤醒休眠队友时，天蝎座不发动，也不消耗本回合次数', () => {
  const state = match('tianxiezuo')
  const [scorpio, target] = state.players.p1.units
  scorpio.status = 'ALIVE'
  Object.assign(target, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  state.players.p1.hand.push(card('gods-5'), card('knights-2'))
  const woke = perform(state, { type: 'PLAY_CARD', cardId: 'gods-5', targetId: target.id })
  expect(woke.players.p1.units[1].status).toBe('ALIVE')
  expect(woke.history.some(event => event.type === 'SKILL_EFFECT' && event.sourceId === scorpio.id)).toBe(false)
  const copied = perform(woke, { type: 'PLAY_CARD', cardId: 'knights-2', targetId: target.id })
  expect(copied.players.p1.units[0].temporaryAttackModifier).toBe(1)
})

it('巨蟹座0攻不能普通攻击，获得攻击力后才投骰并逐点分配技能伤害', () => {
  const state = match('jvxiezuo')
  const crab = state.players.p1.units[0]
  crab.status = 'ALIVE'
  expect(act(state, catalog, { type: 'ATTACK', unitId: crab.id })).toMatchObject({ ok: false, error: '攻击力至少为 1。' })
  crab.temporaryAttackModifier = 1
  force(state.players.p1, 4)
  const next = perform(state, { type: 'ATTACK', unitId: crab.id })
  expect(next.players.p1.units[0].attacks).toBe(1)
  expect(next.players.p2.health).toBe(36)
  expect(next.history.find(item => item.type === 'ROLL_DICE')).toMatchObject({ playerId: 'p1', settledValue: 4 })
})

it('九星连诛响应己方随从阵亡并消灭敌方随从', () => {
  const state = match()
  state.active = 'p2'
  const ally = state.players.p1.units[0]
  const enemy = state.players.p2.units[0]
  ally.status = enemy.status = 'ALIVE'
  setupCipher(state.players.p1, 1)
  harm(state, ally.id, 20)
  const next = choose(state)
  expect(next.players.p2.units[0].status).toBe('DORMANT')
})

it('斗獬·荫庇先掷骰减伤，后续命中原码2、3、5才重新置场', () => {
  const state = match()
  state.active = 'p2'
  const owner = state.players.p1
  setupCipher(owner, 2)
  force(owner, 3)
  harm(state, 'p1', 5)
  const next = choose(state)
  expect(next.players.p1.health).toBe(38)
  expect(next.players.p1.ciphers).toHaveLength(0)
  next.players.p1.diceSize = 8
  force(next.players.p1, 7)
  roll(next)
  expect(next.players.p1.ciphers).toHaveLength(0)
  force(next.players.p1, 5)
  roll(next)
  expect(next.players.p1.ciphers[0]).toMatchObject({ definitionId: pack(2), derived: true })
})

it('蝴蝶效应响应己方牌手受伤，以卡牌伤害反击敌方牌手', () => {
  const state = match()
  state.active = 'p2'
  setupCipher(state.players.p1, 3)
  harm(state, 'p1', 7)
  const next = choose(state)
  expect(next.players.p1.health).toBe(33)
  expect(next.players.p2.health).toBe(33)
})

it('奎狼·复燃由两名牌手依次连掷，减休眠结束后才登记衍生奖励', () => {
  const state = match()
  for (const player of Object.values(state.players)) {
    player.units[0].status = 'DORMANT'
    player.units[0].sleep = 1
    force(player, 6)
  }
  const next = play(state, 4)
  expect(next.history.filter(item => item.type === 'ROLL_DICE').map(item => item.playerId)).toEqual(['p1', 'p1', 'p2', 'p2'])
  expect(next.players.p1.units[0].status).toBe('ALIVE')
  expect(next.players.p2.units[0].status).toBe('ALIVE')
  expect(next.players.p1.hand).toHaveLength(0)
  roll(next)
  expect(next.players.p1.hand[0]).toMatchObject({ definitionId: pack(4), derived: true })
})

it('奎狼·复燃掷出不足4点就停止该方连掷，双方不会交替投骰', () => {
  const state = match()
  const { p1, p2 } = state.players
  for (const player of [p1, p2]) {
    player.units[0].status = 'DORMANT'
    player.units[0].sleep = 2
  }
  force(p1, 3)
  force(p2, 4)
  const next = play(state, 4)
  expect(next.history.filter(item => item.type === 'ROLL_DICE').map(item => item.playerId)).toEqual(['p1', 'p2', 'p2', 'p2'])
  expect(next.players.p1.units[0].sleep).toBe(2)
  expect(next.players.p2.units[0].status).toBe('ALIVE')
})

it('狄安娜之辉改动同一个抽牌事件的牌堆顶和底', () => {
  const state = match()
  setupImage(state.players.p1, 5)
  const [top, second] = state.players.p1.deck
  resolve(state, catalog, [event('DRAW', 'p1')])
  const next = choose(state, second.id)
  expect(next.players.p1.hand).toEqual([second])
  expect(next.players.p1.deck.at(-1)).toEqual(top)
  expect(next.history.filter(item => item.type === 'DRAW')).toHaveLength(7)
})

it('角蛟·激变按骰点设定已损失生命，后续奇数投骰生成衍生牌', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  Object.assign(unit, { status: 'ALIVE', baseMaxHealth: 8, baseAttack: 7, currentHealth: 2, block: true })
  force(state.players.p1, 3)
  const next = play(state, 6, unit.id)
  const changed = next.players.p1.units[0]
  expect([attackOf(changed), changed.currentHealth, maxHealthOf(changed)]).toEqual([7, 5, 8])
  expect(changed.block).toBe(true)
  expect(next.history.some(record => ['HEAL', 'DEAL_DAMAGE', 'RECEIVE_DAMAGE'].includes(record.type))).toBe(false)
  expect(next.history.find(record => record.type === 'SET_LOST_HEALTH')?.result)
    .toEqual({ before: 2, after: 5, requestedLostHealth: 3, lostHealth: 3 })
  expect(next.players.p1.deck.some(item => item.definitionId === pack(6))).toBe(false)
  force(next.players.p1, 4)
  roll(next)
  expect(next.players.p1.deck.some(item => item.definitionId === pack(6))).toBe(false)
  force(next.players.p1, 3)
  roll(next)
  expect(next.players.p1.deck).toContainEqual(expect.objectContaining({ definitionId: pack(6), derived: true }))
})

it.each([[4, 6, 2], [6, 6, 0], [6, 5, -1]])('角蛟·激变掷 %i 点作用于 %i 生命上限，当前生命为 %i', (face, maximum, expected) => {
  const state = match()
  const unit = state.players.p2.units[0]
  Object.assign(unit, { status: 'ALIVE', baseMaxHealth: maximum, currentHealth: maximum, block: true, tough: true })
  force(state.players.p1, face)
  const next = play(state, 6, unit.id)
  const changed = next.players.p2.units[0]
  expect(changed.currentHealth).toBe(expected)
  expect(maxHealthOf(changed)).toBe(maximum)
  expect(next.history.some(record => ['DEAL_DAMAGE', 'RECEIVE_DAMAGE', 'DAMAGE_GUARD'].includes(record.type))).toBe(false)
  const assignment = next.history.find(record => record.type === 'SET_LOST_HEALTH')!
  expect(assignment.result).toMatchObject({ after: expected, lostHealth: face })
  expect(assignment.damageOutcome).toBeUndefined()
  const death = next.history.find(record => record.type === 'DEATH' && record.sourceId === unit.id)
  if (expected > 0) {
    expect(death).toBeUndefined()
    expect(changed).toMatchObject({ status: 'ALIVE', block: true, tough: true })
  } else {
    expect(changed.status).toBe('DORMANT')
    expect(death).toMatchObject({ parentId: assignment.id, status: 'resolved', payload: {} })
    expect(death?.payload.damageSource).toBeUndefined()
    expect(death?.payload.damageEventId).toBeUndefined()
  }
})

it('激变的下一次奇数奖励也接受八面骰的 7 点', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  force(state.players.p1, 2)
  const next = play(state, 6, unit.id)
  next.players.p1.diceSize = 8
  force(next.players.p1, 7)
  roll(next)
  expect(next.players.p1.deck).toContainEqual(expect.objectContaining({ definitionId: pack(6), derived: true }))
})

it('激变和巨蟹座同一连锁中，逐点伤害与直接斩杀分别归因', () => {
  const state = match('jvxiezuo')
  state.players.p1.units[0].status = 'ALIVE'
  const target = state.players.p2.units[0]
  Object.assign(target, { status: 'ALIVE', baseMaxHealth: 6, currentHealth: 6 })
  state.randomState = 0
  force(state.players.p1, 6)
  const next = play(state, 6, target.id)
  const hits = next.history.filter(item => item.type === 'RECEIVE_DAMAGE')
  const assignment = next.history.find(item => item.type === 'SET_LOST_HEALTH')!
  expect(hits).toHaveLength(6)
  expect(hits.every(hit => hit.sequence < assignment.sequence && !hit.damageOutcome?.kill)).toBe(true)
  const death = next.history.find(item => item.type === 'DEATH' && item.sourceId === target.id)!
  expect(death.parentId).toBe(assignment.id)
  expect(death.payload.damageEventId).toBeUndefined()
})

it('极光抽到后生成一张影像和一张密文，自身留在手牌', () => {
  const state = match()
  const owner = state.players.p1
  owner.deck.unshift(card(pack(7)))
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(owner.hand.map(item => catalog.cards[item.definitionId].type)).toEqual(['audio', 'cipher', 'image'])
  expect(owner.hand.slice(1).every(item => item.derived)).toBe(true)
})

it('井犴·陨星按骰点伤害，偶数奖励留到下一次匹配', () => {
  const state = match()
  const target = state.players.p2.units[0]
  target.status = 'ALIVE'
  force(state.players.p1, 2)
  const next = play(state, 8, target.id)
  expect(next.players.p2.units[0].currentHealth).toBe(target.currentHealth - 2)
  roll(next)
  expect(next.players.p1.deck.some(item => item.definitionId === pack(8) && item.derived)).toBe(true)
})

it('流星雨逐点分配到敌方随从', () => {
  const state = match()
  const target = state.players.p2.units[0]
  target.status = 'ALIVE'
  target.currentHealth = 18
  target.permanentHealthModifier = 12
  const next = play(state, 9)
  expect(next.players.p2.units[0].currentHealth).toBe(10)
  expect(next.players.p2.health).toBe(40)
})

it('灾星以敌方牌手身份释放所选音轨，再弃置原牌', () => {
  const state = match()
  state.players.p2.health = 20
  state.players.p2.hand.push(card('knights-5'))
  const next = choose(play(state, 10))
  expect(next.players.p2.discard.at(-1)?.definitionId).toBe('knights-5')
  expect(next.players.p2.hand).toHaveLength(0)
  expect(next.history.some(item => item.type === 'CARD_EFFECT' && item.playerId === 'p2')).toBe(true)
})

it.each([false, true])('借典焚书送入并释放古籍考证，有移出对局的牌：%s', archived => {
  let state = match()
  const ancient = card('yuepunk-16', 'ancient')
  const ownDraw = card('classic-04', 'own-draw')
  const rivalTop = card('classic-10', 'rival-top')
  const rivalRest = card('classic-01', 'rival-rest')
  const archivedCard = card('classic-02', 'archived-card')
  state.players.p1.deck = [ownDraw, card('classic-11', 'bottom'), ancient]
  state.players.p2.deck = [rivalTop, rivalRest]
  state.players.p2.hand = [card('classic-07'), card('classic-08')]
  if (archived) state.removedCards = [{ owner: 'p1', card: archivedCard }]

  state = play(state, 5)
  resolve(state, catalog, [event('DRAW', 'p1')])
  state = choose(state, ownDraw.id)
  expect(state.players.p1.deck[0]).toEqual(ancient)
  state.players.p1.hand.push(card('yuepunk-3'))
  state = perform(state, { type: 'PLAY_CARD', cardId: 'yuepunk-3' })
  state = choose(state, rivalTop.id)
  state = choose(state, rivalTop.id)
  expect(state.players.p2.hand).toContainEqual(ancient)

  state = choose(play(state, 10), ancient.id)
  expect(state.players.p2.discard.at(-1)).toEqual(ancient)
  expect(state.players.p2.destroyed).toContainEqual(rivalRest)
  expect(state.players.p2.deck.map(item => item.definitionId)).toEqual(archived ? [archivedCard.definitionId] : [])
  state = perform(state, { type: 'END_TURN' })
  expect(state.winner).toBe(archived ? null : 'p1')
})

it('占星只有猜中原版唯一敌方来源时才加入三张牌并伤害所有敌方角色', () => {
  const state = match()
  state.players.p2.deck = [card('knights-5')]
  state.players.p2.units[0].status = 'ALIVE'
  state.players.p2.units[2].status = 'ALIVE'
  const [right, middle, left] = state.players.p2.units
  right.lane = 'right'
  left.lane = 'left'
  state.players.p2.slots = { left: left.id, middle: middle.id, right: right.id }
  const viewed = play(state, 11)
  const view = viewed.pendingChoice!
  expect(view.continuation.kind).toBe('starChoice')
  const answer = view.continuation.kind === 'starChoice' ? view.continuation.answerId : ''
  const miss = choose(viewed, view.options.find(option => option.id !== answer)!.id)
  expect(miss.players.p2.health).toBe(40)
  const hit = choose(viewed, answer)
  expect(hit.players.p2.health).toBe(37)
  expect(hit.players.p2.units[0].currentHealth).toBe(3)
  expect(hit.history.slice(viewed.history.length).filter(item => item.type === 'RECEIVE_DAMAGE').map(item => item.targets[0]))
    .toEqual([left.id, right.id, 'p2'])
  expect(hit.players.p1.deck.filter(item => item.derived)).toHaveLength(3)
  const changed = structuredClone(viewed)
  const hidden = changed.pendingChoice!.continuation
  if (hidden.kind !== 'starChoice') throw new Error('占星应保留可恢复的续结算。')
  hidden.answerId = view.options.find(option => option.id !== answer)!.id
  expect(chooseAiAction(changed, catalog)).toEqual(chooseAiAction(viewed, catalog))
})

it('星罚猜中时为目标下一次真实支付多计1能量并翻倍负担', () => {
  const state = match()
  let next = choose(play(state, 12), 'PLAY_CARD')
  next = perform(next, { type: 'END_TURN' })
  next.players.p2.energy = 1
  const tested = play(next, 4)
  expect(tested.players.p2).toMatchObject({ energy: -1, burden: { PLAY_CARD: 2 } })
  expect(tested.history.find(item => item.type === 'SPEND_ENERGY' && item.playerId === 'p2')?.settledValue).toBe(2)
})

it('斗转星移按抽到的牌型逐层减少耐久，摧毁时伤害当前回合牌手', () => {
  const state = match()
  const player = state.players.p1
  state.active = 'p2'
  setupImage(player, 13, 2)
  state.players.p2.deck.unshift(card(pack(14)))
  resolve(state, catalog, [event('DRAW', 'p2')])
  expect(state.players.p2.health).toBe(25)
  expect(player.image).toBeNull()
  expect(state.history.filter(item => item.type === 'IMAGE_DECAY')).toHaveLength(2)
})

it('守护星为高于本次点数的每个合法骰面加1权重，多次触发累计', () => {
  const player = match().players.p1
  weightHigherFaces(player, 4, 6)
  expect(player.diceWeights).toEqual([1, 1, 1, 1, 2, 2])
  expect(weightedDieFace(diceWeightsFor(player), (4 - .5) / 8)).toBe(4)
  expect(weightedDieFace(diceWeightsFor(player), (4 + .5) / 8)).toBe(5)
  weightHigherFaces(player, 4, 6)
  expect(player.diceWeights).toEqual([1, 1, 1, 1, 3, 3])
})

it('旧快照的超出面数权重不参与六面骰，守护星掷到6点不增加骰面', () => {
  const state = match()
  const { p1, p2 } = state.players
  setupImage(p1, 14, 4)
  force(p1, 6)
  p1.diceWeights!.push(...Array(14).fill(99))
  const restored = importTesterSnapshot(exportTesterSnapshot(state), catalog)
  roll(restored)
  expect(restored.history.find(item => item.type === 'ROLL_DICE')?.result).toEqual({ points: 6, dieSize: 6 })
  expect(diceWeightsFor(restored.players.p1)).toEqual([0, 0, 0, 0, 0, 1])
  expect(p2.diceWeights).toBeUndefined()
})

it.each([8, 12, 20] as const)('守护星可用于 %i 面骰且权重不会越过该骰最高点数', (size: DiceSize) => {
  const state = match()
  const { p1, p2 } = state.players
  p1.diceSize = size
  expect(diceWeightsFor(p1)).toEqual(Array(size).fill(1))
  setupImage(p1, 14, 4)
  force(p1, size - 2)
  roll(state)
  expect(state.history.find(item => item.type === 'ROLL_DICE')?.result).toEqual({ points: size - 2, dieSize: size })
  expect(p1.diceWeights).toHaveLength(size)
  expect(p1.diceWeights?.slice(-4)).toEqual([0, 1, 1, 1])
  expect(weightedDieFace(diceWeightsFor(p1), .999)).toBe(size)
  expect(p2.diceWeights).toBeUndefined()
})

it('星光迷离按己方密文数量重复减休眠', () => {
  const state = match()
  const player = state.players.p1
  player.ciphers = [card(pack(1)), card(pack(3))]
  player.units[0].status = 'DORMANT'
  player.units[0].sleep = 3
  expect(play(state, 15).players.p1.units[0].status).toBe('ALIVE')
})

it('余热仅在精确击杀时生成衍生复制并永久增加牌手卡牌伤害', () => {
  const state = match()
  const unit = state.players.p2.units[0]
  unit.status = 'ALIVE'
  unit.currentHealth = 1
  const next = play(state, 16, unit.id)
  expect(next.players.p1.cardDamageBonus).toBe(1)
  expect(next.players.p1.hand[0]).toMatchObject({ definitionId: pack(16), derived: true })
})

it('祈愿生成五张赐福，抽到赐福先减休眠、再销毁、最后抽牌', () => {
  const state = match()
  const owner = state.players.p1
  owner.units[0].status = 'DORMANT'
  owner.units[0].sleep = 2
  const next = play(state, 17)
  const tokens = next.players.p1.deck.filter(item => item.definitionId === pack('17.1'))
  expect(tokens).toHaveLength(5)
  const player = next.players.p1
  player.deck = [tokens[0], card('knights-5')]
  resolve(next, catalog, [event('DRAW', 'p1')])
  expect(player.units[0].sleep).toBe(1)
  expect(player.destroyed).toContainEqual(tokens[0])
  expect(player.hand).toEqual([card('knights-5')])
  const destroy = next.history.find(item => item.type === 'CARD_DESTROY')!
  expect(next.history.at(-1)?.sequence).toBeGreaterThan(destroy.sequence)
})

it('时序变迁允许从1增长到2，之后支付2能量而负担保持2', () => {
  const state = match()
  const player = state.players.p1
  setupImage(player, 18)
  player.units[0].status = 'ALIVE'
  const first = perform(state, { type: 'SWAP', lane: 'left' })
  const second = perform(first, { type: 'SWAP', lane: 'left' })
  expect(first.players.p1.burden.SWAP).toBe(1)
  expect(second.players.p1.burden.SWAP).toBe(1)
  expect(first.players.p1.energy - second.players.p1.energy).toBe(2)
})
