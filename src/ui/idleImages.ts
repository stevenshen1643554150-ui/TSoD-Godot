import { policy, onRelease, touchDevice } from './performancePolicy'
export function warmupLimits() {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  const limited = touchDevice() || policy().memory <= 8 || (navigator.hardwareConcurrency || 8) <= 4 || net?.effectiveType === '3g'
  return { skip: !!net?.saveData || /2g/.test(net?.effectiveType ?? ''), parallel: limited ? 1 : 2, count: limited ? 6 : 16 }
}

let inFlight = 0
const decoding = new Map<string, Promise<HTMLImageElement>>()
const hot = new Map<string, HTMLImageElement>()
let pixelBytes = 0
let generation = 0
const listeners = new Set<() => void>()
export function previewBytes() { return pixelBytes }
export function subscribePreviewBytes(update: () => void) {
  listeners.add(update)
  return () => { listeners.delete(update) }
}
export function clearThumbnails() {
  generation++
  hot.clear()
  pixelBytes = 0
  listeners.forEach(fn => fn())
}
onRelease(clearThumbnails)

// Use the browser HTTP cache for the long tail. Keep only a small recent
// working set alive so an idle decode can be reused by an incoming hand.
export function prepareImage(url: string, priority: 'low' | 'high' = 'low') {
  const cached = hot.get(url)
  if (cached) {
    hot.delete(url)
    hot.set(url, cached)
    return Promise.resolve(cached)
  }
  const pending = decoding.get(url)
  if (pending) return pending
  const epoch = generation
  const image = new Image()
  image.fetchPriority = priority
  image.decoding = 'async'
  inFlight++
  image.src = url
  const work = image.decode().then(() => {
    const bytes = image.naturalWidth * image.naturalHeight * 4
    const limit = epoch === generation ? policy().memory << 20 : 0
    if (bytes > 0 && bytes <= limit && /[?&]art-preview=|\.preview-\d+\.webp/.test(url)) {
      hot.set(url, image)
      pixelBytes += bytes
      while (pixelBytes > limit) {
        const [key, old] = hot.entries().next().value!
        hot.delete(key)
        pixelBytes -= old.naturalWidth * old.naturalHeight * 4
      }
      listeners.forEach(fn => fn())
    }
    return image
  }).finally(() => { inFlight--; decoding.delete(url) })
  decoding.set(url, work)
  return work
}

export function animating() {
  return !!document.querySelector('[data-attack-pose], [data-battle-animation], [data-mist-swap], [data-animation-busy="true"], [data-warming-paused]')
}

// One decode per idle callback. A hidden tab suspends the queue. Unmounting
// drops queued work without cancelling resources now shared with a live image.
export function idleImages(urls: readonly string[], delay: number, done: (image: HTMLImageElement, url: string) => void) {
  const { skip, parallel } = warmupLimits()
  if (skip || !urls.length) return
  if (typeof Image === 'undefined' || !Image.prototype.decode) return
  let cursor = 0, running = 0, stopped = false
  let idle: number | undefined, retry: number | undefined, frame: number | undefined
  const schedule = () => {
    if (stopped || cursor >= urls.length || running >= parallel || idle !== undefined || document.hidden) return
    if (frame !== undefined) return
    if (!window.requestAnimationFrame) { idle = window.setTimeout(next, 80); return }
    frame = window.requestAnimationFrame(start => {
      frame = window.requestAnimationFrame(now => {
        frame = undefined
        if (stopped) return
        if (now - start > 24) {
          window.clearTimeout(retry)
          retry = window.setTimeout(schedule, 400)
          return
        }
        idle = window.requestIdleCallback ? window.requestIdleCallback(next) : window.setTimeout(next, 80)
      })
    })
  }
  const next = (deadline?: IdleDeadline) => {
    idle = undefined
    if (stopped || document.hidden) return
    if (inFlight >= parallel || animating() || (deadline && deadline.timeRemaining() < 3)) {
      window.clearTimeout(retry)
      retry = window.setTimeout(schedule, 300)
      return
    }
    const url = urls[cursor++]
    running++
    void prepareImage(url).then(img => { if (!stopped) done(img, url) }, () => {}).finally(() => { running--; schedule() })
    schedule()
  }
  const timer = window.setTimeout(schedule, delay)
  document.addEventListener('visibilitychange', schedule)
  const off = onRelease(stop)
  function stop() {
    off()
    stopped = true
    window.clearTimeout(timer)
    window.clearTimeout(retry)
    document.removeEventListener('visibilitychange', schedule)
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    if (idle !== undefined) {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
  }
  return stop
}
