import { useEffect, useLayoutEffect, useRef } from 'react'
import { createFireRenderer } from './fireRenderer'
import { paintCompactSweep } from './compactSweep'
import { paintTip, paintFireFrame, seeds, clamp } from './streamPaint'
import { startSweepSound } from '../clickSound'
import type { AreaFrame, StreamSweepStyle } from './visualEffects'
import { isStraightColumn, paintDarkColumn, paintStraightColumn, type JetPoint } from './SweepColumns'
import { battleVisualBudget, effectFrameClock } from './visualBudget'

type Point = { x: number; y: number }
const smooth = (value: number) => value * value * value * (10 + value * (-15 + value * 6))

function jetAim(origin: Point, from: Point, to: Point, progress: number) {
  const weight = smooth(clamp(progress))
  const start = Math.atan2(from.y - origin.y, from.x - origin.x)
  const end = Math.atan2(to.y - origin.y, to.x - origin.x)
  const delta = Math.atan2(Math.sin(end - start), Math.cos(end - start))
  const angle = start + delta * weight
  const fromRange = Math.hypot(from.x - origin.x, from.y - origin.y)
  const toRange = Math.hypot(to.x - origin.x, to.y - origin.y)
  const range = fromRange + (toRange - fromRange) * weight
  return { x: origin.x + Math.cos(angle) * range, y: origin.y + Math.sin(angle) * range }
}

export function jetSample(origin: Point, from: Point, to: Point, elapsed: number, steeringTime: number,
  radius: number, speed: number, closing = false) {
  const emittedAt = elapsed - radius / speed
  const firstJet = from.x === origin.x && from.y === origin.y
  if ((firstJet && emittedAt < -1e-6) || (closing && emittedAt > 1e-6)) return
  const aim = firstJet || !steeringTime ? to : jetAim(origin, from, to, emittedAt / steeringTime)
  const dx = aim.x - origin.x, dy = aim.y - origin.y
  const length = Math.hypot(dx, dy)
  if (length <= 0 || radius > length + .01) return
  return { x: origin.x + radius * dx / length, y: origin.y + radius * dy / length, nx: -dy / length, ny: dx / length }
}

export function jetRuns(origin: Point, from: Point, to: Point, elapsed: number, steeringTime: number,
  range: number, speed: number, closing: boolean, samples: number) {
  if (range <= 2 || samples < 1) return []
  // Sample the continuous front, not the last whole interval. A 30-segment
  // jet could otherwise jump 30px on a long shot or on the last hit frame.
  const first = from.x === origin.x && from.y === origin.y
  const near = closing ? Math.max(0,elapsed*speed) : 0
  const settled = !closing && elapsed >= steeringTime + range/speed
  const far = first ? Math.min(range,elapsed*speed)
    : settled ? Math.min(range, Math.hypot(to.x-origin.x,to.y-origin.y)) : range
  if (near >= far) return []
  const runs: JetPoint[][] = []
  const sample = (r: number) => jetSample(origin, from, to, elapsed, steeringTime, r, speed, closing)
  let run: JetPoint[] = []
  let previous = near
  for (let i=0; i<=samples; i++) {
    const radius = near + (far-near)*i/samples
    const point = sample(radius)
    if (i && Boolean(point) !== Boolean(run.length)) {
      // Solve a moving range boundary between samples. A turn toward a
      // closer target can leave a disconnected, already emitted segment.
      let inside = point ? radius : previous
      let outside = point ? previous : radius
      for (let n=0; n<9; n++) {
        const mid = (inside+outside)/2
        if (sample(mid)) inside = mid
        else outside = mid
      }
      const edge = sample(inside)
      if (edge && Math.abs(inside-(point ? radius : previous))>.001) {
        run.push({...edge, fraction:inside/range})
      }
    }
    if (point) run.push({...point, fraction:radius/range})
    else if (run.length) {
      if (run.length > 1) runs.push(run)
      run = []
    }
    previous = radius
  }
  if (run.length > 1) runs.push(run)
  // Match the resting silhouette as soon as the last old ray has passed.
  if (!first && !closing && runs.length === 1) {
    const end = runs[0].at(-1)?.fraction ?? 0
    if (end > 0 && end < 1) for (const point of runs[0]) point.fraction /= end
  }
  return runs
}

function paintWater(ctx: CanvasRenderingContext2D, origin: Point, tip: JetPoint, runs: JetPoint[][],
  range: number, time: number, pressure: number, compact: boolean) {
  const nozzle = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, 12 + pressure * 5)
  nozzle.addColorStop(0, '#ddfbff')
  nozzle.addColorStop(.38, '#46d9ef8c')
  nozzle.addColorStop(1, '#23b4f300')
  ctx.save()
  ctx.globalAlpha = pressure
  ctx.fillStyle = nozzle
  ctx.fillRect(origin.x - 18, origin.y - 18, 36, 36)
  if (runs.length) {
    const gradient = ctx.createLinearGradient(origin.x, origin.y, tip.x, tip.y)
    gradient.addColorStop(0, '#ddffff')
    gradient.addColorStop(.34, '#82efff')
    gradient.addColorStop(1, '#43c6f5bf')
    for (const run of runs) {
      const trace = (points: typeof run, edge: number) => {
        for (const { x, y, nx, ny, fraction } of points) {
          const spread = (2.5 + Math.min(30, range * .053) * fraction) * pressure *
            (1 + Math.sin(fraction * 32 - time * 22) * .06)
          ctx.lineTo(x + nx * spread * edge, y + ny * spread * edge)
        }
      }
      const reverse = [...run].reverse()
      for (const [edge, fill] of [[1.23, '#159ce788'], [.83, gradient]] as const) {
        ctx.fillStyle = fill
        ctx.beginPath()
        trace(run, edge)
        trace(reverse, -edge)
        ctx.fill()
      }
      ctx.strokeStyle = '#e8ffffba'
      ctx.lineWidth = 1.65
      ctx.beginPath()
      trace(run, -.33)
      ctx.stroke()
    }
    const extension = clamp(Math.hypot(tip.x - origin.x, tip.y - origin.y) / 55)
    const splashSize = Math.min(76, range * .135 + 33) * extension
    const mist = ctx.createRadialGradient(tip.x, tip.y, 2, tip.x, tip.y, Math.max(3, splashSize))
    mist.addColorStop(0, '#e5ffffd9')
    mist.addColorStop(.4, '#84dbf88f')
    mist.addColorStop(1, '#7ce7ff00')
    ctx.fillStyle = mist
    ctx.fillRect(tip.x - splashSize, tip.y - splashSize, splashSize * 2, splashSize * 2)
    const travelX = tip.ny, travelY = -tip.nx
    for (const side of [-1, 1]) {
      const arcX = travelX * .25 + tip.nx * side * .7
      const arcY = travelY * .25 + tip.ny * side * .7 - .2
      const curve = 4 + Math.sin(time * 17 + side) * 3
      ctx.beginPath()
      ctx.moveTo(tip.x, tip.y)
      ctx.quadraticCurveTo(tip.x + arcX * splashSize * .5, tip.y + arcY * splashSize * .76 - curve,
        tip.x + arcX * splashSize, tip.y + arcY * splashSize + curve)
      ctx.strokeStyle = side < 0 ? '#aef3ffc7' : '#73d8fbc2'
      ctx.lineWidth = 3.2 * extension
      ctx.stroke()
    }
    for (const [i, seed] of seeds.entries()) {
      if (compact && i % 2 !== 0) continue
      const s = (seed + time * (.88 + seed * .4)) % 1
      const angle = i * 2.4
      const x = tip.x + Math.cos(angle) * s * splashSize
      const y = tip.y + Math.sin(angle) * s * splashSize + s * s * splashSize * .36
      ctx.globalAlpha = Math.sin(s * Math.PI) * pressure * .9
      ctx.fillStyle = i % 3 ? '#94e8ff' : '#efffff'
      ctx.beginPath()
      ctx.ellipse(x, y, 2 + seed * 3.2, 1.1 + seed * 1.5, angle, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function sweepBounds(origin: Point, from: Point, to: Point, moving: boolean, width: number, height: number, compact: boolean) {
  const margin = compact ? 42 : 115
  const arc = !compact && moving && (from.x !== origin.x || from.y !== origin.y)
    ? Array.from({ length: 11 }, (_, i) => jetAim(origin, from, to, i / 10)) : []
  const points = [origin, from, to, ...arc]
  // Round outward so nearby impacts can reuse the same backing store during the sweep.
  const low = (values: number[]) => Math.max(0, Math.floor((Math.min(...values) - margin) / 96) * 96)
  const high = (values: number[], max: number) => Math.min(max, Math.ceil((Math.max(...values) + margin) / 96) * 96)
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const left = Math.min(width - 1, low(xs)), top = Math.min(height - 1, low(ys))
  return { left, top, width: Math.max(1, high(xs, width) - left), height: Math.max(1, high(ys, height) - top) }
}

// The beam is thin even on a diagonal shot. Project its path onto a local
// axis and rotate the canvas back in CSS, keeping all lighting in screen space.
export function flameSurface(origin: Point, from: Point, to: Point, moving: boolean) {
  const turn = moving && (from.x !== origin.x || from.y !== origin.y)
  const middle = turn ? jetAim(origin, from, to, .5) : to
  const angle = Math.atan2(middle.y - origin.y, middle.x - origin.x)
  const cos = Math.cos(angle), sin = Math.sin(angle)
  let minX = -56, maxX = 56, minY = -116, maxY = 116
  const count = turn ? 48 : 1
  for (let i = 0; i <= count; i++) {
    const point = turn ? jetAim(origin, from, to, i / count) : to
    const dx = point.x - origin.x, dy = point.y - origin.y
    const x = dx * cos + dy * sin, y = dy * cos - dx * sin
    const margin = turn ? 124 : 116
    minX = Math.min(minX, x - margin)
    minY = Math.min(minY, y - margin)
    maxX = Math.max(maxX, x + margin)
    maxY = Math.max(maxY, y + margin)
  }
  return { left: origin.x + minX * cos - minY * sin, top: origin.y + minX * sin + minY * cos,
    width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY), angle }
}

export function StreamSweep({ style, origin, impact, phase, duration, speedFactor, deferToTarget = false }: {
  style: StreamSweepStyle; origin: Point; impact?: Point; phase: AreaFrame['phase']; duration: number; speedFactor: number
  deferToTarget?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fire = useRef<ReturnType<typeof createFireRenderer>>(undefined)
  useLayoutEffect(() => {
    if (!canvas.current || style !== 'fire-sweep' || battleVisualBudget().smooth) return
    const renderer = createFireRenderer(canvas.current)
    fire.current = renderer
    return () => { renderer?.dispose(); fire.current = undefined }
  }, [style])
  const backing = useRef<ReturnType<typeof sweepBounds> | null>(null)
  const position = useRef<Point | undefined>(undefined)
  const flowTime = useRef(0)
  const previousPaint = useRef<number | undefined>(undefined)
  const sound = useRef<ReturnType<typeof startSweepSound>>(undefined)
  useEffect(() => () => { sound.current?.stop(); sound.current = undefined }, [style])
  const hasTarget = !!impact
  useEffect(() => {
    function syncSound() {
      if ((deferToTarget && phase === 'start') || document.hidden || phase === 'paused') {
        sound.current?.update('paused')
        return
      }
      if (phase === 'finish') {
        sound.current?.update('finish')
        return
      }
      if ((!deferToTarget || hasTarget) && !sound.current) {
        const voice = style === 'fire-sweep' ? 'fire' : style === 'water-sweep' ? 'water'
          : style === 'holy-column' ? 'holy' : style === 'dark-column' ? 'dark' : 'laser'
        sound.current = startSweepSound(voice)
      }
      sound.current?.update('running')
    }
    syncSound()
    document.addEventListener('visibilitychange', syncSound)
    return () => document.removeEventListener('visibilitychange', syncSound)
  }, [style, phase, hasTarget, deferToTarget])
  useLayoutEffect(() => {
    const layer = canvas.current
    if (!layer) return
    // A software surface avoids a first-cast GPU pipeline stall when blending the fire atlas.
    const ctx = layer.getContext('2d', { willReadFrequently: style === 'fire-sweep' })
    if (!ctx) return
    if (phase === 'paused') { previousPaint.current = undefined; return }
    fire.current?.reset()
    if (deferToTarget && (phase === 'start' || !impact && phase !== 'finish')) {
      previousPaint.current = undefined
      layer.style.visibility = 'hidden'
      return
    }
    const water = style === 'water-sweep'
    const straight = isStraightColumn(style)
    const from = position.current ?? origin
    const to = phase === 'finish' ? from : impact ?? from
    const moving = phase === 'travel' && duration > 0
    const firstCast = moving && from.x === origin.x && from.y === origin.y
    const stopping = phase === 'finish' && duration > 0
    const budget = battleVisualBudget()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const illuminate = !budget.compact && !reduced
    const tableLight = illuminate && !!document.querySelector('.game [data-star-table="ready"]')
    if (!budget.width || !budget.height) return
    const bounds = sweepBounds(origin, from, to, moving, budget.width, budget.height, budget.smooth)
    // The hit normally fits inside the preceding arc. Keep its texture, but
    // clear only the part still in motion after removing the arc once.
    const prev = backing.current
    const strip = style === 'fire-sweep' && !budget.smooth ? flameSurface(origin, from, to, moving) : undefined
    const rotated = strip && strip.width * strip.height < bounds.width * bounds.height * .85 ? strip : undefined
    const reuse = !rotated && !moving && prev && prev.left <= bounds.left && prev.top <= bounds.top &&
      prev.left + prev.width >= bounds.left + bounds.width && prev.top + prev.height >= bounds.top + bounds.height
    backing.current = rotated ? null : reuse ? prev : bounds
    const { left, top, width, height } = rotated ?? backing.current ?? bounds
    layer.style.transformOrigin = '0 0'
    layer.style.transform = rotated ? 'rotate(' + rotated.angle + 'rad)' : ''
    const ratio = Math.min(budget.maxCanvasScale, budget.dpr, Math.sqrt(budget.maxCanvasPixels / (width * height)))
    const pixelsWide = Math.max(1, Math.floor(width * ratio)), pixelsTall = Math.max(1, Math.floor(height * ratio))
    Object.assign(layer.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', visibility: 'visible' })
    // Shrink before growing to avoid an intermediate full-size square texture.
    if (layer.height > pixelsTall) layer.height = pixelsTall
    if (layer.width !== pixelsWide) layer.width = pixelsWide
    if (layer.height < pixelsTall) layer.height = pixelsTall
    ctx.setTransform(pixelsWide / width, 0, 0, pixelsTall / height, 0, 0)
    if (rotated) ctx.rotate(-rotated.angle)
    ctx.translate(-left, -top)
    const transform = fire.current && ctx.getTransform()
    if (reuse) ctx.clearRect(left, top, width, height)
    const linger = water || style === 'dark-column'
    const speed = Math.max(linger ? 2.6 : 4.1, Math.hypot(budget.width, budget.height) / (linger ? 340 : 210)) / Math.max(.25, speedFactor)
    const range = Math.max(Math.hypot(from.x - origin.x, from.y - origin.y), Math.hypot(to.x - origin.x, to.y - origin.y))
    const flightTime = range / speed
    const heldRuns = !moving && !stopping && !straight && !budget.smooth
      ? jetRuns(origin, to, to, flightTime, 0, range, speed, false, budget.jetSamples) : undefined
    // Once the last fuel reaches the target the jet is empty, but the
    // impact plume still has the rest of the finish beat to cool down.
    const residue = stopping && style === 'fire-sweep' && range >= 1
      ? { ...to, nx:(origin.y-to.y)/range, ny:(to.x-origin.x)/range, fraction:1 } : undefined
    const steeringTime = moving ? Math.max(1, duration - flightTime - 16) : 0
    // Start in the RAF time domain. performance.now() can be a full frame
    // ahead of the paint timestamp on a busy board, skipping the first tick.
    const stamp = document.timeline?.currentTime
    const start = typeof stamp === 'number' ? stamp : performance.now()
    const due = effectFrameClock()
    // The phase clock resets at each hit, but the plume must keep moving
    // through the gap between the last travel frame and the first hit frame.
    let last = Math.min(start, previousPaint.current ?? start), request = 0
    const clearSurface = () => {
      if (!rotated) return ctx.clearRect(bounds.left, bounds.top, bounds.width, bounds.height)
      ctx.save()
      ctx.resetTransform()
      ctx.clearRect(0, 0, pixelsWide, pixelsTall)
      ctx.restore()
    }
    const draw = (now: number) => {
      if (now < last || !due(now)) {
        request = requestAnimationFrame(draw)
        return
      }
      flowTime.current += Math.min(80, now - last) / 1000
      previousPaint.current = last = now
      const elapsed = clamp((now - start) / Math.max(1, duration))
      const pressure = stopping ? 1 - smooth(elapsed) : 1
      // The worker transfers a fresh transparent bitmap. Leave the hidden
      // fallback canvas untouched until it actually needs to draw again.
      const skipClear = fire.current?.showing
      if (!skipClear) clearSurface()
      if (budget.smooth) {
        const progress = moving ? smooth(elapsed) : 1
        const aim = moving ? { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress } : to
        position.current = aim
        paintCompactSweep(ctx, style, origin, aim, reduced ? 0 : flowTime.current, pressure)
        if (((moving || stopping) && elapsed < 1) || (!reduced && !stopping)) request = requestAnimationFrame(draw)
        return
      }
      if (straight) {
        const grows = moving && range > 0 && from.x === origin.x && from.y === origin.y
        const aim = grows ? { x: origin.x + (to.x - origin.x) * smooth(elapsed), y: origin.y + (to.y - origin.y) * smooth(elapsed) }
          : moving ? jetAim(origin, from, to, elapsed) : to
        position.current = aim
        if (Math.hypot(aim.x - origin.x, aim.y - origin.y) >= 1) {
          paintStraightColumn(ctx, style, origin, aim, flowTime.current, pressure, false)
          if (illuminate) paintTip(ctx, aim, style, flowTime.current, pressure, tableLight)
        }
        if (!stopping || elapsed < 1) request = requestAnimationFrame(draw)
        return
      }
      const flightElapsed = moving || stopping ? now - start : flightTime
      position.current = moving && (from.x !== origin.x || from.y !== origin.y)
        ? jetAim(origin, from, to, flightElapsed / steeringTime) : to
      const runs = heldRuns ?? jetRuns(origin, moving ? from : to, to, flightElapsed, steeringTime, range, speed, stopping, budget.jetSamples)
      const tip = runs.at(-1)?.at(-1) ?? { ...origin, nx: 0, ny: 0, fraction: 0 }
      if (style === 'fire-sweep') {
        const frame = { origin, tip, runs, range, time: flowTime.current, pressure, firstCast, residue, illuminate, tableLight, deferToTarget }
        if (!transform || !fire.current?.submit({ frame, width: pixelsWide, height: pixelsTall, transform })) {
          if (skipClear) clearSurface()
          paintFireFrame(ctx, frame)
        }
      } else if (!deferToTarget || runs.length && Math.hypot(tip.x - origin.x, tip.y - origin.y) >= 1) {
        if (water) paintWater(ctx, origin, tip, runs, range, flowTime.current, pressure, budget.compact)
        else if (style === 'dark-column') paintDarkColumn(ctx, origin, tip, runs, range, flowTime.current, pressure)
        if (illuminate && runs.length && tip.fraction > 0) paintTip(ctx, tip, style, flowTime.current, pressure, tableLight)
      }
      if (!stopping || elapsed < 1) request = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(request)
  }, [origin.x, origin.y, impact?.x, impact?.y, phase, duration, style, speedFactor, deferToTarget])
  return <canvas ref={canvas} className="combat-stream-sweep" />
}
