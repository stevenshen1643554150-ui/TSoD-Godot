import type { CSSProperties } from 'react'
import './crimson-cut.css'

const edge = 'M15 135C66 114 121 63 225 17 157 55 96 128 15 135Z'
const ridge = 'M16 135C89 109 137 57 225 17'

export function CrimsonCut({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  return <svg viewBox="0 0 240 152" aria-hidden="true" className="crimson-cut" data-effect="crimson-cut"
    style={{ left: at.x, top: at.y, '--crimson-cut-width': at.size * 3.15 + 'px',
      '--crimson-cut-life': duration + 'ms' } as CSSProperties}>
    <g className="crimson-cut-trail">
      <path d={edge} className="crimson-cut-halo" />
      <path d={edge} className="crimson-cut-edge" />
      <path d={ridge} className="crimson-cut-core" />
    </g>
  </svg>
}
