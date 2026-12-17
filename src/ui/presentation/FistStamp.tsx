import type { CSSProperties } from 'react'
import './fist-stamp.css'

const fist = 'M32 97 25 78Q16 66 20 52l5-17q4-11 15-8l5 2q2-12 13-12 9 0 14 7 6-7 15-5 10 2 12 13 12-1 16 8 3 6 1 16l-4 22q-2 9-12 18l-3 15H36Z'
const folds = 'M45 29 40 51m32-27-4 24m31-16-3 20M29 69q7 8 20 7l19-2q8-2 7-11-1-8-10-8H48l-8 9m35-3 21 2m4 33-50 1m11-15q9 2 15-4'
const cracks = 'M24 49 16 42 13 31 5 26m16 53-11 5-6 12m34 14-7 8-2 9m66-18 8 7 2 11m9-39 10 7 5 10m-9-53 9-7 4-13M66 14l-2-8m19 108 4 7'

export function FistStamp({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  return <div className="fist-stamp" data-effect="fist-stamp" aria-hidden="true"
    style={{ left: at.x, top: at.y, '--fist-size': at.size * 1.65 + 'px', '--fist-life': duration + 'ms' } as CSSProperties}>
    <div className="fist-stamp-glow" />
    <svg viewBox="0 0 136 136" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="fist-stamp-indent">
        <path className="fist-stamp-cracks" d={cracks} />
        <path className="fist-stamp-outline" d={fist} />
        <path className="fist-stamp-folds" d={folds} />
      </g>
      <g className="fist-stamp-embers">
        <path d={cracks} />
        <path d={fist} />
      </g>
    </svg>
  </div>
}
