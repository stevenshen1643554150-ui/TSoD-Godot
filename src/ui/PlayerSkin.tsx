import { t } from "./language"
import { displaySkinName } from './displayNames'
import { useCallback, createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { battleOnlyPlayerSkins, defaultPlayerSkin, orderPlayerSkins, playerSkinArt, playerSkinName, savedPlayerSkinId, type PlayerSkinId } from '../data/playerSkins'
import { availablePlayerSkin, contentUnlocked, skinUnlockId, type Unlocks } from '../data/contentUnlocks'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { playerSkinCropKey } from '../data/artCropStorage'
import { publishedContent } from '../data/publishedContent'
import { allowedSkin } from '../data/contentRestrictions'
import { emptyArtCropSave, useArtCrops } from './useArtCrops'
import { ArtCropPicker } from './ArtCropPicker'
import { AvatarDecoration } from './AvatarCosmetics'
import type { FrameId } from '../data/playerCosmetics'
import { useArtworkPreview, type ArtworkSurface } from './artworkPreview'
import { defaultPlayerSkinCrop as defaultCrop } from '../data/playerSkinCrops'
import './player-skins.css'

type Crop = { x: number; y: number; zoom: number }
const cropWindows = { avatar: '牌手头像', deck: '套牌预览背景' } as const
type CropWindow = keyof typeof cropWindows
type SkinCrops = Partial<Record<CropWindow, Crop>>
type SavedCrops = Partial<Record<PlayerSkinId, SkinCrops>>
const initials: Record<PlayerSkinId, string> = { Steven: 'S', Daniel: 'D', Lisa: 'L', Dorathy: 'Do' }
const cropStyle = ({ x, y, zoom }: Crop) =>
  ({ '--skin-x': x + '%', '--skin-y': y + '%', '--skin-zoom': zoom } as CSSProperties)

function readCrops(): SavedCrops {
  try {
    const saved = JSON.parse(localStorage.getItem(playerSkinCropKey) ?? '{}')
    const crops: SavedCrops = Object.create(null)
    for (const key of Object.keys(saved ?? {})) {
      const skin = savedPlayerSkinId(key) ?? key
      const entry = saved[key]
      if (!entry) continue
      for (const surface of ['avatar', 'deck'] as const) {
        // Older records stored the avatar crop directly against the skin ID.
        const crop = entry[surface] ?? (surface === 'avatar' ? entry : undefined)
        if (!crop) continue
        const { x, y, zoom } = crop
        if (typeof x !== 'number' || x < 0 || x > 100 || typeof y !== 'number' || y < 0 || y > 100 ||
            typeof zoom !== 'number' || zoom < 1 || zoom > 4) continue
        const windows = crops[skin] ??= {}
        if (key === skin || !windows[surface]) windows[surface] = { x, y, zoom }
      }
    }
    return crops
  } catch { return {} }
}

const CropSettings = createContext({
  crop: (id: PlayerSkinId, surface: CropWindow) => (Object.hasOwn(publishedContent?.crops.skins ?? {}, id)
    ? publishedContent?.crops.skins?.[id]?.[surface] : undefined) ?? defaultCrop(id, surface),
  update: (_skin: PlayerSkinId, _surface: CropWindow, _crop?: Crop) => {},
  persistence: emptyArtCropSave,
})

export const useSkinArtCrop = () => useContext(CropSettings).crop
export const useSkinCropSave = () => useContext(CropSettings).persistence

export function PlayerSkinCropProvider({ children }: { children: ReactNode }) {
  const { crops, update, persistence } = useArtCrops<CropWindow, Crop>('skins', playerSkinCropKey, readCrops)
  const crop = useCallback<ReturnType<typeof useSkinArtCrop>>((skin, surface) => (Object.hasOwn(crops, skin) ? crops[skin]?.[surface] : undefined) ?? defaultCrop(skin, surface), [crops])
  return <CropSettings.Provider value={{
    crop, update, persistence,
  }}>{children}</CropSettings.Provider>
}

export function PlayerSkinAvatar({ skin, className, battleAnchor, children, frame, artSurface = 'avatar', showMonogram = true }: {
  showMonogram?: boolean
  skin: PlayerSkinId; className?: string; battleAnchor?: string; children?: ReactNode; frame?: FrameId; artSurface?: ArtworkSurface
}) {
  const { registry } = usePlayerSkinRegistry()
  const crop = useContext(CropSettings).crop(skin, 'avatar')
  const container = useRef<HTMLSpanElement>(null)
  const [pixels, setPixels] = useState(0)
  useEffect(() => {
    const node = container.current
    if (!node || artSurface === 'original' || typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(([entry]) => {
      const size = entry.devicePixelContentBoxSize?.[0]
      setPixels(size ? Math.max(size.inlineSize, size.blockSize) :
        Math.ceil(Math.max(entry.contentRect.width, entry.contentRect.height) * window.devicePixelRatio))
    })
    if (typeof ResizeObserverEntry !== 'undefined' && 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype) {
      resize.observe(node, { box: 'device-pixel-content-box' })
    } else resize.observe(node)
    return () => resize.disconnect()
  }, [artSurface])
  const source = playerSkinArt(skin, registry)
  const art = useArtworkPreview(source, artSurface, pixels * crop.zoom)
  const style = cropStyle(crop)
  const monogram = Object.hasOwn(initials, skin) ? initials[skin] : Array.from(skin).slice(0, 2).join('')
  const image = art.src && <img key={source} {...art} alt="" draggable={false} decoding="async" />
  return <span ref={container} className={className ? 'player-skin-avatar ' + className : 'player-skin-avatar'} data-battle-anchor={battleAnchor}
    data-skin={skin} data-avatar-frame={frame} style={style} aria-hidden="true">
    {showMonogram && <span>{monogram}</span>}
    {frame ? <><span className="avatar-frame-art">{image}</span><AvatarDecoration frame={frame} /></> : image}
    {children}
  </span>
}

export function DeckSkinPreview({ skin, name }: { skin: PlayerSkinId; name?: string }) {
  const { registry } = usePlayerSkinRegistry()
  const art = playerSkinArt(skin, registry)
  const style = cropStyle(useContext(CropSettings).crop(skin, 'deck'))
  return <div className="deck-skin-preview" data-skin={skin} style={style} aria-hidden="true">
    {art && <img key={art} src={art} alt="" draggable={false} onError={event => { event.currentTarget.hidden = true }} />}
    <strong>{name ?? t('套牌名称')}</strong>
  </div>
}

export function PlayerSkinPicker({ selected, unlocks, onSelect, excluded = [], label = '牌手皮肤', frame }: {
  selected?: PlayerSkinId; unlocks: Unlocks; onSelect: (skin: PlayerSkinId) => void
  excluded?: readonly PlayerSkinId[]
  label?: string
  frame?: FrameId
}) {
  const [open, setOpen] = useState(false)
  const { registry } = usePlayerSkinRegistry()
  const current = allowedSkin(availablePlayerSkin(unlocks, selected, registry), excluded, defaultPlayerSkin)
  return <>
    <button type="button" className="player-skin-current lobby-button quiet" aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}>
      <PlayerSkinAvatar skin={current} frame={frame} />
      <span><small>{t(label)}</small><strong>{displaySkinName(current, registry)}</strong></span>
    </button>
    {open && <SkinGallery selected={current} unlocks={unlocks} excluded={excluded} close={() => setOpen(false)} choose={skin => {
      onSelect(skin)
      setOpen(false)
    }} />}
  </>
}

function SkinGallery({ selected, unlocks, close, choose, excluded }: {
  selected: PlayerSkinId; unlocks: Unlocks; close: () => void; choose: (skin: PlayerSkinId) => void
  excluded: readonly PlayerSkinId[]
}) {
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [ownedOnly, setOwnedOnly] = useState(false)
  const keyword = query.trim().toLowerCase()
  const { registry } = usePlayerSkinRegistry()
  const owned = (skin: PlayerSkinId) => contentUnlocked(unlocks, skinUnlockId(skin), registry)
  const available = registry.filter(skin => !excluded.includes(skin.id))
  const visible = available.filter(({ id, name }) =>
    (id.toLowerCase().includes(keyword) || name.toLowerCase().includes(keyword) || displaySkinName(id, registry).toLowerCase().includes(keyword)) &&
    (!ownedOnly || owned(id)))
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="lobby-panel player-skin-gallery" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="skin-gallery-layout">
      <header className="panel-heading">
        <div><h2 id={title}>{t("牌手皮肤收藏")}</h2><small>{t("已解锁")} {available.filter(skin => owned(skin.id)).length} / {available.length}</small></div>
        <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
      </header>
      <div className="collection-filters">
        <label>{t("搜索")}<input type="search" aria-label={t("搜索牌手皮肤")} value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="skin-owned-filter"><input type="checkbox" checked={ownedOnly} onChange={event => setOwnedOnly(event.target.checked)} />{t("仅已解锁")}</label>
      </div>
        {visible.length ? <ul className="skin-gallery-grid">
          {visible.map(({ id: skin }) => {
            const name = displaySkinName(skin, registry)
            const unlocked = owned(skin)
            return <li key={skin}>
              <button type="button" className="skin-gallery-item" aria-pressed={selected === skin}
                disabled={!unlocked} onClick={() => choose(skin)}>
                <PlayerSkinAvatar skin={skin} />
                <strong>{name}</strong>
                <small>{selected === skin ? t('使用中') : !unlocked ? t('未解锁') : ''}</small>
              </button>
            </li>
          })}
        </ul> : <p className="muted">{t("没有符合筛选条件的皮肤。")}</p>}
    </div>
  </dialog>
}

export function PlayerSkinCropEditor() {
  const [skin, setSkin] = useState(defaultPlayerSkin)
  const [surface, setSurface] = useState<CropWindow>('avatar')
  const settings = useContext(CropSettings)
  const crop = settings.crop(skin, surface)
  const { registry, skinOrder } = usePlayerSkinRegistry()
  const cropSkins = [...orderPlayerSkins(registry, skinOrder), ...battleOnlyPlayerSkins]
  const hasArt = !!playerSkinArt(skin, registry)
  const fields = [
    { id: 'x', label: '左右取景', min: 0, max: 100, step: 1, display: crop.x + '%' },
    { id: 'y', label: '上下取景', min: 0, max: 100, step: 1, display: crop.y + '%' },
    { id: 'zoom', label: '缩放', min: 1, max: 4, step: .05, display: crop.zoom.toFixed(2) + '×' },
  ] as const
  return <section className="lobby-panel art-settings-panel" aria-labelledby="player-skin-crop-title">
    <h2 id="player-skin-crop-title">牌手皮肤取景</h2>
    <div className="art-settings-grid">
      <div className="art-controls">
        <ArtCropPicker label={t("牌手皮肤")} items={cropSkins.map(item => ({
          id: item.id, name: item.name, art: playerSkinArt(item.id, registry),
        }))} selected={skin} choose={setSkin} />
        <strong className="art-crop-selection">{playerSkinName(skin, registry)}</strong>
        <label>显示窗口<select aria-label="显示窗口" value={surface} onChange={event => setSurface(event.target.value as CropWindow)}>
          {Object.entries(cropWindows).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        {fields.map(field => <label key={field.id}>
          <span>{field.label} <output>{field.display}</output></span>
          <input aria-label={field.label} type="range" min={field.min} max={field.max} step={field.step} value={crop[field.id]}
            disabled={!hasArt} onChange={event => settings.update(skin, surface, { ...crop, [field.id]: event.target.valueAsNumber })} />
        </label>)}
        <button type="button" className="lobby-button quiet" onClick={() => settings.update(skin, surface)} disabled={!hasArt}>恢复默认取景</button>
      </div>
      <div className="art-editor-view">
        <figure className={'player-skin-crop-preview crop-' + surface}>
          {surface === 'avatar' ? <PlayerSkinAvatar skin={skin} artSurface="original" /> : <DeckSkinPreview skin={skin} />}
          <figcaption>{hasArt ? cropWindows[surface] + '预览' : '暂未加入卡绘'}</figcaption>
        </figure>
      </div>
    </div>
  </section>
}
