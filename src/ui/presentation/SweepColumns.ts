import type { StreamSweepStyle } from './visualEffects'

type Point = { x: number; y: number }
export type JetPoint = Point & { nx: number; ny: number; fraction: number }

export const straightColumns = {
  'laser-column-red': '#ff646f',
  'laser-column-blue': '#73ebff',
  'laser-column-green': '#66f7a0',
  'holy-column': '#ffda82',
} as const satisfies Partial<Record<StreamSweepStyle, string>>
type StraightColumn = keyof typeof straightColumns
export const isStraightColumn = (style: StreamSweepStyle): style is StraightColumn => Object.hasOwn(straightColumns, style)

function glow(ctx: CanvasRenderingContext2D, point: Point, size: number, ink: string) {
  const aura = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, size)
  aura.addColorStop(0, '#fffefa')
  aura.addColorStop(.24, ink + 'ba')
  aura.addColorStop(1, ink + '00')
  ctx.fillStyle = aura
  ctx.fillRect(point.x - size, point.y - size, size * 2, size * 2)
}

export function paintStraightColumn(ctx: CanvasRenderingContext2D, style: StraightColumn, origin: Point, tip: Point,
  time: number, pressure: number, charging: boolean) {
  const ink = straightColumns[style]
  const holy = style === 'holy-column'
  const dx = tip.x - origin.x, dy = tip.y - origin.y
  const distance = Math.hypot(dx, dy)
  const width = holy ? 39 + Math.sin(time * 10) * 1.5 : 12
  ctx.save()
  ctx.globalAlpha = pressure
  ctx.translate(origin.x, origin.y)
  ctx.rotate(Math.atan2(dy, dx))
  if (distance > 2) {
    const fill = ctx.createLinearGradient(0, -width * 2, 0, width * 2)
    fill.addColorStop(0, ink + '00')
    fill.addColorStop(.34, ink + '79')
    fill.addColorStop(.5, holy ? '#fff4b7ed' : '#f5ffff')
    fill.addColorStop(.66, ink + '79')
    fill.addColorStop(1, ink + '00')
    ctx.fillStyle = fill
    ctx.fillRect(0, -width * 2, distance, width * 4)
    ctx.fillStyle = holy ? '#fffbe3b8' : '#f3ffff'
    ctx.fillRect(0, -width * .26, distance, width * .52)
    if (holy) {
      ctx.fillStyle = '#fff2b094'
      for (let i = 0; i < 10; i++) {
        const x = ((time * 1.65 + i * .618) % 1) * distance
        const y = Math.sin(i * 2.4) * width * .88
        ctx.fillRect(x, y, 4 + i % 4 * 3, 1.2)
      }
    }
  }
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = pressure
  glow(ctx, origin, holy ? 53 : 26, ink)
  if (!charging && distance > 12) glow(ctx, tip, holy ? 58 : 25, ink)
  ctx.restore()
}

export function paintDarkColumn(ctx: CanvasRenderingContext2D, origin: Point, tip: JetPoint, runs: JetPoint[][],
  range: number, time: number, pressure: number) {
  ctx.save()
  ctx.globalAlpha = pressure
  glow(ctx, origin, 22, '#9f53dc')
  const spread = Math.min(37, 10 + range * .052) * pressure
  for (const run of runs) {
    for (const [width, fill] of [[1.12, '#7e29b05a'], [.85, '#ad56edcf'], [.61, '#251139'], [.33, '#080714ed']] as const) {
      ctx.fillStyle = fill
      ctx.beginPath()
      for (const side of [-1, 1]) {
        for (let index = 0; index < run.length; index++) {
          const point = run[side < 0 ? index : run.length - 1 - index]
          const wave = 1 + .19 * Math.sin(point.fraction * 33 - time * 17 + side)
          const offset = side * width * (2.5 + spread * point.fraction * wave)
          ctx.lineTo(point.x + point.nx * offset, point.y + point.ny * offset)
        }
      }
      ctx.fill()
    }
    ctx.strokeStyle = '#e2a2eb9a'
    ctx.lineWidth = 1.35
    ctx.beginPath()
    for (const point of run) {
      const offset = Math.sin(point.fraction * 24 - time * 20) * spread * point.fraction * .56
      ctx.lineTo(point.x + point.nx * offset, point.y + point.ny * offset)
    }
    ctx.stroke()
  }
  const extension = Math.min(1, Math.hypot(tip.x - origin.x, tip.y - origin.y) / 58)
  if (extension > .08) {
    const size = (24 + spread * .42) * extension
    glow(ctx, tip, size * 1.45, '#a547e5')
    ctx.fillStyle = '#100a20'
    ctx.beginPath()
    ctx.ellipse(tip.x, tip.y, size * .72, size * .52, -time * 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#ce8df4'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.ellipse(tip.x, tip.y, size * .86, size * .6, -time * 2.5, time * 3, time * 3 + Math.PI * 1.5)
    ctx.stroke()
  }
  ctx.restore()
}
