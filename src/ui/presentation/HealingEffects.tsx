import type { CSSProperties } from 'react'
import './healing-effects.css'

type Point = { x: number; y: number; size: number }
const petals = [15, 73, 32, 90, 43, 61, 22, 83, 55, 8, 69, 37, 96, 46, 28, 79]
const droplets = Array.from({ length: 13 }, (_, index) => {
  const angle = index * 2.4
  const reach = 20 + index % 5 * 9
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach - 11 }
})

export function HealingEffect({ gold, at, duration }: { gold: boolean; at: Point; duration: number }) {
  return <div className="combat-healing" data-healing={gold ? 'gold' : 'green'} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--heal-size': at.size + 'px', '--heal-time': duration + 'ms' } as CSSProperties}>
    <span className="heal-bloom" />
    <span className="heal-circle" /><span className="heal-circle heal-circle-late" />
    <span className="heal-curtain"><i /><i /><i /></span>
    <span className="heal-emblem" />
    {petals.map((left, index) => <i className="heal-petal" key={left} style={{
      '--petal-x': left + '%', '--petal-y': (52 + index % 4 * 13) + '%', '--petal-delay': index * .018,
      '--petal-drift': (index % 2 ? -1 : 1) * (4 + index % 5 * 4) + 'px', '--petal-size': (2 + index % 4) + 'px',
    } as CSSProperties} />)}
  </div>
}

export function WaterSplash({ at, duration }: { at: Point; duration: number }) {
  return <div className="combat-water-splash" aria-hidden="true"
    style={{ left: at.x, top: at.y, '--splash-size': at.size + 'px', '--splash-time': duration + 'ms' } as CSSProperties}>
    <span />
    {droplets.map(({ x, y }, index) => <i key={index}
      style={{ '--drop-x': x + 'px', '--drop-y': y + 'px', '--drop-size': 2 + index % 4 + 'px' } as CSSProperties} />)}
  </div>
}
