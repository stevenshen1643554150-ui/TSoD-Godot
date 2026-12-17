import { useTablePreload } from './starTable/StarTable'
import { t } from "./language"
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { collectionEntries } from '../data/collection'
import { plazaTables, secondsToClose, tableCanWatch, type PlazaDeck, type PlazaLineup,
  type PlazaState, type PlazaTable, type PlazaTableId } from '../data/plaza'
import { plazaTableName } from '../data/plazaLayout'
import { defaultPlayerSkin, type PlayerSkinRegistry } from '../data/playerSkins'
import type { PlayerId } from '../engine/events'
import { PlayerSkinAvatar } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { aiPlayerName } from './playerSkins'
import { InspectionPopup, useInspection } from './CardPreview'
import { displayCardName } from './cardLanguage'
import { displayDeckName, displayTableName } from './displayNames'
import './plaza.css'

const sides = ['p1', 'p2'] as const
const nameOf = (id: string) => displayCardName(collectionEntries.get(id)?.name ?? id, id)
const deckPlayerName = (deck: PlazaDeck, registry: PlayerSkinRegistry) => aiPlayerName(deck.skin ?? defaultPlayerSkin, registry)

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

export function PlazaDeckInspection({ deck, name, className, children }: { deck: PlazaDeck; name: string; className?: string; children: ReactNode }) {
  const id = useId()
  const { current, bind } = useInspection<PlazaDeck>(id)
  const copies = new Map<string, number>()
  for (const card of deck.cards) copies.set(card, (copies.get(card) ?? 0) + 1)

  const deckName = displayDeckName(deck)
  return <div className={className} tabIndex={0} aria-label={name + ' · ' + deckName}
    {...bind(id, deck)}>
    {children}
    {current && <InspectionPopup inspection={{ ...current, details: deck }} id={id} name={deckName} className="plaza-deck-preview">
      <strong>{deckName}</strong>
      <section><h3>{t('随从 · {count}', { count: deck.units.length })}</h3><ol>
        {deck.units.map((unit, index) => <li key={unit}>{t(['左路', '中路', '右路'][index])} · {nameOf(unit)}</li>)}
      </ol></section>
      <section><h3>{t('游戏牌 · {count}', { count: deck.cards.length })}</h3><ul>
        {[...copies].map(([card, count]) => <li key={card}><span>{nameOf(card)}</span><b>×{count}</b></li>)}
      </ul></section>
    </InspectionPopup>}
  </div>
}

function DeckPortrait({ deck, name, player }: { deck: PlazaDeck; name: string; player?: PlazaTable['game']['players'][PlayerId] }) {
  return <PlazaDeckInspection className="plaza-deck" deck={deck} name={name}>
    <PlayerSkinAvatar skin={deck.skin ?? defaultPlayerSkin} />
    <strong>{displayDeckName(deck)}</strong>
    <small className="plaza-ai-name" title={name}>{name}</small>
    <dl className="plaza-player-stats">
      <div><dt>{t("生命")}</dt><dd>{player ? player.health + '/' + player.maxHealth : '—'}</dd></div>
      <div><dt>{t("牌堆")}</dt><dd>{player ? t('{count} 张', { count: player.deck.length }) : '—'}</dd></div>
    </dl>
  </PlazaDeckInspection>
}

function tableStatus(table: PlazaTable | undefined, registry: PlayerSkinRegistry) {
  if (!table) return t('尚未开局')
  if (table.result === 'cancelled') return t('已取消')
  if (table.result === 'draw') return t('平局')
  if (table.result) return t('{player}获胜', { player: deckPlayerName(table.lineup[table.result], registry) })
  if (table.game.opening) return t('选择起手牌')
  return t('第 {turn} 回合', { turn: table.game.turn })
}

export function PlazaPage({ plaza, lineups, waiting, open, offerBet, restart, error }: {
  plaza: PlazaState; lineups: Record<PlazaTableId, PlazaLineup>
  waiting: readonly PlazaDeck[]
  open: (table: PlazaTableId) => void; offerBet: (table: PlazaTableId) => void; restart: (table: PlazaTableId) => void; error: string
}) {
  useTablePreload()
  const { registry } = usePlayerSkinRegistry()
  const waitingNames = waiting.map(deck => deckPlayerName(deck, registry) + '（' + displayDeckName(deck) + '）').join('、')
  const now = useNow(plazaTables.some(number => {
    const table = plaza.tables[number]
    return !!table && !table.result && secondsToClose(table, Date.now()) > 0
  }))
  return <>
    <p className="plaza-waiting" title={waitingNames}>{t('候场 AI {count} 位 · {names}', { count: waiting.length, names: waitingNames || t('暂无') })}</p>
    <div className="plaza-grid">
      {plazaTables.map(number => {
        const table = plaza.tables[number]
        const active = table?.result ? undefined : table
        const lineup = active?.lineup ?? lineups[number]
        const remaining = secondsToClose(table, now)
        const canWatch = tableCanWatch(table, now)
        const footerStatus = table?.result ? t('上局：{status}', { status: tableStatus(table, registry) })
          : active ? remaining ? t('下注剩余 {seconds} 秒', { seconds: remaining }) : t('已收盘') : t('开局后 60 秒内可下注')
        const betSummary = table?.bet ? t('已押 {player} · {count} 金币', { player: deckPlayerName(table.lineup[table.bet.side], registry), count: table.bet.amount }) : undefined
        const tableName = displayTableName(plazaTableName({ id: number, ai: true }))
        return <section key={number} className="lobby-panel plaza-table" aria-label={tableName}>
          <header className="panel-heading"><h2>{tableName}</h2><span>{table?.result ? t('新阵容待开局') : tableStatus(active, registry)}</span></header>
          <div className="plaza-versus">
            <DeckPortrait deck={lineup.p1} name={deckPlayerName(lineup.p1, registry)} player={active?.game.players.p1} />
            <span aria-hidden="true">{t("对")}</span>
            <DeckPortrait deck={lineup.p2} name={deckPlayerName(lineup.p2, registry)} player={active?.game.players.p2} />
          </div>
          <div className="plaza-table-footer">
            <small title={footerStatus}>{footerStatus}</small>
            <small title={betSummary} aria-hidden={betSummary ? undefined : true}>
              {betSummary ?? '\u00a0'}
            </small>
            <div>
              <button type="button" className="lobby-button accent" disabled={!canWatch}
                title={!canWatch ? t('收盘前下注后可观战') : undefined} onClick={() => open(number)}>{table?.result ? t('观战上局') : t('观战')}</button>
              {table?.result
                ? <button type="button" className="lobby-button quiet" onClick={() => restart(number)}>{t("下注开新局")}</button>
                : <button type="button" className="lobby-button quiet" disabled={!remaining} onClick={() => offerBet(number)}>{t("下注")}</button>}
            </div>
          </div>
        </section>
      })}
    </div>
    {error && <p role="alert">{t(error)}</p>}
  </>
}

export function PlazaBetDialog({ table, number, lineup, coins, close, place }: {
  table?: PlazaTable; number: PlazaTableId; lineup: PlazaLineup; coins: number; close: () => void
  place: (side: PlayerId, amount: number) => Promise<void>
}) {
  const { registry } = usePlayerSkinRegistry()
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const now = useNow(!!table && !table.result)
  const remaining = secondsToClose(table, now)
  const [side, setSide] = useState<PlayerId>(table?.bet?.side ?? 'p1')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const tournament = table?.lineup ?? lineup
  const maxBet = Math.floor(coins)
  const shownBalance = Math.round(coins)
  useEffect(() => {
    setAmount(value => Number(value) > maxBet ? String(maxBet) : value)
  }, [maxBet])
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="lobby-panel plaza-bet-dialog" aria-labelledby={id}
    onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header className="panel-heading"><h2 id={id}>{displayTableName(plazaTableName({ id: number, ai: true }))} · {t("下注")}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
    </header>
    <p>{table ? remaining ? t('下注剩余 {seconds} 秒', { seconds: remaining }) : t('已收盘') : t('确认下注后开局')}</p>
    <p className="muted">{t("猜中返还 1.1 倍本金，猜错失去本金。平局退回本金。")}</p>
    <form onSubmit={async event => {
      event.preventDefault()
      if (submitting.current) return
      submitting.current = true
      setPending(true)
      try { await place(side, Number(amount)); close() }
      catch (failure) { setError(failure instanceof Error ? failure.message : '下注失败。') }
      finally { submitting.current = false; setPending(false) }
    }}>
      <label>{t("选择牌手")}<select aria-label={t("选择牌手")} value={side} onChange={event => setSide(event.target.value as PlayerId)}>
        {sides.map(id => <option key={id} value={id} disabled={!!table?.bet && table.bet.side !== id}>
          {deckPlayerName(tournament[id], registry)} · {displayDeckName(tournament[id])}
        </option>)}
      </select></label>
      <p id={id + '-balance'}>{t("当前余额")} <strong className="coin-balance">{shownBalance} {t("金币")}</strong>{shownBalance !== maxBet ? ' · ' + t('最多可押 {amount}', { amount: maxBet }) : ''}{table?.bet ? ' · ' + t('本桌已押 {amount}', { amount: table.bet.amount }) : ''}</p>
      <label>{t("下注金币")}<input aria-label={t("下注金币")} aria-describedby={id + '-balance'}
        required type="number" min="1" max={maxBet} step="1" disabled={!maxBet} value={amount}
        onChange={event => {
          const value = event.currentTarget.value
          setAmount(Number(value) > maxBet ? String(maxBet) : value)
        }} /></label>
      <button type="submit" className="lobby-button accent" disabled={pending || !remaining || !maxBet}>{t("确认下注")}</button>
      {error && <p role="alert">{t(error)}</p>}
    </form>
  </dialog>
}

