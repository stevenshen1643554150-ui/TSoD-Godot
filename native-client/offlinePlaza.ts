import { chargePlazaGuestDeck, placePlazaWager, settlePlazaWager, type AccountData } from '../src/online/accountData'
import { createRoomService } from '../src/online/rooms'
import type { ArenaMove, PlazaView, RoomIdentity, RoomRequest, RoomTicket, RoomView } from '../src/data/onlineProtocol'
import type { TeamRoomView } from '../src/data/onlineTeam'
import { defaultPlazaEntrances, defaultPlazaLayout, gameHallEntrance, gameHallExit, plazaExit,
  plazaGameSeatPosition, plazaSeatPosition, plazaTableName, type PlazaLayout } from '../src/data/plazaLayout'
import { publishedContent, publishedMatchRewards } from '../src/data/publishedContent'
import { roundTableRoles } from '../src/data/roundTable'
import { defaultPlayerSkinCrops } from '../src/data/playerSkinCrops'
import type { Economy } from '../src/data/economy'
import type { DeckList } from '../src/engine/deck'
import type { createOfflineProfile } from './offlineProfile'
import { plazaFrame } from './plazaBattle'
import type { NativeLogFilters } from './log'
import type { PlayerId } from '../src/engine/events'
import type { Action } from '../src/engine/model'
import type { MatchReplay } from '../src/data/matchReplay'

declare const __TSOD_NATIVE_PLAZA__: PlazaLayout | undefined
const account = 'native-local-player'
const allowed = new Set(['plaza', 'plaza-area', 'plaza-move', 'plaza-approach-table', 'plaza-game', 'plaza-invite',
  'plaza-cancel-invite', 'plaza-change-guest-deck', 'sit', 'stand', 'prepare', 'unprepare', 'match-status', 'bet', 'watch',
  'plaza-approach-watch', 'plaza-watch-return', 'poll', 'ready', 'act', 'present', 'away', 'arena-move'])
const toAccount = (economy: Economy): AccountData => ({
  economy, plazaWagers: economy.plazaLedger?.wagers, plazaNotices: economy.plazaLedger?.notices, plazaTipRooms: economy.plazaLedger?.tipRooms,
})
const fromAccount = (server: AccountData): Economy => ({
  ...server.economy!, plazaLedger: { wagers: server.plazaWagers ?? {}, notices: server.plazaNotices ?? [], tipRooms: server.plazaTipRooms },
})

export function nativePlazaInfo(tables: PlazaLayout['tables'], entrances = publishedContent?.plaza?.entrances ?? defaultPlazaEntrances) {
  const tableNames = Object.fromEntries(tables.map(table => [table.id, plazaTableName(table)]))
  const avatarCrops = Object.fromEntries([
    ...Object.entries(defaultPlayerSkinCrops).map(([skin, crop]) => [skin, crop.avatar]),
    ...Object.entries(publishedContent?.crops.skins ?? {}).flatMap(([skin, crop]) => crop?.avatar ? [[skin, crop.avatar]] : []),
  ])
  return { tableNames, avatarCrops, matchRewards: publishedMatchRewards, roles: roundTableRoles,
    gates: { square: gameHallEntrance, 'game-hall': gameHallExit, exit: plazaExit }, entrances,
    seatPositions: Object.fromEntries(tables.map(table => [table.id, table.game
      ? Object.fromEntries(Array.from({ length: table.game === 'round-table' ? 10 : 4 }, (_, seat) => [seat, plazaGameSeatPosition(table, seat)]))
      : Object.fromEntries((['p1', 'p2', 'p3', 'p4'] as const).map(seat => [seat, plazaSeatPosition(table, seat)]))])),
  }
}

export async function createOfflinePlaza(profile: Awaited<ReturnType<typeof createOfflineProfile>>, clock = Date.now,
  layout = (typeof __TSOD_NATIVE_PLAZA__ !== 'undefined' && __TSOD_NATIVE_PLAZA__) || publishedContent?.plaza || defaultPlazaLayout) {
  await profile.change(current => {
    const wagers = Object.entries(current.plazaLedger?.wagers ?? {})
    if (!wagers.length) return { economy: current, result: undefined }
    return { economy: fromAccount(wagers.reduce((next, [room, wager]) =>
      settlePlazaWager(next, { room, payout: wager.amount, outcome: 'refund' }), toAccount(current))), result: undefined }
  })

  let write: ((change: (data: AccountData) => AccountData) => void) | undefined
  const pending = new Map<string, 'saving' | 'saved'>()
  const service = createRoomService({
    key: () => crypto.randomUUID(), seed: () => crypto.getRandomValues(new Uint32Array(1))[0], plaza: layout, challenges: [], clock,
    onBet: (_, room, wager) => {
      if (!write) throw Error('金币交易尚未开始。')
      write(data => placePlazaWager(data, room, wager))
    },
    onGuestDeckChange: (_, price) => {
      if (!write) throw Error('金币交易尚未开始。')
      write(data => chargePlazaGuestDeck(data, price))
    },
    onPayout: (_, notice) => {
      if (pending.get(notice.room) === 'saved') {
        pending.delete(notice.room)
        return true
      }
      if (!pending.has(notice.room)) {
        pending.set(notice.room, 'saving')
        void profile.change(current => ({
          economy: fromAccount(settlePlazaWager(toAccount(current), notice)), result: undefined,
        })).then(() => pending.set(notice.room, 'saved'), () => pending.delete(notice.room))
      }
      return false
    },
  })

  const visitor = () => ({ name: profile.summary().profile.nickname, skin: profile.read().profile?.avatarSkin ?? 'Steven',
    cosmetics: profile.read().cosmetics?.equipped })
  const panelInfo = nativePlazaInfo(layout.tables, layout.entrances)
  let started = false
  let room: { id: string; ticket?: RoomTicket; team: boolean; spectator: boolean } | undefined
  let last: ReturnType<typeof plazaFrame> | undefined
  let revision = -1

  function readBattle(payload: Record<string, unknown>, action?: Action, draft?: ArenaMove) {
    if (!room) throw Error('当前没有广场对局。')
    if (room.team) {
      const request = draft ? { command: 'team-draft' as const, room: room.id, move: draft }
        : action ? { command: 'team-act' as const, room: room.id, revision, action }
          : { command: room.spectator ? 'team-watch' as const : 'team-poll' as const, room: room.id, revision }
      const view = service.handlePlazaTeam(request, account) as TeamRoomView
      return { seat: view.seat, view, spectator: room.spectator }
    }
    if (room.spectator) {
      const view = service.handle({ command: 'watch', room: room.id, revision }, account) as RoomView
      return { seat: view.spectatorSeat ?? 'p1', view, spectator: true }
    }
    if (!room.ticket) throw Error('这场对局已离开牌桌。')
    const ticket = room.ticket
    const request = draft ? { command: 'arena-move' as const, ticket, move: draft }
      : action ? { command: 'act' as const, ticket, revision, action }
        : { command: payload.operation === 'ready' ? 'ready' as const : 'poll' as const, ticket, revision }
    const view = service.handle(request, account) as RoomView
    return { seat: ticket.seat, view, spectator: false }
  }

  return {
    tick() { if (started) service.tick() },
    plazaQueue: service.plazaQueue,
    setPlazaQueue: service.setPlazaQueue,
    async handle(input: unknown, resolveDeck: (id: unknown) => DeckList) {
      const request = input as RoomRequest & { deckId?: string }
      if (!request || !allowed.has(request.command)) throw Error('当前仅支持本地广场操作。')
      started = true
      const actor = visitor()
      if (request.command === 'sit') request.name = actor.name
      if (request.command === 'prepare') {
        const identity: RoomIdentity = { ...actor, tier: 1, deck: resolveDeck(request.deckId) }
        request.identity = identity
      }
      if (request.command === 'plaza-change-guest-deck') request.deck = resolveDeck(request.deckId)
      const apply = () => service.handle(request, account, [], actor)
      const view = request.command === 'bet' || request.command === 'plaza-change-guest-deck' ? await profile.change(current => {
        let next = current
        write = change => { next = fromAccount(change(toAccount(next))) }
        try {
          const result = apply()
          return { economy: next, result }
        }
        finally { write = undefined }
      }) : apply()
      return { ...panelInfo, view, profile: profile.summary() }
    },
    battle(payload: Record<string, unknown>, hidden: NativeLogFilters) {
      if (payload.operation === 'open' || payload.operation === 'watch') {
        const watching = payload.operation === 'watch'
        const team = payload.team === true
        const ticket = !team && !watching ? service.activeMatch(account)?.ticket : undefined
        const id = ticket?.room ?? (typeof payload.room === 'string' ? payload.room : undefined)
        if (!id) throw Error('这场对局尚未开始。')
        room = { id, ticket, team, spectator: watching }
        revision = -1
        last = undefined
      } else if (payload.operation === 'close') {
        const view = room?.spectator && !room.team
          ? service.handle({ command: 'plaza-watch-return', room: room.id }, account, [], visitor()) as PlazaView : undefined
        room = undefined
        last = undefined
        return { closed: true, ...(view && { plaza: { ...panelInfo, view, profile: profile.summary() } }) }
      } else if (payload.operation === 'replay') {
        if (!room) throw Error('当前没有广场对局。')
        const recording = (room.team
          ? service.handlePlazaTeam({ command: room.spectator ? 'team-watch-replay' : 'team-replay', room: room.id }, account)
          : room.spectator
            ? service.handle({ command: 'watch-replay', room: room.id }, account)
            : room.ticket && service.handle({ command: 'replay', ticket: room.ticket }, account)) as MatchReplay | undefined
        if (!recording?.frames) throw Error('这场对局的录像暂不可用。')
        return { id: recording.id, replay: JSON.stringify(recording) }
      }

      let action: Action | undefined
      if (payload.operation === 'action' || payload.operation === 'surrender' || payload.operation === 'cipher') {
        if (room?.spectator || !last?.snapshot || !last.state || !last.options || last.snapshot.revision !== payload.revision) throw Error('操作已过期。')
        const side = last.perspective as PlayerId
        if (payload.operation === 'surrender') action = last.state.teamBattle
          ? { type: 'REQUEST_TEAM_SURRENDER', playerId: side } : { type: 'SURRENDER', playerId: side }
        else if (payload.operation === 'cipher' && typeof payload.card === 'string' && typeof payload.ask === 'boolean') {
          action = { type: 'SET_CIPHER_PROMPT', playerId: side, cardId: payload.card, ask: payload.ask }
        } else if (typeof payload.index === 'number' && Number.isInteger(payload.index)) action = last.options[payload.index]
        if (!action) throw Error('这项操作当前不可用。')
      }
      const draft = payload.operation === 'draft' && !room?.spectator ? payload.move as ArenaMove : undefined
      const current = readBattle(payload, action, draft)
      last = plazaFrame(current, hidden, revision >= 0)
      if (last.snapshot) {
        revision = last.snapshot.revision
        return { snapshot: last.snapshot, profile: profile.summary() }
      }
      revision = last.revision ?? revision
      return { ...last, profile: profile.summary() }
    },
  }
}
