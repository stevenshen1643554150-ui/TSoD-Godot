import { t } from "./language"
import { useEffect, useState } from 'react'
import { readTurnTimes, validSeconds, writeTurnTimes } from './turnClock'
import { readSharedReleaseSettings, saveSharedReleaseSettings } from './sharedReleaseSettings'

const fields = { first: '第 1 回合', early: '第 2–4 回合', later: '第 5 回合起' } as const

export function TurnTimerSettings() {
  const [times, setTimes] = useState(readTurnTimes)
  const [message, setMessage] = useState('')
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(times).map(([phase, value]) => [phase, String(value)])))
  useEffect(() => {
    let active = true
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (!active || !saved) return
      setTimes(settings.times)
      setValues(Object.fromEntries(Object.entries(settings.times).map(([phase, value]) => [phase, String(value)])))
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  return <section className="lobby-panel settings-panel" aria-label={t("回合时间")}>
    <h2>{t("回合时间")}</h2>
    <p className="page-note">保存后应用于新开的本地对局。点击「更新联机服」后，新的联机对局也使用这组时限。</p>
    <form className="experiment-controls" onSubmit={async event => {
      event.preventDefault()
      const next = { first: Number(values.first), early: Number(values.early), later: Number(values.later) }
      if (!Object.values(next).every(validSeconds)) { setMessage('请输入 1–600 的整数秒数。'); return }
      try {
        await saveSharedReleaseSettings({ times: next })
        writeTurnTimes(next)
        setTimes(next)
        setMessage('回合时间已保存。')
      } catch { setMessage('无法保存回合时间。') }
    }}>
      {Object.entries(fields).map(([phase, label]) => <label key={phase}>{label}（秒）
        <input type="number" min={1} max={600} step={1} required value={values[phase]}
          onChange={event => { setValues({ ...values, [phase]: event.target.value }); setMessage('') }} />
      </label>)}
      <button className="lobby-button quiet" disabled={Object.keys(times).every(phase => Number(values[phase]) === times[phase as keyof typeof times])}
        type="submit">保存回合时间</button>
    </form>
    {message && <p role="status">{message}</p>}
  </section>
}
