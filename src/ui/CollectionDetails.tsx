import { t } from "./language"
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { battleCatalog, editableCards, relatedFaces, type CollectionEntry } from '../data/collection'
import { CollectionArtGallery, hasUnitArt, UnitArt, type CollectionArtEntry } from './unitArt'
import { KeywordDefinitions, PhantomText } from './KeywordReference'
import { GameCardArtwork } from './GameCardArtwork'
import { keywordsInText } from './keywords'
import { cardDescriptionPresentation, defaultCardLabel, displayCardName, displayPack } from './cardLanguage'

export const kinds = { unit: '随从', audio: '音轨', image: '影像', cipher: '密文', plugin: '插件', option: '技能选项' }
type Group = ReturnType<typeof relatedFaces>[number]

function RelatedDialog({ group, close }: { group: Group; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [original, setOriginal] = useState<CollectionArtEntry>()
  function dismiss() {
    dialog.current?.close()
    close()
  }
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="related-card-dialog" aria-labelledby={title} data-action-ui
    onCancel={event => { event.preventDefault(); event.stopPropagation(); dismiss() }}
    onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
    <div className="related-card-inner">
      <header className="panel-heading">
        <h2 id={title}>{displayCardName(group.keyword)}</h2>
        <button type="button" className="lobby-button quiet" onClick={dismiss} aria-label={t("关闭衍生内容")}>×</button>
      </header>
      <ul className="related-card-list">
        {group.entries.map(entry => <li key={entry.name} className={'card-surface card-' + entry.kind}
          data-card-tone={entry.kind === 'unit' || entry.kind === 'option' ? undefined : entry.kind}>
          <RelatedCardArt entry={entry} onOpen={setOriginal} />
          <small>{displayPack(entry.pack)} · {entry.kind === 'option' ? t(kinds.option) : t('衍生{type}', { type: t(kinds[entry.kind]) })}</small>
          <h3>{displayCardName(entry.name, entry.cardId ?? entry.unitId)}</h3>
          {entry.stats && <p>{t("攻击")} {entry.stats.attack} · {t("生命")} {entry.stats.health}</p>}
          {entry.durability !== undefined && <p>{t("初始耐久")} {entry.durability ?? '∞'}</p>}
          <LinkedCardDescription text={entry.description} id={entry.cardId ?? entry.unitId} className="card-description" legacy />
        </li>)}
      </ul>
    </div>
    {original && <CollectionArtGallery entry={original}
      tone={original.kind === 'unit' ? battleCatalog.units[original.id]?.appearance : original.kind}
      close={() => setOriginal(undefined)} />}
  </dialog>
}

function RelatedCardArt({ entry, onOpen }: { entry: Group['entries'][number]; onOpen: (card: CollectionArtEntry) => void }) {
  const id = entry.cardId ?? entry.unitId ?? entry.name
  const { kind, art, unitId, cardId } = entry
  const unitArtwork = unitId && hasUnitArt(unitId)
  if (!unitArtwork && !art) return null
  const name = displayCardName(entry.name, id)
  const alt = t('{name}卡绘', { name })
  return <button type="button" className="detail-art-trigger related-card-art" aria-haspopup="dialog"
    aria-label={t('查看{name}原画', { name })} onClick={() => onOpen({ id, name: entry.name, kind, art })}>
    {unitArtwork ? <span className="detail-unit-art" role="img" aria-label={alt}><UnitArt unitId={unitId} surface="detail" fallback={null} /></span>
      : cardId ? <GameCardArtwork cardId={cardId} art={art} className="related-card-art" alt={alt} />
        : <img className="related-card-art" src={art} alt={alt} />}
  </button>
}

export function CollectionDescription({ entry }: { entry: CollectionEntry }) {
  return <>
    <LinkedCardDescription text={entry.description} id={entry.id} className="card-description" legacy />
    {entry.catalogOnly && <p><em>{t(entry.catalogOnly.appearanceCondition)}</em></p>}
  </>
}

export const TeamDescriptionContext = createContext(false)

export function LinkedCardDescription({ text, id, className, legacy = false, includeKeywords = true, interactive = true, onLinkDialog }: {
  text: string; id?: string; className?: string; legacy?: boolean; includeKeywords?: boolean; interactive?: boolean; onLinkDialog?: (open: boolean) => void
}) {
  const [open, setOpen] = useState<Group>()
  const team = useContext(TeamDescriptionContext)
  const { text: description, links } = cardDescriptionPresentation(text, id, undefined, team)
  const custom = interactive ? (links ?? []).flatMap(link => {
    const target = editableCards.get(link.targetId)
    const label = description.slice(link.start, link.end)
    return target && label.trim() ? [{ group: { keyword: displayCardName(target.name, link.targetId), entries: [target] },
      start: link.start, label }] : []
  }) : []
  const authored = interactive && legacy && id ? relatedFaces(id).flatMap(group => {
    const translated = displayCardName(group.keyword)
    const label = description.includes(translated) ? translated : defaultCardLabel(group.keyword)
    const start = description.indexOf(label)
    return start === -1 || custom.some(word => word.start < start + label.length && start < word.start + word.label.length)
      ? [] : [{ group, start, label }]
  }) : []
  const words = [...custom, ...authored].sort((left, right) => left.start - right.start)
  let cursor = 0
  return <>
    <p className={className}>{words.map(({ group, start, label }) => {
      if (start < cursor) return null
      const before = description.slice(cursor, start)
      cursor = start + label.length
      return <span key={start}><PhantomText text={before} localized /><button type="button" className="related-card-keyword"
        aria-haspopup="dialog" data-action-ui onClick={event => { event.stopPropagation(); onLinkDialog?.(true); setOpen(group) }}>{label}</button></span>
    })}<PhantomText text={description.slice(cursor)} localized /></p>
    {includeKeywords && <KeywordDefinitions keywords={keywordsInText(cardDescriptionPresentation(text, id, 'zh', team).text)} />}
    {open && <RelatedDialog group={open} close={() => { setOpen(undefined); onLinkDialog?.(false) }} />}
  </>
}
