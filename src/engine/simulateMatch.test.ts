import { expect, it, vi } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { baselinePolicy, chooseAiAction } from './ai'
import { simulateMatch, simulationTurnLimit } from './simulateMatch'

vi.mock('./ai', async importOriginal => ({
  ...await importOriginal<typeof import('./ai')>(),
  chooseAiAction: vi.fn(() => ({ type: 'END_TURN' })),
}))

vi.mock('./game', async importOriginal => {
  const game = await importOriginal<typeof import('./game')>()
  return {
    ...game,
    createOpeningMatch(...args: Parameters<typeof game.createOpeningMatch>) {
      return { ...game.createOpeningMatch(...args), phase: 'action', opening: undefined }
    },
    act(state: ReturnType<typeof game.createOpeningMatch>) {
      return { ok: true, state: { ...state, turn: state.turn + 1 } }
    },
  }
})

const decks = { p1: sampleDeck, p2: sampleDeck }
const policies = { p1: baselinePolicy, p2: baselinePolicy }

it.each([
  [24, 'actions', 24, 25],
  [240, 'turns', simulationTurnLimit, simulationTurnLimit + 1],
  [simulationTurnLimit, 'both', simulationTurnLimit, simulationTurnLimit + 1],
] as const)('reports the actual condition that stopped an unfinished match with a %i-action budget', (budget, reason, actions, turn) => {
  const match = simulateMatch(battleCatalog, decks, policies, 81, false, budget)
  expect(match).toMatchObject({ finished: false, winner: null, unfinished: { reason, actions, turn, actionLimit: budget } })
})

it('distinguishes having no chosen action from hitting either cap', () => {
  vi.mocked(chooseAiAction).mockReturnValueOnce(undefined as unknown as ReturnType<typeof chooseAiAction>)
  const match = simulateMatch(battleCatalog, decks, policies, 81, false, 240)
  expect(match.unfinished).toMatchObject({ reason: 'no-action', actions: 0, turn: 1 })
})
