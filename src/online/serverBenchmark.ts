import { battleCatalog } from '../data/collection'
import { exampleDeckError, publishedExampleDecks } from '../data/exampleDecks'
import { benchmarkPvpActionsPerSecond, benchmarkPvpPollsPerSecond, estimateCapacity, type CapacityProgress,
  type CapacitySample, type ServerHardware } from '../data/serverLoad'
import type { BotBenchmarkResult } from '../data/botBenchmark'
import type { MatchQueueView, RoomView } from '../data/onlineProtocol'
import { act, createMatch, legalActions } from '../engine/game'
import { benchmarkFullAiSearch, chooseAiAction, compactSimulationHistory, decisionOwner } from '../engine/ai'
import type { DeckList } from '../engine/deck'
import { isDuelPlayerId, type DuelPlayerId } from '../engine/events'
import type { Action } from '../engine/model'
import { createRoomService } from './rooms'

const seats = ['p1', 'p2'] as const
const mib = 1024 ** 2
const rounds = 36
const stages = [4, 12, 24, 48]
const aiGames = 3
const decisionsPerGame = 16
const aiWorkPerDecision = 10

type BenchmarkHost = {
  freeMemory: () => number
  hardware: ServerHardware
  heapLimit: number
  collectHeap: () => number
  byteLength: (text: string) => number
}

function sampleRooms(count: number, decks: readonly DeckList[], { collectHeap, freeMemory, heapLimit, byteLength }: BenchmarkHost,
  onRounds?: (completed: number) => void): CapacitySample {
  let sequence = 0
  let seed = 89061
  let now = 0
  const memoryBefore = collectHeap()
  const service = createRoomService({
    key: () => String(++sequence), seed: () => ++seed, clock: () => now, onlineConnections: true,
    onlinePlaza: () => false, matchIntroDuration: 0,
  })
  const rooms = Array.from({ length: count }, (_, index) => {
    const accounts = { p1: 'load-a-' + index, p2: 'load-b-' + index }
    for (const [offset, seat] of seats.entries()) {
      const deck = decks[(index * 2 + offset) % decks.length]
      service.handle({ command: 'enqueue', identity: { name: '压测牌手' + seat, skin: 'Steven', tier: 1, deck } }, accounts[seat])
    }
    const ticket = (seat: DuelPlayerId) => (service.handle({ command: 'queue-status' }, accounts[seat]) as MatchQueueView).ticket!
    const tickets = { p1: ticket('p1'), p2: ticket('p2') }
    const send = (command: 'poll' | 'ready', seat: DuelPlayerId, revision: number) =>
      service.handle({ command, ticket: tickets[seat], revision }, accounts[seat]) as RoomView
    const action = (seat: DuelPlayerId, revision: number, move: Action) =>
      service.handle({ command: 'act', ticket: tickets[seat], revision, action: move }, accounts[seat]) as RoomView
    let view = send('poll', 'p1', -1)
    for (const seat of seats) view = action(seat, view.revision, { type: 'KEEP_OPENING' })
    return { accounts, send, action, index }
  })
  let pollMs = 0
  let tickMs = 0
  let polls = 0
  let pollBytes = 0
  let actionBytes = 0
  const latencies: number[] = []
  let activeRoomSamples = 0
  for (let round = 0; round < rounds; round++) {
    now += 400
    for (const room of rooms) for (const seat of seats) service.playerSeen(room.accounts[seat])
    const tickStart = performance.now()
    service.tick()
    tickMs += performance.now() - tickStart
    for (const { send, action, index } of rooms) {
      let view = send('poll', 'p1', -1)
      const frame = view.frame!
      if (frame.game.phase === 'ended') continue
      activeRoomSamples++
      const decision = frame.decision
      if (view.waitingForPlayback && !frame.game.pendingTurnStart) send('ready', decision, view.revision)
      const game = send('poll', decision, -1).frame!.game
      const options = legalActions(game, battleCatalog)
      const moves = options.filter(move => move.type !== 'END_TURN' && move.type !== 'BEGIN_TURN' && move.type !== 'SWAP')
      const selected = moves.length ? moves[(index + round) % moves.length] : { type: 'END_TURN' } as const
      const started = performance.now()
      const revision = view.revision
      view = game.pendingTurnStart ? send('ready', decision, revision) : action(decision, revision, selected)
      for (const seat of seats) actionBytes += byteLength(JSON.stringify(send('poll', seat, revision)))
      latencies.push(performance.now() - started)
      const pollStart = performance.now()
      for (const seat of seats) pollBytes += byteLength(JSON.stringify(send('poll', seat, view.revision)))
      pollMs += performance.now() - pollStart
      polls += seats.length
    }
    if ((round + 1) % 6 === 0) onRounds?.(round + 1)
  }
  const retained = collectHeap() - memoryBefore
  // Keep the service and its retained frames reachable through the collection above.
  const roomBytes = Math.max(512 * 1024, retained / (service.matchLoad().active || count))
  const memoryBudgetBytes = Math.max(0, Math.min(freeMemory() + Math.max(0, retained) - 512 * mib, heapLimit - memoryBefore))
  const actionMs = latencies.reduce((total, elapsed) => total + elapsed, 0) / latencies.length
  latencies.sort((a, b) => a - b)
  return { rooms: count, actions: latencies.length, polls, actionMs,
    actionP95Ms: latencies[Math.ceil(latencies.length * .95) - 1], pollMs: pollMs / polls,
    tickMsPerRoom: tickMs / activeRoomSamples, roomBytes, memoryBudgetBytes,
    uploadBytesPerSecond: actionBytes / latencies.length * benchmarkPvpActionsPerSecond + pollBytes / polls * benchmarkPvpPollsPerSecond }
}

function sampleAi(decks: readonly DeckList[], report: (completed: number) => void) {
  const timings: number[] = []
  for (let game = 0; game < aiGames; game++) {
    let state = createMatch(battleCatalog, { p1: decks[(game * 2) % decks.length], p2: decks[(game * 2 + 1) % decks.length] }, 93551 + game)
    for (let turn = 0; turn < decisionsPerGame && state.phase !== 'ended'; turn++) {
      const startedAt = performance.now()
      const action = chooseAiAction(state, battleCatalog)
      const elapsed = performance.now() - startedAt
      if (!action) break
      const next = act(state, battleCatalog, action)
      if (!next.ok) break
      timings.push(elapsed)
      state = next.state
      if (timings.length % 8 === 0) report(timings.length)
    }
  }
  timings.sort((a, b) => a - b)
  return { aiDecisions: timings.length, aiDecisionP95Ms: timings[Math.ceil(timings.length * .95) - 1] ?? 0 }
}

function benchmarkDecks() {
  const decks = publishedExampleDecks.filter(deck => !deck.invalidCode && !exampleDeckError(deck, publishedExampleDecks))
    .filter(deck => [...deck.units].every(id => battleCatalog.units[id]) && [...deck.cards].every(id => battleCatalog.cards[id]))
  if (!decks.length) throw new Error('没有可用于压测的完整示例套牌。')
  return decks
}

function botBenchmarkSchedule() {
  const decks = benchmarkDecks()
  const examples = ['example-dart-duel', 'example-plugin-staff', 'example-temple-light', 'example-precision-strike',
    'example-entry-assault', 'example-borrowed-archive'].flatMap(id => decks.find(deck => deck.id === id) ?? [])
  const pool = examples.length >= 2 ? examples : decks.slice(0, 6)
  const fixtures = pool.flatMap((deck, game) => {
    const lists = { p1: deck, p2: pool[(game + 1) % pool.length] }
    let state = createMatch(battleCatalog, lists, 8149 + game * 177)
    const positions = []
    let lastCapturedTurn = 0
    for (let move = 0; move < 60 && state.phase !== 'ended'; move++) {
      const owner = decisionOwner(state)
      if (!isDuelPlayerId(owner)) throw new Error('Invalid seat in duel benchmark')
      const deck = lists[owner]
      if (state.turn !== lastCapturedTurn && !state.pendingChoice && state.players[owner].energy >= 4) {
        const choices = legalActions(state, battleCatalog).length
        if (choices >= 6) { positions.push({ state, deck, choices }); lastCapturedTurn = state.turn }
      }
      const action = chooseAiAction(state, battleCatalog, undefined, false, { deck })
      if (!action) break
      const result = act(state, battleCatalog, action)
      if (!result.ok) break
      state = result.state
      state.eventTrace = []
      state.history = compactSimulationHistory(state)
    }
    return positions
  }).flat()
  if (!fixtures.length) throw new Error('无法生成有效的人机压测局面。')
  fixtures.sort((a, b) => Math.abs(a.choices - 9) - Math.abs(b.choices - 9))
  const distinct = new Set<typeof fixtures[number]>()
  const schedule = [8, 10, 9, 11].flatMap(choices => {
    const fixture = fixtures.find(row => row.choices === choices)
    if (!fixture) return []
    distinct.add(fixture)
    return [fixture]
  })
  schedule.push(...fixtures.filter(fixture => !distinct.has(fixture)))
  return schedule
}

function measureBotBenchmark(schedule: ReturnType<typeof botBenchmarkSchedule>, depth: number, tables: number,
  progress: (fraction: number) => void): BotBenchmarkResult {
  const samples = (depth > 0 ? [0, depth] : [0]).map(depth => ({ depth, decisions: [] as number[], batchTimes: [] as number[],
    completedSearches: [] as number[], exhausted: 0, limited: 0, maxDepth: 0 }))
  const batches = depth >= 4 ? 3 : 6
  const deadline = performance.now() + 72_000
  let timeLimited = false
  for (let round = 0; round < batches && !timeLimited; round++) {
    const batchTimes = samples.map(() => 0)
    for (let table = 0; table < tables; table++) {
      if (performance.now() >= deadline) { timeLimited = true; break }
      const { state, deck } = schedule[(round * tables + table) % schedule.length]
      for (const [index, sample] of samples.entries()) {
        const started = performance.now()
        const baseline = chooseAiAction(state, battleCatalog, undefined, true, { deck })
        let action = baseline
        if (sample.depth) {
          const searchStart = performance.now()
          const search = benchmarkFullAiSearch(state, battleCatalog, sample.depth, { deck },
            { budget: 18_000, deadline: Math.min(deadline, searchStart + 8000) })
          if (search.depth === sample.depth) sample.completedSearches.push(performance.now() - searchStart)
          else if (search.limited) sample.limited++
          else sample.exhausted++
          sample.maxDepth = Math.max(sample.maxDepth, search.depth)
          action = search.lines[0]?.path[0] ?? baseline
        }
        sample.decisions.push(performance.now() - started)
        if (!action || !act(state, battleCatalog, action, undefined, undefined, { pauseForHandoff: true }).ok) throw new Error('人机压测遇到无效决策。')
        batchTimes[index] += performance.now() - started
      }
      progress((round * tables + table + 1) / (batches * tables))
    }
    if (!timeLimited) samples.forEach((sample, index) => sample.batchTimes.push(batchTimes[index]))
  }
  const p95 = (values: number[]) => values.sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1]
  return { tables, timeLimited, samples: samples.map(({ decisions, batchTimes, completedSearches, ...metrics }) => ({
    ...metrics, decisions: decisions.length, decisionP95Ms: p95(decisions), batches: batchTimes.length,
    fullDepth: completedSearches.length, fullSearchP95Ms: p95(completedSearches), batchP95Ms: p95(batchTimes),
    batchMaxMs: batchTimes.length ? Math.max(...batchTimes) : undefined })) }
}

export function runBotBenchmark(depth: number, tables: number, progress: (fraction: number) => void) {
  return measureBotBenchmark(botBenchmarkSchedule(), depth, tables, progress)
}

export function runBotBenchmarkSuite(tables: number, maxDepth: number,
  progress: (depth: number, fraction: number) => void, save: (depth: number, result: BotBenchmarkResult) => void) {
  const schedule = botBenchmarkSchedule()
  for (let depth = 0; depth <= maxDepth; depth++) {
    progress(depth, 0)
    save(depth, measureBotBenchmark(schedule, depth, tables, fraction => progress(depth, fraction)))
  }
}

export function runServerBenchmark(progress: (sample: CapacityProgress) => void, host: BenchmarkHost) {
  if (host.freeMemory() < 512 * mib) throw new Error('机器可用内存不足 512 MiB，无法安全开始压测。')
  const decks = benchmarkDecks()
  sampleRooms(2, decks, host)
  const startedAt = performance.now()
  const workTotal = stages.reduce((total, count) => total + count * rounds, aiGames * decisionsPerGame * aiWorkPerDecision)
  let workDone = 0
  const samples: CapacitySample[] = []
  for (const count of stages) {
    if (samples.length && host.freeMemory() < 1024 * mib) break
    const report = (completed: number) =>
      progress({ rooms: count, workDone: workDone + count * completed, workTotal, elapsedMs: performance.now() - startedAt })
    report(0)
    samples.push(sampleRooms(count, decks, host, report))
    workDone += count * rounds
  }
  const peak = samples.at(-1)!
  const reportAi = (completed: number) => progress({ rooms: peak.rooms, testingAi: true,
    workDone: workDone + completed * aiWorkPerDecision, workTotal, elapsedMs: performance.now() - startedAt })
  reportAi(0)
  const ai = sampleAi(decks, reportAi)
  return { ...estimateCapacity(peak), ...ai, hardware: host.hardware, actions: samples.reduce((total, sample) => total + sample.actions, 0),
    polls: samples.reduce((total, sample) => total + sample.polls, 0) }
}
