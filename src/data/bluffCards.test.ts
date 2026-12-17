import { expect, it } from 'vitest'
import { BluffGame, bluffRounds, bluffTruthProbability } from './bluffCards'

function orderedGame() {
  let first = true
  return new BluffGame(() => {
    if (!first) return .999
    first = false
    return 0
  }, 0)
}

const play = (game: BluffGame, seat: number, ...cards: number[]) =>
  game.act(seat, { kind: 'bluff', move: 'play', cards }, 50)

it('allows only the next seat to challenge, validates card ownership, and exposes only the challenged play', () => {
  const game = orderedGame()
  expect(play(game, 1, 5)).toBe(false)
  expect(play(game, 0, 0, 0)).toBe(false)
  expect(play(game, 0, 5)).toBe(false)
  expect(play(game, 0, 0)).toBe(true)
  expect(play(game, 1, 5, 8)).toBe(true)
  expect(game.view(-1)).toMatchObject({ cards: [], claim: { seat: 1, count: 2, closes: false }, result: undefined })
  expect(game.view(2).cards.map(card => card.id)).toEqual([10, 11, 12, 13, 14])
  expect(game.act(3, { kind: 'bluff', move: 'challenge' }, 100)).toBe(false)
  expect(game.act(2, { kind: 'bluff', move: 'challenge' }, 100)).toBe(true)
  expect(game.view(-1)).toMatchObject({ phase: 'result', deadline: 8100, scores: [0, -1, 1, 0],
    result: { challenger: 2, winner: 2, truthful: false, cards: [{ id: 5 }, { id: 8 }] } })
})

it.each(['accept', 'challenge'] as const)('settles a truthful final play when the next seat chooses %s', move => {
  const game = orderedGame()
  expect(play(game, 0, 0, 1, 2)).toBe(true)
  expect(game.act(1, { kind: 'bluff', move: 'accept' }, 50)).toBe(false)
  expect(play(game, 1, 5)).toBe(true)
  expect(play(game, 2, 10)).toBe(true)
  expect(play(game, 3, 15)).toBe(true)
  expect(play(game, 0, 3, 4)).toBe(true)
  expect(play(game, 1, 6)).toBe(false)
  expect(game.act(1, { kind: 'bluff', move }, 100)).toBe(true)
  const result = game.view(1)
  expect(result.scores).toEqual(move === 'accept' ? [2, 0, 0, 0] : [3, -1, 0, 0])
  expect(result.result).toMatchObject({ winner: 0, bonus: true })
  expect(result.result?.cards?.length).toBe(move === 'accept' ? undefined : 2)
})

it('uses known cards in the probability estimate and completes five rounds with bots in every seat', () => {
  const known = orderedGame().view(0).cards
  expect(bluffTruthProbability(known, '月', 4, 3)).toBeLessThan(bluffTruthProbability([], '月', 4, 3))
  for (let seed = 1; seed <= 64; seed++) {
    let randomState = seed
    const game = new BluffGame(() => ((randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0) / 2 ** 32), 0)
    for (let step = 0; step < 110 && game.phase !== 'finished'; step++) {
      expect(game.phase === 'result' ? game.act(0, { kind: 'next' }, step) : game.automate(step, true)).toBe(true)
    }
    expect(game.view(-1)).toMatchObject({ phase: 'finished', round: bluffRounds - 1, cards: [] })
  }
})
