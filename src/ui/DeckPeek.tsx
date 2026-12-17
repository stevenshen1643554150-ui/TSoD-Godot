import { t } from "./language"
import { useId, type CSSProperties } from 'react'
import { knownDeckCards } from '../engine/deckKnowledge'
import type { Catalog, Player } from '../engine/model'
import { cardGlyph, GameCardPicture, InspectionPopup, useInspection } from './CardPreview'
import { zone } from './presentation/records'
import { displayCardName } from './cardLanguage'
import { DeckStack } from './BattlePileFaces'

export function DeckPeek({ player, viewer, catalog, ownerName }: {
  player: Player; viewer: Player['id']; catalog: Catalog; ownerName: string
}) {
  const id = useId()
  const { current, bind } = useInspection<number>(id, { keepFocusOnLeave: true })
  const cards = current ? knownDeckCards(player, viewer).filter(card => catalog.cards[card.definitionId]) : []
  const uncertain = cards.some(card => card.uncertain)
  return <div className="deck-peek-trigger hero-pile" tabIndex={0}
    aria-label={t('{player}的牌堆，共 {count} 张', { player: ownerName, count: player.deck.length })} {...bind(id, player.deck.length)}>
    <dt><DeckStack count={player.deck.length} anchor={zone(player.id, 'deck')} /><span className="pile-label">{t("牌堆")}</span></dt><dd>{player.deck.length}</dd>
    {current && <InspectionPopup inspection={{ ...current, details: cards.length }} id={id} name={t('{player}的牌堆', { player: ownerName })} className="deck-preview">
      <strong>{t("已知抽到后释放")}</strong>
      {cards.length ? <ul aria-label={t("已置入的抽到后释放衍生牌")}
        style={{ '--deck-peek-width': (53 * Math.min(cards.length, 6) - 5) + 'px' } as CSSProperties}>
        {cards.map(({ definitionId, count, uncertain }) => {
          const definition = catalog.cards[definitionId]
          return <li key={definitionId} className="card-surface" data-card-tone={definition.type}
            aria-label={t('{card}，{count} 张', { card: displayCardName(definition.name, definitionId), count }) + (uncertain ? t('，数量待确认') : '')}>
            <span className="card-art deck-peek-face" aria-hidden="true">
              <GameCardPicture cardId={definitionId} glyph={cardGlyph[definition.type]} />
            </span>
            <span className={'deck-peek-count' + (uncertain ? ' uncertain' : '')}>{count}{uncertain && '（？）'}</span>
          </li>
        })}
      </ul> : <p>{t("暂无已知的抽到后释放衍生牌。")}</p>}
      {uncertain && <p>{t("（？）表示当前数量未确认。")}</p>}
    </InspectionPopup>}
  </div>
}
