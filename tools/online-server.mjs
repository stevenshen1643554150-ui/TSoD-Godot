import { randomBytes, randomInt } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { availableParallelism, freemem, totalmem } from 'node:os'
import { monitorEventLoopDelay, performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createAccountStore, AccountError } from './online-accounts.mjs'
import { AccountModerationError } from './online-moderation.mjs'
import { clearReleaseState, onlineAiExperienceState, readBotSearchDepth, readJson, readQueuedRelease, readReleaseState, releaseDirectory, releasesRoot,
  writeReleaseState } from './online-release-state.mjs'
import { processAccountCommands } from './online-account-console.mjs'
import { accountDirectoryActions, createAccountRetirement } from './online-account-retirement.mjs'
import { consoleAccess, createConsolePasswordVerifier, readConsolePassword } from './battle-console-access.mjs'
import { createOnlinePresence } from './online-presence.mjs'
import { createNetworkProbe } from './online-network-probe.mjs'
import { createBugReportStore } from './online-bug-reports.mjs'
import { readIdleSettings } from './online-idle-settings.mjs'
import { downloadsManifestName, publishedMediaTypes, r2AssetRedirect } from './r2-downloads.mjs'
import { readOnlinePortSettings } from './online-port.mjs'
import { writeCardStatistics } from './card-statistics-store.mjs'
import { createOnlineMatchStatistics } from './online-match-statistics.mjs'
import { hotPatchMessage, hotPatchNoticeMs, readForcedRelease, sendHotPatchPage } from './online-hot-patch.mjs'
import { dismissAnnouncement, playerAnnouncements, publishAnnouncement } from './online-announcements.mjs'
import { effectiveReleaseRestrictions, initializeDestinationRestrictions, injectDestinationRestrictions } from './online-content-restrictions.mjs'
import { serveNativeUpdate } from './native-update-downloads.mjs'

const releaseId = process.env.TSOD_SERVER_RELEASE || undefined
const release = releaseId ? releaseDirectory(releaseId) : undefined
const content = release && readJson(path.join(release, 'content.json'))
const version = content?.version
const nativeDownloads = process.env.TSOD_NATIVE_CLIENT_UPDATES_DIR ?? path.join(releasesRoot, 'native-client-updates')
const destinationRestrictions = releaseId && initializeDestinationRestrictions(releaseId, content)
globalThis.__tsodDestinationRestrictions = destinationRestrictions || undefined
const r2Manifest = release && process.env.TSOD_DISABLE_R2_DOWNLOADS !== '1' ? path.join(release, downloadsManifestName) : undefined
let r2Downloads
let r2Modified
function refreshR2Downloads() {
  if (!r2Manifest) return
  const modified = statSync(r2Manifest, { throwIfNoEntry: false })?.mtimeMs
  if (modified !== r2Modified) {
    r2Downloads = modified === undefined ? undefined : readJson(r2Manifest)
    r2Modified = modified
  }
}
refreshR2Downloads()
const publicDir = await realpath(release ? path.join(release, 'client') : fileURLToPath(new URL('../dist-online/', import.meta.url)))
const destinationIndex = destinationRestrictions &&
  injectDestinationRestrictions(readFileSync(path.join(publicDir, 'index.html'), 'utf8'), destinationRestrictions)
const moduleFile = release ? path.join(release, 'server', 'rooms.js') : fileURLToPath(new URL('../dist-online-server/rooms.js', import.meta.url))
const { createRoomService, createTeamRoomService, parseTeamAction, selectTeamOpponent, teamActivityConfig, RoomError, accountView, administerOnlineAccount, changeAccount, cleanOnlineMatchHistory, newOnlineAccount, onlinePlayerName, selectRoomIdentity,
  selectExampleOpponent, selectActivityOpponent, selectArenaIdentity, eligibleActivityResult, placePlazaWager, settlePlazaWager, recordOnlineResult, recordOnlineTutorialCompletion, recordOnlineChallengeClear, recordOnlineChallengePlay, missionActivity, validatePublishedContent,
  AccountDataError, collectOnlineArcade, onlineArcadeDeadline, ratingForAccount, queueOpponentStats, onlineProfileAvatar, chargePlazaGuestDeck,
  awardIncidentCompensation, dismissIncidentNotice, hasAcceptedOnlineTest, settleHotPatchAccount } = await import(pathToFileURL(moduleFile).href)
validatePublishedContent?.()
const publicOrigin = process.env.TSOD_PUBLIC_ORIGIN ? new URL(process.env.TSOD_PUBLIC_ORIGIN).origin : undefined
const { port } = readOnlinePortSettings()
const presence = createOnlinePresence()
let idleSettings = readIdleSettings()
let botSearchDepth = readBotSearchDepth()
const spectators = new Map()
const accounts = createAccountStore(path.resolve(process.env.TSOD_ACCOUNT_DIR ?? fileURLToPath(new URL('../player-accounts/', import.meta.url))),
  newOnlineAccount, Date.now, () => idleSettings)
const verifyConsolePassword = createConsolePasswordVerifier()
const instance = randomBytes(12).toString('hex')
const serveNetworkProbe = createNetworkProbe(instance)
const bugReports = createBugReportStore()
const unlimited = { maxMatches: null, maxAiTables: null }
let limits = readReleaseState('server-limits') ?? unlimited
let latestLoad
let savedAiExperience
let aiExperienceDirty = false
let lastAiExperienceSave = 0
const pendingCardStatistics = []
const matchStatistics = createOnlineMatchStatistics()
try { savedAiExperience = readReleaseState(onlineAiExperienceState) }
catch (error) { console.error('Read online AI experience:', error) }

function saveMatch(code, winner, seats, start, end, tierSum, mode, snapshots, computer, state, rewardMode = mode, draftSurrender = false, cardPlayMs, forecasts) {
  try {
    const eligible = state ? eligibleActivityResult(state) : !draftSurrender
    const id = 'online-' + code
    const settlement = { matchGold: {} }
    for (const seat of ['p1', 'p2']) {
      const username = seats[seat]
      if (!username) continue
      const saved = accounts.update(username, data => recordOnlineResult(data, id, winner, seat, start, end, tierSum,
        eligible && state && mode !== 'tutorial' && mode !== 'challenge' && missionActivity
          ? { username, activity: missionActivity(state, seat) } : undefined, mode, eligible, snapshots, computer, rewardMode, cardPlayMs?.[seat], forecasts?.[seat]))
      const gold = saved.economy?.profile?.recent?.find(match => match.id === id)?.goldAwarded
      if (gold > 0) settlement.matchGold[seat] = gold
      if (snapshots && mode === 'ranked') settlement[seat] = saved.rating?.history.findLast(item => item.matchId === id)
    }
    return settlement
  } catch (error) { console.error('Save online match:', error); return false }
}

const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 })
eventLoopDelay.enable()
const rooms = createRoomService({ key: () => randomBytes(18).toString('hex'), seed: () => randomInt(0x100000000),
  plazaTeamService: () => teamRooms,
  liveAiExperience: savedAiExperience,
  onAiExperienceChanged: () => { aiExperienceDirty = true },
  onCardStatistics: (source, sample) => {
    pendingCardStatistics.push({ source, sample, at: Date.now(), id: randomBytes(12).toString('hex') })
  },
  onMatchStatistics: sample => {
    try { matchStatistics.record(sample) }
    catch (error) { console.error('Record online match statistics:', error) }
  },
  onlinePlaza: () => true, onlineConnections: true,
  serverLimits: () => limits,
  botSearchDepth: () => botSearchDepth,
  serverPressure: () => !!latestLoad && (latestLoad.cpu * latestLoad.cores >= 85 || latestLoad.eventLoopP95Ms > 55 ||
    limits.cpuThreshold != null && latestLoad.cpu >= limits.cpuThreshold ||
    limits.memoryThresholdMiB != null && latestLoad.rssBytes >= limits.memoryThresholdMiB * 1024 ** 2),
  readRating: ratingForAccount && (username => ratingForAccount(accounts.readData(username) ?? {})),
  readQueueStats: queueOpponentStats && ((username, mode) => {
    const data = accounts.readData(username) ?? {}
    return { ...queueOpponentStats(data, mode), avatarSkin: onlineProfileAvatar(data) }
  }),
  onAbort: (report, participants, compensation) => {
    try {
      bugReports.save({ ...report, release: releaseId })
      for (const username of new Set(participants)) {
        accounts.update(username, data => awardIncidentCompensation(data, report.id, compensation, report.time))
      }
      return true
    } catch (error) { console.error('Save online event chain incident:', error); return false }
  },
  onFinish: (code, state, seats, start, end, tierSum, mode, snapshots, computer, rewardMode, cardPlayMs, forecasts) =>
    saveMatch(code, state.winner, seats, start, end, tierSum, mode, snapshots, computer, state, rewardMode, false, cardPlayMs, forecasts),
  onArenaDraftFinish: (code, result, seats, start, end, tierSum = 0, mode = 'arena', computer = false, rewardMode = mode) =>
    saveMatch(code, result.winner, seats, start, end, tierSum, mode, undefined, computer, undefined, rewardMode, result.reason === 'surrender'),
  onBet: (username, room, wager) => accounts.update(username, data => placePlazaWager(data, room, wager)),
  readTutorialProgress: username => accounts.readData(username)?.economy?.tutorialStage,
  onTutorialComplete: recordOnlineTutorialCompletion && ((username, stage) => {
    try {
      let granted
      accounts.update(username, data => {
        const result = recordOnlineTutorialCompletion(data, stage)
        granted = result.granted
        return result.data
      })
      return { granted }
    }
    catch (error) { console.error('Save tutorial completion:', error); return false }
  }),
  onChallengePlay: recordOnlineChallengePlay && ((username, attempt, elapsedMs, outcome, forecast) => {
    try { accounts.update(username, data => recordOnlineChallengePlay(data, attempt, elapsedMs, outcome, forecast)); return true }
    catch (error) { console.error('Save challenge play time:', error); return false }
  }),
  onGuestDeckChange: chargePlazaGuestDeck && ((username, price) => accounts.update(username, data => chargePlazaGuestDeck(data, price))),
  onChallengeClear: (username, id, reward) => {
    let granted
    accounts.update(username, data => {
      const result = recordOnlineChallengeClear?.(data, id, reward)
      if (!result) {
        const cleared = Array.isArray(data.clearedChallenges) ? data.clearedChallenges : []
        return cleared.includes(id) ? data : { ...data, clearedChallenges: [...cleared, id] }
      }
      granted = result.granted
      return result.data
    })
    return granted
  },
  onPayout: (username, notice) => {
    try { accounts.update(username, data => settlePlazaWager(data, notice)); return true }
    catch (error) { console.error('Save plaza payout:', error); return false }
  },
})

const teamRooms = createTeamRoomService?.({
  key: () => randomBytes(18).toString('hex'), seed: () => randomInt(0x100000000), clock: Date.now,
  activity: teamActivityConfig, bot: selectTeamOpponent, parseAction: parseTeamAction,
  canStart: () => rooms.hasRoomCapacity(),
  areFriends: (account, friend) => accounts.areFriends(account, friend),
  blocked: account => !!(rooms.activeMatch?.(account) || rooms.activeQueue?.(account) || rooms.playingPlazaGame?.(account) || rooms.plazaMode?.(account)),
  onBet: (username, room, wager) => accounts.update(username, data => placePlazaWager(data, room, wager)),
  onPayout: (username, notice) => {
    try { accounts.update(username, data => settlePlazaWager(data, notice)); return true }
    catch (error) { console.error('Save 2v2 plaza payout:', error); return false }
  },
  onFinish: ({ id, mode, plaza, accounts: seats, identities, game, startedAt, endedAt }) => {
    try {
      const team = seat => seat === 'p1' || seat === 'p3' ? 'A' : 'B'
      const entries = Object.entries(seats)
      const ratings = Object.fromEntries(entries.flatMap(([seat, username]) =>
        username && mode === 'ranked' ? [[seat, ratingForAccount(accounts.readData(username) ?? {})]] : []))
      const tierSum = Object.values(identities).reduce((sum, player) => sum + player.tier, 0) / 2
      const eligible = eligibleActivityResult(game)
      const computer = entries.some(([, username]) => !username)
      for (const [seat, username] of entries) if (username) {
        const controlled = game.controlSwapped ? { p1: 'p2', p2: 'p1', p3: 'p4', p4: 'p3' }[seat] : seat
        const winner = game.winner === null ? null : team(game.winner) === team(controlled) ? 'p1' : 'p2'
        const opponents = Object.entries(ratings).filter(([id]) => team(id) !== team(seat)).map(([, rating]) => rating)
        const snapshots = ratings[seat] && opponents.length ? {
          p1: ratings[seat],
          p2: { points: Math.round(opponents.reduce((sum, rating) => sum + rating.points, 0) / opponents.length),
            placementMatches: Math.min(...opponents.map(rating => rating.placementMatches)), placementWins: 0 },
        } : undefined
        accounts.update(username, data => recordOnlineResult(data, 'online-team-' + id, winner, 'p1', startedAt, endedAt,
          tierSum, eligible && missionActivity ? { username, activity: missionActivity(game, controlled) } : undefined,
          plaza ? 'plaza' : mode, eligible, snapshots, computer,
          plaza ? mode === 'arena' ? 'plazaArena' : mode === 'activity' ? 'plazaActivity' : 'plaza' : mode,
          eligible ? Math.max(0, endedAt - startedAt) : 0, undefined, '2v2'))
      }
      return true
    } catch (error) { console.error('Save online team match:', error); return false }
  },
})

function reconcileWagers(account) {
  const migrated = cleanOnlineMatchHistory?.(account.data) ?? account.data
  const stale = Object.entries(account.data.plazaWagers ?? {}).filter(([room]) => !rooms.hasRoom?.(room) && !teamRooms?.hasRoom?.(room))
  if ((!stale.length || !settlePlazaWager) && migrated === account.data) return account.data
  return accounts.update(account.username, data => {
    const clean = cleanOnlineMatchHistory?.(data) ?? data
    return settlePlazaWager ? stale.reduce((current, [room, wager]) =>
      settlePlazaWager(current, { room, payout: wager.amount, outcome: 'refund' }), clean) : clean
  })
}

const jackpots = []
const arcadeTimers = new Map()
function publishJackpot(notice) {
  if (!notice || jackpots.some(item => item.internalId === notice.id)) return
  const id = randomBytes(12).toString('hex')
  jackpots.push({ ...notice, id, internalId: notice.id })
  if (jackpots.length > 24) jackpots.shift()
}
function recentJackpots() {
  const oldest = Date.now() - 15 * 60 * 1000
  return jackpots.filter(item => item.at >= oldest).map(({ internalId: _internalId, ...notice }) => notice)
}
function payArcade(username) {
  let jackpot
  const data = accounts.update(username, current => {
    const settlement = collectOnlineArcade(current, username)
    jackpot = settlement.jackpot
    return settlement.data
  })
  publishJackpot(jackpot)
  return data
}
function scheduleArcade(username, data) {
  if (!onlineArcadeDeadline) return
  const deadline = onlineArcadeDeadline(data)
  const previous = arcadeTimers.get(username)
  if (previous?.deadline === deadline) return
  if (previous) clearTimeout(previous.timer)
  if (!Number.isFinite(deadline)) { arcadeTimers.delete(username); return }
  const timer = setTimeout(() => {
    arcadeTimers.delete(username)
    try { scheduleArcade(username, payArcade(username)) }
    catch (error) { console.error('Save arcade payout:', error) }
  }, Math.max(0, deadline - Date.now()))
  timer.unref()
  arcadeTimers.set(username, { deadline, timer })
}
function lobbyAccount(username, data) {
  if (onlineArcadeDeadline && onlineArcadeDeadline(data) <= Date.now()) data = payArcade(username)
  scheduleArcade(username, data)
  const view = accountView(username, data)
  const teamLobby = teamRooms?.status(username)
  return { ...view, onlinePlayers: presence.onlineCount(), activeMatch: rooms.activeMatch?.(username), activeGame: rooms.activePlazaGame?.(username),
    activeQueue: rooms.activeQueue?.(username), release: releaseId,
    teamLobby: teamLobby && { ...teamLobby, invitations: teamLobby.invitations.map(invite => {
      const inviter = accounts.readData(invite.from)
      return inviter ? { ...invite, fromName: onlinePlayerName(invite.from, inviter) } : invite
    }) },
    idleSession: accountIdleStatus(username),
    battleConsole: consoleAccess(data),
    jackpotNotices: view.economy.notices?.all === false || view.economy.notices?.jackpot === false ? [] : recentJackpots() }
}
function watchSession(username) {
  const watch = spectators.get(username)
  if (watch && watch.until > Date.now()) return watch
  if (watch) spectators.delete(username)
}
const watchingRoom = username => watchSession(username)?.room
function startWatching(account, room, follow) {
  spectators.set(account.username, { room, follow, until: Date.now() + 45_000, name: onlinePlayerName(account.username, account.data) })
  accounts.markInteraction(account.username)
}
function spectatorNames(username, room) {
  const now = Date.now()
  const names = []
  for (const [viewer, watch] of spectators) {
    if (watch.until <= now) spectators.delete(viewer)
    else if (viewer !== username && watch.room === room) names.push(watch.name)
  }
  return names.sort((first, second) => first.localeCompare(second))
}
const idleProtected = username => !!teamRooms?.matchByAccount.has(username) || !!rooms.activeMatch?.(username) || !!rooms.playingPlazaGame?.(username) ||
  !!rooms.watchingPlazaGame?.(username) || !!watchSession(username)
const accountIdleStatus = username => accounts.idleStatus(username, idleProtected(username))
function removePlayerPresence(name) {
  spectators.delete(name)
  rooms.leaveWaitingAreas(name)
  teamRooms?.leaveWaiting(name)
  presence.forget(name)
}

function canRetireAccount(username, data) {
  return !teamRooms?.matchByAccount.has(username) && !rooms.activeMatch?.(username) && !rooms.playingPlazaGame?.(username) &&
    !rooms.hasUnsettledAccountMatch?.(username) && !Object.keys(data.plazaWagers ?? {}).length
}

function removeRetiredAccountPresence(username) {
  removePlayerPresence(username)
  clearTimeout(arcadeTimers.get(username)?.timer)
  arcadeTimers.delete(username)
}

const manageRetirement = createAccountRetirement(accounts, {
  canRetire: canRetireAccount, removePresence: removeRetiredAccountPresence,
})

function managePlayers(username, request) {
  if (accountDirectoryActions.includes(request.action)) return manageRetirement(username, request)
  if (request.action === 'announce') return publishAnnouncement(request.reason)
  if (request.action === 'set-administrator') return accounts.setAdministrator(username, request.administrator)
  if (request.action !== 'list') {
    accounts.moderate(username, request)
    if (request.action !== 'unban') removePlayerPresence(username)
  }
  const nameOf = username => {
    const data = accounts.readData(username)
    return data ? onlinePlayerName(username, data) : username
  }
  return {
    players: presence.onlinePlayers().sort().map(username => ({ username, name: nameOf(username) })),
    bans: accounts.activeBans().map(([username, ban]) => ({ username, name: nameOf(username), ...ban })),
  }
}

function expireIdleSessions(username) {
  const expired = accounts.expireIdle(idleProtected, username)
  for (const name of expired) {
    removePlayerPresence(name)
    try {
      if (accounts.readData(name)?.economy?.arcade?.blackjack?.settled === false) {
        const data = accounts.update(name, current => changeAccount(current,
          { command: 'arcade', action: { type: 'close' } }, name).data)
        scheduleArcade(name, data)
      }
    } catch (error) { console.error('Close idle arcade session:', error) }
  }
  return expired
}
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  ...publishedMediaTypes,
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

function moderationResponse(res, notice) {
  return json(res, 401, { code: 'player-moderation', moderation: notice,
    error: notice.kind === 'ban' ? '此账号已被封禁。' : '你已被管理员踢下线。' })
}

function hotPatchResponse(res) {
  res.setHeader('Retry-After', '2')
  return json(res, 503, { code: 'hot-patch', error: hotPatchMessage })
}

async function serveApi(req, res, route) {
  if (req.method !== 'POST' || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    return json(res, 405, { error: '需要 JSON 请求。' })
  }
  const origin = req.headers.origin
  if (!origin || (origin !== publicOrigin && origin !== 'https://' + req.headers.host && origin !== 'http://' + req.headers.host)) {
    return json(res, 403, { error: '请从游戏页面操作房间。' })
  }
  if (forcingRelease) return hotPatchResponse(res)
  const buffers = []
  let total = 0
  for await (const part of req) {
    total += part.length
    if (total > 8192) {
      json(res, 413, { error: '请求过大。' })
      return
    }
    buffers.push(part)
  }
  let request
  try { request = JSON.parse(Buffer.concat(buffers).toString('utf8')) }
  catch { return json(res, 400, { error: '请求格式无效。' }) }
  if (!request || typeof request !== 'object' || Array.isArray(request)) return json(res, 400, { error: '请求格式无效。' })
  if (forcingRelease) return hotPatchResponse(res)
  try {
    const session = accounts.accountFor(req)
    const accountEntry = route === '/api/account' && ['register', 'login', 'logout', 'change-password'].includes(request.command)
    if (!accountEntry && session.moderationNotice) return moderationResponse(res, session.moderationNotice)
    if (!accountEntry && (session.idle || session.account && expireIdleSessions(session.account.username).has(session.account.username))) {
      // The token is already revoked. Keep the cookie until sign-in or logout so concurrent requests can identify the idle logout.
      return json(res, 401, { code: 'idle-logout', error: '闲置超时，已自动退出登录。' })
    }
    if (accountEntry || route === '/api/account' && request.command === 'status') {
      let leaving
      if (request.command === 'logout') {
        const { account } = session
        if (account) {
          if (rooms.activeMatch?.(account.username)?.matchIntro)
            return json(res, 409, { error: '对局即将开始，请回到对局。' })
          leaving = account.username
          spectators.delete(leaving)
          rooms.leaveWaitingAreas(leaving)
        }
      }
      const account = request.command === 'status' ? session.account : await accounts.authenticate(req, res, request.command, request)
      if (forcingRelease) {
        res.removeHeader('Set-Cookie')
        return hotPatchResponse(res)
      }
      if (leaving) presence.leave(req, leaving)
      if (account) {
        presence.seen(req, account.username)
        rooms.playerSeen?.(account.username)
      }
      return json(res, 200, account ? lobbyAccount(account.username, reconcileWagers(account)) : null)
    }
    const { account } = session
    if (!account) return json(res, 401, { error: '请登录后操作。' })
    if (hasAcceptedOnlineTest && !hasAcceptedOnlineTest(account.data) &&
        !(route === '/api/account' && ['accept-test-notice', 'interaction', 'prepare-account-deletion', 'delete-account'].includes(request.command))) {
      return json(res, 403, { code: 'test-notice-required', error: '请先阅读并确认联机测试须知。' })
    }
    presence.seen(req, account.username)
    rooms.playerSeen?.(account.username)
    teamRooms?.playerSeen(account.username)
    if (route === '/api/account' && request.command === 'interaction') {
      accounts.markInteraction(account.username)
      return json(res, 200, accountIdleStatus(account.username))
    }
    if (route === '/api/account' && request.command === 'announcements') {
      return json(res, 200, playerAnnouncements(account.data))
    }
    if (route === '/api/account' && request.command === 'dismiss-announcement') {
      accounts.update(account.username, data => dismissAnnouncement(data, request.id))
      return json(res, 200, null)
    }
    if (route === '/api/account' && (request.command === 'watch-heartbeat' || request.command === 'watch-end')) {
      let names
      const watch = watchSession(account.username)
      if (watch && (watch.follow ? watch.follow === request.follow : typeof request.room === 'string' && watch.room === request.room)) {
        if (request.command === 'watch-heartbeat') {
          startWatching(account, watch.room, watch.follow)
          if (watch.room !== undefined) {
            rooms.renewPlazaWatch?.(account.username, watch.room)
            names = spectatorNames(account.username, watch.room)
          }
        }
        else { spectators.delete(account.username); accounts.markInteraction(account.username) }
      }
      return json(res, 200, { ...accountIdleStatus(account.username), ...(names && { spectatorNames: names }) })
    }
    account.data = reconcileWagers(account)
    if (route === '/api/online' && typeof request.command === 'string' && request.command.startsWith('team-') && teamRooms) {
      try {
        if (request.command === 'team-ready' || request.command === 'team-start') {
          const current = teamRooms.handle({ command: 'team-status' }, account.username)
          request.identity = current.party?.mode === 'arena' ? selectArenaIdentity(account.username, account.data)
            : selectRoomIdentity(account.username, account.data, request.deckId)
        }
        const result = teamRooms.handle(request, account.username)
        if (request.command === 'team-watch') {
          startWatching(account, request.room)
          return json(res, 200, { ...result, spectatorNames: spectatorNames(account.username, request.room) })
        }
        return json(res, 200, result)
      } catch (error) { throw new RoomError(error instanceof Error ? error.message : '2v2 请求失败。') }
    }
    if (route === '/api/online' && request.command === 'friend-inbox') {
      return json(res, 200, accounts.friendInbox(account.username).flatMap(item => {
        const data = accounts.readData(item.username)
        return data ? [{ ...item, name: onlinePlayerName(item.username, data) }] : []
      }))
    }
    if (route === '/api/online' && request.command === 'dismiss-friend-acceptance') {
      accounts.dismissFriendAcceptance(account.username, request.friend, request.at)
      return json(res, 200, null)
    }
    if (route === '/api/online' && request.command === 'player-profile') {
      const links = accounts.friends(account.username, 'friends')
      const target = typeof request.actorId === 'string'
        ? rooms.plazaProfileAccount?.(account.username, request.actorId)
        : links.find(link => link.username === request.friend)?.username
      const data = target && accounts.readData(target)
      if (!data) throw new AccountError('暂时无法查看该玩家的资料。')
      return json(res, 200, { username: target, name: onlinePlayerName(target, data), skin: onlineProfileAvatar(data),
        online: presence.isOnline(target), relation: links.find(link => link.username === target)?.relation ?? null,
        ...queueOpponentStats(data, 'ranked') })
    }
    if (route === '/api/online' && request.command === 'friend-team-watch-replay') {
      if (!teamRooms?.friendReplay || !accounts.areFriends(account.username, request.friend) || typeof request.room !== 'string')
        throw new AccountError('暂时无法下载好友的 2v2 录像。')
      return json(res, 200, teamRooms.friendReplay(account.username, request.friend, request.room))
    }
    if (route === '/api/online' && ['friends', 'friend-request', 'friend-accept', 'friend-remove', 'friend-watch', 'friend-follow'].includes(request.command)) {
      if (request.command === 'friend-follow') {
        if (!accounts.areFriends(account.username, request.friend)) throw new AccountError('只有好友可以从好友列表观战。')
        if (typeof request.room !== 'string' || !Number.isSafeInteger(request.revision) ||
            typeof request.follow !== 'string' || !/^[a-f0-9]{32}$/.test(request.follow)) throw new AccountError('观战请求无效。')
        const team = request.includeTeam === true
          ? teamRooms?.followFriend?.(account.username, request.friend, request.room, request.revision) : undefined
        const result = team ?? rooms.followFriend(account.username, request.friend, request.room, request.revision, request.catchUp === true)
        if ('waiting' in result) {
          startWatching(account, undefined, request.follow)
          return json(res, 200, result)
        }
        startWatching(account, result.room, request.follow)
        return json(res, 200, { room: result.room, ...(team && { team: true }),
          view: { ...result.view, spectatorNames: spectatorNames(account.username, result.room) } })
      }
      if (request.command === 'friend-watch') {
        if (!accounts.areFriends(account.username, request.friend)) throw new AccountError('只有好友可以从好友列表观战。')
        if (typeof request.room !== 'string' || !Number.isSafeInteger(request.revision)) throw new AccountError('观战请求无效。')
        if (!rooms.watchFriend) throw new AccountError('联机服更新后可观战好友。')
        const view = rooms.watchFriend(account.username, request.friend, request.room, request.revision, request.catchUp === true)
        startWatching(account, request.room)
        return json(res, 200, { ...view, spectatorNames: spectatorNames(account.username, request.room) })
      }
      const friends = accounts.friends(account.username, request.command, request.friend).flatMap(link => {
        const data = accounts.readData(link.username)
        return data ? [{ ...link, name: onlinePlayerName(link.username, data), skin: onlineProfileAvatar(data),
          avatarFrame: data.economy?.cosmetics?.equipped?.frame,
          ...(link.relation === 'friend' && { online: presence.isOnline(link.username),
            match: rooms.friendMatch?.(account.username, link.username) ??
              (request.includeTeam === true ? teamRooms?.friendMatch?.(account.username, link.username) : undefined) }) }] : []
      })
      return json(res, 200, friends)
    }
    if (route === '/api/account') {
      if (request.command === 'prepare-account-deletion' || request.command === 'delete-account') {
        if (!canRetireAccount(account.username, account.data)) {
          throw new AccountError('请等待对局和下注结算完毕，再注销账号。')
        }
        if (request.command === 'prepare-account-deletion') {
          return json(res, 200, { confirmation: accounts.prepareDeletion(req) })
        }
        accounts.deleteAccount(req, res, request.confirmation)
        removeRetiredAccountPresence(account.username)
        return json(res, 200, null)
      }
      if (request.command === 'battle-console-check') {
        if (!consoleAccess(account.data).enabled) return json(res, 403, { error: '对局控制台已关闭或权限已撤销。' })
        return json(res, 200, null)
      }
      if (request.command === 'battle-console-unlock' || request.command === 'battle-console-toggle') {
        const config = readConsolePassword()
        if (request.command === 'battle-console-unlock') {
          if (account.data.battleConsole?.revoked) throw new AccountError('该账号的对局控制台权限已撤销。')
          if (!await verifyConsolePassword(account.username, request.password, config)) {
            throw new AccountError('控制台密码无效，或尝试次数过多。')
          }
          if (!accounts.accountFor(req).account) return json(res, 401, { error: '请登录后操作。' })
          if (readConsolePassword()?.version !== config.version) throw new AccountError('控制台密码已更新，请使用新密码。')
        } else if (typeof request.enabled !== 'boolean') throw new AccountError('无效的控制台设置。')
        const data = accounts.update(account.username, current => {
          if (current.battleConsole?.revoked) throw new AccountError('该账号的对局控制台权限已撤销。')
          if (request.command === 'battle-console-toggle' && !consoleAccess(current, config).granted) {
            throw new AccountError('请先解锁对局控制台。')
          }
          return { ...current, battleConsole: { version: config.version,
            ...((request.command === 'battle-console-unlock' || request.enabled) && { enabled: true }) } }
        })
        return json(res, 200, { account: lobbyAccount(account.username, data) })
      }
      if (request.command === 'notice-feed') {
        const preferences = account.data.economy?.notices
        return json(res, 200, preferences?.all === false || preferences?.jackpot === false ? [] : recentJackpots())
      }
      let result
      const data = accounts.update(account.username, current => {
        if (request.command === 'dismiss-incident-notice') {
          return dismissIncidentNotice?.(current, request.id) ?? current
        }
        if (request.command === 'dismiss-plaza-notice') {
          return { ...current, plazaNotices: (current.plazaNotices ?? []).filter(notice => notice.room !== request.room) }
        }
        const change = changeAccount(current, request, account.username)
        result = change.result
        return change.data
      })
      if (request.command === 'arcade') {
        publishJackpot(result)
        result = undefined
      }
      return json(res, 200, { account: lobbyAccount(account.username, data), result })
    }
    if ((teamRooms?.partyByAccount.has(account.username) || teamRooms?.matchByAccount.has(account.username)) &&
        ['enqueue', 'start-ai', 'start-activity', 'start-arena-ai', 'start-tutorial', 'start-challenge', 'sit', 'prepare'].includes(request.command)) {
      throw new RoomError('请先离开当前 2v2 房间。')
    }
    if (request.command === 'start-tutorial') {
      const onboarding = account.data.economy?.profile?.onboarding
      if (onboarding === 'nickname') throw new AccountDataError('请先设置昵称。')
      request.name = onlinePlayerName(account.username, account.data)
      const existing = onboarding === 'tutorial-choice' && rooms.activeMatch?.(account.username)
      const result = existing?.mode === 'tutorial' ? { ticket: existing.ticket } : rooms.handle(request, account.username)
      const data = onboarding === 'tutorial-choice' ? accounts.update(account.username, current =>
        changeAccount(current, { command: 'finish-onboarding' }, account.username).data) : account.data
      return json(res, 200, { ...result, account: lobbyAccount(account.username, data) })
    }
    if (request.command === 'sit') request.name = onlinePlayerName(account.username, account.data)
    if (request.command === 'start-challenge') {
      request.name = onlinePlayerName(account.username, account.data)
      request.identity = request.deckId ? selectRoomIdentity(account.username, account.data, request.deckId) : undefined
    }
    const tableMode = rooms.plazaMode?.(account.username)
    if (request.command === 'start-arena-ai' || request.command === 'enqueue' && request.mode === 'arena' ||
      request.command === 'prepare' && tableMode && tableMode !== 'classic') {
      request.identity = selectArenaIdentity?.(account.username, account.data)
    } else if (request.command === 'enqueue' || request.command === 'prepare' || request.command === 'start-ai' || request.command === 'start-activity') {
      request.identity = selectRoomIdentity(account.username, account.data, request.deckId)
    }
    if (request.command === 'start-ai' && selectExampleOpponent) request.opponent = selectExampleOpponent(request.opponentId)
    if (request.command === 'start-activity' && selectActivityOpponent) request.opponent = selectActivityOpponent()
    if (request.command === 'plaza-change-guest-deck') {
      if (tableMode && tableMode !== 'classic') throw new RoomError('此桌的套牌由模式决定。')
      request.deck = selectRoomIdentity(account.username, account.data, request.deckId).deck
    }
    const progress = Array.isArray(account.data.clearedChallenges) ? account.data.clearedChallenges : []
    const plaza = ['plaza', 'plaza-area', 'plaza-portal', 'plaza-move', 'plaza-invite', 'plaza-cancel-invite', 'plaza-change-guest-deck', 'sit', 'stand', 'prepare', 'unprepare',
      'bet', 'plaza-approach-table', 'plaza-approach-watch', 'plaza-watch-return'].includes(request.command)
    const visitor = plaza && onlineProfileAvatar
      ? { name: onlinePlayerName(account.username, account.data), skin: onlineProfileAvatar(account.data),
        cosmetics: account.data.economy?.cosmetics?.equipped } : undefined
    const started = performance.now()
    const result = rooms.handle(request, account.username, progress, visitor)
    if (result && (request.command === 'poll' || request.command === 'act' || request.command === 'ready')) {
      rooms.recordLinkDiagnostics?.(request.linkSample?.rttMs, request.linkSample?.backlog)
      return json(res, 200, { ...result, handledMs: performance.now() - started })
    }
    if (result?.actors && result?.tables) {
      return json(res, 200, { ...result, onlinePlayers: presence.onlineCount(),
        plazaPlayers: rooms.plazaPlayerAccounts?.().filter(name => presence.isOnline(name)).length })
    }
    if (request.command === 'watch' && typeof request.room === 'string') {
      startWatching(account, request.room)
      return json(res, 200, { ...result, spectatorNames: spectatorNames(account.username, request.room) })
    }
    if (request.command === 'plaza-watch-return' && watchingRoom(account.username) === request.room) spectators.delete(account.username)
    return json(res, 200, result)
  }
  catch (error) {
    if (error instanceof AccountModerationError) return moderationResponse(res, error.notice)
    if (error instanceof RoomError || error instanceof AccountError || error instanceof AccountDataError) return json(res, 400, { error: error.message })
    throw error
  }
}

async function serve(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  const url = new URL(req.url ?? '/', 'http://localhost')
  const pathname = url.pathname
  if ((pathname === '/api/native-client-update' || pathname.startsWith('/native-client-updates/')) &&
      await serveNativeUpdate(req, res, url, nativeDownloads, version)) return
  if (pathname === '/__network-test' || pathname.startsWith('/__network-test/')) return serveNetworkProbe(req, res, pathname)
  if (pathname === '/api/online' || pathname === '/api/account') {
    res.setHeader('X-TSOD-Release-Version', version)
    const clientRelease = req.headers['x-tsod-client-release-version']
    if (pathname === '/api/online' && typeof clientRelease === 'string' && clientRelease !== version)
      return json(res, 409, { error: '服务器版本为 ' + version + '，请使用对应版本的原生客户端。' })
    return serveApi(req, res, pathname)
  }
  if (pathname === '/api/version' && req.method === 'GET') {
    const pending = process.send && readQueuedRelease()
    return json(res, 200, { game: 'dimension-summon', version, pending: !!pending && pending.id !== releaseId,
      ...(url.searchParams.get('steam') === '1' && destinationRestrictions && { restrictions: destinationRestrictions }),
      ...(forcingRelease && { maintenance: true }) })
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: '不支持此请求。' })
  if (forcingRelease && (pathname === '/' || pathname === '/index.html')) return sendHotPatchPage(req, res)
  if (destinationIndex && (pathname === '/' || pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
    return res.end(req.method === 'HEAD' ? undefined : destinationIndex)
  }
  const candidate = path.resolve(publicDir, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
  const file = await realpath(candidate).catch(() => undefined)
  const media = file && contentTypes[path.extname(file).toLowerCase()]
  const info = file && file.startsWith(publicDir + path.sep) && media ? await stat(file) : undefined
  if (!info?.isFile()) {
    return json(res, 404, { error: '未找到。' })
  }
  const download = r2AssetRedirect(r2Downloads, req.headers.host, path.relative(publicDir, file).split(path.sep).join('/'))
  const versionedLegacy = pathname.startsWith('/legacy-cards/') && /^[a-f0-9]{20}$/.test(url.searchParams.get('v') ?? '')
  if (download) {
    res.writeHead(307, { Location: download, 'Cache-Control': pathname.startsWith('/assets/') || versionedLegacy ? 'public, max-age=300' : 'no-store' })
    return res.end()
  }
  const headers = { 'Content-Type': media, 'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }
  if (pathname.startsWith('/legacy-cards/')) {
    const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`
    headers.ETag = etag
    headers['Cache-Control'] = 'public, max-age=300'
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers)
      return res.end()
    }
  }
  if (media.startsWith('audio/')) {
    headers['Accept-Ranges'] = 'bytes'
    headers['Content-Length'] = info.size
    if (req.method === 'GET' && req.headers.range) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      const start = range?.[1] ? Number(range[1]) : Math.max(0, info.size - Number(range?.[2]))
      const end = Math.min(info.size - 1, range?.[1] && range[2] ? Number(range[2]) : info.size - 1)
      if (!range || (!range[1] && !range[2]) || !Number.isSafeInteger(start) || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${info.size}`, 'Accept-Ranges': 'bytes' })
        return res.end()
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1 })
      return createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
    }
  }
  res.writeHead(200, headers)
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
}

const server = createServer((req, res) => void serve(req, res).catch(error => {
  console.error('Online server:', error)
  if (!res.headersSent) json(res, 500, { error: '联机服务器暂时无法完成请求。' })
  else res.destroy()
}))
function saveAiExperience(force = false) {
  const now = Date.now()
  if (!aiExperienceDirty || !force && now - lastAiExperienceSave < 2500) return
  lastAiExperienceSave = now
  writeReleaseState(onlineAiExperienceState, rooms.aiExperienceSnapshot())
  aiExperienceDirty = false
}

let closing = false
function closeForRestart(code, force = false) {
  if (closing) return
  closing = true
  server.close(() => {
    try { saveAiExperience(true) }
    catch (error) { console.error('Save online AI experience:', error) }
    saveCardStatistics()
    saveMatchStatistics()
    process.exit(code)
  })
  if (force) server.closeAllConnections()
}

function saveCardStatistics() {
  try {
    writeCardStatistics('online', pendingCardStatistics)
    pendingCardStatistics.length = 0
  } catch (error) { console.error('Save card statistics:', error) }
}

function saveMatchStatistics() {
  try { matchStatistics.flush() }
  catch (error) { console.error('Save online match statistics:', error) }
}

if (process.send) process.once('disconnect', () => closeForRestart(0))
let restartAt
let reloadingRestrictions = false
let forcingRelease
let lastHeartbeat = 0
let lastIdleCheck = 0
let appliedQueue
let cpuSnapshot = process.cpuUsage()
let cpuSampleAt = performance.now()

const hotPatchSettlementState = 'hot-patch-settlement'
function finishHotPatchSettlement(plan = readReleaseState(hotPatchSettlementState)) {
  if (!plan || !settleHotPatchAccount) return
  for (const [username, target] of plan.targets) {
    if (accounts.readData(username)) accounts.update(username, data => settleHotPatchAccount(data, plan.id, target, plan.at))
  }
  clearReleaseState(hotPatchSettlementState)
}
finishHotPatchSettlement()

function sampleServer() {
  const now = performance.now()
  const cpu = process.cpuUsage()
  const cores = availableParallelism()
  const usage = (cpu.user + cpu.system - cpuSnapshot.user - cpuSnapshot.system) / Math.max(1, now - cpuSampleAt) / 10 / cores
  cpuSnapshot = cpu
  cpuSampleAt = now
  const { rss, heapUsed } = process.memoryUsage()
  const eventLoopP95Ms = eventLoopDelay.percentile(95) / 1e6
  eventLoopDelay.reset()
  return { ...rooms.matchLoad?.(), cpu: Math.min(100, Math.max(0, usage)), cores,
    rssBytes: rss, heapBytes: heapUsed, freeBytes: freemem(), totalBytes: totalmem(), eventLoopP95Ms }
}

setInterval(() => {
  if (closing) return
  try {
    if (!forcingRelease && process.send && server.listening) {
      const queued = readQueuedRelease()
      if (queued?.id && queued.id !== releaseId && !queued.holding && rooms.hotPatchTargets && settleHotPatchAccount &&
          readForcedRelease(queued.id)?.instance === instance) {
        const targets = new Map(rooms.hotPatchTargets())
        for (const username of teamRooms?.interruptedAccounts() ?? []) {
          targets.set(username, { ...targets.get(username), interrupted: true, wagers: targets.get(username)?.wagers ?? [] })
        }
        for (const [username, notice] of teamRooms?.unsettledWagers?.() ?? []) {
          const target = targets.get(username) ?? { interrupted: false, wagers: [] }
          target.wagers.push(notice)
          targets.set(username, target)
        }
        const plan = { id: queued.id, at: Date.now(), targets: [...targets] }
        writeReleaseState(hotPatchSettlementState, plan)
        forcingRelease = { restartAt: plan.at + hotPatchNoticeMs, settled: false }
        accounts.revokeAllSessions()
      }
    }
    if (forcingRelease) {
      if (!forcingRelease.settled) {
        finishHotPatchSettlement()
        forcingRelease.settled = true
      }
      if (Date.now() >= forcingRelease.restartAt) {
        accounts.revokeAllSessions()
        closeForRestart(75, true)
      }
      return
    }
  } catch (error) {
    console.error('Force online release:', error)
    if (forcingRelease) return
  }
  try { rooms.tick() }
  catch (error) { console.error('Online match clock:', error) }
  try { teamRooms?.tick() }
  catch (error) { console.error('Online team match clock:', error) }
  try { saveAiExperience() }
  catch (error) { console.error('Save online AI experience:', error) }
  try {
    if (Date.now() - lastIdleCheck >= 1000) {
      lastIdleCheck = Date.now()
      saveCardStatistics()
      saveMatchStatistics()
      idleSettings = readIdleSettings()
      botSearchDepth = readBotSearchDepth()
      refreshR2Downloads()
      if (process.send && releaseId && content?.keepDestinationRestrictions && content.skinSexinessScores && !reloadingRestrictions) {
        const current = effectiveReleaseRestrictions(releaseId, content)
        const loaded = new Set(destinationRestrictions?.skins)
        reloadingRestrictions = loaded.size !== current.skins.length || current.skins.some(id => !loaded.has(id))
      }
      expireIdleSessions()
    }
    if (!process.send || !server.listening) return
    const pending = readQueuedRelease()
    const updating = (!!pending && pending.id !== releaseId) || reloadingRestrictions
    let waitingForMatches = false
    if (updating) {
      rooms.drain()
      teamRooms?.drain()
      waitingForMatches = rooms.hasUnsettledMatches() || (teamRooms?.hasUnsettledMatches() ?? false)
      if (!waitingForMatches && !pending?.holding) restartAt ??= Date.now() + 5000
      else restartAt = undefined
    }
    if (Date.now() - lastHeartbeat >= 2500) {
      lastHeartbeat = Date.now()
      limits = readReleaseState('server-limits') ?? unlimited
      const update = readReleaseState('plaza-queue-update')
      if (update?.instance === instance && update.id !== appliedQueue && Date.now() < update.until && rooms.setPlazaQueue) {
        rooms.setPlazaQueue(update.order)
        appliedQueue = update.id
      }
      latestLoad = rooms.matchLoad ? sampleServer() : undefined
      writeReleaseState('running', { pid: process.pid, time: lastHeartbeat, instance, networkProbe: true, accountConsole: typeof administerOnlineAccount === 'function',
        playerManagement: true, forceRelease: !!process.send && !!rooms.hotPatchTargets && !!settleHotPatchAccount,
        accountPasswordReset: true, accountRetirement: true, administratorRoles: true,
        port: server.address().port, publicPlayers: presence.counts(), plazaQueue: rooms.plazaQueue?.(), plazaQueueApplied: appliedQueue,
        load: latestLoad && { ...latestLoad, onlinePlayers: presence.onlineCount() }, limits: rooms.matchLoad ? limits : undefined,
        ...(updating && { releaseProgress: { id: pending?.id ?? releaseId, matches: rooms.releaseMatchStatus?.(), waitingForMatches,
          teamAiFastForward: typeof teamRooms?.finishAutomatedForRelease === 'function',
          restartAt: waitingForMatches ? undefined : restartAt } }) })
    }
    processAccountCommands(accounts, administerOnlineAccount, managePlayers)
    if (updating && !pending?.holding && !waitingForMatches && Date.now() >= restartAt && server.listening) {
      closeForRestart(75)
    }
  } catch (error) { console.error('Online service status:', error) }
}, 250).unref()
server.listen(port, process.env.TSOD_BIND ?? '127.0.0.1', () => {
  const { address, port: listeningPort } = server.address()
  console.log('Online game service is ready on port ' + listeningPort)
  process.send?.({ type: 'ready', address, port: listeningPort })
})
