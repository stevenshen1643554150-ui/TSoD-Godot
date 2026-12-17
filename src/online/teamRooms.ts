import { battleCatalog } from '../data/collection'
import type { ActivityConfig } from '../data/activity'
import { teamModes, type TeamLobbyView, type TeamMode, type TeamRequest, type TeamRoomView } from '../data/onlineTeam'
import { plazaBetMs, plazaStepMs } from '../data/plaza'
import { eligibleMatchGold } from '../data/matchRewards'
import { publishedMatchRewards } from '../data/publishedContent'
import type { FriendMatch, TeamFriendWatchView, PlazaNotice, PlazaTable, PlazaWager, RoomIdentity } from '../data/onlineProtocol'
import { buildReplay, type MatchReplay, type ReplayTape } from '../data/matchReplay'
import { legalActions, act, createTeamMatch } from '../engine/game'
import { chooseMatchAiAction } from '../engine/matchAi'
import { decisionOwner } from '../engine/ai'
import type { PlayerId } from '../engine/events'
import { controlledSide, type Action, type GameState } from '../engine/model'
import { teamOf, teamSeats } from '../engine/teamBattle'
import { declineCipherOption } from '../engine/view'
import { createPresentationRecorder, type PresentationStep } from '../ui/presentation/records'
import { projectOnlineGame, projectOnlineSteps, projectSpectatorOpening, projectSpectatorGame, projectSpectatorSteps } from './projection'
import { advanceTeamArena, createTeamArena, moveInTeamArena, teamArenaDecks, teamArenaSpectatorUnits, teamArenaView } from './teamArena'
import { pairTeamQueue, type TeamQueueEntry } from './teamMatchmaking'
import { plazaWagerPayouts } from './plazaWagers'

type Seats<T> = Record<PlayerId, T>
type Member = { account: string; identity?: RoomIdentity }
type Party = { id: string; mode: TeamMode; members: Member[]; invites: Map<string, number>; entry?: TeamQueueEntry }
type Match = {
  id: string
  mode: TeamMode
  plaza?: true
  accounts: Seats<string | null>
  identities: Seats<RoomIdentity>
  introUntil: number
  startedAt: number
  deadline?: number
  voteStartedAt?: number
  nextBot: number
  draft?: ReturnType<typeof createTeamArena>
  game?: GameState
  revision: number
  cipherRevision?: number
  history: { revision: number; steps: PresentationStep[] }[]
  recording?: ReplayTape
  actionsThisTurn: number
  settled?: boolean
  endedAt?: number
  bettingDeadline?: number
  wagers?: Map<string, PlazaWager>
  remainingBets?: Map<string, PlazaNotice>
  releaseSteps?: number
  releaseRefund?: boolean
}

const draftMs = 30_000
const battleTurnMs = 45_000
const retentionMs = 15 * 60_000
const disconnectMs = 90_000
const bySeat = <T>(get: (seat: PlayerId) => T) => Object.fromEntries(teamSeats.map(seat => [seat, get(seat)])) as Seats<T>
const isOpening = (action: Action) => action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING'
const currentDeadline = (match: Match) => match.voteStartedAt === undefined ? match.deadline : match.voteStartedAt + battleTurnMs
const allComputer = (match: Match) => Object.values(match.accounts).every(account => account === null)
const automatedPlaza = (match: Match) => !!match.plaza && allComputer(match)
const awaitingSettlement = (match: Match) => !match.settled || !!match.remainingBets?.size
const battleEnded = (match: Match) => match.game?.phase === 'ended'

export function createTeamRoomService({ key, seed, clock, activity, bot, areFriends, blocked, parseAction, onFinish,
  fullField = false, canStart = () => true, onBet, onPayout, plazaTipPercent = publishedMatchRewards.plazaTipPercent,
  surrenderRewardRound = () => publishedMatchRewards.surrenderRewardRound }: {
  key: () => string
  seed: () => number
  clock: () => number
  activity: ActivityConfig
  bot: (mode: TeamMode) => RoomIdentity
  areFriends: (account: string, friend: string) => boolean
  blocked: (account: string) => boolean
  parseAction: (action: unknown) => Action
  fullField?: boolean
  canStart?: () => boolean
  onBet?: (account: string, room: string, wager: PlazaWager) => void
  onPayout?: (account: string, notice: PlazaNotice) => boolean
  plazaTipPercent?: number
  surrenderRewardRound?: () => number
  onFinish: (match: { id: string; mode: TeamMode; plaza?: true; accounts: Seats<string | null>; identities: Seats<RoomIdentity>;
    game: GameState; startedAt: number; endedAt: number }) => boolean
}) {
  const parties = new Map<string, Party>()
  const matches = new Map<string, Match>()
  const partyByAccount = new Map<string, Party>()
  const matchByAccount = new Map<string, Match>()
  const lastSeen = new Map<string, number>()
  let draining = false

  function status(account: string): TeamLobbyView {
    const party = partyByAccount.get(account)
    return {
      serverTime: clock(),
      invitations: [...parties.values()].flatMap(item => {
        const at = item.invites.get(account)
        const from = item.members[0].account
        return at === undefined || item.entry || item.members.length !== 1 || !areFriends(from, account) ? []
          : [{ party: item.id, from, mode: item.mode, at }]
      }),
      ...(party && { party: { id: party.id, mode: party.mode, host: party.members[0].account,
        members: party.members.map(member => ({ username: member.account, ready: !!member.identity })),
        joinedAt: party.entry?.joinedAt } }),
      room: matchByAccount.get(account)?.id,
    }
  }

  function retireParty(party: Party) {
    parties.delete(party.id)
    for (const member of party.members) partyByAccount.delete(member.account)
  }

  function addMatch(mode: TeamMode, accounts: Seats<string | null>, now: number, plazaPlayers?: Seats<RoomIdentity>) {
    const identities = plazaPlayers ?? bySeat(seat => {
      const username = accounts[seat]
      return username ? partyByAccount.get(username)!.members.find(member => member.account === username)!.identity! : bot(mode)
    })
    const introUntil = now + 3000
    const humanOnBothTeams = (accounts.p1 !== null || accounts.p3 !== null) && (accounts.p2 !== null || accounts.p4 !== null)
    const match: Match = { id: key(), mode, accounts, identities, introUntil, startedAt: introUntil, revision: 1,
      ...(plazaPlayers && { plaza: true, ...(onBet && onPayout && { wagers: new Map(), bettingDeadline: now + plazaBetMs }) }),
      deadline: humanOnBothTeams ? introUntil + battleTurnMs : undefined,
      nextBot: introUntil + (plazaPlayers ? plazaStepMs : 350), history: [], actionsThisTurn: 0 }
    if (mode === 'arena') match.draft = createTeamArena(seed, now, draftMs)
    else match.game = createTeamMatch(battleCatalog, bySeat(seat => identities[seat].deck), seed(), true,
      mode === 'activity' ? activity.rule : undefined, true, fullField)
    matches.set(match.id, match)
    for (const account of Object.values(accounts)) if (account) {
      const party = partyByAccount.get(account)
      if (party) retireParty(party)
      matchByAccount.set(account, match)
      lastSeen.set(account, now)
    }
    return match.id
  }

  function submit(match: Match, action: Action, now: number, openingSeat?: PlayerId) {
    const before = match.game!
    const recorder = before.opening && openingSeat ? undefined : createPresentationRecorder(before, battleCatalog)
    const result = act(before, battleCatalog, action, undefined, recorder?.observe, { openingSeat })
    if (!result.ok) throw new Error(result.error)
    const tape = match.recording ??= { initial: before, actions: [], openingSeats: [] }
    tape.actions.push(action)
    tape.openingSeats!.push(openingSeat)
    match.game = result.state
    // Private preferences must not invalidate another seat's pending move or reset the bot timer.
    if (action.type === 'SET_CIPHER_PROMPT') return
    match.revision++
    if (action.type !== 'CHOOSE_OPTION' || action.optionId !== declineCipherOption ||
        !before.cipherOffers || !match.game.cipherOffers || before.pendingChoice?.eventId !== match.game.pendingChoice?.eventId) {
      match.cipherRevision = match.game.cipherOffers ? match.revision : undefined
    }
    match.history.push({ revision: match.revision, steps: recorder?.steps ?? [] })
    if (match.history.length > 12) match.history.shift()
    match.nextBot = now + (match.plaza ? plazaStepMs : 500)
    if (before.turn !== match.game.turn || before.opening && !match.game.opening) {
      if (match.deadline !== undefined) match.deadline = now + battleTurnMs
      match.actionsThisTurn = 0
    } else if (!before.opening && action.type !== 'REQUEST_TEAM_SURRENDER' && action.type !== 'TEAM_SURRENDER') match.actionsThisTurn++
    if (match.deadline !== undefined) {
      if (!before.teamSurrender && match.game.teamSurrender) match.voteStartedAt = now
      else if (!match.game.teamSurrender && match.voteStartedAt !== undefined) {
        match.deadline += now - match.voteStartedAt
        delete match.voteStartedAt
      }
    }
  }

  function advance(match: Match, now: number, fastForward = false) {
    if (match.releaseRefund) {
      settleWagers(match)
      if (!match.remainingBets?.size) matches.delete(match.id)
      return
    }
    const disconnected = teamSeats.filter(id => {
      const account = match.accounts[id]
      return account && now - (lastSeen.get(account) ?? match.startedAt) >= disconnectMs
    })
    if (disconnected.length && (match.draft || match.game?.phase !== 'ended')) {
      if (match.draft) {
        match.draft = undefined
        match.game = createTeamMatch(battleCatalog, bySeat(seat => match.identities[seat].deck), seed(), true, undefined, true, fullField)
      }
      const seats = disconnected.map(id => controlledSide(match.game, id))
      if (seats.length > 2) {
        // One forfeiting seat per team is enough to declare a draw.
        seats.splice(0, seats.length, seats.find(id => id === 'p1' || id === 'p3')!, seats.find(id => id === 'p2' || id === 'p4')!)
      }
      submit(match, { type: 'DISCONNECT_FORFEIT', playerIds: seats }, now)
    }
    if (match.draft) {
      const drafted = advanceTeamArena(match.draft, now, draftMs, allComputer(match))
      const decks = teamArenaDecks(match.draft)
      if (!decks) return drafted
      match.draft = undefined
      match.introUntil = now + 3000
      match.startedAt = match.introUntil
      match.nextBot = match.introUntil + (match.plaza ? plazaStepMs : 350)
      if (match.deadline !== undefined) match.deadline = match.introUntil + battleTurnMs
      match.game = createTeamMatch(battleCatalog, decks, seed(), true, undefined, true, fullField)
      match.revision++
      return true
    }
    const game = match.game!
    if (game.phase === 'ended') {
      match.endedAt ??= Math.max(now, match.startedAt)
      settleWagers(match)
      if (!match.settled) match.settled = onFinish({ ...match, game, endedAt: match.endedAt })
      if (match.settled && !match.remainingBets?.size && now - match.endedAt >= retentionMs) {
        matches.delete(match.id)
        for (const account of Object.values(match.accounts)) {
          if (account && matchByAccount.get(account) === match) matchByAccount.delete(account)
        }
      }
      return
    }
    if (!fastForward && now < match.introUntil) return
    const deadline = currentDeadline(match)
    const timedOut = deadline !== undefined && now >= deadline
    const seat = game.opening ? teamSeats.find(id => !game.opening?.kept?.[id] && (match.accounts[id] === null || timedOut))
      : decisionOwner(game)
    if (!seat) return
    const computer = !match.accounts[controlledSide(game, seat)]
    const expired = timedOut && (!match.plaza || !computer)
    if (!fastForward && now < match.nextBot && (computer || !expired)) return
    if (!computer && !expired) return
    const forAi = game.opening ? { ...game, opening: { ...game.opening, playerId: seat } } : game
    let action: Action | undefined
    if (game.teamSurrender) action = { type: 'TEAM_SURRENDER', playerId: seat, approve: computer }
    else if (expired && game.opening) action = { type: 'KEEP_OPENING' }
    else if (expired && game.pendingChoice?.mode === 'cipher') action = { type: 'CHOOSE_OPTION', optionId: declineCipherOption }
    else if (!game.pendingChoice && (expired || !game.opening && match.actionsThisTurn >= 24)) action = { type: 'END_TURN' }
    else action = chooseMatchAiAction(forAi, battleCatalog, { deck: match.identities[seat].deck })
    if (action) {
      submit(match, action, now, game.opening ? seat : undefined)
      return true
    }
  }

  function finishAutomatedForRelease(now: number, batchEnd: number, stepLimit: number) {
    if (!draining) return
    for (const match of matches.values()) {
      if (performance.now() >= batchEnd) break
      if (!automatedPlaza(match) || match.releaseRefund || battleEnded(match)) continue
      while (performance.now() < batchEnd) {
        let moved = false
        try {
          moved = !!advance(match, now, true)
        } catch (error) {
          console.error('2v2 plaza AI release settlement:', match.id, error)
        }
        match.releaseSteps = (match.releaseSteps ?? 0) + 1
        if (battleEnded(match)) {
          advance(match, now)
          break
        }
        if (!moved || match.releaseSteps >= stepLimit) {
          match.releaseRefund = true
          advance(match, now)
          break
        }
      }
    }
  }

  const bettingOpen = (match: Match, now: number) => !draining && match.bettingDeadline !== undefined &&
    match.game?.phase !== 'ended' && now < match.bettingDeadline

  function finalBets(match: Match) {
    const game = match.game
    const winningTeam = game?.phase === 'ended' && !game.eventsHalted && game.winner && eligibleMatchGold(game, surrenderRewardRound())
      ? teamOf(controlledSide(game, game.winner)) : undefined
    const winner = winningTeam === 'A' ? 'p1' : winningTeam === 'B' ? 'p2' : undefined
    const recipients = teamSeats.flatMap(id => teamOf(id) === winningTeam && match.accounts[id] ? [match.accounts[id]!] : [])
    return match.remainingBets ??= plazaWagerPayouts(match.id, match.wagers!, winner, plazaTipPercent, recipients)
  }

  function settleWagers(match: Match) {
    if (!match.wagers?.size || !onPayout) return
    const payouts = finalBets(match)
    for (const [account, notice] of payouts) if (onPayout(account, notice)) payouts.delete(account)
  }

  function plazaBetting(room: string, account: string): PlazaTable['match'] {
    const match = matches.get(room)
    if (!match?.wagers || match.bettingDeadline === undefined) return
    const now = clock()
    const totals = { p1: 0, p2: 0 }
    for (const wager of match.wagers.values()) totals[wager.side] += wager.amount
    const game = match.game
    return { room, open: bettingOpen(match, now), own: match.wagers.get(account), totals,
      secondsToClose: Math.max(0, Math.ceil((match.bettingDeadline - now) / 1000)), round: game?.round ?? 0,
      tipPercent: teamSeats.some(id => match.accounts[id]) ? plazaTipPercent : 0,
      ...(game && { players: bySeat(id => {
        const player = game.players[controlledSide(game, id)]
        return { hp: player.health, deck: player.deck.length }
      }) }),
    }
  }

  function placeBet(room: string, account: string, side: PlazaWager['side'], amount: number) {
    const match = matches.get(room)
    if (!match?.wagers || !onBet) return false
    if (!bettingOpen(match, clock()) || (side !== 'p1' && side !== 'p2') || Object.values(match.accounts).includes(account)) {
      throw new Error('这场对局当前无法下注。')
    }
    const previous = match.wagers.get(account)
    if (previous && previous.side !== side) throw new Error('本局只能向同一队追加下注。')
    const total = (previous?.amount ?? 0) + amount
    if (!Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(total)) throw new Error('请输入有效的整数金币。')
    onBet(account, room, { side, amount })
    match.wagers.set(account, { side, amount: total })
    return true
  }

  function tick(now = clock()) {
    for (const [account, seen] of lastSeen) {
      if (now - seen < retentionMs) continue
      lastSeen.delete(account)
      const party = partyByAccount.get(account)
      if (party) leaveParty(party, account)
    }
    if (!draining) for (const mode of teamModes) {
      const entries = [...parties.values()].flatMap(party => party.mode === mode && party.entry ? [party.entry] : [])
      for (const [left, right] of pairTeamQueue(entries, mode, now)) {
        if (!canStart()) break
        addMatch(mode, { p1: left.accounts[0], p3: left.accounts[1], p2: right.accounts[0], p4: right.accounts[1] }, now)
      }
    }
    for (const match of matches.values()) advance(match, now)
  }

  function view(match: Match, seat: PlayerId, seenRevision: number, now: number): TeamRoomView {
    const offer = match.game?.cipherOffers?.[seat]
    const game = offer ? { ...match.game!, pendingChoice: offer } : match.game
    const opening = game?.opening
    const actions = !game || now < match.introUntil ? [] : opening
      ? opening.kept?.[seat] ? [] : legalActions({ ...game, opening: { ...opening, playerId: seat } }, battleCatalog)
      : decisionOwner(game) === seat ? legalActions(game, battleCatalog) : []
    return {
      seat, mode: match.mode, revision: match.revision, introUntil: match.introUntil, serverTime: now,
      names: bySeat(id => match.identities[id].name), skins: bySeat(id => match.identities[id].skin),
      controllers: bySeat(id => match.accounts[controlledSide(game, id)] ? 'human' : 'ai'),
      actingSeat: game && decisionOwner(game),
      actions,
      ...(!match.draft && match.deadline !== undefined && { deadline: currentDeadline(match) }),
      ...(game && { game: projectOnlineGame(game, seat) }),
      steps: seenRevision > 0 ? projectOnlineSteps(match.history.filter(item => item.revision > seenRevision).flatMap(item => item.steps), seat) : [],
      ...(match.draft && { draft: { ...teamArenaView(match.draft, seat, now),
        names: seat === 'p1' || seat === 'p2' ? { p1: match.identities.p1.name, p2: match.identities.p2.name }
          : { p1: match.identities.p3.name, p2: match.identities.p4.name },
      } }),
    }
  }

  function watch(match: Match, seenRevision: number, now: number, seat: PlayerId = 'p1'): TeamRoomView {
    const game = match.game
    const audience = automatedPlaza(match) ? 'full' : 'public'
    const steps = seenRevision > 0 && !game?.opening
      ? match.history.filter(item => item.revision > seenRevision).flatMap(item => item.steps) : []
    return {
      seat, spectator: true, mode: match.mode, revision: match.revision, introUntil: match.introUntil, serverTime: now,
      names: bySeat(id => match.identities[id].name), skins: bySeat(id => match.identities[id].skin),
      controllers: bySeat(id => match.accounts[controlledSide(game, id)] ? 'human' : 'ai'),
      actingSeat: game && decisionOwner(game), actions: [],
      ...(game && { game: audience === 'full' ? projectSpectatorGame(game, audience) : projectOnlineGame(game),
        ...(audience === 'full' && { spectatorVisibility: audience }), spectatorOpening: projectSpectatorOpening(game, audience) }),
      ...(game?.opening && audience === 'full' && { spectatorOpeningVisibility: 'full' as const }),
      ...(match.draft && { spectatorDraft: teamSeats.map(seat => ({
        seat, name: match.identities[seat].name, units: teamArenaSpectatorUnits(match.draft!, seat),
      })) }),
      steps: audience === 'full' ? projectSpectatorSteps(steps, audience) : projectOnlineSteps(steps, undefined),
    }
  }

  function followerSeat(match: Match | undefined, account: string, friend: string) {
    if (!match || (!match.plaza && match.mode === 'ai') || Object.values(match.accounts).includes(account)) return
    return teamSeats.find(seat => match.accounts[seat] === friend)
  }

  function friendMatch(account: string, friend: string): FriendMatch | undefined {
    const match = matchByAccount.get(friend)
    const seat = followerSeat(match, account, friend)
    if (!match || !seat || battleEnded(match)) return
    return { room: match.id, mode: match.plaza ? 'plaza' : match.mode, seat, team: true, opponent: false,
      ...(match.plaza && { needsWager: bettingOpen(match, clock()) && !match.wagers?.has(account) }) }
  }

  function followFriend(account: string, friend: string, room: string, revision: number): TeamFriendWatchView | undefined {
    if (!areFriends(account, friend)) return
    const now = clock()
    tick(now)
    const previous = matches.get(room)
    const active = matchByAccount.get(friend)
    // Send the final revision of the previous game before joining another.
    const match = previous && followerSeat(previous, account, friend) && battleEnded(previous) && revision < previous.revision
      ? previous : active && !battleEnded(active) ? active : undefined
    const seat = followerSeat(match, account, friend)
    if (!match || !seat) return
    if (match.plaza && bettingOpen(match, now) && !match.wagers?.has(account)) return { waiting: 'wager' }
    return { room: match.id, team: true, view: watch(match, match.id === room ? revision : -1, now, seat) }
  }

  function replayFor(match: Match, seat?: PlayerId) {
    if (match.game?.phase !== 'ended' || !match.recording) throw new Error('对局结算后才能下载录像。')
    const names = bySeat(id => match.identities[id].name)
    const replay = buildReplay(match.recording, battleCatalog, {
      id: 'team-' + match.id, savedAt: clock(), names, skins: bySeat(id => match.identities[id].skin),
      title: [names.p1 + ' / ' + names.p3, names.p2 + ' / ' + names.p4].join(' · '),
    }, { audience: seat ?? 'public', game: state => projectOnlineGame(state, seat, true, true),
      steps: steps => projectOnlineSteps(steps, seat, true, true) })
    const final = replay.frames.at(-1)?.board
    if (final?.phase !== 'ended' || final.winner !== match.game.winner) throw new Error('本局录像无法复现结算。')
    return replay
  }

  function friendReplay(account: string, friend: string, room: string) {
    const match = matches.get(room)
    if (!match || !areFriends(account, friend) || !followerSeat(match, account, friend))
      throw new Error('暂时无法下载好友的 2v2 录像。')
    return replayFor(match)
  }

  function handle(request: TeamRequest, account: string): TeamLobbyView | TeamRoomView | MatchReplay {
    const now = clock()
    lastSeen.set(account, now)
    tick(now)
    const party = partyByAccount.get(account)
    const match = matchByAccount.get(account)
    if (request.command === 'team-status') return status(account)
    if (request.command === 'team-watch-replay') {
      const observed = matches.get(request.room)
      if (!observed?.plaza) throw new Error('当前无法观战此 2v2 对局。')
      return replayFor(observed)
    }
    if (request.command === 'team-watch') {
      const observed = matches.get(request.room)
      if (!observed?.plaza) throw new Error('当前无法观战此 2v2 对局。')
      if (Object.values(observed.accounts).includes(account)) throw new Error('无法观战你正在参与的对局。')
      if (bettingOpen(observed, now) && !observed.wagers?.has(account)) throw new Error('下注后可在收盘前观战。')
      return watch(observed, request.revision, now)
    }
    if ('room' in request) {
      if (!match || match.id !== request.room) throw new Error('未找到你的 2v2 对局。')
      const owner = teamSeats.find(id => match.accounts[id] === account)!
      const seat = controlledSide(match.game, owner)
      if (request.command === 'team-replay') return replayFor(match, owner)
      const seen = 'revision' in request ? request.revision : 0
      if (request.command === 'team-result') {
        if (match.game?.phase !== 'ended') throw new Error('对局仍在进行。')
        matchByAccount.delete(account)
        return status(account)
      }
      if (request.command === 'team-draft') {
        if (!match.draft || !moveInTeamArena(match.draft, seat, request.move, now, draftMs)) throw new Error('当前无法提交禁选。')
        advance(match, now)
      }
      if (request.command === 'team-act') {
        const game = match.game
        if (!game || now < match.introUntil) throw new Error('对局尚未开始。')
        const action = parseAction(request.action)
        if (action.type === 'SET_CIPHER_PROMPT') {
          if (action.playerId !== seat) throw new Error('只能设置己方已布置的密文。')
          if (seen !== match.revision) throw new Error('对局已更新，请等待同步。')
          submit(match, action, now)
          return view(match, seat, seen, now)
        }
        const cipherResponse = action.type === 'CHOOSE_OPTION' && !!game.cipherOffers?.[seat] && !game.teamSurrender
        if (cipherResponse) action.cipherSeat = seat
        const opening = !!game.opening && isOpening(action)
        const requestSurrender = action.type === 'REQUEST_TEAM_SURRENDER'
        if (!Number.isSafeInteger(seen) || seen < 1 || seen > match.revision ||
          cipherResponse && seen < (match.cipherRevision ?? match.revision) ||
          !opening && !requestSurrender && !cipherResponse && (seen !== match.revision || decisionOwner(game) !== seat) ||
          (action.type === 'TEAM_SURRENDER' || requestSurrender) && action.playerId !== seat) throw new Error('对局已更新，请等待同步。')
        submit(match, action, now, opening ? seat : undefined)
        advance(match, now)
      }
      return view(match, seat, seen, now)
    }
    if (request.command === 'team-leave' && party) {
      if (party.entry) throw new Error('请先取消排队。')
      leaveParty(party, account)
      return status(account)
    }
    if (request.command === 'team-cancel-queue') {
      if (match) throw new Error('对局已经开始。')
      if (party) party.entry = undefined
      return status(account)
    }
    if (draining || blocked(account) || match) throw new Error('请先离开当前桌席、对局或匹配队列。')
    if (request.command === 'team-create' || request.command === 'team-join') {
      if (party) throw new Error('请先离开当前 2v2 房间。')
      if (request.command === 'team-create') {
        if (!teamModes.includes(request.mode) || request.mode === 'activity' && !activity.open) throw new Error('当前模式暂不可用。')
        const created: Party = { id: key(), mode: request.mode, members: [{ account }], invites: new Map() }
        parties.set(created.id, created)
        partyByAccount.set(account, created)
      } else {
        const invited = parties.get(request.party)
        if (!invited?.invites.has(account) || invited.entry || invited.members.length !== 1 ||
          !areFriends(invited.members[0].account, account)) throw new Error('邀请已失效。')
        invited.members.push({ account })
        invited.invites.clear()
        partyByAccount.set(account, invited)
      }
      return status(account)
    }
    if (!party || party.entry) throw new Error('当前无法修改 2v2 房间。')
    if (request.command === 'team-ready') {
      if (!request.identity) throw new Error('需要选择一套完整套牌。')
      party.members.find(member => member.account === account)!.identity = request.identity
    } else {
      if (party.members[0].account !== account) throw new Error('只有房主可以操作。')
      if (request.command === 'team-invite') {
        if (party.members.length !== 1 || !areFriends(account, request.friend)) throw new Error('只能邀请好友。')
        party.invites.set(request.friend, now)
      } else if (request.command === 'team-start') {
        const [host] = party.members
        const member = party.members.at(1)
        const identity = request.identity ?? host.identity
        if (!identity) throw new Error('需要选择一套完整套牌。')
        if (member && (!member.identity || blocked(member.account))) throw new Error('请等队友准备。')
        host.identity = identity
        const aiPartner = !member && (party.mode === 'ai' || party.mode === 'casual' && request.aiPartner === true)
        party.invites.clear()
        party.entry = { accounts: member ? [host.account, member.account] : [host.account], joinedAt: now,
          ...(aiPartner && { aiPartner: true }), ...(party.mode === 'casual' && request.allowComputer === true && { allowComputer: true }) }
        tick(now)
      }
    }
    return status(account)
  }

  function leaveParty(party: Party, account: string) {
    if (party.members[0].account === account) retireParty(party)
    else {
      party.members = party.members.filter(member => member.account !== account)
      party.entry = undefined
      partyByAccount.delete(account)
    }
  }

  return { handle, tick, status, partyByAccount, matchByAccount, friendMatch, followFriend, friendReplay,
    plazaBetting, placeBet, hasRoom: (id: string) => matches.has(id),
    unsettledWagers: () => [...matches.values()].flatMap(match => match.wagers?.size
      ? [...(match.game?.phase === 'ended' ? finalBets(match) : plazaWagerPayouts(match.id, match.wagers, undefined, 0, []))] : []),
    load: () => [...matches.values()].reduce((counts, match) => {
      if (match.game?.phase !== 'ended') {
        counts.active++
        if (automatedPlaza(match)) counts.aiTables++
      }
      return counts
    }, { active: 0, aiTables: 0, queued: [...parties.values()].reduce((sum, party) => sum + (party.entry ? party.members.length : 0), 0) }),
    startPlaza: (mode: TeamMode, accounts: Seats<string | null>, identities: Seats<RoomIdentity>) =>
      addMatch(mode, accounts, clock(), identities),
    plazaEnded: (id: string) => !matches.has(id) || matches.get(id)?.game?.phase === 'ended',
    playerSeen: (account: string) => {
      if (partyByAccount.has(account) || matchByAccount.has(account)) lastSeen.set(account, clock())
    },
    leaveWaiting: (account: string) => {
      const party = partyByAccount.get(account)
      if (party) leaveParty(party, account)
    },
    interruptedAccounts: () => [...matches.values()].flatMap(match => match.game && match.game.phase !== 'ended'
      ? Object.values(match.accounts).filter((account): account is string => !!account) : []),
    drain: () => { draining = true },
    finishAutomatedForRelease,
    releaseMatchStatus: () => [...matches.values()].reduce((counts, match) => {
      if (!awaitingSettlement(match)) return counts
      if (!automatedPlaza(match)) counts.playerMatches++
      else if (match.releaseRefund || match.game?.phase === 'ended') counts.aiSettlements++
      else counts.aiMatches++
      return counts
    }, { playerMatches: 0, aiMatches: 0, aiSettlements: 0 }),
    hasUnsettledMatches: () => [...matches.values()].some(awaitingSettlement) }
}
