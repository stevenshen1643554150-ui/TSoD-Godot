import { versionedArtwork } from './onlineArtworkCache'

export function startupArtwork() {
  const theme = getComputedStyle(document.documentElement)
  const wallpaper = theme.getPropertyValue('--hall-scene').trim() ||
    theme.getPropertyValue('--theme-hall-art').trim() || theme.getPropertyValue('--space-orbit').trim()
  const url = /^url\(["']?(.*?)["']?\)$/.exec(wallpaper)?.[1]
  return url && !url.startsWith('data:') ? [new URL(url, document.baseURI).href] : []
}

async function cacheArtwork(url: string, signal: AbortSignal, online: boolean) {
  const request = new AbortController()
  const cancel = () => request.abort()
  signal.addEventListener('abort', cancel, { once: true })
  const timeout = window.setTimeout(cancel, 45_000)
  try {
    const response = await fetch(url, { signal: request.signal, cache: online && versionedArtwork(url) ? 'force-cache' : 'default' })
    if (!response.ok) throw new Error(`Artwork HTTP ${response.status}`)
    const reader = response.body?.getReader()
    if (reader) {
      try {
        while (!(await reader.read()).done) { /* Drain the response into the browser's normal cache. */ }
      } finally { reader.releaseLock() }
    }
  } finally {
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}

export async function preloadArtwork(urls: readonly string[], signal: AbortSignal, onProgress: (count: number) => void, online = false) {
  const jobs = urls.values()
  const failed: string[] = []
  let completed = 0
  const concurrency = window.matchMedia('(pointer: coarse)').matches ? 3 : 6
  await Promise.all(Array.from({ length: Math.min(urls.length, concurrency) }, async () => {
    for (const url of jobs) {
      if (signal.aborted) return
      try { await cacheArtwork(url, signal, online) }
      catch { if (!signal.aborted) failed.push(url) }
      if (!signal.aborted) onProgress(++completed)
    }
  }))
  return failed
}
