import type { CSSProperties } from 'react'
import './alternating-arrows.css'

const arc = 'M70 17a41.5 41.5 0 0 1 3.5 76.6'
const tip = 'M77 83.5 64 96.5 82.5 97Z'

export function AlternatingArrows({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  return <svg viewBox="0 0 112 112" aria-hidden="true" className="alternating-arrows" data-effect="alternating-arrows"
    style={{ left: at.x, top: at.y, '--arrows-size': at.size * 1.98 + 'px',
      '--arrows-life': duration + 'ms' } as CSSProperties}>
    <g className="alternating-arrows-fade">
      <g className="alternating-arrows-rotor">
        <g className="alternating-arrow alternating-arrow-light">
          <path d={arc} className="alternating-arrow-outline" />
          <path d={arc} className="alternating-arrow-body" />
          <path d={tip} className="alternating-arrow-tip" />
        </g>
        <g className="alternating-arrow alternating-arrow-dark" transform="rotate(180 56 56)">
          <path d={arc} className="alternating-arrow-outline" />
          <path d={arc} className="alternating-arrow-body" />
          <path d={tip} className="alternating-arrow-tip" />
        </g>
      </g>
    </g>
  </svg>
}
