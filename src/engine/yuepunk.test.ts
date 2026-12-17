import { describe, expect, it } from 'vitest'
import { battleCatalog, collection, sampleDeck } from '../data/collection'
import { yuepunkCards, yuepunkUnits } from '../data/yuepunk'
import { validate } from './actions'
import { primaryAttackOutcome } from './damageOutcome'
import { deckErrors } from './deck'
import { act, createMatch, event, resolve } from './game'
import { nextRandomState } from './setup'
import type { Action, Card, GameState } from './model'

const catalog = battleCatalog
const card = (definitionId: string, id = definitionId): Card => ({ id, definitionId })
const yue = (number: number) => card('yuepunk-' + number)
function match(...units: string[]) {
  const p1 = { ...sampleDeck, units: [...units.map(id => 'yuepunk-' + id), ...sampleDeck.units].slice(0, 3) }
  return createMatch(catalog, { p1, p2: sampleDeck }, 42)
}
function run(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, number: number, targetId?: string) {
  state.players[state.active].hand.push(yue(number))
  return run(state, { type: 'PLAY_CARD', cardId: yue(number).id, targetId })
}
function alive(state: GameState, index = 0, owner = 'p1' as 'p1' | 'p2') {
  const unit = state.players[owner].units[index]
  unit.status = 'ALIVE'
  return unit
}
function choose(state: GameState, id?: string) {
  return run(state, { type: 'CHOOSE_OPTION', optionId: id ?? state.pendingChoice!.options[0].id })
}

describe('粤朋克构筑和游戏牌', () => {
  it('注册全部 27 张，与首包混合构筑并完成开局', () => {
    expect(yuepunkCards).toHaveLength(18)
    expect(yuepunkUnits).toHaveLength(9)
    expect(collection.filter(entry => entry.pack === 'yuepunk' && entry.playable)).toHaveLength(27)
    const deck = { units: ['yuepunk-akai', 'yuepunk-xinran', 'classic-kc'],
      cards: [...yuepunkCards.map(definition => definition.id), 'classic-01', 'classic-13'] }
    expect(deckErrors(catalog, deck)).toEqual([])
    expect(createMatch(catalog, { p1: deck, p2: sampleDeck }, 42).players.p1.deck).toHaveLength(17)
  })

  it('01 晨钟按当前槽位逐个减少己方休眠，每次归零立即唤醒', () => {
    const state = match()
    Object.assign(state.players.p1.units[0], { status: 'DORMANT', sleep: 1, currentHealth: 0 })
    Object.assign(state.players.p1.units[1], { status: 'DORMANT', sleep: 2, currentHealth: 0 })
    Object.assign(state.players.p1.units[2], { status: 'DORMANT', sleep: 1, currentHealth: 0, lane: 'left' })
    state.players.p1.units[0].lane = 'right'
    const slots = state.players.p1.slots
    state.players.p1.slots = { left: slots.right, middle: slots.middle, right: slots.left }
    Object.assign(state.players.p2.units[0], { status: 'DORMANT', sleep: 2, currentHealth: 0 })
    const next = play(state, 1)
    expect(next.players.p1.units[0]).toMatchObject({ status: 'ALIVE', sleep: 0 })
    expect(next.players.p1.units[1].sleep).toBe(1)
    expect(next.players.p2.units[0].sleep).toBe(2)
    expect(next.history.slice(state.history.length).filter(item => item.type === 'REMOVE_SLEEP' || item.type === 'WAKE')
      .map(item => [item.type, item.targets[0]])).toEqual([
        ['REMOVE_SLEEP', slots.right], ['WAKE', slots.right], ['REMOVE_SLEEP', slots.middle],
        ['REMOVE_SLEEP', slots.left], ['WAKE', slots.left],
      ])
  })

  it('02 兼听则明复制对手正在使用的牌，复制为衍生牌并保留幻影', () => {
    const state = match()
    state.players.p2.ciphers = [yue(2)]
    const offered = { ...yue(1), phantom: true } as const
    state.players.p1.hand = [offered]
    const paused = run(state, { type: 'PLAY_CARD', cardId: offered.id })
    expect(paused.pendingChoice).toMatchObject({ owner: 'p2', mode: 'cipher' })
    const next = choose(paused)
    expect(next.players.p2.hand.at(-1)).toMatchObject({ definitionId: offered.definitionId, derived: true, phantom: true })
    expect(next.players.p2.hand.at(-1)?.id).not.toBe(offered.id)
    expect(next.players.p1.discard).toEqual([offered])
  })

  it('03 看风水所选放自己堆顶，另一张放敌方堆顶，回合外先抽，双方空堆时空放', () => {
    const state = match()
    state.players.p1.deck = [card('classic-01', 'own-top')]
    state.players.p2.deck = [card('classic-02', 'enemy-top')]
    const paused = play(state, 3)
    expect(paused.pendingChoice?.options.map(option => option.id)).toEqual(['own-top', 'enemy-top'])
    const next = choose(paused, 'enemy-top')
    expect(next.players.p1.hand.at(-1)?.id).toBe('enemy-top')
    expect(next.players.p2.hand.at(-1)?.id).toBe('own-top')
    expect(next.history.slice(paused.history.length).filter(item => item.type === 'DRAW').map(item => item.playerId)).toEqual(['p2', 'p1'])
    state.players.p1.deck = state.players.p2.deck = []
    const empty = play(state, 3)
    expect(empty.pendingChoice).toBeUndefined()
    expect(empty.history.slice(state.history.length).some(item => item.type === 'DRAW')).toBe(false)
    expect(empty.phase).toBe('action')
  })

  it('04 龙鸣书斋每回合一次，下次用牌不消耗能量或递增负担', () => {
    let state = play(match(), 4)
    const action = { type: 'ACTIVE_IMAGE', cardId: yue(4).id } as const
    state.players.p1.energy = 0
    state = run(state, action)
    expect(validate(state, catalog, action).ok).toBe(false)
    const before = state.players.p1.burden.PLAY_CARD
    state = play(state, 1)
    expect(state.players.p1).toMatchObject({ energy: 0, burden: { PLAY_CARD: before } })
    expect(state.players.p1.freePlayTurn).toBeUndefined()
  })

  it('05 百宝箱分别按牌种抽取，跳过下一次回合开始抽牌', () => {
    const state = match()
    state.players.p1.hand = []
    state.players.p1.deck = [yue(2), yue(4), yue(1), card('classic-01')]
    const next = play(state, 5)
    expect(next.players.p1.hand.map(item => catalog.cards[item.definitionId].type)).toEqual(['audio', 'image', 'cipher'])
    expect(next.players.p1.deck).toHaveLength(1)
    next.turn = 3
    resolve(next, catalog, [event('TURN_START', 'p1')])
    expect(next.players.p1.deck).toHaveLength(1)
    expect(next.players.p1.skipNextTurnDraw).toBeUndefined()
  })

  it('06 威压对未眩晕目标施加3层，已眩晕时消灭', () => {
    const state = match()
    const target = alive(state, 0, 'p2')
    let next = play(state, 6, target.id)
    expect(next.players.p2.units[0].stun).toBe(3)
    next.players.p1.energy = 7
    next = play(next, 6, target.id)
    expect(next.players.p2.units[0].status).toBe('DORMANT')
  })

  it('07 驭人之道可令对手入场或退场，退场后保持原槽', () => {
    const state = match()
    const target = state.players.p2.units[0]
    let next = play(state, 7, target.id)
    expect(next.players.p2.units[0]).toMatchObject({ status: 'ALIVE', enteredTurn: next.turn })
    next.players.p1.energy = 7
    next = play(next, 7, target.id)
    expect(next.players.p2.units[0]).toMatchObject({ status: 'NOT_DEPLOYED', lane: target.lane })
  })

  it('08 莺歌燕舞等到自己的下个回合，恢复12点', () => {
    const state = match()
    state.players.p1.health = 20
    const next = play(state, 8)
    resolve(next, catalog, [event('TURN_START', 'p2')])
    expect(next.players.p1.health).toBe(20)
    resolve(next, catalog, [event('TURN_START', 'p1')])
    expect(next.players.p1.health).toBe(32)
    expect(next.timedEffects).toEqual([])
  })

  it('09 特殊关照在敌方回合结束后提供选择并按手牌差抽取', () => {
    const state = match()
    state.active = 'p2'
    state.players.p1.hand = [card('classic-01', 'held')]
    state.players.p1.ciphers = [yue(9)]
    resolve(state, catalog, [event('TURN_END', 'p2')])
    expect(state.pendingChoice?.owner).toBe('p1')
    const next = choose(state)
    expect(next.players.p1.hand.length).toBe(next.players.p2.hand.length)
  })

  it('10 显灵耐久为2，每次耐久减少时重新布置一张合法弃牌密文', () => {
    const state = play(match(), 10)
    const existing = card('classic-13', 'already')
    const duplicate = card('classic-13', 'duplicate')
    state.players.p1.ciphers = [existing]
    state.players.p1.discard = [duplicate, yue(2), yue(1)]
    expect(state.players.p1.image?.durability).toBe(2)
    resolve(state, catalog, [event('IMAGE_DECAY', 'p1', yue(10).id, [yue(10).id])])
    expect(state.players.p1.image?.durability).toBe(1)
    expect(state.players.p1.ciphers).toEqual([existing, yue(2)])
    expect(state.players.p1.discard).toEqual([duplicate, yue(1)])
  })

  it('11 替身保留原伤害来源和类型，原目标仍可被随机选中', () => {
    const state = match()
    state.randomState = Array.from({ length: 4096 }, (_, i) => i)
      .find(seed => nextRandomState(seed) / 0x100000000 < 0.5)!
    state.active = 'p2'
    state.players.p1.ciphers = [yue(11)]
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4, damageSource: 'SKILL_DAMAGE' })])
    expect(state.pendingChoice?.owner).toBe('p1')
    const next = choose(state)
    const damage = next.history.filter(item => item.type === 'RECEIVE_DAMAGE')
    expect(damage[0]).toMatchObject({ status: 'skipped', context: { replaced: true } })
    expect(damage[1]).toMatchObject({ sourceId: 'p2', playerId: 'p2', targets: ['p1'], payload: { amount: 4, damageSource: 'SKILL_DAMAGE' } })
    expect(next.players.p1.health + next.players.p2.health).toBe(76)
  })

  it('11 替身转移攻击伤害时保留攻击目标与伤害来源', () => {
    const state = match()
    state.active = 'p2'
    state.players.p2.energy = 2
    const substitute = alive(state)
    const defender = alive(state, 2)
    const attacker = alive(state, 2, 'p2')
    attacker.prudent = true
    state.players.p1.ciphers = [yue(11)]
    state.randomState = Array.from({ length: 4096 }, (_, index) => index)
      .find(seed => nextRandomState(seed) / 0x100000000 < 1 / 5)!
    const next = choose(run(state, { type: 'ATTACK', unitId: attacker.id }))
    const attackEvent = next.history.findLast(item => item.type === 'ATTACK')!
    const hit = next.history.findLast(item => item.type === 'RECEIVE_DAMAGE')!
    expect(attackEvent.targets).toEqual([defender.id])
    expect(hit.damageOutcome).toMatchObject({ sourceId: attacker.id, targetId: substitute.id, damageSource: 'ATTACK_DAMAGE' })
    expect(primaryAttackOutcome(next, attackEvent)).toBeUndefined()
    expect(next.players.p1.units[2].currentHealth).toBe(defender.currentHealth)
  })

  it('12 最终的圣战按轮从牌堆顶找音轨，完整销毁后才释放，优先选合法己方目标', () => {
    const state = match()
    state.turn = 7
    state.round = 2
    alive(state)
    state.players.p1.hand = [card('classic-02', 'kept')]
    state.players.p1.deck = [yue(4), yue(1), card('classic-02', 'planted'), yue(2)]
    const start = state.history.length
    const next = play(state, 12)
    const history = next.history.slice(start)
    const releases = history.filter(item => item.type === 'CARD_EFFECT' && item.payload.releasedCard)
    expect(releases.map(item => item.sourceId)).toEqual([yue(1).id, 'planted'])
    for (const released of releases) {
      const destroy = history.find(item => item.type === 'CARD_DESTROY' && item.targets[0] === released.sourceId)!
      const trace = next.eventTrace
      expect(trace.findIndex(item => item.eventId === destroy.id && item.kind === 'resolved'))
        .toBeLessThan(trace.findIndex(item => item.eventId === released.id && item.kind === 'stage'))
    }
    const targeted = history.find(item => item.type === 'CARD_EFFECT' && item.payload.releasedCard && item.sourceId === 'planted')!
    expect(['p1', state.players.p1.units[0].id]).toContain(targeted.targets[0])
    expect(next.players.p1.hand.some(item => item.id === 'kept')).toBe(true)
    expect(next.players.p1.deck).toEqual([yue(4), yue(2)])
  })

  it('12 最终的圣战每次重新检查牌堆，跳过上一次释放已抽走的牌', () => {
    const state = match()
    state.round = 3
    state.players.p1.deck = [card('classic-01'), card('classic-06'), card('classic-07'), yue(4), yue(1)]

    const next = play(state, 12)

    expect(next.history.filter(item => item.type === 'CARD_EFFECT' && item.payload.releasedCard)
      .map(item => item.sourceId)).toEqual(['classic-01', 'yuepunk-1'])
    expect(next.players.p1.hand.slice(-2)).toEqual([card('classic-06'), card('classic-07')])
    expect(next.players.p1.deck).toEqual([yue(4)])
  })

  it('13 济贫津贴只抽粤朋克，按未入场人数返还独立能量', () => {
    const state = match()
    alive(state)
    state.players.p1.energy = 3
    state.players.p1.deck = [card('classic-01'), yue(2)]
    const next = play(state, 13)
    expect(next.players.p1.hand.at(-1)).toEqual(yue(2))
    expect(next.players.p1.energy).toBe(4)
  })

  it('14 舞台事故退场、眩晕敌方对位并沉默到施放者回合', () => {
    const state = match()
    const ally = alive(state)
    alive(state, 0, 'p2')
    const next = play(state, 14, ally.id)
    expect(next.players.p1.units[0].status).toBe('NOT_DEPLOYED')
    expect(next.players.p2.units[0]).toMatchObject({ stun: 3, silencedUntil: 'p1' })
    resolve(next, catalog, [event('TURN_START', 'p1')])
    expect(next.players.p2.units[0].silencedUntil).toBeUndefined()
  })

  it('15 贵族的特权按实际消耗抽牌，免费时零张', () => {
    const state = match()
    state.players.p1.burden.PLAY_CARD = 1
    const handSize = state.players.p1.hand.length
    expect(play(state, 15).players.p1.hand).toHaveLength(handSize + 2)
    state.players.p1.hand = []
    state.players.p1.freePlayTurn = state.turn
    expect(play(state, 15).players.p1.hand).toEqual([])
  })

  it('16 古籍考证销毁己方整副牌堆，并复制三种所属的移出对局牌', () => {
    const state = match()
    state.players.p1.deck = [card('classic-01', 'old')]
    state.removedCards = [{ owner: 'p1', card: yue(1) }, { owner: 'p2', card: yue(2) }, { card: { ...yue(4), phantom: true } }]
    const next = play(state, 16)
    expect(next.players.p1.destroyed.map(item => item.id)).toEqual(['old'])
    expect(next.players.p1.deck.map(item => item.definitionId)).toEqual(['yuepunk-4', 'yuepunk-2', 'yuepunk-1'])
    expect(next.players.p1.deck.every(item => item.derived)).toBe(true)
    expect(next.players.p1.deck[0].phantom).toBe(true)
    expect(next.removedCards).toEqual(state.removedCards)
  })

  it('17 定性允许超过初始耐久、生命保持上限，音轨使耐久减少', () => {
    let state = play(match(), 17)
    const enemy = alive(state, 0, 'p2')
    Object.assign(enemy, { permanentHealthModifier: 7, currentHealth: 13 })
    resolve(state, catalog, [event('TURN_END', 'p1')])
    expect(state.players.p1.image?.durability).toBe(12)
    expect(enemy.currentHealth).toBe(6)
    state.players.p1.image!.durability = 20
    state.players.p1.energy = 7
    state = play(state, 1)
    expect(state.players.p1.image?.durability).toBe(19)
    resolve(state, catalog, [event('TURN_END', 'p1')])
    expect(state.players.p2.units[0].currentHealth).toBe(13)
  })

  it('18 圣火接力监听该随从换位并在回合结束移除后续监听', () => {
    const state = match()
    const first = alive(state)
    alive(state, 1)
    let next = play(state, 18, first.id)
    next = run(next, { type: 'SWAP', lane: 'left' })
    expect(next.players.p1.units[0]).toMatchObject({ temporaryAttackModifier: 1, temporaryHealthModifier: 2 })
    resolve(next, catalog, [event('TURN_END', 'p1')])
    expect(next.timedEffects).toEqual([])
  })
})

describe('粤朋克随从', () => {
  it('阿凯退场时恢复原属性，保留永久加成、印记和技能次数，有血量正常入场时不回血', () => {
    const state = match('akai')
    const unit = alive(state)
    Object.assign(unit, { currentHealth: 2, permanentHealthModifier: 3, temporaryAttackModifier: 2, temporaryHealthModifier: 3,
      lifeStats: { attack: 1, health: 1 }, marks: { count: 2 }, skillUses: { turn: 1, game: 2 } })
    resolve(state, catalog, [event('DEATH', 'p1', unit.id, [unit.id], { destroy: true })])
    expect(unit).toMatchObject({ status: 'NOT_DEPLOYED', currentHealth: 9, marks: { count: 2 }, skillUses: { game: 2 } })
    expect(unit).toMatchObject({ temporaryAttackModifier: 0, temporaryHealthModifier: 0 })
    expect(unit.lifeStats).toBeUndefined()
    unit.currentHealth = 8
    resolve(state, catalog, [event('ENTER', 'p1', unit.id)])
    expect(unit).toMatchObject({ status: 'ALIVE', currentHealth: 8, enteredTurn: state.turn })
  })

  it('当前生命非正数的待入场随从在入场时补做原属性重置', () => {
    const state = match('akai')
    const unit = state.players.p1.units[0]
    Object.assign(unit, { currentHealth: 0, permanentHealthModifier: 3, temporaryAttackModifier: 2, temporaryHealthModifier: 3 })
    resolve(state, catalog, [event('ENTER', 'p1', unit.id)])
    expect(unit).toMatchObject({ status: 'ALIVE', currentHealth: 9, temporaryAttackModifier: 0, temporaryHealthModifier: 0 })
  })

  it('师承复制实际弃牌堆顶，留下原牌并统计回合和全局次数', () => {
    const state = match('shicheng')
    const unit = alive(state)
    const action = { type: 'ACTIVE_SKILL', unitId: unit.id } as const
    expect(validate(state, catalog, action).ok).toBe(false)
    state.players.p1.discard = [card('classic-01'), yue(2)]
    const next = run(state, action)
    expect(next.players.p1.discard).toEqual(state.players.p1.discard)
    expect(next.removedCards[0]).toMatchObject({ owner: 'p1', card: { definitionId: yue(2).definitionId, derived: true } })
    expect(next.players.p1.units[0].skillUses).toEqual({ turn: 1, game: 1 })
    expect(validate(next, catalog, action).ok).toBe(false)
  })

  it('欣冉入场后抽牌，下一个行动免能量且保留正常负担增长', () => {
    const state = match('xinran')
    const actor = state.players.p1.units[0]
    const startHand = state.players.p1.hand.length
    let next = run(state, { type: 'ENTER', unitId: actor.id, lane: 'left' })
    expect(next.players.p1.hand).toHaveLength(startHand + 1)
    next.players.p1.energy = 0
    next = play(next, 1)
    expect(next.players.p1).toMatchObject({ energy: 0, burden: { PLAY_CARD: 1 } })
    expect(next.players.p1.freeAction).toBeUndefined()
  })

  it('夜莺每次实际使用牌时回能，包括免费牌', () => {
    const state = match('yeying')
    alive(state)
    state.players.p1.energy = 2
    const paid = play(state, 1)
    expect(paid.players.p1.energy).toBe(2)
    state.players.p1.freePlayTurn = state.turn
    expect(play(state, 1).players.p1.energy).toBe(3)
  })

  it('聂优先给其他当前无格挡的己方随从，抵消下一次伤害', () => {
    const state = match('nie')
    alive(state)
    const protectedUnit = alive(state, 1)
    protectedUnit.block = true
    const recipient = alive(state, 2)
    resolve(state, catalog, [event('TURN_END', 'p1')])
    expect(recipient.block).toBe(true)
    const life = recipient.currentHealth
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [recipient.id], { amount: 4, damageSource: 'SKILL_DAMAGE' })])
    expect(recipient.currentHealth).toBe(life)
    expect(recipient.block).toBeUndefined()
  })

  it('银花承担原伤害，可用自己的格挡抵消', () => {
    const state = match('yinhua')
    const silver = alive(state)
    silver.block = true
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 3, damageSource: 'CARD_DAMAGE' })])
    expect(state.players.p1.health).toBe(40)
    expect(silver.currentHealth).toBe(10)
    expect(silver.block).toBeUndefined()
    expect(state.history.findLast(item => item.type === 'RECEIVE_DAMAGE')).toMatchObject({
      sourceId: 'p2', playerId: 'p2', targets: [silver.id], payload: { damageSource: 'CARD_DAMAGE' },
    })
  })

  it('银花可以更改主伤害的目标，原防守者仍按已快照的数值反伤', () => {
    const state = match('yinhua')
    state.active = 'p2'
    state.players.p2.energy = 2
    const silver = alive(state)
    const defender = alive(state, 2)
    defender.baseAttack = 1
    defender.silencedUntil = 'p2'
    const attacker = alive(state, 2, 'p2')
    const next = run(state, { type: 'ATTACK', unitId: attacker.id })
    expect(next.history.findLast(item => item.type === 'ATTACK')).toMatchObject({ targets: [silver.id], result: { redirectedFrom: defender.id } })
    expect(next.players.p2.units[2].currentHealth).toBe(5)
    expect(next.players.p1.units[2].currentHealth).toBe(6)
    expect(next.players.p1.units[0].currentHealth).toBe(4)
    expect(primaryAttackOutcome(next, next.history.findLast(item => item.type === 'ATTACK'))).toMatchObject({
      sourceId: attacker.id, targetId: silver.id, lifeLost: 6, damageSource: 'ATTACK_DAMAGE',
    })
  })

  it('多名银花各自只能承担同一次伤害一次', () => {
    const state = match('yinhua')
    const first = alive(state)
    const second = alive(state, 1)
    second.definitionId = first.definitionId
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 3, damageSource: 'CARD_DAMAGE' })])
    expect(state.players.p1.health).toBe(40)
    expect(first.currentHealth).toBe(10)
    expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE').map(item => [item.targets[0], item.status]))
      .toEqual([['p1', 'skipped'], [first.id, 'skipped'], [second.id, 'resolved']])
  })

  it('同一伤害窗口密文先于银花，取消原伤害之后银花只判断新的事件', () => {
    const state = match('yinhua')
    alive(state)
    state.randomState = Array.from({ length: 4096 }, (_, i) => i)
      .find(seed => nextRandomState(seed) / 0x100000000 >= 2 / 3)!
    state.active = 'p2'
    state.players.p1.ciphers = [yue(11)]
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4, damageSource: 'SKILL_DAMAGE' })])
    const next = choose(state)
    expect(next.players.p1.units[0].currentHealth).toBe(10)
    expect(next.players.p2.health).toBe(36)
    expect(next.history.some(item => item.type === 'LOSE_HEALTH')).toBe(false)
  })

  it('京合在卡牌效果之前击倒原目标，已经支付的卡牌结算落空并正常弃置', () => {
    const state = match('jinghe')
    alive(state)
    const foe = alive(state, 0, 'p2')
    foe.currentHealth = 1
    const strike = card('classic-02', 'strike')
    state.players.p1.hand = [strike]
    const next = run(state, { type: 'PLAY_CARD', cardId: strike.id, targetId: foe.id })
    expect(next.players.p1.energy).toBe(1)
    expect(next.players.p2.units[0].status).toBe('DORMANT')
    expect(next.players.p1.discard).toEqual([strike])
    expect(next.history.findLast(item => item.type === 'PLAY_CARD')?.message).toContain('目标已失效')
  })

  it('京合以实际费用对三个不同目标造成技能伤害，优先敌方随从', () => {
    const state = match('jinghe')
    const owner = alive(state)
    const foes = [0, 1, 2].map(index => alive(state, index, 'p2'))
    foes.forEach(unit => { unit.silencedUntil = 'p2' })
    state.players.p1.burden.PLAY_CARD = 1
    const next = play(state, 1)
    const hits = next.history.filter(item => item.type === 'RECEIVE_DAMAGE' && item.sourceId === owner.id)
    expect(hits.map(item => item.targets[0]).sort()).toEqual(foes.map(unit => unit.id).sort())
    expect(hits.map(item => item.settledValue)).toEqual([2, 2, 2])
  })

  it('老马只在所属牌手回合结束时抽一张', () => {
    const state = match('laoma')
    alive(state)
    const size = state.players.p1.hand.length
    resolve(state, catalog, [event('TURN_END', 'p2')])
    expect(state.players.p1.hand).toHaveLength(size)
    resolve(state, catalog, [event('TURN_END', 'p1')])
    expect(state.players.p1.hand).toHaveLength(size + 1)
  })

  it('宏武换位治疗另一名存活随从，第三枚印记触发独立技能并重置', () => {
    const state = match('hongwu')
    const unit = alive(state)
    const partner = alive(state, 1)
    partner.currentHealth = 2
    unit.marks!.count = 2
    state.players.p1.health = 30
    const next = run(state, { type: 'SWAP', lane: 'left' })
    expect(next.players.p1.units[1].currentHealth).toBe(6)
    expect(next.players.p1.units[0].marks?.count).toBe(0)
    expect(next.players.p1.health).toBe(34)
    expect(next.history.findLast(item => item.type === 'SKILL_EFFECT')?.payload.markThreshold).toBe(true)
  })
})

it('己方回合即使满足密文条件也不登记，回合交换后同一张密文可以发动', () => {
  const state = match()
  state.players.p1.ciphers = [yue(11)]
  const hit = () => event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4, damageSource: 'SKILL_DAMAGE' })

  resolve(state, catalog, [hit()])
  expect(state.players.p1.health).toBe(36)
  expect(state.pendingChoice).toBeUndefined()
  expect(state.players.p1.ciphers).toEqual([yue(11)])
  expect(state.history.some(record => record.type === 'CIPHER_TRIGGER')).toBe(false)

  const next = run(state, { type: 'END_TURN' })
  expect(next.active).toBe('p2')
  resolve(next, catalog, [hit()])
  expect(next.pendingChoice).toMatchObject({ owner: 'p1', mode: 'cipher' })
  const triggered = choose(next)
  expect(triggered.players.p1.ciphers).toHaveLength(0)
  expect(triggered.players.p1.discard).toContainEqual(yue(11))
})
