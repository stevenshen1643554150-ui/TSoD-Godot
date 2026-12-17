import { useEffect, useRef, useState } from 'react'
import { writeActivity, type ActivityConfig } from '../data/activity'
import { writeArenaAi } from '../data/arenaSettings'
import { readContentRestrictions } from '../data/contentRestrictions'
import { writeExampleDecks } from '../data/exampleDecks'
import type { SavedDeck } from '../data/localDecks'
import { writeMatchRewards, type MatchRewards } from '../data/matchRewards'
import { writeMissionRewards, type MissionRewards } from '../data/missions'
import { onlineDeckToolsKey, type OnlineDeckTools } from '../data/onlineDeckTools'
import { saveSkinClassifications, type SkinClassifications } from '../data/playerSkinClassification'
import { useGameConfirm } from './GameConfirm'
import { t } from './language'
import { saveEffectAssignments, type EffectAssignments } from './presentation/visualEffects'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { writeTurnTimes, type TurnTimes } from './turnClock'

export type ServerUpdateStatus = { phase: 'building' | 'installing' | 'error'; error?: string }
export type ServerUpdatePackage = { id: string; version: string; bytes: number; baseVersion?: string; canMarkInstalled?: boolean }
type UpdateBaseline = { version: string; files: unknown[] }
type InstalledSettings = {
  decks: SavedDeck[]; times: TurnTimes; deckTools: OnlineDeckTools
  activity?: ActivityConfig; arenaTrainingOpen: boolean; matchRewards?: MatchRewards; missionRewards?: MissionRewards
  effectAssignments: EffectAssignments
  skinClassifications?: SkinClassifications
}

function installTestSettings(settings: InstalledSettings) {
  writeExampleDecks(localStorage, settings.decks)
  writeTurnTimes(settings.times)
  localStorage.setItem(onlineDeckToolsKey, JSON.stringify(settings.deckTools))
  if (settings.activity) writeActivity(settings.activity)
  writeArenaAi(settings.arenaTrainingOpen)
  if (settings.matchRewards) writeMatchRewards(settings.matchRewards)
  if (settings.missionRewards) writeMissionRewards(settings.missionRewards)
  saveEffectAssignments(settings.effectAssignments)
  if (settings.skinClassifications) saveSkinClassifications(localStorage, settings.skinClassifications)
}

const route = '/__local-server-update'

export function ServerUpdatePanel({ status, ready, disabled, canBuild, canExport, build, onInstalling }: {
  status?: ServerUpdateStatus; ready?: ServerUpdatePackage; disabled: boolean; canBuild: boolean; canExport: boolean
  build: (baseline?: object) => void; onInstalling: (installing: boolean) => void
}) {
  const [file, setFile] = useState<File>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [installing, setInstalling] = useState(false)
  const [openingFolder, setOpeningFolder] = useState(false)
  const [folderError, setFolderError] = useState('')
  const [uploaded, setUploaded] = useState(0)
  const picker = useRef<HTMLInputElement>(null)
  const baselinePicker = useRef<HTMLInputElement>(null)
  const [baseline, setBaseline] = useState<UpdateBaseline>()
  const [baselineError, setBaselineError] = useState('')
  const [savingBaseline, setSavingBaseline] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportedVersion, setExportedVersion] = useState<string>()
  const { confirm, confirming } = useGameConfirm()

  useEffect(() => {
    let active = true
    void requestOnlinePublisher<{ baseline: UpdateBaseline | null; exportedVersion?: string }>({ command: 'server-update-vps-baseline' }).then(
      data => {
        if (!active) return
        setBaseline(current => current ?? data.baseline ?? undefined)
        setExportedVersion(current => current ?? data.exportedVersion)
      },
      failure => { if (active) setBaselineError(failure instanceof Error ? failure.message : String(failure)) },
    )
    return () => { active = false }
  }, [])

  async function exportBaseline() {
    setExporting(true)
    setBaselineError('')
    setFolderError('')
    try {
      const { version } = await requestOnlinePublisher<{ version: string }>({ command: 'export-server-update-baseline' }, { timeoutMs: 120_000 })
      setExportedVersion(version)
    } catch (failure) { setBaselineError(failure instanceof Error ? failure.message : String(failure)) }
    finally { setExporting(false) }
  }

  async function importBaseline(file?: File) {
    if (!file) return
    setSavingBaseline(true)
    setBaselineError('')
    try {
      if (file.size > 12 * 1024 ** 2) throw Error(t('请选择从 VPS 导出的更新基准清单。'))
      const data = JSON.parse(await file.text())
      if (typeof data?.version !== 'string' || !/^\d{14}$/.test(data.version) || !Array.isArray(data.files))
        throw Error(t('请选择从 VPS 导出的更新基准清单。'))
      const { baseline } = await requestOnlinePublisher<{ baseline: UpdateBaseline }>({
        command: 'save-server-update-vps-baseline', baseline: { version: data.version, files: data.files },
      })
      setBaseline(baseline)
    } catch (failure) {
      setBaselineError(failure instanceof SyntaxError ? t('请选择从 VPS 导出的更新基准清单。') :
        failure instanceof Error ? failure.message : String(failure))
    } finally { setSavingBaseline(false) }
  }

  async function markInstalled(id: string) {
    setSavingBaseline(true)
    setBaselineError('')
    try {
      const { baseline } = await requestOnlinePublisher<{ baseline: UpdateBaseline }>({ command: 'mark-server-update-installed', id })
      setBaseline(baseline)
    } catch (failure) { setBaselineError(failure instanceof Error ? failure.message : String(failure)) }
    finally { setSavingBaseline(false) }
  }

  async function openFolder(file: { id: string } | { version: string }) {
    setFolderError('')
    setOpeningFolder(true)
    try { await requestOnlinePublisher({
      command: 'version' in file ? 'open-server-update-baseline-folder' : 'open-server-update-folder', ...file,
    }) }
    catch (failure) { setFolderError(failure instanceof Error ? failure.message : '无法打开 Windows 资源管理器。') }
    finally { setOpeningFolder(false) }
  }

  async function buildFullUpdate() {
    if (!await confirm({
      title: '制作完整更新包？',
      description: '完整更新包会包含全部游戏素材，制作时间较长，文件也较大。',
      confirmLabel: '确认制作',
    })) return
    setFolderError('')
    build()
  }

  function install() {
    if (!file || disabled || installing) return
    setError('')
    setMessage('')
    setUploaded(0)
    setInstalling(true)
    onInstalling(true)
    const request = new XMLHttpRequest()
    request.open('POST', route)
    request.responseType = 'json'
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    const savedLimit = readContentRestrictions().skinSexinessLimit
    if (savedLimit !== null) request.setRequestHeader('X-TSOD-Skin-Sexiness-Limit', String(savedLimit))
    request.upload.onprogress = event => setUploaded(event.loaded)
    request.onload = () => {
      try {
        if (request.status !== 200 || !request.response?.version)
          throw Error(request.response?.error ?? '安装更新包失败。')
        const { version, settings, activated } = request.response as { version: string; activated?: boolean; settings: InstalledSettings }
        try { installTestSettings(settings) }
        catch { setError(t('更新包已安装，但浏览器未能保存测试端设置。')) }
        setMessage(activated ? t('已安装并切换到 {version}，联机服保持停止。', { version })
          : t('已安装 {version}。正在运行的联机服会在对局结算后切换。', { version }))
        setFile(undefined)
        if (picker.current) picker.current.value = ''
      } catch (failure) { setError(t(failure instanceof Error ? failure.message : String(failure))) }
    }
    request.onerror = () => setError(t('无法读取安装结果，请查看联机发布状态。'))
    request.onloadend = () => {
      setInstalling(false)
      onInstalling(false)
    }
    request.send(file)
  }

  const readyPackage = status?.phase === 'building' ? undefined : ready
  const markedInstalled = !!readyPackage && baseline?.version === readyPackage.version
  const folderButton = readyPackage && <button type="button" className="lobby-button" disabled={openingFolder}
    onClick={() => void openFolder({ id: readyPackage.id })}>{t('打开所在文件夹')}</button>

  return <section className="lobby-panel settings-panel" aria-label={t('服务器更新包')}>
    <h2>{t('服务器更新包')}</h2>
    <p>{t('在开发电脑制作更新包，把文件传到 VPS，再在 VPS 的本地测试端安装。')}</p>
    <p>{t('安装后沿用 VPS 已生效的牌手皮肤、随从牌和游戏牌禁用名单。')}</p>
    {!baseline && <p>{t('在 VPS 导出基准清单，将它传回开发电脑后制作增量包。')}</p>}
    <div className="lobby-actions">
      <button type="button" className="lobby-button" disabled={disabled || exporting || !canExport}
        onClick={() => void exportBaseline()}>{t(exporting ? '正在导出基准清单…' : '导出基准清单')}</button>
      {exportedVersion && !exporting && <button type="button" className="lobby-button" disabled={openingFolder}
        onClick={() => void openFolder({ version: exportedVersion })}>{t('打开所在文件夹')}</button>}
      <button type="button" className="lobby-button" disabled={savingBaseline}
        onClick={() => baselinePicker.current?.click()}>{t(baseline ? '更换 VPS 基准清单' : '选择 VPS 基准清单')}</button>
      <input ref={baselinePicker} type="file" accept=".json" hidden disabled={savingBaseline}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          void importBaseline(file)
        }} />
      <span role="status">{savingBaseline ? t('正在保存 VPS 基准…') :
        baseline && t('已保存的 VPS 基准版本 {version}', { version: baseline.version })}</span>
    </div>
    <div className="lobby-actions">
      <button type="button" className="lobby-button accent" disabled={savingBaseline || !canBuild || !baseline}
        onClick={() => { setFolderError(''); build(baseline) }}>{t('制作增量包')}</button>
      {readyPackage?.baseVersion && folderButton}
      {readyPackage?.canMarkInstalled && <button type="button" className="lobby-button"
        disabled={disabled || savingBaseline || markedInstalled}
        onClick={() => void markInstalled(readyPackage.id)}>{t(markedInstalled ? '已标记为安装' : '标记为已安装')}</button>}
    </div>
    {readyPackage?.canMarkInstalled && !markedInstalled && <p>{t('在 VPS 确认安装后，标记此增量包为已安装，供下次制作使用。')}</p>}
    {baselineError && <p className="profile-error" role="alert">{t(baselineError)}</p>}
    <div className="lobby-actions">
      <button type="button" className="lobby-button" onClick={() => void buildFullUpdate()}
        disabled={!canBuild || confirming}>{t('制作完整更新包')}</button>
      {!readyPackage?.baseVersion && folderButton}
    </div>
    {readyPackage &&
      <p>{t('已生成更新包 {version} · {size} MiB', { version: readyPackage.version, size: (readyPackage.bytes / 1024 ** 2).toFixed(1) })}</p>}
    {folderError && <p className="profile-error" role="alert">{t(folderError)}</p>}
    <div className="lobby-actions">
      <label>{t('选择更新包')} <input ref={picker} type="file" accept=".tsod-update" disabled={disabled}
        onChange={event => { setFile(event.currentTarget.files?.[0]); setError(''); setMessage('') }} /></label>
      <button type="button" className="lobby-button accent" disabled={disabled || !file} onClick={install}>{t('安装更新包')}</button>
    </div>
    {status?.phase === 'building' && <p role="status">{t('正在构建并制作更新包…')}</p>}
    {installing && file && <div role="status">
      <p>{uploaded < file.size ? t('正在读取更新包…') : t('正在校验并安装更新包…')}</p>
      <progress aria-label={t('更新包读取进度')} max={file.size || 1} value={uploaded} />
    </div>}
    {message && <p role="status">{message}</p>}
    {(error || status?.error) && <pre className="profile-error online-release-error" role="alert">{t(error || status?.error || '')}</pre>}
  </section>
}
