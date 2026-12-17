import { usePageLayer } from './pageLayer'
import { TableScenery } from './themes/TableScenery'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fourSymbolColors, type FourSymbolCard, type FourSymbolView } from '../data/fourSymbols'
import type { PlazaGameRequest } from '../data/onlineProtocol'
import { plazaTableGameNames, type PlazaActor } from '../data/plazaLayout'
import type { PlazaGameView } from '../online/plazaGames'
import type { RoomTransport } from './OnlineLobby'
import { PlayerSkinAvatar } from './PlayerSkin'
import { useGameConfirm } from './GameConfirm'
import { PlazaGuestPicker } from './PlazaGuestPicker'
import { BattleIcon } from './BattleIcon'
import { playClickSound, playFourSymbolSound } from './clickSound'
import { useCountdownTick } from './useCountdownTick'
import { currentLanguage, useLanguage, t } from './language'
import { BluffBoard } from './BluffBoard'
import { HarborSignalsBoard } from './HarborSignalsBoard'
import { RoundTableBoard } from './RoundTableBoard'
import { RoundTableSetup } from './RoundTableSetup'
import './four-symbol.css'

const cardColors = ['green', 'white', 'red', 'black']
const number = (value: number) => value.toLocaleString()
const cardLabel = (card: FourSymbolCard) => t(fourSymbolColors[card.color]) + ' ' + (typeof card.rank === 'number' ? card.rank : t(card.rank))

function Tile({ card }: { card: FourSymbolCard | null }) {
  return <span className="four-symbol-tile" data-color={card && cardColors[card.color]}
    aria-label={card ? cardLabel(card) : t('暗牌')}>
    {card ? <b>{typeof card.rank === 'number' || currentLanguage() !== 'en' ? card.rank : t(card.rank).slice(0, 1)}</b>
      : <BattleIcon name="spark" />}
  </span>
}

function ScoreBreakdown({ score }: { score: NonNullable<FourSymbolView['score']> }) {
  return <details className="four-symbol-settings"><summary>{t('计分明细')}</summary>
    <p>{t('自色 {color} · 重复 {repeat} · 门清 {clean} · 倍率 ×{multiplier}', {
      color: number(score.ownColor), repeat: number(score.repeats), clean: number(score.clean), multiplier: score.multiplier,
    })}</p>
    <p>{score.hands.map(hand => t(hand.name) + ' +' + hand.bonus).join(' · ') || t('暂无手役')}</p>
  </details>
}

export function PlazaGameTable({ table, tableName, request, close, sessionLost, alreadySeated, guests, reclaim, spectator, headerControls }: {
  table: number; tableName: string; request: RoomTransport; close: () => void; sessionLost: (error: unknown) => void; alreadySeated: boolean;
  guests: readonly PlazaActor[]; reclaim: boolean; spectator: boolean; headerControls?: ReactNode;
}) {
  useLanguage()
  const { confirm } = useGameConfirm()
  const screen = useRef<HTMLElement>(null)
  const closeScreen = useRef<() => Promise<void>>(async () => {})
  const [view, setView] = useState<PlazaGameView>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [serverOffset, setServerOffset] = useState(0)
  const [river, setRiver] = useState<{ seat: number; slot: number }>()
  const connected = useRef(alreadySeated)
  const soundCursor = useRef<{ id: number; finished: boolean }>(undefined)
  const resuming = useRef(alreadySeated)
  const inFlight = useRef<Promise<PlazaGameView | null>>(undefined)
  const submitting = useRef(false)
  const live = useRef(false)
  const lossHandler = useRef(sessionLost)
  lossHandler.current = sessionLost
  const send = async (command: PlazaGameRequest, userAction = true) => {
    if (submitting.current || !userAction && inFlight.current) return false
    if (userAction) {
      submitting.current = true
      setBusy(true)
      await inFlight.current?.catch(() => undefined)
    }
    try {
      if (!live.current) return false
      inFlight.current = request<PlazaGameView | null>(command)
      const next = await inFlight.current
      if (!live.current) return false
      if (next) {
        connected.current = true
        resuming.current = false
        setView(next)
        const received = Date.now()
        setNow(received)
        setServerOffset(next.serverTime - received)
        if (command.operation === 'act' && (command.action.kind === 'reveal' || command.action.kind === 'mute')) {
          playClickSound('field')
        }
      }
      if (userAction) setError('')
      return true
    } catch (failure) {
      if (live.current) {
        lossHandler.current(failure)
        if (userAction || !connected.current || spectator) setError(failure instanceof Error ? failure.message : '请求失败，请重试。')
      }
      return false
    } finally {
      inFlight.current = undefined
      if (userAction) { submitting.current = false; if (live.current) setBusy(false) }
    }
  }
  useEffect(() => {
    live.current = true
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) void closeScreen.current()
    }
    window.addEventListener('keydown', escape)
    const open = () => void send({ command: 'plaza-game', table,
      operation: spectator ? connected.current ? 'watch-poll' : 'watch'
        : resuming.current ? 'resume' : connected.current ? 'poll' : reclaim ? 'reclaim' : 'join' }, false)
    open()
    const poll = window.setInterval(open, 550)
    const countdown = window.setInterval(() => setNow(Date.now()), 250)
    return () => {
      live.current = false
      window.removeEventListener('keydown', escape)
      window.clearInterval(countdown)
      window.clearInterval(poll)
    }
  }, [table, request, reclaim, spectator])

  const snapshot = view?.state
  usePageLayer('minigame', !!snapshot)
  const state = snapshot?.game === 'four-symbols' ? snapshot : undefined
  const inMatch = !!snapshot
  useEffect(() => {
    if (inMatch) screen.current?.focus({ preventScroll: true })
  }, [inMatch])
  useEffect(() => {
    if (!view) return
    const sounds = state?.sounds ?? []
    const previous = soundCursor.current
    soundCursor.current = { id: sounds.at(-1)?.id ?? 0, finished: state?.phase === 'finished' }
    if (!previous || !state) return
    const after = previous.finished && state.phase !== 'finished' ? 0 : previous.id
    let delay = 0
    for (const cue of sounds.filter(item => item.id > after).slice(-4)) {
      playFourSymbolSound(cue.kind, delay)
      delay += cue.kind === 'deal' ? .22 : .105
    }
  }, [view, state])
  const score = state?.score
  const beforeStart = !snapshot || snapshot.phase === 'finished'
  const active = state?.phase !== 'result' && state?.phase !== 'finished'
  const placing = state?.phase === 'turn' && state.actor === state.seat
  const confirming = state?.phase === 'win' && state.actor === state.seat
  const claiming = state?.phase === 'claim' && state.actor === state.seat
  const seconds = state && Math.max(0, Math.ceil((state.deadline - now - serverOffset) / 1000))
  useCountdownTick(`${state?.round}:${state?.phase}:${state?.actor}:${state?.deadline}`, seconds,
    !!view?.timed && !spectator && (placing || confirming || claiming))
  const act = (action: Extract<PlazaGameRequest, { operation: 'act' }>['action']) => {
    if (snapshot) void send({ command: 'plaza-game', table, operation: 'act', revision: snapshot.revision, action })
  }
  const memberName = (seat: number) => view?.members[seat]?.name ?? t('空座')
  const examined = river && state?.hands[river.seat][river.slot].river
  async function leave() {
    if (submitting.current) return
    if (!connected.current && !inFlight.current) { close(); return }
    const left = await send({ command: 'plaza-game', table, operation: spectator ? 'leave-watch' : beforeStart ? 'leave' : 'away' })
    if (left || spectator) close()
  }
  closeScreen.current = leave
  async function surrender() {
    if (busy || !await confirm({ title: '确定投降？', description: '占位 AI 会继续打。对局结束前，你可以回到原桌接回座位。',
      confirmLabel: '投降', cancelLabel: '继续对局' })) return
    if (await send({ command: 'plaza-game', table, operation: 'surrender' })) close()
  }

  const alert = error && <p role="alert" className="profile-error">{t(error)}</p>
  const gameName = view?.game && t(plazaTableGameNames[view.game])
  const matchActions = <div className="online-actions">
    {headerControls}
    <button type="button" className="lobby-button quiet" disabled={busy} onClick={() => void leave()}>{t('返回游戏厅')}</button>
    {!spectator && !beforeStart && <button type="button" className="lobby-button online-match-surrender" disabled={busy}
      onClick={() => void surrender()}>{t('投降')}</button>}
  </div>
  const start = () => void send({ command: 'plaza-game', table, operation: 'start' })
  const roundTableSetup = view && 'roundTableSetup' in view ? view.roundTableSetup : undefined
  const changeRoundTable = (setup: NonNullable<typeof roundTableSetup>) =>
    void send({ command: 'plaza-game', table, operation: 'round-table-setup', setup })
  if (view && snapshot?.game === 'round-table') return createPortal(
    <RoundTableBoard screen={screen} state={snapshot} members={view.members} timed={view.timed} now={now + serverOffset}
      host={view.host} busy={busy} controls={matchActions} alert={alert} act={act} start={start}
      configure={roundTableSetup ? () => changeRoundTable(roundTableSetup) : undefined} />, document.body,
  )
  if (view && snapshot?.game === 'harbor-signals') return createPortal(
    <HarborSignalsBoard screen={screen} state={snapshot} members={view.members} timed={view.timed} now={now + serverOffset}
      host={view.host} busy={busy} controls={matchActions} alert={alert} act={act} start={start} />, document.body,
  )
  if (view && snapshot?.game === 'bluff-cards') return createPortal(
    <BluffBoard screen={screen} state={snapshot} members={view.members} timed={view.timed} now={now + serverOffset}
      host={view.host} busy={busy} controls={matchActions} alert={alert} act={act} start={start} />, document.body,
  )
  const roundTable = view?.game === 'round-table'
  const preparationActions = view?.host && <div className="online-actions">
    {view.members.some(member => !member || member.ai && !member.invited) &&
      <PlazaGuestPicker guests={guests} disabled={busy} invite={actorId =>
        void send({ command: 'plaza-game', table, operation: 'invite', actorId })} />}
    <button type="button" className="lobby-button accent" disabled={busy || view.members.some(member => member?.arriving)}
      onClick={start}>{t('开局')}</button>
  </div>
  if (!view || !state) return <section className="lobby-panel online-card plaza-table-panel four-symbol-preparation"
    data-round-table={roundTable || undefined}>
    <header className="plaza-panel-heading"><h2>{roundTable ? gameName : tableName}</h2>
      <button type="button" className="lobby-button quiet" disabled={busy} onClick={() => void leave()}>
        {t(view ? '起立' : '关闭')}
      </button>
    </header>
    {roundTable && view ? <p className="round-table-preparation-info">
      <strong>{t('已入座 {count}/{total}', { count: view.members.filter(member => member && !member.arriving).length, total: view.members.length })}</strong>
      <span>{t('空位将在开局时由 AI 补齐。')}</span>
    </p> : gameName && <p>{gameName}</p>}
    {!view && !error && <p role="status">{t(spectator ? '正在进入观战…' : reclaim || alreadySeated ? '正在回到对局…' : '正在入座…')}</p>}
    {alert}
    {view && <>
      {roundTableSetup && <RoundTableSetup setup={roundTableSetup} host={view.host} busy={busy}
        minimumSize={view.members.findLastIndex(Boolean) + 1} change={changeRoundTable} />}
      {roundTable && preparationActions}
      <ul className="online-seats">{view.members.map((member, seat) => <li key={seat}>
        <div className="plaza-seat-label">
          {member?.skin && <PlayerSkinAvatar skin={member.skin} />}
          <div><small>{view.game === 'four-symbols' ? t(fourSymbolColors[seat]) : t('{seat} 号座', { seat: seat + 1 })}
            {view.host && member?.arriving && ' · ' + t('正在走来')}</small>
            <strong title={member?.name}>{member?.name ?? t('等待入座')}</strong></div>
        </div>
        {view.host && member?.invited ? <button type="button" className="lobby-button quiet" disabled={busy}
          onClick={() => void send({ command: 'plaza-game', table, operation: 'dismiss', seat })}>
          {t(member.arriving ? '取消邀请' : '请离人机')}</button>
          : <strong>{t(member?.arriving ? '正在走来' : member ? '已入座' : '空座')}</strong>}
      </li>)}</ul>
      {!roundTable && preparationActions}
    </>}
  </section>

  const orderedSeats = [0, 1, 2, 3].map(offset => (offset + Math.max(0, view.seat)) % 4)
  const renderHand = (seat: number) => {
        const player = view.members[seat]
        const suit = (seat - state.round + 4) % 4
        const own = seat === view.seat
        return <section className="four-symbol-hand" data-active={seat === state.actor || undefined} data-own={own || undefined} key={seat}>
          <header>
            {player?.skin ? <PlayerSkinAvatar skin={player.skin} /> : <span className="four-symbol-ai" aria-hidden="true"><BattleIcon name="spark" /></span>}
            <div className="four-symbol-identity">
              <strong title={memberName(seat)}>{memberName(seat)}</strong>
              <span><i data-color={cardColors[suit]} aria-hidden="true" />{t(fourSymbolColors[suit])}
                {player?.away ? ' · ' + t('暂时离桌') : own ? ' · ' + t('你') : ''}</span>
            </div>
            <b>{number(state.scores[seat])}</b>
          </header>
          <div className="four-symbol-slots">{state.hands[seat].map((slot, index) => {
            const hidden = own && !slot.card
            const last = slot.river.at(-1)
            const opts = own ? state.claims.find(option => option.slot === index) : undefined
            return <div key={index} className="four-symbol-slot">
              <button type="button" className="four-symbol-main" disabled={busy || !own || !placing && !hidden}
                aria-label={t('第 {slot} 格', { slot: index + 1 }) + (slot.card ? ' · ' + cardLabel(slot.card) : '')}
                onClick={() => act(hidden ? { kind: 'reveal', slot: index } : { kind: 'place', slot: index, direct: false })}>
                <Tile key={slot.card?.id ?? 'back'} card={slot.card} />{slot.open && <small>{t('公')}</small>}
              </button>
              <button type="button" className="four-symbol-river" data-direct={last?.direct || undefined}
                disabled={busy || !(own && placing) && !slot.river.length}
                onClick={() => own && placing ? act({ kind: 'place', slot: index, direct: true }) : setRiver({ seat, slot: index })}
                title={own && placing ? t('把摸牌放进展示区') : t('查看展示区')}>
                {last ? <><Tile card={last.card} />
                  {slot.river.length > 1 && <span className="four-symbol-river-count">{slot.river.length}</span>}</>
                  : <BattleIcon name="discard" />}
              </button>
              {own && slot.card && typeof slot.card.rank !== 'number' && <button type="button" className="four-symbol-small"
                aria-pressed={slot.muted} disabled={busy || state.phase !== 'turn'} onClick={() => act({ kind: 'mute', slot: index })}>
                {t(slot.muted ? '已静音' : '静音')}</button>}
              {opts && <button type="button" className="four-symbol-small" disabled={busy} aria-pressed={state.prepared === index}
                onClick={() => act({ kind: 'claim', slot: index })}>
                {t(claiming ? '抢牌' : state.prepared === index ? '取消预备' : '预备抢牌')}
              </button>}
            </div>
          })}</div>
        </section>
  }

  const exposed = state.phase === 'claim' ? state.discard : undefined
  const featuredCard = state.draw ?? exposed?.card
  return createPortal(<section ref={screen} tabIndex={-1} className="four-symbol-screen" aria-label={t('四象数字博弈')}>
    <TableScenery game="symbols" />
    <div className="four-symbol-shell">
      <header className="four-symbol-heading">
        <div className="four-symbol-brand"><BattleIcon name="spark" /><div>
          <h1>{t('四象数字博弈')}</h1><span>{spectator && t('观战') + ' · '}{t('第 {round} / 4 局', { round: state.round + 1 })}</span>
        </div></div>
        {matchActions}
      </header>
      {alert}
      <div className="four-symbol-board" data-spectator={spectator || undefined}>
        <div className="four-symbol-hands">{(spectator ? orderedSeats : orderedSeats.slice(1)).map(renderHand)}</div>
        <div className="four-symbol-center">
          <div className="four-symbol-pool">
            <span><BattleIcon name="deck" />{t('牌池还剩 {count} 张', { count: state.remaining })}</span>
            <div>{state.upcoming.map((card, index) => <Tile key={index} card={card} />)}</div>
          </div>
          <div className="four-symbol-controls" aria-live="polite">
            {active && <div className="four-symbol-turn" data-yours={state.actor === state.seat || undefined}>
              <strong>{state.actor === state.seat
                ? t(placing ? '选择摸牌的去处' : claiming ? '选择抢牌或放弃' : '确认是否胡牌')
                : t('等待 {player} 行动', { player: memberName(state.actor ?? state.turn) })}</strong>
              {view.timed && <span className="four-symbol-clock" role="timer">{t('还剩 {seconds} 秒', { seconds })}</span>}
            </div>}
            {state.result && <section className="four-symbol-result">
              <strong>{state.result.winner === undefined ? t('流局') : t('{player} 胡牌，实收 {score} 分', {
                player: memberName(state.result.winner), score: number(state.result.total),
              })}</strong>
              {state.result.source !== undefined && <span>{t('{player} 点炮', { player: memberName(state.result.source) })}</span>}
              {state.result.total > 0 && <span>{state.result.payments.flatMap((amount, seat) =>
                amount ? [memberName(seat) + ' −' + number(amount)] : []).join(' · ')}</span>}
              {state.phase === 'finished' && <ol>{state.scores.map((score, seat) => ({ score, seat })).sort((a, b) => b.score - a.score)
                .map(({ seat, score }) => <li key={seat}>{memberName(seat)} · {number(score)}</li>)}</ol>}
            </section>}
            {placing && <p className="four-symbol-help">{t('点击主牌替换，点击下方展示区直接弃牌。')}</p>}
            <div className="four-symbol-decisions">
              {confirming && state.canWin && <button type="button" className="lobby-button accent" disabled={busy} onClick={() => act({ kind: 'win' })}>
                {t('胡牌 · {score}', { score: number(state.handScore?.value ?? score?.value ?? 0) })}</button>}
              {(claiming || confirming) && <button type="button" className="lobby-button quiet" disabled={busy} onClick={() => act({ kind: 'pass' })}>
                {t(claiming ? '放弃抢牌' : '不胡')}</button>}
              {view.host && state.phase === 'result' && <button type="button" className="lobby-button accent" disabled={busy}
                onClick={() => { setRiver(undefined); act({ kind: 'next' }) }}>{t('开始下一局')}</button>}
              {view.host && state.phase === 'finished' && <button type="button" className="lobby-button accent" disabled={busy}
                onClick={() => { setRiver(undefined); void send({ command: 'plaza-game', table, operation: 'start' }) }}>{t('再来一场')}</button>}
            </div>
          </div>
          {featuredCard && <div className="four-symbol-drawn">
            <Tile key={featuredCard.id} card={featuredCard} />
            <span>{state.draw ? t('摸到') : t('{player} 打出', { player: memberName(exposed!.seat) })}</span>
          </div>}
        </div>
        {!spectator && renderHand(view.seat)}
      </div>
      <footer className="four-symbol-footer">
      {examined && river && <div className="four-symbol-history"><strong>{t('{player} 的第 {slot} 格展示区', {
        player: memberName(river.seat), slot: river.slot + 1,
      })}</strong><button className="lobby-button quiet" onClick={() => setRiver(undefined)}>{t('关闭')}</button>
        <div>{examined.map(item => <Tile key={item.card.id} card={item.card} />)}</div></div>}
      {state && score && active && <div className="four-symbol-summary">
        <strong>{t('手牌价值 {score} / {threshold}', { score: number(score.value), threshold: number(view.rules.threshold) })}</strong>
        {score.legal && score.value < view.rules.threshold && <p>{t('已成胡牌型，价值不足。')}</p>}
        {state.claims.map(option => {
          const lost = score.hands.filter(hand => !option.score.hands.some(after => after.name === hand.name)).map(hand => t(hand.name))
          if (score.clean) lost.unshift(t('门清'))
          return <p key={option.slot}>{t('第 {slot} 格 · 抢后 {score} 分', { slot: option.slot + 1, score: number(option.score.value) })}
            {' · '}{option.score.legal && option.score.value >= view.rules.threshold && view.rules.claimWin
              ? t('可胡牌') : option.score.legal && option.score.value < view.rules.threshold
                ? t('距门槛还差 {score}', { score: number(view.rules.threshold - option.score.value) })
                : t(option.score.legal ? '牌型已成' : '牌型未成')}
            {!!lost.length && ' · ' + t('失去 {hands}', { hands: lost.join('、') })}</p>
        })}
        <ScoreBreakdown score={state.handScore ?? score} />
      </div>}
      </footer>
    </div>
  </section>, document.body)
}
