import type { FrameId, TrailId } from '../data/playerCosmetics'
import { isRibbonTrail } from './plazaRibbonTrails'
import './avatar-cosmetics.css'

const trailGlyphs: Partial<Record<TrailId, string>> = { hearts: '♥', fragments: '✦' }
const frameGlyphs: Partial<Record<FrameId, string>> = {
  sun: '☀︎', hearts: '♥', stargazer: '✧',
}

export function AvatarDecoration({ frame }: { frame: FrameId }) {
  return <span className="avatar-decoration" data-frame={frame} aria-hidden="true"><i>{frameGlyphs[frame]}</i></span>
}

export function TrailPreview({ trail }: { trail: TrailId }) {
  const ribbon = isRibbonTrail(trail)
  return <span className="trail-preview" data-trail={trail} data-ribbon={ribbon || undefined} aria-hidden="true">
    {ribbon ? <i /> : [0, 1, 2, 3].map(step => <i key={step} data-step={step % 2}>{trailGlyphs[trail]}</i>)}
  </span>
}

export function addTrailParticle(layer: HTMLElement, trail: TrailId, x: number, y: number, angle: number, step: number) {
  const particle = document.createElement('i')
  particle.className = 'plaza-trail-particle'
  particle.dataset.trail = trail
  particle.dataset.step = String(step % 2)
  particle.style.left = `${x * 100}%`
  particle.style.top = `${y * 100}%`
  particle.style.setProperty('--trail-angle', `${angle}rad`)
  particle.style.setProperty('--trail-side', step % 2 ? '1' : '-1')
  particle.textContent = trailGlyphs[trail] ?? ''
  layer.append(particle)
  while (layer.childElementCount > 18) layer.firstElementChild?.remove()
  particle.addEventListener('animationend', () => particle.remove(), { once: true })
}
