import { afterEach, expect, it, vi } from 'vitest'
import { sampleDeck } from '../data/collection'
import { baselinePolicy } from './ai'
import { auditTacticMatch } from './deckTacticAudit'
import { aiDeckSignature, createAiExperience, type AiExperienceSnapshot } from './aiExperience'
import type { BatchTrainingCheckpoint, TacticWorkerRequest, TacticWorkerResponse } from './deckTactics.worker'

vi.mock('./deckTacticAudit', () => ({
  auditTacticMatch: vi.fn<typeof auditTacticMatch>((_catalog, deck, opponent, seat, seed, mode, experience, _policy, _opponentExperience, trainingTier) => {
    if (mode === 'training') experience?.start(deck, trainingTier).finish(1)
    return { opponent: opponent.name, seat, seed, mode, trainingTier, result: 'win', traces: [] }
  }),
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.resetModules()
})

it('keeps all decks in the same tier together and freezes opponents while training', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const send = (data: TacticWorkerRequest) => self.onmessage({ data })
  const first = { ...sampleDeck, name: '第一套' }
  const second = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '第二套' }
  const limits = { heavy: 8, medium: 12, light: 12 }
  const decks = [first, second]
  send({ kind: 'rotate', decks, opponents: decks, limits, seed: 1, policy: baselinePolicy })
  for (let game = 0; game < 32; game++) vi.advanceTimersToNextTimer()
  send({ kind: 'pause' })
  vi.advanceTimersByTime(1000)
  expect(auditTacticMatch).toHaveBeenCalledTimes(32)
  expect(messages.findLast(message => message.kind === 'rotation' && message.name === first.name)).toMatchObject({
    counts: { heavy: 8, medium: 8, light: 0 }, games: 16, target: 32,
  })
  expect(messages.at(-2)).toMatchObject({ kind: 'rotation', name: second.name, games: 16, target: 32 })

  send({ kind: 'resume' })
  vi.advanceTimersToNextTimer()
  expect(auditTacticMatch).toHaveBeenLastCalledWith(expect.anything(), first, second, 'p1', expect.any(Number), 'training',
    expect.anything(), baselinePolicy, expect.anything(), 'medium', 4)
  expect(messages.at(-1)).toMatchObject({ kind: 'rotation', name: first.name, games: 17 })
  vi.runAllTimers()
  expect(messages.at(-1)).toEqual({ kind: 'done', rotation: true })
  expect(auditTacticMatch).toHaveBeenCalledTimes(96)
  const forecasts = messages.filter(message => message.kind === 'forecast')
  const trainingTotal = 2 * (8 * 7 ** 2 + 12 * 4 ** 2 + 12 * 4 ** 2)
  const workTotal = trainingTotal + 32 * 2 ** 2
  expect(messages.findLast(message => message.kind === 'rotation')).toMatchObject({ workDone: trainingTotal, workTotal })
  expect(forecasts[0]).toMatchObject({ attempts: 0, workDone: trainingTotal, workTotal })
  expect(forecasts[1]).toMatchObject({ attempts: 1, workDone: trainingTotal + 4, workTotal })
  expect(forecasts.at(-1)).toMatchObject({ attempts: 16, workDone: workTotal, workTotal })
  const snapshot = createAiExperience()
  forecasts.forEach(message => snapshot.load(message.snapshot))
  const record = snapshot.snapshot().profiles.find(([id]) => id === aiDeckSignature(first))?.[1]
  expect(record).toMatchObject({ trainingGames: 32, trainingWinGames: 32, trainingWins: 32,
    trainingByTier: limits,
    forecast: { attempts: 16, games: 16, wins: 16, trainingGames: 32 } })
  expect(auditTacticMatch).toHaveBeenCalledWith(expect.anything(), first, second, 'p1', expect.any(Number), 'evaluation',
    expect.anything(), baselinePolicy, expect.anything())
  const calls = vi.mocked(auditTacticMatch).mock.calls
  const training = calls.filter(call => call[5] === 'training')
  expect(training.slice(0, 4).map(call => [call[1], call[3]])).toEqual([
    [first, 'p1'], [second, 'p1'], [first, 'p2'], [second, 'p2'],
  ])
  expect(training.every(call => call[8]?.trainingGames(call[2]) === 0)).toBe(true)
  expect(calls.filter(call => call[5] === 'evaluation').every(call => call[8]?.trainingGames(call[2]) === 32)).toBe(true)
  send({ kind: 'rotate', decks, opponents: decks, limits, seed: 2, policy: baselinePolicy, experience: snapshot.snapshot() })
  vi.advanceTimersToNextTimer()
  expect(messages.at(-1)).toEqual({ kind: 'done', rotation: true })
  expect(auditTacticMatch).toHaveBeenCalledTimes(96)
})

it('revalidates every deck with its saved experience even when a forecast is already current', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const first = { ...sampleDeck, name: '第一套' }
  const second = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '第二套' }
  const decks = [first, second]
  const experience = createAiExperience()
  experience.start(first, 'heavy').finish(1)
  experience.start(second, 'medium').finish(0)
  for (const deck of decks) experience.recordForecast(deck, { attempts: 16, games: 16, wins: 3, trainingGames: 1 })

  self.onmessage({ data: { kind: 'rotate', validateOnly: true, decks, opponents: decks, seed: 1, policy: baselinePolicy,
    limits: { heavy: 8, medium: 12, light: 20 }, experience: experience.snapshot() } })
  vi.runAllTimers()

  const calls = vi.mocked(auditTacticMatch).mock.calls
  expect(calls).toHaveLength(32)
  expect(calls.every(call => call[5] === 'evaluation' && call[6]?.trainingGames(call[1]) === 1 &&
    call[8]?.trainingGames(call[2]) === 1)).toBe(true)
  expect(messages.some(message => message.kind === 'match' || message.kind === 'rotation')).toBe(false)
  const forecasts = messages.filter(message => message.kind === 'forecast')
  expect(forecasts[0]).toMatchObject({ workDone: 0, workTotal: 128 })
  expect(forecasts.at(-1)).toMatchObject({ workDone: 128, workTotal: 128 })
  for (const [index, deck] of decks.entries()) {
    const saved = forecasts.filter(message => message.snapshot)[index].snapshot?.profiles[0][1]
    expect(saved).toMatchObject({ trainingGames: 1, trainingByTier: experience.trainingByTier(deck),
      forecast: { attempts: 16, games: 16, wins: 16, trainingGames: 1 } })
  }
  expect(messages.at(-1)).toEqual({ kind: 'done', rotation: true })
})

it('replaces only the selected experience after training and validation against frozen trained opponents', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const send = (data: TacticWorkerRequest) => self.onmessage({ data })
  const target = { ...sampleDeck, name: '待换新' }
  const trained = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '已训练' }
  const raw = { ...sampleDeck, units: ['cold', ...sampleDeck.units.slice(1)], name: '未训练' }
  const old: AiExperienceSnapshot = { version: 1, profiles: [target, trained].map(deck => [
    aiDeckSignature(deck), { games: 32, points: 16, trainingGames: 32,
      features: [['ATTACK:' + deck.units[0], { games: 6, points: 4 }]] },
  ]) }
  send({ kind: 'rotate', decks: [target], opponents: [raw, trained], experience: old,
    limits: { heavy: 1, medium: 0, light: 1 }, replaceOld: true, seed: 1, policy: baselinePolicy })
  vi.advanceTimersToNextTimer()
  send({ kind: 'pause' })
  vi.advanceTimersByTime(1000)
  expect(auditTacticMatch).toHaveBeenCalledTimes(1)
  expect(messages.some(message => 'snapshot' in message && !!message.snapshot)).toBe(false)
  send({ kind: 'resume' })
  vi.runAllTimers()
  const calls = vi.mocked(auditTacticMatch).mock.calls
  expect(calls.filter(call => call[5] === 'training')).toHaveLength(2)
  expect(calls.filter(call => call[5] === 'evaluation')).toHaveLength(16)
  expect(calls.every(call => call[2] === trained && call[8]?.trainingGames(trained) === 32)).toBe(true)
  const commits = messages.filter(message => message.kind === 'forecast' && message.replacement)
  expect(commits).toHaveLength(1)
  expect(commits[0]).toMatchObject({ kind: 'forecast', replacement: true, snapshot: { profiles: [
    [aiDeckSignature(target), { games: 2, trainingGames: 2, trainingByTier: { heavy: 1, medium: 0, light: 1 }, forecast: { games: 16 } }],
  ] } })
})

it('pauses and resumes after completed games, saving cumulative experience', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const send = (data: TacticWorkerRequest) => self.onmessage({ data })
  const deck = { ...sampleDeck, name: '目标' }
  const rival = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '练习' }
  const request = { kind: 'rotate', decks: [deck], opponents: [rival], limits: { heavy: 8, medium: 2, light: 20 },
    depths: { heavy: 6, medium: 5, light: 2 }, seed: 1, policy: baselinePolicy } as const
  send({ ...request, selection: { tier: 'light', one: true } })
  vi.runAllTimers()
  expect(auditTacticMatch).toHaveBeenCalledTimes(1)
  const first = messages.find(message => message.kind === 'match')
  if (first?.kind !== 'match') throw Error('Missing training result')
  expect(first.snapshot?.profiles[0][1].trainingByTier).toEqual({ heavy: 0, medium: 0, light: 1 })

  send({ ...request, experience: first.snapshot, selection: { tier: 'medium', one: false } })
  vi.advanceTimersToNextTimer()
  send({ kind: 'pause' })
  vi.advanceTimersByTime(1000)
  expect(auditTacticMatch).toHaveBeenCalledTimes(2)
  expect(messages.at(-1)).toEqual({ kind: 'paused' })

  send({ kind: 'resume' })
  vi.advanceTimersToNextTimer()
  vi.runAllTimers()
  expect(auditTacticMatch).toHaveBeenCalledTimes(3)
  expect(vi.mocked(auditTacticMatch).mock.calls.map(call => call.slice(-2))).toEqual([['light', 2], ['medium', 5], ['medium', 5]])
  expect(messages.findLast(message => message.kind === 'match')).toMatchObject({ kind: 'match', entry: { seat: 'p2' }, snapshot: {
    version: 1, profiles: [[expect.any(String), expect.objectContaining({ games: 3, trainingByTier: { heavy: 0, medium: 2, light: 1 } })]],
  } })
  expect(messages.at(-1)).toEqual({ kind: 'done', rotation: true })
})

it('prioritizes a pending deck between games and resumes synchronized training with saved progress', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const send = (data: TacticWorkerRequest) => self.onmessage({ data })
  const first = { ...sampleDeck, name: '原轮训套牌' }
  const next = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '原下一套' }
  const priority = { ...sampleDeck, units: [...sampleDeck.units.slice(1), sampleDeck.units[0]], name: '优先套牌' }
  const decks = [first, next, priority]
  send({ kind: 'rotate', decks, opponents: decks, limits: { heavy: 0, medium: 0, light: 2 }, seed: 1, policy: baselinePolicy })
  vi.advanceTimersToNextTimer()
  send({ kind: 'prioritize', signature: aiDeckSignature(priority) })
  expect(messages.at(-1)).toEqual({ kind: 'priority', name: priority.name })
  vi.runAllTimers()
  const training = vi.mocked(auditTacticMatch).mock.calls.filter(call => call[5] === 'training')
  expect(training.map(call => [call[1], call[3]])).toEqual([
    [first, 'p1'], [priority, 'p1'], [priority, 'p2'], [next, 'p1'], [first, 'p2'], [next, 'p2'],
  ])
  expect(training[0].slice(2, 5)).toEqual([training[4][2], 'p1', training[4][4]])
  expect(messages.at(-1)).toEqual({ kind: 'done', rotation: true })
})

it('retrains a saved list from scratch with an untrained rival and commits after validation', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const deck = { ...sampleDeck, name: '已修改的示例' }
  const rival = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '未训练对手' }
  const experience = createAiExperience()
  for (let game = 0; game < 5; game++) experience.start(deck, 'light').finish(1)
  self.onmessage({ data: { kind: 'rotate', decks: [deck], opponents: [deck, rival], seed: 3, policy: baselinePolicy,
    experience: experience.snapshot(), limits: { heavy: 0, medium: 0, light: 2 }, replaceOld: 'retrain' } })
  vi.advanceTimersToNextTimer()
  expect(messages.some(message => 'snapshot' in message && !!message.snapshot)).toBe(false)
  vi.runAllTimers()
  const commits = messages.filter(message => message.kind === 'forecast' && message.replacement)
  expect(commits).toHaveLength(1)
  expect(commits[0]).toMatchObject({ snapshot: { profiles: [[aiDeckSignature(deck), {
    trainingGames: 2, trainingByTier: { light: 2 },
  }]] } })
})

it('starts the batch with the lowest existing tier progress', async () => {
  vi.useFakeTimers()
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: vi.fn() }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const first = { ...sampleDeck, name: '先练了一局' }
  const second = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '尚未训练' }
  const decks = [first, second]
  const saved = createAiExperience()
  saved.start(first, 'light').finish(1)
  self.onmessage({ data: { kind: 'rotate', decks, opponents: decks, limits: { heavy: 0, medium: 0, light: 2 },
    seed: 1, policy: baselinePolicy, experience: saved.snapshot() } })
  vi.runAllTimers()
  expect(vi.mocked(auditTacticMatch).mock.calls.filter(call => call[5] === 'training').map(call => call[1]))
    .toEqual([second, first, second])
})

it('trains a complete second batch against the same saved models and commits it together after validation', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  const self = { onmessage: (_: { data: TacticWorkerRequest }) => {}, postMessage: (data: TacticWorkerResponse) => messages.push(data) }
  vi.stubGlobal('self', self)
  await import('./deckTactics.worker')
  const first = { ...sampleDeck, name: '第一套' }
  const second = { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '第二套' }
  const decks = [first, second]
  const saved = createAiExperience()
  for (const deck of decks) for (let game = 0; game < 3; game++) saved.start(deck, 'light').finish(0)
  self.onmessage({ data: { kind: 'rotate', decks, opponents: decks, limits: { heavy: 0, medium: 0, light: 2 },
    seed: 1, policy: baselinePolicy, experience: saved.snapshot(), replaceOld: 'batch' } })
  vi.runAllTimers()
  const calls = vi.mocked(auditTacticMatch).mock.calls
  const training = calls.filter(call => call[5] === 'training')
  expect(training.map(call => call[1])).toEqual([first, second, first, second])
  expect(training.every(call => call[8]?.trainingGames(call[2]) === 3)).toBe(true)
  expect(calls.filter(call => call[5] === 'evaluation').every(call => call[8]?.trainingGames(call[2]) === 2)).toBe(true)
  const commits = messages.filter(message => 'snapshot' in message && !!message.snapshot)
  expect(commits).toHaveLength(1)
  expect(commits[0]).toMatchObject({ kind: 'done', snapshot: { profiles: expect.arrayContaining(decks.map(deck => [
    aiDeckSignature(deck), expect.objectContaining({ trainingGames: 2, trainingWins: 2, forecast: { attempts: 16, games: 16, wins: 16, trainingGames: 2 } }),
  ])) } })
})

it('resumes one durable batch through refreshes during training, validation and final commit', async () => {
  vi.useFakeTimers()
  const messages: TacticWorkerResponse[] = []
  async function reload() {
    vi.clearAllTimers()
    vi.resetModules()
    const self = { onmessage: (_: { data: TacticWorkerRequest }) => {},
      postMessage: (data: TacticWorkerResponse) => messages.push(structuredClone(data)) }
    vi.stubGlobal('self', self)
    await import('./deckTactics.worker')
    return (data: TacticWorkerRequest) => self.onmessage({ data })
  }
  function checkpoint(): BatchTrainingCheckpoint {
    const last = messages.findLast(message => message.kind === 'batch-checkpoint')
    if (last?.kind !== 'batch-checkpoint') throw Error('Missing durable checkpoint')
    return last.checkpoint
  }
  const decks = [{ ...sampleDeck, name: '第一套' }, { ...sampleDeck, units: [...sampleDeck.units].reverse(), name: '第二套' }]
  const limits = { heavy: 0, medium: 0, light: 2 }
  const saved = createAiExperience()
  for (const deck of decks) for (let game = 0; game < 3; game++) saved.start(deck, 'light').finish(0)
  let send = await reload()
  send({ kind: 'rotate', decks, opponents: decks, limits, seed: 1, policy: baselinePolicy,
    replaceOld: 'batch', batchId: 'batch-test', experience: saved.snapshot() })
  expect(checkpoint().revision).toBe(0)
  vi.runAllTimers()
  expect(auditTacticMatch).not.toHaveBeenCalled()
  function match() {
    send({ kind: 'batch-saved', revision: checkpoint().revision })
    vi.advanceTimersToNextTimer()
  }
  match()
  const trained = checkpoint()
  expect(trained).toMatchObject({ revision: 1, completed: 1, checking: false })
  send = await reload()
  send({ kind: 'resume-batch', checkpoint: trained })
  vi.advanceTimersToNextTimer()
  expect(checkpoint().revision).toBe(2)
  match()
  match()
  match()
  const verifying = checkpoint()
  expect(verifying).toMatchObject({ revision: 5, completed: 4, checking: true, deckIndex: 0, estimate: { attempts: 1, games: 1 } })
  send = await reload()
  send({ kind: 'resume-batch', checkpoint: verifying })
  vi.advanceTimersToNextTimer()
  expect(checkpoint().estimate.attempts).toBe(2)
  for (let game = 2; game < 32; game++) match()
  const final = checkpoint()
  expect(final).toMatchObject({ revision: 36, checking: true, deckIndex: 2, estimate: { attempts: 0 } })
  expect(messages.some(message => message.kind === 'done')).toBe(false)
  send = await reload()
  send({ kind: 'resume-batch', checkpoint: final })
  vi.runAllTimers()
  const calls = vi.mocked(auditTacticMatch).mock.calls
  expect(calls).toHaveLength(36)
  const training = calls.filter(call => call[5] === 'training')
  expect(training.map(call => [aiDeckSignature(call[1]), call[3], call[4]])).toEqual([
    [aiDeckSignature(decks[0]), 'p1', 1], [aiDeckSignature(decks[1]), 'p1', 382],
    [aiDeckSignature(decks[0]), 'p2', 1], [aiDeckSignature(decks[1]), 'p2', 382],
  ])
  expect(training.every(call => call[8]?.trainingGames(call[2]) === 3)).toBe(true)
  expect(calls.filter(call => call[5] === 'evaluation').every(call => call[8]?.trainingGames(call[2]) === 2)).toBe(true)
  expect(messages.at(-1)).toMatchObject({ kind: 'done', batchId: 'batch-test', snapshot: { profiles: expect.arrayContaining(decks.map(deck => [
    aiDeckSignature(deck), expect.objectContaining({ trainingGames: 2, forecast: { attempts: 16, games: 16, wins: 16, trainingGames: 2 } }),
  ])) } })
})
