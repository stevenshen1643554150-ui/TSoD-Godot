import { OriginalArtwork } from './OriginalArtwork'
import { t } from "./language"
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react'
import { gameCardArt, gameCardIllustrations, packNames } from '../data/collection'
import { gameCardCropKey } from '../data/artCropStorage'
import { publishedContent } from '../data/publishedContent'
import { emptyArtCropSave, useArtCrops, type ArtCropSave } from './useArtCrops'
import { ArtCropPicker } from './ArtCropPicker'
import { useArtworkPreview, type ArtworkSurface } from './artworkPreview'

type Crop = { x: number; y: number; zoom: number }
const defaultCrop: Crop = { x: 50, y: 50, zoom: 1 }
type Settings = { crop: (id: string) => Crop; update?: (id: string, value?: Crop) => void; persistence: ArtCropSave }
const GameCardCrops = createContext<Settings>({ persistence: emptyArtCropSave, crop: id => Object.hasOwn(publishedContent?.crops.cards ?? {}, id)
  ? publishedContent?.crops.cards?.[id]?.card ?? defaultCrop : defaultCrop })

export const useCardCropSave = () => useContext(GameCardCrops).persistence

function readCrops() {
  try { return JSON.parse(localStorage.getItem(gameCardCropKey) ?? '{}') ?? {} }
  catch { return {} }
}

export function GameCardArtProvider({ children }: { children: ReactNode }) {
  const { crops, update, persistence } = useArtCrops<'card', Crop>('cards', gameCardCropKey, readCrops)
  return <GameCardCrops.Provider value={{ crop: id => crops[id]?.card ?? defaultCrop,
    update: (id, crop) => update(id, 'card', crop), persistence }}>{children}</GameCardCrops.Provider>
}

export function GameCardArtwork({ cardId, art, quick, className = '', alt = '', lazy = false, previewCrop = false, artSurface = 'original' }: {
  cardId: string; art?: string; className?: string; alt?: string; lazy?: boolean; quick?: boolean; previewCrop?: boolean; artSurface?: ArtworkSurface
}) {
  const { crop } = useContext(GameCardCrops)
  const image = useArtworkPreview(gameCardArt(cardId) ?? art, artSurface)
  if (!image.src) return null
  const { x, y, zoom } = previewCrop ? crop(cardId) : defaultCrop
  return <span className={'game-art-frame ' + className} data-game-art={cardId}
    data-preview-crop={previewCrop || undefined}
    style={previewCrop ? { '--card-art-x': `${x}%`, '--card-art-y': `${y}%`, '--card-art-zoom': zoom } as CSSProperties : undefined}>
    {quick && artSurface === 'original' && !lazy ? <OriginalArtwork key={image.src} src={image.src} alt={alt} />
      : <img key={image.src} fetchPriority={!lazy && artSurface === 'card' ? 'high' : undefined} {...image} alt={alt} draggable={false} decoding="async" loading={lazy ? 'lazy' : undefined} />}
  </span>
}

export function GameCardArtEditor() {
  const [selected, select] = useState('')
  const card = gameCardIllustrations.find(item => item.id === selected) ?? gameCardIllustrations[0]
  const settings = useContext(GameCardCrops)
  const crop = card ? settings.crop(card.id) : defaultCrop
  const fields = [
    { id: 'x', label: '游戏牌左右取景', min: 0, max: 100, step: 1, display: crop.x + '%' },
    { id: 'y', label: '游戏牌上下取景', min: 0, max: 100, step: 1, display: crop.y + '%' },
    { id: 'zoom', label: '游戏牌缩放', min: 1, max: 4, step: .05, display: crop.zoom.toFixed(2) + '×' },
  ] as const
  return <section className="lobby-panel art-settings-panel" aria-label="游戏牌卡绘取景">
    <h2>游戏牌卡绘取景</h2>
    {card ? <div className="art-settings-grid">
      <div className="art-controls">
        <ArtCropPicker label={t("游戏牌")} items={gameCardIllustrations.map(item => ({
          id: item.id, name: item.name, pack: packNames[item.pack], art: gameCardArt(item.id),
        }))} selected={card.id} choose={select} />
        <strong className="art-crop-selection">{card.name}</strong>
        {fields.map(field => <label key={field.id}>
          <span>{field.label} <output>{field.display}</output></span>
          <input aria-label={field.label} type="range" min={field.min} max={field.max} step={field.step} value={crop[field.id]}
            onChange={event => settings.update?.(card.id, { ...crop, [field.id]: event.target.valueAsNumber })} />
        </label>)}
        <button type="button" className="lobby-button quiet" onClick={() => settings.update?.(card.id)}>恢复整图</button>
      </div>
      <div className="art-editor-view"><GameCardArtwork cardId={card.id} className="art-editor-game-card" alt={card.name + '预览'} previewCrop /></div>
    </div> : <p>将图片放进卡包的「卡牌」文件夹，文件名使用卡牌名称。</p>}
  </section>
}
