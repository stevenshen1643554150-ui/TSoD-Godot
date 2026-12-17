import { t } from "./language"
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { replayAnimation, replayState, type MatchReplay } from '../data/matchReplay'
import { battleCatalog } from '../data/collection'
import { Battle } from './App'
import { LocalTeamBattle } from './LocalTeamBattle'
import { describeLogEvent, logEvents, defaultHiddenLogTypes, type LogKind } from './battleLog'
import { controlledSide } from '../engine/model'
import type { AnimationSpeed } from '../data/animationSpeed'

const stageNames = { numeric: '数值处理', when: '发生时', resolve: '结算', after: '发生后', post: '事后处理' }
const traceNames = { stage: '进入', paused: '暂停', resumed: '恢复', resolved: '完成', skipped: '取消', value: '调整数值' }
const observers = { p1: 'ai', p2: 'ai' } as const
const teamObservers = { ...observers, p3: 'ai', p4: 'ai' } as const

export function ReplayPlayer({ replay, speed, close, headerControls, hiddenLogTypes = defaultHiddenLogTypes }: {
  replay: MatchReplay; speed: AnimationSpeed; close: () => void; headerControls?: ReactNode; hiddenLogTypes?: LogKind[]
}) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [animate, setAnimate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [details, setDetails] = useState(false)
  const last = replay.frames.length - 1
  const current = replay.frames[index]
  const game = useMemo(() => replayState(replay, index), [replay, index])
  const controllerSeat = replay.audience === 'public' ? undefined : replay.audience
  const viewer = controllerSeat && controlledSide(game, controllerSeat)
  const steps = useMemo(() => animate ? replayAnimation(replay, index, battleCatalog) : undefined, [animate, index, replay])
  const animationBase = useMemo(() => steps?.length ? replayState(replay, index - 1) : undefined, [index, replay, steps])
  const events = useMemo(() => new Map(replay.history.map(event => [event.id, event])), [replay])
  const previousTrace = replay.frames[index - 1]?.trace ?? 0
  useEffect(() => {
    if (!playing || busy || index >= last) return
    const timer = window.setTimeout(() => {
      setAnimate(true)
      setIndex(value => value + 1)
    }, 550)
    return () => window.clearTimeout(timer)
  }, [busy, index, last, playing])
  const controls = <button className="lobby-button quiet" disabled={busy}
    onClick={() => { setPlaying(false); setDetails(true) }}>{t("本步事件")}</button>
  return <div className="replay-player">
    <div className="replay-transport" aria-label={t("回放控制")}>
      <button className="lobby-button quiet" onClick={() => { setPlaying(false); setAnimate(false); setIndex(Math.max(0, index - 1)) }} disabled={index === 0}>{t("上一步")}</button>
      <button className="lobby-button accent" onClick={() => {
        if (playing && index < last) setPlaying(false)
        else {
          if (index === last) { setAnimate(false); setIndex(0) }
          setPlaying(true)
        }
      }}>{playing && index < last ? t('暂停') : t('播放')}</button>
      <button className="lobby-button quiet" onClick={() => { setPlaying(false); setAnimate(true); setIndex(Math.min(last, index + 1)) }}
        disabled={busy || index === last}>{t("下一步")}</button>
      <input aria-label={t("回放进度")} type="range" min="0" max={last} value={index} onChange={event => {
        setPlaying(false)
        setAnimate(false)
        setIndex(Number(event.target.value))
      }} />
      <span>{t('第 {step} / {total} 步', { step: index, total: last })}</span>
    </div>
    {game.teamBattle ? <LocalTeamBattle catalog={battleCatalog} speed={speed} onExit={close} hiddenLogTypes={hiddenLogTypes}
      remote={{ replay:true, sending:false, send:() => {}, onPlaybackChange:setBusy, view:{
        game, seat:viewer ?? 'p1', mode:'casual', revision:index + 1, introUntil:0, serverTime:0,
        controllers:teamObservers, names:{ p1:replay.names.p1, p2:replay.names.p2, p3:replay.names.p3, p4:replay.names.p4 },
        skins:{ p1:replay.skins.p1, p2:replay.skins.p2, p3:replay.skins.p3, p4:replay.skins.p4 },
        steps:steps ?? [], actions:[], spectator:replay.audience === 'public' ? true : undefined,
      } }} /> : <Battle catalog={battleCatalog} mode="local" seats={observers} skins={replay.skins} newMatch={() => game}
      spectator={{ title: '录像回放', game, controls, replayNames: replay.names,
        viewer: replay.audience === 'public' ? 'p1' : viewer, controllerSeat,
        publicView: replay.audience === 'public', steps, animationBase, onPlaybackChange: setBusy }}
      onExit={close} animationSpeed={speed} hiddenLogTypes={hiddenLogTypes} headerControls={headerControls} />}
    {details && <div className="replay-overlay" onClick={event => { if (event.target === event.currentTarget) setDetails(false) }}>
      <section className="lobby-panel replay-inspector" role="dialog" aria-modal="true" aria-label={t("本步事件")}>
        <header className="panel-heading"><h2>{t('第 {step} 步的事件', { step: index })}</h2>
          <button className="lobby-button quiet" autoFocus onClick={() => setDetails(false)}>{t("关闭")}</button></header>
        {current.action && <p>{t('操作')} {current.action.type}</p>}
        {current.trace === previousTrace && <p>{t("本步没有规则事件。")}</p>}
        <ol>
          {replay.trace.slice(previousTrace, current.trace).map((entry, order) => {
            const event = events.get(entry.eventId)
            const label = event ? logEvents[event.type]?.[0] ?? event.type : '规则事件'
            const outcome = event && describeLogEvent(event, replay.audience === 'public' ? undefined : viewer ?? 'p1',
              replay.names, battleCatalog, !replay.audience)?.text
            return <li key={order}><details>
              <summary>#{entry.eventId} {t(label)} · {t(traceNames[entry.kind])} {t(stageNames[entry.stage])}
                {entry.kind === 'value' && ' · ' + entry.before + ' → ' + entry.after}
                {event?.parentId != null && ' · ' + t('源自 #{event}', { event: event.parentId })}</summary>
              {outcome && <p>{outcome}</p>}
              <pre>{JSON.stringify({ source: event?.sourceId, targets: event?.targets, change: entry,
                originalValue: event?.originalValue, result: event?.result, payload: event?.payload, position: entry.position }, null, 2)}</pre>
            </details></li>
          })}
        </ol>
      </section>
    </div>}
  </div>
}
