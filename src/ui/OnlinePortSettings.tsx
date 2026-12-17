import { useEffect, useState, type FormEvent } from 'react'
import { requestOnlinePublisher } from './requestOnlinePublisher'

type OnlinePort = { configuredPort: number; port: number; overridden: boolean }

export function OnlinePortSettings({ busy, running }: { busy: boolean; running: boolean }) {
  const [settings, setSettings] = useState<OnlinePort>()
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void requestOnlinePublisher<OnlinePort>({ command: 'server-port' }).then(data => {
      if (active) { setSettings(data); setInput(String(data.configuredPort)) }
    }, failure => { if (active) setError(failure instanceof Error ? failure.message : '无法读取联机服端口。') })
    return () => { active = false }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || saving || running) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const data = await requestOnlinePublisher<OnlinePort>({ command: 'save-server-port', port: Number(input) })
      setSettings(data)
      setInput(String(data.configuredPort))
      setNotice('已保存，下次启动联机服时生效。')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法保存联机服端口。')
    } finally { setSaving(false) }
  }

  return <section className="lobby-panel settings-panel" aria-label="私服端口">
    <h2>私服端口</h2>
    <p className="page-note">联机服默认使用 5180。如果用命名隧道，Cloudflare 的 Service URL 要指向这里设定的端口。</p>
    {settings && <form className="deck-buttons" onSubmit={event => void save(event)}>
      <label>联机服本机端口<input type="number" min={1} max={65535} step={1} required value={input}
        disabled={running || busy || saving} onChange={event => setInput(event.currentTarget.value)} /></label>
      <button className="lobby-button" type="submit"
        disabled={running || busy || saving || Number(input) === settings.configuredPort}>保存端口</button>
    </form>}
    {settings && <p className="page-note">当前 Cloudflare Service URL <code>http://127.0.0.1:{settings.port}</code></p>}
    {running && <small>停止联机服后可修改端口。</small>}
    {settings?.overridden && <p>当前环境变量 PORT 指定端口 {settings.port}，优先于这里的设置。</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="profile-error">{error}</p>}
  </section>
}
