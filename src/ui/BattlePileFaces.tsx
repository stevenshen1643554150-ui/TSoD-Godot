import type { Card, Catalog } from '../engine/model'
import { cardGlyph, GameCardPicture } from './CardPreview'
import { BattleLogMaterial } from './BattleLogMaterial'
import './starTable/discard.css'

export function DeckStack({ count, anchor }: { count: number; anchor: string }) {
  return <span className="battle-pile-faces" data-stack-count={count} data-battle-anchor={anchor} aria-hidden="true">
    {count === 0 && <span className="battle-pile-empty-icon"><BattleLogMaterial name="deck" /></span>}
    {Array.from({ length: Math.min(count, 4) }, (_, index) =>
      <span className="battle-pile-face battle-deck-face card-back" key={index}>◇</span>)}
  </span>
}

export function DiscardStack({ cards, catalog, anchor }: { cards: readonly Card[]; catalog: Catalog; anchor: string }) {
  return <span className="battle-pile-faces discard-well" data-stack-count={cards.length} data-battle-anchor={anchor} aria-hidden="true">
    {!cards.length && <svg viewBox="0 0 60 80" className="discard-inlay" fill="none" stroke="currentColor" strokeLinejoin="round">
      <path d="M22 6H11L6 11V25M38 6H49L54 11V25M6 55V69L11 74H22M54 55V69L49 74H38" opacity=".7" strokeWidth="1.5"/>
      <path d="M30 3L34 7 30 11 26 7ZM30 69L34 73 30 77 26 73Z" fill="currentColor"/>
      <g strokeWidth="2.6" fill="var(--well)">
        <rect x="14" y="23" width="21" height="29" rx="3" transform="rotate(-22 24 38)"/>
        <rect x="25" y="23" width="21" height="29" rx="3" transform="rotate(22 36 38)"/>
        <rect x="19" y="25" width="22" height="30" rx="3" />
      </g>
      <path d="M30 30L37 40 30 50 23 40Z" fill="currentColor"/>
      <path d="M30 35L33 40 30 45 27 40Z" fill="var(--well)" stroke="none"/>
      <path d="M14 54L18 60H42L46 54" strokeWidth="3" strokeLinecap="round"/>
    </svg>}
    {cards.slice(-3).map(card => {
      const definition = catalog.cards[card.definitionId]
      return definition && <span className="battle-pile-face battle-discard-face" data-pile-card={card.id} key={card.id}>
        <GameCardPicture cardId={definition.id} glyph={cardGlyph[definition.type]} />
      </span>
    })}
  </span>
}
