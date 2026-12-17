import { policy, usePolicy, onRelease } from './performancePolicy'
import { useEffect, useRef } from 'react'
import { collectionDisplayEntries, gameCardArt, sampleDeck } from '../data/collection'
import type { DeckList } from '../engine/deck'
import type { Card, Catalog, GameState, Player } from '../engine/model'
import type { SpectatorOpeningView } from '../data/onlineProtocol'
import { artworkForSurface, rememberPreview, useGraphicsQuality } from './artworkPreview'
import { prepareBattleSounds } from './clickSound'
import { unitArtUrl } from './unitArt'
import { idleImages, prepareImage, warmupLimits } from './idleImages'
import { prepareVisibleEffects, rehearseActions } from './presentation/rehearsal'
import { readUiTheme } from './themes/uiTheme'
import { currentGraphicsQuality } from '../data/graphicsQuality'

// Projected card backs use a real definition as a transport placeholder.
function knownCard(card: Card) {
  return !!card?.definitionId && !card.id?.startsWith('hidden-')
}

type Surface = 'board' | 'card'
function artworkQueue(quality: ReturnType<typeof currentGraphicsQuality>) {
  const jobs = new Map<string, string>()
  function add(url: string | undefined, surface: Surface) {
    if (!url || !url.startsWith('/') || url.startsWith('//')) return
    const thumb = artworkForSurface(url, surface, quality)
    if (thumb && thumb !== url) jobs.set(thumb, url)
  }
  return {
    unit: (id: string, surface: Surface = 'board') => add(unitArtUrl(id), surface),
    card: (id: string) => { if (id) add(gameCardArt(id), 'card') },
    start: (limit: number, delay: number) => idleImages([...jobs.keys()].slice(0, limit), delay,
      (_, url) => rememberPreview(jobs.get(url)!, url)),
  }
}

// Only pre-decode faces that are going to be displayed. Never wait for
// the network on the playback clock, and never inspect a hidden deck.
export function incomingCards(cards: readonly Card[]) {
  if (typeof Image === 'undefined' || !Image.prototype.decode || document.hidden) return
  const quality = currentGraphicsQuality()
  for (const card of cards) {
    if (!knownCard(card)) continue
    const url = gameCardArt(card.definitionId)
    if (!url?.startsWith('/') || url.startsWith('//')) continue
    const thumb = artworkForSurface(url, 'card', quality)
    if (thumb && thumb !== url) void prepareImage(thumb, 'high').then(() => rememberPreview(url, thumb), () => {})
  }
}

export function useBattleArt(state: GameState, catalog: Catalog, viewer: Player['id'], visible: readonly Player['id'][],
  own: boolean, opening?: SpectatorOpeningView) {
  const quality = useGraphicsQuality()
  const preferences = usePolicy()
  const faces = visible.join(',')
  const previous = useRef(new Set<string>())
  const key = useRef('')
  const cleanup = useRef<() => void>(undefined)
  useEffect(() => () => { cleanup.current?.(); key.current = '' }, [])
  useEffect(() => {
    if (state.phase === 'ended') { cleanup.current?.(); key.current = ''; return }
    const ids = new Set<string>()
    const hand: Card[] = []
    const units: string[] = []
    const deck = own && state.phase === 'setup' ? state.players[viewer].deck.filter(knownCard) : []
    for (const p of Object.values(state.players)) {
      const allowed = visible.includes(p.id)
      if (allowed) {
        hand.push(...p.hand.filter(knownCard))
        for (const group of opening?.[p.id]?.groups ?? []) if (group.cards) hand.push(...group.cards.filter(knownCard))
        for (const group of state.opening?.offers?.[p.id]?.groups ?? []) hand.push(...group.cards.filter(knownCard))
      }
      for (const unit of p.units) {
        if (allowed || unit.status !== 'NOT_DEPLOYED') units.push(unit.definitionId)
      }
    }
    const signature = [preferences.cards, preferences.effects, quality, state.id, state.phase, faces, ...units, ...hand.map(c => c?.definitionId)].join('|')
    if (key.current === signature) return
    key.current = signature
    cleanup.current?.()
    const changed = hand.filter(card => card && !previous.current.has(card.definitionId))
    previous.current = new Set(hand.map(card => card?.definitionId))
    // Faces already in the first render are requested by the DOM. Later
    // authoritative snapshots often arrive before the draw animation.
    if (state.phase === 'action' && changed.length <= 4) incomingCards(changed)
    const limits = warmupLimits()
    if (limits.skip || (!preferences.cards && !preferences.effects)) return
    const queue = artworkQueue(quality)
    for (const card of hand) if (card?.definitionId) { queue.card(card.definitionId); ids.add(card.definitionId) }
    for (const unit of units) { queue.unit(unit); ids.add(unit) }
    for (const id of [...new Set(deck.map(c => c?.definitionId))].sort()) if (id) { queue.card(id); ids.add(id) }
    const cancel = preferences.cards && queue.start(limits.count + (visible.length > 1 ? units.length + hand.length : 0), 80)
    const stop = preferences.effects && prepareVisibleEffects(catalog, ids)
    cleanup.current = () => { if (cancel) cancel(); if (stop) stop() }
  }, [state, viewer, faces, quality, catalog, own, opening, preferences])
}

export function useSelectedDeckArt(deck?: DeckList) {
  const quality = useGraphicsQuality()
  const { cards: preload } = usePolicy()
  const units = deck?.units.join('|')
  const cards = deck?.cards.join('|')
  useEffect(() => {
    if (!preload || !units || !cards || warmupLimits().skip) return
    const queue = artworkQueue(quality)
    units.split('|').forEach(id => queue.unit(id))
    cards.split('|').forEach(queue.card)
    return queue.start(warmupLimits().parallel === 1 ? 10 : 24, 200)
  }, [units, cards, quality, preload])
}

export function LobbyPreparation({ decks }: { decks: readonly DeckList[] }) {
  const quality = useGraphicsQuality()
  const { cards: preload } = usePolicy()
  useEffect(() => {
    if (!preload) return
    const limits = warmupLimits()
    if (limits.skip) return
    const jobs = artworkQueue(quality)
    for (const list of [...decks.slice(0, 3), sampleDeck]) {
      list.units.forEach(id => jobs.unit(id))
      list.cards.forEach(jobs.card)
    }
    for (const item of collectionDisplayEntries.slice(0, 24)) {
      if (item.kind === 'unit') jobs.unit(item.id, 'card')
      else jobs.card(item.id)
    }
    return jobs.start(limits.parallel === 1 ? 12 : 48, 900)
  }, [decks, quality, preload])
  return null
}

export function startupPreparation() {
  if (warmupLimits().skip) return
  const stop = policy().rehearsal ? rehearseActions() : undefined
  const timer = window.setTimeout(() => {
    if (policy().cards && !document.hidden && !document.querySelector('main.game')) {
      void import('./starTable/tiles').then(({ warmTiles }) => warmTiles(readUiTheme())).catch(() => {})
    }
  }, 450)
  const off = onRelease(() => clearTimeout(timer))
  return () => { off(); clearTimeout(timer); stop?.() }
}

export function prepareCommonSounds() {
  if (!policy().rehearsal || warmupLimits().skip || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const timer = window.setTimeout(() => {
    if (!document.hidden) prepareBattleSounds([{ tone: 'attack-windup' }, { tone: 'impact' }, { tone: 'enter' }, { tone: 'damage-light' }])
  }, 450)
  const off = onRelease(() => window.clearTimeout(timer))
  return () => { off(); window.clearTimeout(timer) }
}
