import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { defaultExampleDecks } from '../data/exampleDecks'
import { chooseAiAction, decisionOwner } from './ai'
import { act, createOpeningMatch, createTeamMatch } from './game'
import { chooseMatchAiAction, initialAiDeck } from './matchAi'

const lists = { p1: sampleDeck, p2: defaultExampleDecks[0] }
it('recovers both original deck lists without counting grouped offers or exposing shuffled order', () => {
  for (const seed of [22, 111]) {
    const game = createOpeningMatch(battleCatalog, lists, seed, { groupedOpening: true })
    for (const seat of ['p1', 'p2'] as const) {
      expect(initialAiDeck(game, seat)).toEqual({ cards: lists[seat].cards, units: lists[seat].units })
    }
  }
})

it('uses deep duel decisions and quick plaza decisions without training data', () => {
  let game = createOpeningMatch(battleCatalog, lists, 123, { groupedOpening: true })
  for (let i = 0; i < 10; i++) {
    const seat = decisionOwner(game) as 'p1' | 'p2'
    const deck = lists[seat]
    const background = i % 2 === 1
    const action = chooseMatchAiAction(game, battleCatalog, { deck, background })
    expect(action).toEqual(chooseAiAction(game, battleCatalog, undefined, !background, { deck }))
    const result = act(game, battleCatalog, action)
    expect(result.ok).toBe(true)
    game = result.state
  }
  expect(game.opening).toBeUndefined()
})

it('uses quick team decisions and drops deck knowledge when control is exchanged', () => {
  const decks = { ...lists, p3: sampleDeck, p4: sampleDeck }
  const game = createTeamMatch(battleCatalog, decks, 42)
  const deck = decks[decisionOwner(game)]
  const action = chooseMatchAiAction(game, battleCatalog, { deck })
  expect(action).toEqual(chooseAiAction(game, battleCatalog, undefined, false, { deck }))
  expect(act(game, battleCatalog, action).ok).toBe(true)
  game.controlSwapped = true
  const context = { deck, preference: () => { throw Error('unexpected access') } }
  expect(chooseMatchAiAction(game, battleCatalog, { context })).toEqual(chooseAiAction(game, battleCatalog, undefined, false))
})

it.each([['文史传奇', 4], ['入场突袭', 1]] as const)('2v2 %s 首手优先同耗的入场指令', (name, seed) => {
  const deck = defaultExampleDecks.find(item => item.name === name)!
  const state = createTeamMatch(battleCatalog, { p1: deck, p2: deck, p3: deck, p4: deck }, seed)
  const player = state.players[state.active]
  expect(player.hand.some(card => card.definitionId === 'yuepunk-7')).toBe(true)
  expect(chooseMatchAiAction(state, battleCatalog, { deck })).toMatchObject({ type: 'ENTER', unitId: player.units[0].id })
})

it('compares outcomes for unfamiliar cards and retains cheaper or enhanced plays', () => {
  const state = createTeamMatch(battleCatalog, { ...lists, p3: sampleDeck, p4: sampleDeck }, 17)
  const player = state.players[state.active]
  player.hand = [{ id: 'copy', definitionId: 'test-copy' }]
  const copy = { ...battleCatalog.cards['yuepunk-7'], id: 'test-copy' }
  const catalog = { ...battleCatalog, cards: { ...battleCatalog.cards, 'test-copy': copy } }
  const targetId = player.units[0].id
  const context = { preference: (a: import('./model').Action) => a.type === 'PLAY_CARD' && a.targetId === targetId ? 100 : 0 }
  const decide = () => chooseMatchAiAction(state, catalog, { context })
  expect(decide()).toMatchObject({ type: 'ENTER', unitId: targetId })
  player.burden.ENTER = 1
  expect(decide()).toMatchObject({ type: 'PLAY_CARD', targetId })
  player.energy = 1
  expect(decide()).toMatchObject({ type: 'PLAY_CARD', targetId })
  player.burden.ENTER = 0
  copy.effects = [...copy.effects, { handler: 'freeNextPlay' }]
  expect(decide()).toMatchObject({ type: 'PLAY_CARD', targetId })
})

