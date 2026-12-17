import { onRelease, policy } from './performancePolicy'
import { useEffect, useState } from 'react'
import { previewArtworkUrl, readyPreview, rememberPreview } from './artworkPreview'

const originals = new Map<string, HTMLImageElement>()
let generation = 0
onRelease(() => { generation++; originals.clear() })

// Mount with key={src}. Keep the thumbnail until the original has actually
// decoded. Updating the visible image's src earlier can clear its bitmap.
export function OriginalArtwork({ src, alt = '' }: { src: string; alt?: string }) {
  const [preview] = useState(() => {
    const cached = readyPreview(src)
    if (cached || typeof navigator === 'undefined') return cached
    const network = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (network?.saveData) return
    const small = previewArtworkUrl(src, 256)
    return small !== src ? small : undefined
  })
  const [full, setFull] = useState(!preview)
  useEffect(() => {
    if (!preview) return
    if (originals.has(src)) { setFull(true); return }
    const epoch = generation
    let current = true
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    void image.decode().then(() => {
      if (!current) return
      setFull(true)
      if (epoch === generation && policy().originals && image.naturalWidth * image.naturalHeight <= 4194304) {
        originals.clear()
        originals.set(src, image)
      }
    }, () => {})
    return () => { current = false; if (!image.complete) image.removeAttribute('src') }
  }, [src, preview])
  return <img src={full ? src : preview} alt={alt} draggable={false} decoding="async"
    onLoad={!full && preview ? () => rememberPreview(src, preview) : undefined}
    onError={event => {
      if (!full) setFull(true)
      else event.currentTarget.hidden = true
    }} />
}
