import { animationSpeedFactors, type AnimationSpeed } from '../data/animationSpeed'

type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function choiceDockTransform(panel: Bounds, dock: Bounds) {
  if (!panel.width || !panel.height || !dock.width || !dock.height) return
  const dx = dock.left + dock.width / 2 - (panel.left + panel.width / 2)
  const dy = dock.top + dock.height / 2 - (panel.top + panel.height / 2)
  const scale = Math.min(dock.width / panel.width, dock.height / panel.height, 1)
  return `translate(${dx}px, ${dy}px) scale(${scale})`
}

export function animateChoiceWindow(panel: HTMLElement, scrim: HTMLElement, dock: HTMLElement,
  direction: 'hide' | 'show', speed: AnimationSpeed, onFinish?: () => void) {
  const duration = Math.round(340 * animationSpeedFactors[speed])
  if (!duration || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const transform = choiceDockTransform(panel.getBoundingClientRect(), dock.getBoundingClientRect())
  if (!transform) return
  const backdrop = getComputedStyle(scrim).backgroundColor
  const opening = direction === 'show'
  const ordered = (visible: Keyframe, stashed: Keyframe) => opening ? [stashed, visible] : [visible, stashed]
  // Visibility is held for the flight. Outside it, the scrim follows the logical open state.
  const shell = scrim.animate(ordered({ backgroundColor: backdrop, visibility: 'visible' },
    { backgroundColor: 'transparent', visibility: 'visible' }), { duration, easing: 'ease-out' })
  const flight = panel.animate(ordered({ transform: 'none', opacity: 1 }, { transform, opacity: .26 }), {
    duration, easing: opening ? 'cubic-bezier(.2,.75,.18,1)' : 'cubic-bezier(.56,.06,.35,1)',
  })
  if (onFinish) flight.onfinish = onFinish
  return () => { flight.onfinish = null; shell.cancel(); flight.cancel() }
}
