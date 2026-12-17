import { expect, it } from 'vitest'
import { defaultExampleDecks } from '../data/exampleDecks'
import { aiDeckSignature, nextTrainingDeck, trainingTiers } from './aiExperience'
import { trainTeamMatch } from './teamTraining.worker'

it('credits classic 2v2 training to the selected deck and keeps validation out of training samples', () => {
  const [deck, ...pool] = defaultExampleDecks.slice(0, 4)
  const request = { deck, pool, seat: 'p4' as const, seed: 39 }
  const trained = trainTeamMatch({ ...request, tier: 'light', depth: 1 })
  expect(trained.experience?.profiles.map(([signature, profile]) => [signature, profile.trainingByTier])).toEqual([
    [aiDeckSignature(deck), { heavy: 0, medium: 0, light: 1 }],
  ])

  const validation = trainTeamMatch({ ...request, experience: trained.experience })
  expect(validation.experience).toBeUndefined()
  expect(validation.turns).toBeGreaterThan(0)
}, 60_000)

it('catches up the least-trained 2v2 deck within a tier before moving to the next tier', () => {
  const limits = { heavy: 2, medium: 1, light: 0 }
  const ahead = { order: 0, lastPlayed: 0, limits, counts: { heavy: 1, medium: 0, light: 0 } }
  const behind = { order: 1, lastPlayed: 0, limits, counts: { heavy: 0, medium: 0, light: 0 } }
  const decks = [ahead, behind]
  expect(nextTrainingDeck(decks, ahead)?.entry).toBe(ahead)
  const schedule = [1, 0, 1, 0, 1].map((_, index) => {
    const { entry, tier } = nextTrainingDeck(decks)!
    entry.counts[trainingTiers[tier]]++
    entry.lastPlayed = index + 1
    return [entry.order, trainingTiers[tier]]
  })
  expect(schedule).toEqual([[1, 'heavy'], [0, 'heavy'], [1, 'heavy'], [0, 'medium'], [1, 'medium']])
  expect(nextTrainingDeck(decks)).toBeUndefined()
})
