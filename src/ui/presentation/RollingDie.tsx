import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { dieMotion, diePose, dieLanding, resultReveal } from './dieGeometry'

const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
const hues = new Map([[4, 352], [6, 40], [8, 174], [12, 210], [20, 268]])

function paint(c: CanvasRenderingContext2D, motion: ReturnType<typeof dieMotion>, size: number, result: number, t: number) {
  const { project, shift, bounce, scale, altitude } = diePose(motion, t)
  const radius = 111
  const hue = hues.get(size) ?? 350
  c.save()
  c.clearRect(0, 0, 480, 358)
  c.translate(240 + shift * 96, 292)
  c.save()
  c.scale(1, .17)
  const shadow = c.createRadialGradient(0, 0, 0, 0, 0, 124)
  shadow.addColorStop(0, 'rgba(2,5,18,' + (.82 - bounce) + ')')
  shadow.addColorStop(1, '#0000')
  c.fillStyle = shadow
  c.fillRect(-124, -124, 248, 248)
  c.restore()
  c.translate(0, -altitude * radius)
  c.scale(scale, scale)
  const glow = c.createRadialGradient(0, 0, 75, 0, 0, 159)
  glow.addColorStop(0, 'hsla(' + hue + ',90%,70%,.47)')
  glow.addColorStop(1, '#0000')
  c.fillStyle = glow
  c.fillRect(-160, -160, 320, 320)
  c.lineJoin = 'round'
  for (const f of motion.faces) {
    const [nx, ny, nz] = project(f.n)
    if (nz <= 0) continue
    const light = Math.max(0, .82 * nz - .37 * nx - .43 * ny)
    const x = nx * f.z * radius, y = ny * f.z * radius
    const points = f.corners.map(project)
    const path = (k: number) => {
      c.beginPath()
      for (const [px, py] of points) c.lineTo(x + (px * radius - x) * k, y + (py * radius - y) * k)
      c.closePath()
    }
    const gold = c.createLinearGradient(x - 36, y - 58, x + 41, y + 52)
    for (const [i, col] of ['#81522c', '#ffdf92', '#fff6cd', '#b77836', '#f6d88c'].entries()) gold.addColorStop(i / 4, col)
    path(1)
    c.strokeStyle = '#422b23'
    c.lineWidth = 3
    c.stroke()
    c.fillStyle = gold
    c.fill()
    const base = c.createLinearGradient(x - 13, y - 68, x + 18, y + 64)
    const l = size === 6 ? 25 + light * 56 : 7 + light * 21
    const tone = (add: number) => 'hsl(' + hue + ',62%,' + (l + add) + '%)'
    base.addColorStop(0, tone(16))
    base.addColorStop(.5, tone(1))
    base.addColorStop(1, tone(-6))
    path(.925)
    c.fillStyle = base
    c.fill()
    path(.83)
    c.strokeStyle = size === 6 ? '#73361975' : '#ffeba488'
    c.lineWidth = 1.2
    c.stroke()
    if (nz < .075) continue
    c.save()
    c.clip()
    // Let the landing face take the light as the last bounce settles.
    if (f !== motion.stop) c.globalAlpha = 1 - .63 * Math.min(1, Math.max(0, (t - .5) / .15))
    const [ax, ay] = project(f.x), [bx, by] = project(f.y)
    c.transform(ax, ay, -bx, -by, x, y)
    const number = motion.standard ? f.number : f === motion.stop ? result : null
    if (size === 6 && number) {
      for (const pip of pips[number]) {
        const px = (pip % 3 - 1) * 31, py = (Math.floor(pip / 3) - 1) * 31
        c.beginPath()
        c.arc(px, py, number === 1 ? 16 : 10, 0, Math.PI * 2)
        c.fillStyle = number === 1 ? '#af3025' : '#172a43'
        c.fill()
        c.strokeStyle = '#fff4c8'
        c.lineWidth = 1.6
        c.stroke()
      }
    } else {
      const r = f.radius * radius
      const label = number === null ? '✦' : String(number)
      c.font = 'bold ' + r * 1.35 + 'px Georgia, serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      const width = c.measureText(label).width
      const shrink = Math.min(1, r * 1.47 / width)
      c.scale(shrink, shrink)
      c.fillStyle = '#160f20'
      c.fillText(label, 0, r * .12)
      c.fillStyle = '#fff4cc'
      c.fillText(label, 0, r * .06)
      if (number === 6 || number === 9) c.fillRect(-r * .25, r * .56, r * .5, 2)
    }
    c.restore()
  }
  c.restore()
}

export function RollingDie({ size, result, duration, children }: { children?: ReactNode; size: number; result: number; duration: number }) {
  const caption = useRef<HTMLElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d', { willReadFrequently: true })
    if (!c) return
    const motion = dieMotion(size, result)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let handle = 0
    function tick(now: number) {
      const t = reduced || duration <= 0 ? 1 : Math.max(0, (now - start) / duration)
      paint(c!, motion, size, result, t)
      // One clock for the canvas and caption, even after a delayed first paint.
      if (caption.current) {
        const reveal = resultReveal(t)
        caption.current.style.opacity = String(reveal)
        caption.current.style.transform = reveal === 1 ? 'none' :
          'translateY(' + 4 * (1 - reveal) + 'px) scale(' + (.93 + .07 * reveal) + ')'
      }
      if (t < dieLanding) handle = requestAnimationFrame(tick)
    }
    tick(start)
    return () => cancelAnimationFrame(handle)
  }, [size, result, duration])
  return <><canvas ref={ref} className="rolling-die" data-sides={size} data-result={result}
    width={480} height={358} aria-hidden="true" />
    {children != null && <b ref={caption}>{children}</b>}</>
}

