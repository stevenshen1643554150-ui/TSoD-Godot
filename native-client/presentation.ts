import { soundsInStep } from '../src/ui/presentation/battleAudio'
import { isPlayerId, type PlayerId } from '../src/engine/events'
import { blackHoleClose, blackHoleSwallow, defeatCutRise, isDeployedDefeatSource,
  mordredAngles, mordredTimeline, virgoBeamEnd, virgoHold, virgoImpact } from '../src/ui/presentation/defeat'
import { areasInStep, cardProcessTiming, cardShowcaseDisplay, isTableBreak, type Cue, type PresentationStep } from '../src/ui/presentation/records'
import { createSpotlightFlashBeats, fangBiteMs, isProjectileEffect, projectileDuration, projectileContact, spotlightTiming } from '../src/ui/presentation/visualEffects'
import { attackApproachSettleMs, attackContactDelay, attackLaneContactDelay, attackWindupTravelMs,
  presentationDuration, rapidHitStepShares } from '../src/ui/presentation/presentationTiming'
import { attackRecoilDuration } from '../src/ui/presentation/impactMotion'

export function projectPresentationBatch(steps: readonly PresentationStep[], viewer: PlayerId = 'p1', publicView = false, revealHands = false) {
  const rapid = rapidHitStepShares(steps)
  const hits = new Map(steps.flatMap(step => step.cues.flatMap(cue =>
    cue.attackHit?.strike ? [[cue.attackHit.id, cue] as const] : [])))
  const synchronized = new Set(steps.flatMap(step => step.cues.flatMap(cue => {
    const hit = cue.kind === 'attack' && hits.get(cue.eventId)
    return hit && hit.targets[0] === cue.targets[0] ? [hit.eventId] : []
  })))
  return steps.map(step => projectPresentation(step, viewer, publicView, rapid.get(step), hits, synchronized, revealHands))
}

export function projectPresentation(step: PresentationStep, viewer: PlayerId = 'p1', publicView = false,
    rapidShare?: number, hits = new Map<number, Cue>(), synchronized = new Set<number>(), revealHands = false) {
  const areas = areasInStep(step).map(area => ({ ...area, fromUnit: Object.values(step.frame.players)
    .some(player => player.units.some(unit => unit.id === area.source)) }))
  const attack = step.cues.find(cue => cue.kind === 'attack')
  const hit = attack && hits.get(attack.eventId)
  const redirected = !!hit && hit.targets[0] !== attack?.targets[0]
  const attackDamage = hit && !redirected ? hit.value ?? 0 : 0
  const contactAt = isPlayerId(attack?.targets[0]) ? attackLaneContactDelay : attackContactDelay
  const recoilEnd = attack && !redirected ? contactAt + attackRecoilDuration(attackDamage) : 0
  const cardTimings = new Map(step.cues.map(cue => [cue.order,
    cardProcessTiming(cue, publicView && cue.owner === viewer ? (viewer === 'p1' ? 'p2' : 'p1') : viewer, 1, revealHands)]))
  const duration = Math.max(presentationDuration(step, { rapidShare }), recoilEnd,
    ...Array.from(cardTimings.values(), timing => timing?.duration ?? 0))
  const spotlightFlashes = step.cues.some(cue => cue.replacementAnimation === 'spotlight') ? createSpotlightFlashBeats() : undefined
  return {
    duration, contactAt, areas,
    sounds: soundsInStep(step, duration, contactAt, false, cue => cardTimings.get(cue.order)?.exitAt, spotlightFlashes),
    cues: step.cues.map(cue => {
      const concealedHand = cue.handMotion?.direction === 'in' && (!revealHands && (cue.owner !== viewer || publicView))
      const display = concealedHand ? undefined : cardShowcaseDisplay(cue, publicView ? undefined : viewer, revealHands)
      return {
        kind: cue.kind, eventId: cue.eventId, owner: cue.owner, source: cue.source, targets: cue.targets,
        label: cue.label, value: cue.value == null ? undefined : String(cue.value), dieSize: cue.dieSize,
        cardOrigin: cue.cardOrigin, cardRelease: cue.cardRelease, discardFrom: cue.discardFrom, handMotion: cue.handMotion,
        tableBreak: isTableBreak(cue), swapAroundEdges: cue.swapAroundEdges, cardFlip: !!display && (cue.cardReveal === 'everyone' || cue.cardReveal === 'opponent' && !revealHands && (publicView || cue.owner !== viewer)),
        display: display && { art: display.unitId ?? display.cardId ?? display.definitionId, name: display.name, caption: display.caption },
        visuals: cue.visuals,
        ...(cue.replacementAnimation === 'spotlight' && { spotlightFlashes, spotlightTiming }),
        ...(cue.kind === 'attack' && { attackDamage, approachMs: Math.min(duration, contactAt + attackApproachSettleMs) }),
        ...(cue.kind === 'attack-windup' && { windupMs: attackWindupTravelMs }),
        synchronized: cue.kind === 'damage' && synchronized.has(cue.eventId) && !cue.visuals?.length,
        effectMs: cue.visuals?.includes('fang-bite') ? fangBiteMs : undefined,
        projectileMs: (cue.visuals ?? []).filter(isProjectileEffect).map(projectileDuration)[0], projectileContact,
        move: cue.move, targetSearch: cue.targetSearch, attackHit: cue.attackHit,
        defeatStyle: cue.defeatStyle, replacementAnimation: cue.replacementAnimation, cardTiming: cardTimings.get(cue.order),
        defeatMotion: cue.kind !== 'defeat' ? undefined : cue.defeatStyle === 'mordred'
          ? { ...mordredTimeline(!isDeployedDefeatSource(step.frame, cue.source)), angles: mordredAngles }
          : cue.defeatStyle === 'virgo' ? { impact: virgoImpact, hold: virgoHold, end: virgoBeamEnd }
            : cue.defeatStyle === 'black-hole' ? { swallow: blackHoleSwallow, close: blackHoleClose }
              : { rise: defeatCutRise },
        replacement: cue.replacement && {
          previousUnitId: cue.replacement.previousUnitId,
          before: !cue.replacement.before.concealed ? cue.replacement.before.artId : undefined,
          after: !cue.replacement.after.concealed ? cue.replacement.after.artId : undefined,
        },
      }
    }),
  }
}
