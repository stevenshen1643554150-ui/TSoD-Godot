import { HallAtmosphere } from './themes/HallAtmosphere'
import { useTablePreload } from './starTable/StarTable'
import { createContext, useContext, useLayoutEffect, useRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { plazaEdgeExitPoints, plazaGameCapacity, plazaPosition, plazaSpawn, plazaRoundTableAngle, plazaTableGameNames, plazaTableName, walkAcrossPlaza,
  type PlazaActor, type PlazaEntrance, type PlazaExitEdge, type PlazaPoint } from '../data/plazaLayout'
import { queueModeName } from '../data/onlineProtocol'
import { BattleIcon } from './BattleIcon'
import { currentLanguage, t } from './language'
import { displayAiPlayerName, displayTableName } from './displayNames'
import { PlayerProfileAvatar } from './OnlinePlayerProfile'
import { addTrailParticle } from './AvatarCosmetics'
import { createRibbonTrails, isRibbonTrail } from './plazaRibbonTrails'
import './plazaMap.css'

const percent = (value: number) => value * 100 + '%'
export const plazaPlacement = ({ x, y }: PlazaPoint) => ({ left: percent(x), top: percent(y) })
const pawnTransform = ({ x, y }: PlazaPoint) => `translate(${x * 100}cqw, ${y * 100}cqh)`
const RibbonTrails = createContext<RefObject<ReturnType<typeof createRibbonTrails> | undefined> | null>(null)

export function pointOnPlaza(clientX: number, clientY: number, bounds: DOMRect): PlazaPoint {
  return { x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)) }
}

export function approachPlazaPortal(button: HTMLButtonElement): PlazaPoint | undefined {
  const map = button.parentElement
  if (!map) return
  const arena = map.getBoundingClientRect()
  const gate = button.getBoundingClientRect()
  const pawn = map.querySelector('.plaza-pawn[data-self="true"] .player-skin-avatar')?.getBoundingClientRect()
  if (!pawn || !arena.width || !arena.height) return
  const centerX = gate.left + gate.width / 2
  const centerY = gate.top + gate.height / 2
  const dx = pawn.left + pawn.width / 2 - centerX
  const dy = pawn.top + pawn.height / 2 - centerY
  const radius = Math.max(pawn.width, pawn.height) / 2
  const clearance = Math.max(gate.width, gate.height) / 2 + radius + 9
  const direction = Math.hypot(dx, dy) > 2 ? Math.atan2(dy, dx) : Math.PI / 2
  for (const offset of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const angle = direction + offset * Math.PI / 4
    const x = centerX + clearance * Math.cos(angle)
    const y = centerY + clearance * Math.sin(angle)
    if (x >= arena.left + radius && x <= arena.right - radius && y >= arena.top + radius && y <= arena.bottom - radius) {
      return pointOnPlaza(x, y, arena)
    }
  }
  return pointOnPlaza(centerX, centerY + (centerY < arena.top + arena.height / 2 ? clearance : -clearance), arena)
}

export function PlazaMap({ children, move, tableCount = 0 }: { children: ReactNode; move?: (point: PlazaPoint) => void; tableCount?: number }) {
  useTablePreload()
  const canvas = useRef<HTMLCanvasElement>(null)
  const ribbonTrails = useRef<ReturnType<typeof createRibbonTrails>>(undefined)
  useLayoutEffect(() => {
    if (!canvas.current) return
    const renderer = createRibbonTrails(canvas.current)
    ribbonTrails.current = renderer
    return () => { renderer.dispose(); ribbonTrails.current = undefined }
  }, [])
  function click(event: MouseEvent<HTMLDivElement>) {
    if (!move || event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (bounds.width && bounds.height) move(pointOnPlaza(event.clientX, event.clientY, bounds))
  }
  return <div className="walkable-plaza" data-walkable={!!move} data-dense={tableCount > 12 || undefined} onClick={click}>
    {move && <HallAtmosphere map />}
    <canvas className="plaza-ribbon-layer" ref={canvas} aria-hidden="true" />
    <RibbonTrails.Provider value={ribbonTrails}>{children}</RibbonTrails.Provider>
  </div>
}

export function PlazaEdgeExit({ edge, label, ...button }: ButtonHTMLAttributes<HTMLButtonElement> & {
  edge: PlazaExitEdge; label?: string
}) {
  const marker = {
    className: 'plaza-edge-exit', 'data-edge': edge, style: plazaPlacement(plazaEdgeExitPoints[edge]),
  }
  if (!label) return <span {...marker} aria-hidden="true" />
  return <button type="button" {...button} {...marker}>
    <span>{label}</span>
  </button>
}

const portalIcons = { casual: 'crossedSwords', ranked: 'trophy', arena: 'deck', activity: 'spark' } as const

export function PlazaPortalFace({ mode }: { mode: PlazaEntrance }) {
  return <>
    <span className="plaza-portal-rings" data-gate={mode} aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeLinejoin="round">
        <circle cx="50" cy="50" r="44" strokeWidth="2" strokeDasharray="64 5" transform="rotate(-42 50 50)"/>
        <circle cx="50" cy="50" r="39" strokeOpacity=".64" strokeDasharray="1 4.1" strokeWidth="3" />
        <path d="M12 73Q50 104 88 73L81 85 66 93 50 96 34 93 19 85Z" fill="currentColor" fillOpacity=".42"/>
        <path d="M7 25L3 37 2 50 5 64 12 75 7 55V40ZM93 25L97 37 98 50 95 64 88 75 93 55V40Z" fill="currentColor" />
        <path d="M32 10L45 8 50 1 55 8 68 10 54 12 50 18 46 12Z" fill="currentColor" />
        <path d="M50 5L53 10 50 15 47 10Z" fill="#fff" stroke="none"/>
      </svg>
    </span>
    <span className="plaza-portal-emblem"><BattleIcon name={portalIcons[mode]} /></span>
    <strong className="plaza-portal-label">{t(queueModeName[mode])}</strong>
  </>
}

// Mirrored side carvings leave the centre clear for the live room name.
function TableInlay({ kind }: { kind: 'team' | 'activity' | 'arena' | 'classic' }) {
  const motif = {
    team: 'M12 30 20 20 28 30 20 40ZM24 30 32 20 40 30 32 40Z',
    classic: 'M26 16 31 25 40 30 31 35 26 44 21 35 12 30 21 25ZM26 24 22 30 26 36 30 30Z',
    activity: 'M26 15 30 25 41 25 32 32 35 43 26 36 17 43 20 32 11 25 22 25Z',
    arena: 'M15 22 22 27 26 17 30 27 37 22 34 36H18ZM18 39H34V42H18Z',
  }[kind]
  return <svg className="table-carving" viewBox="0 0 160 60" preserveAspectRatio="none" fill="none" aria-hidden="true">
    {[false, true].map(flipped => <g key={String(flipped)} transform={flipped ? 'translate(160) scale(-1 1)' : undefined}>
      <path d="M10 19 18 10H52L58 6H80M10 41 18 50H52L58 54H80" stroke="currentColor" opacity=".65"/>
      <path d="M13 18 20 12H39L34 14H20ZM13 42 20 48H39L34 46H20Z" fill="currentColor"/>
      <path d={motif} stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity=".42" fillRule="evenodd"/>
    </g>)}
  </svg>
}

export function PlazaTableFace({ table, status, availability, occupied }: {
  table: Parameters<typeof plazaTableName>[0] & { gameCapacity?: number }; status?: string;
  availability?: 'watch' | 'wait' | 'empty'; occupied?: readonly boolean[]
}) {
  const tableName = table.game ? t(plazaTableGameNames[table.game]) : displayTableName(plazaTableName(table))
  const shortName = currentLanguage() === 'en'
    ? (table.ai ? 'AI' : table.mode === 'arena' ? 'Trad' : table.mode === 'activity' ? 'Event' : 'Std') +
      (table.team ? ' 2v2' : '') + '·' + table.id
    : tableName.replace('桌','·')
  const capacity = table.game ? table.gameCapacity ?? plazaGameCapacity(table.game) : table.team ? 4 : 2
  return <>
    <span className="plaza-table-felt" data-game-table={!!table.game || undefined} data-inlay={table.game ?? (table.team ? "team" : table.mode ?? "classic")} data-availability={availability} aria-hidden="true">
      {!table.game ? <TableInlay kind={table.team ? 'team' : table.mode ?? 'classic'} /> :
      <svg className="table-marquetry" viewBox="0 0 160 60" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
        <path opacity=".6" d="M22 30H52L62 20M22 30H52L62 40M138 30H108L98 20M138 30H108L98 40"/>
        <path fill="currentColor" d="m18 30 5-4 5 4-5 4zm114 0 5-4 5 4-5 4z"/>
        {table.game === 'round-table' ? <>
          <circle cx="80" cy="30" r="20" strokeDasharray="2 3" />
          <circle cx="80" cy="30" r="16" />
          <path fill="currentColor" d="m68 24 7 4 5-9 5 9 7-4-4 11H72Z M72 38H88V40H72Z"/>
        </> : table.game === 'four-symbols' ? <>
          {[0,90,180,270].map((angle,i) => <path key={angle} transform={'rotate('+angle+' 80 30)'} d="M80 9 90 19 80 28 70 19Z"
            fill={['#f5cb6b','#ef8265','#84d4a9','#8ec9ff'][i]} />)}
        </> : table.game === 'bluff-cards' ?
          <path fill="currentColor" d="M80 11Q75 18 67 25C55 38 73 44 78 35L74 46H86L82 35C87 44 105 38 93 25Q85 18 80 11Z"/> :
          <path d="M65 41Q80 49 95 41M71 38H89L85 21H75ZM72 21H88V15L80 10 72 15ZM64 13 54 7M96 13 106 7"/>}
      </svg>}
      <span className="plaza-seat-lights" data-capacity={capacity}>{Array.from({ length: capacity }, (_, seat) => {
        const angle = plazaRoundTableAngle(seat)
        const style = table.game === 'round-table' ? { left: (50 + 50 * Math.cos(angle)) + '%',
          top: (50 + 50 * Math.sin(angle)) + '%' } : undefined
        return <i key={seat} style={style} data-occupied={occupied?.[seat] || undefined} />
      })}</span>
    </span>
    <strong className="plaza-table-caption" data-mode-ai={!!table.ai && table.mode !== undefined && table.mode !== 'classic' || undefined}>
      {tableName}
    </strong>
    {!table.game && <strong className="table-short-name" aria-hidden="true">{shortName}</strong>}
    {status && <small className="plaza-table-status" data-alternate={!!availability || undefined}
      data-short={currentLanguage() === 'en' && status === t('未开放') ? 'Closed' : undefined}>{status}</small>}
    {availability && <small className="plaza-table-availability" data-availability={availability}>
      {t(availability === 'watch' ? '可观战' : availability === 'wait' ? '等人' : '空桌')}</small>}
  </>
}

export function PlazaPawn({ actor, self, serverTime, onArrival, openProfile, localDestination }: {
  actor: PlazaActor; self: boolean; serverTime: number; onArrival?: (point: PlazaPoint) => void; openProfile?: () => void;
  localDestination?: PlazaPoint
}) {
  const pawn = useRef<HTMLDivElement>(null)
  const trailLayer = useRef<HTMLDivElement>(null)
  const ribbonTrails = useContext(RibbonTrails)
  const current = useRef<{ animation: Animation; from: PlazaPoint; to: PlazaPoint }>(undefined)
  const previous = useRef<PlazaPoint>(undefined)
  const snapshot = useRef({ actor, serverTime, onArrival, localDestination })
  snapshot.current = { actor, serverTime, onArrival, localDestination }
  const serverMotion = localDestination ? undefined : actor.motion
  const destination = localDestination ?? actor.motion.to
  useLayoutEffect(() => {
    const node = pawn.current
    if (!node) return
    const { actor, serverTime, localDestination } = snapshot.current
    const moving = current.current
    const progress = moving?.animation.effect?.getComputedTiming().progress ?? 0
    // Sample the eased position of the outgoing transform when a new route interrupts it.
    const initial = moving ? {
      x: moving.from.x + (moving.to.x - moving.from.x) * progress,
      y: moving.from.y + (moving.to.y - moving.from.y) * progress,
    } : previous.current ?? (actor.ai && actor.motion.from.y > 1 && serverTime - actor.motion.start < 1100
      ? actor.motion.from : plazaPosition(actor.motion, serverTime))
    const motion = localDestination ? walkAcrossPlaza(initial, localDestination, serverTime) : actor.motion
    previous.current = motion.to
    moving?.animation.cancel()
    current.current = undefined
    if (motion.end <= motion.start) {
      snapshot.current.onArrival?.(motion.to)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const timer = window.setTimeout(() => snapshot.current.onArrival?.(motion.to), Math.max(0, motion.end - serverTime))
      return () => window.clearTimeout(timer)
    }
    const animation = node.animate([{ transform: pawnTransform(initial) }, { transform: pawnTransform(motion.to) }], {
      delay: Math.max(0, motion.start - serverTime),
      duration: Math.max(actor.ai ? 260 : 130, motion.end - Math.max(serverTime, motion.start)), fill: 'both', easing: 'ease-in-out',
    })
    current.current = { animation, from: initial, to: motion.to }
    const trail = actor.cosmetics?.trail
    const layer = trailLayer.current
    let paintRequest: number | undefined
    if (isRibbonTrail(trail) && ribbonTrails) {
      const paint = (now: number) => {
        if (current.current?.animation !== animation) return
        const progress = animation.effect?.getComputedTiming().progress ?? 0
        if (progress > 0) ribbonTrails.current?.mark(actor.id, trail, {
          x: initial.x + (motion.to.x - initial.x) * progress,
          y: initial.y + (motion.to.y - initial.y) * progress,
        }, now)
        paintRequest = requestAnimationFrame(paint)
      }
      paintRequest = requestAnimationFrame(paint)
    } else if (trail && layer) {
      const width = layer.clientWidth, height = layer.clientHeight
      const dx = (motion.to.x - initial.x) * width, dy = (motion.to.y - initial.y) * height
      const angle = Math.atan2(dy, dx)
      const length = Math.hypot(dx, dy)
      const spacing = trail === 'footprints' ? 16 : 12
      let step = 0, last = 0
      const paint = () => {
        if (current.current?.animation !== animation) return
        const progress = animation.effect?.getComputedTiming().progress ?? 0
        if ((progress - last) * length >= spacing) {
          last = progress
          addTrailParticle(layer, trail, initial.x + (motion.to.x - initial.x) * progress,
            initial.y + (motion.to.y - initial.y) * progress, angle, step++)
        }
        paintRequest = requestAnimationFrame(paint)
      }
      if (length >= spacing) paintRequest = requestAnimationFrame(paint)
    }
    void animation.finished.then(() => {
      if (current.current?.animation !== animation) return
      current.current = undefined
      animation.cancel()
      snapshot.current.onArrival?.(motion.to)
    }, () => undefined)
    return () => { if (paintRequest !== undefined) cancelAnimationFrame(paintRequest) }
  }, [serverMotion?.from.x, serverMotion?.from.y, serverMotion?.start, serverMotion?.end, destination.x, destination.y, actor.cosmetics?.trail, ribbonTrails])
  useLayoutEffect(() => () => {
    current.current?.animation.cancel()
    current.current = undefined
    previous.current = undefined
  }, [])
  return <>{actor.cosmetics?.trail && !isRibbonTrail(actor.cosmetics.trail) && <div ref={trailLayer} className="plaza-trail-layer" aria-hidden="true" />}
    <div ref={pawn} className="plaza-pawn" data-self={self} data-ai={!!actor.ai} data-clone={actor.clone}
    data-spawn={self && destination.x === plazaSpawn.x && destination.y === plazaSpawn.y || undefined}
    data-name-side={destination.y > .85 ? (destination.x > .5 ? 'left' : 'right') : undefined}
    style={{ transform: pawnTransform(destination) }}>
    <PlayerProfileAvatar skin={actor.skin} name={actor.name} frame={actor.cosmetics?.frame} open={openProfile} /><span className="plaza-pawn-name">
      {actor.ai ? displayAiPlayerName(actor.name, actor.skin) : actor.name}{actor.clone && ' · ' + t('分身')}</span>
  </div></>
}
