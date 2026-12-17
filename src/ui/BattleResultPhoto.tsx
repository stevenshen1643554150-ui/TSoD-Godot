import { isPlayerId, type PlayerId } from '../engine/events'
import { t } from './language'
import { useEffect, useRef, useState } from 'react'
import { playerSkinArt } from '../data/playerSkins'
import { currentAttack } from '../engine/auras'
import { currentHealthValue, laneName, lanes, maxHealthValue, other, statLabel, type Catalog } from '../engine/model'
import { ownerOfUnit, teamOf, teamSeats, unitAtSeat } from '../engine/teamBattle'
import { displayCardName } from './cardLanguage'
import { unitArtworkId } from './unitArtworkId'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { useUnitArtCrop, unitArtUrl } from './unitArt'
import { battlePortraitName, type PlayerNames, type PlayerSkins } from './playerSkins'
import type { FinishPhoto } from './presentation/finishPhoto'
import { useSkinArtCrop } from './PlayerSkin'
import { portraitWidth, previewArtworkUrl, useGraphicsQuality } from './artworkPreview'

const width = 1920
const height = 1080
const gold = '#f2d391'
const pale = '#f2f2ee'
const muted = '#b0bdc9'

async function loadArt(url: string, signal: AbortSignal) {
  if (signal.aborted) return
  const image = new Image()
  image.crossOrigin = 'anonymous'
  const release = () => image.removeAttribute('src')
  signal.addEventListener('abort', release, { once: true })
  image.src = url
  try {
    await image.decode()
    if (!signal.aborted) return image
  } catch { /* The unillustrated panel remains visible. */ }
  finally { signal.removeEventListener('abort', release) }
}

function drawPhoto(ctx: CanvasRenderingContext2D, photo: FinishPhoto, catalog: Catalog, names: PlayerNames,
  portraits: ReadonlyMap<PlayerId, string | undefined>, art: ReadonlyMap<string, HTMLImageElement | undefined>,
  skins: PlayerSkins, skinCrop: ReturnType<typeof useSkinArtCrop>, unitCrop: ReturnType<typeof useUnitArtCrop>, palette: CSSStyleDeclaration) {
  const { frame, impact } = photo
  const defeated = impact?.targetId
  const background = ctx.createLinearGradient(0, 0, width, height)
  background.addColorStop(0, '#221d2b')
  background.addColorStop(.48, '#162330')
  background.addColorStop(1, '#142e33')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)

  function panel(x: number, y: number, w: number, h: number, fill: string | CanvasGradient, stroke: string, radius = 15, line = 2) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = line
    ctx.strokeStyle = stroke
    ctx.stroke()
  }

  function label(value: string | number, x: number, y: number, size: number, color = pale, align: CanvasTextAlign = 'center', maxWidth = 260) {
    ctx.fillStyle = color
    ctx.font = `600 ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(String(value), x, y, maxWidth)
  }

  function concealedSlot(mid: number, top: number, w: number, occupied: boolean) {
    const field = ctx.createRadialGradient(mid, top + 164, 8, mid, top + 164, 245)
    field.addColorStop(0, '#344660')
    field.addColorStop(1, '#101927')
    panel(mid - w / 2 + 15, top + 16, w - 30, 386, field, '#657d94')
    ctx.save()
    ctx.translate(mid, top + 173)
    ctx.strokeStyle = '#b7d9f34d'
    ctx.lineWidth = 2
    const radius = Math.min(87, w * .35)
    for (const r of [radius, radius - 7]) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, 2 * Math.PI)
      ctx.stroke()
    }
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      ctx.beginPath()
      ctx.moveTo(-radius * .63, -radius * .64)
      ctx.lineTo(0, -radius - 14)
      ctx.lineTo(radius * .63, -radius * .64)
      ctx.stroke()
    }
    ctx.restore()
    label(occupied ? '?' : '—', mid, top + 177, 88, '#cfdeec')
    label(t(occupied ? '未公开随从' : '空位'), mid, top + 355, 32, pale, 'center', w - 42)
  }

  function drawArt(url: string | undefined, x: number, y: number, w: number, h: number, crop: { x: number; y: number; zoom: number; fit?: 'cover' | 'contain' }) {
    const image = url ? art.get(url) : undefined
    if (!image) return false
    const scale = crop.zoom * (crop.fit === 'contain' ? Math.min : Math.max)(w / image.naturalWidth, h / image.naturalHeight)
    const iw = image.naturalWidth * scale
    const ih = image.naturalHeight * scale
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 10)
    ctx.clip()
    const offset = (space: number, actual: number, focus: number) => {
      const gap = space - actual
      if (!crop.fit) return gap * focus / 100
      return Math.max(Math.min(0, gap), Math.min(Math.max(0, gap), space / 2 - actual * focus / 100))
    }
    ctx.drawImage(image, x + offset(w, iw, crop.x), y + offset(h, ih, crop.y), iw, ih)
    ctx.restore()
    return true
  }

  const team = !!frame.teamBattle
  const seatColors = new Map(team ? teamSeats.map(id => [id, palette.getPropertyValue('--seat-' + id).trim() || pale] as const) : [])
  const trim = palette.getPropertyValue('--key-trim').trim() || gold
  const face = palette.getPropertyValue('--key-face').trim() || '#253c51'
  ctx.imageSmoothingQuality = 'high'
  const wash = ctx.createRadialGradient(960, 560, 60, 960, 560, 1000)
  wash.addColorStop(0, face)
  wash.addColorStop(1, '#080d18')
  ctx.globalAlpha = .56
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 1
  panel(12, 12, 1896, 1056, '#05091255', trim, 24, 3)
  label(team ? '2 v 2' : '1 v 1', 55, 66, 39, gold, 'left')
  label(t('第 {turn} 回合', { turn: frame.turn }), 1865, 66, 38, pale, 'right', 380)
  for (const sign of [-1, 1]) {
    const line = ctx.createLinearGradient(960 + sign * 300, 0, 960 + sign * 530, 0)
    line.addColorStop(0, trim)
    line.addColorStop(1, 'transparent')
    ctx.fillStyle = line
    ctx.fillRect(960 + sign * 300, 65, sign * 230, 3)
    label('◇', 960 + sign * 274, 65, 36, gold)
  }
  label(t(photo.caption), 960, 66, 51, pale, 'center', 485)

  for (const id of team ? teamSeats : [other(photo.viewer), photo.viewer]) {
    const upper = team ? teamOf(id) !== teamOf(photo.viewer) : id !== photo.viewer
    const x = team && (id === 'p3' || id === 'p4') ? 970 : 36
    const y = upper ? 120 : 592
    const player = frame.players[id]
    const hit = defeated === id || (team && player.health <= 0)
    const color = seatColors.get(id) ?? (hit ? '#ff978b' : upper ? '#ffc4ce' : '#93ebe8')
    const span = team ? 914 : 1848
    const side = team ? 249 : 365
    const cx = x + side / 2
    const image = player.image
    const imageName = image ? displayCardName(catalog.cards[image.card.definitionId]?.name ?? t('影像牌'), image.card.definitionId) : t('空置')
    panel(x, y, span, 452, hit ? '#351923f2' : '#101925e8', team ? color : hit ? '#ff978b' : '#859faf92', 20, team || hit ? 5 : 2)
    // Use the same seat colour as the card rim, including after a swap.
    const inset = ctx.createLinearGradient(x, y, x + side, y + 452)
    inset.addColorStop(0, color)
    inset.addColorStop(1, 'transparent')
    ctx.save()
    ctx.globalAlpha = .18
    panel(x + 5, y + 5, side - 15, 442, inset, color, 16)
    ctx.restore()
    const avatar = team ? 112 : 164
    const ax = cx - avatar / 2
    panel(ax - 4, y + 15, avatar + 8, avatar + 8, '#172035', color, 18, 4)
    if (!drawArt(portraits.get(id), ax, y + 19, avatar, avatar, skinCrop(player.battleSkin ?? skins[id], 'avatar'))) {
      label('◇', cx, y + 19 + avatar / 2, 70, color)
    }
    const nameY = y + avatar + 50
    label(battlePortraitName(names[id], player.battleSkin), cx, nameY, team ? 34 : 43, color, 'center', side - 24)
    // Share the life row with the finishing blow, keeping the portrait clear.
    const life = player.health + '/' + player.maxHealth
    const lifeY = nameY + 53
    if (defeated === id && impact) {
      const badge = team ? 92 : 118
      const left = x + side - badge - 13
      const hpWidth = left - x - 24
      label(life, x + 12 + hpWidth / 2, lifeY, team ? 42 : 50, pale, 'center', hpWidth)
      const ruby = ctx.createLinearGradient(0, lifeY - 24, 0, lifeY + 24)
      ruby.addColorStop(0, '#bc4544')
      ruby.addColorStop(1, '#69142a')
      panel(left, lifeY - 24, badge, 48, ruby, '#ffbba3', 10, 3)
      label('−' + impact.lifeLost, left + badge / 2, lifeY, team ? 36 : 40, '#fff3d3', 'center', badge - 10)
    } else {
      label(life, cx, lifeY, team ? 44 : 52, pale, 'center', side - 24)
    }
    const trackWidth = side - 48
    const hpRatio = Math.min(1, Math.max(0, player.health / Math.max(1, player.maxHealth)))
    ctx.fillStyle = '#030913'
    ctx.fillRect(x + 24, lifeY + 28, trackWidth, 7)
    ctx.fillStyle = color
    ctx.fillRect(x + 24, lifeY + 28, trackWidth * hpRatio, 7)
    const stats = [t('能量') + '  ' + player.energy + '/' + player.energyCap, t('手牌') + '  ' + player.hand.length]
    if (team) stats.push(t('密文') + '  ' + player.ciphers.length + '/4', image ? imageName + '  ' + image.durability : t('影像') + '  —')
    else stats.push(t('牌堆') + '  ' + player.deck.length + '    ' + t('弃牌') + '  ' + player.discard.length)
    stats.forEach((value, i) => label(value, cx, nameY + 112 + i * (team ? 46 : 45), team ? 30 : 34, '#d4e3ed', 'center', side - 32))
    if (!team) {
      const px = x + span - 168
      panel(px - 145, y + 34, 290, 384, '#25344480', '#68798a')
      label(t('影像'), px, y + 102, 34, color)
      label(imageName, px, y + 167, 38, pale, 'center', 262)
      if (image) label(t('耐久') + '  ' + image.durability, px, y + 222, 32, muted)
      label('◇', px, y + 274, 30, gold)
      label(t('密文') + '  ' + player.ciphers.length + '/4', px, y + 342, 34, color)
    }

    const pitch = team ? 218 : 383
    lanes.forEach((lane, index) => {
      const unit = unitAtSeat(frame, id, lane)
      const owner = team && unit ? ownerOfUnit(frame, unit.id) ?? player : player
      const rim = unit && seatColors.get(owner.id)
      const def = unit && unit.status !== 'NOT_DEPLOYED' ? catalog.units[unit.definitionId] : undefined
      const left = x + side + pitch * index
      const top = y + 17
      const w = pitch - (team ? 11 : 18)
      const mid = left + w / 2
      const source = !!def && unit?.id === impact?.sourceId
      ctx.save()
      ctx.shadowColor = source ? '#ffb330' : '#03060c'
      ctx.shadowBlur = source ? 21 : 8
      ctx.shadowOffsetY = 5
      panel(left, top, w, 418, '#162030', rim ?? (source ? gold : '#657482'), 17, rim ? 5 : source ? 7 : 2)
      ctx.restore()
      if (!unit || !def) {
        concealedSlot(mid, top, w, !!unit)
      } else {
        const artworkId = unitArtworkId(unit, { state: frame, catalog })
        const asleep = unit.status === 'DORMANT'
        ctx.save()
        if (asleep) ctx.globalAlpha = .52
        drawArt(unitArtUrl(artworkId), left + 6, top + 6, w - 12, 343, unitCrop(artworkId, 'board'))
        ctx.restore()
        const shade = ctx.createLinearGradient(0, top + 225, 0, top + 349)
        shade.addColorStop(0, 'transparent')
        shade.addColorStop(1, '#070c16')
        ctx.fillStyle = shade
        ctx.fillRect(left + 5, top + 225, w - 10, 124)
        ctx.shadowColor = '#000'
        ctx.shadowBlur = 6
        label(displayCardName(def.name, def.id), mid, top + 322, team ? 34 : 40, source ? gold : pale, 'center', w - 18)
        ctx.shadowBlur = 0
        const plate = ctx.createLinearGradient(0, top + 349, 0, top + 414)
        plate.addColorStop(0, asleep ? '#423260' : source ? '#52381d' : '#26394b')
        plate.addColorStop(1, '#0f1625')
        panel(left + 5, top + 350, w - 10, 63, plate, '#ffffff20', 10)
        if (!asleep) {
          ctx.fillStyle = '#bdd5e544'
          ctx.fillRect(left + w * .422, top + 360, 2, 42)
        }
        if (asleep) label(t('休眠') + ' ' + unit.sleep, mid, top + 383, 36, '#dfcdff', 'center', w - 16)
        else {
          const atk = statLabel(currentAttack(frame, owner, unit, catalog))
          const hp = statLabel(currentHealthValue(unit)) + '/' + statLabel(maxHealthValue(unit))
          label(t('攻') + ' ' + atk, left + w * .22, top + 383, team ? 33 : 39, gold, 'center', w * .38)
          label('♥ ' + hp, left + w * .704, top + 383, team ? 33 : 39, '#ffb5b6', 'center', w * .52)
        }
      }
      if (team && unit) {
        if (source) {
          panel(left + w - 51, top + 7, 44, 42, '#211924ee', gold, 9, 3)
          label('◆', left + w - 29, top + 28, 32, gold)
        }
      } else if (!team) {
        panel(left + 12, top + 12, 98, 42, '#0b1324e6', color, 10)
        label(t(laneName[lane] + '路'), left + 61, top + 34, 28, pale, 'center', 86)
      }
    })
  }
}

export function BattleResultPhoto({ photo, catalog, skins, names }: { photo: FinishPhoto; catalog: Catalog; skins: PlayerSkins; names: PlayerNames }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { registry } = usePlayerSkinRegistry()
  const viewerDialog = useRef<HTMLDialogElement>(null)
  const copy = useRef<HTMLCanvasElement>(null)
  const [zoomed, setZoomed] = useState(false)
  const unitCrop = useUnitArtCrop()
  const skinCrop = useSkinArtCrop()
  function refreshViewer() {
    const source = canvas.current
    const target = copy.current
    if (!viewerDialog.current?.open || !source || !target || !source.width) return
    target.width = source.width
    target.height = source.height
    target.getContext('2d')?.drawImage(source, 0, 0)
  }
  function openPhoto(focus?: { x: number; y: number }) {
    const full = window.innerWidth < 920 || window.innerHeight < 540
    setZoomed(full)
    viewerDialog.current?.showModal()
    copy.current?.parentElement?.scrollTo(0, 0)
    refreshViewer()
    if (full && focus) requestAnimationFrame(() => {
      const scroll = copy.current?.parentElement
      if (!viewerDialog.current?.open || scroll?.dataset.full !== 'true') return
      scroll.scrollTo(focus.x * width - scroll.clientWidth / 2, focus.y * height - scroll.clientHeight / 2)
    })
  }
  const quality = useGraphicsQuality()

  useEffect(() => {
    const node = canvas.current
    if (!node) return
    const context = node.getContext('2d')
    if (!context) return
    const palette = getComputedStyle(node)
    const abort = new AbortController()
    const seats = photo.frame.teamBattle ? teamSeats : ['p1', 'p2'] as const
    const portraits = new Map(seats.map(id =>
      [id, playerSkinArt(photo.frame.players[id].battleSkin ?? skins[id], registry)] as const))
    const images = new Map<string, 256 | 512 | 768>()
    for (const [id, url] of portraits) {
      if (!url) continue
      const crop = skinCrop(photo.frame.players[id].battleSkin ?? skins[id], 'avatar')
      const pixels = (photo.frame.teamBattle ? 112 : 164) * crop.zoom
      const size = portraitWidth(pixels, quality)
      images.set(url, size === 'original' ? 768 : size)
    }
    for (const player of Object.values(photo.frame.players)) {
      for (const unit of player.units) {
        const url = unit.status !== 'NOT_DEPLOYED' && unitArtUrl(unitArtworkId(unit, { state: photo.frame, catalog }))
        if (url) images.set(url, quality === 'high' ? 768 : 512)
      }
    }
    drawPhoto(context, photo, catalog, names, portraits, new Map(), skins, skinCrop, unitCrop, palette)
    void Promise.all([...images].map(async ([url, width]) => {
      const preview = previewArtworkUrl(url, width) ?? url
      const loaded = await loadArt(preview, abort.signal)
      return [url, loaded ?? (preview !== url ? await loadArt(url, abort.signal) : undefined)] as const
    })).then(entries => {
      if (abort.signal.aborted) return
      drawPhoto(context, photo, catalog, names, portraits, new Map(entries), skins, skinCrop, unitCrop, palette)
      refreshViewer()
    })
    return () => { abort.abort() }
  }, [photo, catalog, unitCrop, skinCrop, registry, quality, names.p1, names.p2, names.p3, names.p4, skins.p1, skins.p2, skins.p3, skins.p4])

  const { frame, impact, caption, viewer } = photo
  const moment = impact && isPlayerId(impact.targetId)
    ? t('{player}受到 {amount} 点伤害', { player: names[impact.targetId], amount: impact.lifeLost }) : ''
  const description = [t(caption), t('第 {turn} 回合', { turn: frame.turn }), moment, t('{player}视角', { player: names[viewer] })].filter(Boolean).join(' · ')
  return <figure className="result-photo">
    <canvas ref={canvas} width={1920} height={1080} role="img" aria-label={description}
      onClick={event => {
        const bounds = event.currentTarget.getBoundingClientRect()
        openPhoto({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height })
      }} />
    <figcaption><span>{moment || t(caption)}</span>
      <button type="button" onClick={() => openPhoto()} aria-haspopup="dialog">{t('放大战场')}</button>
    </figcaption>
    <dialog ref={viewerDialog} className="result-zoom" aria-label={description}
      onKeyDown={e => e.stopPropagation()} onClose={() => {
        if (copy.current) copy.current.width = copy.current.height = 0
      }}>
      <div className="result-zoom-tools"><strong title={description}>{description}</strong>
        <button type="button" onClick={() => setZoomed(!zoomed)}>{zoomed ? t('适应窗口') : t('原始尺寸')}</button>
        <button type="button" onClick={() => viewerDialog.current?.close()}>{t('关闭')}</button>
      </div>
      <div className="result-zoom-scroll" tabIndex={0} data-full={zoomed}
        onPointerDown={event => {
          if (event.pointerType !== 'mouse' || event.button !== 0 || !zoomed) return
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          if (event.pointerType === 'mouse' && event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.scrollBy(-event.movementX, -event.movementY)
        }}>
        <canvas ref={copy} width={0} height={0} aria-label={description} />
      </div>
    </dialog>
  </figure>
}
