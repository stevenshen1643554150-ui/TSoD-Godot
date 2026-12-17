import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { installedNativeUpdater } from './clientUpdater.mjs'
import { nativeExecutableName } from '../tools/native-client-delta.mjs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { createTrainingSession } from './training.ts'
import { createDeckLibrary } from './deckLibrary.ts'
import { createOfflineProfile } from './offlineProfile.ts'
import { createOfflineCampaigns } from './offlineCampaigns.ts'
import { createOfflineReplay } from './offlineReplay.ts'
import { createOfflinePlaza } from './offlinePlaza.ts'
import { createRemoteOnline } from './remoteOnline.ts'
import { addNewCardPlayTime, awardAiMatch, recordAchievementMatch, recordMatch } from '../src/data/economy'
import { eligibleMatchGold } from '../src/data/matchRewards'
import { missionActivity } from '../src/data/missionActivity'
import { publishedMatchRewards, publishedMissionRewards } from '../src/data/publishedContent'
import { sameSide } from '../src/engine/teamBattle'
import { setLanguage } from '../src/ui/language'
import { contentUnlocked, setContentUnlocked, skinUnlockId } from '../src/data/contentUnlocks'
import { defaultPlayerSkin, publishedPlayerSkins } from '../src/data/playerSkins'
import { skinClassification } from '../src/data/playerSkinClassification'
import { exampleDeckError, publishedExampleDecks } from '../src/data/exampleDecks'
import { decodeDeck, encodeNamedDeck } from '../src/data/deckCode'
import { defaultTurnTimes } from '../src/ui/turnClock'
import { activityRules, defaultActivity } from '../src/data/activity'
import { defaultMatchRewards } from '../src/data/matchRewards'
import { formalMissions, missionReward } from '../src/data/missions'
import { ruleLessons, runRuleTrial } from '../src/data/tutorialRules'
import { defaultPlazaLayout } from '../src/data/plazaLayout'
import { statisticsView } from './devStatistics.ts'
import { createDevEventTester } from './devEventTester.ts'
import { battleCatalog, collection, sampleDeck } from '../src/data/collection'
import { challengeLevels, challengePageKinds, challengeScene, defaultChallengeScene, deleteChallengeMapPage, isProtectedChallenge, validateChallengePages, validateChallenges } from '../src/data/challenges'
import { emptyContentRestrictions } from '../src/data/contentRestrictions'
import { executeChallengeSceneCommands } from '../src/data/challengeSceneCommands'
import { devEffectView, initialDevEffects, updatedDevEffects } from './devEffects.ts'
import { publishedContent } from '../src/data/publishedContent'
import { devChallengeCatalogue, withDevDelayedEffect } from './devChallengeCatalogue.ts'
import { runAccountCommand } from '../src/data/accountCommands'
import { keywordPreviewCatalogue, matchStatisticsResetMode, matchStatisticsView, missionTesterView, ratingTesterView } from './devTools.ts'
import { currentMissions, grantMission, removeMission } from '../src/data/missions'
import { faultReplay } from '../src/data/bugReports'
import { createDevEvolution } from './devEvolution.ts'
import { createEvolutionWorker } from '../src/engine/evolutionWorker'
import { createNativeBatchTraining, runNativeTrainingGame } from './devBatchTraining.ts'

if (!isMainThread && workerData?.nativeEvolution) {
  const receive = createEvolutionWorker(message => parentPort.postMessage(message))
  parentPort.on('message', receive)
}
if (!isMainThread && workerData?.nativeBatchTraining) {
  parentPort.on('message', input => {
    try { parentPort.postMessage(runNativeTrainingGame(input)) }
    catch (error) { parentPort.postMessage({ error: error.message }) }
  })
}

export { artwork } from './training.ts'
export { originalCardArtwork } from './cardGallery.ts'
export { artworkFraming, artworkDefaultFraming } from './artFraming.ts'
export { battleSoundLabels, clickSoundLabels } from '../src/ui/clickSound'
export { projectileArtwork, texturedBattleArtwork, battleArtworkTiming, keywordBadgeArtwork, keywordAuraArtwork, plazaIconArtwork, battleIconArtwork } from './battleArtwork.ts'
export { nativeEnglish as englishMessages } from './localization.ts'
export { battleSamples, clickSamples, handBrushSample, lotteryRevealSamples, roundTableSamples, fourSymbolSamples,
  arenaReelLatchSample, matchFormatSwitchSamples } from '../src/ui/soundMaterials'
export { rewindVoices, sweepVoices, synthesizedBattleSounds } from '../src/ui/clickSound'
export const developmentChallengeFixture = () => defaultChallengeScene(battleCatalog, sampleDeck, 32)
export { checkSharedReleaseExtras } from '../src/data/sharedReleaseConfiguration'
export { organizePlazaLayout } from '../src/data/plazaLayout'
export { skinClassification }
export const developmentReleaseDefaults = { decks: publishedExampleDecks, skins: publishedPlayerSkins.filter(skin => skin.id !== 'Steven'),
  times: defaultTurnTimes, activity: defaultActivity, matchRewards: defaultMatchRewards, defaultPlazaLayout,
  releaseChoices: { rules: activityRules, cards: collection.map(({ id, name }) => ({ id, name })),
    missions: formalMissions.map(mission => ({ id: mission.id, name: mission.name, gold: missionReward(mission) })) } }

export function diskDeckStorage(directory) {
  const file = id => join(directory, id + '.json')
  const ifMissing = (error, fallback) => {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
  return {
    async ids() {
      const files = await readdir(directory).catch(error => ifMissing(error, []))
      return files.filter(name => name.endsWith('.json')).map(name => name.slice(0, -5))
    },
    async read(id) {
      return readFile(file(id), 'utf8').then(JSON.parse, error => ifMissing(error))
    },
    async write(deck) {
      await mkdir(directory, { recursive: true })
      const temporary = file(deck.id) + '.' + deck.version + '.tmp'
      try {
        await writeFile(temporary, JSON.stringify(deck), { flag: 'wx' })
        await rename(temporary, file(deck.id))
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined)
      }
    },
    delete: id => rm(file(id)),
  }
}

function diskProfileStorage(directory) {
  const file = join(directory, 'profile.json')
  return {
    read: () => readFile(file, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    }),
    async save(economy) {
      await mkdir(directory, { recursive: true })
      const temporary = file + '.' + randomBytes(8).toString('hex') + '.tmp'
      try {
        await writeFile(temporary, JSON.stringify(economy), { flag: 'wx' })
        await rename(temporary, file)
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined)
      }
    },
  }
}

export async function startTrainingServer({ seed, deckDirectory, profileDirectory, developerPublisher, developerDelta, developerRelease,
  developerStatistics, developerChallenges, developerEffects, developerTools, nativeUpdater } = {}) {
  const token = randomBytes(24).toString('hex')
  const session = createTrainingSession(seed)
  let effects = developerEffects && initialDevEffects(developerEffects.read() ?? publishedContent?.effectAssignments)
  if (effects) session.setEffectAssignments(effects)
  const library = createDeckLibrary(deckDirectory && diskDeckStorage(deckDirectory))
  const profile = await createOfflineProfile(profileDirectory && diskProfileStorage(profileDirectory))
  let campaigns = createOfflineCampaigns()
  const replayPlayer = createOfflineReplay()
  const plaza = await createOfflinePlaza(profile)
  const online = createRemoteOnline()
  const eventTester = developerPublisher && createDevEventTester()
  if (developerTools?.training) session.setTrainingExperience(developerTools.training.read())
  const batchTraining = developerTools?.training && createNativeBatchTraining(developerTools.training.read, snapshot => {
    developerTools.training.save(snapshot)
    session.setTrainingExperience(snapshot)
  },
    (receive, failed) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { nativeBatchTraining: true } })
      worker.on('message', receive)
      worker.on('error', failed)
      return worker
    })
  const evolution = developerTools?.evolution && createDevEvolution(
    developerTools.evolution.read, developerTools.evolution.save, (receive, failed) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { nativeEvolution: true } })
      worker.on('message', receive)
      worker.on('error', failed)
      worker.on('exit', code => failed(new Error('迭代进程已退出（' + code + '）。')))
      return worker
    })
  let importedMatchStatistics
  function challengeDraftView() {
    const { levels, pages, revision } = developerChallenges.read()
    const mapPages = validateChallengePages(pages)
    const catalogue = devChallengeCatalogue()
    if (developerTools?.examples) catalogue.exampleDecks = developerTools.examples.read().decks
    return { levels, pages: mapPages, revision, map: challengeLevels(levels, emptyContentRestrictions, [], publishedPlayerSkins, mapPages),
      protected: levels.filter(level => isProtectedChallenge(level.id)).map(level => level.id), catalogue }
  }
  let processedResult
  let resultView
  async function snapshot(presentation) {
    const result = session.result()
    if (result && result.id !== processedResult) {
      const { state, campaign, controller, duration } = result
      let prizes = []
      if (result.cleared && campaign?.kind === 'tutorial') prizes = await profile.tutorial(campaign.stage)
      else if (result.cleared && campaign?.kind === 'challenge' && !campaign.trial) prizes = await profile.challenge(campaign.level.id, campaign.level.reward)
      else if (result.eligibleTraining) {
        const outcome = state.winner === null ? 'draw' : sameSide(state, state.winner, controller) ? 'win' : 'loss'
        const gold = await profile.change(current => {
          if (!eligibleMatchGold(state, publishedMatchRewards.surrenderRewardRound)) return {
            economy: recordMatch(current, { id: result.id, outcome, durationMs: duration, time: Date.now(), mode: 'local-ai' }), result: 0,
          }
          const next = awardAiMatch(current, result.id, outcome, Date.now(), missionActivity(state, controller),
            duration, publishedMatchRewards.localAi, publishedMissionRewards)
          const economy = next.economy === current ? current : recordAchievementMatch(addNewCardPlayTime(next.economy, duration), outcome)
          return { economy, result: next.gold + next.missionGold }
        })
        if (gold) prizes = [{ type: 'coins', amount: gold, name: gold + ' 金币' }]
      }
      const next = result.cleared && campaign && (campaign.kind !== 'challenge' || !campaign.trial)
        ? campaigns.next(profile.read(), campaign.kind, String(campaign.stage ?? campaign.level.id)) : undefined
      resultView = { prizes, cleared: result.cleared || false, nextLevel: next }
      processedResult = result.id
    }
    const data = session.snapshot(presentation)
    if (data.settlement && result?.id === processedResult) Object.assign(data.settlement, resultView)
    return { ...data, profile: profile.summary(), ...(nativeUpdater && { nativeUpdateEnabled: true }) }
  }
  const server = createServer(async (request, response) => {
    const reply = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(JSON.stringify(data))
    }
    if (request.headers.authorization !== 'Bearer ' + token) return reply(401, { error: '训练引擎连接已失效。' })
    try {
      if (request.url === '/native-client-update' || request.url === '/development/native-client-delta') {
        const developer = request.url.startsWith('/development/')
        const updater = developer ? developerDelta : nativeUpdater
        if (!updater) return reply(404, { error: '当前版本未开放此功能。' })
        if (request.method === 'GET') return reply(200, await updater.status())
        if (request.method !== 'POST') return reply(405, { error: '不支持此请求方法。' })
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > 4096) return reply(413, { error: '原生更新请求过大。' })
          chunks.push(chunk)
        }
        try {
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (input.operation === 'start') return reply(202, await updater.start(input))
          if (!developer && input.operation === 'check') return reply(200, await updater.check(input.address || online.info().origin))
          if (!developer && input.operation === 'restart') return reply(200, await updater.relaunch())
          return reply(400, { error: '未知原生更新操作。' })
        } catch (error) { return reply(409, { error: error.message }) }
      }
      if (['/development/online-release', '/development/online-release/install', '/development/art-crops'].includes(request.url)) {
        if (!developerRelease) return reply(404, { error: '此功能仅在原生测试端开放。' })
        if (request.method !== 'POST') return reply(405, { error: '不支持此请求方法。' })
        return await developerRelease(server, request, response)
      }
      if (request.url === '/development/card-statistics' && request.method === 'GET') {
        if (!developerStatistics) return reply(404, { error: '此功能仅在原生测试端开放。' })
        return reply(200, statisticsView(developerStatistics.read()))
      }
      if (request.url === '/development/event-tester' && request.method === 'GET') {
        if (!eventTester) return reply(404, { error: '此功能仅在原生测试端开放。' })
        return reply(200, eventTester.current())
      }
      if (request.url === '/development/challenge-drafts' && request.method === 'GET') {
        if (!developerChallenges) return reply(404, { error: '此功能仅在原生测试端开放。' })
        return reply(200, challengeDraftView())
      }
      if (request.url === '/development/effects' && request.method === 'GET') {
        if (!effects) return reply(404, { error: '此功能仅在原生测试端开放。' })
        effects = initialDevEffects(developerEffects.read() ?? effects)
        session.setEffectAssignments(effects)
        return reply(200, devEffectView(effects))
      }
      if (request.url === '/development/keyword-preview' && request.method === 'GET') {
        return developerTools ? reply(200, keywordPreviewCatalogue()) : reply(404, { error: '此功能仅在原生测试端开放。' })
      }
      if (request.url === '/development/example-decks') {
        if (!developerTools?.examples) return reply(404, { error: '此功能仅在原生测试端开放。' })
        const { revision, decks } = developerTools.examples.read()
        const view = (version, entries) => ({ revision: version,
          decks: entries.map(deck => ({ ...deck, code: deck.invalidCode ?? encodeNamedDeck(deck) })) })
        if (request.method === 'GET') return reply(200, view(revision, decks))
        if (request.method !== 'POST') return reply(405, { error: '不支持此请求方法。' })
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > 8192) return reply(413, { error: '套牌设置过大。' })
          chunks.push(chunk)
        }
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (input.revision !== revision) throw Error('其他窗口已修改示例套牌，请刷新后重试。')
        const slot = decks.findIndex(deck => deck.id === input.id)
        let next
        if (input.operation === 'delete' && slot >= 0) next = decks.filter(deck => deck.id !== input.id)
        else if (input.operation === 'save' && (!input.id || slot >= 0)) {
          const name = typeof input.name === 'string' ? input.name.trim() : ''
          const englishName = typeof input.englishName === 'string' ? input.englishName.trim() : ''
          if (!name || name.length > 60 || englishName.length > 80) throw Error('套牌名称格式无效。')
          if (decks.length >= 500 && slot < 0) throw Error('最多可保存 500 套示例套牌。')
          const { units, cards } = decodeDeck(input.code)
          const deck = { id: input.id || randomUUID(), name, englishName, units, cards }
          const reason = exampleDeckError(deck, decks)
          if (reason) throw Error(reason)
          next = slot >= 0 ? decks.map((other, index) => index === slot ? deck : other) : [...decks, deck]
        } else throw Error('找不到所选示例套牌。')
        if (!next.length) throw Error('至少保留一套示例套牌。')
        const nextRevision = randomUUID()
        developerTools.examples.save({ revision: nextRevision, decks: next })
        return reply(200, view(nextRevision, next))
      }
      if (request.url === '/development/native-online-installer') {
        if (!developerPublisher) return reply(404, { error: '此功能仅在原生测试端开放。' })
        if (request.method === 'GET') return reply(200, developerPublisher.status())
        if (request.method !== 'POST') return reply(405, { error: '不支持此请求方法。' })
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > 4096) return reply(413, { error: '打包参数过大。' })
          chunks.push(chunk)
        }
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          return reply(202, developerPublisher.start(payload))
        } catch (error) {
          return reply(409, { error: error instanceof Error ? error.message : '无法开始制作原生联机安装包。' })
        }
      }
      if (request.method === 'GET' && request.url === '/decks') return reply(200, { decks: session.deckOptions(await library.list()) })
      if (request.method === 'GET' && request.url === '/profile') return reply(200, profile.overview())
      if (request.method === 'GET' && /^\/hints\/\d+$/.test(request.url)) {
        const revision = Number(request.url.slice('/hints/'.length))
        return reply(200, { revision, hints: session.hints(revision) })
      }
      if (request.method === 'GET' && request.url === '/profile/arcade') return reply(200, profile.overview(true))
      if (request.method === 'GET' && request.url === '/tutorial/rules') return reply(200, { lessons: ruleLessons })
      if (request.method === 'GET' && request.url === '/campaign/tutorial') return reply(200, campaigns.view(profile.read(), true))
      if (request.method === 'GET' && request.url === '/campaign/challenge') {
        return reply(200, { ...campaigns.view(profile.read(), false), decks: session.deckOptions(await library.list()) })
      }
      if (request.method === 'GET' && request.url === '/deck-editor') {
        const skins = publishedPlayerSkins.filter(skin => contentUnlocked(profile.read().skins, skinUnlockId(skin.id), publishedPlayerSkins))
          .map(({ id, name }) => ({ id, name }))
        return reply(200, { ...await library.editor(), examples: session.deckOptions(), skins, catalogue: profile.overview() })
      }
      if (request.method === 'GET' && request.url === '/replay') {
        const replay = session.exportReplay()
        return reply(200, { id: replay.id, replay: JSON.stringify(replay) })
      }
      if (request.method === 'POST' && ['/action', '/cipher-prompt', '/choice-timeout', '/log-filters', '/new-match', '/inspect-decks', '/surrender', '/handoff',
        '/deck-editor/save', '/deck-editor/delete', '/deck-editor/import', '/deck-editor/trade', '/profile', '/notice-settings', '/campaign/start', '/tutorial/navigate',
        '/replay/open', '/replay/frame', '/replay/close', '/plaza', '/plaza/battle', '/online', '/online/plaza', '/online/battle',
        '/online/campaign', '/online/lobby-status', '/online/deck-editor', '/online/account-page',
        '/language', '/tutorial/rules', '/development/card-statistics', '/development/event-tester', '/development/challenge-drafts',
        '/development/challenge-delayed', '/development/challenge-scene-command', '/development/effects', '/development/account-console',
        '/development/mission-tester', '/development/rating-tester', '/development/bug-reports', '/development/skin-unlocks', '/development/reset-archive',
        '/development/batch-training', '/development/local-plaza-queue',
        '/development/match-statistics', '/development/evolution'].includes(request.url)) {
        const chunks = []
        let length = 0
        const maximum = request.url === '/replay/open' ? 64 * 1024 * 1024 : request.url === '/online/deck-editor' ? 16384 :
          ['/development/match-statistics', '/development/evolution'].includes(request.url) ? 16 * 1024 * 1024 :
          ['/development/event-tester', '/development/challenge-drafts', '/development/challenge-delayed', '/development/challenge-scene-command',
            '/campaign/start'].includes(request.url) ? 8 * 1024 * 1024 : 4096
        for await (const chunk of request) {
          length += chunk.length
          if (length > maximum) return reply(413, { error: '操作数据过大。' })
          chunks.push(chunk)
        }
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (request.url === '/notice-settings') {
          if (payload.online === true) return reply(200, await online.handle({
            command: 'notice-preference', key: payload.key, value: payload.value,
          }, session.snapshot().hidden))
          await profile.transaction({ action: 'notice', key: payload.key, value: payload.value })
          return reply(200, profile.notificationView())
        }
        if (request.url === '/development/reset-archive' || request.url === '/development/skin-unlocks') {
          if (!developerTools) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (request.url === '/development/reset-archive') {
            if (payload.confirmed !== true) throw Error('请确认重置本机档案。')
            await library.reset(() => profile.reset())
            return reply(200, { profile: profile.summary() })
          }
          if (payload.operation === 'set') {
            const ids = payload.ids
            if (!Array.isArray(ids) || ids.length > 1000 || typeof payload.unlocked !== 'boolean' || ids.some(id =>
              id === defaultPlayerSkin || !publishedPlayerSkins.some(skin => skin.id === id))) throw Error('请选择可管理的牌手皮肤。')
            await profile.change(economy => {
              const skins = setContentUnlocked(economy.skins, ids.map(skinUnlockId), payload.unlocked, publishedPlayerSkins)
              const profile = !payload.unlocked && ids.includes(economy.profile?.avatarSkin)
                ? { ...economy.profile, avatarSkin: defaultPlayerSkin } : economy.profile
              return { economy: { ...economy, skins, profile }, result: undefined }
            })
          } else if (payload.operation !== 'list') throw Error('无效的皮肤管理操作。')
          return reply(200, { skins: publishedPlayerSkins.map(skin => ({ id: skin.id, name: skin.name,
            starter: skin.id === defaultPlayerSkin, owned: contentUnlocked(profile.read().skins, skinUnlockId(skin.id), publishedPlayerSkins) })) })
        }
        if (request.url === '/development/mission-tester' || request.url === '/development/rating-tester' || request.url === '/development/bug-reports') {
          if (!developerTools) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (request.url === '/development/rating-tester') return reply(200, ratingTesterView(payload))
          if (request.url === '/development/mission-tester') {
            const now = Date.now()
            if (payload.operation === 'grant' || payload.operation === 'remove') {
              if (typeof payload.id !== 'string') throw Error('请选择有效任务。')
              const edit = payload.operation === 'grant' ? grantMission : removeMission
              await profile.change(economy => ({ economy: { ...economy,
                missions: edit(currentMissions(economy.missions, now), payload.id) }, result: undefined }))
            } else if (payload.operation !== 'list') throw Error('无效的任务测试操作。')
            return reply(200, missionTesterView(profile.read().missions, now))
          }
          const reports = developerTools.bugReports
          if (!reports) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (payload.operation === 'remove' && payload.confirmed === true) reports.remove(payload.id)
          if (payload.operation === 'read' || payload.operation === 'watch') {
            const report = reports.read(payload.id)
            if (!report) return reply(404, { error: '找不到这份故障报告。' })
            return reply(200, payload.operation === 'watch' ? { replay: JSON.stringify(faultReplay(report)) } : { report })
          }
          return reply(200, { reports: reports.list() })
        }
        if (request.url === '/development/local-plaza-queue') {
          if (!developerTools) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (payload.operation === 'list') return reply(200, { queue: plaza.plazaQueue() })
          const order = payload.order
          if (payload.operation !== 'set' || !Array.isArray(order) || order.length > 1000 ||
              order.some(id => typeof id !== 'string' || id.length > 120 || !id.trim()) ||
              new Set(order).size !== order.length) throw Error('人机队列无效。')
          return reply(200, { queue: plaza.setPlazaQueue(order) })
        }
        if (request.url === '/development/batch-training') {
          if (!batchTraining) return reply(404, { error: '此功能仅在原生测试端开放。' })
          return reply(200, batchTraining.handle(payload, developerTools.examples?.read().decks, await library.list()))
        }
        if (request.url === '/development/evolution') {
          if (!evolution) return reply(404, { error: '此功能仅在原生测试端开放。' })
          return reply(200, evolution.handle(payload))
        }
        if (request.url === '/development/account-console') {
          if (!developerTools) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (payload.target === 'online') return reply(200, (await developerTools.account(payload)) ?? {})
          if (payload.target !== 'local' || typeof payload.line !== 'string' || !payload.line.trim() || payload.line.length > 512)
            throw Error('请输入有效的账户命令。')
          const result = await profile.change(current => {
            const { next, result } = runAccountCommand(current, payload.line, publishedPlayerSkins)
            return { economy: next, result }
          })
          return reply(200, { username: '本地玩家', result, profile: profile.summary() })
        }
        if (request.url === '/development/match-statistics') {
          if (!developerTools) return reply(404, { error: '此功能仅在原生测试端开放。' })
          const filter = payload.filter ?? {}
          if (payload.operation === 'import') {
            const imported = matchStatisticsView(payload.snapshot, filter)
            importedMatchStatistics = imported.snapshot
            return reply(200, imported)
          }
          if (payload.operation === 'reset') developerTools.resetMatches(matchStatisticsResetMode(payload.mode))
          return reply(200, matchStatisticsView(payload.source === 'imported' && payload.operation !== 'reset'
            ? importedMatchStatistics : developerTools.readMatches(), filter))
        }
        const { revision, index, hidden, player, rival, first, setup, muteCipherWave, card, ask, draft, id, version, code, kind, direction } = payload
        if (request.url === '/development/challenge-scene-command') {
          if (!developerChallenges) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (typeof id !== 'string' || isProtectedChallenge(id)) throw Error('作者关卡已锁定。')
          if (typeof payload.command !== 'string' || !payload.command.trim() || payload.command.length > 20000)
            throw Error('请输入有效的场景命令。')
          return reply(200, { id, scene: executeChallengeSceneCommands(challengeScene(payload.scene, battleCatalog), payload.command) })
        }
        if (request.url === '/development/challenge-delayed') {
          if (!developerChallenges) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (typeof id !== 'string' || isProtectedChallenge(id)) throw Error('作者关卡已锁定。')
          if (typeof card !== 'string' || (payload.caster !== 'p1' && payload.caster !== 'p2') ||
              (payload.target !== undefined && typeof payload.target !== 'string') ||
              !payload.scene?.players?.p1 || !payload.scene.players.p2 || !Array.isArray(payload.scene.turnEndEffects))
            throw Error('延时效果参数无效。')
          return reply(200, { id, effects: withDevDelayedEffect(payload.scene, card, payload.caster, payload.target) })
        }
        if (request.url === '/development/effects') {
          if (!effects) return reply(404, { error: '此功能仅在原生测试端开放。' })
          const next = updatedDevEffects(initialDevEffects(developerEffects.read() ?? effects), payload.key, payload.value)
          developerEffects.save(next)
          effects = next
          session.setEffectAssignments(next)
          return reply(200, devEffectView(effects))
        }
        if (request.url === '/development/challenge-drafts') {
          if (!developerChallenges) return reply(404, { error: '此功能仅在原生测试端开放。' })
          const current = developerChallenges.read()
          if (revision !== current.revision) throw Error('其他窗口已修改挑战关卡，请刷新后重试。')
          let levels = current.levels
          let pages = validateChallengePages(current.pages)
          let selectedId = id
          const page = pages.find(entry => entry.id === payload.pageId)
          switch (payload.operation) {
            case 'create-page': {
              const label = String(payload.title ?? '').trim()
              if (!label || label.length > 60) throw Error('地图页名称须为 1 至 60 个字符。')
              pages = [...pages, { id: randomUUID(), title: label }]
              break
            }
            case 'rename-page': {
              const label = String(payload.title ?? '').trim()
              if (!page || !label || label.length > 60) throw Error('地图页名称须为 1 至 60 个字符。')
              pages = pages.map(entry => entry.id === page.id ? { ...page, title: label } : entry)
              break
            }
            case 'delete-page':
              if (!page || pages.length <= 1) throw Error('至少保留一个地图页。')
              pages = deleteChallengeMapPage(pages, levels, page.id)
              break
            case 'create-level': {
              if (!page) throw Error('所选地图页不存在。')
              const kind = payload.kind
              if (!challengePageKinds(page.layout).includes(kind)) throw Error('关卡类型与地图路线不匹配。')
              selectedId = randomUUID()
              const common = { id: selectedId, title: '新关卡', description: '', kind, pageId: page.id }
              const deck = { units: sampleDeck.units, cards: sampleDeck.cards }
              const next = kind === 'duel' || kind === 'fixed' ? { ...common, opponent: deck,
                ...(kind === 'fixed' && { player: deck }) } : { ...common, scene: developmentChallengeFixture(),
                ...(kind === 'survive' && { damage: 1 }) }
              levels = [...levels, next]
              break
            }
            case 'delete-level':
              if (typeof id !== 'string' || isProtectedChallenge(id)) throw Error('作者关卡已锁定。')
              if (!levels.some(level => level.id === id)) throw Error('所选关卡不存在。')
              levels = levels.filter(level => level.id !== id)
              selectedId = ''
              break
            case 'move-level':
              if (typeof id !== 'string' || isProtectedChallenge(id)) throw Error('作者关卡已锁定。')
              if (!levels.some(level => level.id === id)) throw Error('所选关卡不存在。')
              levels = levels.map(level => level.id === id ? { ...level, position: payload.position } : level)
              break
            case undefined: {
              if (typeof id !== 'string' || isProtectedChallenge(id)) throw Error('作者关卡已锁定。')
              const previous = levels.find(level => level.id === id)
              if (!previous || !draft || draft.id !== id || draft.kind !== previous.kind) throw Error('关卡草稿无效。')
              levels = levels.map(level => level.id === id ? draft : level)
              break
            }
            default: throw Error('未知挑战编辑操作。')
          }
          validateChallenges(levels, battleCatalog, pages, publishedPlayerSkins)
          const saved = developerChallenges.save({ revision, pages, levels })
          campaigns = createOfflineCampaigns(saved)
          return reply(200, { ...challengeDraftView(), selectedId })
        }
        if (request.url === '/development/event-tester') {
          if (!eventTester) return reply(404, { error: '此功能仅在原生测试端开放。' })
          return reply(200, eventTester.handle(payload))
        }
        if (request.url === '/development/card-statistics') {
          if (!developerStatistics) return reply(404, { error: '此功能仅在原生测试端开放。' })
          if (payload.operation === 'reset-card' && payload.confirmed === true && typeof id === 'string') developerStatistics.resetCard(id)
          else if (payload.operation === 'reset-mode' && payload.confirmed === true && typeof payload.mode === 'string') developerStatistics.resetMode(payload.mode)
          else throw Error('请选择要清除的卡牌或模式。')
          return reply(200, statisticsView(developerStatistics.read()))
        }
        if (request.url === '/action') session.action(revision, index, muteCipherWave, payload.turnRemainingMs)
        else if (request.url === '/cipher-prompt') session.setCipherPrompt(revision, card, ask)
        else if (request.url === '/choice-timeout') session.expireChoice(revision)
        else if (request.url === '/surrender') session.surrender(revision)
        else if (request.url === '/new-match') session.startMatch(revision, player, rival, first, await library.list(), setup)
        else if (request.url === '/handoff') session.continueHandoff(revision)
        else if (request.url === '/profile') return reply(200, { ...await profile.transaction(payload), ...profile.overview(payload.action === 'arcade') })
        else if (request.url === '/deck-editor/trade') {
          if (payload.action !== 'trade' && payload.action !== 'trade-surplus') throw Error('请选择可交易的卡牌。')
          await profile.transaction(payload)
          return reply(200, { catalogue: profile.overview() })
        }
        else if (request.url === '/replay/open') return reply(200, replayPlayer.open(payload.text, session.snapshot().hidden))
        else if (request.url === '/replay/frame') return reply(200, replayPlayer.frame(index, payload.seat, payload.animate === true, session.snapshot().hidden))
        else if (request.url === '/replay/close') {
          replayPlayer.close()
          return reply(200, {})
        }
        else if (request.url === '/plaza') {
          const personal = payload.needDecks === true || ['prepare', 'plaza-change-guest-deck'].includes(payload.command) ? await library.list() : []
          const next = await plaza.handle(payload, deck => session.resolveDeckForPlaza(deck, personal))
          return reply(200, payload.needDecks === true ? { ...next, decks: session.deckOptions(personal) } : next)
        }
        else if (request.url === '/plaza/battle') return reply(200, plaza.battle(payload, session.snapshot().hidden))
        else if (request.url.startsWith('/online')) {
          try {
            const command = request.url === '/online/battle' ? { ...payload, command: 'battle' }
              : request.url === '/online/deck-editor' ? { ...payload, command: 'deck-editor' }
                : request.url === '/online/account-page' ? { ...payload, command: 'account-page' } : payload
            return reply(200, await online.handle(command, session.snapshot().hidden))
          } catch (error) {
            return reply(409, { ...online.info(), error: error instanceof Error ? error.message : '联机请求失败。' })
          }
        }
        else if (request.url === '/language') {
          if (payload.locale !== 'zh-CN' && payload.locale !== 'en') throw Error('请选择可用的语言。')
          setLanguage(payload.locale)
          if (Array.isArray(hidden)) session.setLogFilters(hidden)
        }
        else if (request.url === '/tutorial/navigate') session.lessonNavigation(revision, direction)
        else if (request.url === '/tutorial/rules') {
          if (!ruleLessons.some(lesson => lesson.id === id)) throw Error('找不到这项规则练习。')
          return reply(200, { id, trial: runRuleTrial(id, payload.activate !== false), lessons: ruleLessons })
        }
        else if (request.url === '/campaign/start') {
          if (kind === 'tutorial') session.startTutorial(revision, campaigns.tutorial(id, profile.read()))
          else if (kind === 'challenge') session.startChallenge(revision, campaigns.challenge(id, profile.read()), player, await library.list())
          else if (kind === 'challenge-trial' && developerChallenges) {
            const drafts = developerChallenges.read()
            const original = drafts.levels.find(entry => entry.id === id)
            if (!original) throw Error('找不到这道关卡。')
            let level = original
            if (draft && !isProtectedChallenge(id)) {
              if (draft.id !== id || draft.kind !== original.kind) throw Error('关卡草稿无效。')
              const pages = validateChallengePages(drafts.pages)
              level = validateChallenges(drafts.levels.map(entry => entry.id === id ? draft : entry), battleCatalog, pages, publishedPlayerSkins)
                .find(entry => entry.id === id)
            }
            session.startChallenge(revision, level, player, await library.list(), true)
          }
          else throw Error('请选择可用的关卡类型。')
        }
        else if (request.url === '/inspect-decks') return reply(200, { preview: session.inspectDeck(player, rival, await library.list()) })
        else if (request.url === '/deck-editor/save') {
          if (draft?.skin && !contentUnlocked(profile.read().skins, skinUnlockId(draft.skin), publishedPlayerSkins)) throw Error('尚未拥有这款皮肤。')
          return reply(200, { deck: await library.save(draft, id, version) })
        }
        else if (request.url === '/deck-editor/delete') {
          await library.delete(id, version)
          return reply(200, { id })
        }
        else if (request.url === '/deck-editor/import') return reply(200, { draft: library.import(code) })
        else session.setLogFilters(hidden)
      } else if (request.method === 'POST' && request.url === '/step') session.step()
      else if (request.method === 'POST' && request.url === '/restart') session.restart()
      else if (request.method !== 'GET' || request.url !== '/state') return reply(404, { error: '找不到请求的操作。' })
      reply(200, await snapshot(['/action', '/step', '/choice-timeout', '/surrender'].includes(request.url)))
    } catch (error) {
      reply(409, { ...session.snapshot(), error: error instanceof Error ? error.message : '训练引擎请求失败。' })
    }
  })
  server.on('close', () => { evolution?.stop(); batchTraining?.stop() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const plazaTimer = setInterval(() => plaza.tick(), 250)
  plazaTimer.unref()
  server.once('close', () => clearInterval(plazaTimer))
  const url = 'http://127.0.0.1:' + server.address().port
  return { server, url, token }
}

if (process.argv[2] === '--native-restart') {
  const owner = Number(process.argv[3])
  const executable = process.argv[4]
  if (!Number.isSafeInteger(owner) || owner <= 0 || !executable || !executable.endsWith(nativeExecutableName))
    throw Error('原生重新启动参数无效。')
  for (let attempt = 0; attempt < 160; attempt++) {
    try { process.kill(owner, 0) }
    catch (error) {
      if (error.code !== 'ESRCH') throw error
      const child = spawn(executable, [], { cwd: dirname(executable), detached: true, stdio: 'ignore' })
      await once(child, 'spawn')
      child.unref()
      break
    }
    await wait(125)
  }
}

if (process.argv[2] === '--native-host') {
  const [, , , connectionFile, owner, verification] = process.argv
  const ownerPid = Number(owner)
  if (!connectionFile || !Number.isSafeInteger(ownerPid) || ownerPid <= 0) throw Error('Missing native game session.')
  const nativeUpdater = verification === '--verify' ? undefined
    : await installedNativeUpdater(dirname(process.execPath), { restart: async executable => {
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--native-restart', String(ownerPid), executable],
        { windowsHide: true, detached: true, stdio: 'ignore' })
      await once(child, 'spawn')
      child.unref()
    } }).catch(error => { console.error('Cannot initialize native update:', error.message) })
  const { server, url, token } = await startTrainingServer(verification === '--verify' ? {} : {
    nativeUpdater, deckDirectory: join(dirname(connectionFile), 'decks'), profileDirectory: dirname(connectionFile),
  })
  const tempFile = connectionFile + '.tmp'
  try {
    await writeFile(tempFile, JSON.stringify({ url, token }), { flag: 'wx', mode: 0o600 })
    await rename(tempFile, connectionFile)
  } catch (error) {
    server.close()
    throw error
  } finally {
    await rm(tempFile, { force: true })
  }
  const ownerCheck = setInterval(() => {
    try { process.kill(ownerPid, 0) }
    catch (error) {
      if (error.code === 'EPERM') return
      clearInterval(ownerCheck)
      server.closeAllConnections()
      server.close()
      void rm(connectionFile, { force: true })
    }
  }, 1000)
  ownerCheck.unref()
}
