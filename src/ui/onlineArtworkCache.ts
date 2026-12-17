const artworkStorageKey = 'tsod.preloaded-online-artwork.v1'
export function clearArtworkRecord() {
  try { localStorage.removeItem(artworkStorageKey); return true } catch { return false }
}
const storedLimit = 8192

export function versionedArtwork(url: string) {
  const { pathname, searchParams } = new URL(url)
  return /\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(pathname) ||
    pathname.includes('/legacy-cards/') && /^[a-f0-9]{20}$/.test(searchParams.get('v') ?? '')
}

function loadedArtwork(storage: Pick<Storage, 'getItem'>) {
  try {
    const value: unknown = JSON.parse(storage.getItem(artworkStorageKey) ?? '[]')
    return new Set(Array.isArray(value) ? value.filter((url): url is string => typeof url === 'string') : [])
  } catch { return new Set<string>() }
}

export function artworkStillNeeded(urls: readonly string[], storage: Pick<Storage, 'getItem'>) {
  const loaded = loadedArtwork(storage)
  return urls.filter(url => !versionedArtwork(url) || !loaded.has(url))
}

export function rememberArtwork(urls: readonly string[], storage: Pick<Storage, 'getItem' | 'setItem'>) {
  if (!urls.length) return
  const seen = loadedArtwork(storage)
  for (const url of urls) {
    if (!versionedArtwork(url)) continue
    seen.delete(url)
    seen.add(url)
  }
  try { storage.setItem(artworkStorageKey, JSON.stringify([...seen].slice(-storedLimit))) }
  catch { /* Continue without persistent preload tracking if browser storage is unavailable. */ }
}
