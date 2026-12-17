import { defaultEntryAnimations } from './unitEntryAnimations'
import { beamContact, blackHoleClose, burstContact, slashBreak, slashContact, mordredAngles, mordredTimeline, virgoBeamEnd, virgoHold, virgoImpact, type DefeatStyle } from './defeat'

export const damageImpact = {
  light: { pixels: 1.8, ms: 80, tone: 'damage-light', weight: 1 },
  medium: { pixels: 4.5, ms: 130, tone: 'damage-medium', weight: 2 },
  heavy: { pixels: 8.5, ms: 180, tone: 'damage-heavy', weight: 3 },
} as const

export function impactForDamage(value: number) {
  return value >= 8 ? damageImpact.heavy : value >= 4 ? damageImpact.medium : damageImpact.light
}

type Pulse = { start: number; length: number; strength: number; angle: number }
const neutral = { translate: '0px 0px' }

function pulseFrames({ start, length, strength, angle }: Pulse, duration: number, recoil: boolean): Keyframe[] {
  const radians = angle * Math.PI / 180
  const dx = Math.cos(radians) * strength
  const dy = Math.sin(radians) * strength
  const kick = (offset: number, forward: number, sideways: number) => ({
    easing: 'ease-in-out',
    offset: Number(((start + length * offset) / duration).toFixed(8)),
    translate: `${(dx * forward - dy * sideways).toFixed(2)}px ${(dy * forward + dx * sideways).toFixed(2)}px`,
  })
  return [kick(0, 0, 0), kick(.17, 1, 0), kick(.34, recoil ? .62 : -.65, .22),
    kick(.57, recoil ? .24 : .32, -.16), kick(1, 0, 0)]
}

export function impactMotion(duration: number, factor: number, options: { style?: DefeatStyle; damage?: number; recoil?: boolean; skipRise?: boolean }) {
  const { style, damage = 0, recoil = false, skipRise = false } = options
  const pulses: Pulse[] = []
  if (style === 'mordred') {
    const { cuts, shatter, actionShare } = mordredTimeline(skipRise)
    cuts.forEach((beat, i) => pulses.push({ start: beat * duration, length: .052 * actionShare * duration,
      strength: (i === 6 ? 9 : 4 + i * .5) * (recoil ? .67 : 1), angle: mordredAngles[i] }))
    if (!recoil) pulses.push({ start: shatter * duration, length: .09 * actionShare * duration, strength: 12, angle: -14 })
  } else if (style === 'virgo') {
    const windows = Math.max(3, Math.round((virgoBeamEnd - virgoImpact) * duration / 66))
    const length = (virgoBeamEnd - virgoImpact) * duration / windows
    for (let index = 0; index < windows; index++) {
      const beat = virgoImpact + index / windows * (virgoBeamEnd - virgoImpact)
      const strength = (index === 0 ? 10 : 4.2 + index % 3) * (beat <= virgoHold ? 1 : 1 - (beat - virgoHold) / (virgoBeamEnd - virgoHold))
      pulses.push({ start: beat * duration, length, strength, angle: index * 137.5 })
    }
  } else if (style === 'slash') {
    pulses.push({ start: slashContact * duration, length: Math.min(116, duration * .2), strength: 5, angle: -31 },
      { start: slashBreak * duration, length: Math.min(96, duration * .2), strength: 3, angle: 59 })
  } else if (style === 'burst') {
    pulses.push({ start: burstContact * duration, length: Math.min(205, duration * .3), strength: 9, angle: -66 })
  } else if (style === 'card-beam' || style === 'skill-beam') {
    pulses.push({ start: beamContact * duration, length: Math.min(144, duration * .3), strength: 6, angle: -75 })
  } else if (style === 'black-hole') {
    pulses.push({ start: blackHoleClose * duration, length: Math.min(175, duration * .2), strength: 8, angle: 67 })
  } else if (damage > 0) {
    const hit = impactForDamage(damage)
    pulses.push({ start: 0, length: Math.min(duration, hit.ms * factor), strength: hit.pixels, angle: -18 })
  }
  return pulses.length ? [{ ...neutral, offset: 0 },
    ...pulses.flatMap(pulse => pulseFrames(pulse, duration, recoil)), { ...neutral, offset: 1 }] : []
}

export function attackShake(damage: number, factor: number, available: number, angle: number) {
  const tier = impactForDamage(damage).weight
  if (tier === 1 || available <= 0) return
  const heavy = tier === 3
  const duration = Math.min(available, (heavy ? 295 : 184) * factor)
  const strength = heavy ? 8 : 3.8
  const peaks = heavy ? [1, -.63, .39, -.22, .11, -.04] : [1, -.5, .22, -.07]
  const dx = Math.cos(angle) * strength
  const dy = Math.sin(angle) * strength
  const frames = peaks.map((peak, index) => {
    const side = (index % 2 ? 1 : -1) * Math.abs(peak) * (heavy ? .38 : .27)
    return { offset: ((index + 1) / (peaks.length + 1)) ** 1.18, easing: 'ease-in-out',
      translate: `${(dx * peak - dy * side).toFixed(2)}px ${(dy * peak + dx * side).toFixed(2)}px` }
  })
  return { duration, frames: [{ ...neutral, offset: 0 }, ...frames, { ...neutral, offset: 1 }] }
}

type Point = { x: number; y: number }
type CardBox = { left: number; top: number; width: number; height: number }

export function attackLanding(source: CardBox, target: CardBox, release?: Point,
  viewport?: Pick<CardBox, 'width' | 'height'>): Point & { contact: Point; angle: number } {
  const home = { x: source.left + source.width / 2, y: source.top + source.height / 2 }
  const center = { x: target.left + target.width / 2, y: target.top + target.height / 2 }
  let dx = (release ?? home).x - center.x, dy = (release ?? home).y - center.y
  if (Math.hypot(dx, dy) < 1) {
    dx = home.x - center.x
    dy = home.y - center.y
    if (!dx && !dy) dy = 1
  }
  const horizontal = target.width / (2 * Math.abs(dx))
  const vertical = target.height / (2 * Math.abs(dy))
  const edge = Math.min(horizontal, vertical)
  const contact = { x: center.x + dx * edge, y: center.y + dy * edge }
  // Match the corresponding face of the moving card to this point without overlapping the target.
  const halfWidth = source.width / 2, halfHeight = source.height / 2
  const shift = horizontal <= vertical
    ? { x: Math.sign(dx) * halfWidth, y: Math.max(-halfHeight, Math.min(halfHeight, dy / Math.abs(dx) * halfWidth)) }
    : { x: Math.max(-halfWidth, Math.min(halfWidth, dx / Math.abs(dy) * halfHeight)), y: Math.sign(dy) * halfHeight }
  const left = contact.x + shift.x - halfWidth
  const top = contact.y + shift.y - halfHeight
  if (viewport && release && (left < 0 || top < 0 ||
    left + source.width > viewport.width || top + source.height > viewport.height)) {
    return attackLanding(source, target)
  }
  return { x: contact.x + shift.x - home.x, y: contact.y + shift.y - home.y,
    contact, angle: Math.atan2(-dy, -dx) }
}

export function attackBackstep(source: CardBox, target: CardBox, release: Point, aim: Point, viewport?: Pick<CardBox, 'width' | 'height'>) {
  const landing = attackLanding(source, target, aim, viewport)
  const dx = source.left + source.width / 2 + landing.x - release.x
  const dy = source.top + source.height / 2 + landing.y - release.y
  const forward = dx * Math.cos(landing.angle) + dy * Math.sin(landing.angle)
  // An overlapping drop must pull clear of the contact before it can lunge in from the chosen side.
  const angle = forward >= 1 ? Math.atan2(dy, dx) : landing.angle
  const distance = 32 + Math.max(0, -forward)
  return { x: -Math.cos(angle) * distance, y: -Math.sin(angle) * distance }
}

export function attackApproach(from: Point, to: Point, eventId: number, contactAt: number, duration: number, angle: number, via?: Point, unitId?: string): Keyframe[] {
  // Match the attack silhouette to the entry choreography, never the damage clock.
  const entry = unitId && defaultEntryAnimations[unitId]
  const heavy = entry === 'earth'
  const floating = entry === 'glow' || entry === 'mist' || entry === 'portal'
  const agile = entry === 'eject' || entry === 'window' || entry === 'rappel'
  const at = contactAt / Math.max(1, duration)
  // Absorb a heavy landing, let light units rebound sooner. Never shift the
  // authoritative contact or the final pose used by the return animation.
  const hold = heavy ? .29 : agile ? .13 : .19
  const bounce = heavy ? 3 : agile ? 8 : floating ? 6 : 5
  const settled = [
    { offset: at + (1 - at) * hold, translate: `${to.x}px ${to.y}px`, rotate: '0deg', scale: '1', easing: 'ease-out' },
    { offset: at + (1 - at) * (hold + .23), translate: `${to.x - Math.cos(angle) * bounce}px ${to.y - Math.sin(angle) * bounce}px`,
      rotate: '0deg', scale: '1', easing: 'ease-out' },
    { offset: 1, translate: `${to.x}px ${to.y}px`, rotate: '0deg', scale: '1', easing: 'linear' },
  ]
  if (via) {
    // At t = .5 a quadratic curve weighs each endpoint .25 and the control point .5.
    const control = { x: 2 * via.x - (from.x + to.x) / 2, y: 2 * via.y - (from.y + to.y) / 2 }
    return [...[0, .17, .33, .50, .67, .83, 1].map(t => {
      const start = (1 - t) ** 2, middle = 2 * (1 - t) * t, end = t ** 2
      return { offset: at * t,
        translate: `${from.x * start + control.x * middle + to.x * end}px ${from.y * start + control.y * middle + to.y * end}px`,
        scale: String(1 + (floating ? .13 : heavy ? .035 : .06) * middle), rotate: '0deg', easing: 'linear' }
    }), ...settled]
  }
  const dx = to.x - from.x, dy = to.y - from.y
  const range = Math.hypot(dx, dy)
  const nx = range ? dx / range : 0, ny = range ? dy / range : -1
  const roll = (Math.imul(eventId, 2654435761) >>> 0) % 12
  const hook = range > 20 && !heavy && (agile || floating || roll < 7) ? (roll % 2 ? -1 : 1) * Math.min(39, 9 + .16 * range) : 0
  const towards = (offset: number, progress: number, curve: number, tilt: number, scale: number, easing: string) => ({
    offset,
    translate: `${from.x + dx * progress - ny * hook * curve}px ${from.y + dy * progress + nx * hook * curve}px`,
    rotate: `${tilt}deg`, scale: String(scale), easing,
  })
  const tilt = hook ? Math.sign(hook) * (agile ? 12 : floating ? 4 : 8) : nx * 4
  return [
    towards(0, 0, 0, 0, 1, 'ease-in'),
    towards(at * .31, heavy ? .075 : agile ? .22 : .135, .55, tilt * .75, floating ? 1.07 : 1.038, 'cubic-bezier(.36,.24,.68,.62)'),
    towards(at * .68, heavy ? .4 : agile ? .67 : .54, 1, tilt, heavy ? 1.035 : floating ? 1.09 : 1.06, 'cubic-bezier(.3,.28,.7,.76)'),
    towards(at, 1, 0, 0, 1, 'ease-out'),
    ...settled,
  ]
}

export function attackRecoilDuration(damage: number) {
  return (damage > 0 ? 256 + impactForDamage(damage).weight * 20 : 255) / .70
}

export function attackRecoil(damage: number, angle: number, layer: 'face' | 'shadow' = 'face'): Keyframe[] {
  const amplitude = [0.42, 0.70, 1][impactForDamage(damage).weight - 1]
  const distance = 13.5 * amplitude
  const lift = 24 * amplitude
  const tilt = 29 * amplitude
  const origin = `${50 + Math.cos(angle) * 25}% ${50 + Math.sin(angle) * 25}%`
  const pose = (offset: number, back: number, height: number, spring: number, heading: number, brightness: number, easing: string) => {
    const axis = angle + heading
    const x = Math.cos(angle) * distance * back
    const y = Math.sin(angle) * distance * back
    const z = lift * height
    // Move the existing printed shadow instead of filtering the entire
    // animated card or avatar through a second dynamic Gaussian blur.
    if (layer === 'shadow') return { offset, easing, translate: `${z * .14}px ${z / 3}px`, scale: String(1 + .003 * z) }
    return { offset, easing, transformOrigin: origin,
      transform: `perspective(310px) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) ` +
        `rotateX(${(Math.sin(axis) * tilt * spring).toFixed(2)}deg) rotateY(${(-Math.cos(axis) * tilt * spring).toFixed(2)}deg) ` +
        `rotateZ(${(spring * 4.8 * amplitude).toFixed(2)}deg)`,
      filter: `brightness(${brightness})`,
    }
  }
  return [pose(0, 0, 0, 0, 0, 1.15, 'cubic-bezier(.36,0,.24,1)'),
    pose(.19, 1, 1, 1, .30, 1.08, 'ease-in-out'),
    pose(.29, .72, .12, -.38, .74, 1.02, 'ease-in'),
    pose(.45, .49, .41, .32, 1.16, 1, 'ease-in-out'),
    pose(.59, .31, .06, -.18, 1.53, 1, 'ease-in'),
    pose(.72, .18, .18, .16, 1.88, 1, 'ease-in-out'),
    pose(.85, .08, .02, -.08, 2.13, 1, 'ease-out'),
    pose(1, 0, 0, 0, 0, 1, 'linear')]
}
