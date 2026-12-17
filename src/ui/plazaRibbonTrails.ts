import type { PlazaPoint } from '../data/plazaLayout'
import type { TrailId } from '../data/playerCosmetics'

type Band = { color: string; width: number; offset: number; opacity: number; wave?: number }
const rainbowColors = ['255,102,137', '255,174,94', '255,244,126', '112,238,172', '109,192,255', '191,135,255']
const styles = {
  rainbow: { lifetime: 1000, bands: rainbowColors.map((color, i) => ({ color, width: 2.8, offset: (i - 2.5) * 2.45, opacity: .94 })) },
  wind: { lifetime: 760, bands: [
    { color: '185,226,250', width: 15, offset: 1, opacity: .14 },
    { color: '219,244,255', width: 6, offset: -2, opacity: .45, wave: 2.4 },
    { color: '249,254,255', width: 2.5, offset: 2, opacity: .83, wave: 1.6 },
  ] },
  dust: { lifetime: 900, bands: [
    { color: '153,92,54', width: 19, offset: 2, opacity: .25, wave: 1.4 },
    { color: '214,153,87', width: 13, offset: -1, opacity: .47, wave: 3.2 },
    { color: '250,210,149', width: 4, offset: 2, opacity: .66, wave: 2.3 },
  ] },
  shadow: { lifetime: 1050, bands: [
    { color: '94,42,158', width: 21, offset: 0, opacity: .26, wave: 2.3 },
    { color: '77,29,116', width: 13, offset: -1, opacity: .54, wave: 3.4 },
    { color: '28,12,44', width: 8, offset: 0, opacity: .88, wave: 1.4 },
  ] },
  cassette: { lifetime: 1050, bands: [
    { color: '77,43,89', width: 15, offset: 0, opacity: .8 },
    { color: '243,142,88', width: 4, offset: -3.2, opacity: .83, wave: .75 },
    { color: '230,132,202', width: 4, offset: 3.2, opacity: .86, wave: .75 },
    { color: '255,229,169', width: 1.15, offset: -4.7, opacity: .9, wave: .75 },
  ] },
  stargazer: { lifetime: 1180, bands: [
    { color: '49,98,204', width: 18, offset: 0, opacity: .68, wave: 2.8 },
    { color: '132,123,246', width: 6, offset: -4, opacity: .74, wave: 2 },
    { color: '77,231,247', width: 5, offset: 3, opacity: .86, wave: 2.7 },
    { color: '226,248,255', width: 1.7, offset: -.5, opacity: .9 },
  ] },
  ink: { lifetime: 850, bands: [
    { color: '89,100,124', width: 19, offset: 0, opacity: .64, wave: 2.5 },
    { color: '24,26,34', width: 15, offset: 0, opacity: .9, wave: 1.7 },
    { color: '148,168,181', width: 1.4, offset: -5, opacity: .67, wave: 3.3 },
  ] },
  fiber: { lifetime: 770, bands: [
    { color: '49,102,184', width: 14, offset: 0, opacity: .58 },
    { color: '128,87,255', width: 2.2, offset: -4, opacity: .94, wave: 1.8 },
    { color: '92,247,233', width: 2.4, offset: .1, opacity: .95, wave: 1.2 },
    { color: '194,240,255', width: 1.5, offset: 4, opacity: .94, wave: 1.6 },
  ] },
} satisfies Record<string, { lifetime: number; bands: Band[] }>

type RibbonTrailId = keyof typeof styles
type Sample = PlazaPoint & { at: number }
type Strand = { trail: RibbonTrailId; points: Sample[]; lastSeen: number }

export const isRibbonTrail = (trail?: TrailId): trail is RibbonTrailId => trail !== undefined && Object.hasOwn(styles, trail)

export function createRibbonTrails(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  const strands = new Set<Strand>()
  const active = new Map<string, Strand>()
  let request: number | undefined
  let width = 0, height = 0

  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    context?.setTransform(scale, 0, 0, scale, 0, 0)
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)

  function paint(now: number) {
    request = undefined
    if (!context) return
    context.clearRect(0, 0, width, height)
    for (const strand of strands) {
      const { points, trail } = strand
      const { lifetime } = styles[trail]
      const bands: readonly Band[] = styles[trail].bands
      // Keep one sample just past the fade boundary so the trailing edge reaches zero opacity smoothly.
      while (points.length > 1 && now - points[1].at >= lifetime) points.shift()
      if (now - points[0].at >= lifetime && points.length === 1) {
        strands.delete(strand)
        continue
      }
      if (points.length < 2) continue
      let normal = { x: 0, y: 0 }
      const line = points.map((point, index) => {
        const from = points[Math.max(0, index - 1)], to = points[Math.min(points.length - 1, index + 1)]
        const dx = (to.x - from.x) * width, dy = (to.y - from.y) * height
        const length = Math.hypot(dx, dy)
        if (length > .1) {
          const sign = -dy * normal.x + dx * normal.y < 0 ? -1 : 1
          normal = { x: -dy / length * sign, y: dx / length * sign }
        }
        return { x: point.x * width, y: point.y * height + 10, normal, at: point.at,
          strength: Math.max(0, 1 - (now - point.at) / lifetime) }
      })
      for (const band of bands) {
        const lane = line.map(point => {
          const taper = .3 + .7 * point.strength
          const offset = (band.offset + Math.sin(point.at / 84 + band.offset) * (band.wave ?? 0)) * taper
          return { x: point.x + point.normal.x * offset, y: point.y + point.normal.y * offset,
            spreadX: point.normal.x * band.width * taper / 2, spreadY: point.normal.y * band.width * taper / 2,
            strength: point.strength }
        })
        const tail = lane[0], head = lane[lane.length - 1]
        const color = (strength: number) => `rgba(${band.color},${band.opacity * strength ** 1.35})`
        if (Math.hypot(head.x - tail.x, head.y - tail.y) < 3) context.fillStyle = color(head.strength)
        else {
          const tint = context.createLinearGradient(tail.x, tail.y, head.x, head.y)
          tint.addColorStop(0, color(tail.strength))
          tint.addColorStop(.5, color((tail.strength + head.strength) / 2))
          tint.addColorStop(1, color(head.strength))
          context.fillStyle = tint
        }
        context.beginPath()
        context.moveTo(tail.x + tail.spreadX, tail.y + tail.spreadY)
        for (const point of lane) context.lineTo(point.x + point.spreadX, point.y + point.spreadY)
        for (let i = lane.length - 1; i >= 0; i--) {
          const point = lane[i]
          context.lineTo(point.x - point.spreadX, point.y - point.spreadY)
        }
        context.fill()
      }
    }
    for (const [id, strand] of active) if (!strands.has(strand)) active.delete(id)
    if (strands.size) request = requestAnimationFrame(paint)
  }

  function mark(id: string, trail: RibbonTrailId, point: PlazaPoint, now: number) {
    if (!context) return
    const strand = active.get(id)
    const start = (points: Sample[]) => {
      const next = { trail, points, lastSeen: now }
      active.set(id, next)
      strands.add(next)
    }
    if (!strand || strand.trail !== trail || now - strand.lastSeen > 110) {
      start([{ ...point, at: now }])
    } else {
      const last = strand.points.at(-1)!
      const before = strand.points.at(-2)
      strand.lastSeen = now
      const dx = (point.x - last.x) * width, dy = (point.y - last.y) * height
      const length = Math.hypot(dx, dy)
      if (length >= 2.5) {
        const px = before ? (last.x - before.x) * width : 0, py = before ? (last.y - before.y) * height : 0
        const sample = { ...point, at: now }
        // Join a reversal at the same endpoint while keeping the overlapping ribbons independent.
        if (dx * px + dy * py < -.55 * length * Math.hypot(px, py)) start([last, sample])
        else strand.points.push(sample)
      }
    }
    if (request === undefined) request = requestAnimationFrame(paint)
  }
  return { mark, dispose: () => { observer.disconnect(); if (request !== undefined) cancelAnimationFrame(request) } }
}
