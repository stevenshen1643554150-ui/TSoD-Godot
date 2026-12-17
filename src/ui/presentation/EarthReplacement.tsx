import type { CSSProperties, ReactNode } from 'react'
import { earthReplacementMs } from './visualEffects'
import './earth-replacement.css'

const climbMs = 500
const pauseMs = 600
const windupMs = 85
const dashMs = 100
export const earthDashBeat = (climbMs + pauseMs + windupMs) / earthReplacementMs
export const earthImpactBeat = (climbMs + pauseMs + windupMs + dashMs) / earthReplacementMs
const revealEdges = [
  [[0, 97], [15, 93], [31, 99], [54, 92], [71, 98], [85, 94], [100, 97]],
  [[0, 96], [17, 100], [29, 94], [55, 99], [68, 92], [81, 99], [100, 95]],
  [[0, 98], [13, 93], [34, 100], [47, 95], [68, 100], [86, 93], [100, 97]],
  [[0, 96], [15, 99], [29, 93], [49, 100], [72, 94], [83, 99], [100, 98]],
  [[0, 98], [9, 93], [28, 100], [48, 94], [67, 99], [82, 94], [100, 96]],
  [[0, 97], [17, 100], [33, 95], [47, 100], [62, 93], [81, 98], [100, 97]],
]
const clips = Object.fromEntries(revealEdges.map((edge, frame) => [
  `--earth-edge-${frame}`, `polygon(0 0, 100% 0, ${[...edge].reverse().map(([x, y]) => `${x}% ${y}%`).join(', ')})`,
]))

export function EarthReplacement({ at, from, duration, outgoing, incoming, entry, player = false }: {
  at: { x: number; y: number; width: number; height: number }; from: { x: number; y: number }; duration: number
  outgoing?: ReactNode; incoming: ReactNode; entry?: ReactNode; player?: boolean
}) {
  const width = Math.max(50, at.width)
  const speed = duration / earthReplacementMs
  const reveal = climbMs * speed
  const dx = at.x - from.x, dy = at.y - from.y
  const distance = Math.hypot(dx, dy)
  const heading = distance >= 1 ? Math.atan2(dy, dx) : -Math.PI / 2
  const directionX = Math.cos(heading), directionY = Math.sin(heading)
  const backstep = Math.max(9, Math.min(16, width * .10))
  const trail = Math.min(width * .36, distance * .20 + backstep)
  return <div className="replacement-earth" data-effect="replacement-earth" data-player={player || undefined} aria-hidden="true"
    style={{ left: at.x, top: at.y, width: at.width, height: at.height, '--earth-time': `${duration}ms`,
      '--earth-reveal': `${reveal}ms`, '--earth-hit-at': `${earthImpactBeat * duration}ms`,
      '--earth-windup-at': `${(climbMs + pauseMs) * speed}ms`, '--earth-windup-time': `${windupMs * speed}ms`,
      '--earth-dash-at': `${earthDashBeat * duration}ms`, '--earth-dash-time': `${dashMs * speed}ms`,
      '--earth-hit-tail': `${(1 - earthImpactBeat) * duration}ms`,
      '--earth-start-x': `${-dx}px`, '--earth-start-y': `${-dy}px`, '--earth-heading': `${heading}rad`,
      '--earth-loaded-x': `${-dx - directionX * backstep}px`, '--earth-loaded-y': `${-dy - directionY * backstep}px`,
      ...clips,
    } as CSSProperties}>
    {outgoing && <span className="replacement-earth-old">{outgoing}</span>}
    <div className="replacement-earth-path">
      {[1, .52].map((length, index) => <span className="replacement-earth-trail" key={length} style={{
        '--earth-trail-x': `${-directionX * trail * length}px`, '--earth-trail-y': `${-directionY * trail * length}px`,
        '--earth-trail-stretch': 1.18 + length * .35, '--earth-trail-opacity': index ? .29 : .14,
      } as CSSProperties}>{entry ?? incoming}</span>)}
      <div className="replacement-earth-crust"><div className="replacement-earth-card">
        {entry && <span className="replacement-earth-source">{entry}</span>}
        <span className={entry ? 'replacement-earth-result' : undefined}>{incoming}</span>
      </div></div>
    </div>
    <div className="replacement-earth-seam">
      {revealEdges.map((edge, frame) => edge.map(([x], index) => {
        const n = frame * edge.length + index
        return <i className="earth-cloud earth-seam-cloud" key={n} style={{ left: `${x}%`,
          '--dust-flip': index < 3 ? -1 : 1,
          '--dust-delay': `${frame * reveal / revealEdges.length}ms`,
          '--dust-x': `${(index - 3) * width * (.09 + n % 3 * .025)}px`,
          '--dust-y': `${-width * (.16 + n % 5 * .05)}px`, '--dust-sway': `${n % 2 ? -27 : 26}deg`,
          '--dust-size': `${width * (.31 + n % 5 * .053)}px`,
        } as CSSProperties} />
      }))}
    </div>
    <ReplacementLandingDust width={width} duration={duration} impact={earthImpactBeat} />
  </div>
}

export function ReplacementLandingDust({ width, duration, impact }: { width: number; duration: number; impact: number }) {
  return <>
    <i className="earth-impact-ring" />
    {Array.from({ length: 12 }, (_, index) => {
      const direction = index % 2 ? -1 : 1
      const distance = width * (.48 + index % 5 * .18)
      return <i className="earth-cloud earth-landing-cloud" key={index} style={{
        '--dust-flip': direction,
        '--dust-lag': `${index % 4 * 13 * duration * (1 - impact) / 520}ms`,
        '--dust-x': `${direction * distance}px`, '--dust-y': `${width * (.06 - index % 6 * .074)}px`,
        '--dust-sway': `${direction * (12 - index % 3 * 16)}deg`, '--dust-size': `${width * (.51 + index % 5 * .08)}px`,
      } as CSSProperties} />
    })}
    {Array.from({ length: 16 }, (_, index) => {
      const direction = index * 2.39996
      const distance = width * (.65 + index % 6 * .20)
      return <i className="earth-landing-chip" key={index} style={{
        '--dust-x': `${Math.cos(direction) * distance}px`, '--dust-y': `${Math.sin(direction) * distance * .17}px`,
        '--dust-peak': `${-width * (.15 + index % 5 * .085)}px`,
        '--dust-size': `${2.5 + index % 5 * 1.2}px`, '--dust-sway': `${(index % 2 ? -1 : 1) * (90 + index * 16)}deg`,
      } as CSSProperties} />
    })}
  </>
}

