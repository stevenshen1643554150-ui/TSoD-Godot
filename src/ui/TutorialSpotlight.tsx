import { usePageLayer } from './pageLayer'
import { useEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { tutorialCourseStep } from '../data/tutorialCourse'
import { BattleSpotlight, spotlightPadding } from './BattleSpotlight'

type Focus = NonNullable<NonNullable<ReturnType<typeof tutorialCourseStep>>['focus']>
const areas = {
  life: '.hero-life',
  lanes: '.battle-row :is(.unit-card, .landscape-unit-sidebar)',
  piles: '.resources, .portrait-pile-seat, .hand-tray',
  turn: '.turn, .hero-energy',
  hand: '.hand-tray [data-battle-hand-slot]',
  resources: '.energy-burden',
  keywords: '.battle-keywords',
} as const satisfies Record<Focus, string>

export function TutorialSpotlight({ board, focus, advance, pointToAction }: {
  board: RefObject<HTMLElement | null>; focus?: Focus; advance?: () => void; pointToAction: boolean
}) {
  const [openings, setOpenings] = useState<DOMRect[]>([])
  const [pointer, setPointer] = useState<{ x: number; y: number; below: boolean; surface: Element }>()
  useEffect(() => {
    const root = board.current
    if (!root) return

    const targetSelector = [focus && areas[focus], '[data-tutorial-focus]'].filter(Boolean).join(', ')
    const selector = `${targetSelector}, .tutorial-course-guide, .battle-action-failure`
    let frame: number | undefined
    const measure = () => {
      frame = undefined
      const observed = new Set([root, ...root.querySelectorAll<HTMLElement>(selector)])
      for (const previous of watching) if (!observed.has(previous)) observer.unobserve(previous)
      for (const element of observed) if (!watching.has(element)) observer.observe(element)
      watching = observed
      const visible = [...observed].filter(element => element !== root).flatMap(element => {
        const box = element.getBoundingClientRect()
        return box.width && box.height && getComputedStyle(element).visibility === 'visible' ? [{ element, box }] : []
      })
      setOpenings(visible.map(({ box }) => box))
      const target = pointToAction && (
        visible.find(({ element }) => element.matches('.unit-drawer button[data-tutorial-focus]')) ??
        visible.find(({ element }) => element.matches('.unit-card[data-tutorial-focus]')) ??
        visible.find(({ element }) => element.matches('[data-tutorial-focus]:not(:disabled, [aria-disabled="true"])'))
      )
      if (!target || target.box.bottom <= 0 || target.box.top >= window.innerHeight ||
        target.box.right <= 0 || target.box.left >= window.innerWidth) {
        setPointer(undefined)
        return
      }
      const { element, box } = target
      const below = box.top < 40 && box.bottom + 40 <= window.innerHeight
      setPointer({
        x: Math.max(14, Math.min(window.innerWidth - 14, (box.left + box.right) / 2)),
        y: Math.max(32, below ? box.bottom + 32 : box.top - 4),
        below,
        surface: element.closest('.unit-drawer:popover-open') ?? document.body,
      })
    }
    const schedule = () => { frame ??= requestAnimationFrame(measure) }
    let watching = new Set<HTMLElement>()
    const observer = new ResizeObserver(schedule)
    const changes = new MutationObserver(schedule)
    changes.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-tutorial-focus'] })
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    window.visualViewport?.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('scroll', schedule)
    measure()
    return () => {
      observer.disconnect()
      changes.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
      window.visualViewport?.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('scroll', schedule)
    }
  }, [board, focus, pointToAction])

  useEffect(() => {
    if (!advance || !openings.length) return
    const advanceFromShade = (event: MouseEvent) => {
      const { clientX, clientY, target } = event
      if (event.detail === 0 || event.button !== 0 || !(target instanceof Element) || target.closest('dialog[open]')) return
      if (!board.current?.contains(target) && target !== document.body && target !== document.documentElement) return
      if (openings.some(box => clientX >= box.left - spotlightPadding && clientX <= box.right + spotlightPadding &&
        clientY >= box.top - spotlightPadding && clientY <= box.bottom + spotlightPadding)) return
      event.preventDefault()
      event.stopPropagation()
      advance()
    }
    document.addEventListener('click', advanceFromShade, true)
    return () => document.removeEventListener('click', advanceFromShade, true)
  }, [advance, board, openings])

  usePageLayer('spotlight', openings.length > 0)
  return <>
    {openings.length > 0 && createPortal(<svg className="tutorial-spotlight" aria-hidden="true">
      <BattleSpotlight openings={openings} />
    </svg>, document.body)}
    {pointToAction && pointer && createPortal(
      <svg className="tutorial-action-pointer" aria-hidden="true" data-below={pointer.below || undefined}
        style={{ left: pointer.x, top: pointer.y }} viewBox="0 0 26 28">
        <path d="M8 3h10v12h6L13 26 2 15h6Z" fill="#ffda83" stroke="#382616" strokeWidth="2" strokeLinejoin="round" />
      </svg>, pointer.surface)}
  </>
}
