import { useLayoutEffect, type RefObject } from 'react'

export function useLandscapeViewport(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = ref.current
    const viewport = window.visualViewport
    if (!element || !viewport) return
    const landscape = window.matchMedia('(orientation: landscape) and (pointer: coarse)')
    const sync = () => {
      if (landscape.matches && Math.abs(viewport.scale - 1) < .02) {
        element.style.setProperty('--game-visible-height', Math.floor(viewport.height) + 'px')
      } else {
        element.style.removeProperty('--game-visible-height')
      }
    }
    sync()
    viewport.addEventListener('resize', sync)
    window.addEventListener('resize', sync)
    landscape.addEventListener('change', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      window.removeEventListener('resize', sync)
      landscape.removeEventListener('change', sync)
      element.style.removeProperty('--game-visible-height')
    }
  }, [ref])
}
