import { battleCatalog } from '../src/data/collection'
import { bannedDeckCards, publishedRestrictions } from '../src/data/contentRestrictions'
import { exampleDeckError, publishedExampleDecks } from '../src/data/exampleDecks'
import type { SavedDeck } from '../src/data/localDecks'
import { baselinePolicy } from '../src/engine/ai'
import { aiDeckSignature, createAiExperience, defaultTrainingDepths, defaultTrainingLimits, forecastGamesForGoal, nextTrainingDeck,
  totalTraining, trainingDepthLimit, trainingRemaining, trainingTiers, validTrainingDepth, validTrainingLimit,
  type AiExperienceSnapshot, type TrainingCounts, type TrainingTier } from '../src/engine/aiExperience'
import { auditTacticMatch } from '../src/engine/deckTacticAudit'
import { trainTeamMatch } from '../src/engine/teamTraining.worker'
import { teamSeats } from '../src/engine/teamBattle'

type Format = 'solo' | 'team'
type Checkpoint = { format: Format; validation: boolean; limits: TrainingCounts; depths: TrainingCounts;
  seed: number; index: number; targetIds: string[]; signatures: string[]; total: number; finished: number; recent: GameSummary[] }
type Store = Partial<Record<Format, AiExperienceSnapshot>> & { checkpoint?: Checkpoint }
type GameRequest = { format: Format; deck: SavedDeck; opponents: SavedDeck[]; seed: number; index: number;
  tier?: TrainingTier; depth?: number; experience: AiExperienceSnapshot }
type GameResult = { experience?: AiExperienceSnapshot; result: string; turns?: number }
type GameSummary = { name: string; result: string; turns?: number }
type StartWorker = (receive: (result: GameResult | { error: string }) => void, fail: (error: Error) => void) =>
  { postMessage(request: GameRequest): void; terminate(): void }

export function runNativeTrainingGame({ format, deck, opponents, tier, depth, seed, index, experience }: GameRequest): GameResult {
  if (format === 'team') {
    const result = trainTeamMatch({ deck, pool: opponents, seat: teamSeats[index % teamSeats.length], seed, tier, depth, experience })
    return { experience: result.experience, result: result.won ? 'win' : 'loss', turns: result.turns }
  }
  const model = createAiExperience(experience)
  const rival = opponents[Math.floor(index / 2) % opponents.length]
  const result = auditTacticMatch(battleCatalog, deck, rival, index % 2 ? 'p2' : 'p1', seed,
    tier ? 'training' : 'evaluation', model, baselinePolicy, undefined, tier, depth)
  return { experience: tier && result.result !== 'limit' ? model.snapshot() : undefined, result: result.result }
}

export function createNativeBatchTraining(read: () => Store | undefined, save: (state: Store) => void, spawn: StartWorker) {
  let state = read() ?? {}
  let format: Format = 'solo'
  let pool: SavedDeck[] = []
  let model = createAiExperience(state.solo)
  let worker: ReturnType<StartWorker> | undefined
  let run: ReturnType<typeof setup> | undefined
  let phase = 'idle'
  let error = ''
  let recent: GameSummary[] = []
  let current = ''
  let currentId = ''
  let runningSettings = { limits: defaultTrainingLimits, depths: defaultTrainingDepths }
  let inFlight = false
  let finished = 0
  let total = 0
  const persist = () => {
    state = { ...state, [format]: model.snapshot(), ...(run && { checkpoint: {
      format, validation: run.validation, limits: run.limits, depths: run.depths, seed: run.seed, index: run.index,
      targetIds: run.entries.map(entry => entry.deck.id), signatures: run.entries.map(entry => aiDeckSignature(entry.deck)),
      finished, total, recent,
    } }) }
    save(state)
  }
  function stop(next = 'idle') {
    const active = worker
    worker = undefined
    inFlight = false
    run = undefined
    phase = next
    active?.terminate()
    if (next === 'complete' && state.checkpoint) { state = { ...state, checkpoint: undefined }; save(state) }
  }
  function setup(targets: SavedDeck[], input: Record<string, unknown>, limits: TrainingCounts, depths: TrainingCounts) {
    const validation = input.operation === 'validate'
    return { limits, depths, validation, validationGames: forecastGamesForGoal(totalTraining(limits)), seed: Date.now() >>> 0, index: 0,
      entries: targets.map((deck, order) => ({ deck, order, lastPlayed: 0, counts: model.trainingByTier(deck), limits })) }
  }
  function dispatch() {
    if (!worker || !run || phase !== 'running' || inFlight) return
    const selected = run.validation ? undefined : nextTrainingDeck(run.entries)
    const entry = selected?.entry ?? (run.validation && run.entries[Math.floor(run.index / run.validationGames)])
    if (!entry || run.index >= Math.max(total * 3, total + 4)) {
      if (entry) error = '部分模拟达到了行动上限，未完成的对局未计入训练经验。'
      stop(entry ? 'error' : 'complete')
      return
    }
    const tier = selected && trainingTiers[selected.tier]
    current = entry.deck.name
    currentId = entry.deck.id
    inFlight = true
    const active = worker
    try {
      active.postMessage({ format, deck: entry.deck,
        opponents: pool.filter(deck => aiDeckSignature(deck) !== aiDeckSignature(entry.deck)),
        index: run.index, tier, depth: tier ? trainingDepthLimit(tier, run.depths) || undefined : undefined,
        seed: (run.seed + Math.floor(run.index / (format === 'team' ? 4 : 2))) >>> 0, experience: model.snapshot() })
    } catch (failure) { error = (failure as Error).message; stop('error') }
  }
  function view() {
    return { format, phase, finished, total, current, error, recent,
      canRestore: !worker && !!state.checkpoint,
      ...runningSettings,
      decks: pool.map(deck => ({ id: deck.id, name: deck.name, counts: model.trainingByTier(deck) })) }
  }
  function handle(input: Record<string, unknown>, examples = publishedExampleDecks, personal: SavedDeck[] = []) {
    if (!worker) {
      format = input.operation === 'restore' && state.checkpoint ? state.checkpoint.format
        : input.format === 'team' ? 'team' : input.format === 'solo' ? 'solo' : format
      model = createAiExperience(state[format])
      pool = [...new Map([...examples, ...personal].filter(deck => !exampleDeckError(deck, []) &&
        !bannedDeckCards(deck, publishedRestrictions.cards).length).map(deck => [aiDeckSignature(deck), deck])).values()]
    }
    if (input.operation === 'stop') stop()
    else if (input.operation === 'pause' && phase === 'running') phase = 'paused'
    else if (input.operation === 'resume' && phase === 'paused') { phase = 'running'; dispatch() }
    else if (input.operation === 'forget' && !worker) {
      const deck = pool.find(item => item.id === input.deck)
      if (!deck || input.confirmed !== true) throw Error('请选择要清除训练经验的套牌。')
      model.forget(deck); persist()
    } else if (input.operation === 'start' || input.operation === 'validate' || input.operation === 'restore') {
      if (worker) throw Error('已有训练任务。')
      const checkpoint = input.operation === 'restore' ? state.checkpoint : undefined
      if (input.operation === 'restore' && !checkpoint) throw Error('当前没有可恢复的训练任务。')
      const targets = checkpoint ? checkpoint.targetIds.flatMap(id => pool.find(deck => deck.id === id) ?? [])
        : input.deck ? pool.filter(deck => deck.id === input.deck) : pool
      if (!targets.length || pool.length < 2) throw Error('至少需要两套可训练的套牌。')
      if (checkpoint && (targets.length !== checkpoint.targetIds.length ||
          targets.some((deck, index) => aiDeckSignature(deck) !== checkpoint.signatures?.[index])))
        throw Error('用于训练的套牌已变更，请重新选择。')
      const limits = checkpoint?.limits ?? { ...defaultTrainingLimits, ...input.limits as TrainingCounts }
      const depths = checkpoint?.depths ?? { ...defaultTrainingDepths, ...input.depths as TrainingCounts }
      if (!trainingTiers.every(tier => validTrainingLimit(limits[tier]) && validTrainingDepth(tier, depths[tier])))
        throw Error('局数或试算深度超出允许范围。')
      runningSettings = { limits, depths }
      finished = checkpoint?.finished ?? 0; recent = checkpoint?.recent ?? []; error = ''; current = ''
      run = setup(targets, checkpoint?.validation ? { operation: 'validate' } : input, limits, depths)
      if (checkpoint) { run.seed = checkpoint.seed; run.index = checkpoint.index }
      total = checkpoint?.total ?? (run.validation ? targets.length * run.validationGames
        : run.entries.reduce((sum, entry) => sum + trainingRemaining(limits, entry.counts), 0))
      if (!total) { stop('complete'); return view() }
      const active = spawn(result => {
        if (worker !== active || !run) return
        inFlight = false
        if ('error' in result) { error = result.error; stop('error'); return }
        try {
          if (result.experience) model = createAiExperience(result.experience)
          const entry = run.entries.find(item => item.deck.id === currentId)
          if (entry) { entry.counts = model.trainingByTier(entry.deck); entry.lastPlayed = run.index + 1 }
          if (result.experience || run.validation) finished++
          recent = [{ name: current, result: result.result, turns: result.turns }, ...recent].slice(0, 12)
          run.index++
          persist()
          dispatch()
        } catch (failure) { error = (failure as Error).message; stop('error') }
      }, failure => { if (worker === active) { error = failure.message; stop('error') } })
      worker = active
      phase = 'running'
      try { persist() }
      catch (failure) { stop('error'); throw failure }
      dispatch()
    }
    return view()
  }
  return { handle, stop }
}
