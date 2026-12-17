import { t } from "./language"
import { useState, type ReactNode } from 'react'
import { collection, collectionEntries } from '../data/collection'
import type { ContentRestrictions, LocalContentRestrictions } from '../data/contentRestrictions'
import { defaultPlayerSkin, type PlayerSkinRegistry } from '../data/playerSkins'
import { displayCardName, displayPack } from './cardLanguage'
import { displaySkinName } from './displayNames'
import type { OnlineRestrictionStatus } from './OnlinePublisher'

type Option = { id: string; name: string }
type RestrictionListProps = {
  title: string; options: readonly Option[]; disabledIds: readonly string[]
  save: (ids: readonly string[]) => void; children?: ReactNode
}

function RestrictionList({ title, options, disabledIds, save, children }: RestrictionListProps) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState('')
  const query = search.trim().toLowerCase()
  const choices = options.filter(option => !disabledIds.includes(option.id) &&
    (option.name.toLowerCase().includes(query) || option.id.toLowerCase().includes(query)))
  const current = choices.find(option => option.id === selected)
  return <fieldset className="restriction-list">
    <legend>{title}</legend>
    {children}
    <label>{t("搜索")}<input type="search" aria-label={t('搜索 {title}', { title })} value={search} onChange={event => setSearch(event.target.value)} /></label>
    <label>{t("选择")}<select aria-label={t('选择要禁用的项目（{title}）', { title })} value={current?.id ?? ''}
      onChange={event => setSelected(event.target.value)}>
      <option value="">{t('请选择')}</option>
      {choices.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select></label>
    <button type="button" className="lobby-button quiet" disabled={!current}
      onClick={() => { if (current) save([...disabledIds, current.id]) }}>{t('暂时禁用')}</button>
    {disabledIds.length ? <ul>{disabledIds.map(id => {
      const name = options.find(item => item.id === id)?.name ?? id
      return <li key={id}><span>{name}</span><button type="button" className="lobby-button quiet"
        aria-label={t('恢复使用 {name}', { name })} onClick={() => save(disabledIds.filter(item => item !== id))}>{t('恢复使用')}</button></li>
    })}</ul> : <p className="muted">{t('暂无手动禁用项')}</p>}
  </fieldset>
}

function PublishedRestrictionList({ title, ids, names }: {
  title: string; ids: readonly string[]; names: ReadonlyMap<string, string>
}) {
  return <fieldset className="restriction-list">
    <legend>{title} · {ids.length}</legend>
    {ids.length ? <ul>{ids.map(id => <li key={id}>{names.get(id) ?? id}</li>)}</ul>
      : <p className="muted">{t('暂无禁用项')}</p>}
  </fieldset>
}

export function ContentRestrictionsPanel({ online, stale, restrictions, registry, automaticBans, save }: {
  online?: OnlineRestrictionStatus; stale: boolean
  restrictions: LocalContentRestrictions; registry: PlayerSkinRegistry; automaticBans: PlayerSkinRegistry
  save: (next: LocalContentRestrictions) => void | Promise<void>
}) {
  const [error, setError] = useState('')
  const [limitDraft, setLimitDraft] = useState<string>()
  const savedLimit = restrictions.skinSexinessLimit?.toString() ?? ''
  const limit = limitDraft ?? savedLimit
  const cards = collection.map(entry => ({ id: entry.id, name: displayCardName(entry.name, entry.id) + ' · ' + displayPack(entry.pack) }))
  const skins = registry.map(skin => ({ id: skin.id, name: displaySkinName(skin.id, registry) }))
  const published = online?.activeRestrictions
  async function persist(next: LocalContentRestrictions) {
    try {
      await save(next)
      setError('')
      return true
    } catch {
      setError('无法保存临时禁用设置。')
      return false
    }
  }
  function update(kind: keyof ContentRestrictions, ids: readonly string[]) {
    if (kind === 'cards' && ids.some(id => !collectionEntries.has(id) && !restrictions.cards.includes(id))) return
    persist({ ...restrictions, [kind]: ids })
  }
  return <section className="lobby-panel settings-panel" aria-label={t('临时禁用')}>
    <h2>{t('临时禁用')}</h2>
    <h3>{t('联机服禁用名单')}</h3>
    {stale && <p role="status">{t('暂时无法刷新联机名单。如有名单显示，为上次读取的结果。')}</p>}
    {!online && !stale && <p role="status">{t('正在读取联机禁用名单。')}</p>}
    {online && (online.active ? <>
      <p>{t(online.running ? '当前联机版本 {version}' : '联机服未运行 · 最后启用版本 {version}',
        { version: online.version ?? online.active.slice(0, 8) })}</p>
      {published ? <div className="restriction-layout">
        <PublishedRestrictionList title={t('卡牌')} ids={published.cards} names={new Map(cards.map(card => [card.id, card.name]))} />
        <PublishedRestrictionList title={t('牌手皮肤')} ids={published.skins} names={new Map(skins.map(skin => [skin.id, skin.name]))} />
      </div> : <p>{t('无法读取当前版本的禁用名单。')}</p>}
    </> : <p>{t('尚未启用过联机版。')}</p>)}
    <h3>{t('本地禁用设置')}</h3>
    <p>{t('修改立即应用到本地。通过「更新联机服」发布并切换版本后，联机名单才会更新。')}</p>
    <div className="restriction-layout">
      <RestrictionList title={t("卡牌")} options={cards} disabledIds={restrictions.cards} save={ids => update('cards', ids)} />
      <RestrictionList title={t("牌手皮肤")} options={skins} disabledIds={restrictions.skins} save={ids => update('skins', ids)}>
        <form className="restriction-skin-limit" onSubmit={async event => {
          event.preventDefault()
          if (await persist({ ...restrictions, skinSexinessLimit: limit === '' ? null : Number(limit) })) setLimitDraft(undefined)
        }}>
          <label>{t('尺度上限')}
            <input type="number" min={1} max={10} step={1} value={limit} placeholder={t('不限')}
              onChange={event => setLimitDraft(event.currentTarget.value)} />
          </label>
          <button type="submit" className="lobby-button quiet"
            disabled={limit === savedLimit}>{t("保存上限")}</button>
          <p className="page-note">{t('仅禁用尺度高于上限的皮肤，留空可解除尺度限制。')}</p>
        </form>
        {restrictions.skinSexinessLimit !== null && <details>
          <summary>{t('当前上限 {limit} · 按尺度禁用 {count} 个', { limit: restrictions.skinSexinessLimit, count: automaticBans.length })}</summary>
          {automaticBans.length > 0 && <p>{automaticBans.map(skin => displaySkinName(skin.id, registry)).join('、')}</p>}
          {automaticBans.some(skin => skin.id === defaultPlayerSkin) &&
            <p className="page-note">{t('史蒂文仍会作为禁用皮肤的默认替补。')}</p>}
        </details>}
        <strong>{t('手动禁用')}</strong>
      </RestrictionList>
    </div>
    {error && <p role="alert">{t(error)}</p>}
  </section>
}
