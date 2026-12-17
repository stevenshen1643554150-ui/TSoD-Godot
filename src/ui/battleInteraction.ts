import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { GameState } from '../engine/model'

type Point = { x: number; y: number }

// Keep the menu in its existing theme/stacking context, but measure in viewport
// coordinates so the fan angle and the projected unit corners are included.
export function useBattleMenu(id: string | undefined, close: () => void) {
  const dismiss = useRef(close)
  useLayoutEffect(() => { dismiss.current = close })
  useLayoutEffect(() => {
    if (!id) return
    function outside(e: Event) {
      if (!(e.target instanceof Element) || e.target.closest('[data-action-ui], dialog, [role="dialog"], .event-tester')) return
      dismiss.current()
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !(e.target instanceof Element && e.target.closest('dialog, [role="dialog"]'))) dismiss.current()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('click', outside, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('click', outside, true)
      document.removeEventListener('keydown', key)
    }
  }, [id])
  return useCallback((menu: HTMLElement | null) => {
    if (!menu || !id) return
    const board = menu.closest('.game')
    const anchor = Array.from(board?.querySelectorAll<HTMLElement>('[data-battle-anchor]') ?? [])
      .find(node => node.dataset.battleAnchor === id && node.getClientRects().length)
    if (!anchor) return
    let x = 0, y = 0
    const place = () => {
      const a = anchor.getBoundingClientRect()
      const box = menu.getBoundingClientRect()
      const edge = 8, gap = 10
      const w = document.documentElement.clientWidth, h = window.innerHeight
      const clamp = (n: number, max: number) => Math.max(edge, Math.min(n, max - edge))
      let left = a.left + (a.width - box.width) / 2
      let top = a.top - gap - box.height
      const right = a.right + gap
      const before = a.left - gap - box.width
      const beside = right + box.width <= w - edge || before >= edge
      if (beside && (anchor.matches('.unit-card') || top < edge)) {
        left = right + box.width <= w - edge ? right : before
        top = a.top + (a.height - box.height) / 2
      } else if (top < edge && h - a.bottom > a.top) {
        top = a.bottom + gap
      }
      x += clamp(left, w - box.width) - box.left
      y += clamp(top, h - box.height) - box.top
      menu.style.translate = x + 'px ' + y + 'px'
    }
    place()
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null
    resize?.observe(menu)
    resize?.observe(anchor)
    if (board) resize?.observe(board)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    anchor.addEventListener('transitionend', place)
    return () => {
      resize?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      anchor.removeEventListener('transitionend', place)
      menu.style.removeProperty('translate')
    }
  }, [id])
}

type Landing<T> = { visual: T; state: GameState; from: Point; to: Point; duration: number; resume?: () => void }

// Only the preview follows the pointer. Neither the engine nor hit testing uses
// the filtered coordinates, even if pointerup is the first sample after down.
export function useDragMotion<T>(off: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef<Point>({ x: 0, y: 0 })
  const shown = useRef(latest.current)
  const frame = useRef(0)
  const lastTime = useRef(0)
  const reduced = useRef(false)
  const pending = useRef<Landing<T> | undefined>(undefined)
  const [landing, setLanding] = useState<Landing<T>>()
  function paint(p: Point) {
    shown.current = p
    if (ref.current) ref.current.style.translate = 'calc(' + p.x + 'px - 50%) calc(' + p.y + 'px - 50%)'
  }
  function stop() {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }
  function begin(center: Point) {
    stop()
    reduced.current = off || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    latest.current = shown.current = center
    lastTime.current = performance.now()
  }
  function follow(now: number) {
    frame.current = 0
    if (!ref.current || pending.current) return
    const a = shown.current, b = latest.current
    const dx = b.x - a.x, dy = b.y - a.y
    const distance = Math.hypot(dx, dy)
    const dt = Math.min(20, Math.max(1, now - lastTime.current))
    lastTime.current = now
    if (reduced.current || distance < 1) return paint(b)
    // Short moves stay close to the cursor. Large gaps take multiple frames.
    const blend = 1 - Math.exp(-dt / Math.min(38, 6 + distance * .085))
    paint({ x: a.x + dx * blend, y: a.y + dy * blend })
    frame.current = requestAnimationFrame(follow)
  }
  function move(center: Point) {
    latest.current = center
    if (!frame.current) frame.current = requestAnimationFrame(follow)
  }
  function land(visual: T, state: GameState, to: Point) {
    stop()
    latest.current = to
    const from = shown.current
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    if (off || reduced.current || document.hidden || distance < 5) return
    const duration = Math.min(94, 23 + Math.sqrt(distance) * 2.45)
    pending.current = { visual, state, from, to, duration }
    setLanding(pending.current)
  }
  function afterLanding(play: () => void) {
    if (pending.current) pending.current.resume = play
    else play()
  }
  useLayoutEffect(() => {
    if (!landing) return
    const finish = () => {
      if (pending.current !== landing) return
      pending.current = undefined
      setLanding(undefined)
      landing.resume?.()
    }
    const node = ref.current
    if (off || !node || document.hidden) { finish(); return }
    const { from, to, duration } = landing
    // A cold frame can outlast the entire flight. Bound the distance advanced
    // per paint so a stalled first frame cannot skip straight to the drop.
    let previous = performance.now(), elapsed = 0
    paint(from)
    const advance = (now: number) => {
      if (pending.current !== landing) return
      elapsed += Math.min(elapsed === 0 ? 9 : 18, Math.max(0, now - previous))
      previous = now
      const t = Math.min(1, elapsed / duration)
      const progress = t * (1.35 - .35 * t)
      paint({ x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress })
      next = requestAnimationFrame(t === 1 ? finish : advance)
    }
    let next = requestAnimationFrame(advance)
    document.addEventListener('visibilitychange', finish)
    return () => {
      document.removeEventListener('visibilitychange', finish)
      cancelAnimationFrame(next)
      node.style.removeProperty('translate')
    }
  }, [landing, off])
  useLayoutEffect(() => stop, [])
  return { ref, begin, move, latest, shown, stop, land, landing, afterLanding }
}

// Reset the individual translate on handoff without touching the 3D transform.
export function useDragPreview<T>(motion: ReturnType<typeof useDragMotion<T>>, active: boolean) {
  useLayoutEffect(() => {
    if (!active) return
    const node = motion.ref.current
    const p = motion.shown.current
    if (node) node.style.translate = 'calc(' + p.x + 'px - 50%) calc(' + p.y + 'px - 50%)'
    if (motion.latest.current !== p) motion.move(motion.latest.current)
    return () => {
      motion.stop()
      node?.style.removeProperty('translate')
    }
  }, [active])
}
