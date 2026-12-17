import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch, act, event, resolve } from './game'
import { deckInsertion, handInsertion } from './effectRuntime'
import type { Catalog, Trigger } from './model'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)

it.each([
  ['random', 0, 0], ['random', 500, 1], ['random', 1300, 2], ['default', 1300, 2],
  ['top', 1300, 0], ['bottom', 0, 2],
] as const)('置入 %s（种子 %i）落在位置 %i，原本的牌顺序不变', (placement, seed, index) => {
  const state = match()
  state.randomState = seed
  const player = state.players.p1
  const existing = [{ id: 'old-top', definitionId: 'classic-01' }, { id: 'old-bottom', definitionId: 'classic-04' }]
  const inserted = { id: 'inserted', definitionId: 'classic-02' }
  player.deck = [...existing]
  resolve(state, battleCatalog, [placement === 'default'
    ? event('DECK_INSERT', 'p1', 'test', [inserted.id], { card: inserted })
    : deckInsertion('p1', 'test', inserted, placement)])
  expect(player.deck.indexOf(inserted)).toBe(index)
  expect(player.deck.filter(card => card !== inserted)).toEqual(existing)
})

it('直接置入弃牌堆与正式弃置分离，子事件完成后才触发弃置后', () => {
  const state = match()
  const owner = state.players.p1
  const unit = owner.units[0]
  unit.status = 'ALIVE'
  const trigger: Trigger = { event: 'DISCARD', scope: 'owner', stage: 'after', effect: { handler: 'heal', amount: 2 } }
  const catalog: Catalog = { ...battleCatalog, units: { ...battleCatalog.units, [unit.definitionId]: {
    ...battleCatalog.units[unit.definitionId], skills: { passive: [trigger] },
  } } }
  owner.health = 30
  const [direct, discarded] = owner.hand
  resolve(state, catalog, [event('DISCARD_INSERT', 'p1', direct.id, [direct.id], { card: direct, fromHand: true })])
  expect(owner.health).toBe(30)
  resolve(state, catalog, [event('DISCARD', 'p1', discarded.id, [discarded.id], { card: discarded, fromHand: true })])
  expect(owner.health).toBe(32)
  expect(owner.discard).toEqual([direct, discarded])
  const parent = state.history.findLast(item => item.type === 'DISCARD')!
  const insertion = state.history.find(item => item.parentId === parent.id && item.type === 'DISCARD_INSERT')!
  const trace = state.eventTrace
  expect(trace.findIndex(line => line.eventId === insertion.id && line.kind === 'resolved')).toBeLessThan(
    trace.findIndex(line => line.eventId === parent.id && line.kind === 'stage' && line.stage === 'after'))
})

it('同一张牌可以通过事件跨牌手、置场、移出对局并回到牌堆', () => {
  const state = match()
  const p1 = state.players.p1, p2 = state.players.p2
  const card = { id: 'moving-cipher', definitionId: 'classic-13' }
  p2.deck.unshift(card)
  const from = (zone: 'deck' | 'hand' | 'cipher' | 'removed') => ({ playerId: 'p1' as const, zone })
  resolve(state, battleCatalog, [
    handInsertion('p1', 'test', card, { playerId: 'p2', zone: 'deck' }),
    event('PLACE_CIPHER', 'p1', 'test', [card.id], { card, from: from('hand') }),
    event('CARD_REMOVE', 'p1', 'test', [card.id], { card, from: from('cipher') }),
    deckInsertion('p1', 'test', card, 'top', from('removed')),
  ])
  expect(p1.deck[0]).toEqual(card)
  expect([...p1.hand, ...p1.ciphers, ...p2.deck, ...state.removedCards.map(item => item.card)]).not.toContainEqual(card)
  expect(state.history.slice(-4).map(item => item.type)).toEqual(['HAND_INSERT', 'PLACE_CIPHER', 'CARD_REMOVE', 'DECK_INSERT'])
  expect(state.history.slice(-4).every(item => item.status === 'resolved' && !!item.message)).toBe(true)
})

it('双方牌堆已满时，交换堆顶先移出两张牌，再置入并抽牌', () => {
  const state = match()
  const { p1, p2 } = state.players
  p1.hand = [{ id: 'feng-shui', definitionId: 'yuepunk-3' }]
  p1.energy = 7
  p1.deck = Array.from({ length: 40 }, (_, index) => ({ id: 'left-' + index, definitionId: 'classic-04' }))
  p2.deck = Array.from({ length: 40 }, (_, index) => ({ id: 'right-' + index, definitionId: 'classic-04' }))
  const play = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'feng-shui' })
  expect(play.ok).toBe(true)
  const selected = play.state.pendingChoice?.options.find(option => option.kind === 'card' && option.card.id === 'right-0')!
  const result = act(play.state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: selected.id })
  expect(result.ok).toBe(true)
  expect(result.state.players.p1.hand.some(card => card.id === 'right-0')).toBe(true)
  expect(result.state.players.p2.hand.some(card => card.id === 'left-0')).toBe(true)
  expect(result.state.players.p1.deck).toHaveLength(39)
  expect(result.state.players.p2.deck).toHaveLength(39)
  expect(result.state.history.filter(event => event.type === 'DECK_INSERT').every(item => item.result?.destination === 'deck')).toBe(true)
})

it('正常打出的音轨用后归堆，影像和密文通过各自的置场子事件入场', () => {
  let state = match()
  for (const [definitionId, type] of [['classic-04','DISCARD_INSERT'], ['classic-09','PLACE_IMAGE'], ['classic-13','PLACE_CIPHER']] as const) {
    state.players.p1.hand = [{ id: 'play-' + definitionId, definitionId }]
    state.players.p1.energy = 7
    state.players.p1.burden.PLAY_CARD = 0
    const start = state.history.length
    const result = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'play-' + definitionId })
    expect(result.ok).toBe(true)
    state = result.state
    const played = state.history.slice(start).find(item => item.type === 'PLAY_CARD')!
    expect(state.history.slice(start).some(item => item.type === 'DISCARD')).toBe(false)
    expect(state.history.slice(start).find(item => item.parentId === played.id && item.type === type)?.status).toBe('resolved')
  }
})
