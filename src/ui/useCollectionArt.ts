import { usePolicy } from './performancePolicy'
import { clearThumbnails } from './idleImages'
import { useEffect, useRef } from 'react'
import { useGraphicsQuality } from './artworkPreview'
import { idleImages, warmupLimits } from './idleImages'

// Native lazy loading handles the full pool. Decode the next row or two
// without measuring every card on each scroll or warming a filtered-out pack.
export function useCollectionArt(pool: string) {
  const ref = useRef<HTMLDivElement>(null)
  const { cards } = usePolicy()
  useEffect(() => clearThumbnails, [])
  const quality = useGraphicsQuality()
  useEffect(() => {
    const grid = ref.current
    if (!grid || typeof IntersectionObserver === 'undefined') return
    const near = new Set<HTMLImageElement>()
    const limits = warmupLimits()
    let stop: (() => void) | undefined
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const img = entry.target as HTMLImageElement
        if (entry.isIntersecting) near.add(img)
        else near.delete(img)
      }
      stop?.()
      if (!cards || limits.skip) return
      const urls = [...near].filter(i => !i.complete && i.src && i.src.startsWith(location.origin + '/')).map(i => i.src)
      stop = idleImages(urls.slice(0, limits.count), 70, () => {})
    }, { rootMargin: '220px 0px', scrollMargin: '220px 0px' } as IntersectionObserverInit)
    const visible = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const img = entry.target as HTMLImageElement
        img.fetchPriority = 'high'
        img.loading = 'eager'
        visible.unobserve(img)
      }
    })
    for (const img of grid.querySelectorAll<HTMLImageElement>('.collection-card img')) {
      visible.observe(img)
      if (cards) observer.observe(img)
    }
    return () => { observer.disconnect(); visible.disconnect(); stop?.() }
  }, [pool, quality, cards])
  return ref
}
