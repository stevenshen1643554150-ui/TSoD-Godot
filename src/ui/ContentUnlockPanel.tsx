import { t } from "./language"
import { useState } from 'react'
import { contentUnlocked, skinUnlockId, type Unlocks } from '../data/contentUnlocks'
import { defaultPlayerSkin } from '../data/playerSkins'
import { PlayerSkinAvatar } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'

export function ContentUnlockPanel({ unlocks, onChange, storageError }: {
  unlocks: Unlocks; onChange: (ids: readonly string[], unlocked: boolean) => void; storageError: boolean
}) {
  const [status, setStatus] = useState<'all' | 'unlocked' | 'locked'>('all')
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const { registry } = usePlayerSkinRegistry()
  const hasSkin = (id: string) => contentUnlocked(unlocks, skinUnlockId(id), registry)
  const visible = registry.filter(skin => (!keyword || [skin.name, skin.id].some(value => value.toLowerCase().includes(keyword))) &&
    (status === 'all' || hasSkin(skin.id) === (status === 'unlocked')))
  const locked = visible.filter(skin => !hasSkin(skin.id))
  return <section className="lobby-panel content-unlock-panel" aria-label={t("皮肤解锁")}>
    <div className="content-unlock-toolbar collection-filters">
      <label>解锁状态<select aria-label="解锁状态" value={status} onChange={event => setStatus(event.target.value as typeof status)}>
        <option value="all">全部</option><option value="unlocked">{t("已解锁")}</option><option value="locked">{t("未解锁")}</option>
      </select></label>
      <label>{t("搜索")}<input type="search" aria-label="搜索皮肤" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button type="button" className="lobby-button" disabled={!locked.length}
        onClick={() => onChange(locked.map(skin => skinUnlockId(skin.id)), true)}>解锁筛选结果</button>
    </div>
    {storageError && <p role="alert">无法保存皮肤解锁。</p>}
    {visible.length ? <ul className="content-unlock-list" aria-label="可管理的皮肤">
      {visible.map(skin => {
        const unlocked = hasSkin(skin.id)
        const starter = skin.id === defaultPlayerSkin
        return <li key={skin.id}>
          <PlayerSkinAvatar skin={skin.id} />
          <span><strong>{skin.name}</strong></span>
          <small className={unlocked ? 'legal-label' : 'muted'}>{starter ? '默认' : unlocked ? t('已解锁') : t('未解锁')}</small>
          <button type="button" className="lobby-button quiet" disabled={starter}
            onClick={() => onChange([skinUnlockId(skin.id)], !unlocked)}
            aria-label={(unlocked ? '锁定' : '解锁') + skin.name}>{unlocked ? '锁定' : '解锁'}</button>
        </li>
      })}
    </ul> : <p className="muted">没有符合筛选条件的皮肤。</p>}
  </section>
}
