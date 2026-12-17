import { t } from "./language"
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { blackjackPoints, blackjackRank, maximumArcadeStake, noticeCategories, noticePreferences,
  slotPayouts, slotSymbolNames, slotSymbols, type ArcadeAction, type ArcadeViewState, type BlackjackAction,
  type JackpotNotice, type NoticePreferences } from '../data/arcade'
import { handRadius, simulateHandRace, type Gesture } from '../data/arcadePhysics'
import './arcade.css'

const games = [
  ['slots', '老虎机', '7'],
  ['race', '猜拳大乱斗', '✂️'],
  ['blackjack', '二十一点', '♠'],
] as const
type ArcadeGame = (typeof games)[number][0]
type DockMode = 'closed' | 'minimized' | 'expanded'
type ArcadeProps = { state: ArcadeViewState; coins: number; play: (action: ArcadeAction) => Promise<unknown>; serverTime?: number }
const handLabels: Record<Gesture, [string, string]> = {
  rock: ['石头', '🪨'], scissors: ['剪刀', '✂️'], paper: ['布', '📄'],
}
const nextBet: Record<Gesture, Gesture> = { rock: 'scissors', scissors: 'paper', paper: 'rock' }
const slotResults = { miss: '未中奖', pair: '三等奖', triple: '二等奖', jackpot: '头奖' }
const moveLabels: Record<BlackjackAction, string> = { hit: '要牌', stand: '停牌', double: '加倍', split: '分牌',
  insure: '买保险', 'decline-insurance': '跳过保险' }
const handResults = { natural: 'Blackjack', win: '获胜', push: '平局', loss: '落败' }
const suits = ['♠', '♥', '♣', '♦']
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const coinsText = (value: number) => Math.round(value).toLocaleString('zh-CN')

function useArcadeTime(active: boolean, offset: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (!active) return
    let frame = 0
    function tick() {
      setNow(Date.now())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [active])
  return now + offset
}

function PlayingCard({ card }: { card: number }) {
  const suit = suits[Math.floor(card / 13)]
  return <span className="arcade-playing-card" data-red={suit === '♥' || suit === '♦' || undefined}>
    <b>{ranks[blackjackRank(card)]}</b><i>{suit}</i>
  </span>
}

function Blackjack({ table, move, pending }: {
  table?: ArcadeViewState['blackjack']; move: (kind: BlackjackAction) => void; pending: boolean
}) {
  return <div className="arcade-blackjack">
    {!table ? <div className="arcade-table-idle" aria-hidden="true">♠ <span>♥</span> ♣ <span>♦</span></div> : <>
      <div className="arcade-dealer">
        <h3>{t("庄家")}</h3>
        <div className="arcade-dealer-ranks" aria-label={t("庄家牌面")}>{table.dealer.map((card, index) => {
          if (card === null) return <span key={index} aria-label={t("盖牌")}>?</span>
          const suit = suits[Math.floor(card / 13)]
          return <span key={index} data-red={suit === '♥' || suit === '♦' || undefined}>{ranks[blackjackRank(card)]}{suit}</span>
        })}</div>
      </div>
      <div className="arcade-hands" data-split={table.hands.length > 1 || undefined}>{table.hands.map((hand, index) => <section key={index} className="arcade-hand"
        aria-current={!table.settled && index === table.active || undefined}>
        <h3>{table.hands.length === 1 ? t('你的手牌') : t('手牌 {number}', { number: index + 1 })} · {t('{count} 点', { count: blackjackPoints(hand.cards) })}</h3>
        <div className="arcade-playing-cards">{hand.cards.map((card, index) => <PlayingCard key={index} card={card} />)}</div>
        {hand.outcome && <small>{t(handResults[hand.outcome])}</small>}
      </section>)}</div>
      {table.insurance === 'offer' && <small>{t("买保险需半注")}</small>}
      {!table.settled && <div className="arcade-action-row">{(table.insurance === 'offer' ? ['insure', 'decline-insurance'] as const
        : ['hit', 'stand', 'double', 'split'] as const).map(kind =>
        <button type="button" className="lobby-button" key={kind} disabled={pending || !table.actions.includes(kind)}
          onClick={() => move(kind)}>{t(moveLabels[kind])}</button>)}</div>}
      {table.settled && <p className="arcade-result" role="status">{t('本局返还 {count} 金币', { count: coinsText(table.payout) })}</p>}
    </>}
  </div>
}

function ArcadeScreen({ state, coins, play, serverTime, game, select }: ArcadeProps & {
  game: ArcadeGame; select: (game: ArcadeGame) => void
}) {
  const [stakeInput, setStake] = useState('1')
  const [bet, setBet] = useState<Gesture>('rock')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const activeRound = game === 'slots' ? state.slots : game === 'race' ? state.race : undefined
  const [skippedRound, setSkippedRound] = useState<string>()
  const roundKey = activeRound?.id
  const offset = useMemo(() => serverTime === undefined ? 0 : serverTime - Date.now(), [serverTime])
  const now = useArcadeTime(!!activeRound && !activeRound.paid, offset)
  const elapsed = activeRound ? Math.max(0, now - activeRound.startedAt) : 0
  const playing = activeRound ? !activeRound.paid && now < activeRound.finishAt : false
  const animating = playing && skippedRound !== roundKey
  const table = state.blackjack
  const showStake = game !== 'blackjack' || !table || table.settled
  const race = state.race
  const seed = race?.seed, rotation = race?.rotation
  const raceMotion = useMemo(() => seed === undefined || rotation === undefined ? undefined : simulateHandRace(seed, rotation), [seed, rotation])
  const raceFrame = raceMotion && raceMotion.frames[Math.min(
    animating ? Math.floor(elapsed / raceMotion.frameMs) : raceMotion.frames.length - 1, raceMotion.frames.length - 1,
  )]
  const ceiling = Math.min(maximumArcadeStake, Math.floor(coins))
  const stake = Number(stakeInput)
  const validStake = Number.isSafeInteger(stake) && stake >= 1 && stake <= ceiling
  const canStart = !pending && validStake && (!activeRound || activeRound.paid) && (game !== 'blackjack' || !table || table.settled)
  const deadline = activeRound && !activeRound.paid ? activeRound.finishAt : undefined
  useEffect(() => {
    if (deadline === undefined || serverTime === undefined) return
    const timer = window.setTimeout(() => { void play({ type: 'collect' }).catch(() => undefined) }, Math.max(0, deadline - Date.now() - offset + 150))
    return () => window.clearTimeout(timer)
  }, [deadline, offset, play, serverTime !== undefined])

  async function submit(action: ArcadeAction) {
    if (pending) return
    setError('')
    setPending(true)
    try { await play(action) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '暂时无法开始。') }
    finally { setPending(false) }
  }

  const balance = <p className="arcade-balance" title={t('{count} 金币', { count: coinsText(coins) })}><strong className="coin-balance">{coinsText(coins)}</strong></p>
  const wager = <input id="arcade-stake" className="arcade-stake" type="text" inputMode="numeric"
    aria-label={t("下注金额")} value={stakeInput} onChange={event => {
      const value = event.currentTarget.value.replace(/[^0-9]/g, '')
      setStake(Number(value) > ceiling && ceiling > 0 ? String(ceiling) : value)
    }} />
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canStart) void submit(game === 'race' ? { type: game, stake, bet } : { type: game, stake })
  }

  return <section className="arcade" aria-label={t("小游戏")} data-arcade-game={game}>
    <nav className="arcade-tabs" aria-label={t("选择小游戏")}>{games.map(([id, label, icon]) =>
      <button type="button" key={id} className={'lobby-button' + (game === id ? ' accent' : '')}
        aria-pressed={game === id} onClick={() => { select(id); setError('') }}>
        <span aria-hidden="true">{icon}</span> {t(label)}
      </button>)}</nav>
    <div className="arcade-layout">
      <div className="arcade-stage" onClick={event => {
        if (animating && event.target instanceof Element && !event.target.closest('button, input, label')) setSkippedRound(roundKey)
      }}>
        {game === 'slots' && <>
          <div className="arcade-reels" aria-label={t("老虎机槽位")}>
            {[0, 1, 2].map(index => {
              const rolling = animating && elapsed < 1100 + index * 260
              const symbol = rolling ? (Math.floor(elapsed / 63) + index * 3) % slotSymbols.length : (state.slots?.reels[index] ?? -1)
              return <div className="arcade-reel" key={index} data-rolling={rolling || undefined}>
                <span title={slotSymbolNames[symbol] && t(slotSymbolNames[symbol])} aria-label={t(slotSymbolNames[symbol] ?? '待转动')}>{slotSymbols[symbol] ?? '—'}</span>
              </div>
            })}
          </div>
          <p className="arcade-result" role="status" aria-live="polite">{playing ? t('转动中…') : state.slots
            ? t('{result} · 返还 {count} 金币', { result: t(slotResults[state.slots.tier]), count: coinsText(state.slots.payout) })
            : t('三个槽位，各有 12 种等概率图标。')}</p>
        </>}
        {game === 'race' && <>
          <div className="arcade-race" aria-label={t("猜拳比赛区域")} style={{ '--hand-size': handRadius * 200 + '%' } as CSSProperties}>
            {raceFrame ? raceFrame.map((body, index) => <span className="arcade-race-hand" key={index} data-hand={body.hand}
              style={{ left: body.x * 100 + '%', top: body.y * 100 + '%' }} aria-label={t(handLabels[body.hand][0])}>
              <span className="arcade-gesture" aria-hidden="true">{handLabels[body.hand][1]}</span>
            </span>)
              : null}
            {(!race || race.paid) && <form className="arcade-race-wager" onSubmit={start}>
              {balance}
              <div>{wager}<button type="button" className="lobby-button arcade-race-pick"
                aria-label={t('当前押{current}，点击切换到{next}', { current: t(handLabels[bet][0]), next: t(handLabels[nextBet[bet]][0]) })}
                title={t(handLabels[bet][0])} data-hand={bet} onClick={() => setBet(nextBet[bet])}>
                <span className="arcade-gesture" aria-hidden="true">{handLabels[bet][1]}</span>
              </button></div>
              <button type="submit" className="lobby-button accent" disabled={!canStart}>{t("下注")}</button>
              {error && <p className="arcade-action-error" role="alert">{t(error)}</p>}
            </form>}
          </div>
          <div className="arcade-race-status">
            <p className="arcade-result" role="status">{race ? playing ? t('比赛进行中 · 你押了{gesture}', { gesture: t(handLabels[race.bet][0]) })
              : t('{result} · 返还 {count} 金币', { result: race.winner ? t('{gesture}获胜', { gesture: t(handLabels[race.winner][0]) })
                : t('未分胜负'), count: coinsText(race.payout) })
              : null}</p>
            {race && !race.paid && balance}
          </div>
        </>}
        {game === 'blackjack' && <Blackjack table={table} pending={pending} move={move => {
          if (table) void submit({ type: 'blackjack-action', round: table.id, revision: table.revision, move })
        }} />}
      </div>
      {game !== 'race' && <form className="arcade-controls" onSubmit={start}>
        {balance}
        {showStake && <><label htmlFor="arcade-stake" className="arcade-stake-label">{t("下注")}</label>
          {wager}</>}
        {showStake && <button type="submit" className="lobby-button accent arcade-start" disabled={!canStart}>
          {t(game === 'slots' ? '转动' : '发牌')}
        </button>}
        {game === 'slots' && !error && <dl className="arcade-payouts">
          <div><dt>{t("幸运七")}</dt><dd>×{slotPayouts.jackpot}</dd></div><div><dt>{t("普通三同")}</dt><dd>×{slotPayouts.triple}</dd></div>
          <div><dt>{t("恰好两同")}</dt><dd>×{slotPayouts.pair}</dd></div><div><dt>{t("返还率")}</dt><dd>95%</dd></div>
        </dl>}
        {error && <p className="reason arcade-action-error" role="alert">{t(error)}</p>}
      </form>}
    </div>
  </section>
}

export function useArcadeDock() {
  const [mode, setMode] = useState<DockMode>('closed')
  const [game, select] = useState<ArcadeGame>()
  const requests = useRef<Promise<unknown>>(Promise.resolve())
  return { mode, setMode, game, select, requests, open: () => setMode('expanded') }
}

export function ArcadeDock({ control, activeBattle = false, ...props }: ArcadeProps & {
  control: ReturnType<typeof useArcadeDock>; activeBattle?: boolean
}) {
  const { mode, setMode, select, requests } = control
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState('')
  const dockBody = useRef<HTMLDivElement>(null)
  const active = props.state.blackjack && !props.state.blackjack.settled ? 'blackjack'
    : props.state.race && !props.state.race.paid ? 'race' : props.state.slots && !props.state.slots.paid ? 'slots' : undefined
  const visible = mode !== 'closed' || !!active
  const expanded = mode === 'expanded'
  useEffect(() => {
    if (activeBattle) setMode(current => current === 'expanded' ? 'minimized' : current)
  }, [activeBattle, setMode])
  useEffect(() => {
    const node = dockBody.current
    if (!node) return
    const preventScroll = (event: WheelEvent) => { if (!event.ctrlKey) event.preventDefault() }
    node.addEventListener('wheel', preventScroll, { passive: false })
    return () => node.removeEventListener('wheel', preventScroll)
  }, [expanded])
  if (!visible) return null
  function dispatch(action: ArcadeAction) {
    const request = requests.current.catch(() => undefined).then(() => props.play(action))
    requests.current = request
    return request
  }

  async function close() {
    setClosing(true)
    setError('')
    try { await dispatch({ type: 'close' }); setMode('closed') }
    catch (failure) { setError(failure instanceof Error ? failure.message : '暂时无法结算。') }
    finally { setClosing(false) }
  }

  return <section className="arcade-dock" aria-label={t("小游戏窗口")} data-minimized={!expanded || undefined}>
    {expanded ? <>
      <header className="arcade-dock-header">
        <strong>{t("小游戏")}</strong>
        <button type="button" className="lobby-button quiet" aria-label={t("最小化小游戏")} title={t("最小化")}
          disabled={closing} onClick={() => setMode('minimized')}>−</button>
        <button type="button" className="lobby-button quiet" aria-label={t("关闭小游戏并结算")} title={t("关闭并结算")}
          disabled={closing} onClick={() => void close()}>×</button>
      </header>
      <div className="arcade-dock-body" ref={dockBody} inert={closing || undefined}>
        <ArcadeScreen {...props} play={dispatch} game={control.game ?? active ?? 'slots'} select={select} />
      </div>
      {error && <p className="arcade-dock-error" role="alert">{t(error)}</p>}
    </> : <button type="button" className="lobby-button arcade-dock-reopen"
      aria-label={t("展开小游戏")} title={t(active ? '展开小游戏 · 进行中' : '展开小游戏')}
      aria-expanded="false" onClick={() => setMode('expanded')}>🎮</button>}
  </section>
}

export function NoticeSettings({ values, save, friendRequests = false }: {
  values?: NoticePreferences; save: (key: keyof NoticePreferences, value: boolean) => Promise<unknown>; friendRequests?: boolean
}) {
  const preferences = noticePreferences(values)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function update(key: keyof NoticePreferences, checked: boolean) {
    setBusy(true)
    setError('')
    try { await save(key, checked) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '未能保存通告设置。') }
    finally { setBusy(false) }
  }
  return <section className="lobby-panel settings-panel">
    <h2>{t("通告")}</h2>
    {([['all', '显示所有通告'], ...Object.entries(noticeCategories)] as [keyof NoticePreferences, string][])
      .filter(([key]) => friendRequests || key !== 'friends').map(([key, label]) =>
      <label className="audio-option" key={key}><input type="checkbox" checked={preferences[key]}
        disabled={busy || key !== 'all' && !preferences.all} onChange={event => void update(key, event.currentTarget.checked)} /><span>{t(label)}</span></label>)}
    {error && <p className="reason" role="alert">{t(error)}</p>}
  </section>
}

export type DisplayedNotice = { id: string; title: string; text: string; at: number; dismiss: () => void; jackpot?: true
  action?: { label: string; run: () => void; disabled?: boolean } }

export function GameNoticeStack({ jackpot, dismissed, dismiss, other = [] }: {
  jackpot: readonly JackpotNotice[]; dismissed: readonly string[]; dismiss: (id: string) => void; other?: readonly DisplayedNotice[]
}) {
  const visible: DisplayedNotice[] = [...other, ...jackpot.filter(notice => !dismissed.includes(notice.id)).map(notice => ({
    id: 'jackpot:' + notice.id, title: t('老虎机头奖 · 777'), text: t('{player} 获得 {count} 金币', { player: notice.name, count: coinsText(notice.payout) }),
    at: notice.at, dismiss: () => dismiss(notice.id), jackpot: true as const,
  }))].sort((a, b) => a.at - b.at)
  if (!visible.length) return null
  return <aside className="plaza-toast-stack" aria-label={t("游戏通告")} aria-live="polite" aria-relevant="additions">
    {visible.map(notice => <div key={notice.id} className={'plaza-toast' + (notice.jackpot ? ' arcade-jackpot-notice' : '')}>
      <div className="plaza-toast-content"><strong>{notice.title}</strong><span>{notice.text}</span></div>
      {notice.action && <button type="button" className="lobby-button quiet" disabled={notice.action.disabled} onClick={notice.action.run}>{t(notice.action.label)}</button>}
      <button type="button" className="lobby-button quiet" aria-label={t('关闭通告 · {title}', { title: notice.title })} onClick={notice.dismiss}>×</button>
    </div>)}
  </aside>
}
