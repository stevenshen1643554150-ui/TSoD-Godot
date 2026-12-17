import { onRelease, policy } from '../performancePolicy'
import { idleImages } from '../idleImages'
import throws from './throws.webp'
import ale from './throw-ale.webp'
import cream from './throw-cream.webp'
import yolk from './throw-yolk.webp'
import splash from './throw-splash.webp'
import cloak from './reaper.webp'
import blade from './reaper-blade.webp'
import virgo from './light-virgo.webp'
import hole from './light-hole.webp'
import mordred from './light-mordred.webp'
import ray from './platinum-ray.webp'
import pillar from './platinum-column.webp'
import nova from './platinum-nova.webp'
import ring from './platinum-ring.webp'
import seal from './astrolabe.webp'
import flare from './seven-flare.webp'
import scars from './seven-scars.webp'
import sevenCut from './seven-cut.webp'
import halo from './accretion-halo.webp'
import horizon from './accretion-horizon.webp'
import orbit from './accretion.webp'

// Let opening cards and common actions finish first. Reuse completed
// finisher textures across matches and retry only failed downloads.
const artwork = new Map<string, HTMLImageElement>()
const textures = [throws, splash, yolk, ale, cream, cloak, blade, orbit, halo, horizon, sevenCut, scars, flare, seal, ray, pillar, nova, ring, virgo, hole, mordred]
onRelease(() => artwork.clear())
export function prepareFinisherArt() {
  if (!policy().effects) return
  if (typeof Image === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  return idleImages((policy().mode === 'ultra' ? textures : textures.slice(0, 5)).filter(url => !artwork.has(url)), 1800, (img, url) => artwork.set(url, img))
}
