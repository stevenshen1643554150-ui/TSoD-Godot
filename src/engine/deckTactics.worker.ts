import { battleCatalog } from '../data/collection'
import { aiDeckSignature, createAiExperience, estimatedTrainingWork, forecastGamesForGoal, nextTrainingDeck, totalTraining, trainingDepthLimit, trainingRemaining, trainingTiers, validationGameWork,
  type AiExperienceSnapshot, type TrainingCounts, type TrainingTier } from './aiExperience'
import type { AiPolicy } from './ai'
import type { DeckList } from './deck'
import { auditTacticMatch, type TacticMatch, type TacticUnfinished } from './deckTacticAudit'
import type { CardMatchSample } from '../data/cardStatistics'

type NamedDeck = DeckList & { name: string }
type RotationEntry = {
  deck: NamedDeck; opponents: NamedDeck[]; limits: TrainingCounts; order: number
  counts: TrainingCounts; attemptLimit: number; attempts: number; lastPlayed: number; exhausted?: true
}
type WorkRequest = { seed: number; policy: AiPolicy; experience?: unknown } & (
  | { kind: 'audit'; deck: DeckList; opponents: readonly NamedDeck[]; pairs: number }
  | { kind: 'rotate'; decks: readonly NamedDeck[]; opponents: readonly NamedDeck[]; limits: TrainingCounts;
      replaceOld?: true | 'retrain' | 'batch'; priority?: string; selection?: { tier: TrainingTier; one: boolean }; depths?: TrainingCounts; batchId?: string;
      validateOnly?: true }
)
export type BatchTrainingCheckpoint = {
  version: 1; revision: number
  request: Extract<WorkRequest, { kind: 'rotate' }> & { batchId: string; replaceOld: 'batch' }
  completed: number; checking: boolean; deckIndex: number; estimate: { attempts: number; games: number; wins: number }
  priority?: string; training: { attempts: number; lastPlayed: number; counts: TrainingCounts }[]
  draft: AiExperienceSnapshot; validation?: AiExperienceSnapshot
}
export type TacticWorkerRequest = WorkRequest | { kind: 'pause' | 'resume' } | { kind: 'prioritize'; signature: string }
  | { kind: 'resume-batch'; checkpoint: BatchTrainingCheckpoint } | { kind: 'batch-saved'; revision: number }
export type TacticWorkerResponse =
  | { kind: 'match'; entry: TacticMatch; snapshot?: AiExperienceSnapshot; sample?: CardMatchSample }
  | { kind: 'unfinished'; signature: string; issue: TacticUnfinished }
  | { kind: 'rotation'; name: string; games: number; target: number;
      tier: TrainingTier; tierGames: number; tierTarget: number; signature: string; counts: TrainingCounts;
      workDone: number; workTotal: number }
  | { kind: 'forecast'; name: string; attempts: number; target: number; workDone: number; workTotal: number;
      snapshot?: AiExperienceSnapshot; replacement?: true }
  | { kind: 'paused' }
  | { kind: 'priority'; name?: string }
  | { kind: 'done'; rotation?: true; incomplete?: string[]; snapshot?: AiExperienceSnapshot; batchId?: string }
  | { kind: 'batch-checkpoint'; checkpoint: BatchTrainingCheckpoint;
      match?: { entry: TacticMatch; sample?: CardMatchSample }; unfinished?: { signature: string; issue: TacticUnfinished } }
  | { kind: 'error'; error: string }

const worker = self as unknown as {
  postMessage: (result: TacticWorkerResponse) => void
  onmessage: ((message: MessageEvent<TacticWorkerRequest>) => void) | null
}
let task: WorkRequest | undefined
let rotation: RotationEntry[] = []
let experience: ReturnType<typeof createAiExperience> | undefined
let frozenOpponents: ReturnType<typeof createAiExperience> | undefined
let validationOpponents: ReturnType<typeof createAiExperience> | undefined
let validationSnapshot: AiExperienceSnapshot | undefined
let candidateEvaluation: ReturnType<typeof createAiExperience> | undefined
let completed = 0
let plannedWork = 0
let plannedValidation = 0
let validationDone = 0
let deckIndex = 0
let priority: RotationEntry | undefined
let incomplete: string[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let checking = false
let estimate = { attempts: 0, games: 0, wins: 0 }
let batchRevision = 0
let pendingSave: number | undefined
let paused = false

function saveBatchBoundary(delay: number, match?: Extract<TacticWorkerResponse, { kind: 'batch-checkpoint' }>['match'],
  unfinished?: Extract<TacticWorkerResponse, { kind: 'batch-checkpoint' }>['unfinished']) {
  if (task?.kind !== 'rotate' || task.replaceOld !== 'batch' || !task.batchId) {
    timer = setTimeout(playNext, delay)
    return
  }
  const { batchId } = task
  pendingSave = batchRevision++
  worker.postMessage({ kind: 'batch-checkpoint', checkpoint: {
    version: 1, revision: pendingSave, request: { ...task, batchId, replaceOld: 'batch' },
    completed, checking, deckIndex, estimate: { ...estimate }, priority: priority && aiDeckSignature(priority.deck),
    training: rotation.map(({ attempts, lastPlayed, counts }) => ({ attempts, lastPlayed, counts: { ...counts } })),
    draft: experience!.batchSnapshot(), validation: validationSnapshot,
  }, match, unfinished })
}

function reportUnfinished(deck: DeckList, result: TacticMatch) {
  const { unfinished, mode, opponent, seat, seed, trainingTier } = result
  if (unfinished && (mode === 'training' || mode === 'evaluation')) {
    const issue: TacticUnfinished = { ...unfinished, phase: mode, opponent, seat, seed, trainingTier }
    const data = { signature: aiDeckSignature(deck), issue }
    if (task?.kind === 'rotate' && task.batchId) return data
    worker.postMessage({ kind: 'unfinished', ...data })
  }
}

function remainingWork(depths?: TrainingCounts) {
  return rotation.reduce((sum, item) => sum + estimatedTrainingWork(item.limits, item.counts, depths), 0)
}

function workProgress(depths?: TrainingCounts) {
  const workTotal = plannedWork + plannedValidation * validationGameWork
  const workDone = plannedWork - remainingWork(depths) + validationDone * validationGameWork
  return { workDone: Math.min(workTotal, workDone), workTotal }
}

function currentForecast(model: NonNullable<typeof experience>, deck: DeckList, target: number) {
  const stored = model.forecast(deck)
  return !!stored && stored.attempts >= target && stored.trainingGames === model.trainingGames(deck)
}

function checkNext(current: Extract<WorkRequest, { kind: 'rotate' }>, goal: number) {
  const learned = experience!
  const target = forecastGamesForGoal(goal)
  const changedPool = rotation.length > 1 && completed > 0
  while (!current.validateOnly && !changedPool && rotation[deckIndex] && currentForecast(learned, rotation[deckIndex].deck, target)) deckIndex++
  const entry = rotation[deckIndex]
  if (!entry) {
    task = undefined
    worker.postMessage({ kind: 'done', rotation: true, ...(incomplete.length && { incomplete }),
      ...(current.replaceOld === 'batch' && { snapshot: learned.snapshot(current.decks), ...(current.batchId && { batchId: current.batchId }) }) })
    return
  }
  if (current.replaceOld && estimate.attempts >= target && !estimate.games) throw Error('验证局均未结算，旧经验已保留。')
  if (!estimate.attempts) {
    candidateEvaluation = undefined
    worker.postMessage({ kind: 'forecast', name: entry.deck.name, attempts: 0, target, ...workProgress(current.depths) })
  }
  if (current.replaceOld && !candidateEvaluation) {
    const signature = aiDeckSignature(entry.deck)
    const reference = validationSnapshot ?? frozenOpponents?.snapshot()
    candidateEvaluation = createAiExperience(learned.snapshot([entry.deck]),
      reference && { ...reference, profiles: reference.profiles.filter(([id]) => id !== signature) })
  }
  const pairing = Math.floor(estimate.attempts / 2)
  const side = estimate.attempts % 2 ? 'p2' : 'p1'
  const rival = entry.opponents[(entry.opponents.length - 1 - pairing % entry.opponents.length)]
  const seed = ((current.seed ^ 0x9e3779b9) + 381 * entry.order + 14621 * pairing) >>> 0
  const result = auditTacticMatch(battleCatalog, entry.deck, rival, side, seed, 'evaluation',
    candidateEvaluation ?? learned, current.policy, validationOpponents)
  const unfinished = reportUnfinished(entry.deck, result)
  estimate.attempts++
  validationDone++
  estimate.games += Number(result.result !== 'limit')
  estimate.wins += Number(result.result === 'win')
  const finished = estimate.attempts >= target
  if (finished) {
    if (current.replaceOld && !estimate.games) {
      if (!current.batchId) throw Error('验证局均未结算，旧经验已保留。')
      saveBatchBoundary(20, undefined, unfinished)
      return
    }
    learned.recordForecast(entry.deck, { ...estimate, trainingGames: learned.trainingGames(entry.deck) })
  }
  worker.postMessage({ kind: 'forecast', name: entry.deck.name, attempts: estimate.attempts, target, ...workProgress(current.depths),
    ...(finished && current.replaceOld !== 'batch' && {
      snapshot: learned.snapshot([entry.deck]), ...(current.replaceOld && { replacement: true }),
    }) })
  if (finished) {
    deckIndex++
    estimate = { attempts: 0, games: 0, wins: 0 }
  }
  saveBatchBoundary(20, undefined, unfinished)
}

function nextTraining(current: Extract<WorkRequest, { kind: 'rotate' }>) {
  const ready = rotation.filter(entry => {
    if (entry.exhausted || !trainingRemaining(entry.limits, entry.counts)) return false
    if (entry.attempts < entry.attemptLimit) return true
    if (current.replaceOld) throw Error('新训练未达到结算局数，旧经验已保留。')
    entry.exhausted = true
    incomplete.push(entry.deck.name)
    return false
  })
  if (priority && !ready.includes(priority)) priority = undefined
  return nextTrainingDeck(ready, priority)
}

function trainNext(current: Extract<WorkRequest, { kind: 'rotate' }>) {
  const goal = totalTraining(current.limits)
  if (checking) return checkNext(current, goal)
  const next = nextTraining(current)
  if (!next) {
    if (current.selection) {
      task = undefined
      worker.postMessage({ kind: 'done', rotation: true, ...(incomplete.length && { incomplete }) })
      return
    }
    checking = true
    deckIndex = 0
    validationSnapshot = current.batchId ? experience!.snapshot(current.opponents) : undefined
    validationOpponents = current.replaceOld && current.replaceOld !== 'batch' ? frozenOpponents :
      createAiExperience(validationSnapshot ?? experience!.snapshot(current.opponents))
    return checkNext(current, goal)
  }
  const { entry, tier: tierIndex } = next
  const tier = trainingTiers[tierIndex]
  const target = totalTraining(entry.limits)
  const report = () => worker.postMessage({ kind: 'rotation', name: entry.deck.name, signature: aiDeckSignature(entry.deck),
    counts: entry.counts, games: target - trainingRemaining(entry.limits, entry.counts),
    target, tier, tierGames: entry.counts[tier], tierTarget: entry.limits[tier], ...workProgress(current.depths) })
  report()
  const fixture = entry.attempts
  const pairing = Math.floor(fixture / 2)
  const rival = entry.opponents[pairing % entry.opponents.length]
  const seed = (current.seed + 381 * entry.order + 14621 * pairing) >>> 0
  const depth = trainingDepthLimit(tier, current.depths)
  const { sample, ...result } = auditTacticMatch(battleCatalog, entry.deck, rival, fixture % 2 ? 'p2' : 'p1', seed,
    'training', experience, current.policy, frozenOpponents, tier, depth || undefined)
  const unfinished = reportUnfinished(entry.deck, result)
  if (!current.batchId) worker.postMessage({ kind: 'match', entry: result, sample,
    snapshot: current.replaceOld || result.result === 'limit' ? undefined : experience!.snapshot([entry.deck]) })
  entry.attempts++
  entry.lastPlayed = ++completed
  entry.counts = experience!.trainingByTier(entry.deck)
  report()
  saveBatchBoundary(20, current.batchId ? { entry: result, sample } : undefined, unfinished)
}

function playNext() {
  timer = undefined
  if (!task) return
  try {
    if (task.kind === 'rotate') return trainNext(task)
    const fixture = Math.floor(completed / 2)
    const seat = fixture % 2 ? 'p2' : 'p1'
    const pairing = Math.floor(fixture / 2)
    const mode = completed % 2 ? 'analysis' : 'search'
    const rival = task.opponents[pairing % task.opponents.length]
    const seed = (task.seed + 14621 * pairing) >>> 0
    const entry = auditTacticMatch(battleCatalog, task.deck, rival, seat, seed, mode, undefined, task.policy)
    worker.postMessage({ kind: 'match', entry })
    if (++completed >= task.pairs * 4) {
      task = undefined
      worker.postMessage({ kind: 'done' })
    } else timer = setTimeout(playNext, 20)
  } catch (error) {
    task = undefined
    worker.postMessage({ kind: 'error', error: error instanceof Error ? error.message : String(error) })
  }
}

worker.onmessage = ({ data: message }) => {
  const restore = message.kind === 'resume-batch' ? message.checkpoint : undefined
  const data = message.kind === 'resume-batch' ? message.checkpoint.request : message
  if (data.kind === 'pause') {
    if (!task) return
    paused = true
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    worker.postMessage({ kind: 'paused' })
  } else if (data.kind === 'resume') {
    paused = false
    if (task && timer === undefined && pendingSave === undefined) timer = setTimeout(playNext, 0)
  } else if (data.kind === 'batch-saved') {
    if (pendingSave !== data.revision) return
    pendingSave = undefined
    if (task && !paused) timer = setTimeout(playNext, 20)
  } else if (data.kind === 'prioritize') {
    const pending = task?.kind === 'rotate' && !task.selection && !checking && rotation.length > 1
      ? rotation.find(({ deck, limits, counts, attempts, attemptLimit }) =>
        aiDeckSignature(deck) === data.signature && attempts < attemptLimit && trainingRemaining(limits, counts) > 0) : undefined
    if (!pending) {
      worker.postMessage({ kind: 'priority' })
      return
    }
    priority = pending
    worker.postMessage({ kind: 'priority', name: pending.deck.name })
  } else if ('seed' in data) {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    const saved = data.kind !== 'audit' ? createAiExperience(data.experience) : undefined
    const refresh = data.kind === 'rotate' && data.replaceOld
    if (data.kind === 'rotate') {
      const unique = [...new Map(data.decks.map(deck => [aiDeckSignature(deck), deck])).values()]
      const pool = refresh === true ? data.opponents.filter(deck => saved!.hasTrainedPolicy(deck, data.limits)) : data.opponents
      rotation = unique.map((deck, order) => {
        const counts = refresh ? { heavy: 0, medium: 0, light: 0 } : saved!.trainingByTier(deck)
        const limits = data.validateOnly ? { heavy: 0, medium: 0, light: 0 } : { ...data.limits }
        if (data.selection) {
          const { tier, one } = data.selection
          for (const other of trainingTiers) if (other !== tier) limits[other] = 0
          if (one) limits[tier] = Math.min(limits[tier], counts[tier] + 1)
        }
        const signature = aiDeckSignature(deck)
        const ownIndex = pool.findIndex(rival => aiDeckSignature(rival) === signature)
        const opponents = [...pool.slice(ownIndex + 1), ...pool.slice(0, ownIndex + 1)]
          .filter(rival => aiDeckSignature(rival) !== signature)
        return { deck, limits, counts, order, attempts: 0, lastPlayed: 0, attemptLimit: trainingRemaining(limits, counts) * 4, opponents }
      })
      if (refresh === true && (rotation.length !== 1 || !rotation[0].opponents.length)) {
        task = undefined
        worker.postMessage({ kind: 'error', error: '换新经验需要一套待训套牌，以及至少一套本地训练达标的其他套牌。' })
        return
      }
      if (refresh === 'batch' && (rotation.length < 2 || !totalTraining(data.limits) ||
          rotation.some(({ deck }) => trainingRemaining(data.limits, saved!.trainingByTier(deck)) > 0))) {
        task = undefined
        worker.postMessage({ kind: 'error', error: '请先补齐所有示例套牌，再整批换新经验。' })
        return
      }
    } else rotation = []
    if (data.kind === 'rotate' ? !rotation.length || rotation.some(entry => !entry.opponents.length) : !data.opponents.length) {
      task = undefined
      worker.postMessage({ kind: 'error', error: '至少需要两套不同的合法套牌才能训练。' })
      return
    }
    task = data
    plannedWork = data.kind === 'rotate' ? remainingWork(data.depths) : 0
    const validationTarget = data.kind === 'rotate' && !data.selection ? forecastGamesForGoal(totalTraining(data.limits)) : 0
    plannedValidation = validationTarget ? rotation.filter(entry => data.kind === 'rotate' &&
      (data.validateOnly || plannedWork || !currentForecast(saved!, entry.deck, validationTarget))).length * validationTarget : 0
    validationDone = restore ? restore.deckIndex * validationTarget + restore.estimate.attempts : 0
    completed = restore?.completed ?? 0
    deckIndex = restore?.deckIndex ?? 0
    const chosen = restore ? restore.priority : data.kind === 'rotate' ? data.priority : undefined
    priority = chosen ? rotation.find(({ deck }) => aiDeckSignature(deck) === chosen) : undefined
    incomplete = []
    checking = restore?.checking ?? false
    estimate = restore ? { ...restore.estimate } : { attempts: 0, games: 0, wins: 0 }
    candidateEvaluation = undefined
    validationSnapshot = restore?.validation
    validationOpponents = validationSnapshot && createAiExperience(validationSnapshot)
    frozenOpponents = refresh || rotation.length > 1 ? createAiExperience(saved?.snapshot(data.opponents)) : undefined
    const prior = refresh ? saved!.snapshot() : undefined
    experience = refresh ? createAiExperience(restore?.draft, prior, !!restore) : saved
    if (restore) rotation.forEach((entry, index) => {
      const progress = restore.training[index]
      entry.attempts = progress.attempts
      entry.lastPlayed = progress.lastPlayed
      entry.counts = experience!.trainingByTier(entry.deck)
    })
    paused = false
    pendingSave = undefined
    batchRevision = restore ? restore.revision + 1 : 0
    if (restore) timer = setTimeout(playNext, 0)
    else saveBatchBoundary(0)
  }
}
