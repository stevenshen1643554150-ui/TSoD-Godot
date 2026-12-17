import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../data/collection'
import { act, createMatch } from './game'
import { chooseAiAction } from './ai'
import { createAiExperience } from './aiExperience'
import { battlePlan, forecast, readOpponent } from './aiHorizon'

function duel() {
  const state = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 81)
  for (const player of [state.players.p1, state.players.p2]) {
    player.hand = []
    for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', sleep: 4, currentHealth: 0 })
  }
  return state
}

it('plans across the opposing turn and the next attack without changing the source', () => {
  const state = duel()
  const { p1, p2 } = state.players
  Object.assign(p1.units[0], { status: 'ALIVE', currentHealth: 5, baseAttack: 6, attacks: 1 })
  Object.assign(p2.units[1], { status: 'ALIVE', currentHealth: 5, baseAttack: 3 })
  const before = structuredClone(state)
  const turns = new Set<number>()
  const prediction = forecast(state, catalog, 'p1', readOpponent(state, catalog, 'p1'), p => {
    turns.add(p.turn)
    return p.players.p1.health - p.players.p2.health
  }, new Set())
  expect(turns.has(state.turn + 1)).toBe(true)
  expect(turns.has(state.turn + 2)).toBe(true)
  expect(prediction.replies).toBeGreaterThan(0)
  expect(prediction.steps).toBeLessThanOrEqual(16)
  expect(prediction.value).toBe(3)
  expect(state).toEqual(before)
})

it('reads spent cards but cannot use an unseen hand, unrevealed unit, draw order or live RNG', () => {
  const state = duel()
  state.players.p2.hand = [{ id: 'hidden', definitionId: 'classic-02' }]
  state.players.p2.units[1].status = 'NOT_DEPLOYED'
  state.players.p1.hand = [{ id: 'heal', definitionId: 'classic-10' }]
  Object.assign(state.players.p1.units[0], { status: 'ALIVE', currentHealth: 4 })
  state.players.p1.health = 7
  const other = structuredClone(state)
  other.players.p2.hand[0].definitionId = 'classic-10'
  other.players.p2.units[1].definitionId = 'gods-mijiale'
  other.players.p1.deck.reverse()
  other.players.p2.deck.reverse()
  other.randomState += 42
  expect(readOpponent(state, catalog, 'p1')).toEqual(readOpponent(other, catalog, 'p1'))
  const decide = (s: typeof state) => chooseAiAction(s, catalog, undefined, true, { deck: sampleDeck })
  expect(decide(state)).toEqual(decide(other))
  state.players.p2.discard.push({ id: 'shown', definitionId: 'classic-02' })
  expect(readOpponent(state, catalog, 'p1')).toMatchObject({ style: 'burst' })
  expect(readOpponent(state, catalog, 'p1').ambush).toBeGreaterThan(0)
})

it('switches objectives as board pressure, fuel and opposing deck size change', () => {
  const state = duel()
  const route = () => battlePlan(state, catalog, 'p1').route
  expect(route()).toBe('develop')
  state.players.p1.hand = [{ id: 'image', definitionId: 'avalon-11' }, { id: 'hit', definitionId: 'classic-02' }]
  expect(route()).toBe('combine')
  state.players.p2.health = 5
  expect(route()).toBe('race')
  state.players.p2.deck = []
  expect(route()).toBe('outlast')
  state.players.p1.health = 4
  expect(route()).toBe('defend')
})

it('transfers winning action patterns across decks without storing the new deck', () => {
  const state = duel()
  const attacker = state.players.p1.units[0]
  Object.assign(attacker, { status: 'ALIVE', currentHealth: 5, baseAttack: 5 })
  const attack = { type: 'ATTACK', unitId: attacker.id } as const
  const after = act(state, catalog, attack)
  expect(after.ok).toBe(true)
  const exp = createAiExperience()
  for (let i = 0; i < 10; i++) {
    const game = exp.start(sampleDeck, true)
    if (i % 2) game.played(state, 'p1', attack, after.state)
    game.finish(i % 2)
  }
  const memory = createAiExperience(exp.snapshot())
  const unseen = { ...sampleDeck, units: [...sampleDeck.units].reverse() }
  const context = memory.start(unseen).search(state, 'p1')
  expect(context.preference!(attack, after.state, state)).toBeGreaterThan(0)
  expect(memory.snapshot([unseen]).profiles).toEqual([])
  expect(memory.snapshot().profiles[0][1].features.some(([name]) => name.startsWith('shared:plan:'))).toBe(true)
})


it.each(['classic-05', 'knights-2'])('compares both orders for %s even with a masked draw during a race', definitionId => {
  const state = duel()
  const actor = state.players.p1
  const attacker = actor.units[0]
  Object.assign(attacker, { status: 'ALIVE', currentHealth: 8, baseAttack: 7 })
  actor.energy = 7
  actor.health = 29
  actor.hand = [{ id: 'buff', definitionId, derived: true }]
  state.players.p2.health = 10
  const context = { deck: sampleDeck }
  const buff = chooseAiAction(state, catalog, undefined, true, context)
  expect(buff).toEqual({ type: 'PLAY_CARD', cardId: 'buff', targetId: attacker.id })
  const reordered = structuredClone(state)
  reordered.players.p1.deck.reverse()
  expect(chooseAiAction(reordered, catalog, undefined, true, context)).toEqual(buff)
  const after = act(state, catalog, buff).state
  expect(chooseAiAction(after, catalog, undefined, true, context)).toEqual({ type: 'ATTACK', unitId: attacker.id })
})
