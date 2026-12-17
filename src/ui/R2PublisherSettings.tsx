import { useEffect, useState, type FormEvent } from 'react'
import { requestOnlinePublisher } from './requestOnlinePublisher'

type Settings = {
  enabled: boolean
  gameOrigin: string
  additionalGameOrigins: string[]
  downloadOrigin: string
  endpoint: string
  bucket: string
  hasCredentials: boolean
}
const defaults: Settings = { enabled: false, gameOrigin: '', additionalGameOrigins: [], downloadOrigin: '', endpoint: '', bucket: '', hasCredentials: false }
const fields = [
  ['gameOrigin', '游戏公网地址', 'https://game.example.com:45180'],
  ['downloadOrigin', '公开下载地址', 'https://downloads.example.com'],
  ['endpoint', 'R2 上传地址（S3 API 端点）', 'https://<ACCOUNT_ID>.r2.cloudflarestorage.com'],
  ['bucket', 'R2 桶名', 'tsod-downloads'],
] as const

export type R2MediaSync = { phase: 'uploading' | 'ready' | 'error'; uploaded?: number; unchanged?: number; error?: string }

export function R2PublisherSettings({ busy, active, syncStatus, onSync }: {
  busy: boolean; active?: boolean; syncStatus?: R2MediaSync; onSync?: (status: R2MediaSync) => void
}) {
  const [settings, setSettings] = useState(defaults)
  const [otherOrigins, setOtherOrigins] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void requestOnlinePublisher<Partial<Settings>>({ command: 'r2-settings' }).then(
      data => {
        if (!active) return
        setSettings({ ...defaults, ...data })
        setOtherOrigins(data.additionalGameOrigins?.join(', ') ?? '')
        setLoaded(true)
      },
      failure => { if (active) setError(failure instanceof Error ? failure.message : '无法读取 R2 设置。') })
    return () => { active = false }
  }, [])

  async function save(enabled: boolean) {
    if (!loaded || saving || busy) return
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const additionalGameOrigins = otherOrigins.split(',').map(origin => origin.trim()).filter(Boolean)
      const data = await requestOnlinePublisher<Partial<Settings>>({
        command: 'save-r2-settings', settings: { ...settings, additionalGameOrigins, enabled, accessKey, secretKey },
      })
      setSettings({ ...defaults, ...data })
      setOtherOrigins(data.additionalGameOrigins?.join(', ') ?? '')
      setAccessKey('')
      setSecretKey('')
      setMessage(enabled ? '已保存。需要上传素材时，点击「同步已发布素材到 R2」。' : '已关闭后续 R2 上传。')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法保存 R2 设置。')
    } finally { setSaving(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(true)
  }

  async function sync() {
    setError('')
    setMessage('')
    onSync?.({ phase: 'uploading' })
    try { onSync?.(await requestOnlinePublisher<R2MediaSync>({ command: 'sync-r2-media' })) }
    catch (failure) { onSync?.({ phase: 'error', error: failure instanceof Error ? failure.message : String(failure) }) }
  }

  return <section className="lobby-panel settings-panel" aria-label="R2 更新上传">
    <h2>R2 更新上传</h2>
    <p className="page-note">素材同步单独运行。新增或变更的素材会先由联机服提供，同步后可从 R2 下载。</p>
    <p>{!loaded ? error ? 'R2 设置未读取，请刷新本地端重试。' : '正在读取 R2 设置…' : settings.enabled ? '已启用 R2 上传' : '尚未启用 R2 上传'}</p>
    <form onSubmit={submit}>
      <fieldset className="online-deck-tools" disabled={!loaded || saving || busy}>
        {fields.map(([key, label, placeholder]) => <label className="r2-input" key={key}>{label}
          <input required type={key === 'bucket' ? 'text' : 'url'} value={settings[key]} placeholder={placeholder}
            spellCheck={false} onChange={event => setSettings({ ...settings, [key]: event.currentTarget.value })} />
        </label>)}
        <label className="r2-input">其他游戏公网地址（可选，逗号分隔）
          <input type="text" value={otherOrigins} spellCheck={false}
            onChange={event => setOtherOrigins(event.currentTarget.value)} />
        </label>
        <label className="r2-input">Access Key ID<input type="password" autoComplete="new-password" value={accessKey} required={!settings.hasCredentials}
          onChange={event => setAccessKey(event.currentTarget.value)} /></label>
        <label className="r2-input">Secret Access Key<input type="password" autoComplete="new-password" value={secretKey} required={!settings.hasCredentials}
          onChange={event => setSecretKey(event.currentTarget.value)} /></label>
        <small>{settings.hasCredentials ? '已保存上传凭据。两栏留空会沿用凭据，换桶时请重新填写。' : '凭据由当前 Windows 账户加密保存。'}</small>
        <div className="deck-buttons">
          <button type="submit" className="lobby-button accent">{saving ? '正在保存…' : settings.enabled ? '保存 R2 设置' : '保存并启用 R2 上传'}</button>
          {settings.enabled && <button type="button" className="lobby-button quiet" onClick={() => void save(false)}>关闭 R2 上传</button>}
        </div>
      </fieldset>
    </form>
    <button type="button" className="lobby-button" onClick={() => void sync()}
      disabled={!active || !settings.enabled || busy || saving || syncStatus?.phase === 'uploading'}>同步已发布素材到 R2</button>
    {syncStatus?.phase === 'uploading' && <p role="status">正在同步素材…</p>}
    {syncStatus?.phase === 'ready' && <p role="status">已上传 {syncStatus.uploaded ?? 0} 项，已跳过 {syncStatus.unchanged ?? 0} 项。</p>}
    {syncStatus?.phase === 'error' && <p className="profile-error" role="alert">{syncStatus.error}</p>}
    {message && <p role="status">{message}</p>}
    {error && <p className="profile-error" role="alert">{error}</p>}
  </section>
}
