import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../data/collection'
import { readExampleDecks } from '../data/exampleDecks'
import { chooseAiAction, rankAiActions } from './ai'
import { remainingAiDeck } from './aiDeck'
import { vitalPointDefense } from './aiVitalPoint'
import { inactiveSkills } from './avalonEffects'
import { act, createMatch } from './game'
import type { Action, GameState } from './model'

const examples = readExampleDecks({ getItem: () => null, setItem: () => {} })
const byId = (id: string) => examples.find(deck => deck.id === id)!
function apply(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('权能之眼留次元召唤，沙利叶用尽技能后优先替换他', () => {
  const deck = byId('example-eye-of-authority')
  const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const player = state.players.p1
  for (const unit of player.units) unit.status = 'ALIVE'
  const [sariel] = player.units
  player.energy = 2
  player.hand = [{ id: 'summon', definitionId: 'classic-18' }]
  const spell = { type: 'PLAY_CARD', cardId: 'summon', targetId: sariel.id } as const
  const rank = () => rankAiActions(state, catalog, undefined, true, { deck })
  const before = rank()
  expect(before.findIndex(action => action.type === 'END_TURN')).toBeLessThan(before.findIndex(action => action.type === 'PLAY_CARD'))
  delete sariel.marks
  expect(inactiveSkills(sariel, catalog)).toBe(true)
  expect(rank().find(action => action.type === 'PLAY_CARD')).toEqual(spell)
})

it('估算自己的剩余组件只使用原牌表和已知区域，忽略牌堆顺序和当前实际牌面', () => {
  const deck = byId('example-ultimatum-ronin')
  const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const ritual = state.players.p1.deck.find(card => card.definitionId === 'potato-16')!
  const before = remainingAiDeck(state, 'p1', deck)
  state.players.p1.deck = state.players.p1.deck.toReversed()
  ritual.definitionId = 'classic-01'
  expect(remainingAiDeck(state, 'p1', deck)).toEqual(before)
  state.players.p1.destroyed.push(ritual)
  expect(remainingAiDeck(state, 'p1', deck).filter(id => id === 'potato-16')).toHaveLength(
    before.filter(id => id === 'potato-16').length - 1)
})

it('军用望远镜看到缺失的黑暗祭祀时，为裂幕终曲优先拿启动件', () => {
  const deck = byId('example-ultimatum-ronin')
  let state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const player = state.players.p1
  player.hand = [{ id: 'scope', definitionId: 'classic-11' }, { id: 'finale', definitionId: 'wulin-18' }]
  player.deck = ['classic-02', 'gods-5', 'potato-16', 'classic-04'].map((definitionId, index) => ({ id: 'test-' + index, definitionId }))
  state = apply(state, { type: 'PLAY_CARD', cardId: 'scope' })
  expect(chooseAiAction(state, catalog, undefined, true, { deck })).toEqual({ type: 'CHOOSE_OPTION', optionId: 'test-2' })
})

it('裂幕终曲备齐后会考虑最终通牒，解封回合能用黑暗祭祀完成斩杀', () => {
  const deck = byId('example-ultimatum-ronin')
  let state = createMatch(catalog, { p1: deck, p2: byId('example-dart-duel') }, 680)
  const player = state.players.p1
  for (const unit of player.units) {
    if (unit.definitionId === 'wulin-ronin' || unit.definitionId === 'potato-kuleipa') unit.status = 'ALIVE'
  }
  player.hand = [
    { id: 'ultimatum', definitionId: 'wulin-18' }, { id: 'ritual', definitionId: 'potato-16' },
    { id: 'waterfall', definitionId: 'wulin-1' }, { id: 'wisdom', definitionId: 'avalon-11' },
    { id: 'drone-a', definitionId: 'classic-02' }, { id: 'drone-b', definitionId: 'classic-02' },
  ]
  player.deck = [
    { id: 'ration', definitionId: 'classic-04' }, { id: 'assault', definitionId: 'knights-15' },
    { id: 'waiting-draw', definitionId: 'classic-07' },
    { id: 'sweep', definitionId: 'classic-03' },
  ]
  const start = { type: 'PLAY_CARD', cardId: 'ultimatum' } as const
  expect(rankAiActions(state, catalog, undefined, true, { deck }).slice(0, 3)).toContainEqual(start)
  state = apply(state, start)
  for (let turn = 0; turn < 6; turn++) state = apply(state, { type: 'END_TURN' })
  expect(state.players.p2.health).toBe(40)
  const actions: Action[] = []
  for (let i = 0; i < 20 && state.phase !== 'ended' && state.active === 'p1'; i++) {
    const action = chooseAiAction(state, catalog, undefined, true, { deck })
    if (!action) break
    actions.push(action)
    state = apply(state, action)
  }
  expect(actions).toContainEqual({ type: 'PLAY_CARD', cardId: 'ritual' })
  expect(state.winner).toBe('p1')
})

it('已进入循环的时序闭环先打传送门，连续三回合把副本留给自己', () => {
  const deck = byId('example-portal-loop')
  let state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const player = state.players.p1
  player.units.find(unit => unit.definitionId === 'potato-yuansushi')!.status = 'ALIVE'
  player.hand = [{ id: 'portal', definitionId: 'potato-11' }]
  player.deck = []
  player.extraTurns = 1
  for (let turn = 0; turn < 3; turn++) {
    const play = chooseAiAction(state, catalog, undefined, true, { deck })
    expect(play).toEqual({ type: 'PLAY_CARD', cardId: state.players.p1.hand.find(card => card.definitionId === 'potato-11')!.id })
    state = apply(state, play!)
    state = apply(state, { type: 'END_TURN' })
    expect(state.active).toBe('p1')
    expect(state.phase).not.toBe('ended')
  }
})

it('死穴露过面以后，会留四张牌或两个存活随从，密文牌面保持未知', () => {
  const state = createMatch(catalog, { p1: sampleDeck, p2: byId('example-tithe-vital-point') }, 81)
  const { p1, p2 } = state.players
  for (const unit of p1.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  p1.energy = p1.energyCap = 3
  p1.hand = Array.from({ length: 4 }, (_, index) => ({ id: 'held-' + index, definitionId: 'classic-02' }))
  p2.image = { card: { id: 'image', definitionId: 'yuepunk-10' }, durability: 1 }
  p2.ciphers = [{ id: 'hidden-one', definitionId: 'wulin-9' }, { id: 'hidden-two', definitionId: 'gods-17' }]
  p2.discard = [{ id: 'used', definitionId: 'wulin-9' }]
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
  p2.ciphers[0].definitionId = 'classic-13'
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
  p1.hand.pop()
  expect(vitalPointDefense(state, 'p1')).toBeLessThan(-10)
  for (const unit of p1.units.slice(0, 2)) Object.assign(unit, { status: 'ALIVE', currentHealth: 4 })
  expect(vitalPointDefense(state, 'p1')).toBe(0)
})
