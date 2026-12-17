import type { CSSProperties, ReactNode } from 'react'
import './portal-visual.css'

export const portalSettleBeat = .87

export function PortalVisual({ at, duration, incoming, outgoing, card, replacement = false }: {
  at: { x: number; y: number; size: number }; duration: number
  incoming?: ReactNode; outgoing?: ReactNode; card?: { width: number; height: number }; replacement?: boolean
}) {
  const width = card?.width ?? at.size
  const height = card?.height ?? at.size * 1.24
  const size = 1.3 * Math.max(108, at.size * 1.55, incoming ? Math.hypot(width, height) * .81 : 0)
  return <div className="portal-scene" data-effect={replacement ? 'portal-replacement' : 'portal'} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--portal-time': `${duration}ms`, '--portal-size': `${size}px`,
      '--portal-card-width': `${width}px`, '--portal-card-height': `${height}px`,
      '--portal-rise': `${incoming ? -height * .27 : 0}px` } as CSSProperties}>
    {outgoing && <div className="portal-unit portal-outgoing">{outgoing}</div>}
    <div className="portal aperture">
      <div className="portal-depth"><i /><b /></div>
      <div className="portal-current" />
      <svg className="portal-rim" viewBox="0 0 160 160" fill="none">
        <circle cx="80" cy="80" r="68" stroke="#b474fa" strokeWidth="1" opacity=".55" />
        <circle cx="80" cy="80" r="75" stroke="#b198ff" strokeWidth="1" strokeDasharray="1 6 19 8 2 11" opacity=".65" />
        <path d="M14 77A66 66 0 0 1 124 31M145 73A66 66 0 0 1 69 145M32 119A62 62 0 0 1 20 85"
          stroke="#d5b6ff" strokeWidth="2.3" strokeLinecap="round" />
        <path d="M29 36A67 67 0 0 1 112 21M133 120A67 67 0 0 1 36 130" stroke="#f1deff" strokeWidth=".9" />
      </svg>
      {Array.from({ length: 10 }, (_, index) => <span className="portal-mote" key={index} style={{
        '--mote-angle': `${index * 36 + index % 3 * 7}deg`,
        '--mote-size': `${1.2 + index % 3 * .7}px`, opacity: .46 + index % 3 * .23,
      } as CSSProperties} />)}
    </div>
    {incoming && <div className="portal-unit portal-incoming">{incoming}</div>}
  </div>
}
