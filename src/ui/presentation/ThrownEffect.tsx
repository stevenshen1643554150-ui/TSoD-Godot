import { ImpactFragments } from './ImpactFragments'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { projectileContact, projectileEffectMs, type ThrownStyle } from './visualEffects'
import './thrown-effect.css'

type Point = { x: number; y: number }

const tracerLanes = [-1, -.6, .39, .87, .12, -.87, .63, -.32, 0]

export function RapidBurst({ at, from, duration }: { at: Point & { size: number }; from?: Point; duration: number }) {
  const source = from && Math.hypot(at.x - from.x, at.y - from.y) > 18 ? from : { x: at.x - 100, y: at.y + 38 }
  const dx = at.x - source.x, dy = at.y - source.y
  const distance = Math.hypot(dx, dy)
  const nx = -dy / distance, ny = dx / distance
  const spread = Math.max(12, Math.min(37, at.size * .37))
  return <div className="rapid-burst" data-effect="rapid-burst" aria-hidden="true">
    {tracerLanes.map((lane, index) => {
      const offset = spread * lane
      const tx = dx + offset * nx, ty = dy + offset * ny
      return <i className="rapid-tracer" key={lane} style={{
        left: source.x, top: source.y, rotate: Math.atan2(ty, tx) + 'rad',
        '--tracer-range': Math.hypot(tx, ty) + 'px',
        '--tracer-length': Math.min(40, 16 + distance * .044) * (1 - Math.abs(lane) * .27) + 'px',
        '--tracer-duration': duration * (.25 + index % 3 * .013) + 'ms',
        '--tracer-delay': duration * (Math.floor(index / 3) * .044 + index % 3 * .012) + 'ms',
      } as CSSProperties} />
    })}
    <span className="rapid-impact" style={{ left: at.x, top: at.y, '--rapid-time': duration + 'ms' } as CSSProperties} />
  </div>
}

// Positions in the six-cell strip produced by tools/bakeThrows.mjs.
export const projectileCells: Record<ThrownStyle, number> = {
  'throw-egg': 0, 'throw-cake': 1, 'throw-beer': 2,
  'throw-slipper': 3, 'throw-hammer': 4, 'throw-dirt-bomb': 5,
}

export function ThrownObject({ style }: { style: ThrownStyle }) {
  return <span className="thrown-object" style={{ backgroundPositionX: projectileCells[style] * 20 + '%' }} />
}

// Elevation, angular travel and lateral bend (important for vertical shots).
const trajectory = {
  'throw-dirt-bomb': [.86, 260, .32], 'throw-egg': [1.12, 326, .47],
  'throw-cake': [1.22, 38, .44], 'throw-beer': [.82, 417, -.42],
  'throw-hammer': [.58, 304, .28], 'throw-slipper': [.76, 528, -.73],
}

export function ThrownEffect({ style, at, from, duration, character }: {
  style: ThrownStyle; at: Point & { size: number }; from?: Point; duration: number; character: boolean
}) {
  const shadow = useRef<HTMLSpanElement>(null)
  const flight = useRef<HTMLSpanElement>(null)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const flightTime = reduced ? 0 : duration * projectileContact
  const after = duration - flightTime
  const scale = duration / projectileEffectMs
  const dx = (from?.x ?? at.x - 100) - at.x
  const dy = (from?.y ?? at.y - 20) - at.y
  const size = Math.max(30, Math.min(78, at.size * .74))
  const [arc, roll, sway] = trajectory[style]
  const direction = dx > 0 ? -1 : 1
  const lift = Math.min(125, Math.max(30, Math.hypot(dx, dy) * .24)) * arc
  const cake = style === 'throw-cake'
  const chips = style === 'throw-hammer' || style === 'throw-slipper'
  useLayoutEffect(() => {
    if (!flight.current || !flightTime) return
    const cast: Keyframe[] = []
    const frames = Array.from({ length: 33 }, (_, index) => {
      const t = index / 32
      const peak = 4 * t * (1 - t)
      const x = dx * (1 - t) + direction * lift * sway * peak
      const ground = dy * (1-t)
      const y = ground - lift * peak
      const curl = Math.sin(t*Math.PI*2)*peak
      const bank = (cake ? 12 : chips ? 49 : 31)*curl
      cast.push({
        offset:t, opacity:index===32?0:.62-.42*peak,
        transform:`translate(${x+lift*peak*.14}px,${ground+size*.22}px) scale(${.77+.63*peak},${.32+.25*peak})`
      })
      return {
        offset: t, opacity: index === 32 ? 0 : 1,
        transform: `translate(${x}px,${y}px) perspective(480px) rotateY(${bank}deg) rotate(${direction * (t * roll - 20)}deg) scale(${.86 + .14 * t + peak * .28})`,
      }
    })
    const animation = flight.current.animate(frames, { id: 'throw-flight', duration: flightTime, fill: 'both' })
    const shade = shadow.current?.animate(cast,{duration:flightTime,fill:"both"})
    return () => {animation.cancel();shade?.cancel()}
  }, [dx, dy, flightTime, lift, roll, sway, direction, cake, chips, size])
  return <div className="thrown-effect" data-effect={style} aria-hidden="true" style={{
    left: at.x, top: at.y, '--throw-size': size + 'px',
    '--throw-flight': flightTime + 'ms', '--throw-after': after + 'ms',
    '--crater-life': Math.min(after, 730 * scale) + 'ms',
  } as CSSProperties}>
    <ImpactFragments kind={style} size={size} duration={duration} contact={projectileContact} />
    {flightTime > 0 && <span className="cast-shadow" ref={shadow} />}
    {flightTime > 0 && <span className="thrown-flight" ref={flight}><ThrownObject style={style} /></span>}
    {style === 'throw-dirt-bomb' ? <>
      {character && <span className="thrown-crater"><i /><i /><i /></span>}
      <span className="thrown-burst" />
    </> : chips ? <>
      <span className="thrown-blunt-ring" />
      {style === 'throw-slipper' && !reduced && <span className="thrown-rebound" style={{
        '--arrival-angle': direction * (roll - 20) + 'deg',
        '--spin-direction': direction,
      } as CSSProperties}><ThrownObject style={style} /></span>}
    </> : <span className="thrown-splat">
      {cake ? <i className="thrown-cream" /> : <i className="thrown-splat-white" />}
      {style === 'throw-egg' && <i className="thrown-splat-center" />}
      {Array.from({ length: cake ? 5 : 8 }, (_, index) => <i className="thrown-crumb" key={index} style={{
        '--crumb-x': Math.cos(index * 2.4) * (.42 + index * .07),
        '--crumb-y': Math.sin(index * 2.4) * (.58 + index * .05),
        '--crumb-tilt': index * 49 + 'deg',
      } as CSSProperties} />)}
    </span>}
  </div>
}
