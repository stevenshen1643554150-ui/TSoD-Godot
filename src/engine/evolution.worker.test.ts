import { afterEach, expect, it, vi } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { baselinePolicy } from './ai'
import { aiDeckSignature, type AiExperienceSnapshot } from './aiExperience'
import { createEvolutionExperiment, evolutionTrainingGames, runExperiment, type EvolutionRequest, type EvolutionWorkerCommand, type EvolutionWorkerMessage } from './experiments'
import { createMatch } from './game'
import { simulateMatch } from './simulateMatch'

vi.mock('./simulateMatch', () => ({
  simulateMatch: vi.fn<typeof simulateMatch>((_catalog, { p1, p2 }, _policies, seed) => ({
    finished: true, winner: seed % 3 === 0 ? 'p1' : seed % 3 === 1 ? 'p2' : null,
    used: { p1: new Set([...p1.units, ...p1.cards]), p2: new Set([...p2.units, ...p2.cards]) },
    drawn: { p1: new Set(p1.cards), p2: new Set(p2.cards) },
  })),
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('筛选用有经验的对手，候选和对照分别预训练后用独立种子验证', () => {
  const second = { ...sampleDeck, units: [...sampleDeck.units].reverse() }
  const cold = { ...sampleDeck, units: [sampleDeck.units[1], sampleDeck.units[0], sampleDeck.units[2]] }
  const opponentsExperience: AiExperienceSnapshot = { version: 1, profiles: [sampleDeck, second].map(deck => [aiDeckSignature(deck), {
    games: 12, points: 6, trainingGames: 12, features: [[`ATTACK:${deck.units[0]}`, { games: 6, points: 4 }]],
  }]) }
  const request: EvolutionRequest = { kind: 'evolve', games: 60, seed: 42, policy: baselinePolicy, pool: [sampleDeck, second, cold],
    opponentsExperience, focus: { kind: 'core', units: [], cards: ['constellations-1'], changePercent: 0 } }
  const trainingSeeds = new Set<number>()
  const profiles = new Set<unknown>()
  const play: typeof simulateMatch = (catalog, decks, _policies, seed, _track, _limit, experience, options) => {
    const rival = options!.frozenOpponent!.seat
    expect([sampleDeck, second]).toContain(decks[rival])
    expect(options!.frozenOpponent!.experience.trainingGames(decks[rival])).toBe(12)
    const seat = rival === 'p1' ? 'p2' : 'p1'
    if (options?.explore) {
      profiles.add(experience)
      trainingSeeds.add(seed)
      const state = createMatch(catalog, decks, seed)
      const sample = experience!.start(decks[seat], options.trainingTier)
      sample.played(state, seat, { type: 'ATTACK', unitId: state.players[seat].units[0].id })
      sample.finish(1)
    } else if (experience) {
      expect(trainingSeeds.has(seed)).toBe(false)
      expect(experience.trainingGames(decks[seat])).toBe(evolutionTrainingGames)
    }
    const used = { p1: new Set<string>(), p2: new Set<string>() }
    return { finished: true, winner: seat, used, drawn: used }
  }
  vi.mocked(simulateMatch).withImplementation(play, () => {
    const result = runExperiment(battleCatalog, request, () => {})
    if (result.kind !== 'evolve') throw Error('Expected evolution result')
    expect(profiles.size).toBe(2)
    expect(result.study).toMatchObject({ admitted: true, training: { games: 12, controlGames: 12 },
      verification: { games: 12, wins: 12 }, experience: { version: 1 } })
    expect(result.study.experience?.profiles).toHaveLength(1)
  })
  expect(() => createEvolutionExperiment(battleCatalog, { ...request, pool: [sampleDeck, cold] })).toThrow('至少两套')
})

it('暂停确认保留所有已完成场次，续跑的对局与结果和连续执行一致', async () => {
  vi.useFakeTimers()
  const request: EvolutionRequest = { kind: 'evolve', seed: 42, games: 72, policy: baselinePolicy, pool: [sampleDeck],
    focus: { kind: 'core', units: [sampleDeck.units[0]], cards: [], changePercent: 0 } }
  const matches = vi.mocked(simulateMatch)
  const expected = runExperiment(battleCatalog, request, () => {})
  if (expected.kind !== 'evolve') throw new Error('没有得到构筑验证结果')
  const expectedMatches = [...matches.mock.calls]
  matches.mockClear()

  const messages: EvolutionWorkerMessage[] = []
  let receive: (event: { data: EvolutionWorkerCommand }) => void = () => { throw Error('Worker 未注册消息处理器') }
  vi.stubGlobal('self', {
    addEventListener: (_type: string, listener: typeof receive) => { receive = listener },
    postMessage: (data: EvolutionWorkerMessage) => messages.push(data),
  })
  await import('./evolution.worker')

  receive({ data: request })
  receive({ data: { kind: 'pause' } })
  vi.runAllTimers()
  expect(matches).not.toHaveBeenCalled()
  expect(messages.at(-1)).toEqual({ stage: 'evolution', progress: 0, total: 72, paused: true })

  receive({ data: { kind: 'resume' } })
  for (let match = 0; match < 41; match++) vi.advanceTimersToNextTimer()
  expect(matches).toHaveBeenCalledTimes(41)
  expect(messages.at(-1)).toEqual({ stage: 'evolution', progress: 40, total: 72 })
  receive({ data: { kind: 'pause' } })
  vi.runAllTimers()
  expect(matches).toHaveBeenCalledTimes(41)
  expect(messages.at(-1)).toEqual({ stage: 'evolution', progress: 41, total: 72, paused: true })

  receive({ data: { kind: 'resume' } })
  vi.runAllTimers()
  const fixtures = (calls: typeof expectedMatches) => calls.map(([catalog, decks, policy, seed, track, limit, experience]) =>
    [catalog, decks, policy, seed, track, limit, !!experience])
  expect(fixtures(matches.mock.calls)).toEqual(fixtures(expectedMatches))
  expect(messages.at(-1)).toEqual({ study: expected.study })

  const reviewedDeck = { ...sampleDeck, units: [...sampleDeck.units].reverse() }
  const withReview = { ...request, pool: [sampleDeck, reviewedDeck], reviewDecks: [reviewedDeck] }
  matches.mockClear()
  messages.length = 0
  receive({ data: withReview })
  expect(messages.at(-1)).toEqual({ stage: 'review', progress: 0, total: 16 })
  for (let match = 0; match < 5; match++) vi.advanceTimersToNextTimer()
  receive({ data: { kind: 'pause' } })
  vi.runAllTimers()
  expect(matches).toHaveBeenCalledTimes(5)
  expect(messages.at(-1)).toEqual({ stage: 'review', progress: 5, total: 16, paused: true })
  receive({ data: { kind: 'resume' } })
  vi.runAllTimers()
  for (let match = 0; match < 16; match += 2) {
    expect(matches.mock.calls[match][1]).toEqual({ p1: reviewedDeck, p2: sampleDeck })
    expect(matches.mock.calls[match + 1][1]).toEqual({ p1: sampleDeck, p2: reviewedDeck })
    expect(matches.mock.calls[match][3]).toBe(matches.mock.calls[match + 1][3])
  }
  expect(messages).toContainEqual({ reviews: [{ deck: reviewedDeck,
    score: expect.objectContaining({ games: 16 }) }] })
  expect(messages).toContainEqual({ stage: 'evolution', progress: 0, total: 72 })
  expect(messages.at(-1)).toMatchObject({ study: { attempted: matches.mock.calls.length - 16 } })
})
