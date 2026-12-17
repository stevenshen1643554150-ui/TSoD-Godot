import type { CSSProperties } from 'react'
import type { DriftStyle, ThrownStyle } from './visualEffects'
import './impact-fragments.css'

// Two alternating materials, distance, gravity and drag. Lifetime is bounded by the cue.
const debris = {
  'throw-dirt-bomb': ['#ffb431','#876052',1.45,.95,.7],
  'throw-beer': ['#88d293','#efb539',1.32,1.42,.84],
  'throw-hammer': ['#ffad38','#f5e4ad',1.54,.56,.58],
  'throw-egg': ['#ffac1d','#fff3dc',1.02,1.58,.82],
  'throw-cake': ['#fff6de','#e44760',1.14,1.25,.78],
  'throw-slipper': ['#ffd9a1','#ff9098',1.08,.38,.55],
  'fang-bite': ['#ff5563','#ffc7a6',.81,.36,.78],
  'drift-heart': ['#ff72a1','#fff1d2',.92,-.68,.98],
  'drift-soul': ['#68def7','#cdfffa',.79,-.96,.98],
} as const

export function ImpactFragments({ kind, size, duration, contact }: {
  kind: ThrownStyle | DriftStyle | 'fang-bite'; size: number; duration: number; contact: number
}) {
  // Godot extracts static SVGs in Node. These DOM particles are browser-only.
  if (typeof document === 'undefined') return null
  const [a,b,reach,gravity,life] = debris[kind]
  const count = document.documentElement.dataset.particles === 'false' || document.documentElement.dataset.graphicsQuality === 'smooth' ? 6 : 14
  return <span className="impact-fragments" data-material={kind} style={{
    '--fall': gravity * size + 'px', '--start': duration * contact + 'ms',
  } as CSSProperties}>
    {Array.from({ length: count }, (_, i) => {
      const angle = 2.4 * i + .33
      const radius = size * reach * (.54 + (i * 13 % 11) * .046)
      return <i key={i} style={{
        '--ink': i % 2 ? a : b, '--spin': (i % 2 ? -1 : 1) * (110 + 19 * i) + 'deg',
        '--x': Math.cos(angle) * radius + 'px', '--y': Math.sin(angle) * radius * (kind === 'fang-bite' ? .28 : .81) + 'px',
        '--life': duration * (1 - contact) * life * (1 - i % 5 * .087) + 'ms',
        fontSize: Math.max(3, size * (.052 + i % 4 * .018)),
      } as CSSProperties}/>
    })}
  </span>
}
