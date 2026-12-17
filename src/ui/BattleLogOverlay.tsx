import { PageLayer } from './pageLayer'
import { useId, useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { CardDefinition } from '../engine/model'
import type { LogCard, PlayerId } from '../engine/events'
import { cardGlyph, GameCardPicture } from './CardPreview'
import type { LogImpact, LogKind, LogTone } from './battleLog'
import { battleAnchors } from './presentation/playback'
import { zone } from './presentation/records'
import { BattleSpotlight } from './BattleSpotlight'

const colors: Record<LogTone, string> = { attack: '#ff626b', skill: '#ffd36e', card: '#54b5ff', other: '#f0f3f5' }
const center = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 })

function arrow(from: DOMRect, to: DOMRect, offset: number) {
  const start = center(from)
  const end = center(to)
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (length < 8) return undefined
  const x = dx / length
  const y = dy / length
  const radius = (box: DOMRect) => Math.min(Math.abs(box.width / (2 * x)), Math.abs(box.height / (2 * y)))
  const a = Math.min(length / 3, radius(from) * .75)
  const b = Math.min(length / 3, radius(to) + 3)
  const sx = start.x + a * x
  const sy = start.y + a * y
  const tx = end.x - b * x
  const ty = end.y - b * y
  return `M ${sx} ${sy} Q ${(sx + tx) / 2 - y * offset} ${(sy + ty) / 2 + x * offset} ${tx} ${ty}`
}

export type LogArtwork = { card: CardDefinition; action: LogCard['action']; kind: LogKind; owner: PlayerId }

export function BattleLogOverlay({ board, impacts, artwork, actor }: {
  board: RefObject<HTMLElement | null>; impacts: LogImpact[]; artwork?: LogArtwork; actor?: PlayerId
}) {
  const marker = useId()
  const [positions, setPositions] = useState(() => battleAnchors(null))
  const [rail, setRail] = useState<DOMRect>()
  useLayoutEffect(() => {
    const root = board.current
    if (!root || (!impacts.length && !artwork && !actor)) return
    const measure = () => {
      setPositions(battleAnchors(root))
      setRail(root.querySelector('.battle-side > .log, .team-log')?.getBoundingClientRect())
    }
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [board, impacts, artwork, actor])
  const origin = artwork && zone(artwork.owner, artwork.kind === 'IMAGE_ACTIVATE' ? 'image' :
    artwork.kind === 'CIPHER_TRIGGER' ? 'cipher' : artwork.action === 'discard' ? 'discard' :
    artwork.action === 'draw' || artwork.action === 'inspect' ? 'deck' : 'hand')
  const originBox = origin ? positions.get(origin) : undefined
  const actorBox = actor ? positions.get(actor) : undefined
  if (!impacts.length && !originBox && !actorBox) return null
  const targets = new Map<string, LogImpact[]>()
  for (const impact of impacts) {
    const group = targets.get(impact.target)
    if (group) group.push(impact)
    else targets.set(impact.target, [impact])
  }
  const spotlight = [...new Set(impacts.flatMap(({ source, target }) => [source, target]))]
    .map(id => positions.get(id)).filter((box): box is DOMRect => !!box)
  if (originBox) spotlight.push(originBox)
  if (actorBox && !spotlight.length) spotlight.push(actorBox)
  return createPortal(<div className="battle-log-overlay" aria-hidden="true">
    <PageLayer name="spotlight" />
    <svg className="battle-log-arrows">
      <defs>{(Object.keys(colors) as LogTone[]).map(tone => <marker key={tone} id={`${marker}-${tone}`} markerWidth="10" markerHeight="10"
        refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L9 5 L0 10 Z" fill={colors[tone]} /></marker>)}</defs>
      {spotlight.length > 0 && <BattleSpotlight openings={rail ? [...spotlight, rail] : spotlight} />}
      {impacts.map(({ source, target, tone }, index) => {
        const from = positions.get(source)
        const to = positions.get(target)
        const d = from && to && source !== target && arrow(from, to, impacts.length > 1 ? (index % 2 ? -1 : 1) * (15 + index * 3) : 0)
        return d ? <path key={`${source}:${target}:${tone}`} d={d} fill="none" stroke={colors[tone]} markerEnd={`url(#${marker}-${tone})`} /> : null
      })}
    </svg>
    {artwork && originBox && <span className="battle-log-card-art" style={{
      left: Math.max(34, Math.min(window.innerWidth - 34, center(originBox).x)),
      top: Math.max(46, Math.min(window.innerHeight - 46, center(originBox).y)),
    }}><GameCardPicture cardId={artwork.card.id} glyph={cardGlyph[artwork.card.type]} /></span>}
    {[...targets].map(([target, group]) => {
      const box = positions.get(target)
      return box && <div key={target} className="battle-log-callouts" style={{ left: center(box).x, top: box.top + Math.min(box.height * .18, 30) }}>
        {group.flatMap(({ labels, tone, source }) => {
          const counts = new Map<string, number>()
          for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
          return [...counts].map(([label, count]) => <span key={`${source}:${tone}:${label}`} style={{ color: colors[tone] }}>
            {label}{count > 1 && ` ×${count}`}
          </span>)
        })}
      </div>
    })}
  </div>, document.body)
}
