import type { CSSProperties, ReactNode } from 'react'
import './eject-replacement.css'

export const ejectionContactBeat = .50

export function EjectReplacement({ at, duration, seed, viewport, outgoing, incoming, entry, player = false }: {
  at: { x: number; y: number; width: number; height: number }; duration: number; seed: number
  viewport: { width: number; height: number }; outgoing?: ReactNode; incoming: ReactNode; entry?: ReactNode; player?: boolean
}) {
  const heading = ((Math.imul(seed + 47, 2654435761) >>> 0) % 360) * Math.PI / 180
  const dx = Math.cos(heading), dy = Math.sin(heading)
  const clearance = Math.hypot(at.width, at.height) + 32
  const ray = (x: number, y: number) => Math.min(
    (x < 0 ? at.x + clearance : viewport.width + clearance - at.x) / Math.abs(x),
    (y < 0 ? at.y + clearance : viewport.height + clearance - at.y) / Math.abs(y),
  )
  const start = ray(dx, dy), exit = ray(-dx, -dy)
  return <div className="replacement-eject" data-effect="replacement-eject" data-player={player || undefined} aria-hidden="true"
    style={{ left: at.x, top: at.y, width: at.width, height: at.height, '--eject-time': `${duration}ms`,
      '--eject-start-x': `${dx * start}px`, '--eject-start-y': `${dy * start}px`,
      '--eject-exit-x': `${-dx * exit}px`, '--eject-exit-y': `${-dy * exit}px`,
      '--eject-spin': `${dx > 0 ? -170 : 170}deg`, '--eject-entry': `${dx > 0 ? 13 : -13}deg`,
    } as CSSProperties}>
    {outgoing && <div className="replacement-eject-card replacement-eject-outgoing">{outgoing}</div>}
    <div className="replacement-eject-card replacement-eject-incoming">
      {entry ? <>
        <span className="replacement-eject-source">{entry}</span>
        <span className="replacement-eject-result">{incoming}</span>
      </> : incoming}
    </div>
    {outgoing && <span className="replacement-eject-impact" />}
  </div>
}
