import { t } from './language'
import { useState } from 'react'
import { logEvents, logGroups, logKindList, normalizeHiddenLogTypes, type LogKind } from './battleLog'

export function LogSettings({ hidden, onSave }: { hidden: LogKind[]; onSave: (types: LogKind[]) => void | Promise<void> }) {
  const [draft, setDraft] = useState<LogKind[]>()
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const current = draft ?? hidden
  const disabled = new Set(current)
  const changed = current.length !== hidden.length || hidden.some(kind => !disabled.has(kind))
  function change(types: LogKind[]) {
    setDraft(types)
    setStatus('')
    setError('')
  }
  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave(normalizeHiddenLogTypes(current))
      setDraft(undefined)
      setStatus('日志显示设置已保存。')
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存日志显示设置。') }
    finally { setSaving(false) }
  }
  return <section className="lobby-panel settings-panel log-settings" aria-label={t("日志显示事件")}>
    <h2>{t("日志显示事件")}</h2>
    <div className="experiment-controls">
      <button className="lobby-button quiet" onClick={() => change([])} disabled={saving || !current.length}>{t("显示全部事件")}</button>
      <button className="lobby-button quiet" onClick={() => change(logKindList)} disabled={saving || current.length === logKindList.length}>{t("隐藏全部事件")}</button>
      <button className="lobby-button accent" disabled={saving || !changed} onClick={() => void save()}>{t('保存日志设置')}</button>
    </div>
    {status && <p role="status">{t(status)}</p>}
    {error && <p role="alert">{t(error)}</p>}
    {Object.entries(logGroups).map(([group, name]) => {
      const members = logKindList.filter(type => logEvents[type][1] === group)
      const visible = members.filter(type => !disabled.has(type)).length
      return <details key={group}>
        <summary>{t(name)} · {visible}/{members.length}</summary>
        <div className="log-settings-types">
          {members.map(type => <label key={type}><input type="checkbox" disabled={saving} checked={!disabled.has(type)}
            onChange={event => change(event.target.checked ? current.filter(item => item !== type) : [...current, type])} />
            {t(logEvents[type][0])}</label>)}
        </div>
      </details>
    })}
  </section>
}
