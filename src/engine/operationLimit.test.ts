import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../data/collection'
import { defaultChallengeScene } from '../data/challenges'
import { projectOnlineGame } from '../online/projection'
import { act, createTeamMatch } from './game'
import type { Action, GameState } from './model'

const scene = () => defaultChallengeScene(catalog, sampleDeck, 122)
function play(state: GameState, action: Action, pauseForHandoff = false) {
  const result = act(state, catalog, action, undefined, undefined, { pauseForHandoff })
  if (!result.ok) throw Error(result.error)
  return result.state
}
const draw = { type: 'PLAY_CARD', cardId: 'limit-draw' } as const
function addDraw(state: GameState) {
  state.players[state.active].hand = [{ id: draw.cardId, definitionId: 'classic-01' }]
}

it('counts accepted moves and choices and warns on exactly 30 and 35 through 39', () => {
  let state = scene()
  const owner = state.players.p1
  owner.units.forEach(unit => { unit.status = 'ALIVE' })
  state.operationStreak = { playerId: 'p1', count: 28 }
  owner.hand = [{ id: 'scope', definitionId: 'classic-11' }]
  state = play(state, { type: 'PLAY_CARD', cardId: 'scope' })
  expect(state.operationStreak?.count).toBe(29)
  expect(state.operationLimitNotice).toBeUndefined()
  state = play(state, { type: 'CHOOSE_OPTION', optionId: state.pendingChoice!.options[0].id })
  const warnings = [state.operationLimitNotice?.count]
  for (let count = 31; count <= 39; count++) {
    state.players.p1.energy = 7
    state.players.p1.burden.SWAP = 0
    const previous = state.operationLimitNotice?.sequence
    state = play(state, { type: 'SWAP', lane: 'left' })
    expect(state.operationStreak?.count).toBe(count)
    if (previous !== state.operationLimitNotice?.sequence) warnings.push(state.operationLimitNotice?.count)
  }
  expect(warnings).toEqual([30, 35, 36, 37, 38, 39])
  expect(projectOnlineGame(state, 'p2').operationLimitNotice).toEqual({ playerId: 'p1', count: 39, sequence: 6 })
})

it('settles the 40th action and skips each extra turn until the next player can act', () => {
  const state = scene()
  state.operationStreak = { playerId: 'p1', count: 39 }
  state.operationLimitNotice = { sequence: 6, playerId: 'p1', count: 39 }
  state.players.p1.extraTurns = 2
  addDraw(state)
  const result = play(state, draw)
  expect(result.active).toBe('p2')
  expect(result.players.p1.extraTurns).toBe(0)
  expect(result.operationLimitNotice).toEqual({ sequence: 7, playerId: 'p1', count: 40 })
  expect(result.operationStreak).toBeUndefined()
  const ordered = result.history.filter(event => ['DRAW', 'TURN_END', 'TURN_START'].includes(event.type))
  expect(ordered.slice(0, 3).map(event => event.type)).toEqual(['DRAW', 'DRAW', 'TURN_END'])
  expect(ordered.filter(event => event.type === 'TURN_END').map(event => event.playerId)).toEqual(['p1', 'p1', 'p1'])
  expect(ordered.filter(event => event.type === 'TURN_START').map(event => event.playerId)).toEqual(['p1', 'p1', 'p2'])
  addDraw(result)
  expect(play(result, draw).operationStreak).toEqual({ playerId: 'p2', count: 1 })
})

it('finishes a required same-player selection on the last move before ending the turn', () => {
  const state = scene()
  state.operationStreak = { playerId: 'p1', count: 39 }
  state.players.p1.hand = [{ id: 'scope', definitionId: 'classic-11' }]
  const result = play(state, { type: 'PLAY_CARD', cardId: 'scope' })
  expect(result.players.p1.hand).toHaveLength(1)
  expect(result.active).toBe('p2')
  expect(result.pendingChoice).toBeUndefined()
})

it('hands off to an opposing cipher choice without ending the active player’s turn', () => {
  const state = scene()
  state.operationStreak = { playerId: 'p1', count: 39 }
  state.players.p2.ciphers = [{ id: 'listen', definitionId: 'yuepunk-2' }]
  addDraw(state)
  const result = play(state, draw)
  expect(result.active).toBe('p1')
  expect(result.pendingChoice).toMatchObject({ owner: 'p2', mode: 'cipher' })
  expect(result.operationStreak).toBeUndefined()
  const resumed = play(result, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline' })
  expect(resumed.active).toBe('p1')
  expect(resumed.pendingChoice).toBeUndefined()
  expect(resumed.history.some(event => event.type === 'TURN_END')).toBe(false)
  expect(result.operationLimitNotice).toBeUndefined()
})

it('does not announce a forced end when the 40th operation is a voluntary handoff', () => {
  const state = scene()
  state.operationStreak = { playerId: 'p1', count: 39 }
  const result = play(state, { type: 'END_TURN' })
  expect(result.active).toBe('p2')
  expect(result.operationLimitNotice).toBeUndefined()
})

it('does not count rejected commands or cipher preferences and respects local handoff', () => {
  const state = scene()
  state.operationStreak = { playerId: 'p1', count: 39 }
  state.players.p1.ciphers = [{ id: 'listen', definitionId: 'yuepunk-2' }]
  const toggled = play(state, { type: 'SET_CIPHER_PROMPT', playerId: 'p1', cardId: 'listen', ask: false })
  expect(toggled.operationStreak).toEqual(state.operationStreak)
  const rejected = act(toggled, catalog, draw)
  expect(rejected.ok).toBe(false)
  expect(rejected.state.operationStreak?.count).toBe(39)
  addDraw(toggled)
  const result = play(toggled, draw, true)
  expect(result.pendingTurnStart).toMatchObject({ playerId: 'p2' })
  expect(result.operationStreak).toBeUndefined()
})

it('also ends the current seat’s turn in 2v2 without ending the next seat’s turn', () => {
  const state = createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 255)
  const owner = state.active
  state.operationStreak = { playerId: owner, count: 39 }
  state.players[owner].extraTurns = 1
  addDraw(state)
  const result = play(state, draw)
  expect(result.active).not.toBe(owner)
  expect(result.history.filter(event => event.type === 'TURN_END').map(event => event.playerId)).toEqual([owner, owner])
})
