import { defeatDuration, isDeployedDefeatSource } from './defeat'
import { areasInStep, type Cue, type PresentationStep } from './records'
import { alternatingArrowsMs, daggerDrawMs, driftEffectMs, equipmentHandoffMs, fangBiteMs, isDriftEffect,
  transfersFromSource, isEquipmentHandoff, isProjectileEffect, isStreamSweep, mushroomBlastMs, portalMs, projectileDuration,
  replacementAnimationDuration, standardReplacementMs, streamSweepTiming, sweepFadeMs, unitDepartureMs } from './visualEffects'

export const battlefieldRewindTiming = { obscure: 1650, clear: 1250 }
export const battleCueTimes: Record<Cue['kind'], number> = {
  dice: 1450, surrender: 1800,
  'control-swap-darken': 360, 'control-swap-reveal': 460,
  'rewind-obscure': battlefieldRewindTiming.obscure, 'rewind-clear': battlefieldRewindTiming.clear,
  'attack-windup': 290, 'attack-cancel': 340, 'attack-return': 260, attack: 530,
  damage: 850, heal: 850, guard: 670, death: 840, defeat: defeatDuration(), wake: 1020, enter: 820, leave: unitDepartureMs, swap: 530, replace: standardReplacementMs, artwork: 560,
  skill: 1020, draw: 480, insert: 420, view: 120, discard: 570, destroy: 0, image: 440, energy: 390, stats: 610,
  status: 520, sleep: 390, card: 190, 'skin-takeover': 1540,
  fx: 530, area: 390,
}
export const continuousHitMs = 305
export const attackContactDelay = 168
export const attackLaneContactDelay = 265
export const attackApproachSettleMs = 109
export const attackWindupTravelMs = 210
const playShowcaseTime = 1200
export const rapidImpactMs = battleCueTimes.damage

export function rapidHitStepShares(steps: readonly PresentationStep[]) {
  const shares = new Map<PresentationStep, number>()
  let previous: { index: number; series: number } | undefined
  for (const [index, step] of steps.entries()) {
    const series = step.cues.find(cue => cue.rapidHit !== undefined)?.rapidHit
    if (series === undefined) {
      if (step.cues.some(cue => ['view', 'card', 'defeat', 'surrender', 'replace', 'enter', 'leave'].includes(cue.kind))) previous = undefined
      continue
    }
    if (previous?.series === series) {
      const gap = index - previous.index
      // Show intervening state changes within the interval between consecutive hits.
      for (let frame = previous.index; frame < index; frame++) shares.set(steps[frame], .4 / gap)
    }
    previous = { index, series }
  }
  return shares
}

// An ordinary attack pays and draws back in one beat. Keep cue identity for
// drag releases and leave the recorder's frames untouched for replay/seek.
export function withAttackCosts(steps: readonly PresentationStep[]): PresentationStep[] {
  const result: PresentationStep[] = []
  for (const step of steps) {
    const previous = result.at(-1)
    const cost = previous?.cues[0]
    const windup = step.cues[0]
    if (previous?.cues.length === 1 && step.cues.length === 1 &&
        cost?.kind === 'energy' && cost.eventType === 'SPEND_ENERGY' && (cost.value ?? 0) < 0 &&
        windup.kind === 'attack-windup' && windup.eventType === 'ATTACK' &&
        cost.owner === windup.owner && cost.source === windup.source && windup.eventId === cost.eventId + 1 &&
        [cost, windup].every(c => c.parentId === null && !c.visuals?.length && !c.areas?.length && c.rapidHit === undefined)) {
      result[result.length - 1] = { frame: step.frame, cues: [cost, windup] }
    } else result.push(step)
  }
  return result
}

export function presentationDuration(step: PresentationStep, { reducedMotion = false, rapidShare }: {
  reducedMotion?: boolean; rapidShare?: number
} = {}) {
  // Finishing cues must not inherit a sweep fade or a rapid-hit interval.
  const finishes = step.cues.filter(item => item.kind === 'defeat')
  if (finishes.length) return Math.max(...finishes.map(item => cueDuration(step,item)))
  const areas = areasInStep(step)
  const stream = areas.findLast(area => isStreamSweep(area.style))
  const streamTiming = stream && isStreamSweep(stream.style) ? streamSweepTiming[stream.style] : undefined
  const continuousHit = areas.some(area => area.phase === 'hit') &&
    step.cues.every(item => ['damage', 'heal', 'guard', 'death', 'status', 'sleep', 'stats', 'fx'].includes(item.kind))
  const sweepDuration = areas.some(area => area.phase === 'finish') ? sweepFadeMs
    : stream?.phase === 'travel' ? reducedMotion ? 0 : streamTiming?.travel
    : stream?.phase === 'start' && step.cues.every(item => item.kind === 'area') ? 165
    : stream?.holdForChoice && step.cues.every(item => item.kind === 'area' || item.kind === 'view') ? 110 : undefined
  const fullDuration = sweepDuration ?? Math.max(step.cues.some(item => item.kind === 'card') ? playShowcaseTime : 0,
    ...step.cues.map(item => cueDuration(step, item)))
  const normalDuration = continuousHit ? Math.min(fullDuration, stream?.phase === 'hit' ? streamTiming?.hit ?? continuousHitMs : continuousHitMs) : fullDuration
  return rapidShare !== undefined ? rapidImpactMs * rapidShare
    : !reducedMotion && step.cues.some(item => item.rapidHit !== undefined) ? Math.max(normalDuration, rapidImpactMs) : normalDuration
}

export function isStatDelivery(cue: Cue) {
  return transfersFromSource(cue) && cue.visuals?.includes('steal') &&
    !!cue.source && cue.targets.length > 0 && cue.targets.every(target => target !== cue.source)
}

function cueDuration(step: PresentationStep, item: Cue) {
  if (item.kind === 'energy' && !item.visuals?.length && step.cues.some(c => c.kind === 'attack-windup')) return battleCueTimes['attack-windup']
  const styles = item.visuals ?? []
  if (item.targetSearch) return item.targetSearch.candidates.length > 1 ? 1240 + 145 * item.targetSearch.candidates.length : 530
  if (item.kind === 'defeat') return defeatDuration(item.defeatStyle, !isDeployedDefeatSource(step.frame, item.source))
  if (styles.some(isEquipmentHandoff)) return equipmentHandoffMs
  if (styles.includes('alternating-arrows')) return alternatingArrowsMs
  if (styles.includes('mushroom-blast')) return mushroomBlastMs
  if (styles.includes('dagger-draw')) return daggerDrawMs
  if (item.replacementAnimation) return replacementAnimationDuration[item.replacementAnimation]
  if (item.kind === 'enter' && item.replacement) return standardReplacementMs
  if (item.swapAroundEdges) return 780
  if (styles.includes('portal')) return Math.max(portalMs, battleCueTimes[item.kind])
  if (styles.includes('fang-bite')) return Math.max(fangBiteMs, battleCueTimes[item.kind])
  if (styles.some(isDriftEffect)) return driftEffectMs
  return Math.max(isStatDelivery(item) ? 880 : battleCueTimes[item.kind], ...styles.filter(isProjectileEffect).map(projectileDuration))
}
