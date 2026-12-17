import { useLayoutEffect, useRef } from 'react'
import { effectFrameClock } from './visualBudget'
import { beamContact, slashBreak, slashContact } from './defeat'

type Point = { x: number; y: number }
type Mode = 'slash' | 'card-beam' | 'skill-beam'
const ramp = (n: number) => Math.min(1, Math.max(0, n))
const tau = Math.PI * 2

// Draw in the local frame of the strike. One unit of 100 spans the victim's portrait.
function paint(c: CanvasRenderingContext2D, mode: Mode, t: number, length: number, hit: number, compact: boolean) {
  const slash = mode === 'slash', skill = mode === 'skill-beam'
  const tint = skill ? '#388aff' : slash ? '#ff643a' : '#ff7514'
  const edge = skill ? '#78faff' : slash ? '#ffe9b2' : '#ffd359'
  c.globalCompositeOperation = 'lighter'
  function glow(x: number, y: number, r: number, alpha: number) {
    if (alpha <= 0 || r <= 0) return
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(.14, edge + 'ca')
    g.addColorStop(.42, tint + '69')
    g.addColorStop(1, tint + '00')
    c.globalAlpha = ramp(alpha)
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function filament(x: number, y: number, end: number, dy: number, w: number, color: string, a: number) {
    c.globalAlpha = ramp(a)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo((x + end) * .5, (y + dy) * .5 - w, end, dy)
    c.quadraticCurveTo((x + end) * .5, (y + dy) * .5 + w, x, y)
    c.fill()
  }
  const strike = slash ? slashContact : beamContact
  const age = t - strike
  const power = ramp((t - (slash ? .17 : .21)) * 14) * ramp(((slash ? .46 : .68) - t) * 5)
  if (slash && age < 0) {
    // Converging metal glints anticipate the cut without covering the portrait.
    const u = ramp(t / strike)
    const light = Math.sin(Math.PI * u)
    for (const sign of [-1, 1]) {
      const x = hit + sign * (61 + 92 * (1-u)**2)
      filament(x, 0, x + sign * 72, 0, 1.1, edge, light)
      glow(x, 0, 11, light)
    }
  }
  if (!slash) {
    const charge = ramp((t - .015) * 5) * ramp((.41 - t) * 6)
    glow(0, 0, 85, charge)
    for (let i = 0; i < (skill ? 3 : 6); i++) {
      const a = t * 10 + tau * i / (skill ? 3 : 6)
      c.save()
      c.rotate(a)
      c.globalAlpha = charge
      c.strokeStyle = edge
      c.lineWidth = 1.2
      c.beginPath()
      const r = 12 + 27 * charge
      if (skill) c.ellipse(0, 0, r, r * .44, 0, 0, tau)
      else {
        c.translate(r, 0)
        c.moveTo(-12, 0); c.lineTo(0, -5); c.lineTo(12, 0); c.lineTo(0, 5); c.closePath()
        c.fillStyle = '#ff892171'; c.fill()
      }
      c.stroke()
      c.restore()
    }
    for (let i = 0; i < (compact ? 9 : 24); i++) {
      const p = (t * 4 + i * .618) % 1, a = i * 2.4 + t
      const x = Math.cos(a), y = Math.sin(a), r = 95 * (1 - p) ** 2
      filament(x * r, y * r, x * (r + 19), y * (r + 19), 1.9, edge, charge * Math.sin(p * Math.PI))
    }
  }
  if (power > 0) {
    const front = slash ? (age < 0 ? hit * ramp(1 + age / .065) : hit + (length - hit) * ramp(age / .065)) : length * ramp(1 + age / .07)
    const w = slash ? 7 : 13 + 2 * Math.sin(t * 90)
    const g = c.createLinearGradient(0, -w * 2, 0, w * 2)
    g.addColorStop(0, tint + '00'); g.addColorStop(.39, tint + '99'); g.addColorStop(.5, '#fff'); g.addColorStop(.61, tint + '99'); g.addColorStop(1, tint + '00')
    c.globalAlpha = power * .83
    c.fillStyle = g
    c.fillRect(0, -w * 2, front, w * 4)
    filament(0, 0, front, 0, w * .66, '#fff', power)
    glow(front, 0, 52, power)
    if (skill) {
      for (let j = 0; j < 3; j++) {
        c.strokeStyle = j ? '#97eaff' : '#b291ff'
        c.lineWidth = j ? 1.3 : 3
        c.globalAlpha = power * .83
        c.beginPath()
        for (let i = 0; i <= 64; i++) {
          const x = i / 64
          c.lineTo(x * front, Math.sin(x * 16 - t * 46 + j * tau / 3) * Math.sin(Math.PI * x) * 21)
        }
        c.stroke()
      }
    } else for (let j = 0; j < 12; j++) {
      const p = (j * .618 + t * 3) % 1, y = (j % 2 ? 1 : -1) * (3 + j * 1.1)
      filament(front * p * .68, y, front * p, y * .6, 1.3, edge, power * Math.sin(p * Math.PI))
    }
  }
  if (age < 0) return
  const echo = ramp(1 - age * 3)
  glow(hit, 0, 105, echo)
  if (!slash && t > .42) {
    // Residual motes leave the collapsing portrait after the beam has gone.
    for (let i = 0; i < (compact ? 12 : 32); i++) {
      const p = (t - .42 - (i % 7) * .028) / .37
      if (p <= 0 || p >= 1) continue
      const a = i * 2.4 + (skill ? p * 1.8 : 0)
      const r = 28 + p * (35 + i % 4 * 13)
      const x = hit + Math.cos(a) * r, y = Math.sin(a) * r
      const opacity = Math.sin(p * Math.PI) * (.7 + .3 * Math.cos(i + p * 18))
      glow(x, y, 5 + i % 6, opacity)
      filament(x - 3, y, x + 3, y, 1, edge, opacity)
    }
  }
  if (slash) {
    const score = ramp((.68 - t) * 22)
    const tension = ramp(age / (slashBreak - strike))
    // Fissures branch out from points on the actual cut just before separation.
    for (let i = 0; i < (compact ? 4 : 9); i++) {
      const p = ramp((tension - .24 - (i * .38197 % .46)) * 3)
      if (!p) continue
      const x = hit + (i * 37 % 80) - 40
      const side = i % 2 ? 1 : -1
      const bend = (i * 7 % 13) - 6
      const y = side * p * (8 + i * 11 % 19)
      const strength = score * (.4 + .6 * tension)
      filament(x, 0, x + bend, y * .48, 1.4, edge, strength)
      filament(x + bend, y * .48, x - bend * .45, y, .85, edge, strength)
      glow(x, 0, 6, strength)
    }
    filament(hit - 57, 0, hit + 57, 0, 6, tint, score * .56)
    filament(hit - 57, 0, hit + 57, 0, 1.7, '#fffbed', score)
    glow(hit, 0, 80, ramp(1 - Math.abs(t - slashBreak) * 18))
  }
  for (let i = 0; i < (compact ? 18 : 46); i++) {
    const p = (age - (i % 8) * .026) / (.21 + i % 6 * .051)
    if (p <= 0 || p >= 1) continue
    const a = i * 2.4 + (skill ? p * 1.3 : 0), r = (1 - (1 - p) ** 3) * (35 + i * 31 % 70)
    const x = hit + Math.cos(a) * r, y = Math.sin(a) * r
    const alpha = Math.sin(p * Math.PI)
    filament(x, y, x - Math.cos(a) * (1 - p) * 23, y - Math.sin(a) * (1 - p) * 23, 1 + i % 3, edge, alpha)
    if (i % 3 === 0) glow(x, y, 6, alpha)
  }
}

export function FinisherStroke({ origin, target, mode, duration, compact, span, localCut }: {
  origin: Point; target: Point & { portrait: number }; mode: Mode; duration: number; compact: boolean; span?: number; localCut?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const angle = Math.atan2(target.y - origin.y, target.x - origin.x)
  const hit = Math.hypot(target.x - origin.x, target.y - origin.y)
  const length = span ?? hit
  const unit = target.portrait / 100, pad = 115 * unit
  const width = length + 2 * pad, height = pad * 2
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas?.animate || duration <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const factor = Math.min(devicePixelRatio || 1, (compact ? 900 : 2048) / width)
    canvas.width = Math.ceil(width * factor)
    canvas.height = Math.ceil(height * factor)
    const c = canvas.getContext('2d', { willReadFrequently: true })
    if (!c) return
    const taper = localCut ? c.createLinearGradient(0,0,length / unit,0) : undefined
    if (taper) {
      taper.addColorStop(0, 'transparent')
      taper.addColorStop(.24, '#000')
      taper.addColorStop(.76, '#000')
      taper.addColorStop(1, 'transparent')
    }
    const clock = canvas.animate([{}, {}], { duration, fill: 'both' })
    const due = effectFrameClock()
    let frame = 0
    const render = () => {
      const ms = Number(clock.currentTime)
      const end = duration * (mode === 'slash' ? .72 : 1)
      if (ms < end) frame = requestAnimationFrame(render)
      if (!due(ms) && ms < end) return
      c.clearRect(0, 0, canvas.width, canvas.height)
      if (ms >= end) return
      c.save()
      c.scale(factor, factor)
      c.translate(pad, pad)
      c.scale(unit, unit)
      paint(c, mode, ms / duration, length / unit, hit / unit, compact)
      if (taper) {
        c.globalAlpha = 1
        c.globalCompositeOperation = 'destination-in'
        c.fillStyle = taper
        c.fillRect(-115,-115,length / unit + 230,230)
      }
      c.restore()
    }
    render()
    return () => { clock.cancel(); cancelAnimationFrame(frame) }
  }, [duration, width, height, mode, unit, pad, hit, length, compact, localCut])
  return <canvas aria-hidden="true" ref={ref} className={mode === 'slash' ? 'defeat-screen-slash' : 'defeat-beam'}
    style={{ position: 'absolute', zIndex: 2, left: origin.x, top: origin.y, width, height, translate: '-' + pad + 'px -50%', transformOrigin: pad + 'px 50%', rotate: angle + 'rad' }} />
}

