import { t } from "./language"
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { challengeLabels, challengePageKinds, type ChallengeInfo, type ChallengeMapPage, type MapPosition } from '../data/challenges'
import { challengePrizes } from '../data/challengeRewards'
import { BattleIcon } from './BattleIcon'
import { PlayerSkinAvatar } from './PlayerSkin'

export function ChallengeMapTabs({ pages, page, select }: {
  pages: readonly ChallengeMapPage[]; page: string; select: (id: string) => void
}) {
  return <nav className="challenge-levels challenge-map-tabs" aria-label={t("地图页")}>
    {pages.map(item => <button key={item.id} type="button" className="lobby-button" aria-label={t(item.title)} aria-pressed={page === item.id}
      onClick={() => select(item.id)}>{t(item.title)}</button>)}
  </nav>
}

const challengeTracks = [
  { label: '自选套牌对战', kind: 'duel', icon: 'crossedSwords' },
  { label: challengeLabels.survive, kind: 'survive', icon: 'health' },
  { label: challengeLabels.lethal, kind: 'lethal', icon: 'attack' },
  { label: challengeLabels.clear, kind: 'clear', icon: 'crossedSwords' },
] as const

export function ChallengeRoutes({ levels, active, onSelect, layout, busy }: {
  levels: readonly ChallengeInfo[]; active: string; onSelect: (id: string) => void; busy?: boolean
  layout: NonNullable<ChallengeMapPage['layout']> | 'tutorial-route'
}) {
  const activeStage = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeStage.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active, layout])
  const tutorial = layout === 'tutorial-route'
  const kinds = tutorial ? [] : challengePageKinds(layout)
  const activeTracks = tutorial ? [{ label: '新手教学', kind: 'fixed', icon: 'crossedSwords' } as const]
    : challengeTracks.filter(({ kind }) => kinds.includes(kind) &&
      (layout !== 'puzzle-routes' || kind !== 'clear' || levels.some(level => level.kind === kind)))
  return <div className="challenge-routes" data-layout={layout} data-route-count={activeTracks.length} role="region" aria-label={t(tutorial ? '关卡列表' : '关卡地图')}>
    {activeTracks.map(({ label, kind, icon }) => {
      const stages = levels.filter(level => level.kind === kind)
      const cleared = stages.filter(level => level.cleared).length
      return <section key={kind} className="challenge-route" data-challenge-track={kind}>
      <h2><BattleIcon name={icon} />{t(label)}
        <span className="challenge-completion">
          <progress aria-label={t('已通关')} value={cleared} max={Math.max(1,stages.length)}/>
          {cleared} / {stages.length}
        </span>
      </h2>
      <ol>{stages.map(level => {
        const pack = challengePrizes(level.reward).some(reward => reward.type === 'pack')
        const title = t(level.title)
        return <li key={level.id} data-locked={level.locked || undefined}>
          <button type="button" className="challenge-route-stage" ref={active === level.id ? activeStage : undefined}
            aria-pressed={active === level.id} disabled={busy} onClick={() => onSelect(level.id)}>
            <span className="challenge-route-number">{level.number}</span>
            <PlayerSkinAvatar skin={level.opponentSkin} />
            <span className="challenge-route-description">
              <strong title={title}>{title}</strong>
              {level.cleared && <small>{t('已通关')}</small>}
              {level.locked && <small>{t('未解锁')}</small>}
            </span>
            {pack && <span className="challenge-route-prize" title={t('完整卡包')}><BattleIcon name="deck" /><span>{t('完整卡包')}</span></span>}
          </button>
        </li>
      })}</ol>
    </section>})}
  </div>
}

type Drag = { id: string; pointer: number; x: number; y: number; start: MapPosition; position: MapPosition }
const bound = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
const arrowOffsets: Partial<Record<string, MapPosition>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 },
}

export function ChallengeMap({ levels, active, newest, onSelect, onMove, canMove, busy }: {
  levels: readonly ChallengeInfo[]; active: string; newest?: string; onSelect: (id: string) => void;
  onMove?: (id: string, position: MapPosition) => Promise<void>; canMove?: (id: string) => boolean; busy?: boolean
}) {
  const plane = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag>(undefined)
  const [preview, setPreview] = useState<{ id: string; position: MapPosition }>()
  const suppressClick = useRef(false)
  const positionOf = (level: ChallengeInfo) => preview?.id === level.id ? preview.position : level.position
  const byId = new Map(levels.map(level => [level.id, level]))

  function begin(event: PointerEvent<HTMLButtonElement>, level: ChallengeInfo) {
    suppressClick.current = false
    if (!onMove || canMove?.(level.id) === false || busy || event.button !== 0 || !event.isPrimary) return
    drag.current = { id: level.id, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      start: level.position, position: level.position }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function update(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current
    const rect = plane.current?.getBoundingClientRect()
    if (!active || event.pointerId !== active.pointer || !rect?.width || !rect.height) return
    if (Math.hypot(event.clientX - active.x, event.clientY - active.y) > 3) suppressClick.current = true
    if (!suppressClick.current) return
    const position = { x: bound(active.start.x + 100 * (event.clientX - active.x) / rect.width),
      y: bound(active.start.y - 100 * (event.clientY - active.y) / rect.height) }
    active.position = position
    setPreview({ id: active.id, position })
  }

  function end(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const active = drag.current
    if (!active || event.pointerId !== active.pointer) return
    if (!cancel) update(event)
    drag.current = undefined
    if (!cancel && suppressClick.current && (active.position.x !== active.start.x || active.position.y !== active.start.y)) {
      void onMove?.(active.id, active.position).finally(() => setPreview(undefined))
    } else setPreview(undefined)
  }

  return <div className="challenge-map-scroll" role="region" aria-label={t(onMove ? '可编辑关卡地图' : '关卡地图')}>
    <div ref={plane} className="challenge-map-plane" data-editable={!!onMove || undefined}>
      <span className="challenge-map-axis map-axis-x" aria-hidden="true">X</span>
      <span className="challenge-map-axis map-axis-y" aria-hidden="true">Y</span>
      <svg className="challenge-map-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{levels.map(level => {
        const parent = level.prerequisiteId ? byId.get(level.prerequisiteId) : undefined
        if (!parent) return null
        const { x, y } = positionOf(parent)
        const target = positionOf(level)
        return <line key={level.id} className="challenge-map-link" data-locked={level.locked || undefined}
          x1={x} y1={100 - y} x2={target.x} y2={100 - target.y} vectorEffect="non-scaling-stroke" />
      })}</svg>
      {levels.map(level => {
        const position = positionOf(level)
        return <button key={level.id} type="button" className="challenge-map-node" disabled={busy}
          aria-label={t('地图 · 第 {number} 关 · {stage}', { number: level.number, stage: t(level.title) }) +
            (level.locked ? ' · ' + t('未解锁') : level.cleared ? ' ' + t('· 已通关') : '')}
          aria-pressed={active === level.id} data-latest={newest === level.id || undefined} data-locked={level.locked || undefined}
          data-dragging={preview?.id === level.id || undefined} style={{ left: `${position.x}%`, bottom: `${position.y}%` }}
          onPointerDown={event => begin(event, level)} onPointerMove={update} onPointerUp={end}
          onPointerCancel={event => end(event, true)} onLostPointerCapture={event => end(event, true)}
          onKeyDown={event => {
            const offset = arrowOffsets[event.key]
            if (!offset || !onMove || canMove?.(level.id) === false || busy) return
            event.preventDefault()
            void onMove(level.id, { x: bound(position.x + offset.x), y: bound(position.y + offset.y) })
          }} onClick={event => {
            if (event.detail === 0 || !suppressClick.current) onSelect(level.id)
            suppressClick.current = false
          }}>
          <PlayerSkinAvatar skin={level.opponentSkin} />
          <strong>{level.number}</strong><span className="challenge-map-name">{t(level.title)}</span>
        </button>
      })}
    </div>
  </div>
}
