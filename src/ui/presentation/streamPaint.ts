import { plume } from './thermal'
import type { JetPoint } from './SweepColumns'
import type { StreamSweepStyle } from './visualEffects'

type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Point = { x: number; y: number }
export const seeds = Array.from({ length: 22 }, (_, i) => ((i * 47 + 13) % 97) / 97)
const fireBands = [
  { width: 1.12, offset: 0, colors: ['#ffb138db', '#e7521599', '#e5462169'] },
  { width: .50, offset: 3.5, colors: ['#fffce9', '#ffd261e8', '#ffb73766'] },
  { width: .23, offset: 5, colors: ['#fff', '#fff2a3ce', '#ffe37570'] },
]
const stops = [0, .48, 1]
export const sweepInk: Record<StreamSweepStyle, string> = {
  'fire-sweep': '#fc7b38', 'water-sweep': '#55bce9', 'holy-column': '#ffe1a0',
  'dark-column': '#af8aff', 'laser-column-red': '#ff6464',
  'laser-column-blue': '#81e5ff', 'laser-column-green': '#9eea6b',
}
export const clamp = (value: number) => Math.min(1, Math.max(0, value))

// Anchor the light at the moving tip, not the next card in the sweep.
export function paintTip(ctx: Brush, tip: Point, style: StreamSweepStyle, time: number, pressure: number, tableLight: boolean) {
  const radius = (34 + 3 * Math.sin(time * 16)) * pressure
  if (radius < 1) return
  ctx.save()
  ctx.translate(tip.x, tip.y)
  ctx.globalCompositeOperation = 'lighter'
  const ink = sweepInk[style]
  // Use the existing moving canvas for the pool of reflected light, so a
  // travelling beam never needs a full WebGL scene redraw per frame.
  if (tableLight) {
    ctx.save()
    ctx.scale(1, .74)
    const spread = radius * 2.85
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, spread)
    pool.addColorStop(0, ink + '9c')
    pool.addColorStop(.38, ink + '52')
    pool.addColorStop(1, ink + '00')
    ctx.fillStyle = pool
    ctx.fillRect(-spread, -spread, spread * 2, spread * 2)
    ctx.restore()
  }
  const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  bloom.addColorStop(0, '#fffde4d9')
  bloom.addColorStop(.21, ink + '99')
  bloom.addColorStop(1, ink + '00')
  ctx.fillStyle = bloom
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
  ctx.strokeStyle = ink
  for (let i = 0; i < 12; i++) {
    const age = (time * 2.8 + seeds[i]) % 1
    const direction = i * 2.4 + .3 * Math.sin(i + time * 4)
    const x = Math.cos(direction) * radius
    const y = Math.sin(direction) * radius
    const lift = style === 'water-sweep' ? 18 : style === 'fire-sweep' ? -18 : 0
    ctx.globalAlpha = (1 - age) * pressure
    ctx.lineWidth = 2 - age
    ctx.beginPath()
    ctx.moveTo(x * age, y * age + lift * age ** 2)
    ctx.lineTo(x * (age + .16), y * (age + .16) + lift * (age + .16) ** 2)
    ctx.stroke()
  }
  ctx.restore()
}
function paintFireHead(ctx: Brush, tip: JetPoint, time: number, size: number, pressure: number) {
  // Tangent follows the incoming ray, then hot gases rise away from it.
  const heading = Math.atan2(tip.ny,tip.nx)
  for (let i=0;i<5;i++) {
    const age = (time*2.7 + i/5)%1
    const drift = Math.sin(i*4.3+age*3)*size*.63*age
    const lift = age*size
    plume(ctx,'flame',age,tip.x+tip.nx*drift+tip.ny*lift*.5,
      tip.y+tip.ny*drift-tip.nx*lift*.5-lift*.73,
      size*(.68+age*.51),size*(.84+age*.5),heading*(1-age)+.25*Math.sin(i),
      pressure*Math.sin(Math.PI*age))
  }
}

function paintFire(ctx: Brush, origin: Point, tip: JetPoint, runs: JetPoint[][], range: number,
  time: number, pressure: number) {
  ctx.save()
  ctx.globalAlpha = pressure
  const mouth = ctx.createRadialGradient(origin.x, origin.y, 1, origin.x, origin.y, 5 + pressure * (20 + Math.sin(time * 17) * 2))
  mouth.addColorStop(0, '#fff3b7')
  mouth.addColorStop(.24, '#ffb248b8')
  mouth.addColorStop(1, '#fa461c00')
  ctx.fillStyle = mouth
  ctx.fillRect(origin.x - 28, origin.y - 28, 56, 56)
  if (runs.length) {
    const spread = Math.min(38, 10 + range * .052) * pressure
    for (const band of fireBands) {
      const gradient = ctx.createLinearGradient(origin.x, origin.y, tip.x, tip.y)
      band.colors.forEach((color, i) => gradient.addColorStop(stops[i], color))
      ctx.fillStyle = gradient
      for (const run of runs) {
        ctx.beginPath()
        for (const side of [-1, 1]) {
          for (let i = 0; i < run.length; i++) {
            const point = run[side < 0 ? i : run.length - 1 - i]
            const s = point.fraction
            const wave = s * 31 - time * 38 + side
            const flutter = Math.sin(wave) * .22 + Math.sin(wave * 1.77 + band.offset) * .12
            const bend = Math.sin(s * 16 - time * 21) * spread * s * .23
            const offset = bend + side * band.width * (2.5 + spread * s * (.76 + flutter))
            ctx.lineTo(point.x + point.nx * offset, point.y + point.ny * offset)
          }
        }
        ctx.fill()
      }
    }
    // Each pocket travels along the curved jet rather than drifting across
    // the table when the caster changes targets.
    // Anchor each pocket to a travelled fraction. Otherwise all thirteen
    // would collapse on the tip when the trailing edge catches up.
    const count = 13
    for (const run of runs) {
      const first = run[0].fraction, last = run[run.length-1].fraction
      if (last <= first) continue
      for (let i=0;i<count;i++) {
        const t = (time*1.86+i/count)%1
        if (t < first || t > last) continue
        const index = (t-first)/(last-first)*(run.length-1)
        const a = run[Math.floor(index)], b = run[Math.ceil(index)]
        const mix = index%1
        const width = 5+spread*t
        const sway = Math.sin(i*7.7+t*16)*width*.50
        plume(ctx,'flame',.12+t*.66,a.x+(b.x-a.x)*mix+a.nx*sway,a.y+(b.y-a.y)*mix+a.ny*sway,
          width*1.65,width*2.7,Math.atan2(a.ny,a.nx),Math.sin(t*Math.PI)*.9*clamp(Math.min(t-first,last-t)*14))
      }
    }
  }
  ctx.restore()
  if (runs.length) {
    const extension = clamp(Math.hypot(tip.x - origin.x, tip.y - origin.y) / 56)
    paintFireHead(ctx, tip, time, Math.min(42, 24 + range * .048) * extension, pressure * extension)
  }
}


export type FireFrame = {
  origin: Point; tip: JetPoint; runs: JetPoint[][]; range: number; time: number
  pressure: number; firstCast: boolean; residue?: JetPoint; illuminate: boolean
  tableLight: boolean; deferToTarget: boolean
}

export function paintFireFrame(ctx: Brush, {
  origin, tip, runs, range, time, pressure, firstCast, residue, illuminate, tableLight, deferToTarget,
}: FireFrame) {
  if (residue && !runs.length) {
    const heat = pressure * Math.min(1,range/56)
    paintFireHead(ctx,residue,time,Math.min(42,24+range*.048)*Math.sqrt(heat),heat)
    if (illuminate) paintTip(ctx,residue,'fire-sweep',time,heat,tableLight)
  } else if (!deferToTarget || runs.length && Math.hypot(tip.x - origin.x, tip.y - origin.y) >= 1) {
    paintFire(ctx, origin, tip, runs, firstCast ? range : Math.hypot(tip.x-origin.x,tip.y-origin.y), time, pressure)
    if (illuminate && runs.length && tip.fraction > 0) paintTip(ctx, tip, 'fire-sweep', time, pressure, tableLight)
  }
}
