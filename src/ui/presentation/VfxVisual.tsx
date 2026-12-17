import { ElementField } from './ElementField'
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { isDuelPlayerId } from '../../engine/events'
import { currentGraphicsQuality } from '../../data/graphicsQuality'
import { isDriftEffect, isStreamSweep, isThrownEffect, sweepFadeMs, type AreaEffect, type AreaFrame, type StreamSweepStyle, type VisualEffect } from './visualEffects'
import { StreamSweep } from './StreamSweep'
import { CombatArt, usesCombatArt } from './CombatArt'
import { HealingEffect, WaterSplash } from './HealingEffects'
import { ExplosionEffect } from './ExplosionEffect'
import { SignatureEffect } from './SignatureEffects'
import { ImpactEffect } from './ImpactEffects'
import { ElementEffect } from './ElementEffects'
import { EyeLightning } from './EyeLightning'
import { CrossingCuts } from './CrossingCuts'
import { FistStamp } from './FistStamp'
import { CrimsonCut } from './CrimsonCut'
import { AlternatingArrows } from './AlternatingArrows'
import { EquipmentHandoff } from './EquipmentHandoff'
import { isSkillRayEffect, UtilityEffect } from './UtilityEffects'
import { BattlefieldRain, HolySwordLanding } from './BattlefieldRain'
import { RapidBurst, ThrownEffect } from './ThrownEffect'
import { DriftingEffect } from './DriftingEffect'
import { DaggerDraw } from './DaggerDraw'
import { PortalVisual } from './PortalVisual'
import { FangBite } from './FangBite'
import { ImpactLight, lightColor } from './ImpactLight'

const paths: Partial<Record<VisualEffect, ReactNode>> = {
  claw: <>
    <g className="combat-claw-mark"><path d="M8 72Q14 49 75 9 44 38 34 57L12 80Z" fill="#da4434"/><path d="M10 76Q32 42 75 9" stroke="#fff1cf" strokeWidth="2.4"/></g>
    <g className="combat-claw-mark"><path d="M21 88Q28 59 88 16 62 47 46 72L25 96Z" fill="#ff644a"/><path d="M24 91Q44 56 88 16" stroke="#fff1cf" strokeWidth="2.7"/></g>
    <g className="combat-claw-mark"><path d="M44 93Q51 65 98 29 77 55 67 77L47 100Z" fill="#da4434"/><path d="M46 96Q65 63 98 29" stroke="#fff1cf" strokeWidth="2.2"/></g>
  </>,
  slash: <g className="combat-blade-cut">
    <path d="M4 84Q32 32 98 14 65 38 45 62 19 84 4 84Z" fill="#fa802f" opacity=".53" stroke="none" />
    <path d="M98 14Q61 29 34 60 16 78 4 84 25 79 45 65 70 41 98 14Z" fill="#ffdc9b" stroke="none" />
    <path d="M98 14Q54 37 28 68L4 84" stroke="#fffdf4" strokeWidth="2.7" />
    <path d="M9 92Q37 82 66 54" stroke="#ffa75d" strokeWidth="1.5" opacity=".7" />
  </g>,
  sword: <>
    <g className="combat-sword-cut-right">
      <path d="M98 4C75 29 41 67 2 96c21-24 50-66 96-92Z" fill="currentColor" stroke="none"/>
      <path d="M94 8 5 94" stroke="#ffffff" strokeWidth="2.4"/>
      <path d="M88 10C63 25 37 56 22 75" stroke="#89adff" strokeWidth="1.2" opacity=".8"/>
    </g>
    <g className="combat-sword-cut-left">
      <path d="M2 4c39 29 73 67 96 92C52 70 23 28 2 4Z" fill="currentColor" stroke="none"/>
      <path d="m6 8 89 86" stroke="#ffffff" strokeWidth="2.4"/>
      <path d="M12 10c25 15 51 46 66 65" stroke="#89adff" strokeWidth="1.2" opacity=".8"/>
    </g>
  </>,
  hammer: <>
    <g className="combat-hammer-hit"><ellipse cx="70" cy="66" rx="24" ry="12" stroke="#ffd59a" strokeWidth="2.5" />
      <path d="m61 54-6-9m18 7 4-11m9 16 11-6M49 65l-10 2m48 13 8 6" stroke="#fff0c4" strokeWidth="2.8" /></g>
    <g className="combat-hammer-swing">
      <path d="M18 86 55 47l9 8-38 39z" fill="#815337" stroke="#e1b48d" strokeWidth="2" />
      <path d="m14 83 13 13 6-6-13-13z" fill="#3c333d" stroke="#b9c9e6" strokeWidth="2" />
      <path d="m44 33 18-19 27 23-19 23Z" fill="#a3bdd6" stroke="#f0f6ff" strokeWidth="2" />
      <path d="m44 33 26 27-9 8-26-26z" fill="#475974" stroke="#cbd7e6" strokeWidth="2" />
      <path d="m62 14 8-5 27 22-8 6Z" fill="#e0effe" stroke="#f9f6ec" strokeWidth="2" />
      <path d="m56 31 15 13m-4-21 15 14" stroke="#d5edf8" strokeWidth="1.3" />
    </g>
  </>,
  'sniper-scan': <><circle cx="50" cy="50" r="28"/><circle cx="50" cy="50" r="7"/><path d="M50 7v22m0 42v22M7 50h22m42 0h22"/></>,
  'sniper-shot': <><circle cx="50" cy="50" r="30" strokeDasharray="12 6"/><path d="M50 7v28m0 30v28M7 50h28m30 0h28M41 41l18 18m0-18L41 59"/></>,
  'quake-fissure': <>
    <ellipse cx="50" cy="61" rx="44" ry="20" strokeWidth="2" className="quake-shock-front"/>
    <ellipse cx="50" cy="61" rx="36" ry="14" strokeWidth="2" opacity=".58" className="quake-shock-front"/>
    <path d="M3 63l20-6 11 4 11-13 10 10 14-11 28 5-25 3-17 17-10-12-12 9-10-6Z" fill="#2e1a26" stroke="none"/>
    <path d="m4 63 19-6 13 6 9-15 11 13 13-14 27 5M31 61l-8 15-12 5m44-18 9 19 14-4m-9-31 7-12 17-4" strokeWidth="3"/>
  </>,
  steal: <><path d="M13 41h71L69 24m15 17L69 57M87 66H16l15-15M16 66l15 17"/><path d="m41 24 9-11 9 11-9 11Z" fill="currentColor"/></>,
  mark: <><path d="m50 6 27 43-27 45-27-45Z"/><path d="m50 23 16 26-16 27-16-27Z" fill="currentColor"/></>,
  'buff-gold': <path d="m50 4 8 34 34 12-34 11-8 35-8-35L8 50l34-12Z" fill="currentColor"/>,
  'buff-up': <BoostGlyph />,
  'debuff-black': <><path d="M13 50q37-46 74 0-37 46-74 0Z" fill="#151018"/><path d="m50 21 8 29-8 29-8-29Z" fill="currentColor"/></>,
  'debuff-down': <g transform="rotate(180 50 50)"><BoostGlyph /></g>,
  mute: <><rect x="40" y="14" width="20" height="48" rx="9"/><path d="M31 46v7a19 19 0 0 0 38 0v-7M50 72v13m-13 0h26M16 16l69 70" strokeWidth="7"/></>,
  'block-break': <><path d="M46 11q-12 7-28 9v33q6 18 22 28l8-20-9-11 13-18Z" fill="#547fa3"/><path d="M56 8q12 9 29 12v33q-7 22-29 36l-8-6 10-24-9-10 14-20Z" fill="#78a4ba"/></>,
  wake: <><path d="M7 70h86M23 69a27 27 0 0 1 54 0M50 17v15m-36 5 10 8m62-8-10 8M24 84h52"/><path d="m44 57 6-8 6 8" /></>,
  enter: <><path d="M14 33q36-23 72 0v42q-36 24-72 0Z"/><path d="m36 53 15-15 15 15H55v20h-8V53Z" fill="currentColor"/></>,
  leave: <><path d="M20 80V18h39v62m-52 0h67M42 49h53m-16-17 16 17-16 17"/></>,
  unstun: <><path d="M31 71q-17-22 0-38 23-24 47 1 15 17-2 32-14 13-25 0-9-13 3-23"/><path d="m13 73 10 11m55-7 12 9M10 26l14 5m61-15-10 10"/></>,
}

function BoostGlyph() {
  return <g strokeWidth="1.5">
    <path d="M50 10 84 54 50 38 16 54Z" fill="currentColor" fillOpacity=".42"/>
    <path d="M50 10 50 38 16 54Z" fill="#fff" fillOpacity=".8"/>
    <path d="M23 66 50 49 77 66 50 58Z" fill="currentColor"/>
    <path d="M50 58 54 70 50 88 46 70Z" fill="#fff"/>
  </g>
}

function Glyph({ effect }: { effect: VisualEffect }) {
  const glyph = paths[effect]
  return glyph && <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4"
    strokeLinecap="round" strokeLinejoin="round" className="combat-vfx-glyph">{glyph}</svg>
}
type Point = { x: number; y: number }
type VisualPoint = Point & { size: number; width?: number; height?: number }

export function areaDockOrigin(box: Pick<DOMRect, 'left' | 'top'>, dock?: DOMRect) {
  return dock ? { x: dock.left + dock.width * .52, y: dock.top + 35 }
    : { x: box.left + 24, y: box.top + 26 }
}

export function effectTargetPoint(box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2,
    width: box.width, height: box.height, size: Math.max(42, Math.min(134, box.width * .86)) }
}

export function sniperWaypoints(points: readonly Point[]): Point[] {
  let previous = points[0]
  return points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return point
    const dx = previous.x - point.x, dy = previous.y - point.y
    const length = Math.hypot(dx, dy)
    const side = index % 2 ? 1 : -1
    previous = length > 1 ? { x: point.x + (dx * 44 - dy * side * 14) / length,
      y: point.y + (dy * 44 + dx * side * 14) / length } : { x: point.x + side * 46, y: point.y }
    return previous
  })
}

export function RoamingSight({ points, duration }: { points: readonly Point[]; duration: number }) {
  const marker = useRef<HTMLDivElement>(null)
  const last = points[points.length - 1]
  useLayoutEffect(() => {
    if (!marker.current || points.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const keyframe = (point: Point, offset: number) => ({
      transform: `translate(${point.x}px, ${point.y}px)`, offset, easing: 'cubic-bezier(.38,.05,.35,1)',
    })
    const waypoints = sniperWaypoints(points)
    const animation = marker.current.animate([
      ...waypoints.flatMap((point, index) => {
        const offset = .78 * index / (waypoints.length - 1)
        return index > 0 && index < waypoints.length - 1 ? [keyframe(point, offset), keyframe(point, offset + .025)] : [keyframe(point, offset)]
      }),
      keyframe(last, 1),
    ], { duration, fill: 'both' })
    return () => animation.cancel()
  }, [points, duration, last])
  return <div ref={marker} className="combat-roaming-sight" data-effect="sniper-scan" data-waypoints={points.length}
    style={{ transform: `translate(${last.x}px, ${last.y}px)`, '--sight-life': duration + 'ms' } as CSSProperties} aria-hidden="true">
    <div className="combat-roaming-reticle"><Glyph effect="sniper-scan" /></div>
  </div>
}

const projectile = new Set<VisualEffect>(['laser', 'sniper-shot', 'steal'])
const colors: Partial<Record<VisualEffect, string>> = {
  claw: '#ff9279', slash: '#fff3d6', sword: '#d5ecff', arrow: '#c7e8f5', hammer: '#ffcf82',
  laser: '#8eecff', 'sniper-scan': '#a6ffb7', 'sniper-shot': '#ffe283',
  'quake-fissure': '#ffce8f',
  steal: '#ffb1f2', mark: '#ffc0ff', 'buff-gold': '#ffdc7b', 'buff-up': '#a5ffb0', 'debuff-black': '#b18deb',
  'debuff-down': '#ffb399', mute: '#a1c7ee', 'block-break': '#99e7ff', keen: '#ff8e90',
  wake: '#ffdc8e', enter: '#a4f3ff', leave: '#c2b9f3', unstun: '#b9f8ff',
  fire: '#ff9b64', ice: '#abeaff', poison: '#9eea6b', lightning: '#ffe283',
  'water-sweep': '#73ebff', 'heal-green': '#9eea6b', 'heal-gold': '#ffe1a0',
}

type TargetProps = {
  effect: VisualEffect; at: VisualPoint; from?: Point; duration: number; area?: AreaEffect; character?: boolean;
}

export function TargetEffect(props: TargetProps) {
  const { effect, at, duration, area } = props
  if (usesCombatArt(effect)
    && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.animate === 'function') {
    return <CombatArt {...props} />
  }
  const art = <TargetArtwork {...props} />
  if (effect === 'sniper-scan' || effect === 'rising-cross-cuts' || currentGraphicsQuality() === 'smooth') return art
  return <>{art}<ImpactLight effect={effect} x={at.x} y={at.y} size={at.size} area={!!area} duration={duration}/></>
}

function TargetArtwork({ effect, at, from, duration, area, character = false }: TargetProps) {
  if (effect === 'taunt') return <ElementEffect effect={effect} at={at} duration={duration} />
  if (effect === 'fang-bite') return <FangBite at={at} duration={duration} />
  if (isThrownEffect(effect)) return <ThrownEffect style={effect} at={at} from={from} duration={duration} character={character} />
  if (isDriftEffect(effect)) return <DriftingEffect style={effect} at={at} from={from} duration={duration} />
  if (effect === 'rising-cross-cuts') return <CrossingCuts at={at} duration={duration} />
  if (currentGraphicsQuality() === 'smooth') {
    const dx = at.x - (from?.x ?? at.x)
    const dy = at.y - (from?.y ?? at.y)
    const length = Math.hypot(dx, dy)
    return <div className="compact-target-effect" data-effect={effect} style={{
      left: at.x, top: at.y, '--compact-fx-ink': colors[effect] ?? lightColor(effect),
      '--compact-fx-size': at.size + 'px', '--compact-fx-time': duration + 'ms',
    } as CSSProperties}>
      {!area && (projectile.has(effect) || effect === 'arrow') && length > 16 && <i style={{
        left: -dx, top: -dy, width: length, rotate: Math.atan2(dy, dx) + 'rad',
      }} />}
      <span>{paths[effect] ? <Glyph effect={effect} /> : null}</span>
    </div>
  }
  if (effect === 'portal') return <PortalVisual at={at} duration={duration} />
  if (effect === 'rapid-burst') return <RapidBurst at={at} from={from} duration={duration} />
  if (effect === 'dagger-draw') return <DaggerDraw at={at} from={from} duration={duration} />
  if (effect === 'sword' && area?.endsWith('-swords')) return <HolySwordLanding at={at} duration={duration} />
  if (effect === 'heal-green' || effect === 'heal-gold') return <HealingEffect gold={effect === 'heal-gold'} at={at} duration={duration} />
  if (effect === 'water-sweep') return <WaterSplash at={at} duration={duration} />
  if (effect === 'blast' || effect === 'large-blast' || effect === 'mushroom-blast') return <ExplosionEffect
    large={effect !== 'blast'} mushroom={effect === 'mushroom-blast'} at={at} duration={duration} />
  if (effect === 'crystal-ball' || effect === 'curse' || effect === 'repair' || isSkillRayEffect(effect)) {
    return <UtilityEffect effect={effect} at={at} duration={duration} />
  }
  if (effect === 'alternating-arrows') return <AlternatingArrows at={at} duration={duration} />
  if (effect === 'sword-handoff' || effect === 'shield-handoff') return <EquipmentHandoff effect={effect}
    at={at} from={from} duration={duration} />
  if (effect === 'crimson-cut') return <CrimsonCut at={at} duration={duration} />
  if (effect === 'fist-stamp') return <FistStamp at={at} duration={duration} />
  if (effect === 'judgement-lightning' || effect === 'execution-lightning') {
    return <EyeLightning severe={effect === 'execution-lightning'} at={at} duration={duration} />
  }
  if (effect === 'cunning' || effect === 'frenzy' || effect === 'meteor') return <SignatureEffect
    effect={effect} at={at} duration={duration} area={!!area} />
  if (effect === 'tough' || effect === 'heavy' || effect === 'sweep' || effect === 'chain' || effect === 'gold-chain' ||
    effect === 'rune-chain') return <ImpactEffect
    effect={effect} at={at} from={from} duration={duration} />
  if (effect === 'fire' || effect === 'ice' || effect === 'poison' || effect === 'lightning' || effect === 'cloak') {
    return <ElementEffect effect={effect} at={at} from={from} duration={duration} area={!!area} />
  }
  if (effect === 'sniper-scan') return <RoamingSight points={from ? [from, at] : [at]} duration={duration} />
  const rainApproach = effect === 'arrow' && area === 'full-arrows' ? Math.max(130, at.size * 1.8) : 0
  const dx = rainApproach ? rainApproach * .6 : from ? at.x - from.x : 0
  const dy = rainApproach || (from ? at.y - from.y : 0)
  const length = Math.hypot(dx, dy)
  if (effect === 'arrow' || effect === 'keen') return <div className="combat-arrow-impact" data-effect={effect} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--arrow-time': duration + 'ms', '--arrow-size': at.size + 'px',
      '--arrow-range': (length > 16 ? length : Math.max(80, at.size * 1.25)) + 'px',
      '--arrow-angle': length > 16 ? Math.atan2(dy, dx) + 'rad' : '-35deg' } as CSSProperties}>
    {effect === 'keen' && <svg className="combat-arrow-heart" viewBox="0 0 100 100">
      <path pathLength="1" d="M50 85C38 75 11 56 11 34a21 21 0 0 1 39-11 21 21 0 0 1 39 11c0 22-27 41-39 51Z" />
    </svg>}
    <svg className="combat-arrow-spark" viewBox="0 0 64 64"><path d="m32 9 0 14m0 18v14M9 32h14m18 0h14M15 15l11 11m12 12 11 11m0-34L38 26M26 38 15 49" /></svg>
    <span className="combat-arrow-bearing"><svg className="combat-arrow-shaft" viewBox="0 0 108 22">
      <path className="combat-arrow-trail" d="M0 11h31" />
      <path d="M25 11h67" stroke="#70462c" strokeWidth="5" />
      <path d="M25 10h66" stroke="#efc98d" strokeWidth="1.5" />
      <path d="M36 11 27 3 16 2l6 9-6 9 11-1z" fill="#a6c4e0" stroke="#e5f6ff" strokeWidth="1" />
      <path d="M85 4 107 11 85 18l4-7z" fill="#b7d2e7" stroke="#f6fbff" strokeWidth="1.4" />
    </svg></span>
  </div>
  const path = length > 16 && projectile.has(effect)
  return <div className="combat-vfx" data-effect={effect} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--vfx-size': at.size + 'px', '--vfx-life': duration + 'ms',
      '--vfx-ink': colors[effect] ?? '#e2ecff' } as CSSProperties}>
    {path && <span className="combat-vfx-vector" style={{ left: -dx, top: -dy, width: length, '--vfx-angle': Math.atan2(dy, dx) + 'rad' } as CSSProperties} />}
    <div className="combat-vfx-core"><Glyph effect={effect} /></div>
    <div className="combat-vfx-motes">{Array.from({ length: 6 }, (_, i) =>
      <i key={i} style={{ '--mote-turn': i * 60 + 'deg', '--mote-speed': (.24 + (i % 3) * .1), '--mote-departure': (.4 + i * .08) } as CSSProperties} />)}</div>
  </div>
}

const areaColors: Record<Exclude<AreaEffect, StreamSweepStyle>, string> = {
  'laser-sweep': '#73ebff', 'meteor-shower': '#fdac73', 'half-meteor': '#fdac73', armageddon: '#ff7a9f',
  'field-fire': '#ff9b64', 'half-fire': '#ff9b64', 'full-poison': '#9eea6b', 'half-poison': '#9eea6b',
  'full-ice': '#abeaff', 'half-ice': '#abeaff', 'full-quake': '#f7c47f', 'half-quake': '#f7c47f',
  'full-hail': '#b7eaff', 'half-hail': '#b7eaff', 'full-arrows': '#f8e3ab', 'half-arrows': '#f8e3ab',
  'full-swords': '#fff0b8', 'half-swords': '#fff0b8',
}

export function areaImpact(style: AreaEffect): VisualEffect {
  if (style === 'laser-sweep' || style.startsWith('laser-column-') || style === 'holy-column' || style === 'dark-column') return 'laser'
  if (style === 'water-sweep') return 'water-sweep'
  if (style === 'meteor-shower' || style === 'half-meteor') return 'meteor'
  if (style === 'armageddon' || style.endsWith('-swords')) return 'sword'
  if (style === 'fire-sweep' || style.endsWith('-fire')) return 'fire'
  if (style.endsWith('-poison')) return 'poison'
  if (style.endsWith('-ice') || style.endsWith('-hail')) return 'ice'
  if (style.endsWith('-arrows')) return 'arrow'
  return 'quake-fissure'
}
export const areaHasTargetEffect = (style: AreaEffect) => !isStreamSweep(style) || style === 'water-sweep'

const scatter = [11, 59, 26, 81, 42, 92, 5, 73, 50, 35, 65, 19]

// Fixed fracture paths keep the fault lines anchored between successive impacts.
const faults = Array.from({ length: 11 }, (_, i) => {
  const angle = i * 2.4
  let path = 'M500 240'
  for (let j = 1; j <= 17; j++) {
    const bend = 0.39 * Math.sin(i * 35 + j * 13.8) / Math.sqrt(j)
    const x = Math.round(500 + 42 * j * Math.cos(angle + bend))
    const y = Math.round(240 + 21 * j * Math.sin(angle + bend))
    path += 'L' + x + ' ' + y
    if (j % 4 === 2) {
      const sign = j % 8 === 2 ? 1 : -1
      path += 'l' + (21 * sign) + ' -14 -3 -12 15 -7M' + x + ' ' + y
    }
  }
  return path
}).join(' ')

function QuakeField() {
  return <svg className="combat-area-weather" viewBox="0 0 1000 480" preserveAspectRatio="none" fill="none">
    <path d={faults} stroke="#25161d" strokeWidth="5" strokeLinejoin="bevel" opacity=".66" />
    <path d={faults} stroke="#eb7136" strokeWidth="2" strokeLinejoin="bevel" />
    <path d={faults} stroke="#fff2b0" strokeWidth=".85" strokeLinejoin="bevel" />
  </svg>
}

// The damage cue lands immediately. Only the residual light travels between hits.
export function laserTurn(previous: number, next: number) {
  const delta = previous - next
  return Math.atan2(Math.sin(delta), Math.cos(delta))
}

function RotaryLaser({ origin, impact, compact }: { origin: Point; impact?: Point; compact: boolean }) {
  const previous = useRef<number | undefined>(undefined)
  const trail = useRef<HTMLElement>(null)
  const dx = impact ? impact.x - origin.x : 0
  const dy = impact ? impact.y - origin.y : 0
  const distance = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx)
  useLayoutEffect(() => {
    const last = previous.current
    previous.current = distance > 1 ? angle : undefined
    const node = trail.current
    if (!node || last === undefined || last === angle) return
    node.style.setProperty('--turn', laserTurn(last, angle) + 'rad')
    node.hidden = false
  }, [angle, distance])
  return <div className="combat-area-emitter" style={{ left: origin.x, top: origin.y }}>
    {distance > 1 && <div className="laser-axis" style={{ width: distance, rotate: angle + 'rad' }}>
      {!compact && <i key={angle} ref={trail} hidden className="laser-trail"><b /><b /><b /></i>}
      <i className="combat-area-laser-line" />
      <i className="laser-contact" key={angle + ':' + distance} />
    </div>}
    {!compact && <i className="laser-iris" />}
  </div>
}

export function AreaEffectVisual({ area, box, origin, viewer, impact, heroImpact, teamHalf = false, speedFactor = 1, duration = 0, fromUnit = false }: {
  area: AreaFrame; box: { left: number; top: number; width: number; height: number }
  origin: Point; viewer: AreaFrame['owner']; impact?: Point; heroImpact?: DOMRect; teamHalf?: boolean; speedFactor?: number; duration?: number
  fromUnit?: boolean
}) {
  if (isStreamSweep(area.style)) return <div className="combat-area-scene" data-area={area.style}
    data-stream-sweep=""
    data-area-phase={area.phase} data-area-id={area.id} style={{ '--area-fade-time': sweepFadeMs * speedFactor + 'ms' } as CSSProperties}
    aria-hidden="true"><StreamSweep style={area.style} origin={origin} impact={impact} phase={area.phase} duration={duration}
      speedFactor={speedFactor} deferToTarget={fromUnit} /></div>
  const half = !teamHalf && area.style.startsWith('half-')
  const upper = half && (isDuelPlayerId(area.target) ? area.target !== viewer
    : impact ? impact.y < box.top + box.height / 2 : area.owner === viewer)
  const x = box.left
  const y = box.top + (half && !upper ? box.height / 2 : 0)
  const laser = area.style === 'laser-sweep'
  const rain = area.style.endsWith('-swords') ? 'swords' : area.style.endsWith('-hail') ? 'hail' : area.style.endsWith('-arrows') ? 'arrows' : undefined
  const falling = area.style === 'meteor-shower' || area.style === 'half-meteor' || area.style === 'armageddon'

  const height = half ? box.height / 2 : box.height
  const smooth = currentGraphicsQuality() === 'smooth'
  const drifting = /-(fire|ice|poison|quake)$/.test(area.style)
  return <div className="combat-area-scene" data-area={area.style} data-area-phase={area.phase} data-area-id={area.id}
    data-compact-area={smooth || undefined}
    style={{ '--area-ink': areaColors[area.style], '--area-speed-factor': speedFactor,
      '--area-fade-time': sweepFadeMs * speedFactor + 'ms' } as CSSProperties} aria-hidden="true">
    <div className="combat-area-field" style={{ left: x, top: y, width: box.width, height }}>
      {!smooth && (area.style.endsWith('-quake') ? <QuakeField /> : <div className="combat-area-weather" />)}
      {!smooth && (drifting || area.style.includes('meteor')) && <ElementField key={area.id} effect={area.style} width={box.width} height={height}
        speed={speedFactor} paused={area.phase==='paused'}/>}
      {!smooth && drifting && <div className="field-drift">{scatter.map((point, i) =>
        <i key={point} style={{ left: point + '%', top: (point * 7 % 80 + 10) + '%',
          '--drift-size': 3 + i % 5 + 'px', '--drift-time': (1.1 + (i % 4) * .32) * speedFactor + 's',
          animationDelay: -point * .036 * speedFactor + 's' } as CSSProperties}/>)}</div>}
      {!smooth && rain && (half || rain === 'swords') && <BattlefieldRain kind={rain} width={box.width} height={height} speedFactor={speedFactor} half={half} />}
      {!smooth && falling && <div className="combat-area-fall">{scatter.map((point, i) =>
        <i key={i} style={{ '--fall-x': point + '%', '--fall-y': ((point * 5) % 89) + '%', '--fall-delay': i * -.12 + 's',
          '--fall-speed': (.68 + (i % 5) * .17) + 's' } as CSSProperties} />)}</div>}
    </div>
    {!smooth && !half && (rain === 'hail' || rain === 'arrows') && <div className="battlefield-rain-screen">
      <BattlefieldRain kind={rain} left={x} top={y} width={box.width} height={height} speedFactor={speedFactor} half={half} />
    </div>}
    {heroImpact && <div className="combat-area-field combat-area-hero" data-area-hero={area.target}
      style={{ left: heroImpact.left - 7, top: heroImpact.top - 7, width: heroImpact.width + 14, height: heroImpact.height + 14 }}>
      {!smooth && <div className="combat-area-weather" />}
    </div>}
    {laser && <RotaryLaser origin={origin} impact={impact} compact={smooth} />}
  </div>
}
