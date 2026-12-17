import { useLayoutEffect, useRef } from 'react'
import { battleVisualBudget, effectFrameClock } from './visualBudget'
import { projectileContact, type VisualEffect } from './visualEffects'
import { isSkillRayEffect, skillRayColors } from './UtilityEffects'

type Ink = VisualEffect | 'damage' | 'guard' | 'death' | 'destroy' | 'heal' | 'energy' | 'break'
type Brush = CanvasRenderingContext2D
const tau = Math.PI * 2
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3
const seeds = Array.from({ length: 84 }, (_, i) => ({
  a: i * 2.399963,
  depth: ((i * 43 + 19) % 79) / 79,
  offset: ((i * 29 + 37) % 83) / 83,
  drift: ((i * 53 + 7) % 71) / 71,
}))

const palette: Partial<Record<Ink, string>> = {
  damage: '#ff5529',
  death: '#b480fc',
  guard: '#65cbff',
  destroy: '#ff7450',
  leave: '#bc96ff',
  enter: '#37dfff',
  wake: '#ffba45',
  energy: '#ffca54',
  heal: '#45ffae',
  'heal-green': '#33ffa4',
  'heal-gold': '#ffbd47',
  'buff-up': '#56fa89',
  'buff-gold': '#ffcb63',
  'debuff-down': '#ff6045',
  'debuff-black': '#874bd2',
  'drift-heart': '#ff5eae',
  'drift-soul': '#8edaff',
  mark: '#fb81f6',
  slash: '#ff913a',
  sword: '#679dff',
  claw: '#ff3326',
  'crimson-cut': '#ff2441',
  'rising-cross-cuts': '#bcbab7',
  fire: '#ff5314',
  poison: '#86f724',
  ice: '#47dcff',
  lightning: '#987aff',
  'judgement-lightning': '#408aff',
  'execution-lightning': '#993cff',
  laser: '#18e3ff',
  'water-sweep': '#43bfff',
  'block-break': '#52dbff',
  portal: '#9457ff',
  'crystal-ball': '#96b5ff',
  curse: '#af43fb',
  'rune-chain': '#d759ff',
  cloak: '#b98aff',
  blast: '#ff721c',
  'large-blast': '#ff5e15',
  'mushroom-blast': '#ff5018',
  'fist-stamp': '#ff4020',
  'fang-bite': '#fe3a58',
  meteor: '#ff7021',
  break: '#9deaff',
  frenzy: '#ff4b32',
  mute: '#67a3fc',
  unstun: '#57ebff',
  steal: '#fa60dd',
  'sniper-scan': '#42faa9',
}

export function lightColor(effect: Ink) {
  if (effect === 'skill-rays-black') return '#9165cf'
  return isSkillRayEffect(effect) ? skillRayColors[effect] : (palette[effect] ?? '#ffb450')
}

function glow(c: Brush, x: number, y: number, r: number, color: string, opacity: number) {
  if (opacity < 0.01 || r <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.34, color + '85')
  g.addColorStop(1, color + '00')
  c.globalAlpha = clamp(opacity)
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

function streak(
  c: Brush,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  color: string,
  opacity: number,
) {
  if (opacity <= 0) return
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.globalAlpha = clamp(opacity)
  c.fillStyle = color
  c.beginPath()
  c.moveTo(-length, 0)
  c.lineTo(0, width)
  c.lineTo(length * 0.28, 0)
  c.lineTo(0, -width)
  c.fill()
  c.restore()
}

// Work in card-relative coordinates. Time is normalized so replay speed and
// dropped frames do not change the path or the order of the impacts.
function contactTime(effect: Ink) {
  if (effect === 'repair') return .56
  if (effect === 'fang-bite') return .31
  if (effect === 'drift-heart' || effect === 'drift-soul') return .76
  return effect.startsWith('throw-') || effect === 'rapid-burst'
      ? projectileContact
      : effect === 'meteor'
        ? 0.42
        : effect === 'fire' || effect === 'ice' || effect === 'poison'
          ? 0.24
          : effect === 'arrow' || effect === 'keen'
            ? 0.3
            : effect === 'damage' || effect === 'break'
              ? 0
              : 0.12
}

export function illuminate(canvas: HTMLCanvasElement, effect: Ink, remaining: number, at?: {x:number; y:number; size:number}) {
  const board = canvas.closest('.game') ?? document.querySelector('.game [data-star-table]')
  if (!board || remaining <= 0) return []
  const source = at ?? canvas.getBoundingClientRect()
  const radius = 'size' in source ? source.size * 3.2 : source.width * .94
  const cx = 'size' in source ? source.x : source.left + source.width / 2
  const cy = 'size' in source ? source.y : source.top + source.height / 2
  if (!radius) return []
  const color = lightColor(effect)
  // Sample once at contact. Only the card edges facing the source catch its light.
  const cards = Array.from(board.querySelectorAll<HTMLElement>('.table-piece[data-rendered] + .piece-foil'))
    .map(face => {
      const rect = face.getBoundingClientRect()
      const x = cx - rect.left - rect.width / 2
      const y = cy - rect.top - rect.height / 2
      return { face, x, y, d: Math.hypot(x,y), size: rect.width }
    }).filter(card => card.size && card.d < radius).sort((a,b) => a.d - b.d).slice(0,4)
  const reactions: Animation[] = []
  const desk = board.querySelector<HTMLElement>('.star-table')
  const fallback = desk?.dispatchEvent(new CustomEvent('table-impact', {
    cancelable: true, detail: { cx, cy, radius, color, effect, remaining }
  }))
  if (desk && fallback && !desk.querySelector('.reflected-light')) {
    const rect = desk.getBoundingClientRect()
    const glow = document.createElement('span')
    glow.className = 'reflected-light'
    const width = Math.min(radius * 1.36, rect.width * .8, rect.height * 1.2)
    glow.style.cssText = 'left:'+(cx-rect.left)+'px;top:'+(cy-rect.top)+'px;width:'+width+'px;color:'+color
    desk.appendChild(glow)
    const pulse = glow.animate([{opacity:0,scale:.36},{opacity:.58,scale:.74,offset:.12},{opacity:0,scale:1}],
      {duration:Math.min(remaining,510),easing:'ease-out'})
    pulse.oncancel = pulse.onfinish = () => glow.remove()
    reactions.push(pulse)
  }
  return reactions.concat(cards.map(({face,x,y,d}) => {
    const falloff = Math.max(.18, .8 - d/radius * .62)
    const angle = Math.atan2(y,x) * 180/Math.PI + 90
    // Animate the tint within an already projected surface. Animating
    // opacity promotes a separate clipped render pass for every neighbour.
    const light = 'linear-gradient('+angle+'deg, transparent 62%, currentColor 100%)'
    const tint = color + Math.round(215*falloff).toString(16).padStart(2,'0')
    return face.animate([{backgroundImage:light,color:color+'00'}, {backgroundImage:light,color:tint,offset:.14},
      {backgroundImage:light,color:color+'00'}],
      {pseudoElement:'::before',duration:Math.min(remaining,460),easing:'ease-out'})
  }))
}

// The unit stays in its slot while dormant. Draw the retreating light above
// the label, in the same 300-unit coordinate system as the other impacts.
function paintDormancy(c: Brush, t: number, count: number) {
  const bloom = ease(t / .34)
  const fade = clamp((1 - t) / .32)
  const rise = ease((t - .55) / .54)
  const y = -12 - 20 * bloom - 23 * rise
  glow(c, 0, y, 65, '#6554cd', .84 * fade)
  glow(c, 0, 0, 62, '#fff3ce', .65 * (1 - bloom))
  // Broken arcs converge towards the seal, then unravel in opposite directions.
  c.save()
  c.translate(0, y)
  c.globalAlpha = fade * bloom
  c.lineCap = 'round'
  for (let i = 0; i < 2; i++) {
    const radius = 30 + 18 * (1 - bloom) + 10 * rise + i * 5
    const a = i * Math.PI + .35 + (1 - bloom) - rise
    c.strokeStyle = i ? '#c4bcff' : '#ffe5ae'
    c.lineWidth = i ? 1 : 1.7
    c.beginPath()
    c.arc(0, 0, radius, a, a + 2.45 * fade)
    c.stroke()
  }
  c.rotate(-.16 + .58 * (1 - bloom) - .42 * rise)
  const scale = (.48 + .52 * bloom) * (1 - .5 * rise)
  c.scale(scale, scale)
  const enamel = c.createLinearGradient(-18, -17, 8, 24)
  enamel.addColorStop(0, '#fff6db')
  enamel.addColorStop(.54, '#f2e6ff')
  enamel.addColorStop(1, '#9d84ed')
  c.fillStyle = enamel
  c.strokeStyle = '#fff6d8'
  c.lineWidth = 1.2
  c.beginPath()
  c.moveTo(-2, -22)
  c.bezierCurveTo(-35, -18, -23, 34, 8, 19)
  c.quadraticCurveTo(16, 16, 20, 6)
  c.bezierCurveTo(-2, 18, -15, -9, -2, -22)
  c.fill()
  c.stroke()
  const pulse = Math.sin(Math.PI * clamp((t - .12) / .72))
  glow(c, 9, -9, 17, '#ffdc82', pulse * fade)
  for (let i = 0; i < 4; i++) {
    streak(c, 9, -9, i * tau / 4, (i % 2 ? 14 : 9) * pulse, 2.8, '#fff8df', pulse * fade)
  }
  c.restore()

  for (let i = 0; i < Math.min(24, count); i++) {
    const {depth, drift, offset} = seeds[i]
    const p = clamp((t - offset * .28) / (.47 + .24 * depth))
    if (p <= 0 || p >= 1) continue
    const side = i % 2 ? 1 : -1
    const x = side * (13 + 36 * drift + 13 * Math.sin(p * 4 + depth) - p * 11)
    const top = 36 - 54 * depth - (66 + 32 * drift) * p * (.68 + .32 * p)
    const a = Math.sin(Math.PI * p) * fade
    streak(c, x, top, -1.57 + side * (.5 - p), 4 + depth * 12, 1 + drift * 2,
      i % 3 ? '#c5c1ff' : '#ffe8af', a * .88)
    streak(c, x, top, -1.57, 3, 1, '#ffffff', a)
  }
}

function paint(c: Brush, effect: Ink, t: number, count: number, strength: number) {
  if (effect === 'death') return paintDormancy(c, t, count)
  const color = lightColor(effect)
  const cut =
    effect === 'slash' ||
    effect === 'sword' ||
    effect === 'claw' ||
    effect === 'crimson-cut'
  const frost = effect === 'ice' || effect === 'break' || effect === 'block-break'
  const storm = effect.endsWith('lightning')
  const blast = effect.includes('blast') || effect === 'meteor'
  const lift = /^(heal|buff|wake|energy|enter|unstun|repair|drift)/.test(effect)
  const sink = /^(debuff|leave|curse|mute)/.test(effect)
  const magic = isSkillRayEffect(effect)
  const start = contactTime(effect)
  const p = clamp((t - start) / (1 - start))
  const fade = clamp((1 - p) * 3)
  const pulse = clamp(p * 14) * (1 - p) ** 3
  const slow = Math.sin(Math.PI * p)
  c.globalCompositeOperation = 'lighter'
  if (frost || storm || blast || effect === 'fire' || magic) {
    c.save()
    c.scale(1,.63)
    glow(c,0,18,142,color,.37*pulse + .12*slow)
    c.restore()
  }

  if (effect === 'portal') {
    const open = ease(t * 4) * ease((1 - t) * 5)
    c.scale(open, open)
    c.globalCompositeOperation = 'source-over'
    glow(c, 0, 0, 88, '#090422', 0.98)
    glow(c, 0, 0, 52, '#03021e', 1)
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < count * 2; i++) {
      const { a, depth, drift } = seeds[i]
      const r = 14 + 78 * ((depth + 1 - t * 0.86) % 1) ** 0.68
      const angle = a + 5 * t - r * 0.024
      c.beginPath()
      c.arc(0, 0, r, angle, angle + 0.12 + drift * 0.72)
      c.lineWidth = 0.25 + drift ** 5 * 1.8
      c.strokeStyle = i % 4 ? color : '#78ddff'
      c.globalAlpha = (0.12 + 0.6 * drift) * open
      c.stroke()
      glow(c, r * Math.cos(angle), r * Math.sin(angle), 4 + drift * 7, color, 0.6 * open)
    }
    return
  }
  if (t < start) {
    if (magic || lift) glow(c, 0, 0, 36 * (1 - t / start) + 8, color, t / start)
    return
  }
  glow(c, 0, 0, 75 * strength, color, 0.57 * pulse + 0.18 * slow)
  glow(c, 0, 0, 26 * strength, '#fff5d5', pulse)
  // A low spreading wake for heavy contact. Each arc loses mass as it
  // travels; small hits never grow into a solid ring around the card.
  if ((blast || effect === 'fist-stamp' || effect === 'damage' || effect === 'guard') && p < .7) {
    const age = p / .7
    const radius = (blast ? 126 : 83) * ease(age)
    c.save()
    c.scale(1,blast ? .54 : .78)
    c.strokeStyle = color
    c.lineCap = 'round'
    for(let i=0;i<8;i++){
      const {a,depth} = seeds[i]
      const angle = a + age * (.08 + depth * .21)
      c.globalAlpha = Math.sin(Math.PI*age) * (1-age) * .64
      c.lineWidth = .4 + 3 * depth * (1-age)
      c.beginPath()
      c.arc(0,0,radius*(.73+.26*depth),angle,angle+.18+.56*depth*(1-age))
      c.stroke()
    }
    c.restore()
  }
  if (effect === 'fire') {
    // Pointed tongues roll independently around a hotter central column.
    for (let i = 0; i < 9; i++) {
      const { offset, depth } = seeds[i]
      const x = (i - 4) * 8,
        y = 29 - Math.abs(x) * 0.32
      const phase = t * 18 + offset * tau
      const height = (94 - Math.abs(x) * 1.6) * (1 + 0.17 * Math.sin(phase)) * ease(p * 5)
      const bend = 13 * Math.sin(phase)
      c.beginPath()
      c.moveTo(x - 10, y)
      c.bezierCurveTo(x - 20, y - height * 0.42, x + bend + 7, y - height * 0.66, x + bend, y - height)
      c.bezierCurveTo(x + bend + 4, y - height * 0.68, x + 22, y - height * 0.3, x + 8, y)
      const g = c.createLinearGradient(x, y, x, y - height)
      g.addColorStop(0, '#ff440000')
      g.addColorStop(0.24, '#ffb427')
      g.addColorStop(0.62, '#ff420a')
      g.addColorStop(1, '#e42c0025')
      c.fillStyle = g
      c.globalAlpha = slow * (0.33 + 0.25 * depth)
      c.fill()
    }
  }
  if (cut || effect === 'damage' || blast || magic || storm) {
    const axis = cut ? -0.66 : -0.12
    for (let i = 0; i < 4; i++)
      streak(c, 0, 0, axis + (i * Math.PI) / 2, (i % 2 ? 25 : 86) * strength, 3.8 * pulse, '#fff6d5', pulse * 1.45)
  }
  if (cut) {
    const cuts = effect === 'claw' ? 3 : effect === 'sword' ? 2 : 1
    for (let i = 0; i < cuts; i++) {
      const u = clamp((p - i * (cuts === 3 ? 0.08 : 0.29)) / 0.66)
      if (!u || u === 1) continue
      c.save()
      c.rotate(cuts === 2 && i ? 0.78 : -0.69)
      c.translate(0, cuts === 3 ? (i - 1) * 15 : 0)
      const x = 89 - 178 * ease(u * 2.9)
      const trail = Math.min(89, x + 185 * (1 - u ** 2))
      const path = new Path2D()
      path.moveTo(x, 0)
      path.quadraticCurveTo((x + trail) / 2, -22 * (1 - u), trail, 0)
      path.quadraticCurveTo((x + trail) / 2, -3, x, 0)
      c.fillStyle = color
      c.globalAlpha = clamp(1.3 - u * 1.4)
      c.fill(path)
      c.strokeStyle = '#fff9ea'
      c.lineWidth = 1.5
      c.stroke(path)
      glow(c, x, 0, 16, color, 1 - u)
      c.restore()
    }
  }
  if (storm) {
    const frame = Math.floor(13 * p)
    for (let j = 0; j < 5; j++) {
      c.save()
      c.rotate(j * 1.26 + frame * 0.6)
      const bolt = new Path2D()
      bolt.moveTo(0, 0)
      for (let i = 1; i <= 9; i++) bolt.lineTo(i * (5 + j), 19 * (seeds[(i * 7 + j * 3 + frame) % 79].offset - 0.5))
      for (const width of [7, 3, 0.8]) {
        c.lineWidth = width
        c.strokeStyle = width < 1 ? '#ffffff' : color
        c.globalAlpha = (width > 4 ? 0.18 : width > 1 ? 0.5 : 0.98) * fade * (1 - p * 0.6)
        c.stroke(bolt)
      }
      c.restore()
    }
  }
  for (let i = 0; i < count; i++) {
    const { a, offset, drift, depth } = seeds[i]
    if (effect === 'fire' || effect === 'poison' || blast) {
      const age = (p * 1.72 + offset) % 1
      const x = (drift - 0.5) * (69 - 23 * age) + 11 * Math.sin(i + age * 5)
      const y = 31 - age * (64 + depth * 54)
      const opacity = slow * (1 - age)
      if (effect === 'poison') {
        glow(c, x, y, 18 + depth * 25, color, opacity * 0.23)
        c.beginPath()
        c.arc(x, y, 1 + depth ** 3 * 6, 0, tau)
        c.strokeStyle = '#e7ff83'
        c.lineWidth = 0.9
        c.globalAlpha = opacity
        c.stroke()
      } else {
        const heat = opacity * (blast ? 0.55 : 1)
        glow(c, x, y, 8 + depth * 19, color, heat * 0.84)
        glow(c, x, y, 4 + depth * 8, '#ffb420', heat * 0.8)
        streak(c, x, y, 1.57 + 0.32 * Math.sin(i + 5 * age), 11 + 27 * depth, 1 + 6 * depth, '#ff6313', heat * 0.65)
      }
    }
    const age = clamp((p - offset * 0.19) * 1.24)
    if (!age || age === 1) continue
    const velocity = (30 + depth * 67) * strength
    const r = velocity * (1 - (1 - age) ** 2)
    const alpha = clamp(age * 15) * clamp((1 - age) * 2.1)
    if (lift || sink) {
      const angle = a + age * 2.7
      const x = (19 + 30 * depth) * Math.cos(angle)
      const y = (sink ? 1 : -1) * ((age - 0.42) * 107 + Math.sin(angle) * 12)
      glow(c, x, y, 8 * depth + 3, color, alpha * 0.67)
      streak(c, x, y, Math.PI / 2, 4 + depth * 12, 1 + depth, '#fffce1', alpha)
      streak(c, x, y, 0, 3 + depth * 4, 0.7, '#fffce1', alpha)
      if (i % 3 === 0) glow(c, x, y, 16, color, alpha * 0.2)
    } else if (frost) {
      c.save()
      c.translate(Math.cos(a) * r, Math.sin(a) * r + age * age * 22)
      c.rotate(a + age * 3)
      const len = (3 + depth ** 2 * 16) * (1 - age * 0.65)
      glow(c, 0, 0, len * 1.3, color, 0.48 * alpha)
      streak(c, 0, 0, 0, len, len * 0.24, color, alpha)
      streak(c, 0, 0, 0.14, len, 0.8, '#edffff', alpha)
      c.restore()
    } else if (magic) {
      const d = p < 0.22 ? 1 - p / 0.22 : ease((p - 0.22) * 1.6)
      const x = Math.cos(a) * velocity * d,
        y = Math.sin(a) * velocity * d
      streak(c, x, y, a, 27 * (1 - age), 1.6, color, alpha)
      streak(c, x, y, a, 12 * (1 - age), 0.6, '#fff', alpha)
      glow(c, x, y, 8, color, 0.27 * alpha * d)
    } else if (effect !== 'poison') {
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r + (effect === 'fire' ? -50 : 34) * age ** 2
      streak(c, x, y, a, (5 + depth * 21) * (1 - age), 0.65 + drift, color, alpha)
      if (i % 2 === 0) glow(c, x, y, 7, color, 0.58 * alpha)
      streak(c, x, y, a, 3, 0.6, '#fffbd9', alpha)
    }
  }
}

let active = 0
export function ImpactLight({
  effect,
  x = 0,
  y = 0,
  size,
  duration,
  delay = 0,
  strength = 1,
  area = false,
}: {
  effect: Ink
  x?: number
  y?: number
  size: number
  duration: number
  delay?: number
  strength?: number
  area?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const span = size * 3
  useLayoutEffect(() => {
    const canvas = ref.current
    if (
      !canvas ||
      !canvas.animate ||
      duration <= 0 ||
      size <= 0 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return
    const budget = battleVisualBudget()
    if (budget.smooth || active >= (budget.compact ? 3 : 6)) return
    // The first additive damage burst can stall GPU rasterization for the
    // duration of the entire recoil. Use the same software path as slash.
    const software = effect === 'damage' || effect === 'rapid-burst' || effect.startsWith('throw-') ||
      effect === 'death' || effect === 'destroy' || effect === 'repair' || effect === 'energy' || effect === 'wake' ||
      effect === 'slash' || effect === 'sword'
    const ctx = canvas.getContext('2d', { willReadFrequently: software })
    if (!ctx) return
    const pixels = Math.ceil(
      Math.min(Math.sqrt(budget.maxCanvasPixels / 6), span * Math.min(budget.dpr, budget.maxCanvasScale)),
    )
    canvas.width = canvas.height = pixels
    const count = area || budget.compact ? 14 : budget.maxCanvasScale > 1.5 ? 40 : 27
    // Keep procedural frames on the same document timeline as the CSS artwork.
    const clock = canvas.animate([{}, {}], { duration, delay, fill: 'both' })
    let request = 0
    const due = effectFrameClock()
    let reflections: Animation[] | undefined
    const contact = duration * contactTime(effect)
    active++
    canvas.dataset.lit = ''
    const draw = () => {
      const elapsed = Number(clock.currentTime) - delay
      if (elapsed >= duration) {
        ctx.clearRect(0, 0, pixels, pixels)
        return
      }
      if (!reflections && !area && !budget.compact && elapsed >= contact) {
        reflections = illuminate(canvas,effect,duration-elapsed)
      }
      if (elapsed >= 0 && due(elapsed)) {
        ctx.clearRect(0, 0, pixels, pixels)
        ctx.save()
        ctx.translate(pixels / 2, pixels / 2)
        ctx.scale(pixels / 300, pixels / 300)
        paint(ctx, effect, elapsed / duration, count, strength)
        ctx.restore()
      }
      request = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      active--
      cancelAnimationFrame(request)
      reflections?.forEach(animation => animation.cancel())
      clock.cancel()
      delete canvas.dataset.lit
      canvas.width = canvas.height = 0
    }
  }, [effect, duration, delay, span, size, strength, area])
  return (
    <canvas
      aria-hidden="true"
      width={1}
      height={1}
      ref={ref}
      className="impact-light"
      data-material={effect}
      style={{ left: x, top: y, width: span, height: span }}
    />
  )
}
