import { memo, useLayoutEffect, useRef } from 'react'
import { animationSpeedFactors, isAnimationSpeed } from '../../data/animationSpeed'

type Reading = { seat: string; health: number; maximum: number }

// Only mark the visible interval that changed, including partial overkill
// and overhealing. Seat changes and cap changes establish a new baseline.
export function lifeInterval(before: Reading, after: Reading) {
  const max = after.maximum
  if (max <= 0 || before.maximum !== max || before.seat !== after.seat) return
  const start = Math.min(max, Math.max(0, before.health))
  const end = Math.min(max, Math.max(0, after.health))
  if (start === end) return
  return {
    left: Math.min(start, end) / max * 100,
    width: Math.abs(start - end) / max * 100,
    heal: end > start,
  }
}

export const LifeChange = memo(function LifeChange(reading: Reading) {
  const surface = useRef<HTMLSpanElement>(null)
  const previous = useRef(reading)
  useLayoutEffect(() => {
    const delta = lifeInterval(previous.current, reading)
    previous.current = reading
    const node = surface.current
    if (!delta || !node?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const speed = node.closest<HTMLElement>('.game')?.dataset.battleSpeed
    const factor = speed && isAnimationSpeed(speed) ? animationSpeedFactors[speed] : 1
    if (!factor) return
    node.style.left = delta.left + '%'
    node.style.width = delta.width + '%'
    node.dataset.change = delta.heal ? 'heal' : 'hit'
    const flash = node.animate(delta.heal ? [
      { opacity: .5, transform: 'scaleX(0)' },
      { opacity: .86, transform: 'scaleX(1)', offset: .38 },
      { opacity: 0, transform: 'scaleX(1)' },
    ] : [
      { opacity: .92, transform: 'scaleX(1)' },
      { opacity: .74, transform: 'scaleX(1)', offset: .35 },
      { opacity: 0, transform: 'scaleX(0)' },
    ], { id: 'life-change', duration: 540 * factor, easing: 'ease-out' })
    return () => flash.cancel()
  }, [reading.seat, reading.health, reading.maximum])
  return <span className="life-change" aria-hidden="true" ref={surface} />
})

