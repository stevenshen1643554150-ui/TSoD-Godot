import { t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { parseReplayFile, type MatchReplay } from '../data/matchReplay'
import { battleCatalog } from '../data/collection'
import { useGameConfirm } from './GameConfirm'

const endpoint = '/__local-replays'
type Entry = { id: string; name: string; title?: string; bytes: number; savedAt: number }
type Library = { directory: string; defaultDirectory: string; limit: number; files: Entry[]; freeBytes: number }
class ReplayDisabledError extends Error {}

async function request<T>(suffix = '', payload?: unknown): Promise<T> {
  const response = await fetch(endpoint + suffix, payload === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('录像存储服务不可用，请通过 start.bat 启动本机游戏。')
  const data = await response.json()
  if (response.status === 409) throw new ReplayDisabledError(data.error)
  if (!response.ok) throw new Error(data.error ?? '录像文件访问失败。')
  return data
}

const errorText = (error: unknown) => error instanceof Error ? error.message : '录像操作失败。'
export function diskSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  const scale = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)))
  return (bytes / 1024 ** scale).toFixed(2) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][scale]
}

export function ReplayExport({ create, downloadOnly = false, full = false }: {
  create: () => MatchReplay | Promise<MatchReplay>; downloadOnly?: boolean; full?: boolean
}) {
  const [enabled, setEnabled] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const recording = useRef<MatchReplay | undefined>(undefined)
  useEffect(() => {
    if (downloadOnly) return
    let current = true
    void request<{ enabled: boolean }>('/status').then(
      result => { if (current) setEnabled(result.enabled) },
      () => { if (current) setEnabled(true) },
    )
    return () => { current = false }
  }, [downloadOnly])
  async function exportReplay(operation: 'save' | 'download') {
    setBusy(true)
    setNotice('')
    try {
      const replay = recording.current ??= await create()
      if (operation === 'save') {
        const saved = await request<{ bytes: number }>('', replay)
        setNotice('已保存到回放库 · ' + diskSize(saved.bytes))
        return
      }
      const file = new Blob([JSON.stringify(replay)], { type: 'application/json' })
      const url = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = replay.id + (full ? '-full' : '') + '.tsod-replay.json'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('已下载 · ' + diskSize(file.size))
    } catch (error) {
      if (error instanceof ReplayDisabledError) setEnabled(false)
      else setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  if (!downloadOnly && !enabled) return null
  return <div className="replay-export">
    <div className="deck-buttons">
      {!downloadOnly && <button type="button" className="lobby-button accent" disabled={busy} onClick={() => void exportReplay('save')}>{t("保存录像")}</button>}
      <button type="button" className="lobby-button quiet" disabled={busy} onClick={() => void exportReplay('download')}>
        {t(full ? '下载完整录像' : '下载录像')}
      </button>
    </div>
    <output aria-live="polite">{notice}</output>
  </div>
}

export function FullReplayControls({ approved, available, change, create }: {
  approved: boolean; available: boolean; change: (approved: boolean) => Promise<void>; create: () => Promise<MatchReplay>
}) {
  const { confirm } = useGameConfirm()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function toggle() {
    if (!approved && !await confirm({ title: '同意公开完整录像？',
      description: '双方都同意后，各自可下载并分享带有双方隐藏信息的录像文件。', confirmLabel: '同意公开' })) return
    setPending(true)
    setError('')
    try { await change(!approved) }
    catch (failure) { setError(errorText(failure)) }
    finally { setPending(false) }
  }
  return <section className="replay-export" aria-label={t("完整录像授权")}>
    <button type="button" className="lobby-button quiet" disabled={pending} onClick={() => void toggle()}>
      {t(approved ? '撤回录像授权' : '同意公开完整录像')}
    </button>
    {approved && !available && <p role="status">{t("等待对方同意。")}</p>}
    {available && <ReplayExport full downloadOnly create={create} />}
    {error && <p role="alert">{error}</p>}
  </section>
}

export function ReplayImport({ open }: { open: (replay: MatchReplay) => void }) {
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  return <section className="lobby-panel online-card" aria-labelledby="online-replay-title">
    <h1 id="online-replay-title">{t("回放")}</h1>
    <label>{t("读取录像文件")} <input type="file" accept=".json,application/json" disabled={reading} onChange={async event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (!file) return
      setError('')
      setReading(true)
      try { open(parseReplayFile(await file.text(), battleCatalog)) }
      catch (failure) { setError(errorText(failure)) }
      finally { setReading(false) }
    }} /></label>
    {reading && <p role="status">{t("正在读取录像…")}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

export function ReplayLibrary({ open }: { open: (replay: MatchReplay) => void }) {
  const { confirm } = useGameConfirm()
  const [library, setLibrary] = useState<Library>()
  const [directory, setDirectory] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<string>()
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let current = true
    async function refresh() {
      try {
        const result = await request<Library>()
        if (current) setLibrary(result)
      } catch (error) { if (current) setError(errorText(error)) }
    }
    void refresh()
    const timer = window.setInterval(refresh, 5000)
    return () => { current = false; window.clearInterval(timer) }
  }, [])

  async function changeDirectory(value: string) {
    if (!library) return
    try {
      await request('/settings', { directory: value.trim() })
      setLibrary(await request<Library>())
      setDirectory('')
      setError('')
    } catch (error) { setError(errorText(error)) }
  }
  async function load(id: string) {
    try {
      const replay = await request<MatchReplay>('/' + id)
      if (replay.version !== 1 || !replay.frames?.length || !replay.names || !replay.skins ||
          !Array.isArray(replay.history) || !Array.isArray(replay.trace)) throw new Error('录像文件损坏或版本不受支持。')
      open(replay)
    } catch (error) { setError(errorText(error)) }
  }
  async function remove(entry: Entry) {
    if (!library || deleting) return
    const name = entry.title || '该对局录像'
    if (!await confirm({ title: t('永久删除「{replay}」？', { replay: name }), confirmLabel: '删除录像' })) return
    setDeleting(entry.id)
    setNotice('')
    setError('')
    try {
      await request('/remove', { id: entry.id, directory: library.directory })
      setLibrary(current => current && { ...current, files: current.files.filter(file => file.id !== entry.id) })
      setNotice('已删除「' + name + '」。')
      setLibrary(await request<Library>())
    } catch (error) { setError(errorText(error)) }
    finally { setDeleting(undefined) }
  }
  if (library?.limit === 0) return <section className="lobby-panel replay-library">
    <p>{t("回放功能已关闭。可在开发测试的「回放存储」重新开启。")}</p>
  </section>
  return <section className="lobby-panel replay-library">
    <div className="replay-disk" aria-live="polite">
      <span>{t("录像")} <strong>{library?.files.length ?? 0} / {library?.limit === -1 ? t("不限") : library?.limit ?? '—'}</strong></span>
      <span>{t("磁盘可用")} <strong>{library ? diskSize(library.freeBytes) : '—'}</strong></span>
    </div>
    <details className="replay-folder">
      <summary>{t("录像位置")} <strong>{library?.directory ?? t("读取中")}</strong></summary>
      <form className="deck-buttons" onSubmit={event => { event.preventDefault(); void changeDirectory(directory) }}>
        <label>{t("录像存放目录")} <input value={directory} placeholder={library?.directory} onChange={event => setDirectory(event.target.value)} /></label>
        <button type="submit" className="lobby-button" disabled={!library || !directory.trim()}>{t("使用此目录")}</button>
        <button type="button" className="lobby-button quiet" disabled={!library || library.directory === library.defaultDirectory}
          onClick={() => void changeDirectory('')}>{t("恢复默认路径")}</button>
      </form>
    </details>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {library?.files.length === 0 && <p>{t("还没有录像。对局结算后可保存录像。")}</p>}
    {!!library?.files.length && <ul className="replay-list">
      {library.files.map(entry => <li key={entry.id}>
        <button className="lobby-button replay-play" disabled={deleting === entry.id} onClick={() => void load(entry.id)}
          aria-label={t("播放") + ' · ' + (entry.title || t("对局录像"))}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 2Q3 .6 4.4 1.4l9.2 5.7q1.4.9 0 1.8l-9.2 5.7Q3 15.4 3 14Z"/></svg>
          {t("播放")}
        </button>
        <strong>{entry.title || t("对局录像")}</strong>
        <div className="replay-meta">
          <time dateTime={new Date(entry.savedAt).toISOString()}>{new Date(entry.savedAt).toLocaleString('zh-CN')}</time>
          <span>{diskSize(entry.bytes)}</span>
        </div>
        <button type="button" className="lobby-button quiet" disabled={!!deleting}
          aria-label={t("删除录像") + (entry.title ? ' · ' + entry.title : '')}
          onClick={() => void remove(entry)}>{t(deleting === entry.id ? '删除中…' : '删除')}</button>
      </li>)}
    </ul>}
  </section>
}

export function ReplayLimitSetting() {
  const { confirm } = useGameConfirm()
  const [library, setLibrary] = useState<Library>()
  const [value, setValue] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    void request<Library>().then(result => {
      setLibrary(result)
      setValue(String(result.limit))
    }, error => setNotice(errorText(error)))
  }, [])
  async function save(limit: number) {
    if (!library) return
    if (limit > 0 && limit < library.files.length &&
        !await confirm({ title: t('调低录像存储上限？'),
          description: t('将永久删除最旧的 {count} 份录像。', { count: library.files.length - limit }), confirmLabel: t('调整并删除') })) return
    try {
      await request('/settings', { limit })
      setLibrary(await request<Library>())
      setValue(String(limit))
      setNotice(limit === 0 ? '回放功能已关闭。已有录像会保留。'
        : limit === -1 ? '录像数量已设为不限。' : '录像数量上限已保存。')
    } catch (error) { setNotice(errorText(error)) }
  }
  return <section className="lobby-panel dev-panel">
    <h2>{t("回放存储")}</h2>
    <form className="deck-buttons" onSubmit={event => { event.preventDefault(); void save(Number(value)) }}>
      <label>{t("录像数量上限")} <input type="number" min="-1" step="1" required value={value}
        aria-describedby="replay-limit-help" onChange={event => setValue(event.target.value)} /></label>
      <button className="lobby-button" disabled={!library}>{t("保存上限")}</button>
    </form>
    <small id="replay-limit-help">{t("−1 不限数量 · 0 关闭回放 · 正整数为保留上限")}</small>
    {notice && <p role="status">{t(notice)}</p>}
  </section>
}
