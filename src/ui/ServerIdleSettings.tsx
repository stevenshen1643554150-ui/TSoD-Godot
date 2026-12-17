import { useEffect, useState, type FormEvent } from 'react'
import { requestOnlinePublisher } from './OnlinePublisher'

type IdleSettings = { timeoutSeconds: number; warningSeconds: number }
type SettingsResponse = { settings: IdleSettings }
const message = (error: unknown) => error instanceof Error ? error.message : '无法访问联机服闲置设置。'

export function ServerIdleSettings() {
  const [timeout, setTimeoutText] = useState('')
  const [warning, setWarning] = useState('')
  const [saved, setSaved] = useState<IdleSettings>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  function loadFields(settings: IdleSettings) {
    setSaved(settings)
    setTimeoutText(String(settings.timeoutSeconds))
    setWarning(String(settings.warningSeconds))
  }
  useEffect(() => {
    let mounted = true
    void requestOnlinePublisher<SettingsResponse>({ command: 'server-idle' }).then(({ settings }) => {
      if (mounted) loadFields(settings)
    }).catch(error => { if (mounted) setError(message(error)) })
    return () => { mounted = false }
  }, [])
  const timeoutSeconds = Number(timeout)
  const warningSeconds = Number(warning)
  const exceeds = warning.trim() !== '' && timeout.trim() !== '' && warningSeconds > timeoutSeconds
  const invalid = !timeout.trim() || !warning.trim() || !Number.isSafeInteger(timeoutSeconds * 1000) ||
    !Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1 || !Number.isSafeInteger(warningSeconds) || warningSeconds < 0 || exceeds
  const changed = saved && (timeoutSeconds !== saved.timeoutSeconds || warningSeconds !== saved.warningSeconds)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (invalid || saving || !changed) return
    setSaving(true)
    setError('')
    try {
      const { settings } = await requestOnlinePublisher<SettingsResponse>({
        command: 'save-server-idle', settings: { timeoutSeconds, warningSeconds },
      })
      loadFields(settings)
      setStatus('闲置退登设置已保存。')
    } catch (error) { setError(message(error)) }
    finally { setSaving(false) }
  }

  return <section className="lobby-panel settings-panel" aria-label="联机闲置退登">
    <h2>联机闲置退登</h2>
    <form className="online-idle-fields" onSubmit={save} noValidate>
      <label>闲置退登时长（秒）
        <input type="number" min="1" step="1" value={timeout} disabled={!saved || saving}
          onChange={event => { setTimeoutText(event.currentTarget.value); setStatus('') }} />
      </label>
      <label>提前提醒（秒）
        <input type="number" min="0" max={timeoutSeconds || undefined} step="1" value={warning} disabled={!saved || saving}
          aria-invalid={exceeds || undefined} onChange={event => { setWarning(event.currentTarget.value); setStatus('') }} />
      </label>
      <button type="submit" className="lobby-button accent" disabled={!changed || invalid || saving}>保存闲置设置</button>
    </form>
    <p className="page-note">提前提醒填 0 可关闭倒计时。对局和观战期间暂停闲置计时。</p>
    {exceeds && <p className="profile-error" role="alert">提醒时间不能超过闲置退登时长。</p>}
    {error && <p className="profile-error" role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </section>
}
