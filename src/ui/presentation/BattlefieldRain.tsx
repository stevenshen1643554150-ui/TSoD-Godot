import type { CSSProperties } from 'react'
import { battleVisualBudget } from './visualBudget'
import './battlefield-rain.css'

type Rain = 'hail' | 'arrows' | 'swords'

const counts: Record<Rain, number> = { hail: 78, arrows: 54, swords: 26 }
const seeds = Array.from({ length: counts.hail }, (_, index) => {
  const fraction = (step: number) => ((index + 1) * step) % 1
  return { phase: fraction(.618034), lane: fraction(.754878), size: fraction(.569840), pace: fraction(.438447) }
})

export function BattlefieldRain({ kind, width, height, speedFactor, half, left = 0, top = 0 }: {
  kind: Rain; width: number; height: number; speedFactor: number; half: boolean; left?: number; top?: number
}) {
  const density = (battleVisualBudget().compact ? .58 : 1) * (half ? .64 : 1)
  const count = Math.ceil(counts[kind] * density)
  const acrossScreen = !half && kind !== 'swords'
  const swordScale = Math.max(72, (half ? height : height / 2) * .82)
  const above = acrossScreen ? top + 50 : Math.max(100, swordScale)
  const throughFall = acrossScreen ? Math.max(top + height, window.innerHeight) + 145 : height + above + 12
  return <div className="battlefield-rain" data-rain={kind} style={acrossScreen ? { left, top, width, height, right: 'auto', bottom: 'auto' } : undefined}>
    {seeds.slice(0, count).map((seed, index) => {
      const flake = kind === 'hail' && index % 3 === 0
      const ground = kind !== 'swords' && !flake && index % 3 === 1
      const tilt = kind === 'swords' ? 4 + seed.size * 11 : kind === 'arrows' ? 27 + seed.size * 8 : 13 + seed.size * 13
      const landingX = width * (.065 + seed.lane * .87)
      const landingY = height * (index % 2 ? .46 + seed.pace * .09 : .92 + seed.pace * .068)
      const fall = ground ? above + landingY : throughFall
      const drift = Math.tan(tilt * Math.PI / 180) * fall
      const time = (acrossScreen ? flake ? 1100 + seed.pace * 700 : 605 + seed.pace * 360 : 525 + seed.pace * 420) * speedFactor
      const size = kind === 'swords' ? swordScale * (.43 + seed.size * .42) : kind === 'arrows' ? 34 + seed.size * 28
        : flake ? 2 + seed.size * 3 : 12 + seed.size * 16
      const x = ground ? landingX - drift : acrossScreen ? landingX - drift * (above + height * .48) / fall
        : (width + drift) * seed.lane - drift
      return <span key={index} data-flake={flake || undefined} data-ground={ground || undefined} style={{
        left: x, top: -above,
        '--rain-fall': fall + 'px', '--rain-drift': drift + 'px', '--rain-tilt': -tilt + 'deg',
        '--rain-time': time + 'ms', '--rain-delay': -time * seed.phase + 'ms',
        '--rain-size': size + 'px', '--rain-alpha': acrossScreen ? .48 + seed.pace * .48 : .22 + seed.pace * .54,
      } as CSSProperties}><i /></span>
    })}
  </div>
}

export function HolySwordLanding({ at, duration }: { at: { x: number; y: number; size: number; height?: number }; duration: number }) {
  return <div className="holy-sword-landing" aria-hidden="true" style={{
    left: at.x, top: at.y, '--sword-time': duration + 'ms',
    '--sword-size': Math.max(64, at.height ?? at.size * 1.4) + 'px',
  } as CSSProperties}>
    <span className="holy-sword-ring" />
    <span className="holy-sword-sprite"><i /></span>
  </div>
}
