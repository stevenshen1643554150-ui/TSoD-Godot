import { it, expect } from 'vitest'
import { createMatch, event, resolve } from './game'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { diceChances, dieSize, systemDieRoll } from './dice'

it('D4 player rolls use four weights and do not change the default system die', () => {
  expect(dieSize(undefined)).toBe(6)
  expect(dieSize(100)).toBe(6)
  for (let face = 1; face <= 4; face++) {
    const state = createMatch(prototypeCatalog, { p1: prototypeDeck, p2: prototypeDeck }, 42)
    const player = state.players.p1
    player.diceSize = 4
    player.diceWeights = [1,2,3,4,5,6].map(n => n === face || n > 4 ? 1 : 0)
    expect(diceChances(player)).toEqual([{ face, probability: 1 }])
    resolve(state, prototypeCatalog, [event('ROLL_DICE','p1')])
    expect(state.history.find(e => e.type === 'ROLL_DICE')?.result).toMatchObject({dieSize:4,points:face})
    resolve(state, prototypeCatalog, [systemDieRoll('p1',4),systemDieRoll('p1')])
    const rolls = state.history.filter(e => e.type === 'SYSTEM_ROLL_DICE')
    expect(rolls.map(e => e.result?.dieSize)).toEqual([4,6])
    expect(rolls[0].settledValue).toBeGreaterThanOrEqual(1)
    expect(rolls[0].settledValue).toBeLessThanOrEqual(4)
  }
})
