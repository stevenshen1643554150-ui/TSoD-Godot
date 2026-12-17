import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { knownDeckCards } from './deckKnowledge'
import { deckInsertion, publicDeckInsertion } from './effectRuntime'
import { act, createMatch, event, resolve } from './game'
import { exportTesterSnapshot, importTesterSnapshot } from './tester'

const catalog = battleCatalog
const blessing = 'constellations-17.1'
const powder = 'potato-20'
const castPrayer = () => cast('constellations-17')
const match = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 38)
const note = (count: number, uncertain = false) => ({ definitionId: blessing, count, uncertain })

function cast(definitionId: string) {
  const state = match()
  state.players.p1.hand = [{ id: 'played', definitionId }]
  const result = act(state, catalog, { type: 'PLAY_CARD', cardId: 'played' })
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('祈愿公开记录五张赐福，洗牌与调整位置不改变数量或显示顺序', () => {
  const state = castPrayer()
  const player = state.players.p1
  expect(knownDeckCards(player, 'p1')).toEqual([note(5)])
  expect(knownDeckCards(player, 'p2')).toEqual([note(5)])
  resolve(state, catalog, [event('DECK_SHUFFLE', 'p1'), event('DECK_REORDER', 'p1', 'p1', [], {
    order: player.deck.map(card => card.id).reverse(),
  })])
  expect(knownDeckCards(player, 'p1')).toEqual([note(5)])
  expect(knownDeckCards(player, 'p2')).toEqual([note(5)])
})

it('抽到已知牌立即更新双方计数，接着抽取普通牌不会标记待确认', () => {
  const state = castPrayer()
  const player = state.players.p1
  const known = player.deck.find(card => card.definitionId === blessing)!
  // Force a regular card to follow the blessing's automatic extra draw.
  player.deck.sort((a, b) => Number(a.definitionId === blessing) - Number(b.definitionId === blessing))
  resolve(state, catalog, [event('DRAW', 'p1', 'p1', [], { cardId: known.id })])
  expect(knownDeckCards(player, 'p1')).toEqual([note(4)])
  expect(knownDeckCards(player, 'p2')).toEqual([note(4)])
})

it.each([true, false])('隐藏变形保留以前的数量并标记待确认，目标原为已知牌 %s', wasKnown => {
  const state = castPrayer()
  const player = state.players.p1
  const target = player.deck.find(card => (card.definitionId === blessing) === wasKnown)!
  resolve(state, catalog, [event('TRANSFORM_CARD', 'p1', 'p2', [target.id], { fromDeck: true, definitionId: 'capital-20' })])
  expect(player.deck.find(card => card.id === target.id)?.definitionId).toBe('capital-20')
  expect(knownDeckCards(player, 'p1')).toEqual([note(5, true)])
  expect(knownDeckCards(player, 'p2')).toEqual([note(5, true)])
  const restored = importTesterSnapshot(exportTesterSnapshot(state), catalog)
  expect(knownDeckCards(restored.players.p1, 'p1')).toEqual([note(5, true)])
  const remaining = restored.players.p1.deck.find(card => card.definitionId === blessing)!
  resolve(restored, catalog, [event('CARD_DESTROY', 'p1', 'p1', [remaining.id], { card: remaining, fromDeck: true })])
  expect(knownDeckCards(restored.players.p1, 'p2')).toEqual([note(4, true)])
})

it('从手牌偷偷放入另一方的牌堆，只有原先知道它的牌手能识别', () => {
  const state = match()
  const secret = { id: 'secret', definitionId: blessing, derived: true as const }
  state.players.p1.hand.push(secret)
  resolve(state, catalog, [deckInsertion('p2', 'p1', secret, 'top', { playerId: 'p1', zone: 'hand' })])
  expect(knownDeckCards(state.players.p2, 'p1')).toEqual([{ definitionId: secret.definitionId, count: 1, uncertain: false }])
  expect(knownDeckCards(state.players.p2, 'p2')).toEqual([])
})

it('只记录同时是衍生牌、又有抽到后释放效果的牌', () => {
  const state = match()
  const ordinary = { id: 'ordinary', definitionId: 'constellations-7' }
  const derivedWithoutOnDraw = { id: 'other-derived', definitionId: 'potato-10', derived: true as const }
  const both = { ...ordinary, id: 'generated-card-aurora' }
  resolve(state, catalog, [ordinary, derivedWithoutOnDraw, both].map(card => publicDeckInsertion('p1', 'p1', card)))
  expect(knownDeckCards(state.players.p1, 'p1')).toEqual([{ definitionId: both.definitionId, count: 1, uncertain: false }])
  expect(knownDeckCards(state.players.p1, 'p2')).toEqual(knownDeckCards(state.players.p1, 'p1'))
})

it('牌堆内的同名变形和手牌变形维持已知计数', () => {
  const state = castPrayer()
  const player = state.players.p1
  const known = player.deck.find(card => card.definitionId === blessing)!
  const hand = { id: 'hand', definitionId: 'classic-01' }
  player.hand.push(hand)
  resolve(state, catalog, [
    event('TRANSFORM_CARD', 'p1', 'p1', [known.id], { fromDeck: true, definitionId: blessing }),
    event('TRANSFORM_CARD', 'p1', 'p1', [hand.id], { definitionId: 'classic-02' }),
  ])
  expect(knownDeckCards(player, 'p1')).toEqual([note(5)])
  expect(knownDeckCards(player, 'p2')).toEqual([note(5)])
})

it.each(['DRAW', 'DISCARD', 'CARD_DESTROY'] as const)('敌方火药通过 %s 离堆时双方立即扣数', method => {
  const state = cast('potato-4')
  const player = state.players.p2
  const cards = player.deck.filter(card => card.definitionId === powder)
  const count = (quantity: number) => [{ definitionId: powder, count: quantity, uncertain: false }]
  expect(knownDeckCards(player, 'p1')).toEqual(count(2))
  const [first, second] = cards
  // Keep the other powder away from the automatic follow-up draw.
  player.deck.sort((a, b) => Number(a.definitionId === powder) - Number(b.definitionId === powder))
  const removal = method === 'DRAW'
    ? event('DRAW', 'p2', 'p2', [], { cardId: first.id })
    : event(method, 'p2', 'p2', [first.id], { card: first, fromDeck: true })
  const move = method === 'DRAW' ? 'HAND_INSERT' : method === 'DISCARD' ? 'DISCARD_INSERT' : method
  let seen = false
  resolve(state, catalog, [removal], undefined, null, (current, record) => {
    if (record.type !== move || record.result?.cardId !== first.id) return
    seen = true
    for (const viewer of ['p1', 'p2'] as const) expect(knownDeckCards(current.players.p2, viewer)).toEqual(count(1))
    if (method === 'DRAW') expect(current.history.some(item => item.type === 'CARD_DESTROY' && item.targets[0] === first.id)).toBe(false)
  })
  expect(seen).toBe(true)
  expect(player.deck).toContainEqual(second)
  expect(player.destroyed).toContainEqual(first)
  expect(knownDeckCards(player, 'p1')).toEqual(count(1))
  expect(knownDeckCards(player, 'p2')).toEqual(count(1))
})

it('牌堆满时的置入销毁不会登记为已知入堆，公开移出后扣减已知数', () => {
  const state = match()
  const player = state.players.p1
  player.deck = Array.from({ length: 39 }, (_, index) => ({ id: 'filler-' + index, definitionId: 'classic-01' }))
  const first = { id: 'first', definitionId: blessing, derived: true as const }
  const second = { id: 'second', definitionId: blessing, derived: true as const }
  resolve(state, catalog, [publicDeckInsertion('p1', 'p1', first), publicDeckInsertion('p1', 'p1', second)])
  expect(knownDeckCards(player, 'p1')).toEqual([note(1)])
  expect(player.destroyed).toContainEqual(second)
  resolve(state, catalog, [event('CARD_REMOVE', 'p1', 'p1', [first.id], { card: first, fromDeck: true })])
  expect(knownDeckCards(player, 'p1')).toEqual([])
  expect(knownDeckCards(player, 'p2')).toEqual([])
})
