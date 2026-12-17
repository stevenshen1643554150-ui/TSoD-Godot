import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { animationSpeedFactors, type AnimationSpeed } from '../data/animationSpeed'
import type { SpectatorOpeningView } from '../data/onlineProtocol'
import type { PlayerId } from '../engine/events'
import type { Action, Card, Catalog, OpeningOffers } from '../engine/model'
import { cardGlyph, GameCardPicture, previewOfCard, type PreviewBinding } from './CardPreview'
import { CardMarks, cardMarksOf } from './CardMarks'
import { displayCardName } from './cardLanguage'
import { t } from './language'
import './opening-hands.css'

type OpeningAction = Extract<Action, { type: 'REDRAW_OPENING' | 'KEEP_OPENING' }>

function OpeningCardFace({ card, catalog, preview, index }: {
  card: Card; catalog: Catalog; preview: PreviewBinding; index: number
}) {
  const definition = catalog.cards[card.definitionId]
  return <div className={'card card-surface ' + definition.type} tabIndex={0} role="group"
    aria-label={displayCardName(definition.name, definition.id)} data-card-tone={definition.type}
    style={{ '--opening-card-index': index } as CSSProperties}
    {...preview(card.id, previewOfCard(definition, undefined, card))}>
    <span className="hand-glyph card-art" aria-hidden="true">
      <GameCardPicture cardId={definition.id} glyph={cardGlyph[definition.type]} />
    </span>
    <CardMarks marks={cardMarksOf(card)} />
  </div>
}

export function SpectatorOpeningHands({ hands, seats, names, catalog, preview, full = false }: {
  hands: SpectatorOpeningView; seats: readonly PlayerId[]; names: Partial<Record<PlayerId, string>>;
  catalog: Catalog; preview: PreviewBinding; full?: boolean
}) {
  return <section className="intermission opening-hand opening-group-screen spectator-opening" aria-label={t('起手牌')}>
    <h2>{t('起手阶段')} · {t(full ? '上帝视角' : '观战')}</h2>
    <div className="spectator-opening-seats" data-team-opening={seats.length > 2 || undefined}>
      {seats.map(seat => {
        const hand = hands[seat]
        if (!hand) return null
        return <section key={seat} className="opening-hand-offers">
          <div className="spectator-opening-seat-header">
            <h3>{t('{player}的起手牌', { player: names[seat] ?? seat })}</h3>
            <small>{t(hand.confirmed ? '起手牌已确认' : '起手阶段')}</small>
          </div>
          <div className="opening-hand-groups">
            {hand.groups.map(({ cards, selected, size }, index) => <article key={index} className="opening-hand-group"
              data-opening-selected={selected}>
              {hand.groups.length > 1 && <strong>{t('第 {number} 组', { number: index + 1 })}</strong>}
              <div className="opening-group-cards" role={cards ? undefined : 'group'}
                aria-label={cards ? undefined : t('隐藏的起手牌')}>
                {cards ? cards.map((card, cardIndex) => <OpeningCardFace key={card.id} card={card} catalog={catalog}
                  preview={preview} index={cardIndex} />) : Array.from({ length: size }, (_, cardIndex) =>
                  <span key={cardIndex} className="card spectator-opening-back" aria-hidden="true">◇</span>)}
              </div>
            </article>)}
          </div>
        </section>
      })}
    </div>
  </section>
}

export function OpeningHandGroups({ offers, catalog, preview, title, speed, onAction, busy, hint, reserveLayout }: {
  offers: OpeningOffers; catalog: Catalog; preview: PreviewBinding; title?: string; speed: AnimationSpeed
  busy?: boolean; onAction?: (action: OpeningAction) => void; hint?: Action; reserveLayout?: boolean
}) {
  const [motion, setMotion] = useState<OpeningAction>()
  const timer = useRef<number | undefined>(undefined)
  const submit = useRef(onAction)
  useLayoutEffect(() => { submit.current = onAction }, [onAction])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const factor = animationSpeedFactors[speed]
  const confirmed = offers.selected !== undefined
  const canAct = !!onAction && !confirmed

  function perform(type: OpeningAction['type'], group: number) {
    if (!onAction || busy || timer.current !== undefined) return
    const action = { type, group } as const
    if (speed === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      submit.current?.(action)
      return
    }
    setMotion(action)
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      setMotion(undefined)
      submit.current?.(action)
    }, (type === 'KEEP_OPENING' ? 350 : 230) * factor)
  }

  return <section className="opening-hand-offers" aria-label={title ?? t('起手牌')}
    data-opening-confirmed={confirmed || undefined} data-opening-reserve-layout={reserveLayout || undefined}
    style={{ '--opening-motion-factor': factor } as CSSProperties}>
    {title && <h3>{title}</h3>}
    <div className="opening-hand-groups">
      {offers.groups.map(({ cards, replaced }, index) => {
        const selected = offers.selected === index
        const placeholder = confirmed && !selected
        if (placeholder && !reserveLayout) return null
        const actingHere = motion?.group === index ? motion.type : undefined
        return <article className="opening-hand-group" key={index} data-opening-group={index}
          data-opening-selected={selected || undefined} data-opening-placeholder={placeholder || undefined} aria-hidden={placeholder || undefined}
          data-opening-action={actingHere} data-opening-replaced={replaced || undefined}>
          <strong>{t('第 {number} 组', { number: index + 1 })}</strong>
          <div className="opening-group-cards" key={cards.map(card => card.id).join('-')}>
            {cards.map((card, cardIndex) => placeholder ? <div key={cardIndex} className="card" /> :
              <OpeningCardFace key={card.id} card={card} catalog={catalog} preview={preview} index={cardIndex} />)}
          </div>
          {(reserveLayout || canAct || selected) && <div className="opening-group-footer">
            {(reserveLayout || canAct) && <div className="opening-group-actions" aria-hidden={!canAct || undefined}>
              <button type="button" className="lobby-button quiet" disabled={!canAct || busy || !!motion || replaced}
                data-tutorial-focus={hint?.type === 'REDRAW_OPENING' && hint.group === index || undefined}
                onClick={() => perform('REDRAW_OPENING', index)}>{t(replaced ? '已替换' : '替换')}</button>
              <button type="button" className="primary" disabled={!canAct || busy || !!motion}
                data-tutorial-focus={hint?.type === 'KEEP_OPENING' && hint.group === index || undefined}
                onClick={() => perform('KEEP_OPENING', index)}>{t('选取')}</button>
            </div>}
            {selected && <small role="status">{t('起手牌已确认')}</small>}
          </div>}
        </article>
      })}
    </div>
  </section>
}
