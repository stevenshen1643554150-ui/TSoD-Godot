import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { DropRect } from './battleGestures'
import { t } from './language'
import './battle-drop-guides.css'

export type DropGuide = { bounds: DropRect; action: 'play' | 'attack' | 'swap' | 'enter' | 'wake' | 'ability' | 'pass' }

const labels = {
  play: '出牌', attack: '攻击', swap: '换位', enter: '入场', wake: '提前唤醒', ability: '主动技能', pass: '传递',
}

export function intersectDropRect(a: DropRect, b: DropRect): DropRect {
  return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }
}

export const dropViewport = (): DropRect => ({ left: 0, top: 0, right: document.documentElement.clientWidth, bottom: window.innerHeight })
const hasArea = (bounds: DropRect) => bounds.right > bounds.left && bounds.bottom > bounds.top

export function aboveHandDropRect(area: DropRect, handTop: number): DropRect {
  return { ...area, bottom: Math.min(area.bottom, handTop) }
}

export function BattleDropGuides({ board, measure }: { board: HTMLElement | null; measure: () => DropGuide[] }) {
  const [guides, setGuides] = useState<DropGuide[]>([])
  const measureRef = useRef(measure)
  useLayoutEffect(() => {
    measureRef.current = measure
    update()
  }, [measure])

  function update() {
    const viewport = dropViewport()
    const next = measureRef.current().map(guide => ({ ...guide, bounds: intersectDropRect(guide.bounds, viewport) }))
      .filter(guide => hasArea(guide.bounds))
    setGuides(current => next.length === current.length && next.every(({ bounds, action }, index) => {
      const previous = current[index]
      return action === previous.action && bounds.left === previous.bounds.left && bounds.right === previous.bounds.right &&
        bounds.top === previous.bounds.top && bounds.bottom === previous.bounds.bottom
    }) ? current : next)
  }

  useLayoutEffect(() => {
    const resize = board && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (board) resize?.observe(board)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      resize?.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [board])

  return createPortal(<div className="battle-drop-guides" aria-hidden="true">
    {guides.map(({ action, bounds }, index) => <div key={index} data-drop-guide={action}
      style={{ left: bounds.left, top: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top }}>
      {bounds.right - bounds.left > 42 && bounds.bottom - bounds.top > 24 && <span>{t(labels[action])}</span>}
    </div>)}
  </div>, document.body)
}
