import { usePolicy } from '../performancePolicy'
import { entryFrames, swapFrames } from './actionFrames'
import { incomingCards, prepareCommonSounds } from '../battleWarmup'
import { RollingDie } from './RollingDie'
import { positionBattleLabels } from './labelLayout'
import { usePageLayer, PageLayer } from '../pageLayer'
import { FinisherStroke } from './FinisherStroke'
import { fieldBounds } from './fieldBounds'
import { currentLanguage, t } from "../language"
import { CardBurn } from './CardBurn'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { isPlayerId, type PlayerId } from '../../engine/events'
import { teamOf, teamSeats } from '../../engine/teamBattle'
import { DisplayCardArt, cardGlyph, cardType, type PreviewDetails } from '../CardPreview'
import { battleCatalog } from '../../data/collection'
import { animationSpeedFactors, type AnimationSpeed } from '../../data/animationSpeed'
import { CardMarks } from '../CardMarks'
import { ConcealedUnitIcon } from '../BattleIcon'
import { LinkedCardDescription } from '../CollectionDetails'
import { displayCardName } from '../cardLanguage'
import { keywordEnglish } from '../translations/keywordEnglish'
import { prepareBattleAudio } from '../audioMixer'
import { playBattleSound, prepareBattleSounds } from '../clickSound'
import { PlayerSkinAvatar } from '../PlayerSkin'
import { UnitArt } from '../unitArt'
import { displayPlayerText, type PlayerNames, type PlayerSkins } from '../playerSkins'
import { areasInStep, cueKey, cardProcessTiming, cardShowcaseDisplay, handSlot, isTableBreak, portraitAnchor, presentationLimit, withSweepFinishes, zone,
  type BattleFrame, type Cue, type PresentationStep, type ReplacementFace } from './records'
import { AreaEffectVisual, areaDockOrigin, areaHasTargetEffect, areaImpact, effectTargetPoint, RoamingSight, TargetEffect } from './VfxVisual'
import { AttackContactFlash } from './AttackContactFlash'
import { ImpactLight } from './ImpactLight'
import { DefeatAftermath } from './DefeatAftermath'
import { prepareFinisherArt } from './finisherArt'
import { ScytheDefeatVisual } from './ScytheDefeatVisual'
import { BlackHoleDefeatVisual } from './BlackHoleDefeatVisual'
import { casterLift, casterScale, MordredDefeatVisual, VirgoDefeatVisual } from './SpecialDefeatVisual'
import { pacedDefeat, defeatStage, defeatCutRise, defeatSlashLine, isDeployedDefeatSource, mordredActionShare } from './defeat'
import { SurrenderFlag } from './SurrenderFlag'
import { attackApproach, attackBackstep, attackLanding, attackRecoil, attackRecoilDuration, attackShake, impactForDamage, impactMotion } from './impactMotion'
import { flushAttackContact, soundsInStep, type BattleSound } from './battleAudio'
import { PortalVisual, portalSettleBeat } from './PortalVisual'
import { EjectReplacement } from './EjectReplacement'
import { EarthReplacement, earthImpactBeat } from './EarthReplacement'
import { CoveredReplacement } from './CoveredReplacement'
import { SpotlightReplacement } from './SpotlightReplacement'
import { WindowReplacement } from './WindowReplacement'
import { GlowReplacement, prepareEntryHalo } from './GlowReplacement'
import { isDriftEffect, isEquipmentHandoff, isProjectileEffect, isSweep, projectileContact, fangBiteMs, rappelImpactBeat,
  siphonContact, transfersFromSource, createSpotlightFlashBeats, spotlightTiming, windowImpactBeat, type AreaFrame, type VisualEffect } from './visualEffects'
import { attackApproachSettleMs, attackContactDelay, attackLaneContactDelay, attackWindupTravelMs as dragWindupTime,
  battleCueTimes as times, isStatDelivery, presentationDuration, rapidHitStepShares, rapidImpactMs, withAttackCosts } from './presentationTiming'
import { battleCardBounds, releaseCueFor, releaseOffset, type BattleRelease, type CardRelease } from '../battleGestures'
import { battleVisualBudget, visualBudgetFor } from './visualBudget'
import { currentGraphicsQuality } from '../../data/graphicsQuality'
import './combat-vfx.css'

export function displayCueLabel(cue: Cue) {
  const { label, kind } = cue
  if (!label || currentLanguage() !== 'en') return label
  const withdrawalSuffix = ' · 退场'
  if (kind === 'leave' && label.endsWith(withdrawalSuffix)) {
    return t('{unit} · 退场', { unit: displayCardName(label.slice(0, -withdrawalSuffix.length)) })
  }
  return label.split(' · ').map(part => {
    const delta = /^([+-]\d+(?:\.\d+)?)( 耐久| 能量(?:上限)?| 卡牌伤害| 查看选项|攻击力|生命值|生命上限)$/.exec(part)
    if (delta) return t('{delta}' + delta[2], { delta: delta[1] })
    const count = /^(休眠|眩晕|印记) (\d+)$/.exec(part)
    if (count) return t(count[1] + ' {count}', { count: count[2] })
    const keywordName = /^[+−]/.test(part) && keywordEnglish[part.slice(1)]?.[0]
    return keywordName ? part[0] + keywordName : t(part)
  }).join(' · ')
}

type Anchors = Map<string, DOMRect>
// Keep the measured fan pose with the snapshot, including after a discard has
// removed the original node. Only store angles, never the underlying card.
const handPoses = new WeakMap<DOMRect, number>()
export type AttackPose = { unitId: string; phase: 'windup'; release?: { x: number; y: number }; aim?: { x: number; y: number } } |
  { unitId: string; phase: 'contact'; x: number; y: number; fromRelease?: boolean; contactAt: number }
type CardTiming = NonNullable<ReturnType<typeof cardProcessTiming>>
type AttackContact = {
  id: number; source: string; target: string; damage: number; angle: number; redirected: boolean
  from: { x: number; y: number }; to: { x: number; y: number }; via?: { x: number; y: number }
}
// Fold only the uninterrupted exchange. Choices, deaths and other reactions
// must keep their own snapshots and cannot be overtaken by a later hit.
export function contactExchange(attack: Pick<AttackContact, 'id' | 'source' | 'target'>, queue: readonly PresentationStep[]) {
  function hit(step: PresentationStep | undefined, strike: boolean) {
    if (!step || step.cues.length !== 1) return
    const cue = step.cues[0]
    if (cue.kind !== 'damage' || cue.attackHit?.id !== attack.id || cue.attackHit.strike !== strike ||
        cue.targets.length !== 1 || cue.targets[0] !== (strike ? attack.target : attack.source) ||
        cue.areas?.length || cue.rapidHit !== undefined || cue.visuals?.some(isProjectileEffect)) return
    return cue
  }
  const direct = hit(queue[0], true)
  if (!direct) return
  const reflected = hit(queue[1], false)
  return reflected ? { frame: queue[1].frame, cues: [direct, reflected] } : queue[0]
}

// The defender's exit and equipment cleanup can take several seconds.
// Release only the attacker's pose. Keep every recorded frame and sound.
export function canWithdrawOnDeath(attack: Pick<AttackContact, 'id' | 'source' | 'target'>, queue: readonly PresentationStep[]) {
  const first = queue[0]?.cues[0]
  if (first?.kind !== 'death' || first.targets[0] !== attack.target || first.targets.length !== 1) return false
  for (const step of queue) {
    for (const cue of step.cues) {
      if (cue.kind === 'attack-return') {
        return cue.eventId === attack.id && cue.source === attack.source && isBareAttackPose(step, false)
      }
      if (cue.areas?.length || cue.replacement || cue.replacementAnimation || cue.targets.includes(attack.source)) return false
      if (cue === first || cue.kind === 'destroy' || cue.kind === 'discard' || cue.kind === 'status') continue
      if (cue.kind !== 'fx' || cue.source !== attack.target || !step.cues.some(item =>
        item.kind === 'destroy' && item.eventId === cue.eventId)) return false
    }
  }
  return false
}

// A projectile needs its real cues at launch, but the board stays on the
// preceding snapshot until contact. Never rewind unrelated simultaneous cues.
export function projectileFlight(step: PresentationStep, previous?: BattleFrame): PresentationStep | undefined {
  if (!previous || !step.cues.length) return
  if (!step.cues.every(isStatDelivery) && !step.cues.every(cue =>
    cue.kind === 'damage' && !cue.attackHit && cue.visuals?.some(isProjectileEffect))) return
  return { frame: previous, cues: [] }
}

// Only the card pose changes here. A drag release still needs the old socket
// bounds, and a simultaneous effect needs both sets of anchors.
export function isBareAttackPose(step: PresentationStep, released: boolean) {
  return !released && step.cues.length > 0 && step.cues.every(cue =>
    (cue.kind === 'attack-windup' || cue.kind === 'attack-return') &&
    !cue.areas?.length && !cue.replacement && !cue.replacementAnimation && !cue.visuals?.length)
}

// SkillSweep is viewport-relative. Targeted visuals and drag releases still
// need the board geometry from before and after the frame transition.
export function isStandaloneSkill(step: PresentationStep, released: boolean) {
  const cue = step.cues[0]
  return !released && step.cues.length === 1 && cue.kind === 'skill' && !cue.areas?.length &&
    !cue.replacement && !cue.replacementAnimation && !cue.visuals?.length && !cue.targetSearch && !cue.handMotion
}

// A sweep travelling between hits does not move cards. Read both endpoints and
// the arena together before React commits the next frame, never across hits.
export function isSweepTravel(step: PresentationStep, released: boolean) {
  const cue = step.cues[0]
  const area = cue?.areas?.[0]
  return !released && step.cues.length === 1 && cue.kind === 'area' && !cue.targets.length &&
    cue.areas?.length === 1 && area?.phase === 'travel' && isSweep(area.style) && !!area.target &&
    !cue.targetSearch && !cue.handMotion && !cue.replacement && !cue.replacementAnimation && !cue.visuals?.length
}

type Playback = { travelBoard?: { box: DOMRect; width: number; height: number }; poseOnly: boolean; flight?: PresentationStep; exchange?: PresentationStep; step: PresentationStep; before: Anchors; viewer: PlayerId; duration: number; factor: number; contactAt: number; release?: BattleRelease;
  attackWindupEnd?: { x: number; y: number }; contact?: DOMRect; attack?: AttackContact;
  synchronizedHits: ReadonlySet<number>; cardTimings: Map<number, CardTiming>; spotlightFlashes?: readonly number[] }
type Showcase = { cue: Cue; origin?: DOMRect; duration: number; released?: boolean }

function recordedCardId(display?: PreviewDetails) {
  if (display?.cardId) return display.cardId
  const legacy = /\/legacy-cards\/([^/]+)\/cards\/([^/]+)\.png$/.exec(display?.art ?? '')
  if (!legacy) return
  const [, pack, number] = legacy
  const id = pack + '-' + (pack === 'classic' ? number.padStart(2, '0') : number)
  if (Object.hasOwn(battleCatalog.cards, id)) return id
}
export { battlefieldRewindTiming, rapidHitStepShares } from './presentationTiming'
const animationTail = 300
const movementAnimation = 'battle-movement'

// Move only the two combat rows. Translating the viewport-sized effect layer
// or the WebGL table can stall compositing for the entire impact. The log,
// contact point and damage labels stay in screen space.
const shakeRows = '.arena > .battle-row'
function shakeSurface(element: Element, frames: Keyframe[], duration: number, delay: number) {
  return element.animate(frames, { id: movementAnimation, duration, delay })
}
const visibleEntryFaces = new WeakSet<DOMRect>()
const previousPlanes = new WeakMap<DOMRect, string>()

// Detached animation faces are sized to the screen bounding box. Undo the
// extra width of that box before applying the live card's projective matrix.
function flightPlane(card: HTMLElement | null) {
  const plane = card?.style.getPropertyValue('--table-plane')
  if (!card || !plane || !card.offsetWidth || !card.offsetHeight) return
  const matrix = new DOMMatrix(plane)
  const w = card.offsetWidth / 2, h = card.offsetHeight / 2
  const corners = [-w,w].flatMap(x => [-h,h].map(y => matrix.transformPoint({ x,y })))
  const xs = corners.map(p => p.x / p.w), ys = corners.map(p => p.y / p.w)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  return new DOMMatrix().translate(-(left+right)/2, -(top+bottom)/2).multiply(matrix)
    .scale(2*w/(right-left), 2*h/(bottom-top)).toString()
}

// Recoil pivots at the point of impact, but the desk projection is always
// centred. Move the pivot inside the motion instead of moving the camera.
export function projectedMotion(frames: Keyframe[]) {
  return frames.map(frame => {
    if (!frame.transform) return frame
    const [x,y] = String(frame.transformOrigin ?? '50% 50%').split(' ').map(value => parseFloat(value)-50)
    const motion = frame.transform === 'none' ? '' : frame.transform
    return { ...frame, transformOrigin: '50% 50%',
      transform: `translate(${x}%,${y}%) ${motion} translate(${-x}%,${-y}%) var(--table-plane, translateZ(0px))` }
  })
}

// An isolated energy payment, swap or strike only reads its endpoints. Keep both
// the seat and portrait so the visible avatar can override the seat region.
// Redirected damage and counterattacks can add a different source at impact.
export function actionAnchors(step: PresentationStep, release?: BattleRelease, exchange?: PresentationStep) {
  const cue = step.cues[0]
  // Without a drag, the windup uses the CSS pose and needs no target geometry.
  const paidPose = step.cues.length === 2 && cue.kind === 'energy' && step.cues[1].kind === 'attack-windup'
  if (release || (step.cues.length !== 1 && !paidPose) || cue.targetSearch || cue.handMotion || cue.replacement ||
      cue.replacementAnimation || cue.visuals?.length) return
  const sweep = cue.areas?.length === 1 && isSweep(cue.areas[0].style) &&
    (cue.kind === 'area' || cue.kind === 'damage') ? cue.areas[0] : undefined
  if (!sweep && (cue.areas?.length || (cue.kind !== 'attack' && cue.kind !== 'energy' && cue.kind !== 'swap'))) return
  const ids = new Set([cue.source, ...cue.targets])
  // Travel cues carry the destination on the area, not on cue.targets.
  if (sweep) {
    ids.add(sweep.source)
    if (sweep.target) ids.add(sweep.target)
  }
  for (const move of cue.move ?? []) ids.add(move.id)
  for (const hit of exchange?.cues ?? []) {
    ids.add(hit.source)
    for (const id of hit.targets) ids.add(id)
  }
  for (const seat of teamSeats) if (ids.has(seat)) ids.add(portraitAnchor(seat))
  return ids
}

export function battleAnchors(root: HTMLElement | null, only?: ReadonlySet<string>) {
  const result: Anchors = new Map()
  root?.querySelectorAll<HTMLElement>('[data-battle-anchor], [data-battle-hand-slot]').forEach(node => {
    if (only && !only.has(node.dataset.battleAnchor ?? '') && !only.has(node.dataset.battleHandSlot ?? '')) return
    const bounds = battleCardBounds(node)
    if (!bounds.width || !bounds.height) return
    if (node.style.getPropertyValue('--hand-fan-angle')) {
      const rotation = getComputedStyle(node).rotate
      handPoses.set(bounds, rotation.endsWith('deg') && !rotation.includes(' ') ? parseFloat(rotation) || 0 : 0)
    }
    if (node.dataset.battleAnchor) result.set(node.dataset.battleAnchor, bounds)
    if (node.dataset.battleHandSlot) result.set(node.dataset.battleHandSlot, bounds)
  })
  for (const seat of teamSeats) {
    const portrait = result.get(portraitAnchor(seat))
    if (portrait) result.set(seat, portrait)
  }
  return result
}

export function useBattlePlayback(speed: AnimationSpeed, publicView = false) {
  usePageLayer('game')
  const { rehearsal } = usePolicy()
  useEffect(() => rehearsal ? prepareBattleAudio() : undefined, [rehearsal])
  useEffect(prepareCommonSounds, [rehearsal])
  const root = useRef<HTMLElement>(null)
  const effectsLayer = useRef<HTMLDivElement>(null)
  const playingSpeed = useRef(speed)
  const queue = useRef<PresentationStep[]>([])
  const mainTimer = useRef<number | undefined>(undefined)
  const timing = useRef<{ playback: Playback; duration: number; deadline: number; advance: () => void; sounds: BattleSound[] } | null>(null)
  const exchangeTimer = useRef<number | undefined>(undefined)
  const stepSounds = useRef(new Map<BattleSound, number>())
  const sustainedSounds = useRef(new Set<() => void>())
  const [playback, setPlayback] = useState<Playback | null>(null)
  const [landed, setLanded] = useState<PresentationStep>()
  const exchange = playback?.exchange === landed ? landed : undefined
  const boardStep = playback?.flight && landed !== playback.step ? playback.flight : exchange ?? playback?.step
  // A finisher consumes the HUD portrait. Its empty seat must survive the
  // final cue and the transition to the separate match-outro portraits.
  const [fallen, setFallen] = useState<ReadonlySet<PlayerId>>()
  const [heldEffect, setHeldEffect] = useState<Playback | null>(null)
  const [showcase, setShowcase] = useState<Showcase | null>(null)
  const attacks = useRef(new Map<number, AttackPose>())
  const [attackPoses, setAttackPoses] = useState<ReadonlyMap<string, AttackPose>>(() => new Map())
  useLayoutEffect(() => { playingSpeed.current = speed }, [speed])
  // Start the step clock after the DOM and movement keyframes have committed.
  // Layout, texture uploads and React scheduling must not consume travel time.
  useLayoutEffect(() => {
    const active = timing.current
    if (!active || active.playback !== playback || active.deadline !== Infinity) return
    active.deadline = performance.now() + active.duration
    for (const sound of active.sounds) scheduleStepSound(sound)
    mainTimer.current = window.setTimeout(active.advance, active.duration)
    const impact = playback.flight ? playback.step : playback.exchange
    if (impact) {
      const land = () => {
        if (timing.current === active) setLanded(impact)
      }
      const timer = window.setTimeout(() => {
        // The compositor can start a throw later than the step clock on
        // a cold frame. Never reveal its damage ahead of the actual flight.
        const flight = playback.flight && effectsLayer.current?.querySelector('.thrown-flight')
          ?.getAnimations().find(animation => animation.id === 'throw-flight')
        if (flight && flight.playState !== 'finished') void flight.finished.then(land, land)
        else land()
      }, playback.flight ? playback.duration * (isStatDelivery(impact.cues[0]) ? siphonContact : projectileContact) : playback.contactAt)
      if (!playback.flight) exchangeTimer.current = timer
      return () => {
        window.clearTimeout(timer)
        window.clearTimeout(exchangeTimer.current)
        exchangeTimer.current = undefined
      }
    }
  }, [playback])

  function clearStepSounds() {
    for (const timer of stepSounds.current.values()) window.clearTimeout(timer)
    stepSounds.current.clear()
    for (const stop of sustainedSounds.current) stop()
    sustainedSounds.current.clear()
  }

  function scheduleStepSound(sound: BattleSound, playbackPosition = 0) {
    window.clearTimeout(stepSounds.current.get(sound))
    const play = () => {
      stepSounds.current.delete(sound)
      if (document.hidden) return
      const elapsed = Math.max(0, playbackPosition - sound.position) / 1000
      const length = sound.sustainedSeconds === undefined ? undefined : sound.sustainedSeconds - elapsed
      if (length !== undefined && length < .015) return
      const stop = playBattleSound(sound.tone, 0, length, sound.weight, sound.gain)
      if (stop) sustainedSounds.current.add(stop)
    }
    const remaining = sound.position - playbackPosition
    if (remaining <= 0) play()
    else stepSounds.current.set(sound, window.setTimeout(play, remaining))
  }

  function clear() {
    window.clearTimeout(mainTimer.current)
    clearStepSounds()
    mainTimer.current = undefined
    timing.current = null
    queue.current = []
  }

  function releaseAttackMotion() {
    if (attacks.current.size) {
      attacks.current.clear()
      setAttackPoses(new Map())
    }
    for (const animation of root.current?.getAnimations?.({ subtree: true }) ?? []) {
      if (animation.id === movementAnimation) animation.cancel()
    }
  }

  function skip() {
    setFallen(undefined)
    clear()
    releaseAttackMotion()
    setLanded(undefined)
    setPlayback(null)
    setHeldEffect(null)
    setShowcase(null)
  }

  function fastForward() {
    const active = timing.current
    if (!active) {
      setHeldEffect(null)
      return
    }
    window.clearTimeout(mainTimer.current)
    const finish = active.deadline - performance.now() <= animationTail
    const position = finish ? active.duration : active.duration - animationTail
    if (active.playback.step.cues.some(cue => cue.kind === 'attack')) {
      flushAttackContact(stepSounds.current, active.playback.contactAt, position, sound => scheduleStepSound(sound, position))
    }
    if (finish) {
      active.advance()
      return
    }

    if (active.playback.flight) setLanded(active.playback.step)
    else if (active.playback.exchange) {
      window.clearTimeout(exchangeTimer.current)
      const exchange = active.playback.exchange
      const remaining = active.playback.contactAt - position
      if (remaining <= 0) setLanded(exchange)
      else exchangeTimer.current = window.setTimeout(() => {
        if (timing.current === active) setLanded(exchange)
      }, remaining)
    }
    const animations = new Set(effectsLayer.current?.getAnimations({ subtree: true }))
    document.querySelectorAll('.control-swap-fade, .battlefield-rewind').forEach(element => {
      for (const animation of element.getAnimations({ subtree: true })) animations.add(animation)
    })
    root.current?.querySelectorAll('[data-battle-animation], [data-mist-swap]').forEach(element => {
      for (const animation of element.getAnimations({ subtree: true })) animations.add(animation)
    })
    for (const animation of root.current?.getAnimations({ subtree: true }) ?? []) {
      if (animation.id === movementAnimation) animations.add(animation)
    }
    if (root.current?.hasAttribute('data-battlefield-collapse')) {
      for (const animation of root.current.getAnimations()) animations.add(animation)
    }
    for (const animation of animations) {
      const end = animation.effect?.getComputedTiming().endTime
      const targetTime = typeof end === 'number' ? Math.min(end, position) : position
      const elapsed = typeof animation.currentTime === 'number' ? animation.currentTime : 0
      if (elapsed < targetTime) animation.currentTime = targetTime
    }
    for (const stop of sustainedSounds.current) stop()
    sustainedSounds.current.clear()
    for (const sound of [...stepSounds.current.keys()]) {
      if (sound.position < position) {
        window.clearTimeout(stepSounds.current.get(sound))
        stepSounds.current.delete(sound)
      } else scheduleStepSound(sound, position)
    }
    active.deadline = performance.now() + animationTail
    mainTimer.current = window.setTimeout(active.advance, animationTail)
  }

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) skip() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clear()
    }
  }, [])

  function play(steps: PresentationStep[], perspective: PlayerId | ((frame: BattleFrame) => PlayerId), animate = true, revealHands = false,
    release?: BattleRelease, onRelease?: () => void) {
    setFallen(undefined)
    if (document.hidden || !steps.length) { onRelease?.(); return }
    if (!animate || speed === 'off') {
      for (const [index, step] of steps.entries()) {
        const delay = index * Math.min(.075, .65 / Math.max(1, steps.length - 1))
        for (const sound of soundsInStep(step, 0, 0, true)) playBattleSound(sound.tone, delay, undefined, sound.weight, sound.gain)
      }
      onRelease?.()
      return
    }
    if (steps.length > presentationLimit) { skip(); onRelease?.(); return }
    if (timing.current) {
      clear()
      releaseAttackMotion()
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const viewerOf = (frame: BattleFrame) => typeof perspective === 'function' ? perspective(frame) : perspective
    // Start the upcoming draw before mounting the first playback frame.
    // The projected frame remains the only source of visible identities.
    if (!publicView) {
      const incoming = []
      for (const step of steps.slice(0, 12)) {
        for (const cue of step.cues) {
          if (cue.handMotion?.direction !== 'in' || (!revealHands && cue.owner !== viewerOf(step.frame))) continue
          const card = step.frame.players[cue.owner]?.hand[cue.handMotion.index]
          if (card?.definitionId) incoming.push(card)
        }
      }
      if (incoming.length) incomingCards(incoming.slice(0, 4))
    }
    const releaseCue = !reducedMotion && release ? releaseCueFor(steps, release, viewerOf(steps[0].frame)) : undefined
    if (!releaseCue) onRelease?.()
    queue.current = reducedMotion ? [...steps] : withAttackCosts(withSweepFinishes(steps))
    const rapidShares = reducedMotion ? undefined : rapidHitStepShares(queue.current)
    setHeldEffect(null)
    const authoredAttacks = new Set(steps.flatMap(step => step.cues
      .filter(cue => cue.kind === 'attack-windup' || cue.kind === 'attack-return').map(cue => cue.eventId)))
    const directHits = new Map(steps.flatMap(step => step.cues.flatMap(cue =>
      cue.attackHit?.strike ? [[cue.attackHit.id, cue] as const] : [])))
    const legacyDragTarget = releaseCue?.kind === 'attack-windup' && releaseCue.targets[0] === releaseCue.source
      ? steps.flatMap(step => step.cues).find(cue => cue.kind === 'attack' && cue.eventId === releaseCue.eventId)?.targets[0] : undefined
    const synchronizedHits = new Set<number>()
    let previousFrame: BattleFrame | undefined
    let releaseAfterContact: number | undefined
    let holdAfterPlayback: Playback | null = null
    const syncPoses = () => setAttackPoses(new Map([...attacks.current.values()].map(pose => [pose.unitId, pose])))

    function advance() {
      setLanded(undefined)
      timing.current = null
      clearStepSounds()
      // Includes legacy replays with no explicit return cue.
      if (releaseAfterContact !== undefined) {
        attacks.current.delete(releaseAfterContact)
        releaseAfterContact = undefined
        syncPoses()
      }
      const step = queue.current.shift()
      if (!step) {
        // A projected or capped batch can end without an attack-return cue.
        releaseAttackMotion()
        setPlayback(null)
        setHeldEffect(holdAfterPlayback)
        setShowcase(null)
        mainTimer.current = undefined
        return
      }
      const stepRelease = releaseCue && step.cues.includes(releaseCue) ? release : undefined
      const poseOnly = isBareAttackPose(step, !!stepRelease) || isStandaloneSkill(step, !!stepRelease)
      const before = poseOnly ? new Map<string, DOMRect>() : battleAnchors(root.current, actionAnchors(step, stepRelease))
      const travelBox = isSweepTravel(step, !!stepRelease) && before.has(step.cues[0].areas![0].target!) &&
        before.has(step.cues[0].areas![0].source) && visibleBounds(root.current?.querySelector('.arena'))
      const travelBoard = travelBox ? { box: travelBox, width: window.innerWidth, height: window.innerHeight } : undefined
      // Entering/leaving can replace the DOM node before the new socket is drawn.
      for (const { replacement } of step.cues) {
        if (!replacement) continue
        const id = replacement.previousUnitId
        const box = before.get(id)
        const prev = root.current?.querySelector<HTMLElement>(`[data-battle-anchor="${CSS.escape(id)}"]`)
        const plane = flightPlane(prev ?? null)
        if (plane && box) previousPlanes.set(box, plane)
        // Only reuse a face that this viewer could already see before the reveal.
        if (box && prev?.dataset.unitStatus === 'NOT_DEPLOYED' && !prev.hasAttribute('data-unit-concealed') &&
          prev.querySelector(':scope > .table-piece[data-rendered]') && prev.querySelector('.unit-art-window img')) {
          visibleEntryFaces.add(box)
        }
      }
      const viewer = viewerOf(step.frame)
      if (stepRelease) onRelease?.()
      const factor = animationSpeedFactors[playingSpeed.current]
      let contactAt = reducedMotion ? 0 : attackContactDelay * factor
      let contact: DOMRect | undefined
      let attack: AttackContact | undefined
      let attackWindupEnd: Playback['attackWindupEnd']
      let moved = false
      for (const cue of step.cues) {
        if (cue.kind === 'attack-windup') {
          const bounds = before.get(cue.source)
          const drag = stepRelease?.action === 'ATTACK' && stepRelease.unitId === cue.source ? stepRelease : undefined
          if (bounds && drag) {
            const offset = releaseOffset(drag, bounds)
            const target = before.get(cue.targets[0] === cue.source ? legacyDragTarget ?? '' : cue.targets[0])
            const back = target ? attackBackstep(bounds, target, drag, drag.pointer ?? drag,
              { width: window.innerWidth, height: window.innerHeight }) : { x: 0, y: 0 }
            attackWindupEnd = { x: offset.x + back.x, y: offset.y + back.y }
          }
          attacks.current.set(cue.eventId, { unitId: cue.source, phase: 'windup', release: attackWindupEnd, aim: drag?.pointer ?? drag })
          moved = true
        }
        if (cue.kind === 'attack') {
          const from = before.get(cue.source)
          const to = before.get(cue.targets[0])
          const node = root.current?.querySelector<HTMLElement>(`[data-battle-anchor="${CSS.escape(cue.source)}"]`)
          if (from && to && node) {
            const [shiftX, shiftY] = (getComputedStyle(node).translate || 'none').split(' ').map(value => Number.parseFloat(value) || 0)
            const start = { x: shiftX, y: shiftY ?? 0 }
            const home = new DOMRect(from.x - start.x, from.y - start.y, from.width, from.height)
            const pose = attacks.current.get(cue.eventId)
            const waypoint = isPlayerId(cue.targets[0]) ? oppositeAttackLane(root.current, node, cue.targets[0]) : undefined
            const landing = attackLanding(home, to, waypoint ?? (pose?.phase === 'windup' ? pose.aim : undefined),
              { width: window.innerWidth, height: window.innerHeight })
            const homeCenter = center(home)
            const via = waypoint && { x: waypoint.x - homeCenter.x, y: waypoint.y - homeCenter.y }
            if (via && !reducedMotion) contactAt = attackLaneContactDelay * factor
            const hit = directHits.get(cue.eventId)
            const landsHere = hit && hit.targets[0] === cue.targets[0]
            if (landsHere) synchronizedHits.add(hit.eventId)
            attack = { id: cue.eventId, source: cue.source, target: cue.targets[0], damage: landsHere ? hit.value ?? 0 : 0,
              redirected: !!hit && !landsHere, from: start, to: { x: landing.x, y: landing.y }, via, angle: landing.angle }
            if (!pose && !authoredAttacks.has(cue.eventId)) releaseAfterContact = cue.eventId
            attacks.current.set(cue.eventId, { unitId: cue.source, phase: 'contact', x: landing.x, y: landing.y, contactAt,
              fromRelease: pose?.phase === 'windup' && !!pose.release })
            contact = new DOMRect(landing.contact.x, landing.contact.y, 0, 0)
            moved = true
          }
        }
        if (cue.kind === 'attack-cancel' || cue.kind === 'attack-return') moved = attacks.current.delete(cue.eventId) || moved
      }
      if (moved) syncPoses()
      const cue = step.cues.find(item => item.kind === 'card')
      const areas = areasInStep(step)
      const cardTimings = new Map<number, CardTiming>()
      for (const item of step.cues) {
        const timing = cardProcessTiming(item, viewer, factor, revealHands, reducedMotion)
        if (timing) cardTimings.set(item.order, timing)
      }
      const recoilEnd = !reducedMotion && attack && !attack.redirected ? contactAt + attackRecoilDuration(attack.damage) * factor : 0
      const scenicDuration = presentationDuration(step, { reducedMotion, rapidShare: rapidShares?.get(step) })
      const duration = step.cues.some(item => item.kind === 'defeat') && !reducedMotion
        ? pacedDefeat(scenicDuration, factor)
        : Math.max(scenicDuration * factor, recoilEnd,
        ...[...cardTimings.values()].map(timing => timing.duration))
      const spotlightFlashes = step.cues.some(item => item.replacementAnimation === 'spotlight') ? createSpotlightFlashBeats() : undefined
      const exchange = attack && !reducedMotion && !attack.redirected ? contactExchange(attack, queue.current) : undefined
      if (exchange) {
        queue.current.splice(0, exchange.cues.length)
        if (attack && canWithdrawOnDeath(attack, queue.current)) releaseAfterContact = attack.id
      }
      const soundStep = exchange ? { ...step, cues: [...step.cues, ...exchange.cues] } : step
      const sounds = soundsInStep(soundStep, duration, contactAt, reducedMotion, item =>
        exchange?.cues.includes(item) ? contactAt : cardTimings.get(item.order)?.exitAt, spotlightFlashes)
      const releasedCard = stepRelease?.action === 'PLAY_CARD' && cue === releaseCue ? stepRelease : undefined
      const origin = cue && (releasedCard ? releaseCardBounds(releasedCard)
        : handMotionAnchor(cue, before) ?? (cue.cardOrigin ? before.get(cue.cardOrigin) : undefined) ?? before.get(cue.source))
      setShowcase(cue ? { cue: { ...cue, display: cardShowcaseDisplay(cue, viewer, revealHands) },
        duration, origin, released: !!releasedCard } : null)
      const flight = reducedMotion ? undefined : projectileFlight(step, previousFrame)
      previousFrame = (exchange ?? step).frame
      const current = { step, poseOnly, travelBoard, flight, exchange, before, viewer, duration, factor, contactAt, contact, attack, attackWindupEnd, synchronizedHits,
        cardTimings, spotlightFlashes, release: stepRelease }
      const holding = areas.filter(area => area.holdForChoice)
      holdAfterPlayback = holding.length ? { ...current, travelBoard: undefined, attack: undefined, step: { frame: step.frame,
        cues: [{ ...step.cues[0], kind: 'area', targets: [], areas: holding }] }, release: undefined } : null
      timing.current = { playback: current, duration, deadline: Infinity, advance, sounds }
      const defeated = step.cues.filter(cue => cue.kind === 'defeat').map(cue => cue.owner)
      if (!reducedMotion && (defeated.length || attack)) prepareBattleSounds(sounds)
      if (defeated.length) setFallen(prev => new Set([...(prev ?? []), ...defeated]))
      setPlayback(current)
    }
    advance()
  }
  return { root, effectsLayer, playback, boardStep, exchange, fallen, heldEffect, showcase, attackPoses, play, skip, fastForward, busy: playback !== null }
}

function releaseCardBounds({ x, y, width, height }: CardRelease) {
  return new DOMRect(x - width / 2, y - height / 2, width, height)
}

function discardOrigin(cue: Cue, positions: Anchors) {
  if (cue.cardOrigin) return positions.get(cue.source) ?? positions.get(cue.cardOrigin) ??
    positions.get(zone(cue.owner, 'hand'))
  if (cue.discardFrom === 'deck') return positions.get(zone(cue.owner, 'deck'))
  return positions.get(cue.source) ?? positions.get(handSlot(cue.owner, cue.discardHandIndex ?? -1)) ?? positions.get(zone(cue.owner, 'hand'))
}

function handMotionAnchor(cue: Cue, positions: Anchors) {
  if (!cue.handMotion) return undefined
  return positions.get(handSlot(cue.owner, cue.handMotion.index)) ?? positions.get(zone(cue.owner, 'hand'))
}

function center(box: DOMRect) {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

function visibleBounds(element: Element | null | undefined) {
  const box = element?.getBoundingClientRect()
  return box?.width && box.height ? box : undefined
}

function oppositeAttackLane(root: HTMLElement | null, attacker: HTMLElement, target: PlayerId) {
  const lane = attacker.closest<HTMLElement>('[data-battle-lane]')?.dataset.battleLane
  if (!lane) return
  const slot = root?.querySelector(`[data-battle-seat="${target}"] [data-battle-lane="${CSS.escape(lane)}"]`)
  const box = visibleBounds(slot?.querySelector('.unit-card') ?? slot)
  return box ? center(box) : undefined
}

function vector(from: DOMRect, to: DOMRect) {
  const a = center(from)
  const b = center(to)
  return { x: b.x - a.x, y: b.y - a.y }
}

export function skinTakeoverOf(playback: Playback | null) {
  const cue = playback?.step.cues.find(item => item.kind === 'skin-takeover')
  if (!playback || !cue) return
  const from = playback.before.get(cue.source)
  const to = playback.before.get(cue.targets[0])
  const skin = playback.step.frame.players[cue.owner].battleSkin
  if (to && skin && (from || cue.replacementAnimation)) return { cue, from: from ?? to, to, skin, duration: playback.duration }
}

export function SkinTakeoverVisual({ takeover, skins }: { takeover: NonNullable<ReturnType<typeof skinTakeoverOf>>; skins: PlayerSkins }) {
  const { cue, from, to, skin, duration } = takeover
  if (cue.replacementAnimation === 'mist' || cue.replacementAnimation === 'rappel') {
    return <CoveredReplacement player animation={cue.replacementAnimation} at={{ ...center(to), width: to.width, height: to.height }}
      viewport={{ width: window.innerWidth, height: window.innerHeight }}
      duration={duration} outgoing={<PlayerSkinAvatar skin={cue.previousSkin ?? skins[cue.owner]} />} incoming={<PlayerSkinAvatar skin={skin} />} />
  }
  if (cue.replacementAnimation === 'glow') return <GlowReplacement player at={{ ...center(to), width: to.width, height: to.height }}
    duration={duration} outgoing={<PlayerSkinAvatar skin={cue.previousSkin ?? skins[cue.owner]} />} incoming={<PlayerSkinAvatar skin={skin} />} />
  if (cue.replacementAnimation === 'eject') return <EjectReplacement player at={{ ...center(to), width: to.width, height: to.height }}
    duration={duration} seed={cue.eventId} viewport={{ width: window.innerWidth, height: window.innerHeight }}
    outgoing={<PlayerSkinAvatar skin={cue.previousSkin ?? skins[cue.owner]} />} incoming={<PlayerSkinAvatar skin={skin} />}
    entry={cue.takeoverUnitArt && <UnitArt unitId={cue.takeoverUnitArt} surface="board" fallback={<span>◇</span>} />} />
  if (cue.replacementAnimation === 'earth') return <EarthReplacement player at={{ ...center(to), width: to.width, height: to.height }}
    duration={duration} from={center(from)} outgoing={<PlayerSkinAvatar skin={cue.previousSkin ?? skins[cue.owner]} />}
    incoming={<PlayerSkinAvatar skin={skin} />} entry={cue.takeoverUnitArt &&
      <UnitArt unitId={cue.takeoverUnitArt} surface="board" fallback={<span>◇</span>} />} />
  const { x, y } = vector(to, from)
  const style = {
    left: to.left, top: to.top, width: to.width, height: to.height,
    '--takeover-time': duration + 'ms', '--takeover-x': x + 'px', '--takeover-y': y + 'px',
    '--takeover-launch': (x < 0 ? 90 : -90) + 'px',
  } as CSSProperties
  return <div className="skin-takeover" style={style}>
    <div className="skin-takeover-outgoing"><PlayerSkinAvatar skin={cue.previousSkin ?? skins[cue.owner]} /></div>
    <span className="skin-takeover-impact" />
    <div className="skin-takeover-incoming"><PlayerSkinAvatar skin={skin} /></div>
  </div>
}

type ReplacementFlight = { cue: Cue; from?: DOMRect; to: DOMRect; origin?: DOMRect; home?: DOMRect; plane?: string;
  spotlightFlashes?: readonly number[]; revealLiveSlot?: boolean; inPlace?: boolean }
export function ReplacementVisual({ flight, duration, viewer, teammate, spectating = false, reveal, viewport = { width: window.innerWidth, height: window.innerHeight } }: {
  flight: ReplacementFlight; duration: number; viewer: PlayerId; teammate?: PlayerId; spectating?: boolean;
  reveal: boolean; viewport?: { width: number; height: number }
}) {
  const { cue, from, to, origin, home } = flight
  const replacement = cue.replacement
  const end = center(to)
  const start = center(from ?? to)
  const width = to.width || from?.width || 90
  const height = to.height || from?.height || 116
  const at = { ...end, width, height }
  if (flight.inPlace) return <GlowReplacement at={at} duration={duration} />
  const friendly = replacement?.owner === viewer || !!teammate && replacement?.owner === teammate
  const face = (art: ReplacementFace | undefined, bounds?: CSSProperties) => {
    if (!art) return
    if (flight.plane && cue.replacementAnimation && cue.kind !== 'leave' && currentGraphicsQuality() !== 'smooth') {
      bounds = { ...bounds, transform: flight.plane }
    }
    const { artId, concealed } = art
    const showArt = artId && (!concealed || reveal || friendly && !spectating)
    if (!concealed) return showArt ? <span className="replacement-art-face" data-side={friendly ? "home" : "away"} style={bounds} data-projected={bounds?.transform ? true : undefined}>
      <UnitArt unitId={artId} surface="board" fallback={<span>◇</span>} />
    </span> : undefined
    return <span className={'replacement-board-face battle-row ' + (friendly ? 'friendly-row' : 'enemy-row')} style={bounds}>
      {showArt ? <span className="unit-card card-surface" data-unit-status="NOT_DEPLOYED" data-card-tone={battleCatalog.units[artId]?.appearance}>
        <span className="portrait card-art"><UnitArt unitId={artId} surface="board" fallback={<span className="sigil">◇</span>} /></span>
      </span> : <span className="unit-card concealed-unit" data-unit-concealed><ConcealedUnitIcon /></span>}
    </span>
  }
  const incoming = face(replacement?.after)
  const outgoingCenter = !cue.replacementAnimation && cue.kind !== 'leave' ? start : end
  // The slot can change size when its name and stats become public. Keep the old face at its measured bounds.
  const outgoingBox = from ?? to
  const outgoingBounds = { inset: 'auto', left: outgoingBox.width ? outgoingBox.left - outgoingCenter.x + width / 2 : 0,
    top: outgoingBox.height ? outgoingBox.top - outgoingCenter.y + height / 2 : 0,
    width: outgoingBox.width || width, height: outgoingBox.height || height }
  const outgoing = (from || cue.kind === 'enter' || cue.replacementAnimation === 'mist' && replacement?.before.concealed) &&
    face(replacement?.before, outgoingBounds)
  if (cue.kind === 'leave') return <div className="unit-departure" data-effect="unit-departure" aria-hidden="true"
    style={{ left: end.x, top: end.y, width: to.width, height: to.height, transform: flight.plane, '--departure-time': duration + 'ms' } as CSSProperties}>
    <div className="unit-departure-turn card-flip-axis">
      <div className="unit-departure-face">{outgoing}</div>
      <div className="unit-departure-face unit-departure-back">{incoming}</div>
    </div>
  </div>
  if (currentGraphicsQuality() === 'smooth') return <div className="compact-replacement" aria-hidden="true"
    style={{ left: outgoingBox.left, top: outgoingBox.top, width: outgoingBox.width, height: outgoingBox.height,
      transform: flight.plane, animationDuration: duration + 'ms' }}>{face(replacement?.before)}</div>
  if (cue.replacementAnimation === 'window') return <WindowReplacement at={at}
    viewport={viewport} duration={duration} incoming={incoming} outgoing={outgoing} />
  if (cue.replacementAnimation === 'spotlight') return <SpotlightReplacement at={at}
    viewport={viewport} home={home && center(home)} duration={duration} flashBeats={flight.spotlightFlashes ?? []} incoming={incoming} outgoing={outgoing} />
  if (cue.replacementAnimation === 'mist' || cue.replacementAnimation === 'rappel') {
    return <CoveredReplacement animation={cue.replacementAnimation} at={at}
      viewport={viewport} duration={duration} incoming={flight.revealLiveSlot ? undefined : incoming} outgoing={outgoing} />
  }
  if (cue.replacementAnimation === 'portal') return <PortalVisual replacement at={effectTargetPoint(to)}
    duration={duration} incoming={incoming} outgoing={outgoing} card={{ width, height }} />
  if (cue.replacementAnimation === 'glow') return <GlowReplacement at={at}
    duration={duration} incoming={incoming} outgoing={outgoing} liveHandoff={flight.revealLiveSlot} />
  if (cue.replacementAnimation === 'eject' && incoming) return <EjectReplacement at={at}
    duration={duration} seed={cue.eventId} viewport={viewport} incoming={incoming} outgoing={outgoing} />
  if (cue.replacementAnimation === 'earth' && incoming) {
    const start = cue.kind === 'enter'
      ? { x: end.x + (end.x > viewport.width / 2 ? -1 : 1) * width, y: end.y }
      : center(origin ?? to)
    return <EarthReplacement at={at}
      from={start} duration={duration} incoming={incoming} outgoing={outgoing} />
  }
  if ((!from && cue.kind !== 'enter') || !replacement) return null
  const zoom = Math.min(2.2, viewport.width * .64 / Math.max(width, from?.width ?? 0),
    viewport.height * .68 / Math.max(height, from?.height ?? 0))
  const style = {
    left: start.x, top: start.y, width, height,
    '--replace-time': duration + 'ms', '--replace-zoom': zoom,
    '--replace-plane': flight.plane,
    '--replace-center-x': viewport.width / 2 - start.x + 'px',
    '--replace-center-y': viewport.height / 2 - start.y + 'px',
    '--replace-end-x': end.x - start.x + 'px', '--replace-end-y': end.y - start.y + 'px',
  } as CSSProperties
  return <div className="replacement-flight" style={style} data-event-id={cue.eventId}>
    <div className="replacement-spinner card-flip-axis">
      <div className="replacement-face replacement-front">
        <div className="replacement-old">{outgoing}</div>
        <div className="replacement-new">{incoming}</div>
      </div>
      <div className="replacement-face replacement-back"><span className="card-back">◇<span className="stock-rim" aria-hidden="true" /></span></div>
    </div>
  </div>
}

type Spark = { cue: Cue; from?: DOMRect; to: DOMRect; cardStage?: DOMRect; labelSidebar?: DOMRect; character?: boolean;
  sightPath?: { x: number; y: number }[]; liveSource?: boolean; skipRise?: boolean;
  contactFx?: { angle: number; damage: number } }
type AreaScene = { area: AreaFrame; box: DOMRect; origin: { x: number; y: number }; impact?: { x: number; y: number }; heroImpact?: DOMRect; teamHalf?: boolean }
type AreaPosition = Partial<Pick<AreaScene, 'origin' | 'impact'>> & { halfSeat?: PlayerId }
const glowKinds = ['damage', 'guard', 'death', 'wake', 'enter', 'leave', 'destroy', 'heal', 'energy'] as const
function hasGlow(kind: Cue['kind']): kind is typeof glowKinds[number] {
  return glowKinds.some(value => value === kind)
}
const shardShapes = ['0 0, 51% 0, 35% 34%, 0 51%', '51% 0, 100% 0, 100% 47%, 63% 34%, 35% 34%',
  '0 51%, 35% 34%, 51% 64%, 34% 100%, 0 100%', '35% 34%, 63% 34%, 100% 47%, 100% 100%, 34% 100%, 51% 64%']

function MotionCardFace({ cue }: { cue: Cue }) {
  if (!cue.display) return <span className="card-back">◇</span>
  return <DisplayCardArt cardId={recordedCardId(cue.display)} art={cue.display.art} glyph={cue.display.glyph} />
}

function CardProcessVisual({ item, timing }: { item: Spark; timing: CardTiming }) {
  const { cue, from, to, cardStage } = item
  const stage = center(cardStage ?? to)
  const start = center(from ?? cardStage ?? to)
  const end = center(to)
  const width = Math.max(104, Math.min(220, window.innerHeight * .24, window.innerWidth * .53))
  const height = width * 4 / 3
  const style = {
    left: stage.x, top: stage.y, width, height,
    '--origin-roll': (from && handPoses.get(from) || 0) + 'deg',
    '--discard-bank': end.x < stage.x ? '-12deg' : '12deg',
    '--origin-x': start.x - stage.x + 'px', '--origin-y': start.y - stage.y + 'px',
    '--origin-scale': from ? Math.min(.84, Math.max(.22, Math.min(from.width / width, from.height / height))) : .5,
    '--destination-x': end.x - stage.x + 'px', '--destination-y': end.y - stage.y + 'px',
    '--destination-scale': to.width ? to.width / width : .16,
    '--arrive-time': timing.arrival + 'ms', '--turn-time': timing.turn + 'ms',
    '--inspect-time': timing.hold + 'ms', '--inspect-at': timing.arrival + timing.turn + 'ms',
    '--finish-at': timing.exitAt + 'ms', '--finish-time': timing.ending + 'ms',
  } as CSSProperties
  const destroy = cue.kind === 'destroy'
  const breaking = destroy && isTableBreak(cue)
  const process = breaking ? 'break' : destroy ? 'burn' : 'discard'
  const face = <div className="fx-process-face card-surface" data-card-tone={cue.display?.tone}>
    <MotionCardFace cue={cue} />
    <span className="stock-rim" aria-hidden="true" />
    <CardMarks marks={cue.display?.marks} />
    <strong>{cue.display?.name ?? t('游戏牌')}</strong>
  </div>
  return <div className="fx-card-process" data-card-process={process} data-discard-from={cue.discardFrom}
    data-card-reveal={timing.turn > 0 || undefined} data-event-id={cue.eventId} style={style}>
    <div className="fx-process-arrival">
      <div className="fx-process-intact">
        <div className="fx-process-inspect">
          {timing.turn > 0 ? <>
            <div className="fx-process-turn card-flip-axis" aria-hidden="true" />
            <div className="fx-process-print">{face}</div>
            <div className="fx-process-back" aria-hidden="true">
              <span className="card-back">◇</span>
            </div>
          </> : face}
        </div>
      </div>
    </div>
    {breaking && <div className="fx-shattering-card">
      {shardShapes.map((shape, index) => <div className="fx-card-shard" key={shape} style={{
        clipPath: 'polygon(' + shape + ')', '--shard-x': (index % 2 ? 1 : -1) * (34 + index * 13) + 'px',
        '--shard-y': (index < 2 ? -42 : 65) + 'px', '--shard-angle': (index % 2 ? 28 : -24) + 'deg',
      } as CSSProperties}>{face}</div>)}
    </div>}
    {process === 'burn' && <CardBurn />}
    {breaking && currentGraphicsQuality() !== 'smooth' &&
      <ImpactLight effect="break" x={width/2} y={height/2} size={width} delay={timing.exitAt} duration={timing.ending} />}
  </div>
}

export function SkillSweep({ cue, duration }: { cue: Cue; duration: number }) {
  const detail = cue.display
  if (!detail) return null
  return <div className="skill-sweep" data-event-id={cue.eventId} style={{ '--fx-time': duration + 'ms' } as CSSProperties}>
    <div className="skill-sweep-eyes"><UnitArt unitId={detail.unitId} surface="hover" fallback={<span>◇</span>} /></div>
    <div className="skill-sweep-caption"><small>{t(detail.caption)}</small><strong>{displayCardName(detail.name)}</strong></div>
  </div>
}

// Adjacent facets share their cut edges so the portrait stays intact until impact.
const portraitRim = [[0,0],[61,0],[100,0],[100,74],[100,100],[32,100],[0,100],[0,41]]
const portraitCracks = [[25,21],[59,32],[72,29],[69,58],[67,80],[43,73],[27,68],[16,47]]
function BurstPortrait({ face }: { face: ReactNode }) {
  return <><div className="defeat-intact">{face}</div>{portraitRim.map(([x,y],i) => {
    const [ex,ey] = portraitRim[(i+1)%portraitRim.length]
    const [ax,ay] = portraitCracks[i]
    const [bx,by] = portraitCracks[(i+1)%portraitRim.length]
    const dx = (x+ex)/2-46, dy = (y+ey)/2-54
    const scale = 1.04 + i*7%5*.24
    return <div key={i} className="defeat-facet" aria-hidden="true" style={{
      clipPath: `polygon(46% 54%, ${ax}% ${ay}%, ${x}% ${y}%, ${ex}% ${ey}%, ${bx}% ${by}%)`,
      transformOrigin: `${46+dx*.6}% ${54+dy*.6}%`,
      '--tilt': (i%2 ? -1 : 1)*(32+i*17)+'deg', '--dx': dx*scale+'%', '--dy': dy*scale+'%', '--spin': (i%2 ? -1 : 1)*(32+i*12)+'deg',
    } as CSSProperties}>{face}</div>
  })}</>
}

export function DefeatVisual({ item, teamOwner, singleTop, duration, skin, viewport, portrait, slot = 0, count = 1, secondary = slot > 0 }: {
  secondary?: boolean
  singleTop?: boolean
  teamOwner?: PlayerId
  item: Pick<Spark, 'from' | 'to' | 'liveSource' | 'skipRise'> & { cue: Pick<Cue, 'eventId' | 'defeatStyle'> }
  duration: number; skin: PlayerSkins[PlayerId]; viewport?: { width: number; height: number }; portrait?: ReactNode; slot?: number; count?: number
}) {
  const { cue, from, to, liveSource, skipRise } = item
  const smooth = currentGraphicsQuality() === 'smooth'
  const stage = useRef<HTMLDivElement>(null)
  const bounds = viewport ?? { width: window.innerWidth, height: window.innerHeight }
  const seat = center(to)
  const target = defeatStage(seat,to.width,bounds,slot,count,cue.defeatStyle === 'slash',singleTop)
  const focusTime = cue.defeatStyle === 'slash' ? .16 : cue.defeatStyle === 'mordred' ? (skipRise ? .075 : .115)
    : cue.defeatStyle === 'black-hole' ? .14 : .21
  useLayoutEffect(() => {
    const node = stage.current
    if (!node?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const face = node.querySelector('.defeat-portrait, .black-hole-portrait')
    const scale = target.scale
    // The black hole uses an offset orbit internally. Compensate for its
    // scaling during the approach so the first frame stays on the HUD.
    const orbit = face?.classList.contains('black-hole-portrait') ? target.portrait*(1-scale) : 0
    const dx = target.dx + (target.x<bounds.width/2 ? -.54 : .54)*orbit
    const dy = target.dy + (target.y<bounds.height/2 ? -.22 : .22)*orbit
    const move = face?.animate([
      {translate:`calc(-50% + ${dx}px) calc(-50% + ${dy}px)`,scale:String(scale)},
      {translate:'-50% -50%',scale:'1'},
    ],{duration:duration*focusTime,easing:'cubic-bezier(.33,0,.16,1)'})
    return () => move?.cancel()
  },[duration,focusTime,seat.x,seat.y,target.x,target.y,target.portrait,to.width,bounds.width,bounds.height,smooth])
  useLayoutEffect(() => {
    const node = stage.current
    if (!node?.animate || smooth || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const frames = impactMotion(duration, 1, { style: cue.defeatStyle, skipRise })
    if (!frames.length) return
    const animations = [node.animate(frames, duration)]
    const avatar = node.querySelector('.defeat-mordred-intact .player-skin-avatar')
    if (avatar && cue.defeatStyle === 'mordred') {
      animations.push(avatar.animate(impactMotion(duration, 1, { style: cue.defeatStyle, recoil: true, skipRise }), duration))
    }
    return () => animations.forEach(animation => animation.cancel())
  }, [duration, cue.defeatStyle, skipRise, smooth])
  const source = from && center(from)
  // Low quality reduces debris and motion but retains the timed finisher.
  const variant = cue.defeatStyle ?? 'burst'
  const beamOrigin = source && Math.hypot(source.x - target.x, source.y - target.y) > target.portrait
    ? source : { x: target.x, y: seat.y < bounds.height / 2 ? bounds.height : 0 }
  const split = variant === 'slash'
  const line = split && defeatSlashLine(target, bounds, count)
  const flipX = seat.x > bounds.width / 2
  const special = variant === 'mordred' || variant === 'virgo' || variant === 'black-hole'
  const face = portrait ?? <PlayerSkinAvatar skin={skin} />
  return <div ref={stage} className="defeat-cinematic" data-defeat-style={variant} data-secondary={secondary || undefined} data-event-id={cue.eventId}
    style={{ '--finish-time': duration + 'ms', ...target.style,
      '--defeat-cut-left': `${50 + defeatCutRise * 50}%`, '--defeat-cut-right': `${50 - defeatCutRise * 50}%`,
    } as CSSProperties}>
    {teamOwner && <svg className="defeat-seat" viewBox="0 0 144 100" aria-hidden="true"
      style={{ color: 'var(--seat-' + teamOwner + ')', animationDelay: duration * (focusTime - .075) + 'ms' }}>
      {[false,true].map(right => <g key={String(right)} transform={right ? 'translate(144 0) scale(-1 1)' : undefined}>
        <path d="M19 3 14 12V39L5 50 14 61V88L19 97Z" fill="#101825" stroke="#060916" />
        <path d="M18 7 15 13V40L7 50 15 60V87L18 93V59L11 50 18 41Z" fill="currentColor" />
        <path d="M15 50 18 46 21 50 18 54Z" fill="currentColor" />
        <path d="M15 13 18 7 18 21ZM7 50 15 40 11 50Z" fill="#fff" opacity=".65" />
      </g>)}
    </svg>}
    {variant === 'slash' && <><div className="defeat-blackout" />{line && <FinisherStroke mode="slash" localCut={count > 1} origin={{x:line.left,y:line.top}} span={line.width} target={target} duration={duration} compact={smooth} />}</>}
    {variant === 'scythe' && <ScytheDefeatVisual skin={skin} flipX={flipX} />}
    {variant === 'mordred' && <MordredDefeatVisual target={target} viewport={bounds} skin={skin} skipRise={skipRise} caster={liveSource ? from : undefined} />}
    {variant === 'virgo' && <VirgoDefeatVisual source={source} target={target} skin={skin} />}
    {variant === 'black-hole' && <BlackHoleDefeatVisual target={target} portraitSize={target.portrait} viewport={bounds} skin={skin} duration={duration} />}
    {(variant === 'card-beam' || variant === 'skill-beam') &&
      <FinisherStroke mode={variant} origin={beamOrigin} target={target} duration={duration} compact={smooth} />}
    {!special && variant !== 'scythe' && <div className="defeat-portrait">
      {split ? <>
        <div className="defeat-fragment defeat-fragment-top">{face}</div>
        <div className="defeat-fragment defeat-fragment-bottom">{face}</div>
      </> : variant === 'burst' && !smooth ? <BurstPortrait face={face} /> : face}
    </div>}
    {!special && <DefeatAftermath style={variant} duration={duration} compact={smooth} />}
  </div>
}
function Flash({ item, duration, contactAt, areaHit, coveredStrike, smooth }: {
  item: Spark; duration: number; contactAt: number; areaHit?: boolean; coveredStrike?: boolean; smooth: boolean
}) {
  const { cue, from, to } = item
  // Shared flashes suppress duplicate rays, but only a travelling area effect
  // delays the label. Direct strikes and counters land on the same frame.
  const sharedFlash = areaHit || coveredStrike
  const a = from && center(from)
  const b = center(to)
  const direction = from && vector(from, to)
  const line = !!direction && Math.hypot(direction.x, direction.y) > 16
  const flight = cue.kind === 'draw' || cue.kind === 'insert' || cue.kind === 'discard' || cue.kind === 'leave'
  const sidebar = item.labelSidebar
  const sleepCount = cue.kind === 'death' && to.height < 60 ? /休眠 (\d+)$/.exec(cue.label ?? '')?.[1] : undefined
  const split = cue.kind === 'stats' || cue.kind === 'status'
  const projectile = cue.visuals?.some(isProjectileEffect)
  const arrival = projectile ? projectileContact : line && isStatDelivery(cue) ? siphonContact : 0
  const delay = arrival && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? duration * arrival : 0
  const arrivalWidth = Math.max(1, handPoses.has(to) ? to.width : Math.min(to.width, to.height, 132))
  const style = { '--fx-time': duration - delay + 'ms', '--fx-delay': delay + 'ms', '--contact-at': contactAt + 'ms', left: b.x, top: b.y,
    '--dormant-offset': cue.kind === 'death' && to.height < 100
      ? (b.y < window.innerHeight / 2 ? to.height / 2 + 23 : -to.height / 2 - 35) + 'px' : undefined,
    '--dormant-height': cue.kind === 'death' ? to.height + 'px' : undefined,
    '--label-x': sidebar ? sidebar.left + sidebar.width / 2 - b.x + 'px' : undefined,
    '--label-y': sidebar ? sidebar.top + sidebar.height / 2 - b.y + 'px' : undefined,
    '--label-max-width': sidebar ? Math.max(1, sidebar.width - 4) + 'px' : undefined,
    '--fx-size': Math.max(34, Math.min(104, to.width * .72)) + 'px' } as CSSProperties
  if (cue.kind === 'card') return <div className="fx-effect fx-card-target" style={style} data-event-id={cue.eventId}>
    {line && <i style={{ left: a!.x - b.x, top: a!.y - b.y, width: Math.hypot(direction!.x, direction!.y),
      rotate: Math.atan2(direction!.y, direction!.x) + 'rad' }} className="fx-target-trace" />}
    <span className="fx-target-reticle" />
  </div>
  return <div className={'fx-effect fx-' + cue.kind} style={style} data-area-hit={areaHit || undefined}
    data-sidebar-label={!!sidebar || undefined}
    data-event-id={cue.eventId} data-parent-event-id={cue.parentId ?? undefined} data-event-kind={cue.kind} data-event-order={cue.order}>
    {item.contactFx && (smooth ? <span className="fx-ring" /> : <AttackContactFlash {...item.contactFx} delay={contactAt} duration={duration - delay} />)}
    {line && !flight && !sharedFlash && !cue.cunningImpact && !cue.visuals?.length && cue.kind !== 'fx' && <i className="fx-ray" style={{
      left: a!.x - b.x, top: a!.y - b.y, width: Math.hypot(direction!.x, direction!.y),
      transform: `rotate(${Math.atan2(direction!.y, direction!.x)}rad)`,
    }} />}
    {flight && cue.handMotion?.direction === 'in' && <span className="fx-hand-arrival"
      data-deck-draw={cue.kind === 'draw' && !!from || undefined} style={{
      '--fly-x': -(direction?.x ?? 0) + 'px', '--fly-y': -(direction?.y ?? 50) + 'px',
      '--arrival-width': arrivalWidth + 'px',
      '--arrival-roll': (handPoses.get(to) ?? 0) + 'deg',
      '--arrival-origin-scale': cue.kind === 'draw' && from ? from.width / arrivalWidth : .54,
    } as CSSProperties}><MotionCardFace cue={cue} /><span className="stock-rim" aria-hidden="true" /></span>}
    {line && flight && !cue.handMotion && !cue.discardFrom && <span className="fx-flying-card" style={{
      '--fly-x': -direction!.x + 'px', '--fly-y': -direction!.y + 'px',
    } as CSSProperties}>◇</span>}
    {cue.cunningImpact && (smooth ? <span className="fx-ring" /> :
      <><span className="fx-cunning-compression" /><span className="fx-cunning-spark" /></>)}
    {!cue.cunningImpact && !sharedFlash && !projectile && !cue.visuals?.length && hasGlow(cue.kind) && <>
      {(smooth || cue.kind !== 'death') && <span className="fx-ring" />}
      {!smooth && <ImpactLight effect={cue.kind} duration={duration} size={effectTargetPoint(to).size}
        strength={cue.kind === 'damage' ? .74 + Math.min(.48, Math.abs(cue.value ?? 1)*.06) : 1} />}
    </>}
    {cue.kind === 'leave' && !line && <span className="fx-flying-card fx-vanishing-card">◇</span>}
    {cue.label && !cue.discardFrom && !['destroy', 'enter', 'wake'].includes(cue.kind) && !cue.handMotion && <strong className="fx-label" data-sleep-count={sleepCount}>
      {cue.kind === 'status' && <span className="fx-symbol">{(cue.value ?? 0) > 0 ? '✦' : '◌'}</span>}
      {split ? displayCueLabel(cue)?.split(' · ').map((part, index) =>
        <span className="fx-label-part" key={index}>{part}</span>) : displayCueLabel(cue)}
    </strong>}
  </div>
}


type RapidImpact = {
  key: string; at: ReturnType<typeof effectTargetPoint>; from?: ReturnType<typeof center>; duration: number;
  area?: AreaScene['area']['style']; effects: readonly VisualEffect[]; character?: boolean; until: number
}

function areaSceneAt(scenes: readonly AreaScene[], cue: Cue) {
  return scenes.findLast(scene => scene.area.phase === 'hit' &&
    cue.eventType !== 'DAMAGE_GUARD' && cue.targets.includes(scene.area.target ?? '') &&
    ['damage', 'death', 'heal', 'stats', 'status', 'enter', 'wake', 'leave', 'sleep'].includes(cue.kind))
}

// Siphon draws from "at" towards "from". A gift travels from the caster
// to the unit gaining stats. A drain still travels back to the caster.
export function effectFlight(effect: VisualEffect, cue: Pick<Cue, 'kind' | 'value'>, to: DOMRect, from?: DOMRect) {
  if (effect === 'steal' && transfersFromSource(cue) && from) {
    return { at: effectTargetPoint(from), from: center(to) }
  }
  return { at: effectTargetPoint(to), from: from && center(from) }
}

function particleEffects(cue: Cue, limit: number, scene?: AreaScene) {
  return [...new Set([...(cue.visuals ?? []), ...(scene && areaHasTargetEffect(scene.area.style) ? [areaImpact(scene.area.style)] : [])])].slice(0, limit)
}

export function BattleHealthEdge({ health }: { health: number }) {
  if (health > 30) return null
  const opacity = .08 + .64 * (30 - Math.max(0, health)) / 30
  return createPortal(<span className="viewer-health-edge" aria-hidden="true" style={{ opacity }} />, document.body)
}

export function BattleEffects({ dock: showcaseDock, root, playback, exchange, layer, skins, revealUnits, teammate, spectating }: {
  teammate?: PlayerId
  exchange?: PresentationStep
  spectating?: boolean
  dock: RefObject<HTMLDivElement | null>; root: HTMLElement | null; playback: Playback | null; layer: RefObject<HTMLDivElement | null>; skins: PlayerSkins; revealUnits: boolean
}) {
  const { effects: preloadEffects } = usePolicy()
  useEffect(() => { if (preloadEffects) prepareEntryHalo() }, [preloadEffects])
  useEffect(prepareFinisherArt, [preloadEffects])
  const [particles, setParticles] = useState<Spark[]>([])
  useLayoutEffect(() => {
    if (layer.current && particles.length) positionBattleLabels(layer.current)
  }, [layer, particles, exchange])
  // Effects are portalled to body to avoid clipping by the board. Carry only
  // anonymous frame textures across, including when WebGL finishes warming up.
  const active = !!playback
  useLayoutEffect(() => {
    const surface = layer.current
    if (!root || !active || !surface) return
    const sync = () => {
      for (const name of ['--stock-rim','--piece-rim-home','--piece-rim-away','--piece-notch']) {
        const value = root.style.getPropertyValue(name)
        if (surface.style.getPropertyValue(name) !== value) surface.style.setProperty(name,value)
      }
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes:true, attributeFilter:['style'] })
    return () => observer.disconnect()
  }, [root, active, layer])
  const [replacements, setReplacements] = useState<ReplacementFlight[]>([])
  const [scenes, setScenes] = useState<(AreaScene & {
    duration: number; speedFactor: number; viewer: PlayerId; fromUnit: boolean
  })[]>([])
  const [rapidImpacts, setRapidImpacts] = useState<RapidImpact[]>([])
  const areaPositions = useRef(new Map<string, AreaPosition>())
  useLayoutEffect(() => {
    if (!root || !playback) {
      setParticles([]); setReplacements([]); setScenes([]); setRapidImpacts([]); areaPositions.current.clear()
      return
    }
    const { step, before, duration } = playback
    if (playback.poseOnly) {
      areaPositions.current.clear()
      setParticles(items => items.length ? [] : items)
      setReplacements(items => items.length ? [] : items)
      setScenes(items => items.length ? [] : items)
      const now = performance.now()
      setRapidImpacts(items => items.length ? items.filter(item => item.until > now) : items)
      return
    }
    const swapping = step.cues.some(cue => cue.kind === 'swap')
    if (swapping) {
      const table = root.matches('[data-star-table]') ? root : root.querySelector('[data-star-table]')
      table?.dispatchEvent(new Event('table-swap-start'))
    }
    const travel = playback.travelBoard
    const reuse = travel && !playback.exchange && travel.width === window.innerWidth && travel.height === window.innerHeight
    const after = reuse ? before : battleAnchors(root, actionAnchors(step, playback.release, playback.exchange))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const { compact, smooth, effectLayers, recentImpacts } = battleVisualBudget()
    const active: Animation[] = []
    const edgeSwapSlots: HTMLElement[] = []
    const projectedSwaps = new Set<HTMLElement>()
    const mistSlots: HTMLElement[] = []
    const glowSlots: HTMLElement[] = []
    const newParticles: Spark[] = []
    // DefeatVisual already applies synchronized recoil to the cinematic.
    // Translating the arena as well re-parents fixed descendants during teardown.
    const cinematic = step.cues.some(cue => cue.kind === 'defeat')
    const damage = Math.max(0, ...step.cues.filter(cue => cue.kind === 'damage' && !cue.attackHit).map(cue => cue.value ?? 0))
    const shakeDelay = !cinematic && step.cues.some(cue => cue.kind === 'damage' && !cue.attackHit && cue.visuals?.some(isProjectileEffect))
      ? duration * projectileContact : 0
    const shake = !cinematic && !reduced && !smooth && (!compact || damage >= 3)
      && impactMotion(duration - shakeDelay, playback.factor, { damage })
    if (shake && shake.length) {
      root.querySelectorAll(shakeRows + ', .hero-heading:not(.arena .hero-heading)').forEach(element => {
        if (!element.animate) return
        active.push(shakeSurface(element, shake, duration - shakeDelay, shakeDelay))
      })
    }
    const newReplacements: ReplacementFlight[] = []
    const info = areasInStep(step)
    const arena = root.querySelector('.arena')
    const board = reuse ? travel.box : visibleBounds(arena)
    const dock = reuse ? undefined : showcaseDock.current?.getBoundingClientRect()
    const boardCenter = board?.width ? center(board) : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    const cardStage = new DOMRect(boardCenter.x, boardCenter.y, 0, 0)
    const nextAreas = new Map<string, AreaPosition>()
    const teamHalfFor = (id: string) => isPlayerId(id)
      ? root.querySelector<HTMLElement>(`[data-team-seat="${id}"]`)
      : root.querySelector<HTMLElement>(`[data-battle-anchor="${CSS.escape(id)}"]`)?.closest<HTMLElement>('[data-team-seat]')
    const currentScenes = info.flatMap(area => {
      const cached = areaPositions.current.get(area.id)
      const sourceHalf = area.style.startsWith('half-') ? teamHalfFor(area.source) ?? teamHalfFor(area.owner) : undefined
      const sourceSeat = sourceHalf?.dataset.teamSeat
      const oppositeSeat = sourceSeat === 'p1' ? 'p2' : sourceSeat === 'p2' ? 'p1' : sourceSeat === 'p3' ? 'p4' : 'p3'
      const targetHalf = sourceHalf && ((area.target && teamHalfFor(area.target)) ||
        teamHalfFor(cached?.halfSeat ?? oppositeSeat))
      const halfBounds = visibleBounds(targetHalf)
      const bounds = targetHalf ? halfBounds : board
      const container = targetHalf ?? arena
      const box = container && bounds && /-(fire|ice|poison|quake)$/.test(area.style)
        ? fieldBounds(container, bounds) : bounds
      const seat = targetHalf?.dataset.teamSeat
      const halfSeat = isPlayerId(seat) ? seat : undefined
      if (!box) {
        nextAreas.set(area.id, { halfSeat })
        return []
      }
      const source = before.get(area.source) ?? after.get(area.source)
      const heroImpact = area.phase === 'hit' && isPlayerId(area.target)
        ? after.get(portraitAnchor(area.target)) ?? before.get(portraitAnchor(area.target)) : undefined
      const impactBox = heroImpact ?? (area.target && (after.get(area.target) ?? before.get(area.target)))
      const origin = cached?.origin ?? (source ? center(source) : areaDockOrigin(box, dock))
      const impact = area.phase === 'finish' && !isSweep(area.style) ? undefined : impactBox ? center(impactBox) : cached?.impact
      nextAreas.set(area.id, { origin, impact, halfSeat })
      // Geometry is committed by this layout effect. Keep its clock with it
      // so the previous jet never restarts with the next target's duration.
      const fromUnit = Object.values(step.frame.players).some(player =>
        player.units.some(unit => unit.id === area.source))
      return [{ area, box, origin, impact, heroImpact, teamHalf: !!halfBounds,
        duration, speedFactor: playback.factor, viewer: playback.viewer, fromUnit }]
    })
    areaPositions.current = nextAreas
    const node = (id: string) => {
      const at = (anchor: string) => root.querySelector<HTMLElement>(`[data-battle-anchor="${CSS.escape(anchor)}"]`)
      return (isPlayerId(id) ? at(portraitAnchor(id)) : null) ?? at(id)
    }
    const animate = (id: string, frames: Keyframe[], wholeSlot = false, motionDuration = duration, easing = 'ease-out', delay = 0,
      swap?: 'arc' | 'edge' | 'drag') => {
      const card = node(id)
      const element = wholeSlot ? card?.closest<HTMLElement>('.slot') : card
      if (!element?.animate || reduced) return
      try {
        const projected = element.matches('.unit-card') && element.closest('[data-star-table]')
        const slot = swap && card?.closest('[data-star-table]') && card.closest<HTMLElement>('.slot')
        const timing: KeyframeAnimationOptions = { id: movementAnimation, duration: motionDuration, easing, delay, fill: swap ? 'both' : 'none' }
        if (slot && card) {
          slot.dataset.tableSwap = ''
          projectedSwaps.add(slot)
          // Only the card consumes the projection offsets. Inheriting them
          // through the slot invalidates all labels and badges on every tick.
          const offsets = frames.map(frame => {
            const [x, y] = frame.translate
              ? String(frame.translate).split(' ').map(parseFloat)
              : frame.transform && frame.transform !== 'none'
                ? String(frame.transform).slice(10).split(',').map(parseFloat)
                : [0, 0]
            return { offset: frame.offset, easing: frame.easing, '--swap-x': x, '--swap-y': y }
          })
          if (element === card) frames = frames.map((frame, i) => ({ ...frame, ...offsets[i] }))
          else active.push(card.animate(offsets, timing))
        }
        active.push(element.animate(projected ? projectedMotion(frames) : frames, timing))
        // Move only the printed card's shadow. A brightness filter on the slot
        // forces an extra offscreen pass over the portrait, labels and badges.
        if (slot && card && swap === 'arc' && card.querySelector(':scope > .table-piece[data-rendered]') &&
          typeof KeyframeEffect !== 'undefined' && 'pseudoElement' in KeyframeEffect.prototype) {
          active.push(card.animate([
            { translate: '0 0' },
            { translate: '4% 5%', opacity: .46, offset: .5 },
            { translate: '0 0' },
          ], { ...timing, pseudoElement: '::before' }))
        }
      } catch { /* Timers control recovery. */ }
    }
    const recoil = (target: string, damage: number, angle: number, delay: number) => {
      const length = Math.min(duration - delay, attackRecoilDuration(damage) * playback.factor)
      if (length <= 0 || reduced) return
      animate(target, attackRecoil(damage, angle), false, length, 'linear', delay)
      const card = node(target)
      if (card?.animate && card.matches('.unit-card') && card.closest('[data-star-table]') &&
          card.querySelector(':scope > .table-piece[data-rendered]') && typeof KeyframeEffect !== 'undefined' &&
          'pseudoElement' in KeyframeEffect.prototype) {
        active.push(card.animate(attackRecoil(damage, angle, 'shadow'), {
          id: movementAnimation, duration: length, delay, easing: 'linear', pseudoElement: '::before',
        }))
      }
    }
    const impacts = new Map<number, { weight: number; motions: Animation[] }>()
    const shakeAttack = (damage: number, angle: number, delay: number) => {
      if (smooth) return
      const shake = !reduced && attackShake(damage, playback.factor, duration - delay, angle)
      if (!shake) return
      // Simultaneous hits share one impulse. Multiple replace-composited
      // tracks on the same axis otherwise expose an older track on release.
      const weight = impactForDamage(damage).weight
      const previous = impacts.get(delay)
      if (previous && previous.weight >= weight) return
      previous?.motions.forEach(a => a.cancel())
      const motions: Animation[] = []
      impacts.set(delay, { weight, motions })
      // Keep the full-bleed background, fixed controls and viewport stationary.
      for (const element of root.querySelectorAll(shakeRows)) {
        if (!element?.animate) continue
        const impulse = shakeSurface(element, shake.frames, shake.duration, delay)
        motions.push(impulse)
        active.push(impulse)
      }
    }
    if (step.cues.some(cue => cue.replacementAnimation === 'earth') && !reduced) {
      shakeAttack(8, Math.PI / 2, duration * earthImpactBeat)
    }
    if (step.cues.some(cue => cue.replacementAnimation === 'rappel') && !reduced) {
      shakeAttack(5, Math.PI / 2, duration * rappelImpactBeat)
    }
    if (step.cues.some(cue => cue.replacementAnimation === 'window') && !reduced) {
      shakeAttack(4, Math.PI / 2, duration * windowImpactBeat)
    }
    if (playback.attack && playback.contactAt > 0) {
      const { id, source, target, damage, angle, from, to, via } = playback.attack
      const approachTime = Math.min(duration, playback.contactAt + attackApproachSettleMs * playback.factor)
      const attacker = Object.values(step.frame.players).flatMap(player => player.units).find(unit => unit.id === source)
      animate(source, attackApproach(from, to, id, playback.contactAt, approachTime, angle, via, attacker?.definitionId), false, approachTime, 'linear')
      if (!playback.attack.redirected) recoil(target, damage, angle, playback.contactAt)
      shakeAttack(damage, angle, playback.contactAt)
    }
    const release = playback.release
    const movingUnit = release?.action !== 'PLAY_CARD' && !step.cues.some(cue => cue.swapAroundEdges) ? release : undefined
    if (movingUnit && !step.cues.some(cue => cue.kind === 'enter' && cue.replacement && cue.source === movingUnit.unitId)) {
      const card = node(movingUnit.unitId)
      const bounds = (movingUnit.action === 'ATTACK' ? before : after).get(movingUnit.unitId)
      if (card && bounds) {
        const { x, y } = releaseOffset(movingUnit, bounds)
        if (movingUnit.action === 'ATTACK') {
          const end = playback.attackWindupEnd
          if (end) animate(movingUnit.unitId, [{ translate: `${x}px ${y}px` }, { translate: `${end.x}px ${end.y}px` }], false, dragWindupTime * playback.factor)
        } else {
          animate(movingUnit.unitId, [{ translate: `${x}px ${y}px`, zIndex: '5' }, { translate: '0px 0px', zIndex: '5' }],
            false, movingUnit.action === 'ACTIVE_SKILL' ? Math.min(duration, 430 * playback.factor) : duration,
            movingUnit.action === 'SWAP' ? 'cubic-bezier(.32,0,.22,1)' : 'ease-out', 0, movingUnit.action === 'SWAP' ? 'drag' : undefined)
        }
      }
    }
    for (const cue of step.cues) {
      if (cue.kind === 'area' || cue.kind === 'skill' || (cue.kind === 'dice' && !cue.visuals?.length) || cue.kind === 'view' ||
          cue.kind === 'attack-windup' || cue.kind === 'attack-return' || cue.kind === 'skin-takeover') continue
      if (cue.kind === 'card') {
        const from = release?.action === 'PLAY_CARD' && releaseCueFor([step], release, playback.viewer) === cue ? releaseCardBounds(release)
          : handMotionAnchor(cue, before) ?? before.get(cue.source)
        for (const id of cue.targets) {
          const to = after.get(isPlayerId(id) ? portraitAnchor(id) : id) ?? before.get(id)
          if (to && from) newParticles.push({ cue, from, to })
        }
        continue
      }
      if (cue.targetSearch) {
        const { origin, candidates, target } = cue.targetSearch
        const anchor = (id: string) => (isPlayerId(id) ? after.get(portraitAnchor(id)) : undefined) ??
          after.get(id) ?? before.get(id)
        const last = anchor(target)
        if (!last) continue
        const first = (cue.source === cue.owner ? undefined : before.get(cue.source)) ??
          (origin === 'showcase' ? dock : anchor(origin)) ?? anchor(cue.owner) ?? cardStage
        const stops = [...new Set(candidates)].filter(id => id !== target)
        let variation = cue.eventId >>> 0
        for (let index = stops.length - 1; index > 0; index--) {
          variation = (Math.imul(variation, 1664525) + 1013904223) >>> 0
          const pick = variation % (index + 1)
          ;[stops[index], stops[pick]] = [stops[pick], stops[index]]
        }
        const detours = stops.flatMap(id => {
          const stop = anchor(id)
          return stop ? [center(stop)] : []
        })
        newParticles.push({ cue, to: last, sightPath: [center(first), ...detours, center(last)] })
        continue
      }
      if (cue.kind === 'defeat') {
        const to = before.get(cue.targets[0]) ?? after.get(cue.targets[0])
        const origin = isPlayerId(cue.source) ? portraitAnchor(cue.source) : cue.source
        const from = before.get(origin) ?? after.get(origin)
        if (to) {
          const skipRise = !isDeployedDefeatSource(step.frame, cue.source)
          const card = cue.defeatStyle === 'mordred' && !smooth && !reduced && !skipRise ? node(origin) : undefined
          const liveSource = !!(from && card?.matches('.unit-card') && card.animate)
          if (from && card && liveSource) {
            const lift = -casterLift(from)
            // The aperture supplies the contrast. A live blur on a projected card
            // would require a new offscreen pass at each change of scale.
            const airborne = { translate: `0 ${lift}px`, scale: String(casterScale), filter: 'none' }
            animate(origin, [{ offset: 0, translate: '0 0', scale: '1', filter: 'none', easing: 'ease-out' },
              { offset: .18 * mordredActionShare, ...airborne }, { offset: .65 * mordredActionShare, ...airborne, easing: 'ease-in-out' },
              { offset: .95 * mordredActionShare, translate: '0 0', scale: '1', filter: 'none' },
              { offset: 1, translate: '0 0', scale: '1', filter: 'none' }], false, duration, 'linear')
          }
          newParticles.push({ cue, to, from, liveSource, skipRise })
        }
        continue
      }
      if (cue.handMotion?.direction === 'in') {
        const to = handMotionAnchor(cue, after)
        const from = before.get(cue.source) ?? after.get(cue.source)
        if (to && (cue.kind !== 'draw' || from)) newParticles.push({
          cue: revealUnits || cue.owner === playback.viewer || cue.owner === teammate ? cue : { ...cue, display: undefined }, from, to,
        })
        continue
      }
      if (cue.kind === 'destroy') {
        const origin = cue.cardOrigin ?? cue.targets[0]
        const from = before.get(origin) ?? (cue.eventType === 'CIPHER_DESTROY' ? before.get(zone(cue.owner, 'cipher')) : undefined) ??
          (cue.source !== cue.owner ? before.get(cue.source) : undefined) ??
          (origin === 'table' ? dock : handMotionAnchor(cue, before)) ??
          before.get(cue.targets[0]) ?? after.get(origin)
        newParticles.push({ cue, from, to: cardStage, cardStage })
        continue
      }
      if (cue.kind === 'attack') {
        const contact = playback.contact ?? after.get(cue.targets[0])
        if (contact) newParticles.push({ cue, to: contact, contactFx: playback.attack ?? { angle: 0, damage: 0 } })
        continue
      }
      if ((cue.kind === 'replace' || cue.kind === 'enter' || cue.kind === 'leave') && cue.replacement && !reduced) {
        const id = cue.targets[0]
        const from = before.get(cue.replacement.previousUnitId)
        const to = after.get(id)
        const destination = to ?? from
        if (destination) {
          const origin = before.get(cue.source) ?? after.get(cue.source) ?? dock
          const home = before.get(portraitAnchor(cue.replacement?.owner ?? cue.owner))
          const mistSwap = !smooth && cue.kind !== 'leave' && cue.replacementAnimation === 'mist'
          const glowSwap = !smooth && cue.kind !== 'leave' && cue.replacementAnimation === 'glow'
          const card = mistSwap || glowSwap ? node(id) : undefined
          const slot = card?.closest<HTMLElement>('.slot')
          // Use the live slot for the handoff so the art, frame and sidebar appear together.
          // Older frames may still contain the placeholder, in which case the overlay owns the face.
          const revealLiveSlot = !!(to && slot && (cue.replacement.after.concealed ||
            card?.dataset.unitStatus && card.dataset.unitStatus !== 'NOT_DEPLOYED'))
          if (mistSwap && slot) {
            slot.dataset.mistSwap = revealLiveSlot ? 'reveal' : 'cover'
            slot.style.setProperty('--mist-swap-time', duration + 'ms')
            mistSlots.push(slot)
          }
          const inPlace = !!(glowSwap && revealLiveSlot && from && visibleEntryFaces.has(from) &&
            cue.kind === 'enter' && cue.replacement.previousUnitId === id && cue.replacement.before.artId &&
            cue.replacement.before.artId === cue.replacement.after.artId && !cue.replacement.after.concealed)
          if (glowSwap && slot) {
            slot.dataset.glowSwap = inPlace ? 'in-place' : revealLiveSlot ? 'reveal' : 'cover'
            slot.style.setProperty('--glow-swap-time', duration + 'ms')
            glowSlots.push(slot)
          }
          newReplacements.push({ cue, from, to: destination, origin, home,
            plane: flightPlane(node(id)) ?? (from && previousPlanes.get(from)),
            spotlightFlashes: playback.spotlightFlashes, revealLiveSlot, inPlace })
          if (smooth && to) animate(id, [{ opacity: 0 }, { opacity: 1 }], true)
          else if (!mistSwap && !glowSwap && to && cue.replacementAnimation === 'spotlight') animate(id, [{ opacity: 0 },
            { opacity: 0, offset: spotlightTiming.settle }, { opacity: 1, offset: spotlightTiming.reveal }, { opacity: 1 }], true)
          else if (!mistSwap && !glowSwap && to && cue.replacement) animate(id, [{ opacity: 0 },
            { opacity: 0, offset: cue.replacementAnimation === 'portal' ? portalSettleBeat : cue.replacementAnimation ? .92 : .94 },
            { opacity: 1 }], true)
        }
        continue
      }
      if ((cue.kind === 'leave' && cue.replacement) || (cue.kind === 'surrender' && cue.targets.length === 2)) continue
      if (cue.discardFrom) {
        const origin = cue.cardOrigin ?? zone(cue.owner, cue.discardFrom === 'deck' ? 'deck' : 'hand')
        const from = cue.cardOrigin === 'table' ? cardStage : discardOrigin(cue, before) ?? after.get(origin)
        const destination = zone(cue.owner, 'discard')
        const to = after.get(destination) ?? before.get(destination)
        if (!to) continue
        const timing = playback.cardTimings.get(cue.order)
        const landed = node(destination)?.querySelector(`[data-pile-card="${CSS.escape(cue.source)}"]`)
        if (timing && landed?.animate && !reduced) {
          // The discard frame already contains the new top card; reveal it as the flight settles.
          active.push(landed.animate([
            { opacity: 0 },
            { opacity: 0, offset: (timing.exitAt + timing.ending * .88) / timing.duration },
            { opacity: 1 },
          ], { duration: timing.duration, fill: 'backwards' }))
        }
        newParticles.push({ cue, from, to, cardStage })
        continue
      }
      const projectile = cue.visuals?.some(isProjectileEffect)
      const drift = cue.visuals?.some(isDriftEffect)
      const dagger = cue.visuals?.includes('dagger-draw')
      const casting = dagger ? step.cues.find(card => card.kind === 'card' && card.eventId === cue.eventId) : undefined
      const source = casting ? (release?.action === 'PLAY_CARD' ? releaseCardBounds(release)
        : handMotionAnchor(casting, before) ?? dock) : undefined
      const from = source ?? before.get(cue.source) ?? after.get(cue.source) ??
        (projectile || drift ? before.get(cue.owner) ?? after.get(cue.owner) ?? dock : undefined) ??
        (cue.kind === 'discard' ? before.get(zone(cue.owner, 'hand')) : cue.kind === 'insert' ? dock ?? cardStage : undefined)
      for (const id of cue.targets.length ? cue.targets : [cue.source]) {
        const portal = cue.visuals?.includes('portal')
        const targetNode = node(id)
        if (targetNode && (!after.has(id) || !portal && targetNode.hasAttribute('data-unit-concealed'))) continue
        const heroImpact = currentScenes.findLast(scene => scene.area.target === id)?.heroImpact
        const to = heroImpact ?? after.get(id) ?? before.get(id) ?? (portal ? cardStage : undefined)
        if (!to) continue
        const hitLight = !reduced && (cue.kind === 'death' || cue.kind === 'damage' && !cue.attackHit && !isPlayerId(id))
          ? targetNode?.querySelector<HTMLElement>(':scope > .table-piece[data-rendered] + .piece-foil > .piece-hit-light')
          : null
        if (cue.kind === 'swap') {
          // An online snapshot may already have committed the destination when
          // the first step is measured. Recover the origin from the opposite move.
          const move = cue.move?.find(m => m.id === id)
          const peer = move && cue.move?.find(m => m.to === move.from && m.id !== id)
          let old = before.get(id)
          if (peer && (!old || Math.abs(old.left - to.left) < 1)) old = after.get(peer.id) ?? old
          if (old && !(movingUnit?.action === 'SWAP' && movingUnit.unitId === id)) {
            const { x, y } = vector(to, old)
            if (cue.swapAroundEdges) {
              const slot = node(id)?.closest<HTMLElement>('.slot-wrap')
              if (slot) {
                slot.dataset.edgeSwap = ''
                edgeSwapSlots.push(slot)
              }
              const wholeSlot = slot?.querySelector('.slot')?.getBoundingClientRect() ?? to
              const left = -wholeSlot.right - 12
              const right = window.innerWidth - wholeSlot.left + 12
              const exit = x < 0 ? left : right
              const entry = x < 0 ? right : left
              const transform = (dx: number, dy: number) => `translate(${dx}px,${dy}px)`
              animate(id, [
                { transform: transform(x, y), offset: 0, easing: 'ease-in' },
                { transform: transform(exit, y), opacity: 1, offset: .43 },
                { transform: transform(exit, y), opacity: 0, offset: .45 },
                { transform: transform(entry, 0), opacity: 0, offset: .49 },
                { transform: transform(entry, 0), opacity: 1, offset: .5, easing: 'ease-out' },
                { transform: 'none', offset: 1 },
              ], true, duration, 'linear', 0, 'edge')
            } else animate(id, swapFrames(x, y), true, duration, 'cubic-bezier(.36,0,.24,1)', 0, 'arc')
          }
        }
        let contactFx: Spark['contactFx']
        if (cue.kind === 'damage' && cue.attackHit && !playback.synchronizedHits.has(cue.eventId)) {
          const path = from && vector(from, to)
          const angle = path ? Math.atan2(path.y, path.x) : 0
          recoil(id, cue.value ?? 0, angle, 0)
          if (cue.attackHit.strike) {
            shakeAttack(cue.value ?? 0, angle, 0)
            contactFx = { angle, damage: cue.value ?? 0 }
          }
        } else if (cue.kind === 'damage' && !cue.attackHit && !cue.cunningImpact && (cue.value ?? 0) > 0) {
          const hit = impactForDamage(cue.value!)
          const path = from && vector(from, to)
          const distance = path && Math.hypot(path.x, path.y)
          const x = path && distance ? path.x / distance * (hit.pixels + 3) : hit.pixels + 3
          const y = path && distance ? path.y / distance * (hit.pixels + 3) : 0
          const hitTime = Math.min(duration, hit.ms * 1.35 * playback.factor)
          const delay = projectile ? duration * projectileContact : 0
          // Flash only the printed coating. Filtering a whole slot also
          // recolors its text, status icons and owner badge. The small hero
          // portrait recoils towards the viewer under the existing hit light.
          const hero = isPlayerId(id)
          const light = hitLight
          if (light?.animate) active.push(light.animate([
            { opacity: .31 }, { opacity: .13, offset: .26 }, { opacity: 0 },
          ], { id: movementAnimation, duration: hitTime, delay, easing: 'ease-out' }))
          animate(id, [
            { translate: '0px 0px', ...(hero ? { scale: '1.13' } : !light && { filter: 'brightness(1.38) saturate(1.5)' }) },
            { translate: `${x}px ${y}px`, offset: .26 },
            { translate: `${-x * .32}px ${-y * .32}px`, offset: .54 },
            { translate: '0px 0px', ...(hero ? { scale: '1' } : !light && { filter: 'none' }) },
          ], false, hitTime, 'ease-out', delay)
        }
        if (cue.kind === 'replace' || cue.kind === 'artwork') {
          animate(id, [{ opacity: 0 }, { opacity: 1 }], cue.kind === 'replace')
          continue
        }
        if (cue.kind === 'enter' || cue.kind === 'wake') animate(id, entryFrames(cue.kind === 'enter'))
        if (cue.kind === 'death') {
          // The dormant print already carries the desaturation. Flash its foil
          // without filtering the entire projected slot and ownership rim.
          if (hitLight?.animate) active.push(hitLight.animate([
            { opacity: .46 }, { opacity: 0, offset: .5 }, { opacity: 0 },
          ], { id: movementAnimation, duration, easing: 'ease-out' }))
          else animate(id, [
            { filter: 'grayscale(.1) brightness(1.65)' }, { filter: 'grayscale(.8) brightness(.78)', offset: .6 },
            { filter: 'none' },
          ])
        }
        const pathCue = ['damage', 'heal', 'skill', 'draw', 'insert', 'discard', 'leave', 'fx', 'attack', 'sleep'].includes(cue.kind) ||
          projectile || drift || dagger || cue.visuals?.includes('steal') || cue.visuals?.some(isEquipmentHandoff)
        const labelSidebar = cue.kind === 'stats' ? node(id)?.closest('.slot')?.querySelector('.unit-sidebar')?.getBoundingClientRect() : undefined
        const character = projectile ? isPlayerId(id) || Object.values(step.frame.players).some(player =>
          player.units.some(unit => unit.id === id)) : undefined
        newParticles.push({ cue, from: pathCue ? from : undefined, to, character, contactFx,
          labelSidebar: labelSidebar?.width ? labelSidebar : undefined })
      }
    }
    // Measure the attacker at contact before its approach keyframes start.
    // Keep the WAAPI movement alive while React commits the health snapshot.
    for (const cue of playback.exchange?.cues ?? []) {
      const id = cue.targets[0]
      const box = after.get(id)
      if (!box || node(id)?.hasAttribute('data-unit-concealed')) continue
      newParticles.push({ cue, to: box, from: after.get(cue.source), character: true })
    }
    setParticles(newParticles)
    setReplacements(newReplacements)
    setScenes(currentScenes)
    const now = performance.now()
    const impactDuration = rapidImpactMs * playback.factor
    const currentImpacts = reduced || !recentImpacts ? [] : newParticles.flatMap((item): RapidImpact[] => {
      if (item.cue.rapidHit === undefined) return []
      const scene = areaSceneAt(currentScenes, item.cue)
      return [{ key: cueKey(item.cue), at: effectTargetPoint(item.to),
        from: scene?.origin ?? (item.from && center(item.from)), duration: impactDuration, area: scene?.area.style,
        effects: particleEffects(item.cue, effectLayers, scene), character: item.character, until: now + impactDuration }]
    })
    setRapidImpacts(previous => recentImpacts ? [...previous.filter(item => item.until > now &&
      !currentImpacts.some(impact => impact.key === item.key)), ...currentImpacts].slice(-recentImpacts) : [])
    return () => {
      for (const animation of active) animation.cancel()
      for (const slot of edgeSwapSlots) delete slot.dataset.edgeSwap
      for (const slot of projectedSwaps) delete slot.dataset.tableSwap
      for (const slot of mistSlots) {
        delete slot.dataset.mistSwap
        slot.style.removeProperty('--mist-swap-time')
      }
      for (const slot of glowSlots) {
        delete slot.dataset.glowSwap
        slot.style.removeProperty('--glow-swap-time')
      }
    }
  }, [root, playback, revealUnits, teammate, showcaseDock])
  if (!playback) return null
  const { smooth, effectLayers } = visualBudgetFor(currentGraphicsQuality(), false, 0)
  const visible = playback.poseOnly ? [] : playback.exchange && !exchange ? particles.filter(item => !playback.exchange!.cues.includes(item.cue)) : particles
  const effectDuration = (cue: Cue) => exchange?.cues.includes(cue) ? playback.duration - playback.contactAt : playback.duration
  const defeats = visible.filter(item => item.cue.kind === 'defeat')
  // Only the first painted layer may dim the board, regardless of spatial slot.
  const firstDefeat = defeats[0]
  // Match screen positions, keeping cue and sound order unchanged.
  if (teammate && defeats.length > 1) {
    const row = (item: Spark) => Number(center(item.to).y >= window.innerHeight / 2)
    defeats.sort((a,b) => row(a) - row(b) || a.to.left - b.to.left)
  }
  const takeover = skinTakeoverOf(playback)
  const sceneAt = (cue: Cue) => areaSceneAt(scenes, cue)
  const attackDamage = playback.attack?.target === playback.viewer ? playback.attack : undefined
  const damageCue = playback.step.cues.find(cue => cue.kind === 'damage' && (cue.value ?? 0) > 0 &&
    cue.targets.includes(playback.viewer) && !playback.synchronizedHits.has(cue.eventId))
  const damageTaken = attackDamage?.damage || damageCue?.value || 0
  const damageDelay = attackDamage?.damage ? playback.contactAt :
    damageCue?.visuals?.some(isProjectileEffect) ? playback.duration * projectileContact : 0
  return createPortal(<>
    {!spectating && damageTaken > 0 && <span className="viewer-damage-edge" aria-hidden="true" key={attackDamage?.id ?? damageCue?.eventId}
      style={{ animationDelay: damageDelay + 'ms', '--damage-edge-opacity': Math.min(1, .77 + damageTaken * .035) } as CSSProperties} />}
    <div ref={layer} className="battle-effects" data-many-labels={visible.length >= 5 || undefined} aria-hidden="true">
      {defeats.length > 0 && <PageLayer name="defeat" />}
    {scenes.map(scene => <AreaEffectVisual key={scene.area.id} {...scene} />)}
    {visible.map((item, index) => {
      const key = cueKey(item.cue) + ':' + index
      if (item.sightPath) return <RoamingSight key={key} points={item.sightPath} duration={playback.duration} />
      const timing = playback.cardTimings.get(item.cue.order)
      if (timing) return <CardProcessVisual key={key} item={item} timing={timing} />
      if (item.cue.kind === 'defeat') return <DefeatVisual key={key} slot={defeats.indexOf(item)} count={defeats.length} item={item} duration={playback.duration}
        secondary={item !== firstDefeat}
        singleTop={!!teammate && defeats.length === 3 && center(defeats[1].to).y >= window.innerHeight / 2}
        teamOwner={teammate ? item.cue.owner : undefined}
        skin={playback.step.frame.players[item.cue.owner].battleSkin ?? skins[item.cue.owner]} />
      return <Flash key={key} item={item} smooth={smooth} duration={item.cue.kind === 'attack' ? Math.min(playback.duration, times.attack * playback.factor) : effectDuration(item.cue)}
        contactAt={item.cue.kind === 'attack' ? playback.contactAt : 0}
        areaHit={!!sceneAt(item.cue)}
        coveredStrike={item.cue.attackHit?.strike && playback.synchronizedHits.has(item.cue.eventId)} />
    })}
    {rapidImpacts.flatMap(item => item.effects.map(effect => <TargetEffect key={'rapid-' + item.key + ':' + effect}
      effect={effect} at={item.at} from={item.from} duration={item.duration} area={item.area} character={item.character} />))}
    {visible.flatMap((item, index) => {
      if (item.cue.rapidHit !== undefined && rapidImpacts.some(impact => impact.key === cueKey(item.cue))) return []
      const scene = sceneAt(item.cue)
      const styles = particleEffects(item.cue, effectLayers, scene)
      return styles.map((effect, order) => <TargetEffect key={cueKey(item.cue) + ':' + index + ':' + order} effect={effect}
        {...(scene ? {at: effectTargetPoint(item.to), from: scene.origin} : effectFlight(effect, item.cue, item.to, item.from))} duration={effect === 'fang-bite' ? fangBiteMs * playback.factor : effectDuration(item.cue)}
        area={scene?.area.style} character={item.character} />)
    })}
    {playback.step.cues.filter(cue => cue.kind === 'skill' && (cue.display?.unitStatus !== 'NOT_DEPLOYED' || revealUnits ||
      !spectating && (cue.owner === playback.viewer || cue.owner === teammate))).map(cue => <SkillSweep key={cueKey(cue)} cue={cue} duration={playback.duration} />)}
    {takeover && <SkinTakeoverVisual key={cueKey(takeover.cue)} takeover={takeover} skins={skins} />}
    {replacements.map(flight => <ReplacementVisual key={cueKey(flight.cue)} flight={flight} duration={playback.duration}
      viewer={playback.viewer} teammate={teammate} spectating={spectating} reveal={revealUnits} />)}
    </div>
  </>, root?.closest('.effect-assignment-dialog') ?? document.body)
}

export function SurrenderVisual({ playback, names }: { playback: Playback | null; names: PlayerNames }) {
  const surrender = playback?.step.cues.find(cue => cue.kind === 'surrender')
  if (!playback || !surrender) return null
  const teamSurrender = surrender.targets.length === 2
  return <div className="surrender-visual" data-battle-animation role="status" style={{ '--flag-time': playback.duration + 'ms' } as CSSProperties}>
    {teamSurrender ? <div className="team-surrender-flags">{surrender.targets.map(id => <SurrenderFlag key={id} />)}</div> : <SurrenderFlag />}
    <strong>{teamSurrender ? t('{team} 队一致同意投降', { team: teamOf(surrender.owner) })
      : displayPlayerText(surrender.label ?? '', names)}</strong>
  </div>
}

export function ControlSwapVisual({ playback }: { playback: Playback | null }) {
  const cue = playback?.step.cues.find(cue => cue.kind === 'control-swap-darken' || cue.kind === 'control-swap-reveal')
  if (!playback || !cue) return null
  const reveal = cue.kind === 'control-swap-reveal'
  return createPortal(<div key={cue.order} className="control-swap-fade" data-reveal={reveal || undefined}
    aria-hidden="true" style={{ animationDuration: playback.duration + 'ms' }} />, document.body)
}

export function BattlefieldRewindVisual({ playback, scene }: { playback: Playback | null; scene: HTMLElement | null }) {
  const cue = playback?.step.cues.find(cue => cue.kind === 'rewind-obscure' || cue.kind === 'rewind-clear')
  if (!playback || !cue) return null
  return createPortal(<BattlefieldRewindOverlay key={cue.order} clear={cue.kind === 'rewind-clear'} duration={playback.duration} scene={scene} />, document.body)
}

export function BattlefieldRewindOverlay({ clear, duration, scene }: {
  clear: boolean; duration: number; scene: HTMLElement | null
}) {
  const filterId = 'rewind-' + useId()
  const durationMs = duration + 'ms'
  const [displace] = useState(() => typeof window !== 'undefined' && battleVisualBudget().useDisplacement)
  useLayoutEffect(() => {
    if (clear || !scene) return
    scene.style.setProperty('--rewind-duration', durationMs)
    if (displace) scene.style.setProperty('--rewind-distortion', `url("#${filterId}")`)
    scene.setAttribute('data-battlefield-collapse', '')
    return () => {
      scene.removeAttribute('data-battlefield-collapse')
      scene.style.removeProperty('--rewind-duration')
      scene.style.removeProperty('--rewind-distortion')
    }
  }, [clear, displace, durationMs, filterId, scene])

  const timing = { animationDuration: durationMs }
  return <div className="battlefield-rewind" data-clear={clear || undefined} aria-hidden="true">
    {!clear && displace && <svg className="battlefield-rewind-filter" width="0" height="0">
      <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency=".004 .007" numOctaves="2" seed="23" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G">
          <animate attributeName="scale" values="0;24;115;175;175" keyTimes="0;.19;.49;.72;1" dur={durationMs} fill="freeze" />
        </feDisplacementMap>
      </filter>
    </svg>}
    <div className="battlefield-rewind-veil" style={timing} />
    <div className="battlefield-rewind-iris" style={timing} />
  </div>
}

export function DiceRollVisual({ playback, names }: { playback: Playback | null; names: PlayerNames }) {
  const roll = playback?.step.cues.find(cue => cue.kind === 'dice')
  if (!roll || roll.value === undefined || !playback) return null
  const points = roll.value
  const dieSize = roll.dieSize ?? Number(roll.result?.dieSize ?? 6)
  const system = roll.eventType === 'SYSTEM_ROLL_DICE'
  const message = system ? t('系统掷出 {count} 点', { count: points }) : roll.label && t(roll.label)
  return <div key={roll.eventId} className="dice-visual" data-battle-animation role="status" aria-label={message}
    data-dice-player={system ? undefined : roll.owner} data-dice-result={points}>
    <div className="dice-visual-panel" aria-hidden="true">
      <strong>{system ? t('系统投掷骰子') : t('{player}投掷骰子', { player: names[roll.owner] })}</strong>
      <RollingDie size={dieSize} result={points} duration={playback.duration}>
        {t('{count} 点', { count: points })}{roll.swapsControl && ' · ' + t('双方交换牌手控制权')}
      </RollingDie>
    </div>
  </div>
}

export function CardShowcase({ item, dock }: { item: Showcase; dock: HTMLElement | null }) {
  const node = useRef<HTMLElement>(null)
  const { cue, origin, duration, released } = item
  useLayoutEffect(() => {
    const card = node.current
    if (!card || !origin || !card.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = card.getBoundingClientRect()
    const face = released ? card.querySelector('.display-card-art')?.getBoundingClientRect() : undefined
    const { x, y } = vector(face ?? to, origin)
    const scale = face?.width ? origin.width / face.width : .42
    card.style.transformOrigin = face ? `${center(face).x - to.left}px ${center(face).y - to.top}px` : '50% 50%'
    try {
      const bank = Math.sign(x) * Math.min(7, Math.abs(x) / 55)
      const animation = card.animate([
        { transform: `translate(${x}px,${y}px) rotate(0deg) scale(${scale})` },
        { transform: `translate(${x * .49}px,${y * .46 - 30}px) rotate(${bank}deg) scale(${(scale + 1) / 2})`, offset: .46 },
        { transform: `translate(0,-3px) rotate(${-bank * .14}deg) scale(1.025)`, offset: .84 },
        { transform: 'translate(0,0) rotate(0deg) scale(1)' },
      ], { duration: Math.min(duration * .46, 465), easing: 'cubic-bezier(.25,.55,.31,1)' })
      return () => animation.cancel()
    } catch { /* The showcase remains visible without motion. */ }
  }, [duration, origin, released])
  const { name, caption, description, tone, glyph, art, unitId, unitStatus, marks } = cue.display ?? {
    name: cue.label, caption: t(cardType.cipher) + ' · ' + t('隐藏'), tone: 'cipher', glyph: cardGlyph.cipher, description: '',
  }
  const cardId = recordedCardId(cue.display)
  const definitionId = cue.display?.definitionId ?? cardId ?? unitId
  const showcaseCaption = cue.cardRelease === 'inspect' ? t('被查看后释放')
    : cue.cardRelease === 'draw' ? t('抽到后释放') : t(caption)
  const body = <aside ref={node} className="battle-showcase card-surface"
    data-battle-animation data-card-tone={tone} data-unit-status={unitStatus} data-showcase-kind={cue.kind}
    aria-label={t("使用牌展示")} data-event-id={cue.eventId} data-event-order={cue.order}
    style={{ '--show-time': duration + 'ms' } as CSSProperties}>
    <small>{showcaseCaption} <CardMarks marks={marks} /></small>
    <div className="showcase-face">
      <DisplayCardArt cardId={cardId} unitId={unitId} art={art} glyph={glyph} />
    </div>
    <strong>{name && (cue.display ? displayCardName(name, definitionId) : t(name))}</strong>
    {description && <LinkedCardDescription text={description} id={definitionId} interactive={false} />}
  </aside>
  return dock ? createPortal(body, dock) : body
}
