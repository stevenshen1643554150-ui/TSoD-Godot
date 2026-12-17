import { t } from "./language"
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'
import { formalMissions, maxMissionReward, missionById, missionPeriods, missionProgress, missionReward, readMissionRewards,
  replacementOptions, validMissionRewards, writeMissionRewards, type MissionRewards, type MissionState } from '../data/missions'
import { readSharedReleaseSettings, saveSharedReleaseSettings } from './sharedReleaseSettings'

export function useMissionClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function tick() {
      const time = Date.now()
      setNow(time)
      clearTimeout(timer)
      timer = setTimeout(tick, missionPeriods(time).nextDay - time)
    }
    tick()
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

function missionName(id: string | null) {
  const mission = id ? missionById.get(id) : undefined
  if (!mission?.test) return t(mission?.name ?? '待开放')
  return t(mission.kind === 'daily' ? '每日测试任务 {letter}' : '每周测试任务 {letter}', { letter: mission.id.slice(-1) })
}

export function LobbyMissionAccess(props: ComponentProps<typeof LobbyMissions>) {
  const dialog = useRef<HTMLDialogElement>(null)
  const daily = props.missions.daily ? missionById.get(props.missions.daily) : undefined
  const dailyProgress = daily && !daily.test ? Math.min(daily.target, missionProgress(props.missions, daily)) : undefined
  return <>
    <LobbyMissions {...props} />
    <div className="lobby-mobile-shortcuts">
      <button type="button" className="lobby-button lobby-task-shortcut" aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>
        <strong>{t('当前任务')}</strong>
        {daily && !daily.test && dailyProgress !== undefined && <span className="lobby-task-preview">
          <span>{missionName(daily.id)}</span>
          <span>{dailyProgress >= daily.target ? t('已完成') : `${dailyProgress} / ${daily.target}`}</span>
        </span>}
      </button>
      <button type="button" className="lobby-button lobby-arcade-shortcut" onClick={props.openArcade}>
        <span className="lobby-shortcut-icon" aria-hidden="true">🎮</span> <strong>{t('小游戏')}</strong>
      </button>
    </div>
    <dialog ref={dialog} className="lobby-missions-dialog" aria-label={t('当前任务')}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <button type="button" className="lobby-button quiet" onClick={() => dialog.current?.close()}>{t('关闭')}</button>
      <LobbyMissions {...props} openArcade={() => { dialog.current?.close(); props.openArcade() }} />
    </dialog>
  </>
}

function LobbyMissions({ missions, rewards, replace, openArcade }: {
  missions: MissionState; rewards?: MissionRewards; replace: (id: string) => Promise<void>; openArcade: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const titleId = useId()
  const slots = [{ label: t('每日任务'), id: missions.daily },
    ...missions.weekly.map((id, index) => ({ label: t('每周任务 {number}', { number: index + 1 }), id }))]

  async function replaceTask(id: string | null) {
    if (!id || pending) return
    setPending(true)
    setError('')
    try { await replace(id) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '替换失败。') }
    finally { setPending(false) }
  }

  return <aside className="lobby-panel lobby-missions" aria-labelledby={titleId}>
    <h2 id={titleId}>{t("当前任务")}</h2>
    <p className="muted mission-timing">{t("北京时间 00:00 刷新")}<br />{t("每周一更新每周任务")}</p>
    <div className="lobby-mission-grid">
      {slots.map(({ id, label }) => {
        const mission = id ? missionById.get(id) : undefined
        const goal = mission && !mission.test ? mission.target : undefined
        const progress = mission ? missionProgress(missions, mission) : 0
        return <div key={label} className="lobby-mission">
          <div>
            <small className="mission-kind">{label}{mission && goal !== undefined &&
              <span className="mission-payout"> · {missionReward(mission, rewards)} {t('金币')}</span>}</small>
            <strong title={missionName(id)}>{missionName(id)}</strong>
            {goal !== undefined && <progress className="lobby-mission-meter" aria-hidden="true" max={goal} value={Math.min(progress, goal)} />}
            <small className="mission-progress" aria-hidden={goal === undefined ? true : undefined}>
              {goal === undefined ? '\u00a0' : progress >= goal ? t('已完成') : progress + ' / ' + goal}
            </small>
          </div>
          <button type="button" className="lobby-button quiet" aria-label={t('替换') + label}
            disabled={pending || !replacementOptions(missions, id).length} onClick={() => { void replaceTask(id) }}>{t("替换")}</button>
        </div>
      })}
    </div>
    <p className="muted mission-timing" role="status">{missions.replaced ? t('今日替换次数已用完') : t('今天可替换 1 项任务')}</p>
    <p className="profile-error" role="alert">{t(error)}</p>
    <button type="button" className="lobby-button arcade-entry" data-click-sound="menu" onClick={openArcade}>
      <span aria-hidden="true">🎮</span> {t("小游戏")} <span aria-hidden="true">›</span>
    </button>
  </aside>
}

function MissionRewardEditor() {
  const [rewards, setRewards] = useState<MissionRewards>(() => readMissionRewards() ?? {})
  const [status, setStatus] = useState('')
  useEffect(() => {
    let active = true
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (active && saved && settings.missionRewards) setRewards(settings.missionRewards)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  return <details>
    <summary>{t("任务金币奖励")}</summary>
    <form className="mission-rewards-form" onSubmit={async event => {
      event.preventDefault()
      try {
        await saveSharedReleaseSettings({ missionRewards: rewards })
        writeMissionRewards(rewards)
        setStatus('已保存。联机奖励在更新联机服后生效。')
      } catch (error) {
        setStatus(error instanceof Error ? error.message : '无法保存任务奖励。')
      }
    }}>
      {(['daily', 'weekly'] as const).map(kind => <fieldset key={kind}>
        <legend>{kind === 'daily' ? t("每日任务") : t("每周任务")}</legend>
        {formalMissions.filter(mission => mission.kind === kind).map(mission => {
          const value = missionReward(mission, rewards)
          return <label key={mission.id}>{t(mission.name)}
            <input type="number" value={Number.isNaN(value) ? '' : value} required min={0} max={maxMissionReward} step={1}
              onChange={event => {
                const gold = event.currentTarget.valueAsNumber
                setStatus('')
                setRewards(current => ({ ...current, [mission.id]: gold }))
              }} />
          </label>
        })}
      </fieldset>)}
      <button className="lobby-button accent" disabled={!validMissionRewards(rewards)}>{t("保存任务金币奖励")}</button>
      {status && <p role="status">{t(status)}</p>}
    </form>
  </details>
}

export function MissionTester({ missions, grant, remove }: {
  missions: MissionState; grant: (id: string) => Promise<void>; remove: (id: string) => Promise<void>
}) {
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const active = [missions.daily, ...missions.weekly].filter((id): id is string => id !== null)
  const choices = [...missionById.values()].filter(item => !active.includes(item.id) &&
    (item.kind === 'daily' ? !missions.daily : missions.weekly.includes(null)))
  const choice = choices.find(item => item.id === selected)?.id ?? ''
  async function change(action: () => Promise<void>) {
    setPending(true)
    setMessage('')
    try { await action() }
    catch (failure) { setMessage(failure instanceof Error ? failure.message : '任务修改失败。') }
    finally { setPending(false) }
  }
  return <section className="lobby-panel dev-panel mission-tester" aria-labelledby="mission-tester-title">
    <h2 id="mission-tester-title">{t("任务测试")}</h2>
    <p className="muted">{t("可以管理正式任务和只用于界面测试的占位任务。占位任务不发放奖励。")}</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (choice && !pending) void change(() => grant(choice))
    }}>
      <label>{t("选择测试任务")}<select value={choice} onChange={event => setSelected(event.target.value)}>
        <option value="">{t("选择任务")}</option>
        {choices.map(item => <option key={item.id} value={item.id}>{missionName(item.id)}</option>)}
      </select></label>
      <button className="lobby-button" disabled={!choice || pending}>{t("获得任务")}</button>
    </form>
    {active.length ? <ul>{active.map(id => <li key={id}><span>{missionName(id)}</span>
      <button type="button" className="lobby-button quiet" disabled={pending}
        aria-label={t('删除') + missionName(id)} onClick={() => { void change(() => remove(id)) }}>{t("删除")}</button>
    </li>)}</ul> : <p className="muted">{t("当前没有测试任务")}</p>}
    <p className="profile-error" role="alert">{t(message)}</p>
    <MissionRewardEditor />
  </section>
}
