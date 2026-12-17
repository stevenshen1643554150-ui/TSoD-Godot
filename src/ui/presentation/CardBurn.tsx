import { plume } from './thermal'
import { useLayoutEffect, useRef } from 'react'
import { battleVisualBudget, effectFrameClock } from './visualBudget'

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const fract = (n: number) => n - Math.floor(n)
const random = (n: number) => fract(Math.sin(n * 371.71 + 8.2) * 43758.5453)
const noise = Float32Array.from({ length: 4096 }, (_, i) => random(i) - 0.5)
function sample(x: number, y: number) {
  const u = Math.floor(x),
    v = Math.floor(y)
  const a = (x - u) ** 2 * (3 - 2 * (x - u)),
    b = (y - v) ** 2 * (3 - 2 * (y - v))
  const i = (v & 63) << 6,
    j = ((v + 1) & 63) << 6
  const l = u & 63,
    r = (u + 1) & 63
  return (noise[i + l] * (1 - a) + noise[i + r] * a) * (1 - b) + (noise[j + l] * (1 - a) + noise[j + r] * a) * b
}

// Normalised height of the char line. Leave the last quarter for cooling ash.
export function burnFront(x: number, t: number) {
  return (
    1.39 -
    1.96 * t -
    0.28 * x +
    0.044 * Math.sin(10 * x + 4 * t) +
    0.09 * sample(x * 8, t * 5) +
    0.031 * sample(x * 22, t * 9) +
    0.012 * sample(x * 78, t * 14)
  )
}

const embers = Array.from({ length: 66 }, (_, i) => {
  const x = random(i)
  const birth = 0.08 + 0.56 * random(i + 80)
  return {
    x,
    birth,
    y: clamp(burnFront(x, birth)),
    drift: random(i + 160) - 0.5,
    life: 0.14 + 0.19 * random(i + 240),
    speed: random(i + 320),
  }
})

function paint(c: CanvasRenderingContext2D, card: HTMLElement, t: number, compact: boolean) {
  const w = c.canvas.width,
    h = c.canvas.height
  const width = (w * 2) / 3,
    height = (width * 4) / 3
  const ox = w / 2 - width / 2,
    oy = h / 2 - height / 2
  c.clearRect(0, 0, w, h)
  const points = ['0 0', '100% 0']
  const step = compact ? 2 : 1
  for (let i = 100; i >= 0; i -= step) points.push(i + '% ' + (clamp(burnFront(i / 100, t)) * 100).toFixed(2) + '%')
  card.style.clipPath = 'polygon(' + points.join(',') + ')'

  // Ribbon paths are sampled from the same boundary as the clipped print.
  // Limit work to the live segments of the edge, including the final corner.
  if (t < .83) {
    const seam = new Path2D()
    const tips = new Path2D()
    const stride = compact ? 4 : 2
    let visible = false
    for (let i=0; i<=100; i+=stride) {
      const u = i/100
      const front = burnFront(u,t)
      if (front < -.02 || front > 1.02) {
        visible = false
        continue
      }
      const x = ox+u*width
      const y = oy+front*height
      if (!visible) seam.moveTo(x,y)
      else seam.lineTo(x,y)
      visible = true
      const flick = .6+sample(u*12,t*12)
      const length = width*(.015+.138*flick*flick)
      const curl = width*sample(u*6,t*8)*.16
      const r = width*.029
      tips.moveTo(x-r,y)
      tips.quadraticCurveTo(x+curl*.2,y-length*.32,x+curl,y-length)
      tips.quadraticCurveTo(x+curl*.6,y-length*.19,x+r,y)
      tips.closePath()
    }
    c.save()
    c.globalAlpha = clamp((.81-t)*18)
    c.lineJoin = c.lineCap = 'round'
    c.strokeStyle = '#380f0cc9'
    c.lineWidth = width*.062
    c.stroke(seam)
    c.fillStyle = '#ff561879'
    c.fill(tips)
    const count = compact ? 10 : 21
    for (let i=0;i<count;i++) {
      const u = (i+.5)/count
      const age = (t*4.4+random(i+33))%1
      const birth = t-age*.105
      const y = burnFront(u,birth)
      if (y<0 || y>1) continue
      const r = width*(.047+.079*random(i+19))
      const weight = Math.sin(Math.PI*age)
      const curl = sample(u*6,t*8)
      const px = ox+u*width+r*curl*age
      const py = oy+y*height
      plume(c,'flame',age,px,py-height*age*.29,r,r*1.72,curl,weight*.87)
      if (!compact && i%3===0) plume(c,'ash',age,px,py-height*age*.39,r*1.6,r*2,curl,weight*.45)
    }
    c.globalCompositeOperation = 'lighter'
    for (const [thickness,ink] of [[.094,'#ff44002b'],[.043,'#ff670062'],[.019,'#ffad36dc'],[.006,'#fff6b8']] as const) {
      c.strokeStyle = ink
      c.lineWidth = Math.max(.8,width*thickness)
      c.stroke(seam)
    }
    c.restore()
  }

  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < (compact ? 26 : embers.length); i++) {
    const e = embers[i]
    const p = (t - e.birth) / e.life
    if (p < 0 || p >= 1) continue
    const x = ox + width * (e.x + p * e.drift * 0.27 + 0.025 * Math.sin(p * 6 + e.x * 11))
    const y = oy + height * (e.y - p * (0.16 + 0.26 * e.speed))
    const size = ((1 - p) * (0.7 + e.speed) * width) / 170
    c.globalAlpha = clamp(p * 10) * (1 - p)
    c.fillStyle = '#ff521b68'
    c.beginPath()
    c.arc(x, y, size * 2.7, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#ffdc78'
    c.fillRect(x - size * 0.5, y, size, 2.7 * size)
  }
  c.restore()
}

export function CardBurn() {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const card = canvas?.parentElement?.querySelector<HTMLElement>('.fx-process-intact')
    if (!canvas || !card || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const c = canvas.getContext('2d')
    const effect = card.getAnimations?.().find((a) => 'animationName' in a && a.animationName === 'burn-away')?.effect
    if (!c || !effect) return
    const { compact } = battleVisualBudget()
    canvas.width = compact ? 186 : 330
    canvas.height = canvas.width * 2
    const ready = effectFrameClock()
    let raf = 0
    const tick = (now: number) => {
      const t = effect.getComputedTiming().progress
      if (typeof t !== 'number' || t >= 0.97) {
        c.clearRect(0, 0, canvas.width, canvas.height)
        return
      }
      if (ready(now)) paint(c, card, t, compact)
      raf = requestAnimationFrame(tick)
    }
    const start = (event?: AnimationEvent) => {
      if (!raf && (!event || event.target === card)) raf = requestAnimationFrame(tick)
    }
    card.addEventListener('animationstart', start)
    if (Number(effect.getComputedTiming().progress) > 0) start()
    return () => {
      cancelAnimationFrame(raf)
      card.removeEventListener('animationstart', start)
      card.style.removeProperty('clip-path')
    }
  }, [])
  return <canvas className="fx-card-burn-edge" ref={ref} aria-hidden="true" />
}
