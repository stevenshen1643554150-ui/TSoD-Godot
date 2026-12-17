import { memo, useId, type CSSProperties, type ReactNode } from 'react'
import type { CharacterKeyword, CharacterKeywordId } from './keywords'
import { displayKeyword } from './KeywordReference'
import { BattleIcon } from './BattleIcon'
import './character-keyword-layers.css'

type KeywordBadgeId = CharacterKeywordId
const attackBadgeOrder = ['heavyStrike', 'sweep', 'prudent', 'keen'] as const

const symbols: Partial<Record<KeywordBadgeId, ReactNode>> = {
  block: <>
    <path fill="#3476a4" d="M12 2.5 20.5 6v5.6c0 4.5-3.8 8.2-8.5 10-4.7-1.8-8.5-5.5-8.5-10V6z" />
    <path d="M12 6v12M7 10h10" />
  </>,
  cardImmune: <>
    <path fill="#573497" d="M9 3.5 12 5l3-1.5 2.2 2L21 20l-5-1-4 2-4-2-5 1L6.8 5.5z" />
    <path d="M8 6.5 12 9l4-2.5M12 9l-2 9m2-9 2 9" />
    <circle fill="#ffe9b0" stroke="none" cx="12" cy="9" r="1.35" />
  </>,
  cunning: <>
    <path fill="#8756ca" d="M4 17c0-5-2-7-3-8 4-1 7 1 8 3-1-4 1-8 4-10 3 3 4 6 3 10 2-3 5-2 7-1-2 1-4 4-4 6z" />
    <path fill="#de768e" d="M4 16.5c4 1 11 1 15 0v2.7c-4 1.4-11 1.4-15 0z" />
    <circle fill="#fff0a8" stroke="none" cx="1.8" cy="8.8" r="1.55" />
    <circle fill="#fff0a8" stroke="none" cx="13" cy="2.7" r="1.55" />
    <circle fill="#fff0a8" stroke="none" cx="22" cy="10.8" r="1.55" />
  </>,
  keen: <>
    <path d="M4 3c9 0 17 8 17 17M4 3l2 13 15 4M9 15 20 4m-5 0h5v5" />
  </>,
  prudent: <>
    <path fill="#5c917b" d="m9 12 7.2-8L21 3l-.9 4.8-8 7.2z" />
    <path d="m6 11 7 7m-2-4-6 6-2-2 6-6" />
  </>,
  heavyStrike: <>
    <path fill="#a75836" d="m10 10 3 2-5 9-3-1.8z" />
    <path fill="#9ba9bc" d="m5 4 9-2 4.5 2 1 6-4.5 3-9 1-2.5-3z" />
    <path d="m14 2 1.5 11m-10-5 6-1" />
  </>,
  sweep: <path fill="#72add0" d="M4 19c.3-8 3-12 8-15-1 5-2 8-5 11l-3 4zm6 1c1-8 4-12 10-15-2 5-4 9-7 12l-3 3zm6 1c1-5 3-9 7-11-1 5-3 8-7 11z" />,
  chain: <>
    <rect x="2.8" y="8" width="10.4" height="8" rx="3" transform="rotate(-32 8 12)" />
    <rect x="10.8" y="8" width="10.4" height="8" rx="3" transform="rotate(-32 16 12)" />
  </>,
  tough: <path fill="#e5a62e" d="M10 2h4v6h6v4h-6v10h-4V12H4V8h6z" />,
  stun: <path d="M18.5 20c-3 2.1-9.5 2-13.2-2.1C.6 12.7 3 4.8 9.4 2.9c5.1-1.5 10.2 1 11.2 5.4 1.2 5-2.3 9.3-6.9 9.5-4.2.2-7-3-6.1-6.4.7-2.7 3.3-4.3 5.7-3.4 1.7.6 2.4 2.4 1.6 3.7-.6 1-1.5 1.2-2.2.8" />,
  silence: <>
    <path fill="#77b0bd" d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z" />
    <path d="M6.5 10.5v.5a5.5 5.5 0 0 0 11 0v-.5M12 16.5V20m-3 0h6" />
    <circle cx="12" cy="12" r="10.25" stroke="#fa8da0" />
    <path d="m4.8 4.8 14.4 14.4" stroke="#251725" strokeWidth="3.6" />
    <path d="m4.8 4.8 14.4 14.4" stroke="#fa8da0" strokeWidth="2" />
  </>,
  sleep: <path fill="#7861ae" d="M15.8 3.5a8.7 8.7 0 1 0 4.7 13A8.1 8.1 0 0 1 15.8 3.5z M17.6 5.3h3.2l-3.2 3.2h3.2" />,
  skipDraw: <>
    <path d="M4.5 16.5v-13h10M8.5 7h10v13h-10z" />
    <path stroke="#ff929d" d="M3 21 21 3" />
  </>,
}

const statusBadgeOrder = [...new Set([...attackBadgeOrder, ...(Object.keys(symbols) as KeywordBadgeId[])])]
const corners = ['upper-left', 'upper-right', 'lower-left', 'lower-right']
const smilePositions = [
  [11, 18, -12, 0, 12.3], [76, 27, 13, 1.2, 13.7], [27, 74, -6, 2.7, 15.1],
  [91, 62, 17, 4.1, 14.4], [37, 32, 7, 5.5, 12.9], [64, 87, -10, 6.7, 14.8],
  [12, 52, 9, 8.3, 13.1], [57, 53, -7, 9.6, 15.7], [49, 13, -16, 11.2, 14.1],
] as const

function CunningSmiles() {
  return <span className="keyword-cunning-smiles" data-keyword-aura="cunning" aria-hidden="true">
    {smilePositions.map(([x, y, rotation, delay, duration]) => <svg key={x} viewBox="0 0 48 44"
      style={{ '--smile-x': x + '%', '--smile-y': y + '%', rotate: rotation + 'deg', '--smile-delay': delay + 's',
        '--smile-duration': duration + 's' } as CSSProperties}>
      <path d="M24 3C12 3 4 10 4 21c0 11 8 18 20 19 12-1 20-8 20-19C44 10 36 3 24 3Z"
        fill="#fffdfd" stroke="#491420" strokeWidth="1.6" />
      <path d="M10 14q6 1 12 7-8 4-12-7Zm28 0q-6 1-12 7 8 4 12-7ZM10 26c7 2 21 1 28-5-2 10-9 14-16 13-5-.5-9-3-12-8Z"
        fill="#c80d31" />
      <path d="m14 27 6 .1-2 4Zm15-1 6-2.3-2.5 5.7Z" fill="#fffdfd" />
    </svg>)}
  </span>
}

export function CharacterChainLayer() {
  const steel = useId()
  return <span className="keyword-chain-layer" data-keyword-aura="chain" aria-hidden="true">
    <svg className="keyword-chain-band" viewBox="0 0 128 20" preserveAspectRatio="none">
      <linearGradient id={steel} x2="0" y2="1">
        <stop stopColor="#faffff" /><stop offset=".23" stopColor="#93b8d4" />
        <stop offset=".58" stopColor="#334159" /><stop offset=".86" stopColor="#bcd1de" />
        <stop offset="1" stopColor="#597897" />
      </linearGradient>
      {Array.from({ length: 9 }, (_, i) => <rect key={i} x={2 + i * 13} y={i % 2 ? 8 : 4}
        width="20" height={i % 2 ? 4 : 12} rx="6" stroke={`url(#${steel})`} />)}
    </svg>
  </span>
}

export function CharacterKeywordAuras({ keywords, aimingCard = false, piece = false, children }: {
  piece?: boolean
  children?: ReactNode
  keywords: readonly CharacterKeyword[]
  aimingCard?: boolean
}) {
  const shield = useId()
  const active = (id: CharacterKeywordId) => keywords.some(keyword => keyword.id === id)
  const guard = active('block') && <svg className="keyword-shield" data-keyword-aura="block" aria-hidden="true"
    viewBox="0 0 120 146" preserveAspectRatio="none">
    <linearGradient id={shield} x1="0" x2=".28" y2="1">
      <stop stopColor="#446683"/><stop offset=".16" stopColor="#ecfcff"/>
      <stop offset=".2" stopColor="#7bacc9"/><stop offset=".46" stopColor="#203551"/>
      <stop offset=".65" stopColor="#628ba9"/><stop offset=".71" stopColor="#dbfbff"/>
      <stop offset=".87" stopColor="#25425c"/><stop offset="1" stopColor="#95cded"/>
    </linearGradient>
    <path className="keyword-shield-metal" fill={`url(#${shield})`} d="M60 3C43 13 24 17 6 20v53c0 29 20 54 54 70 34-16 54-41 54-70V20C96 17 77 13 60 3Z" />
    <path fill="#14273db3" d="M6 20l8 8v44q0 34 46 71C26 127 6 102 6 73ZM114 20l-8 8v44q0 34-46 71c34-16 54-41 54-70Z"/>
    <path fill="none" stroke="#c6f4ff" strokeWidth=".8" d="M10 24v45l-2 5 2 5 2-5-2-5m100-45v45l-2 5 2 5 2-5-2-5"/>
    <path className="keyword-shield-trim" d="M60 12c-18 9-33 14-46 16v44c0 26 18 48 46 62 28-14 46-36 46-62V28c-13-2-28-7-46-16Z" />
  </svg>
  const front = <>
    {active('cunning') && <CunningSmiles />}
    {active('chain') && <CharacterChainLayer />}
    {active('stun') && <span className="keyword-stun-orbit" data-keyword-aura="stun" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none">
        <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray="25 9 29 37" />
        <path d="M79 62C65 85 25 78 23 52S58 18 70 42c6 15-11 27-21 20-6-4-6-11-1-15" />
        <path className="keyword-stun-stars" d="m14 16 3 6 6 3-6 3-3 6-3-6-6-3 6-3Zm68 56 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z" />
      </svg>
    </span>}
    {aimingCard && active('cardImmune') && <span className="keyword-immunity-halo" data-keyword-aura="cardImmune" aria-hidden="true" />}
    {active('silence') && <span className="keyword-silence-runes" data-keyword-aura="silence" aria-hidden="true">
      <span className="keyword-rune-track">
        {[0, 1].map(copy => <svg key={copy} viewBox="0 0 120 16">
          <path d="M4 3l3 10 4-9m7 9V3l6 5-6 2m14-7v10m-4-6h8m6-4 6 5-6 5m14 0V3l6 5m6-5 4 10 4-10
            m7 10V3m-3 5h6m6-4 4 8 4-8m4 7 3-6 5 6" />
        </svg>)}
      </span>
    </span>}
    {active('tough') && <svg className="keyword-tough-aura" data-keyword-aura="tough" aria-hidden="true"
      viewBox="0 0 100 62" preserveAspectRatio="none">
      <path className="keyword-tough-arc" d="M3 9v32c3 10 22 17 47 17s44-7 47-17V9" />
      <path className="keyword-tough-rays" d="M10 43V21m7 27V36m66 12V36m7 7V21M28 53v-7m44 7v-7" />
      <path className="keyword-tough-light" d="m3 2 2.2 5L10 9l-4.8 2L3 16l-2.2-5L0 9l.8-2Zm94 0 2.2 5 .8 2-.8 2-2.2 5-2.2-5L90 9l4.8-2Z" />
    </svg>}
    {active('taunt') && <span className="keyword-taunt-corners" data-character-keyword="taunt" aria-hidden="true">
      {corners.map(corner => <span key={corner} data-corner={corner}>
        <svg viewBox="0 0 24 24">
          <path fill="#763817" stroke="#ffe8a5" strokeWidth=".85" d="M3 3l11 6 4-5 2 16-16-2 5-4Z"/>
          <path fill="#fff5c3" d="M3 3l11 6 5 10Z"/>
          <path fill="#f3a332" d="M3 3l6 11 10 5Z"/>
          <path fill="#fffde8" d="m11 10 5 4 3 5-5-3Z"/>
        </svg>
      </span>)}
    </span>}
    {children}
  </>
  if (!piece) return <>{guard}{front}</>
  return <>
    {guard && <span className="piece-guard" aria-hidden="true">{guard}</span>}
    <span className="piece-auras" aria-hidden="true">{front}</span>
  </>
}

export function CharacterKeywordIcon({ id }: { id: CharacterKeywordId }) {
  const symbol = symbols[id]
  return symbol ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" focusable="false">{symbol}</svg> : <BattleIcon name="spark" />
}

function KeywordBadges({ ids, above = false }: { ids: readonly KeywordBadgeId[]; above?: boolean }) {
  if (!ids.length) return null
  return <span className={'character-keyword-symbols' + (above ? ' character-attack-symbols' : '')} aria-hidden="true">
    {ids.map(id => <span key={id} data-character-keyword={id}>
      <CharacterKeywordIcon id={id} />
    </span>)}
  </span>
}

export function CharacterAttackBadges({ keywords, sweeping = false }: { keywords: readonly CharacterKeyword[]; sweeping?: boolean }) {
  const ids = attackBadgeOrder.filter(id => (id === 'sweep' && sweeping) || keywords.some(keyword => keyword.id === id))
  return <KeywordBadges ids={ids} above />
}

export function CharacterStatusBadges({ keywords, sweeping = false }: { keywords: readonly CharacterKeyword[]; sweeping?: boolean }) {
  const active = new Set(keywords.map(keyword => keyword.id))
  if (sweeping) active.add('sweep')
  if (!active.size) return null
  return <span className="unit-status-badges" role="group" aria-label={keywords.map(keyword => displayKeyword(keyword).name).join(' · ') || undefined}>
    <KeywordBadges ids={statusBadgeOrder.filter(id => active.has(id))} />
    {keywords.filter(keyword => !symbols[keyword.id]).map(keyword =>
      <span className="unit-status-label" key={keyword.id}>{displayKeyword(keyword).name}</span>)}
  </span>
}

export const CharacterKeywordLayers = memo(function CharacterKeywordLayers({ keywords, frenzyReady = false, showBadges = true }: {
  keywords: readonly CharacterKeyword[]
  frenzyReady?: boolean
  showBadges?: boolean
}) {
  const active = (id: CharacterKeywordId) => keywords.some(keyword => keyword.id === id)
  const frenzy = frenzyReady && active('frenzy')
  const flame = useId()
  const evade = active('evade')
  const immune = active('damageImmune')
  const badges = showBadges ? keywords.map(keyword => keyword.id)
    .filter(id => symbols[id] && !attackBadgeOrder.some(attack => attack === id)) : []
  if (!frenzy && !evade && !immune && !badges.length) return null
  return <span className="character-keyword-layers" aria-hidden="true">
    {frenzy && <span className="keyword-fire-rim" data-character-keyword="frenzy">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <linearGradient id={flame} x2="0" y2="1">
          <stop stopColor="#ff4f0a" stopOpacity=".08"/><stop offset=".63" stopColor="#ff3400" stopOpacity=".52"/>
          <stop offset=".9" stopColor="#ff9c14" stopOpacity=".85"/><stop offset="1" stopColor="#fff5af"/>
        </linearGradient>
        <g fill={`url(#${flame})`}>
        <path d="M0 100V24c8 8 3 15 8 24 3-5 4-9 2-14 11 11 3 20 6 30 4-2 5-7 6-10 3 11-5 18-3 26 5-2 7-7 8-12 4 9 1 16 5 21 5-4 6-7 7-12 5 5 6 10 5 15 7-4 11-9 11-15 5 4 6 9 5 14 8-1 11-12 10-19 6 4 7 10 6 14 5-2 7-10 5-18 6 3 8-3 7-8-2-10 4-17 6-24-1 14 6 14 6 14v50Z" />
        </g>
        <path fill="#fff0a1" d="M0 100V66q6 8 4 19l5-9q-3 16 8 24Zm100 0V60q-6 10-5 26l-4-7q3 10-10 21Z"/>
        <path fill="#ffcd5f" d="m6 22 1 4-2 2Zm10 26 1 3-2 1Zm68 9 2 5-2 1Zm10-33 1 3-2 3ZM28 59l1 2-2 1Z"/>
      </svg>
    </span>}
    {evade && <span className="keyword-smoke-rim" data-character-keyword="evade" />}
    {immune && <span className="keyword-glass" data-character-keyword="damageImmune" />}
    <KeywordBadges ids={badges} />
  </span>
})
