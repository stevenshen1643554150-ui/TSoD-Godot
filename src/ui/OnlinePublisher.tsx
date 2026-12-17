import { t } from "./language"
import { useEffect, useState, type ReactNode } from 'react'
import type { SavedDeck } from '../data/localDecks'
import { defaultPlayerSkin, type PlayerSkinRegistry } from '../data/playerSkins'
import { effectiveContentRestrictions, readContentRestrictions, type ContentRestrictions } from '../data/contentRestrictions'
import { loadSkinClassifications, skinClassification, type SkinClassifications } from '../data/playerSkinClassification'
import { readTurnTimes } from './turnClock'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { defaultOnlineDeckTools, onlineDeckToolsKey, readOnlineDeckTools, type OnlineDeckTools } from '../data/onlineDeckTools'
import { battleCatalog } from '../data/collection'
import { readActivity } from '../data/activity'
import { readArenaAi } from '../data/arenaSettings'
import { readMatchRewards } from '../data/matchRewards'
import { readMissionRewards } from '../data/missions'
import { createAiExperience } from '../engine/aiExperience'
import { readAiTraining } from './localAiTraining'
import { defaultEnglishDeckName } from './displayNames'
import { effectRows, fixedEffectAssignments, readEffectAssignments, type EffectAssignments } from './presentation/visualEffects'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { R2PublisherSettings, type R2MediaSync } from './R2PublisherSettings'
import { OnlinePortSettings } from './OnlinePortSettings'
import { PlayerInstallerBuilder, type InstallerBuild, type InstallerDistribution } from './PlayerInstallerBuilder'
import { ServerUpdatePanel, type ServerUpdatePackage, type ServerUpdateStatus } from './ServerUpdatePanel'
import { readSharedReleaseSettings, saveSharedReleaseSettings, type SharedReleaseSettings } from './sharedReleaseSettings'
import { releaseDrainText, type ReleaseProgress } from './releaseDrainText'
import { useGameConfirm } from './GameConfirm'
export { requestOnlinePublisher } from './requestOnlinePublisher'

export type OnlineRestrictionStatus = {
  active?: string
  version?: string
  running: boolean
  activeRestrictions?: ContentRestrictions
}

type ReleaseStatus = OnlineRestrictionStatus & {
  phase: 'idle' | 'building' | 'pending'
  activation?: 'startup' | 'automatic' | 'offline' | 'rollback'
  canActivateOffline?: boolean
  pending?: string
  pendingVersion?: string
  previous?: string
  error?: string
  forceReleaseAvailable?: boolean
  forcingRelease?: boolean
  releaseProgress?: ReleaseProgress
  observedMatches?: { playerMatches: number; aiMatches: number }
  deckTools?: OnlineDeckTools
  nativeSettings?: SharedReleaseSettings
  r2Sync?: R2MediaSync
  activeDownloads?: { origin: string; installer: boolean }
  installer?: InstallerBuild
  distribution?: InstallerDistribution
  installError?: { version?: string; time: number; message: string }
  update?: ServerUpdateStatus
  updatePackage?: ServerUpdatePackage
  privateBuild?: { phase: 'building' | 'error'; error?: string }
  privatePackage?: ServerUpdatePackage
}

export function OnlinePublisher({ decks, registry, challengeCount, pendingCrops, pendingClassifications, toolbarItems, renderRestrictions, children }: {
  decks: readonly SavedDeck[]; registry: PlayerSkinRegistry
  challengeCount?: number
  pendingCrops?: boolean
  pendingClassifications?: boolean
  toolbarItems: ReactNode
  renderRestrictions: (status: OnlineRestrictionStatus | undefined, stale: boolean) => ReactNode
  children: ReactNode
}) {
  const [status, setStatus] = useState<ReleaseStatus>()
  const [statusError, setStatusError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)
  const [openingPrivateFolder, setOpeningPrivateFolder] = useState(false)
  const [privateFolderError, setPrivateFolderError] = useState('')
  const [requested, setRequested] = useState<string>()
  const [failure, setFailure] = useState('')
  const [toolsError, setToolsError] = useState('')
  const [draftTools, setDraftTools] = useState(readOnlineDeckTools)
  const { removedIds, skinOrder, registrationStatus } = usePlayerSkinRegistry()
  const { confirm, confirming } = useGameConfirm()
  const deckTools = draftTools ?? status?.nativeSettings?.deckTools ?? status?.deckTools ?? defaultOnlineDeckTools
  useEffect(() => {
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (saved) setDraftTools(settings.deckTools)
    }).catch(() => undefined)
  }, [])
  const replacing = status?.phase === 'pending'
  const busy = submitting || installingUpdate || status?.update?.phase === 'building' || status?.update?.phase === 'installing' ||
    status?.privateBuild?.phase === 'building' ||
    status?.installer?.phase === 'building' || status?.phase === 'building' || status?.forcingRelease && !status.canActivateOffline ||
    replacing && status.releaseProgress?.restartAt !== undefined
  useEffect(() => {
    let disposed = false
    let fetching = false
    async function poll() {
      if (fetching) return
      fetching = true
      try {
        const result = await requestOnlinePublisher<ReleaseStatus>({
          command: 'status', legacySkinLimit: readContentRestrictions().skinSexinessLimit,
        })
        if (!disposed) {
          setStatus(result)
          setStatusError('')
        }
      } catch (error) {
        if (!disposed) setStatusError(error instanceof Error ? error.message : '无法读取发布状态。')
      } finally { fetching = false }
    }
    void poll()
    const timer = window.setInterval(poll, 1500)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [])

  async function updateDeckTool(key: keyof OnlineDeckTools, checked: boolean) {
    const next = { ...deckTools, [key]: checked }
    setDraftTools(next)
    try { await saveSharedReleaseSettings({ deckTools: next }); localStorage.setItem(onlineDeckToolsKey, JSON.stringify(next)); setToolsError('') }
    catch { setToolsError('无法保存联机套牌工具开关，本次仍可发布。') }
  }

  async function publish(command: 'publish' | 'build-server-update' = 'publish', baseline?: object) {
    setSubmitting(true)
    setFailure('')
    try {
      const [{ settings, saved }, { draft }, { assignments }, { classifications }] = await Promise.all([
        readSharedReleaseSettings(),
        requestOnlinePublisher<{ draft: { decks: SavedDeck[] } | null }>({ command: 'shared-example-decks' }),
        requestOnlinePublisher<{ assignments: EffectAssignments | null }>({ command: 'shared-effect-assignments' }),
        requestOnlinePublisher<{ classifications: SkinClassifications }>({ command: 'shared-skin-classifications' }),
      ])
      const localizedDecks = (draft?.decks ?? decks).map(deck => ({ ...deck, englishName: deck.englishName?.trim() || defaultEnglishDeckName(deck) }))
      const skinClassifications = { ...loadSkinClassifications(localStorage), ...classifications }
      const skinSexinessScores = Object.fromEntries(registry.map(skin => [skin.id, skinClassification(skin.artwork, skinClassifications).sexiness]))
      const restrictionPolicy = readContentRestrictions()
      const limit = restrictionPolicy.skinSexinessLimit
      const scaledBans = limit === null ? [] : Object.keys(skinSexinessScores).filter(id => skinSexinessScores[id] > limit)
      const result = await requestOnlinePublisher<{ id: string }>({ command, decks: localizedDecks, replace: status?.pending,
        skins: registry.filter(skin => skin.id !== defaultPlayerSkin), removedSkinIds: removedIds,
        skinOrder, times: saved ? settings.times : readTurnTimes(), skinSexinessScores, deckTools: saved ? settings.deckTools : deckTools,
        ...(command === 'publish' && { restrictionPolicy, restrictions: effectiveContentRestrictions(restrictionPolicy, scaledBans) }),
        aiExperience: createAiExperience(readAiTraining()).snapshot(localizedDecks),
        activity: saved && settings.activity || readActivity(), arenaTrainingOpen: saved ? settings.arenaTrainingOpen : readArenaAi(),
        matchRewards: saved && settings.matchRewards || readMatchRewards(), missionRewards: saved && settings.missionRewards || readMissionRewards(),
        effectAssignments: fixedEffectAssignments(effectRows(battleCatalog), assignments ?? readEffectAssignments()),
        ...(command === 'build-server-update' && { baseline, skinClassifications }) })
      if (command === 'publish') {
        setRequested(result.id)
        setStatus(current => current && { ...current, phase: 'building', error: undefined })
      } else setStatus(current => current && { ...current, update: { phase: 'building' } })
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '发布失败。')
    } finally { setSubmitting(false) }
  }

  async function buildPrivateServer() {
    setSubmitting(true)
    setFailure('')
    setPrivateFolderError('')
    try {
      await requestOnlinePublisher({ command: 'build-private-server-package' })
      setStatus(current => current && { ...current, privateBuild: { phase: 'building' } })
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '生成私服 ZIP 失败。')
    } finally { setSubmitting(false) }
  }

  async function activateOffline() {
    const id = status?.pending
    if (!id || !status.canActivateOffline || busy || statusError) return
    setSubmitting(true)
    setFailure('')
    try {
      await requestOnlinePublisher({ command: 'activate-offline-release', id })
      setRequested(id)
      setStatus(await requestOnlinePublisher<ReleaseStatus>({ command: 'status' }))
    } catch (error) {
      setFailure(t(error instanceof Error ? error.message : '停服切换失败，请刷新后重试。'))
    } finally { setSubmitting(false) }
  }

  async function forceUpdate() {
    const id = status?.pending
    if (!id || !replacing || !status.forceReleaseAvailable || busy || statusError) return
    if (!await confirm({
      title: t('强制更新联机服？'),
      description: t('会踢下线所有玩家并中断进行中的对局。未结算下注将原额退还，被中断对局的真人玩家每人补偿 500 金币。'),
      confirmLabel: t('强制更新'),
    })) return
    setSubmitting(true)
    setFailure('')
    try {
      await requestOnlinePublisher({ command: 'force-release', id })
      setRequested(id)
      setStatus(current => current?.pending === id ? { ...current, forcingRelease: true } : current)
    } catch (error) {
      setFailure(t(error instanceof Error ? error.message : '无法请求强制更新。'))
    } finally { setSubmitting(false) }
  }

  async function openPrivateServerFolder(id: string) {
    setPrivateFolderError('')
    setOpeningPrivateFolder(true)
    try { await requestOnlinePublisher({ command: 'open-private-server-package-folder', id }) }
    catch (error) { setPrivateFolderError(error instanceof Error ? error.message : '无法打开 Windows 资源管理器。') }
    finally { setOpeningPrivateFolder(false) }
  }

  const drainText = releaseDrainText(status?.releaseProgress, status?.observedMatches)
  const progress = status?.canActivateOffline ? t('联机服已停止，可直接切换待发布版本，无需启动服务。')
    : status?.forcingRelease ? t('正在强制切换联机服…')
    : status?.phase === 'building' ? '正在构建并校验新版…'
    : status?.phase === 'pending' ? status.running ? drainText
      : t('正在确认联机服务状态…')
    : requested && requested === status?.active ? status.activation === 'offline' ? t('已切换到新版，联机服保持停止。') : '联机服已更新。刷新联机网页即可进入新版。' : ''
  const activation = status?.activation === 'offline' ? t('停服切换') : status?.activation === 'rollback' ? t('启动失败回退')
    : status?.activation === 'automatic' ? '自动切换' : status?.activation === 'startup' ? '启动时启用' : ''
  const readyPrivatePackage = status?.privateBuild?.phase !== 'building' ? status?.privatePackage : undefined

  return <>
    <nav className="lobby-panel dev-panel" aria-label="可发布内容">
      {toolbarItems}
      <button type="button" className="lobby-button accent" disabled={!status || busy || registrationStatus !== 'ready'} onClick={() => void publish()}>
        {t(replacing ? '替换待发布版本' : '更新联机服')}
      </button>
      {status?.canActivateOffline ? <button type="button" className="lobby-button accent"
        disabled={busy || confirming || !!statusError} onClick={() => void activateOffline()}>{t('安装并切换待发布版本')}</button>
      : <button type="button" className="lobby-button"
        disabled={!replacing || !status.forceReleaseAvailable || busy || confirming || !!statusError}
        onClick={() => void forceUpdate()}>{t('强制更新')}</button>}
    </nav>
    <section className="lobby-panel settings-panel" aria-label="发布联机版">
      <h2>发布联机版</h2>
      {registrationStatus !== 'ready' && <p role="status">{registrationStatus === 'checking'
        ? '正在读取皮肤登记。' : '无法读取皮肤登记，请到「卡牌与皮肤登记 → 牌手皮肤登记」重试。'}</p>}
      <p>包含当前游戏、广场布局、{decks.length} 套示例套牌、{registry.length} 个已登记皮肤、卡绘取景、联机回合时限、对局金币奖励和临时禁用名单。</p>
      {pendingCrops && <p className="profile-error" role="status">有未保存的卡绘取景草稿。发布时使用上一次已保存的取景。</p>}
      {pendingClassifications && <p className="profile-error" role="status">有未保存的皮肤资料。发布时使用上一次已保存的尺度分级。</p>}
      {challengeCount !== undefined && <p>同步 {challengeCount} 道挑战关卡。</p>}
      <p className="page-note">{t('停服时构建完成即切换，不会启动联机服。运行中会等待对局结算再切换。')}</p>
      {status?.pending && <p>待发布版本 {status.pendingVersion ?? status.pending.slice(0, 8)}。可在切换前用新版替换。</p>}
      {status?.active && <p>当前版本 {status.version ?? status.active.slice(0, 8)}{activation && ' · ' + activation}</p>}
      {progress && <p role="status">{progress}</p>}
      {status?.running && !statusError && (!replacing || !status.forceReleaseAvailable) && <p className="page-note">{t(!replacing
        ? '强制更新需先准备待发布版本。'
        : '请先启动支持强制更新的联机服。')}</p>}
      {(failure || statusError || status?.error) && <pre className="profile-error online-release-error" role="alert">{failure || statusError || status?.error}</pre>}
    </section>
    {status?.installError && !installingUpdate && <section className="lobby-panel settings-panel" role="alert">
      <h2>{t('上次安装更新包失败')} {status.installError.version}</h2>
      <time>{new Date(status.installError.time).toLocaleString()}</time>
      <pre className="profile-error online-release-error">{status.installError.message}</pre>
    </section>}
    <ServerUpdatePanel status={status?.update} ready={status?.updatePackage} disabled={!status || busy || replacing}
      canBuild={!busy && registrationStatus === 'ready'} canExport={!!status?.active}
      build={baseline => void publish('build-server-update', baseline)} onInstalling={setInstallingUpdate} />
    <section className="lobby-panel settings-panel" aria-label={t('私服开服包')}>
      <h2>{t('私服开服包')}</h2>
      <p>{t('使用当前联机版本制作可分发的 Windows 开服 ZIP，保留服务控制台和一键清理，账号从空白开始。')}</p>
      <div className="lobby-actions">
        <button type="button" className="lobby-button" onClick={() => void buildPrivateServer()}
          disabled={!status?.active || busy || replacing}>{t('一键生成私服开服包')}</button>
        {readyPrivatePackage &&
          <button type="button" className="lobby-button" disabled={openingPrivateFolder}
            onClick={() => void openPrivateServerFolder(readyPrivatePackage.id)}>{t('打开所在文件夹')}</button>}
      </div>
      {status?.privateBuild?.phase === 'building' && <p role="status">{t('正在构建并压缩私服开服包…')}</p>}
      {readyPrivatePackage &&
        <p>{t('已生成私服开服包 {version} · {size} GiB', { version: readyPrivatePackage.version, size: (readyPrivatePackage.bytes / 1024 ** 3).toFixed(2) })}</p>}
      {status?.privateBuild?.error && <pre className="profile-error online-release-error" role="alert">{t(status.privateBuild.error)}</pre>}
      {privateFolderError && <p className="profile-error" role="alert">{t(privateFolderError)}</p>}
    </section>
    <PlayerInstallerBuilder build={status?.installer} distribution={status?.distribution} activeVersion={status?.active && (status.version ?? status.active.slice(0, 8))}
      busy={!status || busy || replacing} downloadOrigin={status?.activeDownloads?.installer ? status.activeDownloads.origin : undefined}
      onStarted={installer => setStatus(current => current && { ...current, installer })}
      onDistribution={distribution => setStatus(current => current && { ...current, distribution })} />
    <R2PublisherSettings busy={busy || !!status?.pending} active={!!status?.active} syncStatus={status?.r2Sync}
      onSync={r2Sync => setStatus(current => current && { ...current, r2Sync })} />
    <OnlinePortSettings busy={busy} running={status?.running ?? false} />
    {renderRestrictions(status, !!statusError)}
    {children}
    <section className="lobby-panel settings-panel" aria-label={t("联机套牌工具")}>
      <h2>{t("联机套牌工具")}</h2>
      <fieldset className="online-deck-tools" disabled={!status || busy} aria-label="套牌工具开关">
        <label><input type="checkbox" checked={deckTools.evaluate}
          onChange={event => updateDeckTool('evaluate', event.target.checked)} />{t("允许模拟测试")}</label>
        <label><input type="checkbox" checked={deckTools.recommend}
          onChange={event => updateDeckTool('recommend', event.target.checked)} />{t("允许一键创建推荐套牌")}</label>
      </fieldset>
      <p className="page-note">更新联机服后生效。模拟在玩家的浏览器运行。</p>
      {toolsError && <p className="profile-error" role="alert">{toolsError}</p>}
    </section>
  </>
}
