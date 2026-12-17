import { useEffect, useRef } from 'react'
import { cosmeticCatalog, cosmeticName, cosmeticPrize, type CosmeticPrize, type EquippedCosmetics } from '../data/playerCosmetics'
import { defaultPlayerSkin } from '../data/playerSkins'
import { addTrailParticle, TrailPreview } from './AvatarCosmetics'
import { PlayerSkinAvatar } from './PlayerSkin'
import { createRibbonTrails, isRibbonTrail } from './plazaRibbonTrails'
import { MenuMark } from './themes/Astrolabe'
import { t } from './language'

function TrailStage({ trail, frame, skin }: EquippedCosmetics & { skin?: string }) {
  const avatar = useRef<HTMLDivElement>(null)
  const particles = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pawn = avatar.current
    const layer = particles.current
    const surface = canvas.current
    if (!pawn || !layer || !surface || !trail) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches) return
    const ribbon = isRibbonTrail(trail) ? createRibbonTrails(surface) : undefined
    let frameId = 0, count = 0, last = -Infinity
    const start = performance.now()
    const draw = (now: number) => {
      const phase = (now-start)*Math.PI/2450
      const x = .5 - .35*Math.cos(phase)
      const y = .49 - .22*Math.sin(2*phase)
      pawn.style.left = x*100+'%'
      pawn.style.top = y*100+'%'
      if (isRibbonTrail(trail)) ribbon?.mark('preview',trail,{ x,y },now)
      else if (now-last >= 88) {
        const angle = Math.atan2(-.44*Math.cos(2*phase)*surface.clientHeight,.35*Math.sin(phase)*surface.clientWidth)
        addTrailParticle(layer,trail,x,y,angle,count++)
        last = now
      }
      frameId = requestAnimationFrame(draw)
    }
    frameId = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frameId)
      ribbon?.dispose()
      layer.replaceChildren()
    }
  },[trail])
  return <div className="decoration-stage" data-travel={!!trail || undefined} aria-hidden="true">
    <canvas className="plaza-ribbon-layer" ref={canvas}/>
    <div className="plaza-trail-layer" ref={particles}/>
    {trail && <TrailPreview trail={trail}/>}
    <div className="decoration-model" ref={avatar}><PlayerSkinAvatar skin={skin ?? defaultPlayerSkin} frame={frame}/></div>
  </div>
}

export function DecorationPreview({ prize, skin, equipped, unlocked, select, close }: {
  prize: CosmeticPrize; skin?: string; equipped?: EquippedCosmetics; unlocked: boolean
  select: (next: CosmeticPrize) => void; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const ids = Object.keys(cosmeticCatalog[prize.type])
  const index = ids.indexOf(prize.id)
  const adjacent = (direction: number) => cosmeticPrize(prize.type,ids[(index+direction+ids.length)%ids.length])!
  const step = (direction: number) => select(adjacent(direction))
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  },[])
  return <dialog className="lobby-panel decoration-preview" ref={dialog} aria-label={t('预览')}
    onCancel={event => {event.preventDefault();close()}}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        step(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }}>
    <header className="panel-heading">
      <h2>{t(prize.type === 'frame' ? '头像边框' : '广场尾迹')}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t('关闭')}</button>
    </header>
    <TrailStage key={prize.id} skin={skin} frame={prize.type === 'frame' ? prize.id : equipped?.frame}
      trail={prize.type === 'trail' ? prize.id : undefined}/>
    <footer>
      <button type="button" className="lobby-button" onClick={() => step(-1)} aria-label={t(cosmeticName(adjacent(-1)))}><MenuMark name="next"/></button>
      <span aria-live="polite"><strong>{t(cosmeticName(prize))}</strong>
        <small>{index+1} / {ids.length} {equipped?.[prize.type] === prize.id ? t('已装备') : !unlocked ? t('未解锁') : ''}</small>
      </span>
      <button type="button" className="lobby-button" onClick={() => step(1)} aria-label={t(cosmeticName(adjacent(1)))}><MenuMark name="next"/></button>
    </footer>
  </dialog>
}
