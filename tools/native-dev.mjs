import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { once } from 'node:events'
import { mkdtemp, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { extname, isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { godot, prepareNativeGame, project, root } from './native-build.mjs'
import { createNativeOnlinePublisher } from './native-online-publisher.mjs'
import { readJson, readReleaseState, releaseDirectory, validRelease, writeReleaseState } from './online-release-state.mjs'
import { readCardStatistics, resetCardStatistics, resetCardStatisticsMode } from './card-statistics-store.mjs'
import { challengeDrafts, saveChallengeDrafts } from './challenge-draft-store.mjs'
import { localOnlineAccountRequest } from './development-account-tools.mjs'
import { readOnlineMatchStatistics, resetOnlineMatchStatistics } from './online-match-statistics.mjs'
import { localOnlinePublisher } from './localOnlinePublisher.mjs'
import { createNativeDeltaPublisher } from './native-client-releases.mjs'
import { createBugReportStore } from './online-bug-reports.mjs'
import { nativePublisherJobStore } from './native-publisher-jobs.mjs'
import { localArtCrops } from './localArtCrops.mjs'

const smoke = process.argv.includes('--smoke')
const publisherSmoke = smoke && process.argv.includes('--smoke-publisher')
const development = process.argv.includes('--development-client') || publisherSmoke
const capture = process.argv.find(argument => argument.startsWith('--capture='))
const movie = process.argv.find(argument => argument.startsWith('--movie='))
const online = process.argv.includes('--online-client')
const onlineAddress = process.argv.find(argument => argument.startsWith('--online-server='))
if (online && process.argv.includes('--wait-for-online-server')) {
  const raw = onlineAddress?.slice('--online-server='.length)
  const statusUrl = new URL('/api/version', raw)
  const deadline = Date.now() + 180_000
  for (;;) {
    const status = await fetch(statusUrl, { signal: AbortSignal.timeout(2000), redirect: 'error' })
      .then(response => response.ok ? response.json() : undefined).catch(() => undefined)
    if (status?.game === 'dimension-summon' && status.version && !status.maintenance) break
    if (Date.now() >= deadline) throw Error('联机服务器未就绪，请查看联机服务器日志。')
    await wait(1000)
  }
}
const active = online && readReleaseState('active')
const onlineReleaseDirectory = validRelease(active?.id) ? releaseDirectory(active.id) : undefined
const engineDirectory = join(root, 'node_modules', '.vite', online ? 'tsod-native-online-engine' : 'tsod-native-engine')
const { startTrainingServer, developmentChallengeFixture, developmentReleaseDefaults, checkSharedReleaseExtras, organizePlazaLayout, skinClassification } =
  await prepareNativeGame(engineDirectory, { onlineReleaseDirectory })
const developerPublisher = !development ? undefined : publisherSmoke ? createNativeOnlinePublisher({
  activeRelease: () => ({ id: 'preview', version: '20261212000000', directory: '' }),
  pendingRelease: () => undefined,
  updateRelease: () => undefined,
  targetUnavailable: () => undefined,
  build: async ({ serverUrl, archiveOnly }, report) => {
    if (serverUrl !== 'https://example.test/') throw Error('提交的默认联机地址不正确。')
    report('exporting')
    await new Promise(resolve => setTimeout(resolve, 450))
    return { target: 'native-online-windows-x64', ...(archiveOnly ? { image: '模拟归档 · 未写入文件' } : { installer: '模拟结果 · 未写入文件' }) }
  },
}) : createNativeOnlinePublisher({ jobStore: nativePublisherJobStore('native-online-installer') })
const developerDelta = !development ? undefined : publisherSmoke ? createNativeDeltaPublisher({
  list: async () => ['20261212000000', '20261211000000'],
  build: async ({ from, to }) => ({ directory: '模拟原生增量包 · 未写入文件', from, to, bytes: 65536, imageBytes: 1024 * 1024 }),
}) : createNativeDeltaPublisher({ jobStore: nativePublisherJobStore('native-client-delta') })
let mockNativeUpdate = { phase: 'idle', version: '20261211000000' }
const nativeUpdater = publisherSmoke ? {
  status: () => mockNativeUpdate,
  check: async () => (mockNativeUpdate = { phase: 'available', version: '20261211000000', target: '20261212000000', bytes: 65536 }),
  start: () => {
    mockNativeUpdate = { ...mockNativeUpdate, phase: 'downloading', received: 0 }
    setTimeout(() => { mockNativeUpdate = { ...mockNativeUpdate, phase: 'ready' } }, 250)
    return mockNativeUpdate
  },
} : undefined
const testProfile = smoke && await mkdtemp(join(engineDirectory, 'smoke-profile-'))
const profilePath = testProfile && join(testProfile, 'profile.json')
if (profilePath) await writeFile(profilePath, JSON.stringify({ coins: 200 }))
let mockEvolution
let mockBatchTraining
let mockExamples
let mockSteamInstaller
function readNativeExamples() {
  const saved = readReleaseState('native-example-decks')
  if (saved) return saved
  const active = readReleaseState('active')
  const content = validRelease(active?.id) ? readJson(join(releaseDirectory(active.id), 'content.json')) : undefined
  return { revision: '', decks: content?.decks ?? developmentReleaseDefaults.decks }
}
let mockChallengeDrafts = publisherSmoke ? {
  revision: 'simulated',
  pages: [{ id: 'main', title: '测试地图' }],
  levels: [
    { id: 'chapter-1-3-puzzle', kind: 'survive', title: '有借有还', description: '验证只读行为。', damage: 1, scene: developmentChallengeFixture() },
    { id: 'native-fixture', kind: 'survive', title: '原生编辑测试', description: '仅在内存中保存。', damage: 1, scene: developmentChallengeFixture() },
  ],
} : undefined
let releaseMiddleware
let artCropMiddleware
async function developerRelease(server, request, response) {
  if (request.url === '/development/art-crops') {
    if (!artCropMiddleware) localArtCrops({ dataRoot: root }).configureServer({
      middlewares: { use: handler => { artCropMiddleware = handler } },
    })
    request.url = '/__local-art-crops'
    request.headers.origin = 'http://' + request.headers.host
    return artCropMiddleware(request, response, () => response.writeHead(404).end())
  }
  if (!releaseMiddleware) {
    localOnlinePublisher({ nativeInstaller: developerPublisher, nativeDelta: developerDelta, checkReleaseExtras, organizePlaza: organizePlazaLayout, nativeDefaults: () => {
      const active = readReleaseState('active')
      const content = validRelease(active?.id) ? readJson(join(releaseDirectory(active.id), 'content.json')) : undefined
      const registry = readReleaseState('skin-registration-draft')?.registration
      const releaseDraft = readReleaseState('native-release-settings')
      const skins = (registry?.skins ?? content?.skins ?? developmentReleaseDefaults.skins).filter(skin => skin.id !== 'Steven')
      const classifications = readReleaseState('shared-skin-classifications') ?? {}
      const skinSexinessScores = Object.fromEntries([...skins, { id: 'Steven', artwork: '史蒂文' }].map(skin => [skin.id,
        classifications[skin.artwork]?.sexiness ?? content?.skinSexinessScores?.[skin.id] ?? skinClassification(skin.artwork, {}).sexiness]))
      return { ...developmentReleaseDefaults,
        ...(content && { times: content.times ?? developmentReleaseDefaults.times,
          activity: content.activity ?? developmentReleaseDefaults.activity, deckTools: content.deckTools,
          matchRewards: content.matchRewards ?? developmentReleaseDefaults.matchRewards, missionRewards: content.missionRewards, arenaTrainingOpen: content.arenaTrainingOpen }),
        skins, skinSexinessScores, skinClassifications: Object.fromEntries(skins.map(skin => [skin.artwork, skinClassification(skin.artwork, classifications)])),
        ...(Array.isArray(registry?.skins) && { removedSkinIds: registry.removedIds, skinOrder: registry.order }),
        effectAssignments: readReleaseState('native-effect-drafts') ?? content?.effectAssignments,
        decks: readNativeExamples().decks,
        ...releaseDraft,
      }
    } }).configureServer({ httpServer: server, middlewares: { use: handler => { releaseMiddleware = handler } } })
  }
  const origin = 'http://' + request.headers.host
  const missing = () => { response.writeHead(404).end() }
  if (request.url.endsWith('/install')) {
    const chunks = []
    let bytes = 0
    for await (const chunk of request) {
      bytes += chunk.length
      if (bytes > 16 * 1024) throw Error('更新包路径过长。')
      chunks.push(chunk)
    }
    const { file } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (typeof file !== 'string' || !isAbsolute(file) || extname(file).toLowerCase() !== '.tsod-update')
      throw Error('请选择本机的 .tsod-update 更新包。')
    const details = await stat(file)
    if (!details.isFile()) throw Error('请选择本机的 .tsod-update 更新包。')
    const stream = Object.assign(createReadStream(file), {
      url: '/__local-server-update', method: 'POST', socket: request.socket,
      headers: { ...request.headers, origin, 'content-type': 'application/octet-stream', 'content-length': String(details.size) },
    })
    try { return await releaseMiddleware(stream, response, missing) }
    finally { stream.destroy() }
  }
  request.url = '/__local-publish-online'
  request.headers.origin = origin
  return releaseMiddleware(request, response, missing)
}
const { server, url, token } = await startTrainingServer({
  ...(smoke ? { seed: 12, profileDirectory: testProfile } : online ? {} : { deckDirectory: join(project, 'generated', 'decks'), profileDirectory: join(project, 'generated') }),
  developerPublisher,
  developerDelta,
  nativeUpdater,
  developerRelease: !development ? undefined : publisherSmoke ? async (_server, request, response) => {
    const art = request.url === '/development/art-crops'
    const buffers = []
    for await (const chunk of request) buffers.push(chunk)
    const requestBody = JSON.parse(Buffer.concat(buffers).toString())
    const { command } = requestBody
    if (command === 'build-player-installer') {
      if (Object.hasOwn(requestBody, 'serverUrl')) {
        response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: '发行入口不接受地址覆盖。' }))
        return
      }
      mockSteamInstaller = { phase: 'building', sourceVersion: '20261212000000', step: 'packaging' }
      setTimeout(() => {
        mockSteamInstaller = { phase: 'ready', sourceVersion: '20261212000000',
          result: { SteamDepot: '模拟 Steam 发布包', Installer: '模拟 Windows 安装包', Version: '20261212000100' } }
      }, 500)
      response.writeHead(202, { 'Content-Type': 'application/json' }).end(JSON.stringify(mockSteamInstaller))
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(art ? {} : command === 'status'
      ? { phase: 'idle', version: '20261212000000', installer: mockSteamInstaller, nativeSettings: {
        port: 45180, idle: { timeoutSeconds: 1800, warningSeconds: 60 }, botDepth: 0, botMaxDepth: 4,
        times: { first: 15, early: 30, later: 60 }, deckTools: { evaluate: false, recommend: false }, arenaTrainingOpen: true,
        limits: { maxMatches: null, maxAiTables: null }, activity: developmentReleaseDefaults.activity,
        matchRewards: developmentReleaseDefaults.matchRewards, ...developmentReleaseDefaults.releaseChoices, decks: developmentReleaseDefaults.decks,
      } }
      : command === 'server-update-vps-baseline' ? { baseline: null }
        : command === 'plaza-draft' ? { layout: developmentReleaseDefaults.defaultPlazaLayout }
          : command === 'skin-registration-backup' ? { revision: null,
            registration: { skins: developmentReleaseDefaults.skins, removedIds: [], order: [] } }
          : command === 'card-text-draft' ? { revision: '', entries: {}, cards: developmentReleaseDefaults.releaseChoices.cards }
          : { id: 'preview' }))
  } : developerRelease,
  developerTools: !development ? undefined : publisherSmoke ? {
    bugReports: { list: () => [] },
    training: { read: () => mockBatchTraining, save: state => { mockBatchTraining = state } },
    readMatches: () => ({ version: 1, modes: {} }), resetMatches: () => {},
    account: async () => ({ username: 'fixture', result: '模拟结果' }),
    evolution: { read: () => mockEvolution, save: state => { mockEvolution = state } },
    examples: { read: () => mockExamples ?? { revision: '', decks: developmentReleaseDefaults.decks }, save: state => { mockExamples = state } },
  } : { readMatches: readOnlineMatchStatistics, resetMatches: resetOnlineMatchStatistics, account: localOnlineAccountRequest,
    bugReports: createBugReportStore(),
    training: { read: () => readReleaseState('native-batch-training'), save: state => writeReleaseState('native-batch-training', state) },
    evolution: { read: () => readReleaseState('native-evolution'), save: state => writeReleaseState('native-evolution', state) },
    examples: { read: readNativeExamples, save: state => writeReleaseState('native-example-decks', state) },
  },
  developerStatistics: !development ? undefined : publisherSmoke ? {
    read: () => ({}), resetCard: () => {}, resetMode: () => {},
  } : { read: readCardStatistics, resetCard: resetCardStatistics, resetMode: resetCardStatisticsMode },
  developerChallenges: !development ? undefined : publisherSmoke ? {
    read: () => mockChallengeDrafts,
    save: drafts => (mockChallengeDrafts = { ...drafts, revision: drafts.revision + '-saved' }),
  } : { read: challengeDrafts, save: saveChallengeDrafts },
  developerEffects: !development ? undefined : publisherSmoke ? { read: () => ({}), save: () => {} } : {
    read: () => readReleaseState('native-effect-drafts'),
    save: assignments => writeReleaseState('native-effect-drafts', assignments),
  },
})

try {
  const args = ['--path', project]
  if (process.argv.includes('--verbose')) args.push('--verbose')
  if (smoke && !capture && !movie) args.push('--headless')
  if (movie) args.push('--write-movie', movie.slice('--movie='.length), '--fixed-fps', '30')
  if (smoke) args.push('--script', 'res://smoke.gd')
  args.push('--', '--engine-url=' + url, '--engine-token=' + token)
  if (smoke) args.push('--test-session')
  if (development) args.push('--development-client')
  if (online) args.push('--online-client')
  if (onlineAddress) args.push(onlineAddress)
  if (publisherSmoke) args.push('--verify-native-publisher')
  if (publisherSmoke && process.argv.includes('--development-only')) args.push('--verify-development-only')
  if (smoke && capture) args.push(capture)
  if (smoke && movie) args.push('--record-preview')
  const child = spawn(godot, args, { stdio: 'inherit', windowsHide: online || development || smoke && !capture && !movie })
  const stop = () => child.kill()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const [code] = await once(child, 'exit')
    process.exitCode = code ?? 1
  } catch (error) {
    if (error.code === 'ENOENT') console.error('找不到 Godot 4。请将 TSOD_GODOT 指向 Godot 可执行文件。')
    else console.error(error)
    process.exitCode = 1
  } finally {
    process.removeListener('SIGINT', stop)
    process.removeListener('SIGTERM', stop)
  }
} finally {
  server.closeAllConnections()
  server.close()
  if (profilePath) {
    await rm(profilePath, { force: true })
    await rmdir(testProfile)
  }
}

