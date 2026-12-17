import { expect, it } from 'vitest'
import { battleCatalog } from '../data/collection'
import { readExampleDecks } from '../data/exampleDecks'
import { aiDeckSignature, createAiExperience } from './aiExperience'
import { analyzeDeckTactics } from './deckTactics'
import { createMatch } from './game'

const decks = readExampleDecks({ getItem: () => null, setItem: () => {} })
const eye = decks.find(deck => deck.id === 'example-eye-of-authority')!
const loop = decks.find(deck => deck.id === 'example-portal-loop')!

it('discovers supported interactions in a different deck and catalog with renamed IDs', () => {
  const loopCard = { ...battleCatalog.cards['potato-11'], id: 'testing-new-card' }
  const refresher = { ...battleCatalog.cards['classic-18'], id: 'testing-new-replacement' }
  const catalog = { ...battleCatalog, cards: {
    ...battleCatalog.cards, [loopCard.id]: loopCard, [refresher.id]: refresher,
  } }
  const changedLoop = { ...loop, cards: loop.cards.map(id => id === 'potato-11' ? loopCard.id : id) }
  const changedEye = { ...eye, cards: eye.cards.map(id => id === 'classic-18' ? refresher.id : id) }
  expect(analyzeDeckTactics(catalog, changedLoop)).toContainEqual({ kind: 'repeat', unit: 'potato-yuansushi', card: loopCard.id })
  expect(analyzeDeckTactics(catalog, changedEye)).toContainEqual({ kind: 'refresh', unit: 'gods-shaliye', card: refresher.id })
  const noTurns = { ...catalog, cards: { ...catalog.cards, [loopCard.id]: { ...loopCard, effects: [] } } }
  expect(analyzeDeckTactics(noTurns, changedLoop)).not.toContainEqual({ kind: 'repeat', unit: 'potato-yuansushi', card: loopCard.id })
})

it('loads bounded training statistics and publishes only matching deck signatures', () => {
  const experience = createAiExperience()
  const state = createMatch(battleCatalog, { p1: eye, p2: loop }, 71)
  const action = { type: 'ATTACK', unitId: state.players.p1.units[0].id } as const
  for (let game = 0; game < 10; game++) {
    const training = experience.start(eye)
    if (game % 2 === 0) training.played(state, 'p1', action)
    training.finish(game % 2 === 0 ? 1 : 0)
  }
  const snapshot = experience.snapshot([eye])
  const restored = createAiExperience(JSON.parse(JSON.stringify(snapshot)))
  expect(restored.snapshot([eye]).profiles[0][0]).toBe(aiDeckSignature(eye))
  expect(restored.snapshot([loop]).profiles).toEqual([])
  expect(restored.start(eye).search(state, 'p1').preference!(action)).toBeGreaterThan(0)
  const online = createAiExperience(undefined, snapshot)
  expect(online.start(eye).search(state, 'p1').preference!(action)).toBeGreaterThan(0)
  expect(online.snapshot().profiles).toEqual([])
  online.start(eye).finish(1)
  expect(online.snapshot().profiles[0][1].games).toBe(1)
})

it('retains the training count for every registered deck past the previous 32-deck limit', () => {
  const experience = createAiExperience()
  const lists = Array.from({ length: 40 }, (_, index) => ({ ...eye, units: ['test-' + index, ...eye.units.slice(1)] }))
  for (const deck of lists) {
    experience.start(deck).finish(0)
    experience.start(deck, true).finish(1)
  }
  const snapshot = experience.snapshot()
  expect(snapshot.profiles).toHaveLength(lists.length)
  const restored = createAiExperience(snapshot)
  expect(lists.map(deck => restored.trainingGames(deck))).toEqual(lists.map(() => 1))
})

it('clears only the selected deck experience and its forecast', () => {
  const experience = createAiExperience()
  experience.start(eye, true).finish(1)
  experience.start(loop, true).finish(1)
  experience.recordForecast(eye, { attempts: 16, games: 16, wins: 9, trainingGames: 1 })
  expect(experience.forget(eye)).toBe(true)
  const restored = createAiExperience(experience.snapshot())
  expect(restored.trainingGames(loop)).toBe(1)
  expect(restored.trainingGames(eye)).toBe(0)
  expect(restored.forecast(eye)).toBeUndefined()
})
