import { useCollectionArt } from './useCollectionArt'
import { BattleIcon } from './BattleIcon'
import { currentLanguage, t } from './language'
import { teamDescription, displayCardName, displayCardDescription, displayCardPoolOwnership, displayPack } from './cardLanguage'
import { useContext, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { collectionDeckErrors, collectionDisplayEntries, collectionEntries, battleCatalog, packNames, waitingForBattle, type CollectionEntry } from '../data/collection'
import { encodeNamedDeck, sortDeckCards } from '../data/deckCode'
import { ExampleDeckPicker } from './ExampleDeckPicker'
import { DeckSelect } from './DeckSelect'
import { defaultEnglishDeckName, displayDeckName } from './displayNames'
import { DeckCodeDialog } from './DeckCodeDialog'
import { defaultPlayerSkin } from '../data/playerSkins'
import { availablePlayerSkin, type Unlocks } from '../data/contentUnlocks'
import { DeckSkinPreview, PlayerSkinPicker } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { copiesOwned, deckShortages, purchasePrice, type Inventory } from '../data/economy'
import type { DeckList } from '../engine/deck'
import { aiDeckSignature } from '../engine/aiExperience'
import { shownIn, toggleDeckMode, maxDeckNameLength, normalizeDeckEnglishName, type SavedDeck } from '../data/localDecks'
import { playClickSound } from './clickSound'
import { CardPreview, cardGlyph, useCardPreview, type PreviewDetails } from './CardPreview'
import { CollectionArtGallery, hasUnitArt, UnitArt } from './unitArt'
import { useGameConfirm } from './GameConfirm'
import { TeamDescriptionContext, CollectionDescription, kinds } from './CollectionDetails'
import { KeywordReference } from './KeywordReference'
import { GameCardArtwork } from './GameCardArtwork'
import { allowedSkin, bannedDeckCards, temporarilyBanned, type ContentRestrictions } from '../data/contentRestrictions'

import type { SimulationSample } from './ExperimentPanel'

const ExperimentPanel = lazy(() => import('./ExperimentPanel'))
const ExampleDeckTraining = lazy(() => import('./DeckTacticsPanel'))

const glyphs = { unit: '◇', ...cardGlyph }
const toneOf = (entry: CollectionEntry) => entry.kind === 'unit' ? battleCatalog.units[entry.id]?.appearance ?? 'jade' : entry.kind
const lanes = ['左路', '中路', '右路']
const sameCards = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, index) => id === b[index])
const compactDeckLayout = '(orientation: portrait) and (max-width: 600px), (orientation: landscape) and (max-height: 500px) and ((pointer: coarse) or (max-width: 999px))'

export function previewEntry(entry: CollectionEntry): PreviewDetails {
  return { name: entry.name, caption: displayPack(entry.pack) + ' · ' + t(kinds[entry.kind]), tone: toneOf(entry),
    description: entry.description, glyph: glyphs[entry.kind], art: entry.art, appearanceCondition: entry.catalogOnly?.appearanceCondition,
    ...(entry.kind === 'unit' ? { unitId: entry.id } : { cardId: entry.id, initialDurability: entry.durability }) }
}
const typeFilters = [
  ['', '全部类型'], ['unit', '随从牌'], ['game', '游戏牌'],
  ['audio', '游戏牌·音轨'], ['image', '游戏牌·影像'], ['cipher', '游戏牌·密文'],
  ...(packNames.wulin ? [['plugin', '游戏牌·插件']] as const : []),
] as const

export function CollectionBrowser({ inventory, openTrade, children, add, addReason, banned, playableOnly, addLabel = '加入套牌' }: {
  inventory?: Inventory
  openTrade?: (entry: CollectionEntry) => void
  children?: ReactNode
  add?: (entry: CollectionEntry) => void
  addReason?: (entry: CollectionEntry) => string
  banned: readonly string[]
  playableOnly?: boolean
  addLabel?: string
}) {
  const { current: cardInspection, bind: inspectCard } = useCardPreview({ touchOnly: true, openOnClick: !!children })
  const [pack, setPack] = useState('')
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [original, setOriginal] = useState<CollectionEntry>()
  const team = useContext(TeamDescriptionContext)
  const keyword = query.trim().toLowerCase()
  const visible = collectionDisplayEntries.filter(entry => (!playableOnly || entry.playable) &&
    (!pack || entry.pack === pack) && (!kind || (kind === 'game' ? entry.kind !== 'unit' : entry.kind === kind)) &&
    (entry.name.toLowerCase().includes(keyword) || (team && teamDescription(entry.id) || entry.description).toLowerCase().includes(keyword) ||
      displayCardName(entry.name, entry.id).toLowerCase().includes(keyword) || (!team || !teamDescription(entry.id)) && displayCardDescription(entry.description, entry.id).toLowerCase().includes(keyword)))
  const grid = useCollectionArt(visible.map(item => item.id).join('|'))
  const detail = visible.find(entry => entry.id === selected) ?? visible[0]
  const detailHasUnitArt = detail?.kind === 'unit' && hasUnitArt(detail.id)
  const detailArt = detail && (detail.kind !== 'unit' && detail.art
    ? <span className="detail-legacy-art detail-card-art card-surface" data-card-tone={toneOf(detail)} data-collection-frame={detail.kind}>
        <GameCardArtwork cardId={detail.id} alt={t('{name}卡绘', { name: displayCardName(detail.name, detail.id) })} />
      </span>
    : detail.art && !detailHasUnitArt ? <span className="detail-legacy-art detail-card-art" data-collection-frame={detail.kind}>
      <img className="detail-legacy-art" src={detail.art} alt={t('{name}卡绘', { name: displayCardName(detail.name, detail.id) })} />
    </span> :
    <span className={'detail-emblem card-surface card-' + detail.kind + (detailHasUnitArt ? ' detail-unit-art detail-card-art' : '')}
      data-card-tone={toneOf(detail)} data-collection-frame={detail.kind} data-content-locked={!!detail.catalogOnly || undefined} aria-hidden="true">
      <UnitArt unitId={detail.kind === 'unit' ? detail.id : undefined} surface="detail" fallback={glyphs[detail.kind]} />
    </span>)
  const reason = detail && !detail.catalogOnly && addReason?.(detail)
  const packs = [...new Set(visible.map(entry => entry.pack))]
  const inspected = cardInspection && collectionDisplayEntries.find(entry => entry.id === cardInspection.key)
  const inspectedReason = inspected && !inspected.catalogOnly && addReason?.(inspected)
  const tradeLabel = (entry: CollectionEntry, owned: Inventory) => copiesOwned(owned, entry.id) > 0
    ? t('买卖卡牌') : entry.playable ? t('购买 · {cost} 金币', { cost: purchasePrice(entry) }) : t('查看购买状态')

  function renderCard(entry: CollectionEntry) {
    const copies = entry.catalogOnly ? 0 : inventory && copiesOwned(inventory, entry.id)
    const locked = copies === 0
    const quickAdd = entry.catalogOnly ? undefined : add
    const inspection = inspectCard(entry.id, previewEntry(entry))
    return <button key={entry.id} type="button" aria-pressed={detail?.id === entry.id}
      {...inspection}
      className={'collection-card card-surface card-' + entry.kind} data-card-tone={toneOf(entry)} data-collection-frame={entry.kind} data-click-sound="unit"
      data-content-locked={locked || undefined} data-quick-add={quickAdd ? '' : undefined} onClick={event => {
        setSelected(entry.id)
        if (children && window.matchMedia(compactDeckLayout).matches) inspection.onClick?.(event)
      }}
      onDoubleClick={quickAdd ? () => {
        const blocked = addReason?.(entry)
        playClickSound(blocked ? 'blocked' : 'add')
        if (!blocked) quickAdd(entry)
      } : undefined}>
      {entry.kind !== 'unit' ? <GameCardArtwork cardId={entry.id} className="collection-legacy-art card-art" artSurface="card" lazy />
      : hasUnitArt(entry.id) ? <span className="collection-unit-art card-art" aria-hidden="true">
        <UnitArt unitId={entry.id} surface="detail" lazy artSurface="card" fallback={glyphs.unit} />
      </span> : entry.art ? <img className="collection-legacy-art" src={entry.art} alt="" loading="lazy" decoding="async" /> :
        <span aria-hidden="true">{glyphs[entry.kind]}</span>}
      {locked && <svg className="collection-seal" aria-hidden="true" viewBox="0 0 24 28">
        <path d="M1 1H23V21L12 27 1 21Z" fill="#141b29" stroke="#dac49a"/>
        <path d="M8 13V10a4 4 0 0 1 8 0v3" fill="none" stroke="#fbe8bf" strokeWidth="2"/>
        <rect x="6" y="12" width="12" height="8" rx="2" fill="#fbe8bf"/>
        <path d="M12 15v2" stroke="#352a25" strokeWidth="2" strokeLinecap="round"/>
      </svg>}
      <strong>{displayCardName(entry.name, entry.id)}</strong>
      <small>{t(kinds[entry.kind])}{locked ? ' · ' + t('未拥有') : copies !== undefined ? ' · ' + t('持有 {count}', { count: copies }) : !entry.playable && ' · ' + t('效果待移植')}</small>
      {banned.includes(entry.id) && <small className="restricted-card-label">{t(temporarilyBanned)}</small>}
    </button>
  }

  return <div className={'collection-layout' + (children ? ' with-deck' : '')}>
    <section className="lobby-panel card-library" aria-label={t("卡牌收藏")}>
      <header className="panel-heading"><h2><BattleIcon name="hand" />{t("卡牌收藏")}</h2><small>{t('{count} 张', { count: visible.length })}</small><KeywordReference /></header>
      <div className="collection-filters">
        <label>{t("卡包")}<select aria-label={t("卡包")} value={pack} onChange={event => setPack(event.target.value)}>
          <option value="">{t("全部卡包")}</option>
          {Object.keys(packNames).map(id => <option key={id} value={id}>{displayPack(id)}</option>)}
        </select></label>
        <label>{t("类型")}<select aria-label={t("类型")} value={kind} onChange={event => setKind(event.target.value)}>
          {typeFilters.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
        </select></label>
        <label>{t("搜索")}<input type="search" placeholder={t("卡名、效果或技能说明")} value={query} onChange={event => setQuery(event.target.value)} /></label>
      </div>
      {openTrade && inventory && <p aria-label={t("当前卡池持有比例")}>{displayCardPoolOwnership(inventory, visible.filter(entry => !entry.catalogOnly))}</p>}
      {add && <p className="collection-hint">{t('双击牌面可{action}', { action: t(addLabel).toLowerCase() })}</p>}
      <div ref={grid} className="collection-groups">
        {packs.map(id => {
          const entries = visible.filter(entry => entry.pack === id)
          const units = entries.filter(entry => entry.kind === 'unit')
          const cards = entries.filter(entry => entry.kind !== 'unit')
          return <section className="collection-pack" aria-label={displayPack(id)} key={id}>
            {packs.length > 1 && <h3>{displayPack(id)}</h3>}
            {!!units.length && <section aria-label={t("随从牌")} className="collection-group">
              <h3>{t("随从牌")}</h3>
              <div className="collection-cards">{units.map(renderCard)}</div>
            </section>}
            {!!cards.length && <section aria-label={t("游戏牌")} className={'collection-group' + (units.length ? ' separated' : '')}>
              <h3>{t("游戏牌")}</h3>
              <div className="collection-cards">{cards.map(renderCard)}</div>
            </section>}
          </section>
        })}
        {!visible.length && <p className="muted">{t("没有符合条件的卡牌。")}</p>}
      </div>
    </section>
    <div className="collection-sidebars">
      <section key={detail?.id} className="lobby-panel card-details" data-card-kind={detail?.kind} aria-label={t("卡牌详情")} tabIndex={0}>
        {detail ? <>
          {detailHasUnitArt || detail.art
            ? <button type="button" className="detail-art-trigger" aria-haspopup="dialog" aria-label={t('查看{name}原画', { name: displayCardName(detail.name, detail.id) })}
                onClick={() => setOriginal(detail)}>{detailArt}</button>
            : detailArt}
          <small>{displayPack(detail.pack)} · {t(kinds[detail.kind])}</small>
          <h2>{displayCardName(detail.name, detail.id)}</h2>
          {detail.kind === 'unit' && <dl className="detail-stats">
            <div><dt><BattleIcon name="attack" />{t("攻击")}</dt><dd>{detail.stats.attack}</dd></div>
            <div><dt><BattleIcon name="health" />{t("生命")}</dt><dd>{detail.stats.health}</dd></div>
            <div><dt><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M10 3A9 9 0 1 0 21 14 8 8 0 0 1 10 3Z"/><path d="M16 3v6m-3-3h6"/></svg>{t("休眠")}</dt><dd>{detail.stats.sleep}</dd></div>
          </dl>}
          {(detail.kind === 'image' || detail.kind === 'plugin') && detail.durability !== undefined && <p>{t("初始耐久")} {detail.durability ?? '∞'}</p>}
          <CollectionDescription key={detail.id} entry={detail} />
          {banned.includes(detail.id) && <p className="restricted-card-label">{t(temporarilyBanned)}</p>}
          {detail.catalogOnly || (inventory && copiesOwned(inventory, detail.id) === 0) ? <small>{t("尚未拥有")}</small>
            : !detail.playable && <small>{t("可加入套牌，效果移植后才能用于对战。")}</small>}
          {detail.catalogOnly ? <div className="deck-buttons"><button type="button" className="lobby-button" disabled>{t('无法获取')}</button></div>
          : <div className="deck-buttons">
            {add && <button className="lobby-button accent" data-click-sound="add" disabled={!!reason} onClick={() => add(detail)}>{t(addLabel)}</button>}
            {openTrade && inventory && <button type="button" className="lobby-button" aria-haspopup="dialog" onClick={() => openTrade(detail)}>
              {tradeLabel(detail, inventory)}
            </button>}
          </div>}
          {reason && <small role="status">{t(reason)}</small>}
        </> : <p className="muted">{t("选择一张牌查看详情。")}</p>}
      </section>
      {children}
    </div>
    {cardInspection && <CardPreview preview={cardInspection} catalog actions={inspected && <div className="deck-buttons">
      {inspected.catalogOnly || cardInspection.details.appearanceCondition
        ? <button type="button" className="lobby-button" disabled>{t('无法获取')}</button>
        : <>
          {children && add && <button type="button" className="lobby-button accent" data-click-sound="add" disabled={!!inspectedReason} onClick={() => {
            add(inspected)
            cardInspection.close()
          }}>{t(addLabel)}</button>}
          {inventory && openTrade && <button type="button" className="lobby-button" aria-haspopup="dialog" onClick={() => {
            cardInspection.close()
            openTrade(inspected)
          }}>{tradeLabel(inspected, inventory)}</button>}
        </>}
      {(inspected.art || inspected.kind === 'unit' && hasUnitArt(inspected.id)) &&
        <button type="button" className="lobby-button" aria-haspopup="dialog" onClick={() => {
          cardInspection.close()
          setOriginal(inspected)
        }}>{t('查看原画')}</button>}
      {inspectedReason && <small>{t(inspectedReason)}</small>}
    </div>} />}
    {original && <CollectionArtGallery key={original.id} entry={original} tone={toneOf(original)} close={() => setOriginal(undefined)} />}
  </div>
}

function nameOf(id: string) {
  return collectionEntries.get(id)?.name ?? id
}

export function DeckBuilder({ unlocks, inventory, decks, examples, simulationPool, evaluateDeck = true, recommendDeck = false,
  initialDraft, editingExamples = false, openTrade, save, remove, onDirtyChange, restrictions }: {
  unlocks: Unlocks
  inventory: Inventory
  decks: SavedDeck[]; examples?: readonly SavedDeck[]; simulationPool?: SimulationSample[]; evaluateDeck?: boolean; recommendDeck?: boolean
  initialDraft?: SavedDeck; editingExamples?: boolean; save: (deck: SavedDeck) => boolean | Promise<boolean>; remove: (id: string) => boolean | Promise<boolean>
  onDirtyChange: (dirty: boolean) => void
  openTrade?: (entry: CollectionEntry) => void
  restrictions: ContentRestrictions
}) {
  const [teamText, setTeamText] = useState(false)
  const [showExamples, setShowExamples] = useState(false)
  const [draft, setDraft] = useState<SavedDeck | null>(initialDraft ?? null)
  const [previewId, setPreviewId] = useState<string>()
  const [notice, setNotice] = useState('')
  const [simulation, setSimulation] = useState<'evaluate' | 'recommend' | null>(null)
  const [transfer, setTransfer] = useState<{ code?: string } | null>(null)
  const [copying, setCopying] = useState(false)
  const [retraining, setRetraining] = useState<SavedDeck>()
  const { current: compositionPreview, bind: bindCompositionPreview } = useCardPreview({ openOnClick: true })
  const { registry } = usePlayerSkinRegistry()
  const existing = decks.find(deck => deck.id === draft?.id)
  const preview = !editingExamples ? examples?.find(deck => deck.id === previewId) : undefined
  const viewedDeck = draft ?? preview
  const composition = useRef<HTMLElement>(null)
  const compositionToggle = useRef<HTMLButtonElement>(null)
  const compositionId = useId()
  const [compositionOpen, setCompositionOpen] = useState(false)
  useEffect(() => {
    if (!compositionOpen) return
    const mobile = window.matchMedia(compactDeckLayout)
    const inspectionOpen = 'dialog[open], .touch-preview-scrim'
    const dismissOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || event.target.closest(inspectionOpen) ||
        composition.current?.contains(event.target) || compositionToggle.current?.contains(event.target)) return
      setCompositionOpen(false)
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector(inspectionOpen)) return
      setCompositionOpen(false)
      compositionToggle.current?.focus()
    }
    const sync = () => { if (!mobile.matches) setCompositionOpen(false) }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('keydown', dismissOnEscape)
    mobile.addEventListener('change', sync)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('keydown', dismissOnEscape)
      mobile.removeEventListener('change', sync)
    }
  }, [compositionOpen])
  const errors = viewedDeck ? collectionDeckErrors(viewedDeck) : []
  const waiting = viewedDeck ? waitingForBattle(viewedDeck) : []
  const needed = viewedDeck && !editingExamples ? deckShortages(inventory, viewedDeck) : []
  const shortages = new Map(needed.map(({ id, owned, needed }) => [id, needed - owned]))
  const banned = viewedDeck ? bannedDeckCards(viewedDeck, restrictions.cards) : []
  const legal = !!viewedDeck && !viewedDeck.invalidCode && !errors.length && !waiting.length && !needed.length
  const playable = legal && !banned.length
  const hasChanges = !!draft && (!existing || draft.visibleIn !== existing.visibleIn || draft.name !== existing.name || draft.skin !== existing.skin ||
    (draft.englishName ?? '') !== (existing.englishName ?? '') ||
    draft.invalidCode !== existing.invalidCode || !sameCards(draft.units, existing.units) || !sameCards(draft.cards, existing.cards))

  function deckThumbnail(id?: string) {
    const entry = id && collectionEntries.get(id)
    return <span aria-hidden="true" className="deck-thumbnail" data-empty={!entry || undefined}>
      {entry ? entry.kind === 'unit'
        ? <UnitArt unitId={entry.id} surface="detail" artSurface="icon" fallback={glyphs.unit} />
        : <GameCardArtwork cardId={entry.id} art={entry.art} artSurface="icon" lazy />
        : <BattleIcon name="unitObject" />}
    </span>
  }

  function compositionEntry(id: string, lane?: string) {
    const entry = collectionEntries.get(id)
    if (!entry) return <strong>{id}</strong>
    return <button type="button" className={'composition-card-name ' + (lane ? 'deck-lane-entry' : 'deck-card-entry')} {...bindCompositionPreview(id, previewEntry(entry))}>
      {deckThumbnail(id)}
      {lane && <small>{lane}</small>}
      <span>{displayCardName(entry.name, entry.id)}{restrictions.cards.includes(id) && <small className="restricted-card-label"> · {t(temporarilyBanned)}</small>}</span>
    </button>
  }

  function missingCard(id: string, label: string) {
    const entry = collectionEntries.get(id)
    if (!entry || !openTrade) return <span className="item-shortage">{label}</span>
    return <button type="button" className="item-shortage" aria-haspopup="dialog"
      aria-label={t('购买{name} · {action}', { name: displayCardName(entry.name, entry.id), action: t(label) })} onClick={() => openTrade(entry)}>{t(label)}</button>
  }
  useEffect(() => onDirtyChange(hasChanges), [hasChanges, onDirtyChange])

  const { confirm } = useGameConfirm()
  async function switchDraft(next: SavedDeck | null, exampleId?: string) {
    if (hasChanges && !await confirm({ title: '放弃套牌修改？', description: '当前套牌的修改尚未保存。', confirmLabel: '放弃修改' })) return false
    setDraft(next)
    setPreviewId(exampleId)
    setSimulation(null)
    setNotice('')
    return true
  }

  const localChoices = decks.map(deck => ({ ...deck, id: 'personal:' + deck.id,
    englishName: deck.englishName ?? defaultEnglishDeckName(deck) }))
  const sampleChoices = !editingExamples ? (examples ?? []).map(deck => ({ ...deck, id: 'example:' + deck.id,
    englishName: deck.englishName ?? defaultEnglishDeckName(deck) })) : []

  function chooseDeck(id: string) {
    if (id.startsWith('example:')) {
      const sample = examples?.find(deck => 'example:' + deck.id === id)
      if (sample && !editingExamples) void switchDraft(null, sample.id)
      return
    }
    void switchDraft(decks.find(deck => 'personal:' + deck.id === id) ?? null)
  }

  async function copyExample(example: SavedDeck) {
    const copy = { ...example, id: crypto.randomUUID(), englishName: undefined, units: [...example.units], cards: [...example.cards] }
    if (!await switchDraft(copy)) return
    setShowExamples(false)
    setNotice('已创建可编辑副本，保存后会出现在我的套牌里。')
  }

  function create() {
    switchDraft({ id: crypto.randomUUID(), name: editingExamples ? '新示例套牌' : '新套牌', units: [], cards: [] })
  }

  function canAdd(entry: CollectionEntry) {
    if (!draft) return '先创建或选择一套套牌。'
    if (entry.kind === 'unit') {
      if (draft.units.some(id => nameOf(id) === entry.name)) return '套牌已有同名随从。'
      return draft.units.length >= 3 ? '随从位置已满。' : ''
    }
    if (draft.cards.filter(id => nameOf(id) === entry.name).length >= 2) return '同名游戏牌最多携带两张。'
    return draft.cards.length >= 20 ? '游戏牌数量已满。' : ''
  }

  function add(entry: CollectionEntry) {
    if (!draft || canAdd(entry)) return
    if (entry.kind === 'unit') setDraft({ ...draft, units: [...draft.units, entry.id] })
    else setDraft({ ...draft, cards: [...draft.cards, entry.id] })
  }

  function moveUnit(index: number, direction: number) {
    if (!draft) return
    const units = [...draft.units]
    const destination = index + direction
    if (!units[destination]) return
    const source = units[index]
    units[index] = units[destination]
    units[destination] = source
    setDraft({ ...draft, units })
  }

  async function saveDraft() {
    if (!draft?.name.trim()) return
    const cleaned = sortDeckCards({ ...draft, name: draft.name.trim(), englishName: normalizeDeckEnglishName(draft.englishName),
      skin: editingExamples ? undefined : draft.skin ?? defaultPlayerSkin })
    if (await save(cleaned)) {
      setDraft(current => current === draft ? cleaned : current)
      setNotice(errors.length || draft.invalidCode ? '已保存为草稿。' : banned.length ? '套牌已保存，含有暂时禁止使用的卡牌，无法出战。' :
        needed.length ? '套牌已保存。持有份数不足，暂不可出战。' : '套牌已保存。')
      if (editingExamples && existing && aiDeckSignature(existing) !== aiDeckSignature(cleaned) && await confirm({
        title: '重训「' + displayDeckName(cleaned) + '」？',
        description: '牌表已保存。可以用当前三档训练设置为新版牌表重新积累经验。',
        cancelLabel: '暂不重训',
        confirmLabel: '立刻重训',
      })) setRetraining(cleaned)
    }
  }

  async function duplicateDraft() {
    if (!draft?.name.trim() || copying) return
    const suffix = '-Duplicate'
    const duplicateName = (name: string) => name.trim().slice(0, maxDeckNameLength - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix
    const englishName = editingExamples ? normalizeDeckEnglishName(draft.englishName) ?? defaultEnglishDeckName(draft) : undefined
    const copy = sortDeckCards({ ...draft, id: crypto.randomUUID(), name: duplicateName(draft.name),
      englishName: englishName ? duplicateName(englishName) : undefined, units: [...draft.units] })
    setCopying(true)
    try {
      if (await save(copy)) {
        setDraft(current => current === draft ? copy : current)
        setSimulation(null)
        setNotice('副本已保存。')
      }
    } finally { setCopying(false) }
  }

  const saveButton = draft && <button type="button" className="lobby-button accent deck-save-button"
    disabled={!draft.name.trim() || (editingExamples && !legal)} onClick={saveDraft}>
    {editingExamples ? t('保存示例套牌') : t('保存套牌')}
  </button>

  return <TeamDescriptionContext.Provider value={teamText}>
    <div className="builder-toolbar">
      <button className="lobby-button" onClick={create}>{editingExamples ? t('新建示例套牌') : t('新建套牌')}</button>
      {recommendDeck && simulationPool && <button className="lobby-button quiet" disabled={!simulationPool.length}
        title={!simulationPool.length ? t('当前没有可用的对手样本') : undefined} onClick={() => setSimulation('recommend')}>{t("一键创建推荐套牌")}</button>}
      {examples && <button className="lobby-button quiet" onClick={() => setShowExamples(true)}>{t("创建示例套牌")}</button>}
      <button className="lobby-button quiet" type="button" onClick={() => setTransfer({})}>{t("导入套牌")}</button>
      <button className="lobby-button quiet" type="button" aria-pressed={teamText} onClick={() => setTeamText(value => !value)}>
        {currentLanguage() === 'en' ? 'Card text' : '卡牌描述'} · {teamText ? '2v2' : '1v1'}
      </button>
      <DeckSelect label={editingExamples ? '已保存的示例套牌' : '我的套牌'}
        groups={editingExamples ? [{ decks: localChoices }] : [
          { label: '我的套牌', decks: localChoices }, { label: '示例套牌', decks: sampleChoices },
        ]}
        value={preview ? 'example:' + preview.id : existing ? 'personal:' + existing.id : ''}
        placeholder={editingExamples ? '选择已保存的套牌' : '选择套牌'} allowEmpty
        skinOf={deck => editingExamples || deck.id.startsWith('example:') ? null : allowedSkin(availablePlayerSkin(unlocks, deck.skin, registry),
          restrictions.skins, defaultPlayerSkin)}
        choose={chooseDeck} />
    </div>
    <button className="lobby-button deck-drawer-tab" ref={compositionToggle} type="button"
      aria-controls={compositionId} aria-expanded={compositionOpen} onClick={() => setCompositionOpen(!compositionOpen)}>
      {t('套牌')}
    </button>
    {!!simulationPool?.length && simulation && (simulation === 'recommend' ? recommendDeck : evaluateDeck && playable) && <Suspense fallback={<p>{t("正在加载模拟工具…")}</p>}>
      <ExperimentPanel key={simulation + (simulation === 'evaluate' ? JSON.stringify([draft?.units, draft?.cards]) : '')}
        pool={simulationPool} autoStart={simulation} bannedCards={restrictions.cards}
        deck={simulation === 'evaluate' ? draft! : undefined}
        onRecommended={async deck => {
          if (await switchDraft({ ...deck, id: crypto.randomUUID(), name: 'AI 推荐套牌' })) setNotice('已创建 AI 推荐套牌，可继续调整并保存。')
        }} />
    </Suspense>}
    <CollectionBrowser inventory={editingExamples ? undefined : inventory} openTrade={openTrade}
      add={preview ? undefined : add} addReason={preview ? undefined : canAdd} banned={restrictions.cards}>
      <section id={compositionId} ref={composition} className="lobby-panel deck-composition deck-composition-drawer"
        data-drawer-open={compositionOpen || undefined} aria-label={t("套牌组成")} tabIndex={0}>
        <header className="panel-heading">
          <h2><BattleIcon name="deck" />{t("套牌组成")}</h2>
          {draft && <span className={playable ? 'legal-label' : 'muted'}>
            {banned.length ? t('含暂时禁用牌 · 无法出战') : errors.length || draft.invalidCode ? t('草稿')
              : needed.length ? t('持有份数不足') : waiting.length ? t('构筑合规 · 等待效果实装') : t('可对战')}
          </span>}
          <button className="lobby-button quiet deck-drawer-close" type="button" onClick={() => {
            setCompositionOpen(false)
            compositionToggle.current?.focus()
          }}>{t('关闭')}</button>
        </header>
        <div className="deck-composition-content" tabIndex={0} aria-label={t('套牌组成')}>
          {viewedDeck ? <>
            {preview && <div className="deck-composition-actions">
              <h3>{displayDeckName(preview)}</h3>
              <p className="muted">{t('示例套牌 · 只读')}</p>
              <button type="button" className="lobby-button accent" onClick={() => void copyExample(preview)}>{t('创建此示例套牌')}</button>
            </div>}
            {draft && !editingExamples && <DeckSkinPreview skin={allowedSkin(availablePlayerSkin(unlocks, draft.skin, registry),
              restrictions.skins, defaultPlayerSkin)} name={draft.name.trim() || t('未命名套牌')} />}
            {draft && <label className="deck-name-label">{t("套牌名称")}
              <input maxLength={maxDeckNameLength} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </label>}
            {draft && !editingExamples && <div role="group" aria-label={t('选牌时显示')} className="deck-mode-filter">
              <span>{t('选牌时显示')}</span>
              {[false, true].map(team => <label key={String(team)}>
                <input type="checkbox" checked={shownIn(draft, team)} onChange={() => setDraft(toggleDeckMode(draft, team))} />
                {team ? '2v2' : '1v1'}
              </label>)}
            </div>}
            {draft && editingExamples && <label className="deck-name-label">{t('套牌英文名')}
              <input lang="en" maxLength={maxDeckNameLength} value={draft.englishName ?? ''}
                placeholder={defaultEnglishDeckName(draft)}
                onChange={event => setDraft({ ...draft, englishName: event.target.value })} />
            </label>}
            {draft && editingExamples && <Suspense fallback={<p>正在读取套牌经验…</p>}>
              <ExampleDeckTraining key={aiDeckSignature(draft)} focus={draft} personal={[]} examples={decks} banned={restrictions.cards}
                retrain={retraining} onRetrainHandled={() => setRetraining(undefined)} />
            </Suspense>}
            {draft && !editingExamples && <PlayerSkinPicker key={draft.id} selected={draft.skin} unlocks={unlocks}
              excluded={restrictions.skins} onSelect={skin => setDraft({ ...draft, skin })} />}
            <h3>{t("随从")} <span>{viewedDeck.units.length}/3</span></h3>
            <ol className="composition-list">
              {lanes.map((lane, index) => {
                const id = viewedDeck.units[index]
                return <li key={lane}>
                  {id ? compositionEntry(id, t(lane)) :
                    <div className="deck-lane-entry">{deckThumbnail()}<small>{t(lane)}</small><strong>{t("待选择")}</strong></div>}
                  {id && <div className="item-actions">
                    {shortages.has(id) && missingCard(id, '缺少')}
                    {draft && <><button disabled={index === 0} onClick={() => moveUnit(index, -1)} aria-label={t('{name}左移', { name: displayCardName(nameOf(id), id) })}>←</button>
                    <button disabled={index + 1 >= draft.units.length} onClick={() => moveUnit(index, 1)} aria-label={t('{name}右移', { name: displayCardName(nameOf(id), id) })}>→</button>
                    <button data-click-sound="remove" onClick={() => setDraft({ ...draft, units: draft.units.filter((_, i) => i !== index) })}
                      aria-label={t('移除') + nameOf(id)}>×</button></>}
                  </div>}
                </li>
              })}
            </ol>
            <h3>{t("游戏牌")} <span>{viewedDeck.cards.length}/20</span></h3>
            <ul className="composition-list">
              {[...new Set(viewedDeck.cards)].map(id => <li key={id}>
                {compositionEntry(id)}
                <div className="item-actions">
                  {shortages.has(id) && missingCard(id, '缺少' + shortages.get(id) + '张')}
                  <span>×{viewedDeck.cards.filter(card => card === id).length}</span>
                  {draft && <button data-click-sound="remove" onClick={() => {
                    const cards = [...draft.cards]
                    cards.splice(cards.indexOf(id), 1)
                    setDraft({ ...draft, cards })
                  }} aria-label={t('移除一张{name}', { name: displayCardName(nameOf(id), id) })}>−</button>}
                </div>
              </li>)}
            </ul>
            {viewedDeck.invalidCode && <p className="deck-errors" role="status">{t("组牌码有误。请检查构筑后确认修正。")}</p>}
            {!!errors.length && <ul className="deck-errors">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
            {!!waiting.length && <p className="deck-errors">{t('等待效果实装的牌：')}{waiting.map(name => displayCardName(name)).join(t('、'))}</p>}
            {draft?.invalidCode && !errors.length && <button className="lobby-button quiet" onClick={() => {
              const { invalidCode, ...corrected } = draft
              setDraft(corrected)
              setNotice(needed.length ? '已确认修正。补足缺少的牌后，才可用于正式对战。' : '已确认修正。')
            }}>{t("确认构筑修正")}</button>}
            {draft && <div className="deck-buttons deck-composition-actions">
              {saveButton}
              <button className="lobby-button quiet" type="button" disabled={!!errors.length || !!draft.invalidCode || !draft.name.trim()}
                title={errors.length ? t('完成合法构筑后可导出') : undefined}
                onClick={() => {
                  setTransfer({ code: encodeNamedDeck(draft) })
                  setDraft(sortDeckCards(draft))
                }}>{t("导出套牌")}</button>
              {existing && <button className="lobby-button quiet" onClick={async () => {
                if (await confirm({ title: t('删除「{deck}」？', { deck: displayDeckName(existing) }), confirmLabel: '删除套牌' }) && await remove(existing.id)) {
                  setDraft(null)
                  setNotice('套牌已删除。')
                }
              }}>{editingExamples ? t('删除示例套牌') : t('删除套牌')}</button>}
              {!editingExamples && <button className="lobby-button quiet" type="button" disabled={!draft.name.trim() || copying}
                onClick={duplicateDraft}>{copying ? t('正在复制…') : t('复制套牌')}</button>}
              {evaluateDeck && simulationPool && <button className="lobby-button quiet" disabled={!playable || !simulationPool.length}
                title={!simulationPool.length ? t('当前没有可用的对手样本') : undefined} onClick={() => setSimulation('evaluate')}>{t("模拟测试")}</button>}
            </div>}
          </> : <div className="deck-invitation">
            <div className="deck-fan" aria-hidden="true">
              {[0, 1, 2].map(index => <span className="card-back" key={index}>◇</span>)}
            </div>
            <p className="muted">{t("新建套牌，或选择已保存的套牌继续编辑。")}</p>
            <button type="button" className="lobby-button accent" onClick={create}>
              {editingExamples ? t('新建示例套牌') : t('新建套牌')}
            </button>
          </div>}
          {notice && <p className="deck-composition-notice" role="status">{t(notice)}</p>}
        </div>
        {(saveButton || notice) && <footer className="deck-composition-footer">
          {notice && <p role="status">{t(notice)}</p>}
          {saveButton}
        </footer>}
      </section>
    </CollectionBrowser>
    {compositionPreview && <CardPreview preview={compositionPreview} catalog />}
    {showExamples && examples && <ExampleDeckPicker decks={examples} close={() => setShowExamples(false)} choose={copyExample} />}
    {transfer && <DeckCodeDialog code={transfer.code} onClose={() => setTransfer(null)} onImport={async (deck, invalidCode) => {
      if (!await switchDraft({ ...deck, id: crypto.randomUUID(), name: deck.name ?? '导入的套牌', ...(invalidCode && { invalidCode }) })) return
      setTransfer(null)
      setNotice(invalidCode ? '已保留能识别的牌，继续编辑这套草稿。' : '套牌码已导入。可以重命名并保存这套套牌。')
    }} />}
  </TeamDescriptionContext.Provider>
}
