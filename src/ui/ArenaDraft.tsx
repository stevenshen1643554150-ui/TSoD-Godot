import { t } from './language'
import { displayCardName, displayPack } from './cardLanguage'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { battleCatalog, collectionEntries, packNames } from '../data/collection'
import { queueModeName, type ArenaDraftView, type ArenaMove, type ArenaSpectatorDraft } from '../data/onlineProtocol'
import type { PlayerId, SeatMap } from '../engine/events'
import { other } from '../engine/model'
import { GameCardArtwork } from './GameCardArtwork'
import { CardPreview, previewOfCard, useCardPreview } from './CardPreview'
import { playArenaReelSound, playBattleSound } from './clickSound'
import { useCountdownTick } from './useCountdownTick'
import { UnitArt } from './unitArt'
import './arena-draft.css'

export function ArenaSpectatorDraftScreen({ draft }: { draft: ArenaSpectatorDraft }) {
  return <section className="lobby-panel arena-draft">
    <header className="panel-heading"><h1>{t(queueModeName.arena)} {t('· 禁选环节')}</h1></header>
    <div className="arena-spectator-lineups">
      {draft.map(({ seat, name, units }) => <section key={seat} className="lobby-panel arena-deck">
        <h2>{name} · {units.length}/3</h2>
        <ul className="arena-opponent-units">{units.map(id => <li key={id} className="arena-deck-entry">
          <span className="arena-choice-art"><UnitArt unitId={id} surface="detail" fallback="◇" /></span>
          <span>{displayCardName(collectionEntries.get(id)?.name ?? id, id)}</span>
        </li>)}</ul>
        {!units.length && <p>{t('待选')}</p>}
      </section>)}
    </div>
    <p role="status">{t('正在禁选，对局开始后会自动进入。')}</p>
  </section>
}

export function arenaUnitChanges(previous: ArenaDraftView, current: ArenaDraftView) {
  const resolved = new Set([...previous.banned, ...previous.units.p1, ...previous.units.p2])
  const changes = []
  for (const id of current.banned) {
    if (!resolved.has(id)) changes.push({ id, kind: 'ban' as const })
  }
  for (const owner of ['p1', 'p2'] as const) {
    for (const id of current.units[owner]) {
      if (!resolved.has(id)) changes.push({ id, kind: 'pick' as const, owner })
    }
  }
  return changes
}

export function arenaTurnCue(draft: ArenaDraftView, seat: PlayerId, revealed: boolean, expired: boolean) {
  if (!revealed || expired || draft.actor !== seat || draft.action === 'card') return
  // A two-unit instruction advances the step but remains the same turn.
  return draft.action + ':' + (draft.step - (draft.unitStep?.completed ?? 0))
}

type UnitFeedback = ReturnType<typeof arenaUnitChanges>[number]

const rotatingPacks = Object.keys(packNames).filter(pack => pack !== 'classic')
const firstReelStop = .62

function ArenaPackReel({ pack, index, remaining }: { pack: string; index: number; remaining: number }) {
  const track = useRef<HTMLSpanElement>(null)
  const [duration] = useState(() => Math.max(0, remaining))
  const [locked, setLocked] = useState(false)
  const rolling = index > 0 && duration > 0 && remaining > 0 && !locked
  const stopAt = duration * (index === 1 ? firstReelStop : .96)
  const slowAt = duration * (index === 1 ? .33 : firstReelStop + .03)
  const rows = Math.max(2, Math.ceil(stopAt / 95))
  useLayoutEffect(() => {
    if (!track.current) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const transform = (step: number) => `translateY(${-100 * step / (rows + 1)}%)`
    const slowStep = Math.max(1, rows - Math.max(1, Math.round((stopAt - slowAt) / 220)))
    const animation = reduced ? undefined : track.current.animate?.([
      { transform: transform(0) },
      { transform: transform(slowStep), offset: slowAt / stopAt, easing: 'cubic-bezier(.18,.62,.35,1)' },
      { transform: transform(rows) },
    ], { duration: stopAt, fill: 'forwards' })
    const started = performance.now()
    let ticking: number | undefined
    const tick = () => {
      const elapsed = performance.now() - started
      if (elapsed >= stopAt - 55) return
      if (!document.hidden) playArenaReelSound(false)
      const slowdown = Math.max(0, (elapsed - slowAt) / (stopAt - slowAt))
      ticking = window.setTimeout(tick, 115 + slowdown * 160)
    }
    if (index === 2 && !reduced) ticking = window.setTimeout(tick, 100)
    const stop = window.setTimeout(() => {
      setLocked(true)
      if (!document.hidden) playArenaReelSound(true)
    }, stopAt)
    return () => {
      animation?.cancel()
      window.clearTimeout(ticking)
      window.clearTimeout(stop)
    }
  }, [index, rolling, rows, slowAt, stopAt])

  return <strong className="arena-pack-slot" data-spinning={rolling || undefined} data-locked={locked || undefined}>
    <span className="arena-pack-name">{rolling ? '…' : displayPack(pack)}</span>
    {rolling && <span className="arena-pack-reel" ref={track} aria-hidden="true">
      {Array.from({ length: rows }, (_, step) =>
        <span key={step}>{displayPack(rotatingPacks[(step + index * 3) % rotatingPacks.length])}</span>)}
      <span>{displayPack(pack)}</span>
    </span>}
  </strong>
}

export function ArenaDraftScreen({ draft, seat, names, pending, move }: {
  draft: ArenaDraftView; seat: PlayerId; names: SeatMap<string>; pending: boolean; move: (move: ArenaMove) => void
}) {
  const [clock, setClock] = useState(() => performance.now())
  const [offset, setOffset] = useState(() => draft.serverTime - clock)
  const previousDraft = useRef(draft)
  const lastCue = useRef<string>(undefined)
  const [results, setResults] = useState<UnitFeedback[]>([])
  const [animatedUnits, setAnimatedUnits] = useState<Record<string, UnitFeedback['kind']>>({})
  const [holdUnitPool, setHoldUnitPool] = useState(false)
  const { current: inspection, bind: inspect } = useCardPreview()
  useEffect(() => {
    const timer = window.setInterval(() => setClock(performance.now()), 100)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const received = performance.now()
    setOffset(draft.serverTime - received)
    setClock(received)
  }, [draft.serverTime])
  const now = clock + offset
  const revealing = now < draft.revealUntil
  const total = draft.unitStep?.total ?? 1
  const actionText = draft.action === 'ban' ? total === 2 ? '禁选两个随从' : '禁选一个随从'
    : total === 2 ? '选择两个随从' : '选择一个随从'
  const bp = draft.action !== 'card'
  const seconds = draft.deadline === undefined ? undefined : Math.max(0, Math.ceil((draft.deadline - now) / 1000))
  const turnCue = arenaTurnCue(draft, seat, !revealing, seconds === 0)
  useLayoutEffect(() => {
    const previous = previousDraft.current
    previousDraft.current = draft
    const changes = arenaUnitChanges(previous, draft)
    if (changes.length) {
      setResults(current => [...current, ...changes])
      setAnimatedUnits(current => ({ ...current, ...Object.fromEntries(changes.map(({ id, kind }) => [id, kind])) }))
      if (previous.action !== 'card' && draft.action === 'card') setHoldUnitPool(true)
      changes.forEach(({ kind }, index) => {
        const delay = Math.min(index, 4) * .12
        if (kind === 'ban') {
          playBattleSound('metal-cut', delay, undefined, undefined, .85)
          playBattleSound('glass-break', delay + .075, undefined, undefined, .7)
        } else playBattleSound('portal-settle', delay)
      })
    }
    if (turnCue && lastCue.current !== turnCue) {
      lastCue.current = turnCue
      playBattleSound('your-turn', Math.min(changes.length, 4) * .12)
    }
  }, [draft, turnCue])
  useEffect(() => {
    if (!results.length) return
    const timer = window.setTimeout(() => setResults([]), 1900)
    return () => window.clearTimeout(timer)
  }, [results])
  useEffect(() => {
    if (!holdUnitPool) return
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 450 : 760
    const timer = window.setTimeout(() => setHoldUnitPool(false), duration)
    return () => window.clearTimeout(timer)
  }, [holdUnitPool])
  useCountdownTick(`${draft.action}:${draft.step}`, seconds, !revealing)
  const usable = !pending && !revealing && seconds !== 0
  const owned = draft.units[seat]
  const opponent = other(seat)
  const labelOf = (id: string) => displayCardName(collectionEntries.get(id)?.name ?? id, id)
  function preview(id: string) {
    const card = battleCatalog.cards[id]
    if (card) return inspect(id, previewOfCard(card))
    const unit = battleCatalog.units[id]
    if (unit) return inspect(id, {
      name: unit.name, caption: '随从', tone: unit.appearance, glyph: '◇', unitId: id,
      description: t('攻击 {attack} · 生命 {health} · 休眠 {sleep}', { attack: unit.infiniteAttack ? '∞' : unit.baseAttack,
        health: unit.infiniteHealth ? '∞' : unit.baseMaxHealth, sleep: unit.baseSleep ?? 3 }) + '\n' + (unit.description ?? ''),
    })
  }
  const unitFace = (id: string, banned: boolean) => {
    const face = <UnitArt unitId={id} surface="detail" fallback="◇" />
    return banned ? <>
      <span className="arena-shard arena-shard-left">{face}</span><span className="arena-shard arena-shard-right">{face}</span>
    </> : face
  }

  function reorder(index: number, delta: number) {
    const units = [...owned]
    const next = index + delta
    if (!units[next]) return
    const id = units[index]
    units[index] = units[next]
    units[next] = id
    move({ kind: 'order', units })
  }
  return <section className="lobby-panel arena-draft">
    {inspection?.anchor.isConnected && <CardPreview preview={inspection} />}
    <header className="panel-heading"><h1>{t(queueModeName.arena)} {t("· 禁选环节")}</h1>
      {seconds !== undefined && <strong role="timer">{t('{seconds} 秒', { seconds })}</strong>}
    </header>
    {!pending && !revealing && seconds === 0 && <p role="status">{t('时间到，正在同步禁选进度…')}</p>}
    <div className="arena-pack-reveal" aria-label={t("本局卡包")}>
      {draft.packs.map((id, index) => <ArenaPackReel key={draft.revealUntil + ':' + index + ':' + id}
        pack={id} index={index} remaining={draft.revealUntil - now} />)}
    </div>
    <div className="arena-result-feed" role="status" aria-atomic="true">
      {results.length > 0 && <div className="arena-result-feed-items">
        {results.map(result => <div key={result.id} className="arena-result" data-result={result.kind}>
          <span aria-hidden="true">{result.kind === 'ban' ? '✕' : '✦'}</span>
          <strong>{result.kind === 'ban' ? t('{name}被禁用', { name: labelOf(result.id) }) :
            t('{player}选中了{name}', { player: names[result.owner], name: labelOf(result.id) })}</strong>
        </div>)}
      </div>}
    </div>
    {bp || holdUnitPool ? <>
      <p role="status" className="arena-turn-status" data-your-turn={!!turnCue || undefined}>
        {turnCue && <span key={turnCue} className="arena-turn-flash" aria-hidden="true" />}
        {holdUnitPool ? t('随从禁选结束') : revealing ? t('正在抽取卡包…') :
        <>{draft.actor === seat ? t('轮到你：') : t('{player}正在', { player: names[draft.actor!] })}{t(actionText)}
          {total === 2 && t(' · 已完成 {count}/2', { count: draft.unitStep?.completed ?? 0 })}</>}</p>
      <div className="arena-unit-pool" aria-label={t("公开随从池")}>
        {draft.pool.map(id => {
          const banned = draft.banned.includes(id)
          const owner = draft.units.p1.includes(id) ? 'p1' : draft.units.p2.includes(id) ? 'p2' : undefined
          const selectable = bp && usable && draft.actor === seat && !banned && !owner
          return <button key={id} type="button" className="arena-choice lobby-button" data-banned={banned || undefined}
            data-unit-result={banned ? 'ban' : owner ? 'pick' : undefined}
            data-unit-animation={animatedUnits[id]}
            data-unit-side={owner && (owner === seat ? 'self' : 'opponent')}
            aria-disabled={!selectable}
            {...preview(id)} onClick={() => {
              if (selectable) move({ kind: draft.action as 'ban' | 'pick', id, step: draft.step })
            }}>
            <span className="arena-choice-art">{unitFace(id, banned)}
              {(banned || owner) && <span aria-hidden="true" className="arena-unit-stamp">{banned ? '✕' : '✓'}</span>}
              {animatedUnits[id] && <span aria-hidden="true" className="arena-unit-flash" />}
            </span>
            <strong>{labelOf(id)}</strong><small aria-hidden={!banned && !owner}>{banned ? t('已禁用') : owner ? names[owner] : '\u00a0'}</small>
          </button>
        })}
      </div>
    </> : <div className="arena-build">
      <div>
        <h2>{t("选择一张游戏牌 ·")} {draft.cards.length}/20</h2>
        <p>{t("对手已选")} {draft.opponentCount}/20</p>
        <div className="arena-card-offers">{draft.offers.map(id => <button key={id} type="button" className="lobby-button arena-choice"
          aria-disabled={!usable} {...preview(id)} onClick={() => {
            if (usable) move({ kind: 'card', id, step: draft.step })
          }}>
          <span className="arena-choice-art"><GameCardArtwork cardId={id} /></span><strong>{labelOf(id)}</strong>
        </button>)}</div>
        {!draft.offers.length && <p role="status">{t("套牌已选完，等待对方。")}</p>}
      </div>
      <section className="lobby-panel arena-deck">
        <h2>{t("我的临时套牌")}</h2>
        <ol className="arena-lanes">{owned.map((id, index) => <li key={id}>
          <button type="button" className="arena-deck-entry" {...preview(id)}>
            {t(['左路', '中路', '右路'][index])} · {labelOf(id)}</button>
          <button className="lobby-button quiet" aria-label={t('{name}左移', { name: labelOf(id) })} disabled={pending || index === 0} onClick={() => reorder(index, -1)}>←</button>
          <button className="lobby-button quiet" aria-label={t('{name}右移', { name: labelOf(id) })} disabled={pending || index === 2} onClick={() => reorder(index, 1)}>→</button>
        </li>)}</ol>
        <ul className="arena-decklist">{[...new Set(draft.cards)].map(id => <li key={id}>
          <button type="button" className="arena-deck-entry" {...preview(id)}>
            {labelOf(id)} ×{draft.cards.filter(card => card === id).length}</button>
        </li>)}</ul>
        <h2 className="arena-opponent-heading">{t("对手已选随从")}</h2>
        <ul className="arena-opponent-units">{draft.units[opponent].map(id => <li key={id}>
          <button type="button" className="arena-deck-entry" {...preview(id)}>
            <span className="arena-choice-art">{unitFace(id, false)}</span>
            <span>{labelOf(id)}</span>
          </button>
        </li>)}</ul>
      </section>
    </div>}
    {!bp && !holdUnitPool && <section aria-label={t("本局禁用随从")}>
      <p>{t('双方共禁用 {count} 个随从', { count: draft.banned.length })}</p>
      <ul className="arena-banned-summary">
        {draft.banned.map(id => <li key={id}>
          <button type="button" className="arena-deck-entry" aria-label={labelOf(id)} {...preview(id)}>
            <span className="arena-choice-art">{unitFace(id, true)}</span>
          </button>
        </li>)}
      </ul>
    </section>}
    {(bp || holdUnitPool) && <p>{names[seat]} · {owned.map(labelOf).join(t('、')) || t('待选')} ／ {names[opponent]} · {draft.units[opponent].map(labelOf).join(t('、')) || t('待选')}</p>}
  </section>
}
