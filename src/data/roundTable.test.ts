import { expect, it } from 'vitest'
import { RoundTableGame, roundTableRoles, roundTableRoster, roundTableSizes, validRoundTableSetup,
  type RoundTableAction, type RoundTableSetup } from './roundTable'

it('counts every sabotage without publishing the submission order', () => {
  const game = new RoundTableGame(() => .99, 0)
  const act = (action: RoundTableAction) => game.act(game.actor!, action, 1)
  act({ kind: 'round-table', move: 'nominate', crew: [3, 4] })
  for (let i = 0; i < 5; i++) act({ kind: 'round-table', move: 'vote', approve: true })
  act({ kind: 'round-table', move: 'expedition', order: 'sabotage' })
  expect(game.view(-1).expeditions).toHaveLength(0)
  act({ kind: 'round-table', move: 'expedition', order: 'sabotage' })
  expect(game.view(-1).expeditions[0]).toMatchObject({ failures: 2, progress: 0 })
  expect(game.view(-1).expeditions[0]).not.toHaveProperty('orders')
})

it('keeps ongoing ballots and orders private and awards at most one progress per expedition', () => {
  const game = new RoundTableGame(() => .99, 0)
  const act = (action: RoundTableAction) => game.act(game.actor!, action, 1)
  expect(game.view(-1)).toMatchObject({ role: undefined, contacts: undefined, result: undefined })
  expect(game.view(0)).toMatchObject({ role: 'merlin', contacts: [3, 4] })
  expect(game.view(1)).toMatchObject({ role: 'percival', contacts: [0, 3] })
  expect(game.view(4)).toMatchObject({ role: 'assassin', contacts: [3] })
  expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 0] })).toBe(false)
  expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 5] })).toBe(false)
  expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 4] })).toBe(true)
  const vote = { kind: 'round-table', move: 'vote', approve: true } as const
  expect(game.act(0, vote, 1)).toBe(false)
  expect(act(vote)).toBe(true)
  expect(game.view(-1).ballots).toEqual([])
  for (let count = 0; count < 4; count++) expect(act(vote)).toBe(true)
  expect(game.view(-1).ballots[0].votes).toEqual([true, true, true, true, true])
  const sabotage = { kind: 'round-table', move: 'expedition', order: 'sabotage' } as const
  expect(act(sabotage)).toBe(false)
  expect(act({ kind: 'round-table', move: 'expedition', order: 'guard' } as unknown as RoundTableAction)).toBe(false)
  expect(act({ kind: 'round-table', move: 'expedition', order: 'advance' })).toBe(true)
  expect(game.view(4).expeditions).toEqual([])
  expect(act(sabotage)).toBe(true)
  expect(game.view(-1)).toMatchObject({ round: 1, crewSize: 3, score: { crown: 0, shadow: 1 },
    expeditions: [{ progress: 0, side: 'shadow', failures: 1 }] })
  expect(game.view(-1).expeditions[0]).not.toHaveProperty('orders')

  expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 1, 2] })).toBe(true)
  for (let count = 0; count < 5; count++) expect(act(vote)).toBe(true)
  for (let count = 0; count < 3; count++) expect(act({ kind: 'round-table', move: 'expedition', order: 'advance' })).toBe(true)
  expect(game.view(-1)).toMatchObject({ round: 2, score: { crown: 1, shadow: 1 },
    expeditions: [{ progress: 0, side: 'shadow' }, { progress: 1, side: 'crown', failures: 0 }] })
  expect(act({ kind: 'round-table', move: 'mark', target: null })).toBe(true)

  expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 1, 4] })).toBe(true)
  for (let count = 0; count < 5; count++) expect(act(vote)).toBe(true)
  for (let count = 0; count < 2; count++) expect(act({ kind: 'round-table', move: 'expedition', order: 'advance' })).toBe(true)
  expect(act(sabotage)).toBe(true)
  expect(game.view(-1).expeditions[2]).toMatchObject({ progress: 0, side: 'shadow' })
  expect(game.view(-1)).toMatchObject({ round: 3, phase: 'turn', score: { crown: 1, shadow: 2 } })

  for (const finalRound of [false, true]) {
    expect(act({ kind: 'round-table', move: 'nominate', crew: [0, 1, finalRound ? 4 : 2] })).toBe(true)
    for (let count = 0; count < 5; count++) expect(act(vote)).toBe(true)
    for (let count = 0; count < 2; count++) expect(act({ kind: 'round-table', move: 'expedition', order: 'advance' })).toBe(true)
    expect(act(finalRound ? sabotage : { kind: 'round-table', move: 'expedition', order: 'advance' })).toBe(true)
  }
  expect(game.view(-1)).toMatchObject({ round: 4, phase: 'finished', score: { crown: 2, shadow: 3 } })
  expect(game.view(-1).expeditions).toHaveLength(5)
  expect(game.view(-1).result?.winner).toBe('shadow')
})

it('rotates captain after a rejected vote and awards repeated delays to the Shadow Alliance', () => {
  const game = new RoundTableGame(() => .01, 0)
  for (const [attempt, captain] of [[1, 0], [2, 1], [1, 2], [2, 3], [1, 4], [2, 0]]) {
    if (game.view(0).stage === 'mark') expect(game.act(game.actor!, { kind: 'round-table', move: 'mark', target: null }, 100)).toBe(true)
    const before = game.view(0)
    expect(before).toMatchObject({ attempt, actor: captain, stage: 'nominate' })
    expect(game.act(captain, { kind: 'round-table', move: 'nominate', crew: [0, 1, 2].slice(0, before.crewSize) }, 100)).toBe(true)
    for (let vote = 0; vote < 5; vote++) expect(game.act(game.actor!, { kind: 'round-table', move: 'vote', approve: false }, 100)).toBe(true)
  }
  const result = game.view(-1)
  expect(result.phase).toBe('finished')
  expect(result.actor).toBeUndefined()
  expect(result.expeditions).toHaveLength(3)
  expect(result.expeditions.every(expedition => expedition.postponed)).toBe(true)
  expect(result.result).toMatchObject({ winner: 'shadow' })
  expect(new Set(result.result?.roles).size).toBe(5)
})

it('can finish with all AI over different role deals and table sizes without exceeding five expeditions', () => {
  const winners = new Set<string>()
  for (const size of roundTableSizes) {
    const setup: RoundTableSetup = { size, optional: size >= 7 ? ['oberon', 'lancelot'] : [], lake: size >= 8 }
    if (size === 10) setup.optional.push('mordred')
    for (let seed = 0; seed < 24; seed++) {
      let value = seed
      const game = new RoundTableGame(() => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32, 0, setup)
      for (let action = 1; action <= 140 && game.phase === 'turn'; action++) game.automate(action, true)
      expect(game.view(-1).result?.winner).toBeDefined()
      expect(game.view(-1).expeditions.length).toBeLessThanOrEqual(5)
      winners.add(game.view(-1).result!.winner)
    }
  }
  expect(winners).toEqual(new Set(['crown', 'shadow']))
})

it('validates the starting roster and handles ten-seat majority and private abilities', () => {
  const setup = { size: 10, optional: ['mordred', 'oberon', 'lancelot'], lake: true } satisfies RoundTableSetup
  expect(validRoundTableSetup(setup)).toBe(true)
  expect(validRoundTableSetup({ ...setup, size: 8 })).toBe(false)
  expect(validRoundTableSetup({ size: 5, optional: ['lancelot'], lake: false })).toBe(false)
  expect(validRoundTableSetup({ size: 7, optional: ['oberon'], lake: true })).toBe(false)
  expect(validRoundTableSetup({ size: 7, optional: ['oberon', 'oberon'], lake: false })).toBe(false)
  expect(validRoundTableSetup({ size: 10, optional: ['loyal'], lake: false })).toBe(false)
  expect(roundTableRoster(setup).filter(role => roundTableRoles[role].side === 'crown')).toHaveLength(6)
  const game = new RoundTableGame(() => .99, 0, setup)
  const act = (action: RoundTableAction) => game.act(game.actor!, action, 1)
  const nominate = (crew: number[]) => act({ kind: 'round-table', move: 'nominate', crew })
  const votes = (approvals: number) => {
    for (let vote = 0; vote < setup.size; vote++) expect(act({ kind: 'round-table', move: 'vote', approve: vote < approvals })).toBe(true)
  }
  const expedition = (crew: number[], saboteur?: number) => {
    expect(nominate(crew)).toBe(true)
    votes(6)
    for (const member of crew) expect(act({ kind: 'round-table', move: 'expedition', order: member === saboteur ? 'sabotage' : 'advance' })).toBe(true)
  }
  expect(game.view(0).contacts).toEqual([6, 7, 9])
  expect(game.view(1).contacts).toEqual([0, 6])
  expect(game.view(7).contacts).toEqual([6, 8])
  expect(game.view(9).contacts).toEqual([])
  expect(game.view(-1).contacts).toBeUndefined()
  expect(nominate([0, 1, 2])).toBe(true)
  votes(5)
  expect(game.view(-1)).toMatchObject({ stage: 'nominate', attempt: 2, votesNeeded: 6 })
  expedition([0, 1, 2])
  expedition([0, 1, 2, 9], 9)

  expect(game.view(-1)).toMatchObject({ stage: 'mark', actor: undefined, privateTargets: undefined })
  expect(game.view(0).actor).toBeUndefined()
  expect(game.view(7).actor).toBe(7)
  expect(game.act(0, { kind: 'round-table', move: 'mark', target: 2 }, 1)).toBe(false)
  expect(act({ kind: 'round-table', move: 'mark', target: 0 })).toBe(true)
  expect(game.view(7).markHit).toBe(true)
  expect(game.view(-1)).toMatchObject({ stage: 'inspect', actor: undefined, marked: 0, markHit: undefined })
  expect(game.view(8).actor).toBe(8)
  expect(act({ kind: 'round-table', move: 'inspect', target: 8 })).toBe(false)
  expect(act({ kind: 'round-table', move: 'inspect', target: 2 })).toBe(true)
  expect(game.view(8).inspections).toEqual([{ target: 2, side: 'crown' }])
  expect(game.view(7).inspections).toEqual([])
  expect(nominate([0, 1, 2, 3, 4])).toBe(false)
  expedition([1, 2, 3, 4, 5])

  expect(game.view(-1)).toMatchObject({ stage: 'allegiance', actor: undefined, marked: undefined })
  expect(act({ kind: 'round-table', move: 'allegiance', betray: true })).toBe(true)
  expect(game.view(2).side).toBe('shadow')
  expedition([1, 2, 3, 4, 5], 2)
  expect(game.view(2).actor).toBe(2)
  expect(act({ kind: 'round-table', move: 'inspect', target: 8 })).toBe(false)
  expect(act({ kind: 'round-table', move: 'inspect', target: 1 })).toBe(true)
  expedition([0, 1, 2, 3, 4], 2)
  expect(game.view(-1).result).toMatchObject({ winner: 'shadow' })
  expect(game.view(-1).result?.sides[2]).toBe('shadow')
})
