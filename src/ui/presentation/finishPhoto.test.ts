import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../../data/collection'
import { act, createMatch, createTeamMatch, event, resolve } from '../../engine/game'
import { createPresentationRecorder } from './records'
import { projectOnlineGame } from '../../online/projection'
import { finishPhoto } from './finishPhoto'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)

it('keeps the actual lethal hit frame after the match finishes', () => {
  const state = match()
  state.players.p2.health = 2
  const recorder = createPresentationRecorder(state, battleCatalog)
  resolve(state, battleCatalog, [event('DEAL_DAMAGE', 'p1', 'p1', ['p2'], { amount: 5, damageSource: 'CARD_DAMAGE' })],
    undefined, undefined, recorder.observe)
  expect(state.phase).toBe('ended')
  // A later state change must not overwrite the values shown at the moment of impact.
  state.players.p1.energy += 1
  const photo = finishPhoto(state, recorder.steps)
  expect(photo.impact).toMatchObject({ targetId: 'p2', lifeLost: 5 })
  expect(photo.frame.players.p2.health).toBe(-3)
  expect(photo.frame.players.p1.energy).toBe(state.players.p1.energy - 1)
  expect(photo.caption).toBe('斩杀瞬间')
  expect(photo.viewer).toBe('p1')
})

it('uses the final board for surrender and does not attribute it to damage', () => {
  const result = act(match(), battleCatalog, { type: 'SURRENDER', playerId: 'p1' })
  if (!result.ok) throw new Error(result.error)
  const photo = finishPhoto(result.state)
  expect(photo.impact).toBeUndefined()
  expect(photo.frame.players.p1.health).toBe(0)
  expect(photo.caption).toBe('投降时刻')
  expect(photo.viewer).toBe('p2')
})

it('uses the fixed player-one seat for a draw and retains the later lethal impact', () => {
  const state = match()
  state.players.p1.health = state.players.p2.health = 1
  const recorder = createPresentationRecorder(state, battleCatalog)
  resolve(state, battleCatalog, [
    event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 2 }),
    event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 3 }),
  ], undefined, undefined, recorder.observe)
  expect(state.winner).toBeNull()
  const photo = finishPhoto(state, recorder.steps)
  expect(photo.viewer).toBe('p1')
  expect(photo.impact).toMatchObject({ targetId: 'p2', lifeLost: 3 })
  expect(photo.frame.players.p1.health).toBe(-1)
  expect(photo.frame.players.p2.health).toBe(-2)
})

it('2v2 终局留影保留败者已公开的存活和休眠随从，不公开未入场随从', () => {
  const state = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
  const player = state.players.p4
  Object.assign(player.units[0], { status: 'ALIVE', currentHealth: 3 })
  Object.assign(player.units[1], { status: 'DORMANT', currentHealth: 0, sleep: 2 })
  player.health = 1
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p4'], { amount: 3 })])
  expect(state.phase).toBe('ended')
  for (const game of [state, projectOnlineGame(state, 'p1'), projectOnlineGame(state)]) {
    const photo = finishPhoto(game)
    expect(photo.frame.players.p4.health).toBe(0)
    expect(photo.frame.players.p4.units).toMatchObject([
      { definitionId: sampleDeck.units[0], status: 'ALIVE', currentHealth: 3 },
      { definitionId: sampleDeck.units[1], status: 'DORMANT', sleep: 2 },
      { status: 'NOT_DEPLOYED' },
    ])
  }
})

