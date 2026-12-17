import { expect, it } from 'vitest'
import { HarborSignals, harborRounds } from './harborSignals'

it('keeps orders and identities private until the game ends, and resolves a guarded sabotage once', () => {
  const game = new HarborSignals(() => 0, 0)
  expect(game.view(-1)).toMatchObject({ role: undefined, result: undefined })
  expect(game.view(0).role).toBe('infiltrator')
  expect(game.view(1).role).toBe('warden')
  expect(game.act(0, { kind: 'harbor', move: 'partner', seat: 0 }, 1)).toBe(false)
  expect(game.act(0, { kind: 'harbor', move: 'partner', seat: 1 }, 1)).toBe(true)
  expect(game.act(0, { kind: 'harbor', move: 'operate', order: 'sabotage' }, 2)).toBe(true)
  expect(game.view(1)).toMatchObject({ charge: 0, reports: [], role: 'warden' })
  expect(JSON.stringify(game.view(-1))).not.toContain('orders')
  expect(game.act(1, { kind: 'harbor', move: 'operate', order: 'sabotage' }, 3)).toBe(false)
  expect(game.act(1, { kind: 'harbor', move: 'operate', order: 'watch' }, 3)).toBe(true)
  expect(game.view(-1)).toMatchObject({ charge: 1, reports: [{ crew: [0, 1], charge: 1, sabotage: true, blocked: true }] })
  while (game.view(-1).stage !== 'accuse') expect(game.automate(4, true)).toBe(true)
  for (const seat of [0, 1, 2, 3]) {
    expect(game.view(-1).result).toBeUndefined()
    expect(game.act(seat, { kind: 'harbor', move: 'accuse', seat: seat === 0 ? 1 : 0 }, 5)).toBe(true)
  }
  expect(game.view(-1).result).toMatchObject({ winner: 'wardens', infiltrator: 0 })
  expect(game.view(-1).reports).toHaveLength(harborRounds)
})

it('the infiltrator wins when the beacon stays empty and the accusation is split', () => {
  const game = new HarborSignals(() => 0, 0)
  while (game.view(-1).stage !== 'accuse') {
    const actor = game.actor!
    const state = game.view(actor)
    if (state.stage === 'nominate') game.act(actor, { kind: 'harbor', move: 'partner', seat: actor ? 0 : 1 }, 1)
    else game.act(actor, { kind: 'harbor', move: 'operate', order: actor === 0 ? 'sabotage' : 'repair' }, 2)
  }
  for (const seat of [0, 1, 2, 3]) game.act(seat, { kind: 'harbor', move: 'accuse', seat: (seat + 1) % 4 }, 3)
  expect(game.view(-1)).toMatchObject({ phase: 'finished', charge: 0, result: { winner: 'infiltrator' } })
})
