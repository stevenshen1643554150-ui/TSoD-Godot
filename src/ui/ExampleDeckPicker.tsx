import { t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { collectionEntries } from '../data/collection'
import type { SavedDeck } from '../data/localDecks'
import { displayCardName } from './cardLanguage'
import { displayDeckName } from './displayNames'

export function ExampleDeckPicker({ decks, choose, close }: {
  decks: readonly SavedDeck[]; choose: (deck: SavedDeck) => void; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase()
  const matches = search ? decks.filter(deck => [...deck.units, ...deck.cards].some(id => {
    const name = collectionEntries.get(id)?.name ?? id
    return name.toLocaleLowerCase().includes(search) ||
      displayCardName(name, id).toLocaleLowerCase().includes(search)
  })) : decks
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="lobby-panel deck-code-dialog" aria-labelledby="example-deck-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="panel-heading">
      <h2 id="example-deck-title">{t("创建示例套牌")}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
    </header>
    {decks.length > 0 && <input className="example-deck-search" type="search" value={query}
      aria-label={t("按卡牌名称搜索示例套牌")} placeholder={t("输入随从牌或游戏牌名称")}
      onChange={event => setQuery(event.target.value)} />}
    {matches.length > 0 ? <div className="example-deck-list">
      {matches.map(deck => <button type="button" key={deck.id} className="lobby-button" onClick={() => choose(deck)}>
        <span className="example-deck-name">
          <strong>{displayDeckName(deck)}</strong>
        </span>
        <small>{deck.units.map(id => displayCardName(collectionEntries.get(id)?.name ?? id, id)).join(' · ')}</small>
      </button>)}
    </div> : <p role="status">{t(decks.length > 0 ? "没有示例套牌包含这张牌。" : "暂无示例套牌。可在开发测试中添加。")}</p>}
  </dialog>
}
