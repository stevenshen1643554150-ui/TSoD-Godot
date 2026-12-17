import type { CSSProperties } from 'react'
import './explosion-effect.css'

const debris = Array.from({ length: 22 }, (_, index) => {
  const angle = index * 2.39996
  const distance = .28 + index % 8 * .08
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, angle: angle + 'rad' }
})

const capPuffs = [[17, 47, 38], [28, 27, 38], [43, 16, 43], [58, 25, 45], [73, 42, 37],
  [42, 41, 46], [62, 53, 42], [31, 57, 34], [77, 61, 26], [13, 61, 30]]

export function ExplosionEffect({ large, mushroom = false, at, duration }: {
  large: boolean; mushroom?: boolean; at: { x: number; y: number; size: number }; duration: number
}) {
  return <div className="combat-explosion" data-explosion={mushroom ? 'mushroom' : large ? 'large' : 'small'} aria-hidden="true"
    style={{ left: at.x, top: at.y, '--blast-time': duration + 'ms',
      '--blast-size': at.size * (mushroom ? 3.15 : large ? 2.9 : 1.65) + 'px' } as CSSProperties}>
    <span className="blast-halo" />
    <span className="blast-ring" />
    {large && <span className="blast-ring blast-ring-outer" />}
    {mushroom ? <span className="mushroom-plume">
      <i className="mushroom-stem" /><i className="mushroom-base" />
      <span className="mushroom-cap">{capPuffs.map(([x, y, size], index) => <i key={index} style={{
        left: x + '%', top: y + '%', width: size + '%',
      }} />)}</span>
    </span> : <span className="blast-cloud"><i /><i /><i /><i /><i /></span>}
    <span className="blast-flash" />
    {debris.slice(0, large ? 22 : 12).map(({ x, y, angle }, index) => <i className="blast-debris" key={index} style={{
      '--debris-x': x, '--debris-y': y, '--debris-angle': angle, '--debris-length': (5 + index % 5 * (large ? 5 : 3)) + 'px',
    } as CSSProperties} />)}
  </div>
}
