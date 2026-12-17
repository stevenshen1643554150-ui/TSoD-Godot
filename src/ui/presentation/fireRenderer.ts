import type { FireJob } from './fire.worker'

// Keep at most one submitted frame and one replacement. Never replay a
// backlog of expired fire positions after a busy frame or a new target.
export function createFireRenderer(layer: HTMLCanvasElement) {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return
  const screen = document.createElement('canvas')
  const output = screen.getContext('bitmaprenderer')
  if (!output) return
  let worker: Worker
  try {
    worker = new Worker(new URL('./fire.worker.ts', import.meta.url), { type: 'module' })
  } catch { return }
  let ready = false, disposed = false, showing = false
  let pending: FireJob | undefined
  let epoch = 0, submitted: number | undefined
  function reset() {
    epoch++
    pending = undefined
    screen.remove()
    if (showing) layer.style.visibility = 'visible'
    showing = false
  }
  function dispose() {
    disposed = true
    reset()
    worker.terminate()
  }
  function submit(job: FireJob) {
    if (!ready || disposed) return false
    if (submitted !== undefined) pending = job
    else {
      submitted = epoch
      try { worker.postMessage(job) } catch { dispose(); return false }
    }
    return showing
  }
  worker.onerror = worker.onmessageerror = dispose
  worker.onmessage = ({ data }: MessageEvent<ImageBitmap | null>) => {
    if (!data) { ready = true; return }
    if (disposed || submitted !== epoch) data.close()
    else {
      if (!showing) {
        screen.className = 'combat-stream-sweep-surface'
        screen.style.cssText = layer.style.cssText
        screen.style.position = 'absolute'
        screen.style.pointerEvents = 'none'
        screen.width = data.width
        screen.height = data.height
        layer.after(screen)
        layer.style.visibility = 'hidden'
        showing = true
      }
      output.transferFromImageBitmap(data)
    }
    submitted = undefined
    if (pending) {
      const next = pending
      pending = undefined
      submit(next)
    }
  }
  return { submit, reset, dispose, get showing() { return showing } }
}
