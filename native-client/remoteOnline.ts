import { battleCatalog } from '../src/data/collection'
import { explainHint } from '../src/ui/battleHints'
import { noticePreferences } from '../src/data/arcade'
import { onlineNotices } from './notices'
import { activityRules, defaultActivity } from '../src/data/activity'
import { simulateHandRace } from '../src/data/arcadePhysics'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import type { ChallengeMapView } from '../src/data/challenges'
import type { MatchReplay } from '../src/data/matchReplay'
import { queueModes, type ActiveOnlineMatch, type ArenaMove, type FriendRequestNotice, type FriendWatchView, type MatchQueueView, type OnlineFriend, type OnlinePlayerProfile, type PlazaView, type QueueMode,
  type RoomTicket, type RoomView, type TeamFriendWatchView } from '../src/data/onlineProtocol'
import type { TeamLobbyView, TeamRoomView } from '../src/data/onlineTeam'
import { publishedContent, publishedMatchRewards } from '../src/data/publishedContent'
import { outcomeGoldText, tierGoldText } from '../src/data/matchRewards'
import { isTutorialStage, tutorialMap } from '../src/data/tutorialCourse'
import type { Action } from '../src/engine/model'
import { selectRoomIdentity, type AccountView } from '../src/online/accountData'
import type { ServerAnnouncement } from '../src/data/playerModeration'
import type { NativeLogFilters } from './log'
import { nativePlazaInfo } from './offlinePlaza'
import { collectionView, inventoryView, missionView, prizeView, rewardView } from './offlineProfile'
import type { DrawPrize } from '../src/data/economy'
import { defaultProfile } from '../src/data/playerProfile'
import { achievementsFor } from '../src/data/achievements'
import { deckEditorView, importDeckDraft, presentDeck, readDeckDraft } from './deckLibrary'
import type { SavedDeck } from '../src/data/localDecks'
import { encodeNamedDeck } from '../src/data/deckCode'
import { publishedPlayerSkins } from '../src/data/playerSkins'
import { bannedDeckCards, publishedRestrictions } from '../src/data/contentRestrictions'
import { contentUnlocked, skinUnlockId } from '../src/data/contentUnlocks'
import { plazaFrame } from './plazaBattle'
import { rankName } from '../src/data/rank'
import { playerTitleName } from '../src/data/playerTitles'

type OnlineAccount = AccountView & { teamLobby?: TeamLobbyView }
type RemoteRoom = { id: string; ticket?: RoomTicket; team: boolean; spectator: boolean; challenge?: boolean;
  following?: { friend: string; subscription: string } }
const PlazaCommands = new Set(['plaza', 'plaza-area', 'plaza-move', 'plaza-game', 'plaza-invite', 'plaza-cancel-invite',
  'plaza-change-guest-deck', 'sit', 'stand', 'prepare', 'unprepare', 'bet', 'plaza-approach-table', 'plaza-approach-watch'])
const TeamCommands = new Set(['team-status', 'team-create', 'team-ready', 'team-join', 'team-invite', 'team-start', 'team-leave', 'team-cancel-queue'])
const AccountCommands = new Set(['status', 'login', 'register', 'logout', 'accept-test-notice', 'onboarding-nickname', 'finish-onboarding'])

export function onlineServerOrigin(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw Error('请输入完整的联机服务器地址。')
  let url: URL
  try { url = new URL(value.trim()) } catch { throw Error('请输入完整的 HTTP 或 HTTPS 联机地址。') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw Error('请输入 HTTP 或 HTTPS 服务器根地址，可包含端口。')
  return url.origin
}

export function createRemoteOnline({ request = fetch, version = publishedContent?.version } = {}) {
  let origin = ''
  let cookie = ''
  let account: OnlineAccount | undefined
  let remoteVersion = ''
  let room: RemoteRoom | undefined
  let ticket: RoomTicket | undefined
  let revision = -1
  let frame: ReturnType<typeof plazaFrame> | undefined
  let plaza: PlazaView | undefined
  let announcements: ServerAnnouncement[] = []
  let busy = false
  let recoverBattle = false
  let pendingAction: { id: string; input: string } | undefined
  const versionError = (server: string) => Error('服务器版本为 ' + server + '，请使用对应版本的原生客户端。')

  async function rpc<T>(route: '/api/account' | '/api/online' | '/api/version', payload?: object, timeout = 8500): Promise<T> {
    if (!origin) throw Error('请先连接联机服。')
    const response = await request(origin + route, {
      method: payload ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { Origin: origin, ...(payload && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }),
        ...(version && route === '/api/online' && { 'X-TSOD-Client-Release-Version': version }) },
      ...(payload && { body: JSON.stringify(payload) }),
    })
    const release = response.headers.get('X-TSOD-Release-Version')
    const signingOut = payload && 'command' in payload && payload.command === 'logout'
    if (version && release && release !== version && route !== '/api/version' && !signingOut) {
      remoteVersion = release
      room = undefined
      ticket = undefined
      frame = undefined
      throw versionError(release)
    }
    for (const header of response.headers.getSetCookie()) {
      const session = /^tsod_session=([\da-f]*);/i.exec(header)
      if (session) cookie = session[1] ? 'tsod_session=' + session[1] : ''
    }
    const result = await response.json().catch(() => undefined)
    if (!response.ok || result === undefined) {
      if (response.status === 401) { cookie = ''; account = undefined; ticket = undefined; room = undefined }
      throw Error(result?.error ?? '联机服响应无效（HTTP ' + response.status + '）。')
    }
    return result as T
  }

  const roomRpc = <T>(payload: object) => rpc<T>('/api/online', payload)
  const decks = () => !account ? [] : [...publishedExampleDecks, ...account.decks].flatMap(deck => {
    try {
      selectRoomIdentity(account!.username, { decks: account!.decks, economy: account!.economy }, deck.id)
      return [{ id: deck.id, name: deck.name }]
    } catch { return [] }
  })
  const profile = () => ({ coins: account?.economy.coins ?? 0 })
  let friendInbox: FriendRequestNotice[] = []
  const activity = publishedContent?.activity ?? defaultActivity
  const trainingOpponents = publishedExampleDecks
    .filter(deck => !deck.invalidCode && !bannedDeckCards(deck, publishedRestrictions.cards).length)
    .map(({ id, name }) => ({ id, name }))
  const info = () => ({
    origin, remoteVersion, clientVersion: version, activityOpen: activity.open, profile: profile(),
    activityTitle: activity.title, activityRules: activityRules[activity.rule], arenaTrainingOpen: publishedContent?.arenaTrainingOpen !== false,
    trainingOpponents,
    queueRewards: { casual: tierGoldText(publishedMatchRewards.casual), ranked: tierGoldText(publishedMatchRewards.ranked),
      arena: tierGoldText(publishedMatchRewards.arena), event: outcomeGoldText(publishedMatchRewards.activity) },
    ...(account && { account: { username: account.username, nickname: account.economy.profile?.nickname ?? account.username,
      onboarding: account.economy.profile?.onboarding, testNotice: account.testNotice }, decks: decks(),
      announcements, teamRoom: account.teamLobby?.room, hiddenLogTypes: account.hiddenLogTypes, animationSpeed: account.animationSpeed,
      noticePreferences: noticePreferences(account.economy.notices),
      gameNotices: onlineNotices(account, friendInbox, account.teamLobby?.invitations ?? []),
      activeMatch: account.activeMatch && { room: account.activeMatch.ticket.room, turn: account.activeMatch.turn,
        mode: account.activeMatch.mode, countdown: account.activeMatch.countdown, awaitingChoice: account.activeMatch.awaitingChoice,
        returnToPlaza: account.activeMatch.returnToPlaza },
    }),
  })
  const plazaView = (view: PlazaView) => ({ ...nativePlazaInfo(view.tables, view.entrances), view, decks: decks(), profile: profile() })

  async function refreshAccount() {
    account = await rpc<OnlineAccount | null>('/api/account', { command: 'status' }) ?? undefined
    if (!account) throw Error('请登录后操作。')
    return account
  }

  async function accountTransaction<Result = unknown>(payload: object) {
    const response = await rpc<{ account: OnlineAccount; result?: Result }>('/api/account', payload)
    if (!response.account) throw Error('联机服未返回更新后的账号数据。')
    account = response.account
    return response
  }

  const accountChange = async (payload: object) => (await accountTransaction(payload)).account

  function accountPageView(current: OnlineAccount, page: unknown) {
    const economy = current.economy
    const base = { coins: economy.coins, onlineState: info() }
    if (page === 'arcade') {
      const race = current.arcade.race
      return { ...base, arcade: current.arcade, serverTime: current.serverTime,
        ...(race && { raceTrack: simulateHandRace(race.seed, race.rotation) }) }
    }
    if (page === 'missions') return { ...base, ...missionView(current.missions) }
    if (page === 'profile') {
      const titles = economy.unlockedTitles ?? []
      return { ...base, profile: economy.profile ?? defaultProfile, rank: economy.rank, titles,
        equippedTitle: economy.equippedTitle ?? '', titleNames: Object.fromEntries(titles.map(id => [id, playerTitleName(id)])),
        skins: collectionView(economy).skins.filter(skin => !publishedRestrictions.skins.includes(skin.id)),
        achievements: achievementsFor(economy, current.clearedChallengeCount) }
    }
    if (page === 'lottery' || page === 'backpack') return { ...base, ...inventoryView(economy) }
    throw Error('此联机账号页面不可用。')
  }

  async function accountPage(payload: Record<string, unknown>) {
    const page = payload.page
    if (!payload.action) return accountPageView(await refreshAccount(), page)
    let request: object | undefined
    let drawing = false
    if (page === 'arcade' && payload.action === 'arcade') {
      request = { command: 'arcade', action: payload.move }
    } else if (page === 'lottery' && payload.action === 'lottery') {
      request = { command: 'draw', times: payload.count, packs: payload.packs }
      drawing = true
    } else if (page === 'lottery' && payload.action === 'ticket') {
      request = { command: 'draw-new-card', pack: payload.pack }
      drawing = true
    } else if (page === 'backpack' && payload.action === 'cosmetic') {
      request = { command: 'equip-cosmetic', kind: payload.type, id: payload.id }
    } else if (page === 'profile') {
      if (payload.action === 'nickname') request = { command: 'nickname', nickname: payload.name }
      if (payload.action === 'equip-skin') request = { command: 'profile-avatar', skin: payload.id }
      if (payload.action === 'title') request = { command: 'equip-title', id: payload.id }
      if (payload.action === 'claim') request = { command: 'claim-achievement', id: payload.id }
    } else if (page === 'missions' && payload.action === 'replace-mission') {
      request = { command: 'replace-mission', id: payload.id }
    }
    if (!request) throw Error('不支持此联机账号操作。')
    const result = await accountTransaction<DrawPrize[]>(request)
    if (drawing && !Array.isArray(result.result)) throw Error('未能读取服务器返回的抽卡奖励，请刷新账号背包。')
    return { ...accountPageView(result.account, page), ...(drawing && { prizes: result.result!.map(prizeView) }) }
  }

  const onlineDeck = (deck: SavedDeck) => ({ ...deck, version: JSON.stringify(deck) })
  function onlineDeckView(deck: SavedDeck, current: OnlineAccount) {
    const view = presentDeck(onlineDeck(deck))
    try {
      selectRoomIdentity(current.username, { decks: current.decks, economy: current.economy }, deck.id)
      return view
    } catch (error) {
      const problem = error instanceof Error ? error.message : '这套牌暂不可用于联机。'
      return { ...view, playable: false, problems: [...new Set([...view.problems, problem])] }
    }
  }

  async function editDeck(payload: Record<string, unknown>) {
    const operation = payload.operation
    if (operation === 'import') return { draft: importDeckDraft(payload.code) }
    const current = await refreshAccount()
    if (operation === 'open') {
      const catalogue = collectionView(current.economy)
      return { ...deckEditorView([]), decks: current.decks.map(deck => onlineDeckView(deck, current)),
        online: true, catalogue,
        examples: publishedExampleDecks.map(deck => ({ name: deck.name, code: encodeNamedDeck(deck) })),
        skins: catalogue.skins.filter(skin => skin.owned && !publishedRestrictions.skins.includes(skin.id)),
        onlineState: info() }
    }
    if (operation === 'trade') {
      const command = payload.action === 'trade-surplus' ? 'surplus' : 'trade'
      if (command === 'trade' && (payload.action !== 'trade' || (payload.transaction !== 'buy' && payload.transaction !== 'sell')))
        throw Error('交易信息有误。')
      const updated = await accountChange(command === 'surplus' ? { command } : { command, id: payload.id, action: payload.transaction })
      return { catalogue: collectionView(updated.economy), onlineState: info() }
    }
    const existing = current.decks.find(deck => deck.id === payload.id)
    if (operation === 'delete' || operation === 'save' && payload.id) {
      if (!existing || onlineDeck(existing).version !== payload.version) throw Error('联机套牌已变更，请关闭构筑后重新打开。')
    }
    if (operation === 'delete' && existing) {
      await accountChange({ command: 'remove-deck', id: existing.id })
      return { id: existing.id, onlineState: info() }
    }
    if (operation !== 'save') throw Error('无效的联机套牌操作。')
    const draft = readDeckDraft(payload.draft)
    if (draft.skin && (!contentUnlocked(current.economy.skins, skinUnlockId(draft.skin), publishedPlayerSkins) ||
        publishedRestrictions.skins.includes(draft.skin))) throw Error('请选择已拥有且可用的牌手皮肤。')
    const id = existing?.id ?? 'personal-' + crypto.randomUUID()
    const updated = await accountChange({ command: 'save-deck', deck: { ...draft, id } })
    const saved = updated.decks.find(deck => deck.id === id)
    if (!saved) throw Error('未能确认服务器已保存套牌，请重新打开构筑。')
    return { deck: onlineDeckView(saved, updated), onlineState: info() }
  }

  async function battle(payload: Record<string, unknown>, hidden: NativeLogFilters) {
    hidden = account?.hiddenLogTypes ?? hidden
    const operation = payload.operation
    if (operation === 'open' || operation === 'watch') {
      const spectator = operation === 'watch'
      const team = payload.team === true
      const current = !team && !spectator ? (await roomRpc<ActiveOnlineMatch | null>({ command: 'match-status' }))?.ticket ?? ticket : undefined
      const id = current?.room ?? (typeof payload.room === 'string' ? payload.room : '')
      if (!id) throw Error('联机对局尚未开始。')
      const following = spectator && typeof payload.friend === 'string' && payload.friend
        ? { friend: payload.friend, subscription: crypto.randomUUID().replaceAll('-', '') } : undefined
      room = { id, ticket: current, team, spectator, following }
      revision = -1
      frame = undefined
      recoverBattle = false
      pendingAction = undefined
    }
    if (!room) {
      if (operation === 'close') return { closed: true }
      throw Error('当前没有联机对局。')
    }
    const current = room
    if (operation === 'close') {
      if (current.spectator) {
        if (!current.team && !current.following) plaza = await roomRpc<PlazaView>({ command: 'plaza-watch-return', room: current.id }).catch(() => plaza)
        await rpc('/api/account', { command: 'watch-end',
          ...(current.following ? { follow: current.following.subscription } : { room: current.id }) }).catch(() => undefined)
      } else if (current.team && frame?.state?.phase === 'ended') {
        await roomRpc({ command: 'team-result', room: current.id })
      } else if (current.ticket) await roomRpc({
        command: current.challenge ? 'leave-challenge' : 'away', ticket: current.ticket, revision,
      }).catch(() => undefined)
      room = undefined
      return { closed: true, ...(plaza && { plaza: plazaView(plaza) }) }
    }
    if (operation === 'replay') {
      const record = await roomRpc<MatchReplay>(current.team
        ? { command: current.following ? 'friend-team-watch-replay' : current.spectator ? 'team-watch-replay' : 'team-replay',
          room: current.id, ...(current.following && { friend: current.following.friend }) }
        : current.spectator ? { command: 'watch-replay', room: current.id } : { command: 'replay', ticket: current.ticket })
      if (!record?.frames?.length) throw Error('联机录像暂不可用。')
      return { id: record.id, replay: JSON.stringify(record) }
    }
    let action: Action | undefined
    if (['action', 'surrender', 'cipher'].includes(String(operation))) {
      if (current.spectator || !frame?.state || !frame.perspective || revision !== payload.revision) throw Error('操作已过期。')
      if (operation === 'surrender') action = { type: current.team ? 'REQUEST_TEAM_SURRENDER' : 'SURRENDER', playerId: frame.perspective }
      else if (operation === 'cipher' && typeof payload.card === 'string' && typeof payload.ask === 'boolean')
        action = { type: 'SET_CIPHER_PROMPT', playerId: frame.perspective, cardId: payload.card, ask: payload.ask }
      else if (typeof payload.index === 'number' && Number.isInteger(payload.index)) action = frame.options?.[payload.index]
      if (!action) throw Error('这项操作当前不可用。')
    }
    const draft = operation === 'draft' && !current.spectator ? payload.move as ArenaMove : undefined
    if (action && !current.team) {
      const input = JSON.stringify([revision, action])
      if (pendingAction?.input !== input) pendingAction = { input, id: crypto.randomUUID().replaceAll('-', '') }
    }
    let followingView: RoomView | TeamRoomView | undefined
    if (current.following) {
      const result = await roomRpc<FriendWatchView | TeamFriendWatchView>({
        command: 'friend-follow', friend: current.following.friend, follow: current.following.subscription, room: current.id, revision, includeTeam: true,
        ...(recoverBattle && { catchUp: true }),
      })
      if ('waiting' in result) return { following: true, followWaiting: result.waiting, profile: profile() }
      const team = 'team' in result && result.team
      if (result.room !== current.id || team !== current.team) {
        current.id = result.room
        current.team = team
        current.challenge = undefined
        revision = -1
        frame = undefined
      }
      followingView = result.view
    }
    const view = followingView ?? await roomRpc<RoomView | TeamRoomView>(current.team
      ? { room: current.id, revision, ...(draft ? { command: 'team-draft', move: draft } : action ? { command: 'team-act', action }
        : { command: current.spectator ? 'team-watch' : 'team-poll' }) }
      : current.spectator ? { command: 'watch', room: current.id, revision, ...(recoverBattle && { catchUp: true }) }
        : { ticket: current.ticket, revision, ...(draft ? { command: 'arena-move', move: draft }
          : action ? { command: 'act', action, actionId: pendingAction?.id, ...(recoverBattle && { catchUp: true }) }
          : { command: operation === 'reset' && current.challenge ? 'reset-challenge'
            : operation === 'ready' ? 'ready' : operation === 'open' ? 'present' : 'poll',
            ...(recoverBattle && operation === 'poll' && { catchUp: true }),
            ...(operation === 'poll' && payload.coach === true && !current.challenge && { coach: true }) }) })
    const duel = current.team ? undefined : view as RoomView
    if (duel?.challenge) current.challenge = true
    const seat = current.team ? (view as TeamRoomView).seat : current.ticket?.seat ?? (view as RoomView).spectatorSeat ?? 'p1'
    const unchanged = duel && !duel.frame && !duel.matchIntro && !duel.drafting && frame?.snapshot
    if (!unchanged) {
      const previousRevision = revision
      frame = plazaFrame({ view, seat, spectator: current.spectator }, hidden, revision >= 0 && !recoverBattle)
      revision = frame.snapshot?.revision ?? frame.revision ?? revision
      if (revision !== previousRevision) pendingAction = undefined
    }
    if (action) pendingAction = undefined
    recoverBattle = false
    if (frame?.snapshot) {
      const { snapshot } = frame
      const hints = payload.coach === true && !current.spectator && !duel?.tutorialStage &&
        duel?.coachAdvice?.slice(0, 2).map(advice => explainHint(advice, frame!.state!, seat, battleCatalog))
      return { snapshot: { ...snapshot,
        remoteRoom: current.id, remoteGame: frame.state?.id, following: !!current.following,
        ...(hints && { hints }),
        ...(unchanged && { presentation: [], playbackReady: !current.spectator && snapshot.ourDecision && duel.waitingForPlayback }),
        remoteCampaign: duel?.challenge ? 'challenge' : duel?.tutorialStage ? 'tutorial' : undefined,
        remoteNextTutorial: duel?.tutorialCleared && isTutorialStage(Number(duel.tutorialStage) + 1),
      }, profile: profile() }
    }
    return { ...frame, following: !!current.following, profile: profile() }
  }

  async function handle(payload: Record<string, unknown>, hidden: NativeLogFilters): Promise<unknown> {
    const command = String(payload.command ?? '')
    if (command === 'connect') {
      const next = onlineServerOrigin(payload.address)
      if (origin && next !== origin && account) throw Error('请先退出登录，再切换服务器。')
      if (next !== origin) { cookie = ''; ticket = undefined; plaza = undefined; room = undefined; remoteVersion = '' }
      origin = next
      const status = await rpc<{ game: string; version: string; maintenance?: boolean }>('/api/version')
      if (status.game !== 'dimension-summon') throw Error('该地址不是次元召唤联机服务器。')
      if (status.maintenance) throw Error('服务器正在维护，请稍后重试。')
      remoteVersion = status.version
      if (version && status.version !== version) throw versionError(status.version)
      return info()
    }
    if (command === 'info') return info()
    if (!remoteVersion) throw Error('请先连接版本匹配的联机服。')
    if (version && remoteVersion !== version && command !== 'logout') throw versionError(remoteVersion)
    if (AccountCommands.has(command)) {
      const input = command === 'login' || command === 'register'
        ? { command, username: payload.username, password: payload.password, remember: false }
        : command === 'accept-test-notice' ? { command, adult: payload.adult, agreed: payload.agreed, version: account?.testNotice.version }
        : command === 'onboarding-nickname' ? { command, nickname: payload.nickname } : { command }
      const data = await rpc<OnlineAccount | { account: OnlineAccount } | null>('/api/account', input)
      account = data ? 'account' in data ? data.account : data : undefined
      if (command === 'logout') { cookie = ''; room = undefined; ticket = undefined; plaza = undefined; announcements = [] }
      if (command === 'login' || command === 'logout' || command === 'register') friendInbox = []
      return info()
    }
    if (!account) throw Error('请登录后操作。')
    if (command === 'deck-editor') return editDeck(payload)
    if (command === 'account-page') return accountPage(payload)
    if (command === 'lobby-status') {
      account = await rpc<OnlineAccount | null>('/api/account', { command: 'status' }) ?? undefined
      announcements = account?.testNotice.accepted ? await rpc<ServerAnnouncement[]>('/api/account', { command: 'announcements' }) : []
      const prefs = noticePreferences(account?.economy.notices)
      friendInbox = account?.testNotice.accepted && prefs.all && prefs.friends
        ? await roomRpc<FriendRequestNotice[]>({ command: 'friend-inbox' }).catch(() => friendInbox) : []
      return info()
    }
    if (command === 'notice-preference' || command === 'dismiss-plaza-notice' || command === 'dismiss-incident-notice') {
      await accountChange(command === 'notice-preference' ? { command, key: payload.key, value: payload.value }
        : command === 'dismiss-plaza-notice' ? { command, room: payload.room } : { command, id: payload.id })
      return info()
    }
    if (command === 'dismiss-announcement') {
      await rpc('/api/account', { command, id: payload.id })
      announcements = announcements.filter(notice => notice.id !== payload.id)
      return info()
    }
    if (command === 'log-settings' || command === 'animation-speed') {
      await accountChange(command === 'log-settings' ? { command, hidden: payload.hidden } : { command, value: payload.value })
      if (command === 'log-settings' && room) revision = -1
      return info()
    }
    if (command === 'friends' || command === 'friend-request' || command === 'friend-accept' || command === 'friend-remove') {
      const friends = await roomRpc<OnlineFriend[]>({ command, includeTeam: true, ...(command !== 'friends' && { friend: payload.friend }) })
      return { ...info(), friends }
    }
    if (command === 'player-profile') {
      const target = typeof payload.actorId === 'string' ? { actorId: payload.actorId } : { friend: payload.friend }
      const player = await roomRpc<OnlinePlayerProfile>({ command, ...target })
      return { ...info(), playerProfile: { ...player, rankName: rankName(player.rank ?? 0), titleName: playerTitleName(player.title) } }
    }
    if (command === 'battle') {
      try { return await battle(payload, hidden) }
      catch (error) {
        if (error instanceof TypeError || error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name))
          recoverBattle = true
        throw error
      }
    }
    if (command === 'campaign') {
      const current = await rpc<OnlineAccount | null>('/api/account', { command: 'status' })
      if (!current) throw Error('请登录后操作。')
      account = current
      const tutorial = payload.kind === 'tutorial'
      const view = tutorial ? tutorialMap(account.economy.tutorialStage, 'Daniel')
        : await roomRpc<ChallengeMapView>({ command: 'challenges' })
      return { ...view, levels: view.levels.map(level => ({ ...level, prizes: rewardView(level.reward) })),
        ...(tutorial ? {} : { decks: decks() }) }
    }
    if (command === 'start-challenge') {
      const result = await roomRpc<MatchQueueView>({ command, id: payload.id, deckId: payload.deckId })
      ticket = result.ticket
      return { ...info(), soloRoom: ticket?.room }
    }
    if (command === 'match-status' || command === 'start-tutorial' || command === 'start-ai' || command === 'start-activity') {
      const stage = Number(payload.stage ?? 1)
      if (command === 'start-tutorial' && (!isTutorialStage(stage) || stage > (account.economy.tutorialStage ?? 0) + 1))
        throw Error('这关尚不可开始。')
      const request = command === 'start-tutorial' ? { command, stage }
        : command === 'start-ai' ? { command, deckId: payload.deckId, opponentId: payload.opponentId ?? trainingOpponents[0]?.id,
          turnOrder: payload.turnOrder === 'second' ? 'second' : 'first' }
          : command === 'start-activity' ? { command, deckId: payload.deckId } : { command }
      const status = await roomRpc<ActiveOnlineMatch & { account?: OnlineAccount } | null>(request)
      if (status?.account) account = status.account
      ticket = status?.ticket
      return { ...info(), soloRoom: ticket?.room }
    }
    if (command === 'start-arena-ai') {
      const result = await roomRpc<MatchQueueView>({ command })
      ticket = result.ticket
      return { ...info(), soloRoom: ticket?.room }
    }
    if (['enqueue', 'dequeue', 'queue-status'].includes(command) && queueModes.includes(payload.mode as QueueMode)) {
      const queue = await roomRpc<MatchQueueView>({ command, mode: payload.mode, deckId: payload.deckId, allowComputer: payload.allowComputer === true })
      ticket = queue.ticket ?? ticket
      return { ...info(), queue: { count: queue.count, queued: queue.queued, matchIntro: queue.matchIntro,
        room: queue.ticket?.room } }
    }
    if (TeamCommands.has(command)) {
      const team = await roomRpc<TeamLobbyView>({ command, mode: payload.mode, deckId: payload.deckId,
        friend: payload.friend, party: payload.party, aiPartner: payload.aiPartner === true, allowComputer: payload.allowComputer === true })
      return { ...info(), teamServerTime: team.serverTime, team: { invitations: team.invitations, party: team.party, room: team.room } }
    }
    if (PlazaCommands.has(command)) {
      const view = await roomRpc<PlazaView | object | null>(payload)
      if (command === 'bet' || command === 'plaza' && payload.needDecks === true) {
        const fresh = await rpc<OnlineAccount | null>('/api/account', { command: 'status' }, 2400).catch(() => undefined)
        if (fresh) account = fresh
        else if (command === 'bet' && account && typeof payload.amount === 'number') account = { ...account, economy: {
          ...account.economy, coins: Math.max(0, account.economy.coins - payload.amount),
        } }
      }
      if (view && 'tables' in view) {
        plaza = view as PlazaView
        return plazaView(plaza)
      }
      return { ...(plaza && nativePlazaInfo(plaza.tables, plaza.entrances)), view, profile: profile() }
    }
    throw Error('不支持此联机操作。')
  }
  return {
    async handle(payload: Record<string, unknown>, hidden: NativeLogFilters) {
      if (busy) throw Error('请等待上一项联机操作完成。')
      busy = true
      try { return await handle(payload, hidden) }
      finally { busy = false }
    },
    info,
  }
}
