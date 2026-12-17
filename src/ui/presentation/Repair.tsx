import { useLayoutEffect, useRef } from 'react'
import { battleVisualBudget, effectFrameClock } from './visualBudget'

const clamp = (x: number) => Math.min(1, Math.max(0, x))
function ease(x: number) {
  const p = clamp(x)
  return p * p * (3 - 2 * p)
}

function repairPainter(c: CanvasRenderingContext2D) {
  // Paths live in the same 120-unit coordinate system as the other utility
  // marks. Build them once, then reuse the same die for all six plates.
  const path = (d: string) => new Path2D(d)
  const rim = path('M37 20L47 15L49 9H71L73 15L83 20L69 44H51Z')
  const inset = path('M40 21L50 17L52 12H68L70 17L80 21L68 41H52Z')
  const lines = path('M43 23Q60 14 77 23M48 30L53 38H67L72 30')
  const stud = path('M60 20L66 27L60 35L54 27Z')
  const gem = path('M60 23L63 27L60 32L57 27Z')
  const core = path('M50 43H70L80 60L70 77H50L40 60Z')
  const facet = path('M60 45L73 60L60 75L47 60Z')
  const sheen = path('M60 45V60H47ZM60 75V60H73Z')
  const flash = path('M60 27L63 57L117 60L63 63L60 93L57 63L3 60L57 57Z')
  const seam = path('M69 44L83 20L87 13')
  const spark = path('M-1 0L0 -9L1 0L0 2Z')
  const stops = ['#ffefb0', '#ae6834', '#452930', '#f4bd63', '#fffad9', '#c77c36']
  const steel = (top: number) => {
    const g = c.createLinearGradient(51, top, 70, top + 34)
    stops.forEach((v, i) => g.addColorStop(i / 5, v))
    return g
  }
  const gold = steel(9), ring = steel(43)
  const jade = c.createLinearGradient(40, 14, 72, 48)
  jade.addColorStop(0, '#0d1930')
  jade.addColorStop(.46, '#205261')
  jade.addColorStop(.51, '#30747c')
  jade.addColorStop(1, '#0b283b')
  function glow(radius: number) {
    const g = c.createRadialGradient(60, 60, 0, 60, 60, radius)
    g.addColorStop(0, '#ffffed')
    g.addColorStop(.32, '#51ffd5d9')
    g.addColorStop(1, '#2dfbab00')
    c.fillStyle = g
    c.fillRect(60 - radius, 60 - radius, 2 * radius, 2 * radius)
  }
  function fill(shape: Path2D, color: string | CanvasGradient) {
    c.fillStyle = color
    c.fill(shape)
  }
  function stroke(shape: Path2D, color: string | CanvasGradient, width: number) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(shape)
  }
  return (time: number, reduced: boolean) => {
    c.save()
    c.globalAlpha = .58
    glow(56)
    c.restore()
    for (let i = 0; i < 6; i++) {
      const t = reduced ? 1 : (time - i % 3 * .045) / .84
      if (t <= 0) continue
      const rush = ease(t / .31), seat = ease((t - .31) / .23)
      c.save()
      c.globalAlpha = rush
      c.translate(60, 60)
      c.rotate((i * 60 - 48 + 43 * rush + 5 * seat) * Math.PI / 180)
      c.translate(0, -18 + 9 * rush + 10 * seat - ease((t - .54) / .08))
      c.scale(.8 + .2 * rush, .8 + .2 * rush)
      c.translate(-60, -60)
      stroke(rim, '#12212f', 3)
      fill(rim, gold)
      stroke(rim, '#ffe6aa', .6)
      fill(inset, jade)
      stroke(lines, '#95ffe2', 1.25)
      fill(stud, gold)
      fill(gem, '#afffea')
      c.restore()
    }
    if (!reduced && time > .52 && time < .94) {
      const seal = ease((time - .52) / .11), cool = ease((time - .63) / .21)
      const spread = ease((time - .63) / .31)
      for (let i = 0; i < 6; i++) {
        c.save()
        c.translate(60, 60)
        c.rotate(i * Math.PI / 3)
        c.save()
        c.translate(-60, -60)
        c.globalAlpha = seal * (1 - cool)
        c.setLineDash([36, 36])
        c.lineDashOffset = 36 * (1 - seal - cool)
        stroke(seam, '#fffacc', 2)
        c.restore()
        c.globalAlpha = ease((time - .56) / .07) * (1 - spread)
        for (let n = 0; n < 3; n++) {
          c.save()
          c.rotate((17 * n + 3 * i) * Math.PI / 180)
          const r = 43 + i * 11 % 7
          c.translate(0, -r * (.65 + spread * [.66, .9, .78][n]))
          fill(spark, n === 1 ? '#aefff5' : '#ffdf86')
          c.restore()
        }
        c.restore()
      }
    }
    c.save()
    const t = reduced ? 1 : time
    const rise = ease(t / .42)
    const size = .1 + 1.03 * rise - .19 * ease((t - .42) / .10) + .06 * ease((t - .52) / .09)
    c.globalAlpha = rise
    c.translate(60, 60)
    c.rotate((1 - rise) * Math.PI / 3)
    c.scale(size, size)
    c.translate(-60, -60)
    fill(core, '#174958')
    stroke(core, ring, 2)
    fill(facet, '#3ec3af')
    fill(sheen, '#afffeb')
    glow(19)
    if (!reduced && t > .51 && t < .87) {
      const hot = ease((t - .51) / .09), cool = ease((t - .6) / .27)
      c.globalAlpha = hot * (1 - cool)
      c.translate(60, 60)
      c.scale(.12 + .98 * hot + .1 * cool, .12 + .98 * hot - cool)
      c.translate(-60, -60)
      fill(flash, '#fffde1')
    }
    c.restore()
  }
}

export function Repair({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Include ejected metal beyond the 120-unit emblem in the same surface.
  const span = at.size * 1.55 * 180 / 120
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || duration <= 0) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const budget = battleVisualBudget()
    const size = Math.max(1, Math.min(budget.compact ? 480 : 960, Math.ceil(span * Math.min(budget.dpr * 1.25, budget.maxCanvasScale))))
    canvas.width = canvas.height = size
    // Drawing repeated metallic gradients on a bounded CPU surface avoids
    // compiling separate GPU pipelines during the first lock animation.
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    const render = repairPainter(ctx)
    const scale = size / 180
    ctx.setTransform(scale, 0, 0, scale, 30 * scale, 30 * scale)
    const clock = canvas.animate([{ opacity: 0 }, { opacity: 1, offset: .21 }, { opacity: 1, offset: .72 }, { opacity: 0 }],
      { duration, fill: 'both' })
    const due = effectFrameClock()
    let frame = 0
    const tick = () => {
      const ms = Number(clock.currentTime)
      if (ms >= duration) return
      if (due(ms)) {
        ctx.clearRect(-30, -30, 180, 180)
        render(ms / duration, reduced)
      }
      if (!reduced) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      clock.cancel()
    }
  }, [span, duration])
  return <canvas className="utility-vfx utility-repair-ring" data-effect="repair" ref={ref} aria-hidden="true"
    style={{ left: at.x, top: at.y, width: span, height: span }} />
}

