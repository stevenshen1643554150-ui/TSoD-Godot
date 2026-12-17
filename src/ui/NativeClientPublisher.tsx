import { useEffect, useRef, useState } from 'react'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { t } from './language'

interface InstallerStatus {
  activeVersion?: string
  pendingVersion?: string
  updateVersion?: string
  canBuild: boolean
  blocked?: string
  job?: { phase: string; step?: string; sourceVersion: string; archiveOnly?: boolean; error?: string;
    result?: { image?: string; installer?: string } }
}

interface DeltaStatus {
  versions: string[]
  job?: { phase: string; from: string; to: string; error?: string; result?: { directory: string; bytes: number } }
}

export function NativeClientPublisher() {
  const [installer, setInstaller] = useState<InstallerStatus>()
  const [delta, setDelta] = useState<DeltaStatus>()
  const [version, setVersion] = useState('')
  const [address, setAddress] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const requestInFlight = useRef(false)

  useEffect(() => {
    let active = true
    async function poll() {
      if (requestInFlight.current) return
      requestInFlight.current = true
      try {
        const [build, patch] = await Promise.all([
          requestOnlinePublisher<InstallerStatus>({ command: 'native-installer-status' }),
          requestOnlinePublisher<DeltaStatus>({ command: 'native-delta-status' }),
        ])
        if (active) {
          setInstaller(build)
          setDelta(patch)
        }
      } catch (failure) { if (active) setError(String((failure as Error).message)) }
      finally { requestInFlight.current = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  async function begin(kind: 'installer' | 'delta', archiveOnly = false) {
    if (working) return
    setWorking(true)
    setError('')
    try {
      if (kind === 'installer') setInstaller(await requestOnlinePublisher<InstallerStatus>({
        command: 'native-installer-start', sourceVersion: selectedVersion, serverUrl: address, archiveOnly,
      }))
      else setDelta(await requestOnlinePublisher<DeltaStatus>({ command: 'native-delta-start', from: oldVersion, to: newVersion }))
    } catch (failure) { setError(String((failure as Error).message)) }
    finally { setWorking(false) }
  }

  const releases = new Map<string, string>()
  if (installer?.activeVersion) releases.set(installer.activeVersion, '当前联机版本')
  if (installer?.pendingVersion) releases.set(installer.pendingVersion, '待发布版本')
  if (installer?.updateVersion && !releases.has(installer.updateVersion)) releases.set(installer.updateVersion, 'VPS 更新包版本')
  const selectedVersion = releases.has(version) ? version : releases.keys().next().value ?? ''
  const archives = delta?.versions ?? []
  const oldVersion = archives.includes(from) ? from : archives[1] ?? ''
  const newVersion = archives.includes(to) ? to : archives[0] ?? ''
  const build = installer?.job
  const patch = delta?.job
  const disabled = working || !installer?.canBuild || !selectedVersion
  const step = { preparing: '正在检查原生联机发行配置…', exporting: '正在导出 Godot 联机客户端…',
    verifying: '正在验证原生联机客户端…', packaging: '正在生成 Windows 安装程序…' }

  return <>
    <section className="lobby-panel settings-panel" aria-label={t('原生联机客户端安装包')}>
      <h2>{t('原生联机客户端安装包')}</h2>
      <div className="lobby-actions">
        <label>{t('联机版本')} <select value={selectedVersion} onChange={event => setVersion(event.target.value)}>
          {!releases.size && <option value="">—</option>}
          {[...releases].map(([number, label]) => <option value={number} key={number}>{t(label)} · {number}</option>)}
        </select></label>
        <label>{t('默认联机地址')} <input value={address} onChange={event => setAddress(event.target.value)}
          placeholder="https://play.example.com" maxLength={2048} /></label>
      </div>
      <div className="lobby-actions">
        <button type="button" className="lobby-button" disabled={disabled} onClick={() => void begin('installer')}>
          {t('制作原生联机客户端安装包')}
        </button>
        <button type="button" className="lobby-button" disabled={disabled} onClick={() => void begin('installer', true)}>
          {t('归档原生版本（用于制作增量包）')}
        </button>
      </div>
      {installer?.blocked && <p role="status">{t(installer.blocked)}</p>}
      {build?.phase === 'building' && <p role="status">{t(step[build.step as keyof typeof step] ?? step.preparing)}</p>}
      {build?.phase === 'ready' && <p role="status">{build.sourceVersion} · {build.archiveOnly ? build.result?.image : build.result?.installer}</p>}
      {build?.error && <p className="profile-error" role="alert">{build.error}</p>}
    </section>
    <section className="lobby-panel settings-panel" aria-label={t('原生客户端增量更新')}>
      <h2>{t('原生客户端增量更新')}</h2>
      <div className="lobby-actions">
        <label>{t('玩家已安装的旧版本')} <select value={oldVersion} onChange={event => setFrom(event.target.value)}>
          <option value="">—</option>{archives.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <label>{t('更新后的新版本')} <select value={newVersion} onChange={event => setTo(event.target.value)}>
          <option value="">—</option>{archives.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <button type="button" className="lobby-button" disabled={working || patch?.phase === 'building' || !oldVersion || oldVersion >= newVersion}
          onClick={() => void begin('delta')}>{t('制作原生客户端增量包')}</button>
        {patch?.result && <button type="button" className="lobby-button" onClick={() => {
          setError('')
          void requestOnlinePublisher({ command: 'open-native-delta-folder' }).catch(failure => setError((failure as Error).message))
        }}>{t('打开原生增量包目录')}</button>}
      </div>
      {patch?.phase === 'building' && <p role="status">{t('正在比较两个原生版本…')}</p>}
      {patch?.result && <p role="status">{patch.from} → {patch.to} · {(patch.result.bytes / 1048576).toFixed(2)} MiB <br />{patch.result.directory}</p>}
      {patch?.error && <p className="profile-error" role="alert">{patch.error}</p>}
      {error && <p className="profile-error" role="alert">{error}</p>}
    </section>
  </>
}
