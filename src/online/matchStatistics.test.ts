import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from '../engine/game'
import { matchRoundLimit, matchTurnLimit } from '../engine/model'
import { collectMatchCombatStatistics } from './matchStatistics'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)

it('counts applied effects once, ignores overheal and overkill, and attributes dual deck-out deaths', () => {
  const state = match()
  const [wake, asleep] = state.players.p1.units
  const [target] = state.players.p2.units
  Object.assign(wake, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  Object.assign(asleep, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  Object.assign(target, { status: 'ALIVE', currentHealth: 3 })
  state.players.p1.health = 36
  state.players.p1.deck = []
  state.players.p2.deck = []
  resolve(state, battleCatalog, [
    event('WAKE', 'p1', wake.id, [wake.id], { forced: true }),
    event('WAKE', 'p1', asleep.id, [asleep.id]),
    event('HEAL', 'p1', 'p1', ['p1'], { amount: 10 }),
    event('HEAL', 'p1', 'p1', ['p1'], { amount: 10 }),
    event('RECEIVE_DAMAGE', 'p1', 'p1', [target.id], { amount: 10 }),
    event('DEATH', 'p2', target.id, [target.id]),
    event('DRAW', 'p1'), event('DRAW', 'p2'),
  ])
  expect(state).toMatchObject({ phase: 'ended', winner: null })
  expect(collectMatchCombatStatistics(state)).toEqual({
    limitDraw: undefined, combat: { wakeups: 1, effectiveHealing: 4, effectiveDamage: 3, kills: 1, deckOutDeaths: 2 },
  })
})

it.each([
  ['rounds', 'p2', matchRoundLimit, 50],
  ['turns', 'p1', 11, matchTurnLimit],
] as const)('uses the settlement reason for the %s limit draw', (reason, active, round, turn) => {
  const state = Object.assign(match(), { firstSeat: 'p1' as const, active, round, turn })
  const result = act(state, battleCatalog, { type: 'END_TURN' })
  expect(result.ok).toBe(true)
  expect(result.state).toMatchObject({ phase: 'ended', winner: null })
  expect(collectMatchCombatStatistics(result.state)).toMatchObject({ limitDraw: reason, combat: { deckOutDeaths: 0 } })
})
