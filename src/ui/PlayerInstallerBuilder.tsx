import { useState, type FormEvent } from 'react'
import { requestOnlinePublisher } from './requestOnlinePublisher'

const steps = {
  preparing: '正在检查打包工具和联机素材…',
  sealing: '正在加密客户端素材…',
  compiling: '正在编译 Windows 客户端…',
  packaging: '正在生成 Steam 发布包和 Windows 安装包…',
} as const

export type InstallerBuild =
  | { phase: 'building'; sourceVersion: string; step: keyof typeof steps }
  | { phase: 'ready'; sourceVersion: string; result: { Installer: string; SteamDepot?: string; Version: string; SizeMiB: number; EncryptedAssets: number } }
  | { phase: 'error'; sourceVersion: string; error: string }

type PackageDetails = { version?: string; size: number; modifiedAt?: string }
export type InstallerDistribution = {
  phase: 'running' | 'ready' | 'error'
  step?: 'checking' | 'archiving' | 'uploading' | 'cleaning'
  changed?: boolean
  local?: PackageDetails
  current?: PackageDetails
  archives?: (PackageDetails & { key: string })[]
  origin?: string
  message?: string
  error?: string
}

function packageLabel(item: PackageDetails) {
  const date = item.modifiedAt && new Date(item.modifiedAt)
  const timestamp = date && !Number.isNaN(date.getTime()) ? date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : ''
  return [item.version ?? timestamp, (item.size / 1024 ** 2).toFixed(1) + ' MiB'].filter(Boolean).join(' · ')
}

const distributionSteps = {
  checking: '正在比较本地和 R2 安装包…',
  archiving: '正在 R2 上归档旧安装包…',
  uploading: '正在上传新安装包到 R2…',
  cleaning: '正在清理 R2 历史安装包…',
} as const

export function PlayerInstallerBuilder({ build, activeVersion, busy, distribution, downloadOrigin, onStarted, onDistribution }: {
  build?: InstallerBuild
  activeVersion?: string
  busy: boolean
  downloadOrigin?: string
  distribution?: InstallerDistribution
  onStarted: (build: InstallerBuild) => void
  onDistribution: (result: InstallerDistribution) => void
}) {
  const [starting, setStarting] = useState(false)
  const [distributing, setDistributing] = useState(false)
  const [pruneArchives, setPruneArchives] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || starting || !activeVersion) return
    setStarting(true)
    setError('')
    try { onStarted(await requestOnlinePublisher<InstallerBuild>({ command: 'build-player-installer' })) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法开始制作安装包。') }
    finally { setStarting(false) }
  }

  async function distribute(command: 'inspect-player-installer' | 'publish-player-installer' | 'delete-player-installer', key?: string) {
    if (busy || starting || distributing) return
    if (key && !window.confirm('确定从 R2 永久删除这个历史安装包？')) return
    const cleanup = command === 'publish-player-installer' && pruneArchives
    if (cleanup && !window.confirm('新安装包发布成功后，将永久删除 R2 上较旧的历史安装包，仅保留最近两个历史包。确定发布并清理吗？')) return
    setDistributing(true)
    setError('')
    try { onDistribution(await requestOnlinePublisher<InstallerDistribution>({ command, key, pruneArchives: cleanup })) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法操作 R2 安装包。') }
    finally { setDistributing(false) }
  }

  const download = distribution?.current ? distribution.origin : downloadOrigin
  const disabled = busy || distributing || starting
  return <section className="lobby-panel settings-panel" aria-label="Steam 客户端发行">
    <h2>Steam 客户端发行</h2>
    <p>{activeVersion ? '使用当前联机版本 ' + activeVersion + ' 制作 Steam 发布包和同版 Windows 安装包。' : '启用一个联机版本后即可制作客户端。'}</p>
    <form onSubmit={submit}>
      <fieldset className="online-deck-tools" disabled={disabled || !activeVersion}>
        <button type="submit" className="lobby-button accent">制作 Steam 客户端</button>
      </fieldset>
    </form>
    <p className="page-note">默认连接官服。私服可在 Steam 启动选项或 Windows 快捷方式中添加 <code>--server=https://game.example.com/</code>。</p>
    {build?.phase === 'building' && <p role="status">{steps[build.step]}</p>}
    {build?.phase === 'ready' && <p role="status">
      已生成 {build.result.Version} · {build.result.SizeMiB} MiB · {build.result.EncryptedAssets} 个加密素材<br />
      {build.result.SteamDepot && <><code className="online-release-error">{build.result.SteamDepot}</code><br /></>}
      <code className="online-release-error">{build.result.Installer}</code>
    </p>}
    <h3>R2 安装包</h3>
    <p><label className="hint-option"><input type="checkbox" checked={pruneArchives} disabled={disabled}
      onChange={event => setPruneArchives(event.currentTarget.checked)} /><span>发布成功后清理旧包，仅保留最近两个历史安装包</span></label></p>
    <div className="online-actions">
      <button type="button" className="lobby-button quiet" disabled={disabled}
        onClick={() => void distribute('inspect-player-installer')}>检测安装包</button>
      <button type="button" className="lobby-button accent" disabled={disabled || distribution?.phase === 'ready' && !distribution.changed}
        onClick={() => void distribute('publish-player-installer')}>发布安装包到 R2</button>
    </div>
    {distribution?.phase === 'running' && <p role="status">{distributionSteps[distribution.step ?? 'checking']}</p>}
    {distribution?.phase === 'ready' && <>
      <p>本地 {distribution.local ? packageLabel(distribution.local) : '尚无安装包'} · R2 {distribution.current ? packageLabel(distribution.current) : '尚未发布'}</p>
      <p role="status">{distribution.message ?? (distribution.changed ? '本地安装包有变化，可以发布。'
        : distribution.local ? '本地安装包与 R2 一致。' : '请先制作安装包。')}</p>
      {!!distribution.archives?.length && <details>
        <summary>历史安装包（{distribution.archives.length}）</summary>
        <ul>{distribution.archives.map(item => <li key={item.key}>
          <span>{packageLabel(item)}</span>{' '}
          <button type="button" className="lobby-button quiet" disabled={disabled}
            onClick={() => void distribute('delete-player-installer', item.key)}>删除</button>
        </li>)}</ul>
      </details>}
    </>}
    {(error || build?.phase === 'error' || distribution?.phase === 'error') && <pre className="profile-error online-release-error" role="alert">
      {error || distribution?.error || (build?.phase === 'error' && build.error)}
    </pre>}
    {download && <p><a href={download + '/TSOD-Player-Setup-x64.exe'}
      target="_blank" rel="noreferrer">下载 R2 上的 Windows 安装包</a></p>}
  </section>
}
