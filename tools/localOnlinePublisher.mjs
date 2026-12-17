import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { cleanArtCrops } from './localArtCrops.mjs'
import { retainProtectedChallenges } from './challenge-draft-protection.mjs'
import { challengeDrafts, saveChallengeDrafts } from './challenge-draft-store.mjs'
import { localOnlineAccountRequest } from './development-account-tools.mjs'
import { createLocalServerBenchmark, readBotBenchmarkReport } from './local-server-benchmark.mjs'
import { networkProbeStatus, openNetworkProbe } from './online-network-probe.mjs'
import { createBugReportStore, validBugReportId } from './online-bug-reports.mjs'
import { readIdleSettings, validateIdleSettings } from './online-idle-settings.mjs'
import { deleteR2Installer, downloadsManifestName, inspectR2Installer, inspectR2Settings, installerName, listR2Installers,
  carryR2Downloads, publishR2Downloads, publishR2Installer, readR2Credentials, saveR2Settings } from './r2-downloads.mjs'
import { readOnlinePortSettings, validOnlinePort } from './online-port.mjs'
import { releaseVersion } from './release-version.mjs'
import { buildPlayerInstaller } from './local-player-installer.mjs'
import { readCardStatistics, resetCardStatistics, resetCardStatisticsMode, writeCardStatistics } from './card-statistics-store.mjs'
import { readOnlineMatchStatistics, resetOnlineMatchStatistics } from './online-match-statistics.mjs'
import { effectiveReleaseRestrictions, prepareDestinationRestrictions, rememberLegacySkinLimit, restrictionsForSkinScores, validSkinSexinessLimit } from './online-content-restrictions.mjs'
import { readForcedRelease, requestForcedRelease } from './online-hot-patch.mjs'
import { botSearchMaxDepth, clearReleaseState, finishQueuedRelease, holdQueuedRelease, onlineAiExperienceState, projectRoot,
  readBotSearchDepth, readJson, readQueuedRelease, readReleaseState, releaseDirectory, releasesRoot, validBotSearchDepth, validRelease, writeReleaseState } from './online-release-state.mjs'
import { hydrateUpdateFiles, installUpdateFiles, makeUpdateBaseline, makeUpdatePackage, maxUpdateBytes, normalizeUpdateBaseline,
  snapshotUpdateInputs, unpackUpdatePackage } from './server-update-package.mjs'
import { makePrivateServerZip, privateServerContent, stagePrivateServer } from './private-server-package.mjs'
import { createNativeOnlinePublisher } from './native-online-publisher.mjs'
import { createNativeDeltaPublisher, nativeDeltaOutput } from './native-client-releases.mjs'
import { nativeUpdatePair } from './native-client-delta.mjs'
import { activateIfStopped, activateOffline, serverPresent } from './offline-release.mjs'
import { nativePublisherJobStore } from './native-publisher-jobs.mjs'

const route = '/__local-publish-online'
const accountRoute = '/__local-online-account'
const packageRoute = '/__local-server-update'
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const skinRegistrationState = 'skin-registration-draft'
const skinClassificationState = 'shared-skin-classifications'
const cardTextState = 'card-text-draft'
const releaseSettingsState = 'native-release-settings'
const skinArtworkDirectory = path.join(projectRoot, '美术', '卡绘', '牌手皮肤')
const localInstallerFile = path.join(projectRoot, 'dist-player-client', installerName)
const updateDir = path.join(projectRoot, 'server-updates')
const savedVpsBaselineState = 'server-update-vps-baseline'
const nextVpsBaselineState = 'server-update-next-baseline'
const exportedBaselineState = 'server-update-exported-baseline'
const baselineDir = path.join(updateDir, 'baselines')
const baselinePath = version => path.join(baselineDir, 'TSOD-Update-Baseline-' + version + '.json')
const packageName = ({ version, id }) => 'TSOD-Update-' + version + '-' + id.slice(0, 8) + '.tsod-update'
const packagePath = entry => path.join(updateDir, packageName(entry))
const privatePackageName = ({ version, id }) => 'TSOD-Private-Server-' + version + '-' + id.slice(0, 8) + '.zip'
const privatePackagePath = entry => path.join(updateDir, privatePackageName(entry))

function saveSharedReleaseSettings(change, fallback, seed, checkExtras) {
  if (!change || typeof change !== 'object' || Array.isArray(change) ||
      !Object.keys(change).length || Object.keys(change).some(key => !['times', 'deckTools', 'arenaTrainingOpen', 'activity', 'matchRewards', 'missionRewards'].includes(key)))
    throw Error('联机发布配置无效。')
  const { times, deckTools, arenaTrainingOpen, ...extras } = { ...fallback, ...(readReleaseState(releaseSettingsState) ?? seed), ...change }
  if (['first', 'early', 'later'].some(key => !Number.isInteger(times?.[key]) || times[key] < 1 || times[key] > 600) ||
      typeof deckTools?.evaluate !== 'boolean' || typeof deckTools?.recommend !== 'boolean' || typeof arenaTrainingOpen !== 'boolean')
    throw Error('联机回合或套牌工具设置无效。')
  const saved = { times: { first: times.first, early: times.early, later: times.later },
    deckTools: { evaluate: deckTools.evaluate, recommend: deckTools.recommend }, arenaTrainingOpen, ...checkExtras(extras) }
  writeReleaseState(releaseSettingsState, saved)
  return saved
}

function sharedReleaseSettings() {
  const active = readReleaseState('active')
  const running = validRelease(active?.id) && readJson(path.join(releaseDirectory(active.id), 'content.json'))
  return { times: running?.times ?? { first: 15, early: 30, later: 60 },
    deckTools: running?.deckTools ?? { evaluate: false, recommend: false }, arenaTrainingOpen: running?.arenaTrainingOpen ?? true,
    activity: running?.activity, matchRewards: running?.matchRewards, missionRewards: running?.missionRewards,
    ...readReleaseState(releaseSettingsState) }
}

const restrictionDraftState = 'shared-restriction-policy'
function saveRestrictionPolicy(input) {
  if (!input || input.skinSexinessLimit !== null && !validSkinSexinessLimit(input.skinSexinessLimit))
    throw Error('皮肤尺度上限有误。')
  const policy = { skinSexinessLimit: input.skinSexinessLimit }
  for (const kind of ['cards', 'skins']) {
    const ids = input[kind]
    if (!Array.isArray(ids) || ids.length > 1000 || ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 120))
      throw Error('临时禁用名单有误。')
    policy[kind] = [...new Set(ids)]
  }
  writeReleaseState(restrictionDraftState, policy)
  return policy
}

function validSkinRegistration(value) {
  const validId = id => typeof id === 'string' && !!id.trim() && id.length <= 120
  const ids = list => Array.isArray(list) && list.length <= 1000 && list.every(validId)
  return Array.isArray(value?.skins) && value.skins.length <= 1000 &&
    value.skins.every(skin => validId(skin?.id) && validId(skin?.artwork) && !/[\\/]/.test(skin.artwork) &&
      typeof skin.name === 'string' && !!skin.name.trim() && skin.name.length <= 60) &&
    ids(value.removedIds) && ids(value.order)
}
const validCardTextId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9.-]{0,119}$/i.test(id)

function cleanCardTextEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('卡牌文案格式无效。')
  const result = {}
  if (entry.englishName !== undefined) {
    if (typeof entry.englishName !== 'string' || entry.englishName.length > 120 || /[\r\n]/.test(entry.englishName)) throw new Error('英文名无效。')
    if (entry.englishName.trim()) result.englishName = entry.englishName.trim()
  }
  for (const language of ['zh', 'en']) {
    const body = entry[language]
    if (body === undefined) continue
    const links = body?.links ?? []
    if (typeof body?.text !== 'string' || body.text.length > 12000 || !Array.isArray(links) || links.length > 64) throw new Error('描述或衍生牌链接无效。')
    let cursor = 0
    result[language] = { text: body.text, links: links.map(link => {
      if (!Number.isInteger(link?.start) || !Number.isInteger(link?.end) || link.start < cursor || link.start >= link.end || link.end > body.text.length ||
        !body.text.slice(link.start, link.end).trim() || !validCardTextId(link.targetId)) throw new Error('衍生牌链接的文字范围无效。')
      cursor = link.end
      return { start: link.start, end: link.end, targetId: link.targetId }
    }) }
  }
  return result
}

function cardTextDraft() {
  const stored = readReleaseState(cardTextState)
  if (stored) return stored
  const active = readReleaseState('active')
  const content = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
  return { revision: null, entries: content?.cardText ?? {} }
}
const validQueue = order => Array.isArray(order) && order.length <= 500 &&
  order.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100) && new Set(order).size === order.length
const activeServer = () => {
  const running = readReleaseState('running')
  return running && Date.now() - running.time < 7500 ? running : undefined
}

function buildStep(script, args, env, cwd = projectRoot) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(projectRoot, 'node_modules', script), ...args], {
      cwd, windowsHide: true, env,
    })
    let detail = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
      detail = (detail + chunk).slice(-4000)
    })
    child.once('error', reject)
    child.once('close', code => code === 0 ? resolve() : reject(new Error(detail || '构建未完成。')))
  })
}

function plazaDraft() {
  const stored = readReleaseState('plaza-draft')
  if (stored) return stored
  const active = readReleaseState('active')
  const content = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
  return { layout: content?.plaza }
}

function prepareContent(id, input, baseRelease) {
  if (!input || !Array.isArray(input.decks) || !Array.isArray(input.skins) || input.decks.length > 500 || input.skins.length > 1000) {
    throw new Error('请检查示例套牌和牌手皮肤登记。')
  }
  const times = Object.fromEntries(['first', 'early', 'later'].map(phase => {
    const seconds = input.times?.[phase]
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) throw new Error('联机回合时间需为 1 至 600 秒的整数。')
    return [phase, seconds]
  }))
  const previous = baseRelease && readJson(path.join(releaseDirectory(baseRelease), 'content.json'))
  const matchRewards = input.matchRewards ?? previous?.matchRewards
  const missionRewards = input.missionRewards ?? previous?.missionRewards
  const arenaTrainingOpen = input.arenaTrainingOpen ?? previous?.arenaTrainingOpen ?? true
  if (typeof arenaTrainingOpen !== 'boolean') throw new Error('传统人机开关有误。')
  const tools = input.deckTools ?? previous?.deckTools ?? { evaluate: false, recommend: false }
  if (typeof tools.evaluate !== 'boolean' || typeof tools.recommend !== 'boolean') throw new Error('联机套牌工具开关有误。')
  const deckTools = { evaluate: tools.evaluate, recommend: tools.recommend }
  const assignments = input.effectAssignments ?? previous?.effectAssignments ?? {}
  if (typeof assignments !== 'object' || Array.isArray(assignments) || Object.keys(assignments).length > 3000 ||
      Object.entries(assignments).some(([key, value]) => !key || key.length > 1600 || typeof value !== 'string' || !/^[a-z-]{1,40}$/.test(value))) {
    throw new Error('战斗特效分配有误。')
  }
  const cleanRestrictions = value => Object.fromEntries(['cards', 'skins'].map(kind => {
    const ids = value?.[kind]
    if (!Array.isArray(ids) || ids.length > 1000 || ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 120)) {
      throw new Error('临时禁用名单有误。')
    }
    return [kind, [...new Set(ids)]]
  }))
  const restrictions = cleanRestrictions(input.restrictions ?? effectiveReleaseRestrictions(baseRelease))
  const restrictionPolicy = input.restrictionPolicy
  let policy
  if (restrictionPolicy !== undefined) {
    const limit = restrictionPolicy?.skinSexinessLimit
    if (limit !== null && !validSkinSexinessLimit(limit)) throw new Error('皮肤尺度上限有误。')
    policy = { ...cleanRestrictions(restrictionPolicy), skinSexinessLimit: limit }
  }
  const skins = new Map((previous?.skins ?? []).map(skin => [skin.id, skin]))
  const removed = input.removedSkinIds ?? []
  if (!Array.isArray(removed) || removed.length > 1000 || removed.some(id =>
    typeof id !== 'string' || !id.trim() || id.length > 120 || id === 'Steven')) throw new Error('已删除皮肤名单有误。')
  const deletedSkins = new Set(previous?.removedSkinIds ?? [])
  for (const skin of input.skins) {
    if (!skin || typeof skin.id !== 'string' || typeof skin.name !== 'string' || typeof skin.artwork !== 'string' ||
        !skin.id.trim() || skin.id.length > 120 || !skin.name.trim() || skin.name.length > 60 || !skin.artwork.trim() ||
        skin.artwork.length > 120 || /[\\/]/.test(skin.artwork)) throw new Error('牌手皮肤登记有误。')
    skins.set(skin.id, { id: skin.id, name: skin.name, artwork: skin.artwork })
    deletedSkins.delete(skin.id)
  }
  for (const id of removed) deletedSkins.add(id)
  for (const id of deletedSkins) skins.delete(id)
  const inputScores = input.skinSexinessScores
  let skinSexinessScores
  if (inputScores !== undefined) {
    if (!inputScores || typeof inputScores !== 'object' || Array.isArray(inputScores) || Object.keys(inputScores).length > 1001 ||
        Object.entries(inputScores).some(([id, score]) => !id.trim() || id.length > 120 || !validSkinSexinessLimit(score))) {
      throw new Error('牌手皮肤尺度分级有误。')
    }
    skinSexinessScores = Object.fromEntries(Object.entries(inputScores).filter(([id]) => id === 'Steven' || skins.has(id)))
  }
  const skinOrder = input.skinOrder ?? previous?.skinOrder ?? []
  if (!Array.isArray(skinOrder) || skinOrder.length > 1001 ||
      skinOrder.some(id => typeof id !== 'string' || !id.trim() || id.length > 120)) throw new Error('牌手皮肤排序有误。')
  restrictions.skins = restrictions.skins.filter(id => !deletedSkins.has(id))
  if (policy) policy.skins = policy.skins.filter(id => !deletedSkins.has(id))
  const decks = input.decks.map(deck => {
    if (deck?.englishName !== undefined && (typeof deck.englishName !== 'string' || deck.englishName.trim().length > 80)) {
      throw new Error('示例套牌英文名有误。')
    }
    const englishName = deck?.englishName?.trim()
    return { id: deck?.id, name: deck?.name, units: deck?.units, cards: deck?.cards, invalidCode: deck?.invalidCode,
      ...(englishName && { englishName }) }
  })
  const { levels: challenges, pages: challengePages } = challengeDrafts()
  const invalidReward = challenges.find(({ reward }) => (reward?.type === 'bundle' ? reward.rewards : [reward])
    .some(prize => prize?.type === 'skin' && deletedSkins.has(prize.id)))
  if (invalidReward) throw new Error('挑战「' + invalidReward.title + '」的首通奖励皮肤已删除，请更换奖励后发布。')
  const stored = readJson(path.join(projectRoot, 'art-crops.local.json'))
  const crops = Object.fromEntries(['units', 'skins', 'cards'].map(scope => [scope, cleanArtCrops(scope, stored?.[scope], false)]))
  return { id, version: releaseVersion(), decks, skins: [...skins.values()], removedSkinIds: [...deletedSkins],
    skinOrder: [...new Set(skinOrder)].filter(id => !deletedSkins.has(id)), times, crops,
    restrictions: policy && skinSexinessScores ? restrictionsForSkinScores(policy, skinSexinessScores) : restrictions,
    ...(policy && { restrictionPolicy: policy }), skinSexinessScores, challenges, challengePages, deckTools,
    activity: input.activity ?? previous?.activity, arenaTrainingOpen, matchRewards, missionRewards,
    aiExperience: input.aiExperience?.version === 1 && Array.isArray(input.aiExperience.profiles) &&
      JSON.stringify(input.aiExperience).length <= 1_500_000 ? input.aiExperience : previous?.aiExperience,
    effectAssignments: assignments, cardText: cardTextDraft().entries, plaza: plazaDraft().layout }
}

async function buildRelease(content, { dir = releaseDirectory(content.id), source = projectRoot, previousDownloads } = {}) {
  mkdirSync(dir, { recursive: true })
  const config = path.join(dir, 'content.json')
  writeFileSync(config, JSON.stringify(content, null, 2) + '\n', { flag: 'wx' })
  const env = { ...process.env, TSOD_BUILD_RELEASE_CONFIG: config }
  await buildStep('typescript/bin/tsc', ['--noEmit'], env, source)
  await buildStep('vite/bin/vite.js', ['build', '--mode', 'online', '--outDir', path.join(dir, 'client')], env, source)
  await buildStep('vite/bin/vite.js', ['build', '--mode', 'online', '--ssr', 'src/online/rooms.ts', '--outDir', path.join(dir, 'server')], env, source)
  const { validatePublishedContent } = await import(pathToFileURL(path.join(dir, 'server', 'rooms.js')).href)
  validatePublishedContent()
  await carryR2Downloads(dir, previousDownloads)
}

function installDependencies(directory) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci'], {
      cwd: directory, windowsHide: true, shell: process.platform === 'win32',
    })
    let detail = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { detail = (detail + chunk).slice(-2000) })
    child.once('error', reject)
    child.once('close', code => code === 0 ? resolve() : reject(Error(detail || '无法安装更新包需要的依赖。')))
  })
}

async function receiveUpdate(req, dir) {
  const uploaded = path.join(dir, 'upload')
  let received = 0
  await pipeline(req, new Transform({
    transform(chunk, _encoding, done) {
      received += chunk.length
      done(received > maxUpdateBytes ? Error('更新包超过大小上限。') : null, chunk)
    },
  }), createWriteStream(uploaded, { flags: 'wx' }))
  const manifest = await unpackUpdatePackage(createReadStream(uploaded), dir)
  await rm(uploaded)
  return manifest
}

export function localOnlinePublisher({ nativeDefaults, checkReleaseExtras, organizePlaza,
  nativeInstaller = createNativeOnlinePublisher({ jobStore: nativePublisherJobStore('native-online-installer') }),
  nativeDelta = createNativeDeltaPublisher({ jobStore: nativePublisherJobStore('native-client-delta') }) } = {}) {
  let building = false
  let savingDownloads = false
  let r2Sync
  let installer
  let distribution
  let update
  let privateBuild
  const releaseWork = nativePublisherJobStore('shared-release-work')
  const benchmark = createLocalServerBenchmark()
  const bugReports = createBugReportStore()
  function install(server) {
    server.httpServer?.once('close', benchmark.close)
    server.middlewares.use(async (req, res, next) => {
      const pathname = (req.url ?? '').split('?')[0]
      if (pathname !== route && pathname !== accountRoute && pathname !== packageRoute) return next()
      const host = req.headers.host ?? ''
      const reply = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(data))
      }
      const local = loopback.has(req.socket.remoteAddress) && /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)
      const sameOrigin = req.headers.origin === 'http://' + host
      const task = () => releaseWork.read()
      const doing = kind => { const job = task(); return job?.phase === 'building' && job.kind === kind }
      const updateBusy = () => doing('update') || doing('install') || doing('private') ||
        update?.phase === 'building' || update?.phase === 'installing' || privateBuild?.phase === 'building'
      const releaseBusy = () => task()?.phase === 'building' || building || savingDownloads || installer?.phase === 'building' ||
        distribution?.phase === 'running' || r2Sync?.phase === 'uploading'
      const startTask = (kind, fields) => {
        try { return releaseWork.begin({ kind, ...fields, phase: 'building' }) }
        catch (error) { reply(409, { error: error.message }); return undefined }
      }
      if (pathname === packageRoute) {
        if (!local) return reply(403, { error: '只能从本机开发测试访问联机管理。' })
        if (req.method === 'GET') {
          const query = new URLSearchParams((req.url ?? '').split('?')[1])
          const entry = readReleaseState('server-update-package')
          const token = query.get('id')
          if (!entry || !validRelease(entry.id) || !/^\d{14}$/.test(entry.version) || token !== entry.id ||
              req.headers['sec-fetch-site'] === 'cross-site') return reply(404, { error: '找不到更新包。' })
          try {
            const file = packagePath(entry)
            const size = statSync(file).size
            res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': size,
              'Content-Disposition': 'attachment; filename="' + packageName(entry) + '"', 'Cache-Control': 'no-store' })
            await pipeline(createReadStream(file), res)
          } catch { if (!res.headersSent) return reply(404, { error: '找不到更新包。' }) }
          return
        }
        if (!sameOrigin || req.method !== 'POST' || req.headers['content-type'] !== 'application/octet-stream')
          return reply(403, { error: '只能从本机开发测试访问联机管理。' })
        if (Number(req.headers['content-length']) > maxUpdateBytes) return reply(413, { error: '更新包超过大小上限。' })
        if (releaseBusy() || updateBusy() || readQueuedRelease()) return reply(409, { error: '请等当前构建或联机发布完成。' })
        const complete = startTask('install')
        if (!complete) return
        update = { phase: 'installing' }
        const job = randomUUID()
        const dir = path.join(updateDir, '.install-' + job)
        const backup = path.join(updateDir, '.backup-' + job)
        let restart = false
        let installed = false
        let requestedVersion
        try {
          await mkdir(dir, { recursive: true })
          const manifest = await receiveUpdate(req, dir)
          requestedVersion = manifest.version
          const release = path.join(dir, 'release')
          const active = readReleaseState('active')
          const current = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
          await hydrateUpdateFiles({ manifest, root: projectRoot, release: active && releaseDirectory(active.id),
            drafts: releasesRoot, dir, version: current?.version })
          const incomingDrafts = readJson(path.join(dir, 'drafts', 'challenge-drafts.json'))
          if (incomingDrafts || manifest.removed?.includes('drafts/challenge-drafts.json')) {
            retainProtectedChallenges(challengeDrafts().levels, incomingDrafts?.levels ?? [], incomingDrafts?.pages)
          }
          const content = readJson(path.join(release, 'content.json'))
          if (content?.id !== manifest.id || content?.version !== manifest.version) throw Error('更新包的联机版本资料不一致。')
          if (current?.id === content.id) throw Error('这一个更新包已经安装。')
          if (/^\d{14}$/.test(current?.version) && current.version > content.version) throw Error('更新包早于当前联机版本。')
          prepareDestinationRestrictions(release, content, active?.id, Number(req.headers['x-tsod-skin-sexiness-limit']))
          if (active) await carryR2Downloads(release, readJson(path.join(releaseDirectory(active.id), downloadsManifestName)))
          const previousLock = await readFile(path.join(projectRoot, 'package-lock.json'))
          const nextLock = await readFile(path.join(dir, 'source', 'package-lock.json'))
          const dependencyUpdate = !previousLock.equals(nextLock)
          if (dependencyUpdate) await installDependencies(path.join(dir, 'source'))
          const { validatePublishedContent } = await import(pathToFileURL(path.join(release, 'server', 'rooms.js')).href)
          validatePublishedContent()
          await server.watcher?.close()
          restart = typeof server.restart === 'function'
          await installUpdateFiles({ root: projectRoot, drafts: releasesRoot, dir, backup, dependencyUpdate, removed: manifest.removed, commit: async () => {
            if (readQueuedRelease() || readReleaseState('active')?.id !== active?.id) throw Error('发布状态已变化，请刷新后重试。')
            const destination = releaseDirectory(content.id)
            await mkdir(releasesRoot, { recursive: true })
            await rename(release, destination)
            try {
              clearReleaseState('last-error')
              writeReleaseState('pending', { id: content.id })
            } catch (error) {
              await rename(destination, release)
              throw error
            }
          } })
          installed = true
          try { clearReleaseState('last-install-error') } catch (error) { console.error(error) }
          const activated = activateIfStopped(content.id)
          update = undefined
          const { decks, times, deckTools, activity, arenaTrainingOpen, matchRewards, missionRewards,
            effectAssignments, skinClassifications } = content
          try {
              writeReleaseState(releaseSettingsState, { times: times ?? { first: 15, early: 30, later: 60 },
                deckTools: deckTools ?? { evaluate: false, recommend: false }, arenaTrainingOpen: arenaTrainingOpen ?? true,
                activity, matchRewards, missionRewards })
              if (Array.isArray(decks)) writeReleaseState('native-example-decks', { revision: randomUUID(), decks })
              if (effectAssignments) writeReleaseState('native-effect-drafts', effectAssignments)
          } catch (error) { console.error('Save shared update settings:', error.message) }
          return reply(200, { version: manifest.version, activated, settings: { decks, times, deckTools, activity, arenaTrainingOpen,
            matchRewards, missionRewards, effectAssignments, skinClassifications } })
        } catch (error) {
          update = undefined
          // The file watcher must restart even after a rollback. Keep the
          // original failure available across the reload and subsequent jobs.
          const failure = { version: requestedVersion, time: Date.now(), message: error.message }
          try { writeReleaseState('last-install-error', failure) }
          catch (saveError) { console.error('Cannot save installation failure:', saveError, failure) }
          if (!res.destroyed) return reply(400, { error: error.message })
        } finally {
          // Finish the response before the local development server reloads.
          if (restart) setTimeout(() => { void server.restart().catch(error => console.error('Reload local test server:', error)) }, 750)
          await rm(dir, { recursive: true, force: true }).catch(error => console.error('Clean update staging:', error))
          if (installed) await rm(backup, { recursive: true, force: true }).catch(error => console.error('Clean update backup:', error))
          try { complete({ kind: 'install', phase: installed ? 'ready' : 'error' }) }
          catch (error) { console.error('Save shared install status:', error.message) }
        }
        return
      }
      if (!local ||
          !sameOrigin || req.method !== 'POST' ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
        return reply(403, { error: '只能从本机开发测试访问联机管理。' })
      }
      try {
        let size = 0
        const chunks = []
        for await (const chunk of req) {
          size += chunk.length
          if (size > (pathname === route ? 16 * 1024 : 512) * 1024) return reply(413, { error: '发布配置过大。' })
          chunks.push(chunk)
        }
        let request = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (nativeDefaults && ['publish', 'build-server-update', 'build-private-server-package'].includes(request?.command))
          request = { ...nativeDefaults(), ...request }
        if (pathname === accountRoute) return reply(200, await localOnlineAccountRequest(request))
        if (request?.command === 'card-statistics') return reply(200, { sources: readCardStatistics() })
        if (request?.command === 'sync-legacy-skin-limit') {
          rememberLegacySkinLimit(request.limit)
          return reply(200, { saved: true })
        }
        if (request?.command === 'online-match-statistics') return reply(200, { snapshot: readOnlineMatchStatistics() })
        if (request?.command === 'reset-online-match-statistics') {
          resetOnlineMatchStatistics(request.mode)
          return reply(200, { snapshot: readOnlineMatchStatistics() })
        }
        if (request?.command === 'record-training-card-statistics') {
          writeCardStatistics('training', [request.entry])
          return reply(200, { saved: true })
        }
        if (request?.command === 'reset-card-statistics') {
          resetCardStatistics(request.id)
          return reply(200, { sources: readCardStatistics() })
        }
        if (request?.command === 'reset-card-statistics-mode') {
          resetCardStatisticsMode(request.mode)
          return reply(200, { sources: readCardStatistics() })
        }
        if (request?.command === 'ai-experience-status') {
          const stored = readReleaseState(onlineAiExperienceState)
          const games = stored?.version === 1 && Array.isArray(stored.profiles) ? stored.profiles.flatMap(entry => {
            if (!Array.isArray(entry) || typeof entry[0] !== 'string') return []
            const count = entry[1]?.liveGames ?? entry[1]?.games
            return Number.isSafeInteger(count) && count > 0 ? [[entry[0], count]] : []
          }) : []
          return reply(200, { games })
        }
        if (request?.command === 'skin-registration-backup') {
          const stored = readReleaseState(skinRegistrationState)
          if (stored) return reply(200, stored)
          if (request.seed !== undefined) {
            if (!validSkinRegistration(request.seed)) return reply(400, { error: '皮肤登记数据格式无效。' })
            const snapshot = { revision: randomUUID(), registration: request.seed }
            writeReleaseState(skinRegistrationState, snapshot)
            return reply(200, snapshot)
          }
          const active = readReleaseState('active')
          const content = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
          const registration = Array.isArray(content?.skins) ? {
            skins: content.skins, removedIds: content.removedSkinIds, order: content.skinOrder,
          } : null
          return reply(200, { revision: null, registration: registration ?? (nativeDefaults && {
            skins: nativeDefaults().skins, removedIds: [], order: [],
          }) })
        }
        if (request?.command === 'shared-skin-classifications') return reply(200, { classifications: readReleaseState(skinClassificationState) ?? {},
          defaults: request.defaults === true ? nativeDefaults?.().skinClassifications : undefined })
        if (request?.command === 'save-shared-skin-classifications') {
          const changes = request.classifications
          if (!changes || typeof changes !== 'object' || Array.isArray(changes) || Object.entries(changes).length > 1000 ||
              Object.entries(changes).some(([artwork, item]) => !artwork.trim() || artwork.length > 120 || !item ||
                !Number.isInteger(item.sexiness) || item.sexiness < 1 || item.sexiness > 10 ||
                item.gender !== undefined && !['male', 'female', 'mixed', 'nonHuman'].includes(item.gender) ||
                item.englishName !== undefined && (typeof item.englishName !== 'string' || item.englishName.length > 60)))
            return reply(400, { error: '牌手皮肤分级或英文名无效。' })
          const classifications = { ...readReleaseState(skinClassificationState), ...changes }
          writeReleaseState(skinClassificationState, classifications)
          return reply(200, { classifications })
        }
        if (request?.command === 'card-text-draft') return reply(200, { ...cardTextDraft(),
          cards: request.catalogue === true ? nativeDefaults?.().releaseChoices?.cards : undefined })
        if (request?.command === 'save-card-text') {
          if (!validCardTextId(request.id)) return reply(400, { error: '卡牌编号无效。' })
          const current = cardTextDraft()
          if (current.revision !== request.revision) return reply(409, { error: '文案已在另一窗口更新，请重新读取。' })
          const entry = cleanCardTextEntry(request.entry)
          const entries = { ...current.entries }
          if (Object.keys(entry).length) entries[request.id] = entry
          else delete entries[request.id]
          const snapshot = { revision: randomUUID(), entries }
          writeReleaseState(cardTextState, snapshot)
          return reply(200, snapshot)
        }
        if (request?.command === 'save-skin-registration') {
          if (!validSkinRegistration(request.registration)) return reply(400, { error: '皮肤登记数据格式无效。' })
          const current = readReleaseState(skinRegistrationState)
          if ((current?.revision ?? null) !== request.revision) return reply(409, { error: '登记已在另一窗口更新，已重新读取，请重试。' })
          const snapshot = { revision: randomUUID(), registration: request.registration }
          writeReleaseState(skinRegistrationState, snapshot)
          return reply(200, snapshot)
        }
        if (request?.command === 'skin-artwork-revisions') {
          const revisions = Object.fromEntries(readdirSync(skinArtworkDirectory, { withFileTypes: true })
            .filter(file => file.isFile() && /\.(png|webp|jpe?g)$/.test(file.name))
            .flatMap(file => {
              const stat = statSync(path.join(skinArtworkDirectory, file.name), { throwIfNoEntry: false })
              return stat ? [[file.name, stat.size + '-' + stat.mtimeMs + '-' + stat.ctimeMs]] : []
            }))
          return reply(200, { revisions })
        }
        if (request?.command === 'plaza-draft') {
          const draft = plazaDraft()
          return reply(200, { ...draft, layout: draft.layout ?? nativeDefaults?.().defaultPlazaLayout })
        }
        if (request?.command === 'organize-plaza-layout' && organizePlaza) {
          const layout = request.layout
          if (!Array.isArray(layout?.tables) || layout.tables.length > 24 || layout.tables.some(table =>
            !Number.isFinite(table?.x) || !Number.isFinite(table?.y) || table.x < 0 || table.x > 1 || table.y < 0 || table.y > 1))
            return reply(400, { error: '无效的广场布局。' })
          return reply(200, { layout: organizePlaza(layout) })
        }
        if (request?.command === 'bug-report-list') return reply(200, { reports: bugReports.list() })
        if (request?.command === 'bug-report-read' || request?.command === 'bug-report-fixed') {
          if (!validBugReportId(request.id)) return reply(400, { error: '故障报告编号无效。' })
          if (request.command === 'bug-report-read') {
            const report = bugReports.read(request.id)
            return report ? reply(200, report) : reply(404, { error: '这份故障报告已不存在。' })
          }
          bugReports.remove(request.id)
          return reply(200, { reports: bugReports.list() })
        }
        if (request?.command === 'plaza-queue-status') {
          const running = activeServer()
          return reply(200, { queue: running?.plazaQueue, applied: running?.plazaQueueApplied })
        }
        if (request?.command === 'plaza-queue-set') {
          const running = activeServer()
          if (!running?.instance || !Array.isArray(running.plazaQueue)) return reply(409, { error: '运行中的联机服暂未提供人机队列管理。' })
          if (!validQueue(request.order)) return reply(400, { error: '人机队列无效。' })
          const id = randomUUID()
          writeReleaseState('plaza-queue-update', { id, instance: running.instance, order: request.order, until: Date.now() + 8000 })
          return reply(200, { id })
        }
        if (request?.command === 'native-installer-status') return reply(200, nativeInstaller.status())
        if (request?.command === 'native-delta-status') return reply(200, await nativeDelta.status())
        if (request?.command === 'open-native-delta-folder') {
          if (process.platform !== 'win32') return reply(400, { error: '此功能需要 Windows 资源管理器。' })
          const { job } = await nativeDelta.status()
          if (job?.phase !== 'ready') return reply(404, { error: '未找到原生增量包。' })
          const folder = path.join(nativeDeltaOutput, nativeUpdatePair(job.from, job.to))
          if (job.result?.directory !== folder || !statSync(folder, { throwIfNoEntry: false })?.isDirectory())
            return reply(404, { error: '未找到原生增量包目录。' })
          await new Promise((resolve, reject) => {
            const child = spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore' })
            child.once('error', () => reject(Error('无法打开 Windows 资源管理器。')))
            child.once('spawn', () => { child.unref(); resolve() })
          })
          return reply(200, { opened: true })
        }
        if (request?.command === 'shared-example-decks') return reply(200, { draft: readReleaseState('native-example-decks') ?? null })
        if (request?.command === 'save-shared-example-decks') {
          const decks = request.decks
          if (!Array.isArray(decks) || !decks.length || decks.length > 500 || new Set(decks.map(deck => deck?.id)).size !== decks.length ||
              decks.some(deck => typeof deck?.id !== 'string' || !/^[\w-]{1,80}$/.test(deck.id) ||
                typeof deck.name !== 'string' || !deck.name.trim() || deck.name.length > 60 ||
                !Array.isArray(deck.units) || !Array.isArray(deck.cards))) return reply(400, { error: '示例套牌数据无效。' })
          const { exampleDeckError, withoutExampleSkin } = await server.ssrLoadModule('/src/data/exampleDecks.ts')
          for (const deck of decks) {
            const error = exampleDeckError(deck, decks)
            if (error) return reply(400, { error })
          }
          const current = readReleaseState('native-example-decks')
          if ((current?.revision ?? '') !== request.revision) return reply(409, { error: '示例套牌已在另一端修改，请重新打开编辑器。' })
          const draft = { revision: randomUUID(), decks: decks.map(withoutExampleSkin) }
          writeReleaseState('native-example-decks', draft)
          return reply(200, { draft })
        }
        if (request?.command === 'shared-effect-assignments') return reply(200, { assignments: readReleaseState('native-effect-drafts') ?? null })
        if (request?.command === 'save-shared-effect-assignments') {
          const { normalizeEffectAssignments } = await server.ssrLoadModule('/src/ui/presentation/visualEffects.ts')
          const { changes, initial } = request
          if (!changes || typeof changes !== 'object' || Array.isArray(changes) || Object.keys(changes).length > 3000 ||
              initial && (typeof initial !== 'object' || Array.isArray(initial) || Object.keys(initial).length > 3000))
            return reply(400, { error: '战斗特效分配有误。' })
          const base = readReleaseState('native-effect-drafts') ?? initial
          const assignments = normalizeEffectAssignments({ ...base, ...changes })
          writeReleaseState('native-effect-drafts', assignments)
          return reply(200, { assignments })
        }
        if (request?.command === 'native-installer-start' || request?.command === 'native-delta-start') {
          try {
            if (request.command === 'native-installer-start') return reply(202, nativeInstaller.start(request))
            return reply(202, await nativeDelta.start(request))
          } catch (error) { return reply(409, { error: error.message }) }
        }
        if (request?.command === 'server-idle') return reply(200, { settings: readIdleSettings() })
        if (request?.command === 'shared-release-settings') return reply(200, { settings: sharedReleaseSettings(),
          saved: !!readReleaseState(releaseSettingsState) })
        if (request?.command === 'shared-restriction-policy') {
          const native = nativeDefaults?.()
          const active = readReleaseState('active')
          const content = validRelease(active?.id) && readJson(path.join(releaseDirectory(active.id), 'content.json'))
          return reply(200, { policy: readReleaseState(restrictionDraftState) ?? null,
            cards: native?.releaseChoices?.cards, skins: native?.skins,
            scores: content?.skinSexinessScores, activeRestrictions: active?.id && effectiveReleaseRestrictions(active.id, content) })
        }
        if (request?.command === 'save-shared-restriction-policy') return reply(200, { policy: saveRestrictionPolicy(request.policy) })
        if (request?.command === 'save-native-release-settings') {
          const check = checkReleaseExtras ?? (await server.ssrLoadModule('/src/data/sharedReleaseConfiguration.ts')).checkSharedReleaseExtras
          return reply(200, { settings: saveSharedReleaseSettings(request.settings, sharedReleaseSettings(), request.seed, check) })
        }
        if (request?.command === 'server-bot-search') return reply(200, { depth: readBotSearchDepth(), maxDepth: botSearchMaxDepth })
        if (request?.command === 'server-bot-benchmark') return reply(200, benchmark.status('bot'))
        if (request?.command === 'server-bot-benchmark-cancel') return reply(200, benchmark.cancel('bot'))
        if (request?.command === 'server-bot-benchmark-start-all') {
          const { tables } = request
          if (!Number.isInteger(tables) || tables < 1 || tables > 24) return reply(400, { error: '请输入 1 至 24 桌。' })
          const result = benchmark.start({ tables })
          return result ? reply(200, result) : reply(409, { error: '设备标准压测正在运行。' })
        }
        if (request?.command === 'server-bot-benchmark-start' || request?.command === 'server-bot-benchmark-report') {
          const { depth, tables } = request
          if (!validBotSearchDepth(depth) || !Number.isInteger(tables) || tables < 1 || tables > 24) {
            return reply(400, { error: '请输入有效的 Bot 深度和 1 至 24 桌。' })
          }
          if (request.command === 'server-bot-benchmark-report') return reply(200, readBotBenchmarkReport({ depth, tables }))
          const result = benchmark.start({ depth, tables })
          return result ? reply(200, result) : reply(409, { error: '设备标准压测正在运行。' })
        }
        if (request?.command === 'save-server-bot-search') {
          if (!validBotSearchDepth(request.depth)) return reply(400, { error: 'Bot 试算深度必须是 0 至 ' + botSearchMaxDepth + ' 的整数。' })
          writeReleaseState('server-bot-search', { depth: request.depth })
          return reply(200, { depth: request.depth, maxDepth: botSearchMaxDepth })
        }
        if (request?.command === 'server-port') return reply(200, readOnlinePortSettings())
        if (request?.command === 'save-server-port') {
          if (!validOnlinePort(request.port)) return reply(400, { error: '端口必须为 1 至 65535 的整数。' })
          if (activeServer() && request.port !== readOnlinePortSettings().configuredPort) {
            return reply(409, { error: '请先停止联机服，再修改端口。' })
          }
          writeReleaseState('server-port', { port: request.port })
          return reply(200, readOnlinePortSettings())
        }
        if (request?.command === 'r2-settings') return reply(200, await inspectR2Settings())
        if (request?.command === 'save-r2-settings') {
          if (building || savingDownloads || distribution?.phase === 'running' || r2Sync?.phase === 'uploading') return reply(409, { error: '请等当前发布或设置保存完成后再操作。' })
          savingDownloads = true
          try {
            const settings = await saveR2Settings(request.settings)
            distribution = undefined
            r2Sync = undefined
            return reply(200, settings)
          }
          finally { savingDownloads = false }
        }
        if (request?.command === 'save-server-idle') {
          const result = validateIdleSettings(request.settings)
          if (result.error) return reply(400, { error: result.error })
          writeReleaseState('server-idle', result.settings)
          return reply(200, { settings: result.settings })
        }
        if (request?.command === 'server-load') {
          const running = activeServer()
          return reply(200, { load: running?.load, applied: running?.limits, benchmark: benchmark.status(),
            networkReady: !!running?.networkProbe, networkProbe: networkProbeStatus(running?.instance),
            limits: readReleaseState('server-limits') ?? { maxMatches: null, maxAiTables: null } })
        }
        if (request?.command === 'server-network-probe-start') {
          const running = activeServer()
          if (!running?.networkProbe) return reply(409, { error: '请先启动或重启联机服。' })
          if (typeof request.address !== 'string' || !URL.canParse(request.address)) {
            return reply(400, { error: '请输入联机服的完整网页地址。' })
          }
          return reply(200, openNetworkProbe(running.instance, request.address))
        }
        if (request?.command === 'server-benchmark-start') {
          const result = benchmark.start()
          return result ? reply(200, result) : reply(409, { error: 'Bot 智商压测正在运行。' })
        }
        if (request?.command === 'server-benchmark-cancel') return reply(200, benchmark.cancel())
        if (request?.command === 'server-limits') {
          const { maxMatches, maxAiTables, cpuThreshold = null, memoryThresholdMiB = null } = request.limits ?? {}
          const limit = (value, min, max) => value === null || Number.isSafeInteger(value) && value >= min && value <= max
          if (!limit(maxMatches, 1, 10000) || !limit(maxAiTables, 0, 24) || !limit(cpuThreshold, 1, 100) ||
            !limit(memoryThresholdMiB, 1, 1048576)) return reply(400, { error: '服务器负荷限额无效。' })
          const limits = { maxMatches, maxAiTables, cpuThreshold, memoryThresholdMiB }
          writeReleaseState('server-limits', limits)
          return reply(200, { limits })
        }
        if (request?.command === 'save-plaza-draft') {
          const layout = request.layout
          const entrances = ['casual', 'ranked', 'arena', 'activity']
          const point = value => Number.isFinite(value?.x) && value.x >= 0 && value.x <= 1 &&
            Number.isFinite(value?.y) && value.y >= 0 && value.y <= 1
          const ruleFlags = ['showHand', 'extraTurn', 'claimWin', 'recycle']
          const validWalkerCount = count => Number.isInteger(count) && count >= 0 && count <= 20
          const validFourSymbolRules = rules => Number.isInteger(rules?.threshold) && rules.threshold % 1000 === 0 &&
            rules.threshold >= 1000 && rules.threshold <= 100000 && Number.isInteger(rules.seconds) &&
            rules.seconds >= 5 && rules.seconds <= 120 && ruleFlags.every(flag => typeof rules[flag] === 'boolean')
          if (!validWalkerCount(layout?.walkers) ||
              (layout.gameHallWalkers !== undefined && !validWalkerCount(layout.gameHallWalkers)) ||
              !Array.isArray(layout.tables) || layout.tables.length > 24 || layout.tables.some(table =>
                !Number.isSafeInteger(table?.id) || table.id <= 0 ||
                (table.ai !== undefined && typeof table.ai !== 'boolean') ||
                (table.team !== undefined && (typeof table.team !== 'boolean' || !!table.game)) ||
                (table.mode !== undefined && !['classic', 'arena', 'activity'].includes(table.mode)) ||
                (table.game !== undefined && (!['four-symbols', 'bluff-cards', 'harbor-signals', 'round-table'].includes(table.game) || table.ai || table.mode !== undefined)) ||
                (table.fourSymbolRules !== undefined && (table.game !== 'four-symbols' || !validFourSymbolRules(table.fourSymbolRules))) ||
                !Number.isFinite(table.x) || table.x < .08 || table.x > .92 ||
                !Number.isFinite(table.y) || table.y < .12 || table.y > .88) ||
              new Set(layout.tables.map(table => table.id)).size !== layout.tables.length ||
              (layout.queueOrder !== undefined && !validQueue(layout.queueOrder)) ||
              (layout.entrances !== undefined && entrances.some(id => !point(layout.entrances?.[id]))) ||
              (layout.dwell !== undefined && (!Number.isInteger(layout.dwell?.min) || !Number.isInteger(layout.dwell?.max) ||
                layout.dwell.min < 1 || layout.dwell.max > 600 || layout.dwell.min > layout.dwell.max))) {
            return reply(400, { error: '广场布局无效。' })
          }
          const draft = { layout: {
            walkers: layout.walkers,
            ...(layout.gameHallWalkers !== undefined && { gameHallWalkers: layout.gameHallWalkers }),
            tables: layout.tables.map(({ id, x, y, ai, team, mode, game, fourSymbolRules }) =>
              ({ id, x, y, ...(ai && { ai }), ...(team && { team }), ...(mode && { mode }), ...(game && { game }),
                ...(fourSymbolRules && { fourSymbolRules: Object.fromEntries([...ruleFlags, 'threshold', 'seconds']
                  .map(key => [key, fourSymbolRules[key]])) }) })),
            ...(layout.entrances && { entrances: Object.fromEntries(entrances.map(id => {
              const { x, y } = layout.entrances[id]
              return [id, { x, y }]
            })) }),
            ...(layout.dwell && { dwell: { min: layout.dwell.min, max: layout.dwell.max } }),
            ...(layout.queueOrder && { queueOrder: layout.queueOrder }),
          } }
          writeReleaseState('plaza-draft', draft)
          return reply(200, draft)
        }
        if (request?.command === 'challenge-drafts') return reply(200, challengeDrafts())
        if (request?.command === 'save-challenge-drafts') {
          try { return reply(200, saveChallengeDrafts(request)) }
          catch (error) { return reply(error.status ?? 409, { error: error.message }) }
        }
        const pending = readQueuedRelease()
        const active = readReleaseState('active')
        const switchingRelease = () => {
          if (!pending) return false
          const transition = activeServer()?.releaseProgress
          return readForcedRelease(pending.id) || transition?.id === pending.id && transition?.restartAt !== undefined
        }
        const installerRunning = doing('installer') || installer?.phase === 'building'
        const distributionRunning = distribution?.phase === 'running'
        if (request?.command === 'sync-r2-media') {
          if (!active) return reply(409, { error: '请先启用一个联机版本。' })
          if (releaseBusy() || updateBusy() || pending) return reply(409, { error: '请等当前构建或联机发布完成。' })
          r2Sync = { phase: 'uploading' }
          const releaseDir = releaseDirectory(active.id)
          void (async () => {
            const config = await readR2Credentials()
            if (!config) throw new Error('请先保存并启用 R2 上传。')
            const previousManifest = readJson(path.join(releaseDir, downloadsManifestName))
            const result = await publishR2Downloads({ config, releaseDir, previousManifest, replace: true,
              progress: counts => { r2Sync = { phase: 'uploading', ...counts } } })
            r2Sync = { phase: 'ready', uploaded: result.uploaded, unchanged: result.unchanged }
          })().catch(error => { r2Sync = { phase: 'error', error: error.message } })
          return reply(202, r2Sync)
        }
        if (request?.command === 'open-private-server-package-folder' || request?.command === 'open-server-update-folder' ||
            request?.command === 'open-server-update-baseline-folder') {
          if (process.platform !== 'win32') return reply(400, { error: '请在 Windows 本地测试端打开包所在文件夹。' })
          const privateServer = request.command === 'open-private-server-package-folder'
          const isBaseline = request.command === 'open-server-update-baseline-folder'
          const entry = readReleaseState(isBaseline ? exportedBaselineState : privateServer ? 'private-server-package' : 'server-update-package')
          const missing = isBaseline ? '找不到导出的基准清单，请重新导出。' :
            privateServer ? '找不到私服开服包，请重新生成。' : '找不到服务器更新包，请重新制作。'
          if (!entry || !/^\d{14}$/.test(entry.version) ||
              (isBaseline ? request.version !== entry.version : !validRelease(entry.id) || request.id !== entry.id))
            return reply(404, { error: missing })
          const file = isBaseline ? baselinePath(entry.version) : privateServer ? privatePackagePath(entry) : packagePath(entry)
          if (!statSync(file, { throwIfNoEntry: false })?.isFile())
            return reply(404, { error: missing })
          await new Promise((resolve, reject) => {
            const explorer = spawn('explorer.exe', ['/select,"' + file + '"'], {
              detached: true, stdio: 'ignore', windowsVerbatimArguments: true,
            })
            explorer.once('error', () => reject(new Error('无法打开 Windows 资源管理器。')))
            explorer.once('spawn', () => { explorer.unref(); resolve() })
          })
          return reply(200, { opened: true })
        }
        if (request?.command === 'build-private-server-package') {
          if (releaseBusy() || updateBusy() || pending) return reply(409, { error: '请等当前构建或联机发布完成。' })
          if (process.platform !== 'win32') return reply(400, { error: '请在 Windows 本地测试端生成私服开服包。' })
          const published = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
          const content = privateServerContent(published, randomUUID())
          const entry = { id: content.id, version: content.version }
          const job = path.join(updateDir, '.private-' + content.id)
          const complete = startTask('private')
          if (!complete) return
          privateBuild = { phase: 'building' }
          void stagePrivateServer(projectRoot, job)
            .then(async root => {
              await buildRelease(content, { dir: path.join(root, 'online-releases', content.id), source: root })
              await makePrivateServerZip({ job, root, content, output: privatePackagePath(entry) })
              writeReleaseState('private-server-package', { ...entry, bytes: statSync(privatePackagePath(entry)).size })
              privateBuild = undefined
            })
            .catch(error => { privateBuild = { phase: 'error', error: error.message } })
            .finally(async () => {
              await rm(job, { recursive: true, force: true }).catch(error => console.error('Clean private server build:', error))
              try { complete({ kind: 'private', ...(privateBuild ?? { phase: 'ready' }) }) }
              catch (error) { console.error('Save shared private build status:', error.message) }
            })
          return reply(202, { id: content.id })
        }
        if (request?.command === 'server-update-vps-baseline') {
          const version = readReleaseState(exportedBaselineState)?.version
          return reply(200, { baseline: readReleaseState(savedVpsBaselineState) ?? null,
            exportedVersion: /^\d{14}$/.test(version) && statSync(baselinePath(version), { throwIfNoEntry: false })?.isFile() ? version : undefined })
        }
        if (request?.command === 'export-server-update-baseline') {
          if (releaseBusy() || updateBusy() || pending) return reply(409, { error: '请等当前构建或联机发布完成。' })
          if (!active) return reply(409, { error: '请先启用一个联机版本。' })
          const release = releaseDirectory(active.id)
          const content = readJson(path.join(release, 'content.json'))
          if (!/^\d{14}$/.test(content?.version)) return reply(409, { error: '找不到当前联机版本。' })
          const baseline = await makeUpdateBaseline({ root: projectRoot, release, drafts: releasesRoot, content })
          const { version } = baseline
          const file = baselinePath(version)
          const temporary = file + '.' + randomUUID() + '.tmp'
          await mkdir(baselineDir, { recursive: true })
          try {
            await writeFile(temporary, JSON.stringify(baseline) + '\n', { flag: 'wx' })
            if (readReleaseState('active')?.id !== active.id || readQueuedRelease() || updateBusy() || releaseBusy())
              return reply(409, { error: '联机版本已变化，请重新导出基准。' })
            await rename(temporary, file)
            writeReleaseState(exportedBaselineState, { version })
            return reply(200, { version })
          } finally { await rm(temporary, { force: true }) }
        }
        if (request?.command === 'save-server-update-vps-baseline') {
          // Builds use their own request.baseline snapshot. Import only updates the next local selection.
          const baseline = normalizeUpdateBaseline(request.baseline)
          writeReleaseState(savedVpsBaselineState, baseline)
          return reply(200, { baseline })
        }
        if (request?.command === 'mark-server-update-installed') {
          if (updateBusy()) return reply(409, { error: '请等当前构建或联机发布完成。' })
          const entry = readReleaseState('server-update-package')
          const candidate = readReleaseState(nextVpsBaselineState)
          if (!entry?.baseVersion || !validRelease(entry.id) || request.id !== entry.id ||
              candidate?.id !== entry.id || candidate.baseline?.version !== entry.version)
            return reply(409, { error: '找不到这个增量包对应的基准清单，请重新制作。' })
          writeReleaseState(savedVpsBaselineState, candidate.baseline)
          return reply(200, { baseline: candidate.baseline })
        }
        if (request?.command === 'build-server-update') {
          // Packaging has its own source snapshot and never replaces the queued release.
          if (releaseBusy() || updateBusy() || pending?.holding || switchingRelease()) return reply(409, { error: '请等当前构建或联机发布完成。' })
          const content = { ...prepareContent(randomUUID(), { ...request, restrictions: { cards: [], skins: [] }, restrictionPolicy: undefined }, active?.id),
            keepDestinationRestrictions: true }
          if (request.skinClassifications && typeof request.skinClassifications === 'object' && !Array.isArray(request.skinClassifications))
            content.skinClassifications = request.skinClassifications
          const dir = path.join(updateDir, '.build-' + content.id)
          const source = path.join(dir, 'source')
          const drafts = path.join(dir, 'drafts')
          const release = path.join(dir, 'release')
          const releasePlaza = active?.id && readJson(path.join(releaseDirectory(active.id), 'content.json'))?.plaza
          const complete = startTask('update')
          if (!complete) return
          update = { phase: 'building' }
          void snapshotUpdateInputs(projectRoot, releasesRoot, dir)
            .then(() => {
              content.plaza = readJson(path.join(drafts, 'plaza-draft.json'))?.layout ?? releasePlaza
              return buildRelease(content, { dir: release, source })
            })
            .then(async () => {
              const entry = { id: content.id, version: content.version, baseVersion: request.baseline?.version }
              let targetBaseline
              const bytes = await makeUpdatePackage({ root: source, release, drafts, content, output: packagePath(entry), baseline: request.baseline,
                captureBaseline: snapshot => { targetBaseline = snapshot } })
              if (entry.baseVersion) writeReleaseState(nextVpsBaselineState, { id: entry.id, baseline: targetBaseline })
              writeReleaseState('native-update-target', { id: entry.id, version: entry.version, content, baseline: {
                version: targetBaseline.version, files: targetBaseline.files.filter(file => file.name.startsWith('source/')),
              } })
              writeReleaseState('server-update-package', { ...entry, bytes, canMarkInstalled: !!entry.baseVersion })
              update = undefined
            })
            .catch(error => { update = { phase: 'error', error: error.message } })
            .finally(async () => {
              await rm(dir, { recursive: true, force: true }).catch(error => console.error('Clean update build:', error))
              try { complete({ kind: 'update', ...(update ?? { phase: 'ready' }) }) }
              catch (error) { console.error('Save shared server update status:', error.message) }
            })
          return reply(202, { id: content.id })
        }
        if (['inspect-player-installer', 'publish-player-installer', 'delete-player-installer'].includes(request?.command)) {
          if (building || savingDownloads || installerRunning || distributionRunning || updateBusy()) return reply(409, { error: '请等当前打包或上传完成。' })
          const previous = distribution
          const { command, key } = request
          distribution = { ...previous, phase: 'running', step: 'checking', error: undefined, message: undefined }
          void (async () => {
            const config = await readR2Credentials()
            if (!config) throw new Error('请先保存并启用 R2 上传。')
            if (command === 'publish-player-installer') {
              const { uploaded, removedArchives, failedArchives, archiveError, ...result } = await publishR2Installer(config, localInstallerFile, {
                pruneArchives: request.pruneArchives === true,
                progress: step => { distribution = { ...distribution, step } },
              })
              const message = uploaded ? '新安装包已发布。' : '安装包内容相同，已跳过上传。'
              const cleanup = removedArchives === undefined ? '' : '已清理 ' + removedArchives + ' 个旧安装包。'
              const warning = archiveError ?? (failedArchives ? failedArchives + ' 个旧安装包删除失败，可在历史安装包中重试。' : '')
              distribution = { phase: 'ready', origin: config.downloadOrigin, ...result, message: message + cleanup + warning }
              return
            }
            if (command === 'delete-player-installer') await deleteR2Installer(config, key)
            const result = await inspectR2Installer(config, localInstallerFile)
            distribution = { phase: 'ready', origin: config.downloadOrigin, ...result,
              archives: await listR2Installers(config),
              message: command === 'delete-player-installer' ? '已删除选中的历史安装包。' : undefined }
          })().catch(error => { distribution = { ...previous, phase: 'error', error: error.message, message: undefined } })
          return reply(202, distribution)
        }
        if (request?.command === 'build-player-installer') {
          if (releaseBusy() || pending || installerRunning || distributionRunning || updateBusy()) return reply(409, { error: '请等当前构建或联机发布完成。' })
          if (!active) return reply(409, { error: '请先发布并启用一个联机版本，再制作安装包。' })
          const dir = releaseDirectory(active.id)
          const sourceVersion = readJson(path.join(dir, 'content.json'))?.version ?? active.id.slice(0, 8)
          const complete = startTask('installer', { sourceVersion, step: 'preparing' })
          if (!complete) return
          installer = { phase: 'building', step: 'preparing', sourceVersion }
          void buildPlayerInstaller({ assetsDirectory: path.join(dir, 'client', 'assets') },
            step => {
              installer = { ...installer, step }
              try { complete({ kind: 'installer', ...installer }) }
              catch (error) { console.error('Save shared installer progress:', error.message) }
            })
            .then(result => { installer = { phase: 'ready', sourceVersion, result }; distribution = undefined })
            .catch(error => { installer = { phase: 'error', sourceVersion, error: error.message } })
            .finally(() => {
              try { complete({ kind: 'installer', ...installer }) }
              catch (error) { console.error('Save shared installer status:', error.message) }
            })
          return reply(202, installer)
        }
        if (request?.command === 'activate-offline-release') {
          if (!pending || request.id !== pending.id || pending.holding || releaseBusy() || updateBusy())
            return reply(409, { error: '待发布版本已变化或正在构建，请刷新后重试。' })
          const complete = startTask('activate')
          if (!complete) return
          try {
            if (!activateOffline(request.id)) return reply(409, { error: '联机服正在运行或启动中，请等待自动切换。' })
            return reply(200, { id: request.id })
          } finally { complete({ kind: 'activate', phase: 'ready' }) }
        }
        if (request?.command === 'force-release') {
          const heartbeat = activeServer()
          if (!pending || pending.holding || !validRelease(request.id) || request.id !== pending.id || releaseBusy() || updateBusy()) {
            return reply(409, { error: '待发布版本已变化，请查看当前发布状态后重试。' })
          }
          if (!heartbeat?.forceRelease || !heartbeat.instance) return reply(409, { error: '请先启动支持强制更新的联机服。' })
          if (readForcedRelease(pending.id) || heartbeat.releaseProgress?.id === pending.id && heartbeat.releaseProgress.restartAt !== undefined) {
            return reply(409, { error: '联机服已进入切换阶段，请等切换完成。' })
          }
          requestForcedRelease(pending.id, heartbeat.instance)
          return reply(202, { id: pending.id })
        }
        if (request?.command === 'status') {
          rememberLegacySkinLimit(request.legacySkinLimit)
          const heartbeat = readReleaseState('running')
          const content = active && readJson(path.join(releaseDirectory(active.id), 'content.json'))
          const downloads = active && readJson(path.join(releaseDirectory(active.id), downloadsManifestName))
          const pendingVersion = pending?.id && readJson(path.join(releaseDirectory(pending.id), 'content.json'))?.version
          const running = !!heartbeat && Date.now() - heartbeat.time < 7500
          const releaseProgress = running && pending && heartbeat.releaseProgress?.id === pending.id ? heartbeat.releaseProgress : undefined
          const load = running && pending ? heartbeat.load : undefined
          const observedMatches = load && { playerMatches: Math.max(0, load.active - load.aiTables),
            aiMatches: load.aiTables + (load.pausedAiTables ?? 0) }
          const native = nativeDefaults?.()
          const shared = sharedReleaseSettings()
          const nativeSettings = { ...shared, activity: shared.activity ?? native?.activity,
            matchRewards: shared.matchRewards ?? native?.matchRewards, missionRewards: shared.missionRewards ?? native?.missionRewards,
            rules: native?.releaseChoices?.rules, missions: native?.releaseChoices?.missions, decks: native?.decks.map(({ id, name }) => ({ id, name })),
            port: readOnlinePortSettings().configuredPort, idle: readIdleSettings(), botDepth: readBotSearchDepth(), botMaxDepth: botSearchMaxDepth,
            limits: readReleaseState('server-limits'), load: running ? heartbeat.load : undefined }
          const currentTask = task()
          const sharedUpdate = currentTask?.kind === 'install' && currentTask.phase === 'building' ? { phase: 'installing' }
            : currentTask?.kind === 'update' ? currentTask : update
          return reply(200, { phase: building || doing('publish') || pending?.holding ? 'building' : pending ? 'pending' : 'idle', active: active?.id,
            activation: active?.activation, previous: active?.previous, pending: pending?.id, pendingVersion, version: content?.version,
            activeRestrictions: active && effectiveReleaseRestrictions(active.id, content),
            deckTools: content?.deckTools, releaseProgress, observedMatches, r2Sync,
            installer: currentTask?.kind === 'installer' ? currentTask : installer, distribution, update: sharedUpdate,
            installError: readReleaseState('last-install-error'),
            updatePackage: readReleaseState('server-update-package'), privateBuild: currentTask?.kind === 'private' ? currentTask : privateBuild,
            privatePackage: readReleaseState('private-server-package'),
            activeDownloads: downloads && { origin: downloads.downloadOrigin, installer: downloads.installer },
            canActivateOffline: !!pending && !pending.holding && !serverPresent(heartbeat),
            running, nativeSettings, forceReleaseAvailable: running && heartbeat.forceRelease === true,
            forcingRelease: !!readForcedRelease(pending?.id), error: readReleaseState('last-error')?.message })
        }
        if (request?.command !== 'publish') return reply(400, { error: '未知发布操作。' })
        if (updateBusy()) return reply(409, { error: '请等当前构建或联机发布完成。' })
        if (installerRunning) return reply(409, { error: '请等 Windows 安装包制作完成后再发布。' })
        if (releaseBusy() || pending?.holding) return reply(409, { error: '上一次发布正在构建。' })
        if (switchingRelease())
          return reply(409, { error: '联机服已进入切换阶段，请等切换完成。' })
        if (pending && request.replace !== pending.id)
          return reply(409, { error: '待发布版本已变化，请查看当前发布状态后重试。' })
        const sharedPolicy = readReleaseState(restrictionDraftState)
        const content = prepareContent(randomUUID(), { ...request, restrictionPolicy: sharedPolicy ?? request.restrictionPolicy,
          restrictions: sharedPolicy && !request.skinSexinessScores ? sharedPolicy : request.restrictions }, pending?.id ?? active?.id)
        const previousDownloads = active && readJson(path.join(releaseDirectory(active.id), downloadsManifestName))
        const complete = startTask('publish')
        if (!complete) return
        try {
          clearReleaseState('last-error')
          if (pending) holdQueuedRelease(pending.id, active?.id, content.id)
        } catch (error) {
          complete({ kind: 'publish', phase: 'error', error: error.message })
          throw error
        }
        building = true
        void buildRelease(content, { previousDownloads })
          .then(() => {
            finishQueuedRelease(content.id, pending?.id, true)
            activateIfStopped(content.id)
          })
          .catch(error => {
            finishQueuedRelease(content.id, pending?.id, false)
            writeReleaseState('last-error', { message: error.message })
          })
          .finally(() => {
            building = false
            try { complete({ kind: 'publish', phase: 'ready' }) }
            catch (error) { console.error('Save shared publish status:', error.message) }
          })
        return reply(202, { id: content.id })
      } catch (error) {
        return reply(400, { error: error.message })
      }
    })
  }
  return { name: 'local-online-publisher', configureServer: install, configurePreviewServer: install }
}
