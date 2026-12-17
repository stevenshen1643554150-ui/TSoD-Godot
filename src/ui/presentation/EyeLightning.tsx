import type { CSSProperties } from 'react'
import './eye-lightning.css'

const main = 'M97 -4 88 17 102 30 80 50 89 58 76 74 85 81 65 98 82 110 75 119 95 132 86 143 100 171'
const crossing = 'M116 0 113 20 123 31 109 55 124 64 105 85 110 95 91 113 105 122 95 132 105 147 100 171'
const forks = 'M80 50 53 58 57 70 28 82 31 91 4 101 M76 74 52 93 55 111 42 122 48 129 29 147 M82 110 111 101 121 79 143 75 152 58 177 51 M95 132 121 126 134 114 155 116 171 99 196 94'
const filaments = 'M52 93 35 108 17 109 10 123 M121 79 121 65 142 47 140 38 M134 114 132 104 146 99 M53 58 42 46 27 42 25 37'
const ground = 'M100 171 76 161 66 166 48 159 32 166 16 160 M100 171 115 162 131 166 149 155 176 158 M100 171 85 179 78 192 53 191 33 203 M100 171 116 185 134 184 144 194 182 190'

export function EyeLightning({ severe, at, duration }: {
  severe: boolean
  at: { x: number; y: number; size: number }
  duration: number
}) {
  return <div className="eye-lightning" data-effect={severe ? 'execution-lightning' : 'judgement-lightning'} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--eye-lightning-width': at.size * (severe ? 3.45 : 1.85) + 'px',
      '--eye-lightning-life': duration + 'ms' } as CSSProperties}>
    <div className="eye-lightning-flare" />
    <svg viewBox="0 0 200 220" className="eye-lightning-sky" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="eye-lightning-bolt">
        <path className="eye-lightning-halo" d={main} />
        {severe && <path className="eye-lightning-halo eye-lightning-second" d={crossing} />}
        <path className="eye-lightning-forks" d={forks} />
        {severe && <path className="eye-lightning-filaments" d={filaments} />}
        <path className="eye-lightning-edge" d={main} />
        <path className="eye-lightning-core" d={main} />
        {severe && <path className="eye-lightning-core eye-lightning-second" d={crossing} />}
      </g>
      <g className="eye-lightning-aftermath">
        <ellipse className="eye-lightning-ring" cx="100" cy="174" rx="63" ry="15" />
        {severe && <ellipse className="eye-lightning-ring eye-lightning-second" cx="100" cy="174" rx="77" ry="21" />}
        <path className="eye-lightning-ground" d={ground} />
        <path className="eye-lightning-sparks" d={severe
          ? 'M31 151 25 146 M50 155 44 148 M65 142 62 136 M74 156 71 148 M110 154 112 146 M134 153 138 146 M148 141 153 134 M161 153 171 146 M61 182 55 184 M127 180 130 186'
          : 'M62 158 57 153 M77 153 72 147 M110 156 112 151 M132 157 137 151 M83 180 79 184 M120 180 126 184'} />
      </g>
    </svg>
  </div>
}
