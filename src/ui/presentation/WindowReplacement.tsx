import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ReplacementLandingDust } from './EarthReplacement'
import { windowBreakBeat, windowImpactBeat } from './visualEffects'
import './window-replacement.css'

type Target = { x: number; y: number; width: number; height: number }
type Viewport = { width: number; height: number }
const apexBeat = .34
const apexSpeed = .18

function jumpProgress(time: number, apex: number) {
  if (time === 1) return 1
  if (time < apexBeat) {
    const phase = time / apexBeat
    const slow = apexSpeed * apexBeat * phase
    return slow + (apex - apexSpeed * apexBeat) * (1 - (1 - phase) ** 2.65)
  }
  const phase = (time - apexBeat) / (1 - apexBeat)
  const slow = apexSpeed * (1 - apexBeat)
  const fall = phase ** 2 * (3 - phase) / 2
  return apex + slow * phase + (1 - apex - slow) * fall
}

export function windowJumpPath(at: Target, viewport: Viewport): Keyframe[] {
  const horizontal = viewport.width - at.x + at.width * .18
  const headroom = Math.max(34, at.y - at.height * .58)
  const rise = Math.min(60, headroom * .27)
  const arc = Math.min(157, headroom * .72)
  const apex = (4 * arc - rise) / (8 * arc)
  const poses = [[0, -26], [apex - .16, -38], [apex - .07, -22], [apex, 0],
    [apex + .09, 21], [apex + .25, 30], [1, 12]]
  const samples = [apexBeat, ...Array.from({ length: 41 }, (_, index) => index / 40)]
    .sort((a, b) => a - b)
  return samples.map(time => {
    const progress = jumpProgress(time, apex)
    const next = poses.findIndex(([end]) => end >= progress)
    const [startTime, startAngle] = poses[Math.max(0, next - 1)]
    const [endTime, endAngle] = poses[next]
    const fraction = endTime === startTime ? 0 : (progress - startTime) / (endTime - startTime)
    const angle = startAngle + (endAngle - startAngle) * fraction
    const x = horizontal * (1 - progress)
    const y = -rise * (1 - progress) - 4 * arc * progress * (1 - progress)
    return { offset: time, transform: `translate(${x}px, ${y}px) rotate(${angle}deg)` }
  })
}

export function WindowReplacement({ at, viewport, duration, outgoing, incoming }: {
  at: Target; viewport: Viewport; duration: number; outgoing?: ReactNode; incoming?: ReactNode
}) {
  const flight = useRef<HTMLDivElement>(null)
  const { x, y, width, height } = at
  const breakAt = duration * windowBreakBeat
  const landAt = duration * windowImpactBeat
  useLayoutEffect(() => {
    const path = windowJumpPath({ x, y, width, height }, viewport)
    const motion = flight.current?.animate(path, { duration: landAt - breakAt, delay: breakAt, easing: 'linear', fill: 'both' })
    return () => motion?.cancel()
  }, [x, y, width, height, viewport.width, viewport.height, landAt, breakAt])

  const burstX = viewport.width - Math.max(11, width * .15)
  const burstY = y - Math.min(60, Math.max(34, y - height * .58) * .27)
  return <div className="replacement-window" data-effect="replacement-window" aria-hidden="true"
    style={{ '--window-time': duration + 'ms', '--window-break-at': breakAt + 'ms',
      '--earth-hit-at': landAt + 'ms', '--earth-hit-tail': duration - landAt + 'ms',
    } as CSSProperties}>
    <div className="replacement-window-glass" style={{ left: burstX, top: burstY }}>
      {Array.from({ length: 27 }, (_, index) => {
        const angle = index * 2.39996
        const reach = 25 + index * 37 % Math.max(60, Math.round(width * 2.25))
        const scatter = Math.min(reach, viewport.width * .28)
        const landingY = Math.min(viewport.height - burstY - 13, 30 + index * 47 % 135)
        return <i className="replacement-window-shard" key={index} style={{
          '--glass-size': 4 + index * 7 % 15 + 'px',
          '--glass-dx': (-scatter + Math.cos(angle) * 11) + 'px',
          '--glass-dy': landingY + 'px',
          '--glass-peak': Math.sin(angle) * 57 - 28 + 'px',
          '--glass-spin': (index % 2 ? -1 : 1) * (75 + index * 43 % 245) + 'deg',
          '--glass-lag': duration * (index % 5) * .004 + 'ms',
          '--glass-settle': duration * (.29 + index % 7 * .036) + 'ms',
        } as CSSProperties} />
      })}
    </div>
    <div className="replacement-window-anchor" style={{ left: x, top: y, width, height }}>
      {outgoing && <span className="replacement-window-card replacement-window-old">{outgoing}</span>}
      <div className="replacement-window-flight" ref={flight}>
        <span className="replacement-window-card replacement-window-new">{incoming}</span>
      </div>
      <ReplacementLandingDust width={Math.max(50, width)} duration={duration} impact={windowImpactBeat} />
    </div>
  </div>
}
