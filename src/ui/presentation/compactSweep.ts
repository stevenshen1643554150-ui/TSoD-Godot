import { sweepInk } from './streamPaint'
import type { StreamSweepStyle } from './visualEffects'

type Point = { x: number; y: number }

// One local pass, no blur filters, image reads or particle emitters.
// The outermost sparks and rim stay within 40 CSS pixels of the segment.
export function paintCompactSweep(c: CanvasRenderingContext2D, style: StreamSweepStyle,
  origin: Point, tip: Point, time: number, pressure: number) {
  const dx = tip.x - origin.x, dy = tip.y - origin.y
  const length = Math.hypot(dx, dy)
  if (length < 1 || pressure <= 0) return
  const fire = style === 'fire-sweep', water = style === 'water-sweep'
  const dark = style === 'dark-column', holy = style === 'holy-column'
  const ink = sweepInk[style]
  const core = fire || holy ? '#fff7b4' : dark ? '#251143' : '#f1ffff'
  const pulse = Math.sin(time * 16)
  c.save()
  c.translate(origin.x, origin.y)
  c.rotate(Math.atan2(dy, dx))
  c.scale(1, (.7 + pressure * .3) * Math.min(1, length / 55))
  c.globalAlpha = pressure
  const width = fire ? 22 : water || dark || holy ? 17 : 10
  const glow = c.createLinearGradient(0, -width, 0, width)
  glow.addColorStop(0, ink + '00')
  glow.addColorStop(.5, ink + 'dc')
  glow.addColorStop(1, ink + '00')
  c.fillStyle = glow
  c.beginPath()
  c.moveTo(-8, 0)
  c.lineTo(Math.min(length, 28), -width)
  c.lineTo(length, -width)
  c.lineTo(length, width)
  c.lineTo(Math.min(length, 28), width)
  c.fill()
  const nozzle = c.createRadialGradient(0,0,1,0,0,21)
  nozzle.addColorStop(0, core)
  nozzle.addColorStop(.4, ink + 'ca')
  nozzle.addColorStop(1, ink + '00')
  c.fillStyle = nozzle
  c.fillRect(-21, -21, 42, 42)
  if (fire || water || dark) {
    // Uneven tongues, curling crests and a counter-flowing dark core.
    const steps = Math.max(6, Math.min(60, Math.ceil(length / 8)))
    const phase = time * (dark ? -8 : water ? 8 : 13)
    for (let layer = 0; layer < 2; layer++) {
      c.beginPath()
      for (const sign of [1,-1]) {
        for (let i = 0; i <= steps; i++) {
          const u = sign === 1 ? i / steps : 1 - i / steps
          const a = u * length * (water ? .046 : .061) - phase
          const bend = Math.sin(a) * (water ? 4 : 2)
          const wave = Math.sin(a * 1.65 + sign * 2 + layer)
          const r = fire ? (3 + 11 * u) * (1 + wave * .42)
            : water ? 6 + wave * 2 + u * 3 : 7 + wave * 3
          c.lineTo(u * length, bend + sign * r * (layer ? .48 : 1) * Math.min(1, .32 + u * length / 28))
        }
      }
      c.closePath()
      c.fillStyle = layer ? core : fire ? '#ff6823' : water ? '#269eda' : ink
      c.fill()
    }
    c.fillStyle = fire ? '#ffcc51' : water ? '#c1faff' : '#ccacff'
    c.beginPath()
    for (let i = 0; i < 13; i++) {
      const u = (i * .382 + time * .65) % 1
      const x = u * length, y = (i % 2 ? 1 : -1) * (9 + u * 11 + 4 * Math.sin(i + phase))
      const trail = Math.min(x, (fire ? 37 : 18) * Math.sin(u * Math.PI))
      c.moveTo(x, y)
      c.quadraticCurveTo(x - trail * .25, y + 5, x - trail, y * .65)
      c.quadraticCurveTo(x - trail * .15, y - 3, x, y)
    }
    c.fill()
  } else {
    c.fillStyle = ink
    c.fillRect(0, -3, length, 6)
    c.fillStyle = core
    c.fillRect(0, -1.5, length, 3)
    for (const side of [-1,1]) {
      const y = side * (holy ? 10 : 6)
      const u = (time * 1.6 + (side > 0 ? .5 : 0)) % 1
      c.fillStyle = ink
      c.fillRect(0, y, length, 1)
      c.fillStyle = '#ffffff'
      c.fillRect(length * u, y - 1, Math.min(length * (1 - u), 64), 2)
    }
  }
  c.translate(length, 0)
  const flare = c.createRadialGradient(0,0,1,0,0,31)
  flare.addColorStop(0, core)
  flare.addColorStop(.35, ink + 'ce')
  flare.addColorStop(1, ink + '00')
  c.fillStyle = flare
  c.fillRect(-31,-31,62,62)
  c.fillStyle = core
  c.beginPath()
  const rays = holy ? 8 : dark ? 5 : fire || water ? 6 : 4
  for (let i = 0; i < rays * 2; i++) {
    const a = Math.PI * i / rays + (dark ? time * 2 : 0)
    const r = i % 2 ? 4 : (i % 4 ? 12 : 22) + pulse * 3
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  c.fill()
  c.restore()
}
