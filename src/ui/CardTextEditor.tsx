import { useState } from 'react'
import { editableCards, packNames } from '../data/collection'
import { updateCardTextBody, type CardTextBody, type CardTextEntry, type CardTextSnapshot } from '../data/cardText'
import { defaultCardEnglishName, defaultCardText } from './cardLanguage'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import './card-text-editor.css'

type Language = 'zh' | 'en'
type Draft = { englishName: string; zh: CardTextBody; en: CardTextBody }
const cards = [...editableCards]

function readDraft(id: string, entry?: CardTextEntry): Draft {
  return { englishName: entry?.englishName ?? defaultCardEnglishName(id),
    zh: { text: defaultCardText(id, 'zh'), ...entry?.zh, links: entry?.zh?.links ?? [] },
    en: { text: defaultCardText(id, 'en'), ...entry?.en, links: entry?.en?.links ?? [] } }
}

function draftEntry(id: string, draft: Draft): CardTextEntry {
  const entry: CardTextEntry = {}
  if (draft.englishName.trim() && draft.englishName.trim() !== defaultCardEnglishName(id)) entry.englishName = draft.englishName.trim()
  for (const language of ['zh', 'en'] as const) {
    if (draft[language].text !== defaultCardText(id, language) || draft[language].links?.length) entry[language] = draft[language]
  }
  return entry
}

export function CardTextEditor({ snapshot, error, reload, onSaved, onDirty }: {
  snapshot?: CardTextSnapshot; error: string; reload: () => void
  onSaved: (snapshot: CardTextSnapshot) => void; onDirty: (dirty: boolean) => void
}) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(cards[0][0])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [language, setLanguage] = useState<Language>('zh')
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [targetQuery, setTargetQuery] = useState('')
  const [targetId, setTargetId] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const matches = (id: string, query: string) => {
    const card = editableCards.get(id)!
    const name = snapshot?.entries[id]?.englishName || defaultCardEnglishName(id)
    return [card.name, name, id, packNames[card.pack]].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  }
  const visible = cards.filter(([id, card]) => (filter === 'all' || (card.kind === 'unit') === (filter === 'unit')) && matches(id, query))
  const targets = cards.filter(([id]) => id !== selected && matches(id, targetQuery))
  const original = readDraft(selected, snapshot?.entries[selected])
  const draft = drafts[selected] ?? original
  const card = editableCards.get(selected)!
  const body = draft[language]
  const linkLabel = body.text.slice(selection.start, selection.end)
  const selectedTarget = targets.some(([id]) => id === targetId) ? targetId : ''
  const dirty = Object.hasOwn(drafts, selected)

  function clearSelection() { setSelection({ start: 0, end: 0 }); setTargetId(''); setTargetQuery('') }
  function trackSelection(field: HTMLTextAreaElement) {
    setSelection({ start: field.selectionStart, end: field.selectionEnd })
  }

  function edit(next: Draft) {
    const updated = { ...drafts }
    if (JSON.stringify(original) === JSON.stringify(next)) delete updated[selected]
    else updated[selected] = next
    setDrafts(updated)
    onDirty(Object.keys(updated).length > 0)
    setStatus('')
  }

  async function save() {
    if (!snapshot || !dirty || saving) return
    setSaving(true)
    setStatus('')
    try {
      const saved = await requestOnlinePublisher<CardTextSnapshot>({ command: 'save-card-text', id: selected,
        revision: snapshot.revision, entry: draftEntry(selected, draft) })
      edit(original)
      onSaved(saved)
      setStatus('已保存。下次更新联机服时生效。')
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : '无法保存卡牌文案。')
    } finally { setSaving(false) }
  }

  if (!snapshot) return <section className="lobby-panel">
    <p role="status">{error || '正在读取卡牌文案…'}</p>
    {error && <button type="button" className="lobby-button" onClick={reload}>重试</button>}
  </section>
  return <section className="lobby-panel card-text-editor">
    <aside className="card-text-picker">
      <label>搜索卡牌<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="中文名、英文名或卡包" /></label>
      <label>牌型<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">全部</option><option value="unit">随从牌</option><option value="game">游戏牌</option>
      </select></label>
      <div className="card-text-list" aria-label="卡牌列表">
        {visible.map(([id, item]) => <button key={id} type="button" className="lobby-button quiet" disabled={saving}
          aria-pressed={id === selected} onClick={() => { setSelected(id); clearSelection(); setStatus('') }}>
          <strong>{item.name}{drafts[id] && ' · 未保存'}</strong>
          <small>{snapshot.entries[id]?.englishName || defaultCardEnglishName(id) || packNames[item.pack]}</small>
        </button>)}
        {!visible.length && <p role="status">没有匹配的卡牌。</p>}
      </div>
    </aside>
    <div className="card-text-fields">
      <header><h2>{card.name}</h2><small>{packNames[card.pack]} · {card.kind === 'unit' ? '随从牌' : '游戏牌'}</small></header>
      <fieldset disabled={saving}>
        <label>英文名<input value={draft.englishName} maxLength={120} onChange={event => edit({ ...draft, englishName: event.target.value })} /></label>
        <div className="card-text-language" role="group" aria-label="描述语言">
          <button type="button" className="lobby-button quiet" aria-pressed={language === 'zh'} onClick={() => { setLanguage('zh'); clearSelection() }}>中文描述</button>
          <button type="button" className="lobby-button quiet" aria-pressed={language === 'en'} onClick={() => { setLanguage('en'); clearSelection() }}>英文描述</button>
        </div>
        <label>{language === 'zh' ? '中文描述' : '英文描述'}<textarea key={selected + ':' + language} rows={7} maxLength={12000}
          value={body.text} onChange={event => { edit({ ...draft, [language]: updateCardTextBody(body, event.target.value) }); clearSelection() }}
          onSelect={event => trackSelection(event.currentTarget)} onMouseUp={event => trackSelection(event.currentTarget)}
          onKeyUp={event => trackSelection(event.currentTarget)} /></label>
        <section className="card-text-links" aria-label="衍生牌链接">
          <h3>衍生牌链接</h3>
          <p>{linkLabel.trim() ? <>所选文字 <strong>{linkLabel}</strong></> : '先在描述里选中文字。'}</p>
          <label>搜索衍生牌<input type="search" value={targetQuery} onChange={event => setTargetQuery(event.target.value)} /></label>
          <label>链接目标<select value={selectedTarget} onChange={event => setTargetId(event.target.value)}>
            <option value="">选择卡牌</option>{targets.map(([id, item]) => <option key={id} value={id}>{item.name} · {packNames[item.pack]}</option>)}
          </select></label>
          <button type="button" className="lobby-button" disabled={!linkLabel.trim() || !selectedTarget || (body.links?.length ?? 0) >= 64} onClick={() => {
            const links = (body.links ?? []).filter(link => link.end <= selection.start || link.start >= selection.end)
            links.push({ ...selection, targetId: selectedTarget })
            edit({ ...draft, [language]: { ...body, links: links.sort((a, b) => a.start - b.start) } })
            clearSelection()
          }}>设为衍生牌链接</button>
          {!!body.links?.length && <ul>{body.links.map((link, index) => <li key={link.start}>
            <span>{body.text.slice(link.start, link.end)} → {editableCards.get(link.targetId)?.name ?? link.targetId}</span>
            <button type="button" className="lobby-button quiet" aria-label={'移除链接 ' + body.text.slice(link.start, link.end)}
              onClick={() => edit({ ...draft, [language]: { ...body, links: body.links!.filter((_, item) => item !== index) } })}>移除</button>
          </li>)}</ul>}
        </section>
      </fieldset>
      <footer>
        <button type="button" className="lobby-button accent" disabled={!dirty || saving} onClick={() => void save()}>{saving ? '正在保存…' : '保存当前卡牌'}</button>
        <button type="button" className="lobby-button quiet" disabled={saving} onClick={() => { edit(readDraft(selected)); clearSelection() }}>恢复默认文案</button>
        <button type="button" className="lobby-button quiet" disabled={saving} onClick={reload}>重新读取</button>
        <span role="status">{error || status || (dirty ? '当前卡牌有未保存的修改。' : '')}</span>
      </footer>
    </div>
  </section>
}
