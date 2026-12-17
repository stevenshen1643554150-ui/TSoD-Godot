import { useLayoutEffect, useRef } from 'react'
import { impactForDamage } from './impactMotion'
import { effectFrameClock } from './visualBudget'

type Brush = CanvasRenderingContext2D
const extent = 224
const sparks = Array.from({ length: 19 }, (_, index) => {
  const turn = index * 2.4 + .42 * Math.cos(index * 13.4)
  return { index, dx: Math.cos(turn), dy: Math.sin(turn), seed: (index * 7 % 19) / 19 }
})
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => 1 - (1 - clamp(x)) ** 2

// Each stamp fades inside its bounds. No separate compositing layers or
// blur passes are needed as the motes spread apart.
function stamp(c: Brush, x: number, y: number, radius: number, colors: string[], opacity: number) {
  if (opacity <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  colors.forEach((value, i) => g.addColorStop(i / (colors.length - 1), value))
  c.globalAlpha = clamp(opacity)
  c.fillStyle = g
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
}

export function paintContact(c: Brush, tier: number, t: number, reduced: boolean, angle = 0) {
  const size = [58, 74, 92][tier - 1]
  const glint = clamp(t / .76)
  const pulse = Math.min(ease(glint / .13), (1 - glint) / .87)
  if (reduced) {
    stamp(c, 0, 0, size * .6, ['#fffde6', '#ffce74ad', '#ffce7400'], Math.min(t / .15, (1 - t) / .28))
    return
  }
  const drift = ease(t / .98)
  for (let i = 0; i < [3, 5, 8][tier - 1]; i++) {
    const turn = i * 2.4 + .45
    const dist = (12 + i % 4 * 3) * tier * drift
    const radius = (12 + i % 3 * 5 + tier * 4) * (.1 + .675 * drift)
    stamp(c, Math.cos(turn) * dist, Math.sin(turn) * dist, radius,
      ['#dac5aaba', '#aa907da1', '#78645271', '#544d4636', '#544d4600'], Math.min(t * 5, 1 - drift))
  }
  // Local +X follows the strike. Two curling fronts travel out along the
  // struck edge while the faster fragments peel off in the opposite direction.
  const wave = clamp(t / .68)
  if (wave < 1) {
    const spread = ease(wave)
    const reach = size * (.18 + .83 * spread)
    const crest = size * (.05 + .20 * spread)
    const width = size * .14 * (1 - wave)
    stamp(c, 0, 0, reach * .68, ['#fffff8', '#ffce80bb', '#fc6c303d', '#ff632100'], pulse)
    for (const sign of [-1, 1]) {
      c.save()
      c.scale(1, sign)
      const wash = c.createLinearGradient(0, 0, 0, reach)
      wash.addColorStop(0, '#ffffed')
      wash.addColorStop(.24, '#ffe4a3')
      wash.addColorStop(.65, '#ff873bba')
      wash.addColorStop(1, '#ff652400')
      c.globalAlpha = pulse
      c.fillStyle = wash
      c.beginPath()
      c.moveTo(crest, 0)
      c.bezierCurveTo(crest, reach * .4, -crest * .5, reach * .79, -crest * 2.4, reach)
      c.quadraticCurveTo(crest - width, reach * .53, crest - width * 1.6, 0)
      c.fill()
      c.beginPath()
      c.moveTo(-width, 0)
      c.lineTo(-crest * .6, reach * .93)
      c.lineTo(width, 0)
      c.fill()
      c.restore()
    }
  }

  // Stagger the embers, decelerate them independently, and let the last
  // few drop in screen space, including when the attack comes from above.
  const gravityX = Math.sin(angle), gravityY = Math.cos(angle)
  const count = [8, 13, 19][tier - 1]
  for (const { index, dx, dy, seed } of sparks) {
    if (index >= count) break
    const p = clamp((t - seed * .075) / (.63 + .29 * seed))
    if (p <= 0 || p >= 1) continue
    const radius = size * (.44 + .55 * seed)
    const distance = radius * (1 - (1 - p) ** 2.5)
    const drop = p * p * size * .24
    const r = (1 + tier * .32 + seed) * (1 - p * .75)
    const tail = r * (1 + 8 * (1 - p) ** 2)
    c.save()
    c.translate(dx * distance + gravityX * drop, dy * distance + gravityY * drop)
    c.rotate(Math.atan2(dy * (1 - p) + gravityY * p * .44, dx * (1 - p) + gravityX * p * .44))
    c.globalAlpha = Math.min(1, p * 14, (1 - p) * 2.5)
    c.fillStyle = index % 3 ? '#ff973b' : '#ffc76a'
    c.beginPath()
    c.moveTo(-tail, 0)
    c.lineTo(-r, -r * .62)
    c.lineTo(r, 0)
    c.lineTo(-r, r * .62)
    c.fill()
    c.fillStyle = '#fff6d8'
    c.fillRect(-r, -r * .33, r * 1.55, r * .66)
    c.restore()
  }
}

export function AttackContactFlash({ angle, damage, delay, duration }: {
  angle: number; damage: number; delay: number; duration: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const tier = impactForDamage(damage).weight
  useLayoutEffect(() => {
    const canvas = ref.current
    const c = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !c) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = canvas.height = Math.round(extent * ratio)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const span = Math.max(1, duration - delay)
    const clock = canvas.animate([{}, {}], { delay, duration: span, fill: 'both' })
    const due = effectFrameClock()
    let handle = 0
    const draw = () => {
      const ms = Number(clock.currentTime) - delay
      if (ms >= span) {
        c.clearRect(0, 0, canvas.width, canvas.height)
        return
      }
      if (ms >= 0 && due(ms)) {
        c.clearRect(0, 0, canvas.width, canvas.height)
        c.save()
        c.translate(canvas.width / 2, canvas.height / 2)
        c.scale(canvas.width / extent, canvas.height / extent)
        c.rotate(angle)
        paintContact(c, tier, ms / span, reduced, angle)
        c.restore()
      }
      handle = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(handle)
      clock.cancel()
      canvas.width = canvas.height = 0
    }
  }, [angle, tier, delay, duration])
  return <canvas className="fx-attack-contact" data-contact-weight={tier} ref={ref} width={extent} height={extent} aria-hidden="true" />
}

