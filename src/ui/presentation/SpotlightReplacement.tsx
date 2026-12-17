import type { CSSProperties, ReactNode } from 'react'
import { spotlightIntensity, spotlightTiming } from './visualEffects'
import './spotlight-replacement.css'

type Point = { x: number; y: number }

export function SpotlightReplacement({ at, home, viewport, duration, flashBeats, outgoing, incoming }: {
  at: Point & { width: number; height: number }
  home?: Point
  viewport: { width: number; height: number }
  duration: number
  flashBeats: readonly number[]
  outgoing?: ReactNode
  incoming?: ReactNode
}) {
  const awayX = (home?.x ?? at.x) - at.x
  const awayY = (home?.y ?? viewport.height) - at.y
  const distance = Math.hypot(awayX, awayY)
  const dx = distance > 1 ? awayX / distance : 0
  const dy = distance > 1 ? awayY / distance : 1
  const outX = dx > 0 ? (viewport.width - at.x) / dx : dx < 0 ? -at.x / dx : Infinity
  const outY = dy > 0 ? (viewport.height - at.y) / dy : dy < 0 ? -at.y / dy : Infinity
  const travel = Math.min(outX, outY) + at.height
  const waiting = Math.max(0, Math.min(at.width * 1.26, viewport.width - at.x - at.width * .56))
  const waitY = waiting >= at.width * 1.22 ? 0
    : (at.y < viewport.height / 2 ? 1 : -1) * at.height * 1.18
  const flashDuration = duration * spotlightTiming.flash
  const columns = 5
  const flashRowHeight = 100 / Math.max(1, Math.ceil(flashBeats.length / columns))
  const stride = flashBeats.length % 7 === 0 ? 11 : 7
  return <div className="replacement-spotlight" data-effect="replacement-spotlight" aria-hidden="true"
    style={{ '--spot-time': duration + 'ms', '--spot-fade-at': duration * spotlightTiming.settle + 'ms',
      '--spot-fade-time': duration * (1 - spotlightTiming.settle) + 'ms' } as CSSProperties}>
    <span className="replacement-stage-ambience" />
    {flashBeats.map((beat, index) => {
      // Distribute the successive flashes across the screen, with one per cell.
      const cell = index * stride % flashBeats.length
      const peakAt = duration * beat
      const span = Math.min(flashDuration, (duration - peakAt) / .84)
      return <i className="replacement-stage-flash" key={beat} style={{
        left: (cell % columns + .21 + index * 13 % 47 / 100) * (100 / columns) + '%',
        top: (Math.floor(cell / columns) + .21 + index * 17 % 49 / 100) * flashRowHeight + '%',
        '--flash-size': Math.min(66, Math.max(30, viewport.width * .043)) * (.68 + (index * 13 % 7) * .095) + 'px',
        '--flash-turn': (index * 23 % 45 - 22) + 'deg',
        '--flash-delay': peakAt - span * .16 + 'ms',
        '--flash-duration': span + 'ms',
        '--flash-peak': spotlightIntensity(beat) * .9,
      } as CSSProperties} />
    })}
    <div className="replacement-stage-position" style={{
      left: at.x, top: at.y, width: at.width, height: at.height,
      '--spot-start': viewport.width - at.x + at.width + 'px',
      '--spot-wait': waiting + 'px',
      '--spot-wait-y': waitY + 'px',
      '--spot-exit-x': dx * travel + 'px', '--spot-exit-y': dy * travel + 'px',
      '--spot-arrival-time': duration * spotlightTiming.arrive + 'ms',
      '--spot-departure-at': duration * spotlightTiming.exitStart + 'ms',
      '--spot-departure-time': duration * (spotlightTiming.exitEnd - spotlightTiming.exitStart) + 'ms',
      '--spot-resume-at': duration * spotlightTiming.resume + 'ms',
      '--spot-finish-time': duration * (spotlightTiming.settle - spotlightTiming.resume) + 'ms',
    } as CSSProperties}>
      {outgoing && <span className="replacement-stage-card replacement-stage-old">{outgoing}</span>}
      <div className="replacement-stage-path">
        <span className="replacement-stage-beam" />
        <span className="replacement-stage-pool" />
        <span className="replacement-stage-card replacement-stage-new">{incoming}</span>
      </div>
    </div>
  </div>
}
