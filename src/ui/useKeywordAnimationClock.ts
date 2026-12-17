import { useLayoutEffect, type RefObject } from 'react'

const isKeywordAnimation = (name: string) => name.startsWith('keyword-') || name === 'taunt-corner-advance'

export function useKeywordAnimationClock(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const board = root.current
    if (!board || typeof board.getAnimations !== 'function' || window.matchMedia('(pointer: coarse)').matches) return
    const epoch = document.timeline.currentTime ?? 0
    const synchronized = new WeakSet<Animation>()
    let frame: number | undefined

    const schedule = () => {
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => {
        frame = undefined
        for (const animation of board.getAnimations({ subtree: true })) {
          if (!(animation instanceof CSSAnimation) || synchronized.has(animation) ||
              !isKeywordAnimation(animation.animationName) || animation.effect?.getTiming().iterations !== Infinity) continue
          // Keep the offsets within an effect while sharing the same clock across the board.
          animation.startTime = epoch
          synchronized.add(animation)
        }
      })
    }

    function onAnimationStart(event: AnimationEvent) {
      if (isKeywordAnimation(event.animationName)) schedule()
    }

    board.addEventListener('animationstart', onAnimationStart)
    schedule()
    return () => {
      board.removeEventListener('animationstart', onAnimationStart)
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [root])
}
