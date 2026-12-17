export const graphicsQualities = ['smooth', 'standard', 'high'] as const
export type GraphicsQuality = typeof graphicsQualities[number]

export const graphicsQualityStorageKey = 'dimension-summon.graphics-quality'
const qualityListeners = new Set<() => void>()

export function subscribeGraphicsQuality(listener: () => void) {
  qualityListeners.add(listener)
  return () => { qualityListeners.delete(listener) }
}

export function storedGraphicsQuality(storage?: Pick<Storage, 'getItem'>): GraphicsQuality {
  try {
    const value = (storage ?? localStorage).getItem(graphicsQualityStorageKey)
    if (value === 'smooth' || value === 'high') return value
  } catch { /* Use the default when browser storage is unavailable. */ }
  return 'standard'
}

export function applyGraphicsQuality(quality = storedGraphicsQuality()) {
  document.documentElement.dataset.graphicsQuality = quality
  for (const listener of qualityListeners) listener()
}

export function currentGraphicsQuality(): GraphicsQuality {
  const quality = typeof document === 'undefined' ? undefined : document.documentElement.dataset.graphicsQuality
  return quality === 'smooth' || quality === 'high' ? quality : 'standard'
}

export function saveGraphicsQuality(quality: GraphicsQuality) {
  applyGraphicsQuality(quality)
  try { localStorage.setItem(graphicsQualityStorageKey, quality) }
  catch { /* Keep the choice active for this page. */ }
}
