import { defaultFourSymbolRules, FourSymbolGame } from '../data/fourSymbols'
import { BluffGame } from '../data/bluffCards'
import { HarborSignals } from '../data/harborSignals'
import { defaultRoundTableSetup, RoundTableGame, validRoundTableSetup, type RoundTableSetup } from '../data/roundTable'
import type { ActivePlazaGame, PlazaGameRequest } from '../data/onlineProtocol'
import { plazaGameCapacity, plazaGameSeatPosition, type PlazaLayout, type PlazaVisitor } from '../data/plazaLayout'
import type { createPlazaPresence } from './plazaPresence'

const seatTimeout = 60_000
const activeSeatTimeout = 4 * 60 * 60 * 1000
const botDelay = 450
const watchTimeout = 15_000
type TableGameState = FourSymbolGame | BluffGame | HarborSignals | RoundTableGame
type Member = PlazaVisitor & { account: string; seen: number; away?: true; played?: TableGameState }
type Guest = PlazaVisitor & { id: string; arrival?: number }
type DisplayMember = PlazaVisitor & { ai?: true; invited?: true; arriving?: boolean; away?: true }
type GameTable = PlazaLayout['tables'][number] & {
  members: (Member | undefined)[]; host?: string; gameState?: TableGameState;
  guests: (Guest | undefined)[]; surrendered: Map<string, number>;
  rules: typeof defaultFourSymbolRules; botAt: number; autoplaySteps: number
  roundTableSetup?: RoundTableSetup; previousRoundTableRevision?: number
}

export function createPlazaGames(layout: PlazaLayout, random: () => number, presence: ReturnType<typeof createPlazaPresence>,
  fail: (message: string) => never) {
  const tables: GameTable[] = layout.tables.filter(table => table.game).map(table =>
    ({ ...table, members: Array<Member | undefined>(plazaGameCapacity(table.game)).fill(undefined),
      guests: Array<Guest | undefined>(plazaGameCapacity(table.game)).fill(undefined),
      surrendered: new Map<string, number>(), rules: { ...(table.fourSymbolRules ?? defaultFourSymbolRules) }, botAt: 0, autoplaySteps: 0,
      roundTableSetup: table.game === 'round-table' ? defaultRoundTableSetup : undefined }))
  const watchers = new Map<string, { table: number; state: TableGameState; members: (DisplayMember | null)[]; expires: number }>()
  const membership = (account: string) => tables.find(table => table.members.some(member => member?.account === account))
  const delay = (table: GameTable) => table.game === 'bluff-cards' ? 1000 : botDelay
  const indexOf = (table: GameTable, account: string) => table.members.findIndex(member => member?.account === account)
  const playing = (table: GameTable) => !!table.gameState && table.gameState.phase !== 'finished'
  const timed = (table: GameTable) => table.members.filter(Boolean).length >= 2
  const emptySeat = (table: GameTable) => table.members.findIndex((member, index) => !member && !table.guests[index])
  function reclaimableSeat(table: GameTable, account: string) {
    const seat = table.surrendered.get(account)
    if (playing(table) && seat !== undefined && !table.members[seat] && !table.guests[seat]) return seat
  }

  function dismiss(table: GameTable, seat: number, now: number, dismissed = false) {
    const guest = table.guests[seat]
    if (!guest) return
    table.guests[seat] = undefined
    presence.resumeWalking(guest.id, now, undefined, dismissed)
  }

  function reset(table: GameTable, now: number) {
    table.guests.forEach((_, seat) => dismiss(table, seat, now))
    if (table.gameState instanceof RoundTableGame) table.previousRoundTableRevision = table.gameState.revision
    table.gameState = undefined
    table.surrendered.clear()
  }

  function remove(table: GameTable, account: string, now: number) {
    const seat = indexOf(table, account)
    if (seat < 0) return
    table.members[seat] = undefined
    if (table.host === account) table.host = table.members.find(Boolean)?.account
    presence.recall(account)
    presence.seat(account, undefined, now)
    if (!table.host && !playing(table)) reset(table, now)
  }

  function recallMembers(table: GameTable) {
    for (const member of table.members) if (member?.away) {
      delete member.away
      presence.recall(member.account)
    }
  }

  function tick(now: number, draining = false) {
    for (const [account, watcher] of watchers) if (now >= watcher.expires) watchers.delete(account)
    for (const table of tables) {
      const expiry = playing(table) ? activeSeatTimeout : seatTimeout
      for (const member of table.members) if (member && now - member.seen >= expiry) remove(table, member.account, now)
      for (const guest of table.guests) if (guest?.arrival !== undefined && now >= guest.arrival) {
        delete guest.arrival
        presence.seatWalker(guest.id)
      }
      const state = table.gameState
      if (!state) continue
      if (table.host) {
        if (state instanceof BluffGame && state.phase === 'result' && now >= state.deadline) {
          state.act(0, { kind: 'next' }, now)
          table.botAt = now + delay(table)
        }
        const actor = state.actor
        if (actor === undefined) continue
        const computer = !table.members[actor]
        if (computer ? now >= table.botAt : timed(table) && now >= state.deadline) {
          state.automate(now, computer)
          table.botAt = now + delay(table)
          if (!playing(table)) recallMembers(table)
        }
      } else if (draining || now >= table.botAt) {
        const limit = draining ? 64 : 1
        for (let step = 0; step < limit && playing(table); step++) {
          if (state.phase === 'result') state.act(0, { kind: 'next' }, now)
          else state.automate(now, true)
          table.autoplaySteps++
          if (table.autoplaySteps >= 2048) break
        }
        table.botAt = now + delay(table)
        if (!playing(table) || table.autoplaySteps >= 2048) reset(table, now)
      }
    }
  }

  function anchor(account: string) {
    const table = membership(account)
    if (!table) return
    const seat = indexOf(table, account)
    return { point: plazaGameSeatPosition(table, seat), away: !!table.members[seat]?.away }
  }

  function active(account: string): ActivePlazaGame | undefined {
    const table = membership(account)
    const state = table?.gameState
    if (!table || !state) return
    const seat = indexOf(table, account)
    if (table.members[seat]?.played !== state) return
    return { table: table.id, game: table.game, round: state.round + 1, yourTurn: state.actor === seat, finished: state.phase === 'finished' }
  }

  function displayMembers(table: GameTable, fill = !!table.gameState): (DisplayMember | null)[] {
    return table.members.map((player, index) => {
      if (player) return { name: player.name, skin: player.skin, away: player.away }
      const guest = table.guests[index]
      if (guest) return { name: guest.name, skin: guest.skin, ai: true, invited: true, arriving: guest.arrival !== undefined }
      return fill ? { name: 'AI ' + (index + 1), skin: '', ai: true } : null
    })
  }

  function handle(request: PlazaGameRequest, account: string, visitor: PlazaVisitor | undefined, now: number,
    canJoin: (table: GameTable) => boolean, canStart: () => boolean, canWatch: (table: GameTable) => boolean) {
    const table = tables.find(item => item.id === request.table)
    if (!table) return fail('游戏桌不存在。')
    if (request.operation === 'leave-watch') {
      if (watchers.get(account)?.table === table.id) watchers.delete(account)
      return null
    }
    if (request.operation === 'watch' || request.operation === 'watch-poll') {
      let watch = watchers.get(account)
      if (request.operation === 'watch') {
        if (!playing(table) || !canWatch(table) || indexOf(table, account) >= 0) return fail('请在桌边观战一场正在进行的对局。')
        watch = { table: table.id, state: table.gameState!, members: displayMembers(table), expires: now + watchTimeout }
        watchers.set(account, watch)
      }
      if (!watch || watch.table !== table.id || watch.state !== table.gameState && watch.state.phase !== 'finished') {
        return fail('观战已结束，请返回广场。')
      }
      watch.expires = now + watchTimeout
      if (watch.state === table.gameState) watch.members = displayMembers(table)
      return { seat: -1, host: false, game: table.game, timed: watch.state === table.gameState && timed(table), members: watch.members, rules: table.rules,
        serverTime: now, state: watch.state.view(-1) }
    }
    if (!['join', 'reclaim', 'poll', 'leave', 'away', 'resume', 'surrender', 'start', 'invite', 'dismiss', 'round-table-setup', 'act'].includes(request.operation)) {
      return fail('不支持此游戏桌操作。')
    }
    let seat = indexOf(table, account)
    if (request.operation === 'surrender' || request.operation === 'leave' && !playing(table)) {
      if (request.operation === 'surrender' && seat >= 0 && playing(table)) {
        table.surrendered.set(account, seat)
        table.gameState!.revision++
      }
      remove(table, account, now)
      return null
    }
    if ((request.operation === 'join' || request.operation === 'reclaim') && seat < 0) {
      if (!visitor || membership(account) || !canJoin(table)) return fail('请先走到这张游戏桌旁，并离开当前桌席、对局或队列。')
      const wasTimed = timed(table)
      if (request.operation === 'reclaim') {
        const reserved = reclaimableSeat(table, account)
        if (reserved === undefined) return fail('原座位的占位人机已不可接回。')
        seat = reserved
        table.surrendered.delete(account)
      } else {
        if (playing(table)) return fail('请等待这桌游戏结束。')
        seat = emptySeat(table)
        if (seat < 0) return fail('游戏桌已满。')
      }
      table.members[seat] = { ...visitor, account, seen: now }
      watchers.delete(account)
      table.host ??= account
      presence.seat(account, plazaGameSeatPosition(table, seat), now, 'game-hall')
      if (request.operation === 'reclaim') {
        const state = table.gameState!
        table.members[seat]!.played = state
        if (state.actor === seat || !wasTimed && timed(table) && state.actor !== undefined && table.members[state.actor]) {
          state.deadline = now + state.rules.seconds * 1000
        }
        state.revision++
      }
    }
    const member = table.members[seat]
    if (!member) return fail('请先在游戏桌入座。')
    member.seen = now
    let state = table.gameState
    if (request.operation === 'away' || request.operation === 'leave') {
      if (!playing(table)) {
        remove(table, account, now)
      } else {
        member.away = true
        presence.split(account, now, plazaGameSeatPosition(table, seat))
      }
      return null
    }
    if (request.operation === 'resume') {
      delete member.away
      presence.recall(account)
    }
    if (request.operation === 'invite' || request.operation === 'dismiss') {
      if (playing(table) || table.host !== account) return fail('只有房主可以在开局前邀请或请离人机。')
      if (request.operation === 'invite') {
        const target = emptySeat(table)
        if (target < 0) return fail('游戏桌已满。')
        const guest = presence.invite(plazaGameSeatPosition(table, target), now, table.id, request.actorId, 'invite', 'game-hall')
        if (!guest) return fail('暂无空闲人机')
        table.guests[target] = { id: guest.actor.id, name: guest.actor.name, skin: guest.actor.skin, arrival: guest.arrival }
      } else if (Number.isInteger(request.seat)) dismiss(table, request.seat, now, true)
    }
    if (request.operation === 'round-table-setup') {
      if (table.game !== 'round-table' || playing(table) || table.host !== account) return fail('只有房主可以在开局前设置圆桌。')
      if (!validRoundTableSetup(request.setup)) return fail('角色配置与席位人数不符。')
      const { size, optional, lake } = request.setup
      if (table.members.slice(size).some(Boolean) || table.guests.slice(size).some(Boolean)) return fail('请先腾出超出人数的席位。')
      if (state instanceof RoundTableGame) table.previousRoundTableRevision = state.revision
      table.gameState = state = undefined
      table.surrendered.clear()
      while (table.members.length < size) {
        table.members.push(undefined)
        table.guests.push(undefined)
      }
      table.members.length = size
      table.guests.length = size
      table.roundTableSetup = { size, optional: [...optional], lake }
    }
    if (request.operation === 'start') {
      if (table.host !== account || playing(table)) return fail('只有房主可以开启新一场游戏。')
      if (!canStart()) return fail('服务器当前无法开启新游戏。')
      if (table.guests.some(guest => guest?.arrival !== undefined)) return fail('请等受邀人机入座。')
      const previousRevision = state?.revision ?? table.previousRoundTableRevision
      state = table.gameState = table.game === 'bluff-cards' ? new BluffGame(random, now)
        : table.game === 'harbor-signals' ? new HarborSignals(random, now)
        : table.game === 'round-table' ? new RoundTableGame(random, now, table.roundTableSetup) : new FourSymbolGame(table.rules, random, now)
      if (previousRevision !== undefined) state.revision = previousRevision + 1
      for (const player of table.members) if (player) player.played = state
      table.surrendered.clear()
      table.botAt = now + delay(table)
      table.autoplaySteps = 0
    }
    if (request.operation === 'act') {
      const { action } = request
      if (!state || !action || member.away || state.revision !== request.revision || action.kind === 'next' && table.host !== account) {
        return fail('当前操作已失效，请查看最新牌局。')
      }
      const { phase, actor } = state
      const accepted = state instanceof RoundTableGame ? action.kind === 'round-table' && state.act(seat, action, now)
        : state instanceof HarborSignals ? action.kind === 'harbor' && state.act(seat, action, now)
        : state instanceof BluffGame
        ? (action.kind === 'bluff' || action.kind === 'next') && state.act(seat, action, now)
        : action.kind !== 'bluff' && action.kind !== 'harbor' && action.kind !== 'round-table' && state.act(seat, action, now)
      if (!accepted) return fail('当前操作已失效，请查看最新牌局。')
      if (state.phase !== phase || state.actor !== actor) table.botAt = now + delay(table)
      if (!playing(table)) recallMembers(table)
    }
    const played = member.played === state ? state : undefined
    return {
      seat, host: table.host === account, game: table.game, rules: table.rules, serverTime: now, timed: timed(table),
      members: displayMembers(table, !!played), roundTableSetup: table.roundTableSetup,
      state: played?.view(seat),
    }
  }

  return {
    handle, tick, membership, anchor, active,
    touch: (account: string, now: number) => {
      const table = membership(account)
      if (table && playing(table)) table.members[indexOf(table, account)]!.seen = now
    },
    playing: (account: string) => { const table = membership(account); return !!table && playing(table) },
    watching: (account: string, now: number) => (watchers.get(account)?.expires ?? 0) > now,
    leave: (account: string, now: number) => { const table = membership(account); if (table && !playing(table)) remove(table, account, now) },
    countActive: (withPlayers?: boolean) => tables.filter(table => playing(table) && (withPlayers === undefined || !!table.host === withPlayers)).length,
    playingAccounts: () => tables.filter(playing).flatMap(table => table.members.flatMap(member => member ? [member.account] : [])),
    view: (account: string) => tables.map(table => {
      const { id, game, x, y, members, guests, gameState } = table
      return {
        id, game, x, y, gameCapacity: members.length,
        gamePlayers: playing(table) ? members.length : members.filter((member, seat) => member || guests[seat]).length,
        canRejoinGame: reclaimableSeat(table, account) !== undefined || undefined,
        gameSeats: members.map((member, seat) => {
          const guest = guests[seat]
          return member ? { name: member.name, skin: member.skin, actorId: presence.actor(member.account)?.id } :
            guest ? { name: guest.name, skin: guest.skin, arriving: guest.arrival !== undefined } : null
        }),
        playing: !!gameState && gameState.phase !== 'finished', seats: {},
      }
    }),
  }
}

export type PlazaGameView = NonNullable<ReturnType<ReturnType<typeof createPlazaGames>['handle']>>
