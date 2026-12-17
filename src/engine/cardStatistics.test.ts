import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { collectCardMatch } from './cardStatistics'
import { act, createMatch } from './game'
import type { Action } from './model'

it('records each card once per seat, at the actual first round of use or deployment', () => {
  const decks = { p1: sampleDeck, p2: sampleDeck }
  const stats = collectCardMatch(decks)
  let state = createMatch(battleCatalog, decks, 81)
  state.turn = 8
  state.round = 4
  state.players.p1.energy = 7
  state.players.p1.hand = [{ id: 'a', definitionId: 'classic-02' }, { id: 'b', definitionId: 'classic-02', derived: true }]
  const play = (action: Action) => {
    const result = act(state, battleCatalog, action, undefined, stats.observe)
    stats.settleAction(result.ok)
    expect(result.ok).toBe(true)
    state = result.state
  }
  const unit = state.players.p1.units[0]
  play({ type: 'ENTER', unitId: unit.id, lane: unit.lane })
  play({ type: 'PLAY_CARD', cardId: 'a', targetId: 'p2' })
  state.round = 5
  play({ type: 'PLAY_CARD', cardId: 'b', targetId: 'p2' })
  const statsAfter = stats.finish('p1').seats
  expect(statsAfter[0]).toMatchObject({ won: true, played: [[unit.definitionId, 4], ['classic-02', 4]] })
  expect(statsAfter[0].included.filter(id => id === 'classic-02')).toHaveLength(1)
  expect(statsAfter[1]).toMatchObject({ won: false, played: [] })
})
