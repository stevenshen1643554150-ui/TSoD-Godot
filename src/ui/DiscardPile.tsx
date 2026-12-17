import { t } from "./language"
import { displayCardName } from './cardLanguage'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { isDerivedCard, type Card, type CardDefinition, type Catalog, type RemovedCard } from '../engine/model'
import { DisplayCardArt, GameCardPicture, InspectionPopup, cardGlyph, cardType, useInspection } from './CardPreview'
import { CardMarks, cardMarksOf } from './CardMarks'
import { LinkedCardDescription } from './CollectionDetails'
import { DiscardStack } from './BattlePileFaces'
import type { PlayerId } from '../engine/events'
import { zone } from './presentation/records'

const displayLimit = 40
export const discardContents = (cards: readonly Card[]) => cards.filter(card => !isDerivedCard(card))
export const discardFromTop = (cards: readonly Card[], size = displayLimit) => cards.slice(-size).reverse()

function DiscardCardFace({ definition, card }: { definition: CardDefinition; card: Card }) {
  return <>
    <span className="discard-emblem card-art" aria-hidden="true">
      <GameCardPicture cardId={definition.id} glyph={cardGlyph[definition.type]} />
    </span>
    <small>{t(cardType[definition.type])} <CardMarks marks={cardMarksOf(card)} /></small>
    <strong>{displayCardName(definition.name, definition.id)}</strong>
  </>
}

export function DiscardButton({ owner, ownerName, cards, catalog, onOpen }: {
  owner: PlayerId; ownerName: string; cards: readonly Card[]; catalog: Catalog; onOpen: () => void
}) {
  const id = useId()
  const { current, bind } = useInspection<readonly Card[]>(id)
  return <>
    <button className="discard-link" data-action-ui aria-label={t('查看{player}的弃牌堆', { player: ownerName })} aria-haspopup="dialog"
      {...bind(id, cards)} onClick={() => { current?.close(); onOpen() }}>
      <DiscardStack cards={cards} catalog={catalog} anchor={zone(owner, 'discard')} /><span className="pile-label">{t("弃牌")}</span>
    </button>
    {current && <InspectionPopup inspection={{ ...current, details: cards }} id={id} name={t('{player}的弃牌堆', { player: ownerName })} className="discard-preview">
      <strong>{t('{player}的弃牌堆', { player: ownerName })}</strong>
      {cards.length ? <ol aria-label={t("从堆顶开始的三张牌")}>
        {discardFromTop(cards, 3).map((card, index) => {
          const definition = catalog.cards[card.definitionId]
          return <li key={card.id} className="card-surface" data-card-tone={definition.type}>
            {index === 0 && <span className="discard-rank">{t("堆顶")}</span>}
            <DiscardCardFace definition={definition} card={card} />
          </li>
        })}
      </ol> : <p>{t("弃牌堆为空。")}</p>}
    </InspectionPopup>}
  </>
}

export function CardPileWindow({ ownerName, cards, removed, names, catalog, onClose }: {
  catalog: Catalog; onClose: () => void
} & ({ ownerName: string; cards: readonly Card[]; removed?: never; names?: never } |
  { ownerName?: never; cards?: never; removed: readonly RemovedCard[]; names: import('./playerSkins').PlayerNames })) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [selection, setSelection] = useState<string>()
  const name = removed ? '移出对局区' : '弃牌堆'
  const visible: RemovedCard[] = removed ? [...removed].reverse() : discardFromTop(cards ?? []).map(card => ({ card }))
  const count = removed?.length ?? cards?.length ?? 0
  const selected = visible.find(entry => entry.card.id === selection) ?? visible[0]
  const definition = selected && catalog.cards[selected.card.definitionId]

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="discard-window" aria-labelledby={id}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="discard-panel">
      <header className="discard-header">
        <div><h2 id={id}>{removed ? t(name) : t('{player}的弃牌堆', { player: ownerName })}</h2>
          <small>{count > visible.length ? t('显示堆顶 {limit} 张，共 {count} 张', { limit: visible.length, count }) : t('共 {count} 张', { count })}</small></div>
        <button className="discard-close" type="button" data-click-sound="back" onClick={onClose} aria-label={t('关闭') + ' · ' + t(name)}>×</button>
      </header>
      {visible.length ? <ol className={'discard-grid' + (visible.length > 20 ? ' compact' : '')}
        aria-label={t(removed ? '按最近移出排序' : '弃牌从堆顶到堆底')}>
        {visible.map(({ card, owner }, index) => {
          const cardDefinition = catalog.cards[card.definitionId]
          return <li key={card.id}>
            <button className="card-surface discard-entry" data-card-tone={cardDefinition.type} data-click-sound={cardDefinition.type} type="button"
              aria-pressed={selected?.card.id === card.id} onClick={() => setSelection(card.id)}>
              {!removed && <span className="discard-rank">{index === 0 ? t('堆顶') : index + 1}</span>}
              <DiscardCardFace definition={cardDefinition} card={card} />
              {removed && <small>{owner ? t('所属 · {player}', { player: names[owner] }) : t("无所属")}</small>}
            </button>
          </li>
        })}
      </ol> : <p className="discard-empty">{t(removed ? '移出对局区为空。' : '弃牌堆为空。')}</p>}
      {selected && definition && <section className="discard-details" aria-label={t(removed ? '所选移出对局牌说明' : '所选弃牌说明')} aria-live="polite">
        <DisplayCardArt className="preview-art" cardId={definition.id} glyph={cardGlyph[definition.type]} />
        <h3>{displayCardName(definition.name, definition.id)} <small>{t(cardType[definition.type])} <CardMarks marks={cardMarksOf(selected.card)} /></small></h3>
        <LinkedCardDescription text={definition.description} id={definition.id} />
      </section>}
    </div>
  </dialog>
}
