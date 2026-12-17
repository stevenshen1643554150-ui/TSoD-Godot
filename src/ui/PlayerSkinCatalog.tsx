import { t } from "./language"
import { useEffect, useId, useRef, useState } from 'react'
import { contentUnlocked, skinUnlockId, type Unlocks } from '../data/contentUnlocks'
import { orderPlayerSkins, playerSkinArt, playerSkinName, type PlayerSkinId } from '../data/playerSkins'
import { PlayerSkinAvatar } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { displaySkinName } from './displayNames'

export function PlayerSkinCatalog({ unlocks, excluded = [] }: { unlocks: Unlocks; excluded?: readonly PlayerSkinId[] }) {
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState<PlayerSkinId>()
  const keyword = query.trim().toLowerCase()
  const { registry, skinOrder } = usePlayerSkinRegistry()
  const visible = orderPlayerSkins(registry, skinOrder).filter(({ id, name }) => !excluded.includes(id) &&
    (id.toLowerCase().includes(keyword) || name.toLowerCase().includes(keyword) || displaySkinName(id, registry).toLowerCase().includes(keyword)))

  return <section className="lobby-panel skin-catalog" aria-label={t("牌手皮肤图鉴")}>
    <header className="panel-heading"><h2>{t("牌手皮肤")}</h2><small>{t('{count} 款', { count: visible.length })}</small></header>
    <div className="collection-filters">
      <label>{t("搜索")}<input type="search" aria-label={t("搜索牌手皮肤")} value={query} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    {visible.length ? <ul className="skin-gallery-grid">
      {visible.map(({ id: skin }) => {
        const name = displaySkinName(skin, registry)
        const art = playerSkinArt(skin, registry)
        const unlocked = contentUnlocked(unlocks, skinUnlockId(skin), registry)
        return <li key={skin}>
          <button type="button" className="skin-gallery-item" disabled={!art} data-locked={!unlocked}
            aria-label={art ? t('查看{name}原画', { name }) : name + t('暂无原画')} onClick={() => setPreview(skin)}>
            <PlayerSkinAvatar skin={skin} />
            <strong>{name}</strong>
            <small>{unlocked ? t('已解锁') : t('未解锁')}</small>
            <small>{art ? t('查看原画') : t('暂无原画')}</small>
          </button>
        </li>
      })}
    </ul> : <p className="muted">{t("没有符合搜索条件的皮肤。")}</p>}
    {preview && <OriginalArtwork skin={preview} close={() => setPreview(undefined)} />}
  </section>
}

function OriginalArtwork({ skin, close }: { skin: PlayerSkinId; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const { registry } = usePlayerSkinRegistry()
  const name = displaySkinName(skin, registry)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="lobby-panel player-skin-gallery" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="skin-full-art">
      <header className="panel-heading">
        <h2 id={title}>{name} {t("· 原画")}</h2>
        <button type="button" className="lobby-button quiet" onClick={close}>{t("返回图鉴")}</button>
      </header>
      <img src={playerSkinArt(skin, registry)} alt={t('{name}完整原画', { name })} />
    </div>
  </dialog>
}
