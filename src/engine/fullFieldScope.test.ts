import { expect, test } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createTeamMatch, event, resolve } from './game'
import type { Action, GameState } from './model'
import { syncVivianeSilence } from './avalonEffects'
import { opponentOf } from './teamBattle'

function start(...cards: string[]) {
  const state = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
  state.fullField = true
  state.players.p1.energy = 20
  state.players.p1.hand = cards.map(definitionId => ({ id: definitionId, definitionId }))
  return state
}

function play(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

test.each(['p2', 'p4'] as const)('穆桂英击杀换到另一半场的随从后追击其所属牌手 %s', owner => {
  let state = start('wulin-14')
  const { p1, p2, p3, p4 } = state.players
  const other = owner === 'p2' ? 'p4' : 'p2'
  const general = p1.units[0], victim = state.players[owner].units[0]
  Object.assign(general, { definitionId: 'wulin-muguiying', status: 'ALIVE', attack: 4, currentHealth: 7 })
  Object.assign(victim, { definitionId: 'classic-as', status: 'ALIVE', currentHealth: 1 })
  if (owner === 'p2') [p1.slots.left, p3.slots.left] = [p3.slots.left, p1.slots.left]
  ;[p2.slots.left, p4.slots.left] = [p4.slots.left, p2.slots.left]
  expect(opponentOf(state, 'p1', general.id)).toBe(other)
  expect(opponentOf(state, 'p1')).toBe('p2')
  state = play(state, { type: 'PLAY_CARD', cardId: 'wulin-14', targetId: general.id })
  state = play(state, { type: 'ATTACK', unitId: general.id, targetId: victim.id })
  expect(state.players[owner].units[0].status).toBe('DORMANT')
  expect(state.players[owner].health).toBeLessThan(owner === 'p2' ? p2.health : p4.health)
  expect(state.players[other].health).toBe(other === 'p2' ? p2.health : p4.health)
})

test('小心脚下与殉爆分别处理两名对手', () => {
  let state = start('potato-4', 'potato-14')
  for (const cardId of ['potato-4', 'potato-14']) state = play(state, { type: 'PLAY_CARD', cardId })
  const ids = ['p2','p4'] as const
  for (const id of ids) {
    expect(state.players[id].skipNextTurnDraw).toBe(true)
    expect(state.players[id].deck.slice(0, 2).every(c => c.definitionId === 'potato-20')).toBe(true)
  }
  expect(new Set(ids.flatMap(id => state.players[id].deck.slice(0, 2).map(c => c.id))).size).toBe(4)
})

test('火种取双方敌人堆顶各一张并各补一张', () => {
  const state = start('potato-10')
  const next = play(state, { type: 'PLAY_CARD', cardId: 'potato-10' })
  for (const id of ['p2','p4'] as const) {
    expect(next.players[id].deck[0].definitionId).toBe('potato-10')
    expect(next.players.p1.hand.map(c => c.id)).toContain(state.players[id].deck[0].id)
  }
})


test('灾星合池查看，释放与弃置都记录在实际持牌者名下', () => {
  let state = start('constellations-10')
  state.players.p2.hand = [{id:'left',definitionId:'knights-5'}]
  state.players.p4.hand = [{id:'right',definitionId:'knights-5'}]
  state = play(state, { type: 'PLAY_CARD', cardId: 'constellations-10' })
  const options = state.pendingChoice!.options
  expect(options).toHaveLength(2)
  const choice = options.find(o => o.kind === 'card' && o.card.id === 'right')!
  state = play(state, { type: 'CHOOSE_OPTION', optionId: choice.id })
  expect(state.players.p2.hand[0].id).toBe('left')
  expect(state.players.p4.discard.at(-1)?.id).toBe('right')
  expect(state.history.some(e => e.type === 'DISCARD' && e.playerId === 'p4' && e.targets[0] === 'right')).toBe(true)
})

test('基尼先补偿被换走随从的拥有者，再触发换位', () => {
  const state = start()
  const { p1,p2,p4 } = state.players
  const gini = p1.units[0], rival = p4.units[0]
  Object.assign(gini, { definitionId: 'capital-jini', status: 'ALIVE' })
  Object.assign(rival, { definitionId: 'classic-as', status: 'ALIVE', evade: true })
  ;[p2.slots.left,p4.slots.left] = [p4.slots.left,p2.slots.left]
  const next = play(state, {type:'ATTACK',unitId:gini.id})
  expect(next.players.p4.deck.some(c => c.definitionId === 'capital-21')).toBe(true)
  expect(next.players.p2.deck.some(c => c.definitionId === 'capital-21')).toBe(false)
  const swap = next.history.findIndex(e => e.type === 'SWAP' && e.targets.includes(rival.id))
  expect(swap).toBeGreaterThan(0)
  expect(next.history.slice(0,swap).some(e => e.playerId === 'p4' && JSON.stringify(e.payload).includes('capital-21'))).toBe(true)
  expect(next.players.p1.units.some(u => u.id === rival.id)).toBe(true)
})

test('亨利在只有队友有影像时也能发动', () => {
  const state = start()
  const actor = state.players.p1.units[0]
  Object.assign(actor, { definitionId: 'capital-hengli', status: 'ALIVE' })
  state.players.p3.image = {card:{id:'image',definitionId:'classic-09'},durability:1}
  const next = play(state, {type:'ACTIVE_SKILL',unitId:actor.id})
  expect(next.players.p3.image?.durability).toBe(2)
})

test.each(['classic-15','avalon-1'])('%s 延迟消灭绑定对应回合', cardId => {
  const state = start(cardId)
  const victim = state.players.p4.units[0]
  Object.assign(victim, { definitionId:'classic-as', status: cardId === 'classic-15' ? 'DORMANT' : 'ALIVE', sleep: 1 })
  const next = play(state, {type:'PLAY_CARD',cardId,targetId:victim.id})
  expect(next.turnEndEffects.some(e => e.targetId === victim.id && e.turnOwner === 'p4')).toBe(true)
})


test('跨场薇薇安按当前位置沉默对位随从，影像取自她自己的牌手', () => {
  const state = start()
  const {p1,p2,p3,p4} = state.players
  Object.assign(p1.units[0], {definitionId:'avalon-viviane',status:'ALIVE'})
  p2.units[0].status = p4.units[0].status = 'ALIVE'
  ;[p1.slots.left,p3.slots.left] = [p3.slots.left,p1.slots.left]
  p3.image = {card:{id:'image',definitionId:'classic-09'},durability:1}
  syncVivianeSilence(state,battleCatalog)
  expect(p4.units[0].silencedByViviane).toBeFalsy()
  p1.image = p3.image
  p3.image = null
  syncVivianeSilence(state,battleCatalog)
  expect(p4.units[0].silencedByViviane).toBe(true)
  expect(p2.units[0].silencedByViviane).toBeFalsy()
})

test('原罪从两名对手的牌堆合池复制两张', () => {
  const state = start('gods-2')
  state.players.p2.deck = []
  state.players.p4.deck = [{id:'a',definitionId:'classic-07'},{id:'b',definitionId:'classic-07'}]
  const next = play(state, {type:'PLAY_CARD',cardId:'gods-2'})
  expect(next.players.p1.hand.map(c => c.definitionId)).toEqual(['classic-07','classic-07'])
  expect(next.players.p4.deck).toHaveLength(2)
})


test('吗哪雨全队只消耗一次，由队友先接受治疗', () => {
  const state = play(start('gods-8'), { type: 'PLAY_CARD', cardId: 'gods-8' })
  state.players.p1.health = state.players.p3.health = 20
  resolve(state, battleCatalog, [event('HEAL', 'p1', 'p1', ['p3'], {amount:2}),
    event('HEAL', 'p1', 'p1', ['p1'], {amount:2})])
  expect(state.players.p3.health).toBe(24)
  expect(state.players.p1.health).toBe(22)
})

test.each([['capital-3','capital-5.2','capital-5.1'],['capital-11','capital-5.1','capital-5.2']])(
  '%s 同时改变两名队友的市场，敌方不变', (cardId, from, to) => {
    const state = start(cardId)
    for (const p of Object.values(state.players)) p.image = {card:{id:'img-'+p.id,definitionId:from},durability:2}
    const next = play(state, {type:'PLAY_CARD',cardId})
    for (const id of ['p1','p3'] as const) expect(next.players[id].image?.card.definitionId).toBe(to)
    for (const id of ['p2','p4'] as const) expect(next.players[id].image?.card.definitionId).toBe(from)
  })

test('对位回合结束才询问诗歌', () => {
  const state = start()
  state.players.p1.ciphers = [{id:'song',definitionId:'avalon-poem-2'}]
  state.active = 'p4'
  resolve(state,battleCatalog,[event('TURN_END','p4','p4')])
  expect(state.pendingChoice).toBeFalsy()
  state.active = 'p2'
  resolve(state,battleCatalog,[event('TURN_END','p2','p2')])
  expect(state.pendingChoice?.owner).toBe('p1')
})

