import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from './game'
import type { PlayerId } from './events'
import { exportTesterSnapshot, importTesterSnapshot } from './tester'
import { defaultEffects, type EffectHandler } from './effects'
import { other, type Catalog } from './model'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)
const hit = (target: PlayerId) => event('RECEIVE_DAMAGE', target === 'p1' ? 'p2' : 'p1', 'test', [target], { amount: 3 })

it('judges both deaths once, after separate event roots and their post-processing', () => {
  const state = match()
  state.players.p1.health = 2
  state.players.p2.health = 3
  resolve(state, battleCatalog, [hit('p2'), hit('p1'), event('DRAW', 'p1')])
  const result = state.history.at(-1)!
  expect(state).toMatchObject({ phase: 'ended', winner: null })
  expect(result).toMatchObject({ type: 'MATCH_RESULT', parentId: null, result: { defeated: ['p1', 'p2'], winner: null } })
  expect(state.history.filter(item => item.type === 'MATCH_RESULT')).toHaveLength(1)
  const deaths = state.history.filter(item => item.type === 'PLAYER_DEATH')
  const judgedAt = state.eventTrace.findIndex(trace => trace.eventId === result.id)
  expect(deaths).toHaveLength(2)
  for (const death of deaths) {
    expect(death).toMatchObject({ status: 'resolved', stage: 'post' })
    expect(state.eventTrace.findIndex(trace => trace.eventId === death.id && trace.kind === 'resolved')).toBeLessThan(judgedAt)
  }
  expect(state.history.findLast(item => item.type === 'DRAW')).toMatchObject({ status: 'resolved', stage: 'post' })
})

it('checks current health after a later sibling heals a player whose death event has completed', () => {
  const state = match()
  state.players.p2.health = 1
  resolve(state, battleCatalog, [hit('p2'), event('HEAL', 'p2', 'p2', ['p2'], { amount: 5, allowDyingPlayer: true })])
  expect(state.history.findLast(item => item.type === 'PLAYER_DEATH')?.status).toBe('resolved')
  expect(state.players.p2.health).toBe(3)
  expect(state.phase).toBe('action')
  expect(state.pendingDefeats).toBeUndefined()
  expect(state.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', result: { defeated: [], winner: null } })
  expect(state.history.findLast(item => item.type === 'RECEIVE_DAMAGE')?.damageOutcome?.kill).toBeUndefined()
})

it('the off-turn player can accept an after-death resurrection cipher and win when both were to be destroyed', () => {
  const state = match()
  const cipher = { id: 'revival-cipher', definitionId: 'capital-18' }
  state.players.p2.ciphers = [cipher]
  const catalog: Catalog = { ...battleCatalog, cards: { ...battleCatalog.cards, [cipher.definitionId]: {
    ...battleCatalog.cards[cipher.definitionId],
    triggers: [{ event: 'PLAYER_DEATH', stage: 'after', scope: 'owner',
      effect: { handler: 'heal', target: 'self', amount: 5 } }],
  } } }
  const destroyPlayer: EffectHandler = (_effect, { state, playerId }) => {
    state.players[playerId].health = 0
    return [event('PLAYER_DEATH', playerId, playerId, [playerId])]
  }
  const handlers = { ...defaultEffects, destroyPlayer }
  const effects = [other(state.active), state.active].map(id =>
    event('CARD_EFFECT', id, 'simultaneous-player-destruction', [id], { effects: [{ handler: 'destroyPlayer' }] }))
  resolve(state, catalog, [event('CARD_EFFECT', state.active, 'destruction-wave', [], { batch: effects })], handlers)
  expect(state.pendingChoice?.owner).toBe('p2')
  expect(state.history.find(item => item.type === 'PLAYER_DEATH')).toMatchObject({ playerId: 'p2', stage: 'after' })
  expect(state.history.some(item => item.type === 'MATCH_RESULT')).toBe(false)

  const accept = state.pendingChoice!.options.find(option => option.kind === 'card')!
  const result = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: accept.id }, handlers)
  expect(result.ok).toBe(true)
  expect(result.state).toMatchObject({ phase: 'ended', winner: 'p2', players: { p1: { health: 0 }, p2: { health: 5 } } })
  expect(result.state.history.filter(item => item.type === 'PLAYER_DEATH').map(item => item.playerId)).toEqual(['p2', 'p1'])
  expect(result.state.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', result: { defeated: ['p1'], winner: 'p2' } })
})

it('waits for a mandatory choice and continues the same wave after a snapshot is restored', () => {
  const state = match()
  state.players.p1.health = 1
  state.players.p2.health = 2
  resolve(state, battleCatalog, [hit('p2'), event('CARD_EFFECT', 'p1', 'test', [], {
    effects: [{ handler: 'offerDeckView', amount: 2 }],
  }), hit('p1')])
  expect(state.phase).toBe('action')
  expect(state.pendingChoice).toBeDefined()
  expect(state.pendingDefeats?.p2).toBeDefined()
  const restored = importTesterSnapshot(exportTesterSnapshot(state), battleCatalog)
  const result = act(restored, battleCatalog, { type: 'CHOOSE_OPTION', optionId: restored.pendingChoice!.options[0].id })
  expect(result.ok).toBe(true)
  expect(result.state).toMatchObject({ phase: 'ended', winner: null })
  expect(result.state.history.at(-1)?.type).toBe('MATCH_RESULT')
})

it('records both forced defeats when both players draw from empty decks in the same wave', () => {
  const state = match()
  state.players.p1.deck = []
  state.players.p2.deck = []
  resolve(state, battleCatalog, [event('DRAW', 'p2'), event('DRAW', 'p1')])
  expect(state).toMatchObject({ phase: 'ended', winner: null, players: { p1: { health: 40 }, p2: { health: 40 } } })
  expect(state.history.at(-1)).toMatchObject({ type: 'MATCH_RESULT', result: { defeated: ['p1', 'p2'] } })
})

it.each([false, true])('decides lethal turn-end effects before a new turn or handoff (%s)', pauseForHandoff => {
  const state = match()
  state.players.p2.health = 2
  state.turnEndEffects.push({ turnOwner: 'p1', playerId: 'p1', sourceId: 'test', targetId: 'p2',
    effect: { handler: 'playerCardDamage', amount: 3, target: 'selected' } })
  const result = act(state, battleCatalog, { type: 'END_TURN' }, undefined, undefined, { pauseForHandoff })
  expect(result.ok).toBe(true)
  expect(result.state).toMatchObject({ phase: 'ended', turn: state.turn, active: 'p1', winner: 'p1' })
  expect(result.state.pendingTurnStart).toBeUndefined()
  expect(result.state.history.slice(state.history.length).some(item => item.type === 'TURN_START' || item.type === 'DRAW')).toBe(false)
})
