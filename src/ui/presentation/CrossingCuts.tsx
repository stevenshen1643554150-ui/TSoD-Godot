import { useId, type CSSProperties } from 'react'
import './crossing-cuts.css'

// Each pass travels for 20% and fades linearly for 40% of the cue.
const secondStart = .4
export const flourishBeats = [.1, secondStart + .1] as const

const drop = 'M100 185C96 147 76 74 78 46C80 7 119 9 122 44C125 72 106 133 100 185Z'
const chips = [[-53,-22,1], [41,-36,.85], [-31,20,.62], [56,9,.55], [-23,-42,.6], [34,24,1], [-65,5,.43], [18,-49,.42]]

export function CrossingCuts({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  const id = useId()
  return <svg viewBox="0 0 200 200" aria-hidden="true" className="crossing-cuts" data-effect="rising-cross-cuts"
    style={{ left: at.x, top: at.y, width: Math.min(320, at.size * 2.2),
      '--pass-time': duration * (1 - secondStart) + 'ms' } as CSSProperties}>
    <defs>
      <radialGradient id={id} cx=".43" cy=".2" r=".78">
        <stop stopColor="#f4f3ef"/><stop offset=".23" stopColor="#c9c8c6"/>
        <stop offset=".54" stopColor="#838487" stopOpacity=".84"/>
        <stop offset="1" stopColor="#505054" stopOpacity=".18"/>
      </radialGradient>
      <radialGradient id={id+'dust'}>
        <stop stopColor="#f4f2eb" stopOpacity=".92"/><stop offset=".5" stopColor="#c0beba" stopOpacity=".56"/>
        <stop offset="1" stopColor="#a19e99" stopOpacity="0"/>
      </radialGradient>
      <filter id={id+'soft'} x="-50%" y="-30%" width="200%" height="160%">
        <feGaussianBlur stdDeviation="2.6"/>
      </filter>
    </defs>
    {/* 7 → 1, then 5 → 11. Keep the dust at the impact point as the stroke travels on. */}
    {[30, -30].map((angle, i) => <g key={angle} transform={`rotate(${angle} 100 100)`}
      style={{ '--pass-delay': (i ? secondStart * duration : 0) + 'ms' } as CSSProperties}>
      <g className="blunt-wake">
        <g filter={`url(#${id}soft)`}>
          <path d={drop} fill="#27282c" opacity=".72" transform="translate(2 5)"/>
          <path d={drop} fill={`url(#${id})`}/>
          <path d="M84 56Q81 24 103 23Q87 30 88 64L97 131Z" fill="#fffffa" opacity=".74"/>
          <path d="M118 39Q122 54 106 125L111 73Z" fill="#56575b" opacity=".66"/>
        </g>
      </g>
      <g className="blunt-contact">
        <path d="M99 100l-16-8-4-10-19-9m23 19-17 3-9-5m44 11 15-14 10 1 11-13m-33 28 20 4 5 9 16 6m-50-20-9 10 1 7-14 9"
          fill="none" stroke="#262528" strokeWidth="1.25" opacity=".78"/>
        <g fill={`url(#${id}dust)`}>
          <ellipse cx="97" cy="99" rx="43" ry="23"/>
          <ellipse cx="71" cy="88" rx="27" ry="16"/>
          <ellipse cx="130" cy="96" rx="29" ry="21"/>
          <ellipse cx="115" cy="80" rx="18" ry="18"/>
        </g>
      </g>
      {chips.map(([x,y,s], n) => <g key={n} transform={`translate(100 100) scale(${s})`}>
        <g className="blunt-chip" style={{ '--dx': x/s + 'px', '--dy': y/s + 'px' } as CSSProperties}>
          <path fill="#686768" d="M-4-1L0-4 4-2 2 3-2 2Z"/>
          <path fill="#d7d4ce" d="M-4-1L0-4 4-2 0 0Z"/>
          <circle cx="7" cy="3" r="1.2" fill="#e1dfdb"/>
        </g>
      </g>)}
    </g>)}
  </svg>
}
