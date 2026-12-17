import { createAiExperience, defaultTrainingDepths, defaultTrainingLimits, trainingTiers, validTrainingDepth, validTrainingLimit,
  type AiExperienceSnapshot, type TrainingCounts, type TrainingTier } from '../engine/aiExperience'
import type { DeckList } from '../engine/deck'
import type { TacticUnfinished } from '../engine/deckTacticAudit'

export const aiTrainingStorageKey = 'dimension-summon.ai-match-experience.v1'
export const aiTrainingChangedEvent = 'tsod:ai-training-changed'
export const trainingIssuesStorageKey = 'dimension-summon.ai-training-unfinished.v1'
const goalKey = 'dimension-summon.ai-match-training-limits'
const depthKey = 'dimension-summon.ai-match-training-depths'

type TrainingIssueSummary = {
  counts: Partial<Record<TacticUnfinished['reason'], number>>
  latest: TacticUnfinished
}
export type TrainingIssues = Record<string, Partial<Record<TacticUnfinished['phase'], TrainingIssueSummary>>>
export function readTrainingIssues(): TrainingIssues {
  try { return JSON.parse(localStorage.getItem(trainingIssuesStorageKey) ?? '{}') ?? {} }
  catch { return {} }
}

export function recordTrainingIssue(signature: string, issue: TacticUnfinished, unsaved?: TrainingIssues) {
  const issues = unsaved ?? readTrainingIssues()
  const deck = issues[signature]
  const counts = deck?.[issue.phase]?.counts ?? {}
  const latest = { ...issue, detail: issue.detail?.slice(0, 160) }
  const next = Object.fromEntries([...Object.entries(issues).filter(([id]) => id !== signature),
    [signature, { ...deck, [issue.phase]: { counts: { ...counts, [issue.reason]: (counts[issue.reason] ?? 0) + 1 }, latest } }],
  ].slice(-500)) as TrainingIssues
  try {
    localStorage.setItem(trainingIssuesStorageKey, JSON.stringify(next))
    return { issues: next, saved: true }
  } catch { return { issues: next, saved: false } }
}

function readTrainingCounts(key: string, defaults: TrainingCounts, valid: (tier: TrainingTier, value: number) => boolean): TrainingCounts {
  try {
    const counts = JSON.parse(localStorage.getItem(key) ?? 'null') as TrainingCounts | null
    if (counts && trainingTiers.every(tier => valid(tier, counts[tier]))) return counts
  } catch { /* Use the default when browser storage is unavailable. */ }
  return { ...defaults }
}

function saveTrainingCounts(key: string, counts: TrainingCounts) {
  try {
    localStorage.setItem(key, JSON.stringify(counts))
    return true
  } catch { return false }
}
export const readAiTrainingLimits = () => readTrainingCounts(goalKey, defaultTrainingLimits, (_, value) => validTrainingLimit(value))
export const saveAiTrainingLimits = (limits: TrainingCounts) => saveTrainingCounts(goalKey, limits)
export const readAiTrainingDepths = () => readTrainingCounts(depthKey, defaultTrainingDepths, validTrainingDepth)
export const saveAiTrainingDepths = (depths: TrainingCounts) => saveTrainingCounts(depthKey, depths)

export function readAiTraining(): unknown {
  try { return JSON.parse(localStorage.getItem(aiTrainingStorageKey) ?? 'null') }
  catch { return undefined }
}

export const localAiExperience = createAiExperience(readAiTraining())

export function saveAiTraining(snapshot: AiExperienceSnapshot) {
  localStorage.setItem(aiTrainingStorageKey, JSON.stringify(snapshot))
  localAiExperience.load(snapshot)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(aiTrainingChangedEvent))
}

export function clearLocalDeckExperience(deck: DeckList) {
  const experience = createAiExperience(readAiTraining())
  experience.forget(deck)
  const snapshot = experience.snapshot()
  saveAiTraining(snapshot)
  localAiExperience.forget(deck)
  return snapshot
}

export function replaceLocalDeckExperience(replacement: AiExperienceSnapshot) {
  const experience = createAiExperience(readAiTraining())
  experience.load(replacement)
  const snapshot = experience.snapshot()
  saveAiTraining(snapshot)
  return snapshot
}
