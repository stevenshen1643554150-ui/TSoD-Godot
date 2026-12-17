import { onRelease } from '../performancePolicy'
import { useState, type CSSProperties, type ReactNode } from 'react'
import './glow-replacement.css'
import halo from './entry-halo.webp'

// Keep the procedural cover when the first reveal beats the download.
// Only change the source between effects, never half way through a reveal.
let prepared: HTMLImageElement | undefined
onRelease(() => { prepared = undefined })
export function prepareEntryHalo() {
  if (prepared || typeof Image === 'undefined') return
  const image = new Image()
  prepared = image
  image.onerror = () => { prepared = undefined }
  image.src = halo
  void image.decode?.().catch(() => undefined)
}

export const glowUnitReveal = { start: .60, end: .84 }

export function GlowReplacement({ at, duration, outgoing, incoming, player = false, liveHandoff = false }: {
  at: { x: number; y: number; width: number; height: number }; duration: number
  outgoing?: ReactNode; incoming?: ReactNode; player?: boolean; liveHandoff?: boolean
}) {
  const [useTexture] = useState(() => !!(prepared?.complete && prepared.naturalWidth))
  return <div className="replacement-glow" data-effect="replacement-glow" data-player={player || undefined} data-live-handoff={liveHandoff || undefined} aria-hidden="true"
    style={{ left: at.x, top: at.y, width: at.width, height: at.height,
      '--glow-time': `${duration}ms`, '--glow-size': `${Math.max(120, Math.hypot(at.width, at.height) * 1.65)}px`,
      '--glow-reveal-at': `${duration * glowUnitReveal.start}ms`,
      '--glow-reveal-time': `${duration * (glowUnitReveal.end - glowUnitReveal.start)}ms`,
    } as CSSProperties}>
    {outgoing && <span className="replacement-glow-card replacement-glow-old">{outgoing}</span>}
    {incoming && <span className="replacement-glow-card replacement-glow-new">{incoming}</span>}
    <span className="replacement-glow-light" style={useTexture
      ? { backgroundImage: `url("${halo}")`, backgroundSize:'100% 100%' } : undefined} />
  </div>
}
