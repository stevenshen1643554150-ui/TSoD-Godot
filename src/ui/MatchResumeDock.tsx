import { t } from "./language"
import { useLayoutEffect, useState } from 'react'
import { queueModeName, type ActiveOnlineMatch, type ActiveOnlineQueue, type ActivePlazaGame, type OnlineCountdown, type RoomTicket } from '../data/onlineProtocol'
import { plazaTableGameNames } from '../data/plazaLayout'
import type { TeamLobbyView } from '../data/onlineTeam'
import { onlineModeEntries } from './OnlineModeEntry'

function LobbyMatchCountdown({ deadline, serverTime }: OnlineCountdown) {
  const remaining = deadline - serverTime
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil(remaining / 1000)))
  useLayoutEffect(() => {
    const start = performance.now()
    const tick = () => setSeconds(Math.max(0, Math.ceil((remaining - (performance.now() - start)) / 1000)))
    tick()
    const timer = window.setInterval(tick, 200)
    return () => window.clearInterval(timer)
  }, [remaining, serverTime])
  return <span className="online-match-countdown" role="timer" aria-label={t("回合剩余时间")}>
    {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
  </span>
}

function LobbyQueueElapsed({ joinedAt, serverTime, compact }: Pick<ActiveOnlineQueue, 'joinedAt' | 'serverTime'> & { compact: boolean }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.floor((serverTime - joinedAt) / 1000)))
  useLayoutEffect(() => {
    const received = performance.now()
    const tick = () => setSeconds(Math.max(0, Math.floor((serverTime - joinedAt + performance.now() - received) / 1000)))
    tick()
    const timer = window.setInterval(tick, 200)
    return () => window.clearInterval(timer)
  }, [joinedAt, serverTime])
  return <span className="online-match-countdown" role="timer" aria-label={t('已等待 {seconds} 秒', { seconds })}>
    {t(compact ? '{seconds} 秒' : '已等待 {seconds} 秒', { seconds })}
  </span>
}

export function MatchResumeDock({ activeMatch, waitingQueue, matchCollapsed, onToggle, surrendering, onReturn, onSurrender,
  queuePending, error, onCancelQueue, localChallenge, teamQueue }: {
  activeMatch?: ActiveOnlineMatch; waitingQueue?: ActiveOnlineQueue
  teamQueue?: Pick<ActiveOnlineQueue, 'joinedAt' | 'serverTime'> & { label: string; resume?: () => void }
  matchCollapsed: boolean; onToggle: () => void
  surrendering?: boolean; onReturn?: (room: RoomTicket) => void; onSurrender?: (room: RoomTicket) => void
  queuePending?: boolean; error?: string; onCancelQueue?: () => void
  localChallenge?: { title: string; resume: () => void; discard: () => void }
}) {
  const turnLabel = activeMatch?.mode === 'arena' && activeMatch.turn === 'opening' ? '禁选／起手阶段'
    : activeMatch?.turn === 'your-turn' ? '你的回合' : activeMatch?.turn === 'opponent-turn' ? '对手的回合'
    : activeMatch?.turn === 'opening' ? '起手阶段' : '同步回合中'
  const countdown = activeMatch?.turn === 'your-turn' ? activeMatch.countdown : undefined
  const queue = teamQueue ?? waitingQueue
  return <div className="online-resume-corner" data-team-queue={!!teamQueue || undefined}>
    {(activeMatch || queue) && <section className="lobby-panel online-match-dock"
      aria-label={queue ? t('正在排队') : t('进行中的对局')} data-queue={!!queue || undefined}
      data-live-match={activeMatch && !queue ? true : undefined}
      data-collapsed={matchCollapsed} data-your-turn={activeMatch?.turn === 'your-turn'}>
      <button type="button" className="online-match-toggle" aria-expanded={!matchCollapsed}
        aria-label={matchCollapsed ? queue ? t('展开排队窗口') : t('展开进行中的对局，{turn}{choice}', {
          turn: t(turnLabel), choice: activeMatch?.awaitingChoice ? t('，等待你选择') : '',
        }) : undefined}
        aria-controls="online-match-actions" onClick={onToggle}>
        {!matchCollapsed && (queue ? <>
          <strong>{t('正在排队')}</strong>
          <span>{teamQueue?.label ?? (waitingQueue && t(queueModeName[waitingQueue.mode]))}</span>
        </> : <span className="online-match-heading">
          <strong>{t('进行中的对局')}</strong>
          <span className="online-match-status">{t(turnLabel)}</span>
          {activeMatch?.awaitingChoice && <span>{t('等待你选择')}</span>}
        </span>)}
        {queue ? <LobbyQueueElapsed {...queue} compact={matchCollapsed} /> : countdown && <LobbyMatchCountdown {...countdown} />}
        {matchCollapsed ? (!countdown && !queue && <span className="online-match-expand-icon" aria-hidden="true" />) : <>
          <span className="online-match-collapse-mark" aria-hidden="true">{queue ? '▾' : '▴'}</span>
          <span className="online-match-toggle-label">{t("最小化")}</span>
        </>}
      </button>
      <div className="online-match-actions online-actions" id="online-match-actions" hidden={matchCollapsed}>
        {queue ? <>{teamQueue?.resume && <button className="lobby-button accent" onClick={teamQueue.resume}>{t('返回 2v2 房间')}</button>}
          <button className="lobby-button online-match-surrender" disabled={queuePending}
            onClick={() => onCancelQueue?.()}>{queuePending ? t('正在结束…') : t(teamQueue ? '取消排队' : '结束')}</button></> : activeMatch && <>
          <button className="lobby-button accent" disabled={surrendering} onClick={() => onReturn?.(activeMatch.ticket)}>{t("回到对局")}</button>
          <button className="lobby-button online-match-surrender" disabled={surrendering}
            onClick={() => onSurrender?.(activeMatch.ticket)}>{surrendering ? t('正在投降…') : t('投降')}</button>
        </>}
        {error && <p className="online-error" role="alert">{error}</p>}
      </div>
    </section>}
    {localChallenge && <section className="lobby-panel online-match-dock" aria-label={t('进行中的挑战')} data-collapsed="false">
      <div className="online-match-toggle"><strong>{t('进行中的挑战')}</strong><span>{t(localChallenge.title)}</span></div>
      <div className="online-match-actions online-actions">
        <button type="button" className="lobby-button accent" onClick={localChallenge.resume}>{t('回到对局')}</button>
        <button type="button" className="lobby-button online-match-surrender" onClick={localChallenge.discard}>{t('退出挑战')}</button>
      </div>
    </section>}
  </div>
}

export function PlazaGameResumeDock({ game, resume }: { game: ActivePlazaGame; resume: () => void }) {
  const name = t(plazaTableGameNames[game.game ?? 'four-symbols'])
  return <div className="online-resume-corner">
    <section className="lobby-panel online-match-dock" aria-label={name} data-collapsed="false">
      <div className="online-match-toggle">
        <strong>{name}</strong>
        <span className={game.yourTurn ? 'online-match-your-turn' : undefined}>
          {t(game.finished ? '已结束' : game.yourTurn ? '等待你选择' : '进行中的对局')}
        </span>
      </div>
      <div className="online-match-actions online-actions">
        <button type="button" className="lobby-button accent" onClick={resume}>{t(game.finished ? '查看结果' : '回到对局')}</button>
      </div>
    </section>
  </div>
}

export function TeamResumeDock({ room, party, resume }: {
  room?: string; party?: TeamLobbyView['party']; resume: () => void
}) {
  const title = room ? '进行中的 2v2 对局' : '2v2 房间'
  return <div className="online-resume-corner">
    <section className="lobby-panel online-match-dock" aria-label={t(title)} data-collapsed="false">
      <div className="online-match-toggle">
        <strong>{t(title)}</strong>
        {party && <span>{t(onlineModeEntries[party.mode][0])} · {party.members.length}/2</span>}
      </div>
      <div className="online-match-actions online-actions">
        <button type="button" className="lobby-button accent" onClick={resume}>{t(room ? '回到对局' : '返回 2v2 房间')}</button>
      </div>
    </section>
  </div>
}

export function TeamQueueDock({ party, serverTime, cancel, pending, resume }: {
  party: NonNullable<TeamLobbyView['party']>; serverTime: number; cancel: () => void; pending: boolean; resume?: () => void
}) {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 560px)').matches)
  if (party.joinedAt === undefined) return null
  return <MatchResumeDock teamQueue={{ label: t(onlineModeEntries[party.mode][0]) + ' · 2v2',
    serverTime, joinedAt: party.joinedAt, resume }} matchCollapsed={collapsed}
    onToggle={() => setCollapsed(!collapsed)} onCancelQueue={cancel} queuePending={pending} />
}
