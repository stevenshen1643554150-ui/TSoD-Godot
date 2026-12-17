import { flushSync } from 'react-dom'
import { currentGraphicsQuality } from '../data/graphicsQuality'
import './page-motion.css'

export type PageDirection = 'enter' | 'back' | 'settle'

let revision = 0
let cancelMotion: (() => void) | undefined

function motionAllowed() {
  return document.visibilityState !== 'hidden' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function animateViewport(keyframes: Keyframe[], options: KeyframeAnimationOptions, surface = document.getElementById('root')) {
  const origin = `${window.scrollX + window.innerWidth / 2}px ${window.scrollY + window.innerHeight / 2}px`
  return surface?.animate?.(keyframes.map(frame => ({ ...frame, transformOrigin: origin })), options)
}

export function animatePageArrival(direction: PageDirection = 'enter') {
  if (!motionAllowed()) return
  if (currentGraphicsQuality() === 'smooth') {
    return document.getElementById('root')?.animate?.([{ opacity: 0 }, { opacity: 1 }],
      { duration: 140, easing: 'ease-out' })
  }
  const scale = direction === 'back' ? 1.12 : direction === 'settle' ? 1.045 : 1.025
  return animateViewport([
    { transform: `scale(${scale})`, opacity: 0 },
    { transform: 'none', opacity: 1 },
  ], { duration: direction === 'settle' ? 300 : 230, easing: 'cubic-bezier(.2,.72,.24,1)' })
}

export async function transitionPage(direction: PageDirection, commit: () => void) {
  const id = ++revision
  cancelMotion?.()
  cancelMotion = undefined
  if (!motionAllowed()) {
    commit()
    return true
  }

  const html = document.documentElement
  let committed = false
  const update = () => {
    if (revision !== id) return
    flushSync(commit)
    committed = true
  }

  let transition: ViewTransition | undefined
  if (currentGraphicsQuality() === 'smooth') {
    update()
    const incoming = animatePageArrival(direction)
    if (incoming) {
      cancelMotion = () => incoming.cancel()
      void incoming.finished.then(() => {
        if (revision === id) cancelMotion = undefined
      }, () => undefined)
    }
    return committed
  }
  if (typeof document.startViewTransition === 'function') {
    html.dataset.pageMotion = direction
    try { transition = document.startViewTransition(update) }
    catch { delete html.dataset.pageMotion }
  }
  if (transition) {
    const active = transition
    const clear = () => {
      if (revision !== id) return
      delete html.dataset.pageMotion
      cancelMotion = undefined
    }
    cancelMotion = () => {
      delete html.dataset.pageMotion
      active.skipTransition()
    }
    void active.ready.catch(() => undefined)
    void active.finished.then(clear, clear)
    await active.updateCallbackDone
    return committed
  }

  const scale = direction === 'back' ? .88 : direction === 'settle' ? 1.04 : 1.12
  const outgoing = animateViewport([
    { transform: 'none', opacity: 1 },
    { transform: `scale(${scale})`, opacity: .15 },
  ], { duration: direction === 'settle' ? 220 : 155, easing: 'ease-in', fill: 'forwards' },
  direction === 'settle' ? document.body : undefined)
  if (outgoing) {
    cancelMotion = () => outgoing.cancel()
    await outgoing.finished.catch(() => undefined)
  }
  if (revision !== id) return false
  outgoing?.cancel()
  update()
  const incoming = animatePageArrival(direction)
  cancelMotion = incoming && (() => incoming.cancel())
  void incoming?.finished.then(() => {
    if (revision === id) cancelMotion = undefined
  }, () => undefined)
  return committed
}
