import { onRelease } from './performancePolicy'
import { useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import { currentGraphicsQuality, subscribeGraphicsQuality, type GraphicsQuality } from '../data/graphicsQuality'

export type ArtworkSurface = 'icon' | 'avatar' | 'card' | 'board' | 'original'
type PreviewWidth = 256 | 512 | 768

const sizes = {
  icon: { smooth: 256, standard: 256, high: 256 },
  avatar: { smooth: 256, standard: 256, high: 512 },
  card: { smooth: 256, standard: 512, high: 512 },
  board: { smooth: 512, standard: 512, high: 768 },
} as const satisfies Record<Exclude<ArtworkSurface, 'original'>, Record<GraphicsQuality, PreviewWidth>>

export function previewArtworkUrl(url: string | undefined, width: PreviewWidth): string | undefined {
  if (!url || !url.startsWith('/')) return url
  const [pathname] = url.split(/[?#]/, 1)
  if (!/\.(avif|jpe?g|png|webp)$/i.test(pathname)) return url
  const sourceRoot = `${import.meta.env.BASE_URL}美术/卡绘/`
  if (pathname.startsWith(sourceRoot) || pathname.startsWith(encodeURI(sourceRoot))) {
    const source = url.split('#', 1)[0]
    return `${source}${source.includes('?') ? '&' : '?'}art-preview=${width}`
  }
  if (!import.meta.env.DEV && pathname.startsWith(`${import.meta.env.BASE_URL}assets/`)) {
    return `${pathname}.preview-${width}.webp`
  }
  return url
}

export function useGraphicsQuality() {
  return useSyncExternalStore(subscribeGraphicsQuality, currentGraphicsQuality, currentGraphicsQuality)
}

export function portraitWidth(pixels: number, quality: GraphicsQuality): PreviewWidth | 'original' {
  if (pixels > 768 && quality === 'high') return 'original'
  if (pixels > 512 && quality !== 'smooth') return 768
  if (pixels > 256 || quality === 'high') return 512
  return 256
}

// Keep only URLs. Decoded pixel lifetime stays under browser cache control.
const ready = new Map<string, string>()
onRelease(() => ready.clear())
export function rememberPreview(original: string, preview: string) {
  ready.delete(original)
  ready.set(original, preview)
  if (ready.size > 96) ready.delete(ready.keys().next().value!)
}

export function readyPreview(original: string) {
  return ready.get(original)
}

export function artworkForSurface(url: string | undefined, surface: ArtworkSurface, quality: GraphicsQuality, portraitPixels?: number) {
  const width = surface === 'original' ? 'original' : portraitPixels === undefined
    ? sizes[surface][quality] : portraitWidth(portraitPixels, quality)
  return width === 'original' ? url : previewArtworkUrl(url, width)
}

export function useArtworkPreview(url: string | undefined, surface: ArtworkSurface, portraitPixels?: number) {
  const preview = artworkForSurface(url, surface, useGraphicsQuality(), portraitPixels)
  const [failedPreview, setFailedPreview] = useState<string>()
  const src = preview === failedPreview ? url : preview
  return { src, onLoad: url && src && src !== url ? () => rememberPreview(url, src) : undefined, onError: (event: SyntheticEvent<HTMLImageElement>) => {
    if (src !== url) setFailedPreview(preview)
    else event.currentTarget.hidden = true
  } }
}
