import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { SavedDeck } from '../data/localDecks'
import { registeredPlayerSkin } from '../data/playerSkins'
import { PlayerSkinAvatar } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { t } from './language'
import { displayDeckName } from './displayNames'

type Choice = Pick<SavedDeck, 'id' | 'name' | 'englishName' | 'skin'>
type Group<T extends Choice> = { label?: string; decks: readonly T[] }

export function battleDeckGroups<T extends Choice>(personal: readonly T[], examples: readonly T[]): Group<T>[] {
  return [{ label: '你的套牌', decks: personal }, { label: '示例套牌', decks: examples }]
}

export function DeckSelect<T extends Choice>({ label, groups, value, choose, placeholder = '选择套牌', allowEmpty = false,
  disabled = false, skinOf, blockedReason, pageSize }: {
  label: string; groups: readonly Group<T>[]; value: string; choose: (id: string) => void
  placeholder?: string; allowEmpty?: boolean; disabled?: boolean
  skinOf?: (deck: T) => string | null; blockedReason?: (deck: T) => string | undefined
  pageSize?: number
}) {
  const id = useId()
  const details = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)
  const options = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const { registry } = usePlayerSkinRegistry()
  const decks = groups.flatMap(group => group.decks)
  const selected = decks.find(deck => deck.id === value)
  const isDisabled = disabled || !decks.length
  const size = pageSize ?? Math.max(1, decks.length + Number(allowEmpty))
  const pageCount = Math.max(1, Math.ceil((decks.length + Number(allowEmpty)) / size))
  const currentPage = Math.min(page, pageCount - 1)
  const first = currentPage * size
  let offset = Number(allowEmpty)
  const visibleGroups = groups.map(group => {
    const visible = group.decks.slice(Math.max(0, first - offset), Math.max(0, first + size - offset))
    offset += group.decks.length
    return { ...group, decks: visible }
  }).filter(group => group.decks.length)
  function close() {
    if (details.current) details.current.open = false
  }
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (details.current?.open && event.target instanceof Node && !details.current.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [])
  useEffect(() => { if (isDisabled) close() }, [isDisabled])
  useLayoutEffect(() => {
    const menu = options.current
    const anchor = trigger.current
    if (!open || !menu || !anchor || getComputedStyle(menu).position !== 'absolute') return
    const viewport = window.visualViewport
    function fit() {
      if (!menu || !anchor) return
      const { top, bottom } = anchor.getBoundingClientRect()
      const viewportTop = viewport?.offsetTop ?? 0
      const above = top - viewportTop - 8
      const below = viewportTop + (viewport?.height ?? window.innerHeight) - bottom - 8
      const placeAbove = below < menu.scrollHeight + 8 && above > below
      menu.dataset.placement = placeAbove ? 'above' : 'below'
      menu.style.setProperty('--deck-select-space', Math.max(0, Math.floor(placeAbove ? above : below)) + 'px')
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
    }
  }, [open, currentPage, isDisabled])
  function select(next: string) {
    close()
    trigger.current?.focus()
    choose(next)
  }
  function nameWithAvatar(deck: T) {
    const skin = skinOf ? skinOf(deck) : registeredPlayerSkin(deck.skin, registry)
    const name = displayDeckName(deck)
    return <>{skin && <PlayerSkinAvatar skin={skin} />}
      <span className="deck-select-name" title={pageSize ? name : undefined}>{name}</span></>
  }
  return <div className="deck-select">
    <span id={id} className="deck-select-label">{t(label)}</span>
    <details ref={details} onToggle={event => {
      setOpen(event.currentTarget.open)
      if (!event.currentTarget.open) setPage(0)
    }} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close()
    }} onKeyDown={event => {
      if (event.key === 'Escape' && details.current?.open) {
        event.preventDefault()
        event.stopPropagation()
        close()
        trigger.current?.focus()
      }
      if (event.key === 'ArrowDown' && event.target === trigger.current && !isDisabled && details.current) {
        event.preventDefault()
        details.current.open = true
        details.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
      }
    }}>
      <summary ref={trigger} className="lobby-button deck-select-choice" aria-labelledby={id + ' ' + id + '-value'}
        aria-disabled={isDisabled || undefined} onClick={event => { if (isDisabled) event.preventDefault() }}>
        <span id={id + '-value'}>{selected ? nameWithAvatar(selected) : t(placeholder)}</span>
      </summary>
      {!isDisabled && <div ref={options} className="deck-select-options">
        {allowEmpty && !currentPage && <button type="button" className="lobby-button deck-select-choice" aria-pressed={value === ''}
          onClick={() => select('')}>{t(placeholder)}</button>}
        {visibleGroups.map((group, index) => <div key={index} className="deck-select-group">
          {group.label && <small>{t(group.label)}</small>}
          {group.decks.map(deck => {
            const reason = blockedReason?.(deck)
            return <button type="button" key={deck.id} className="lobby-button deck-select-choice" aria-pressed={deck.id === value}
              disabled={!!reason} onClick={() => select(deck.id)}>
              {nameWithAvatar(deck)}{reason && <small>{t(reason)}</small>}
            </button>
          })}
        </div>)}
        {pageCount > 1 && <div className="challenge-pages">
          <button type="button" className="lobby-button quiet" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>{t('上一页')}</button>
          <span>{currentPage + 1} / {pageCount}</span>
          <button type="button" className="lobby-button quiet" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)}>{t('下一页')}</button>
        </div>}
      </div>}
    </details>
  </div>
}
