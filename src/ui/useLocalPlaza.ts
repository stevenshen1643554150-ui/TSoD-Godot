import { useEffect, useRef, useState } from 'react'
import type { ContentRestrictions } from '../data/contentRestrictions'
import type { ActivityConfig } from '../data/activity'
import { sampleDeck } from '../data/collection'
import { addCoins } from '../data/coins'
import { addNewCardPlayTime, recordAchievementMatch, type Economy } from '../data/economy'
import { currentTitleId } from '../data/playerTitles'
import { eligibleMatchGold, readMatchRewards } from '../data/matchRewards'
import { missionActivity } from '../data/missionActivity'
import { applyMissionActivity, currentMissions, readMissionRewards } from '../data/missions'
import type { SavedDeck } from '../data/localDecks'
import type { PlazaNotice, PlazaWager, RoomIdentity, RoomRequest } from '../data/onlineProtocol'
import type { PlazaLayout, PlazaVisitor } from '../data/plazaLayout'
import type { PlayerSkinRegistry } from '../data/playerSkins'
import type { PlayerId } from '../engine/events'
import { chargePlazaGuestDeck, placePlazaWager, settlePlazaWager, type AccountData } from '../online/accountData'
import { createRoomService } from '../online/rooms'
import type { RoomTransport } from './OnlineLobby'
import type { TransactEconomy, UpdateEconomy } from './useEconomy'

const localAccount = 'local-plaza'
const toAccount = (economy: Economy): AccountData => ({
  economy, plazaWagers: economy.plazaLedger?.wagers, plazaNotices: economy.plazaLedger?.notices, plazaTipRooms: economy.plazaLedger?.tipRooms,
})
const fromAccount = (data: AccountData): Economy => ({
  ...data.economy!, plazaLedger: { wagers: data.plazaWagers ?? {}, notices: data.plazaNotices ?? [], tipRooms: data.plazaTipRooms },
})

export function refundLocalPlazaWagers(economy: Economy) {
  const wagers = Object.entries(economy.plazaLedger?.wagers ?? {})
  if (!wagers.length) return economy
  return fromAccount(wagers.reduce((next, [room, wager]) =>
    settlePlazaWager(next, { room, payout: wager.amount, outcome: 'refund' }), toAccount(economy)))
}

type LocalOptions = {
  layout: PlazaLayout; examples: readonly SavedDeck[]; registry: PlayerSkinRegistry; restrictions: ContentRestrictions;
  visitor: PlazaVisitor; title?: Economy['equippedTitle']; selectDeck: (id: unknown) => RoomIdentity; activity: ActivityConfig; tipPercent: number;
  transact: TransactEconomy; update: UpdateEconomy; hasWagers: boolean;
}

function localRuntime(options: LocalOptions, latest: () => LocalOptions, onError: (message: string) => void) {
  let write: ((change: (data: AccountData) => AccountData) => void) | undefined
  const pendingPayouts = new Map<string, 'saving' | 'saved'>()
  const pendingMatchRewards = new Map<string, 'saving' | Partial<Record<PlayerId, number>>>()
  function spend(change: (data: AccountData) => AccountData) {
    if (!write) throw new Error('金币交易尚未开始。')
    write(change)
  }
  const service = createRoomService({
    key: () => crypto.randomUUID(), seed: () => crypto.getRandomValues(new Uint32Array(1))[0],
    plaza: options.layout, plazaExamples: options.examples, plazaSkins: options.registry, plazaRestrictions: options.restrictions,
    activity: options.activity,
    plazaTipPercent: options.tipPercent,
    readQueueStats: () => ({ rank: null, winRate: null, title: currentTitleId(latest().title), avatarFrame: latest().visitor.cosmetics?.frame }),
    surrenderRewardRound: () => readMatchRewards().surrenderRewardRound,
    onFinish: (room, state, accounts, _start, end, _tier, _mode, _ratings, _computer, _rewardMode, playMs, forecasts) => {
      const seat = accounts.p1 === localAccount ? 'p1' : accounts.p2 === localAccount ? 'p2' : undefined
      const { surrenderRewardRound } = readMatchRewards()
      if (!seat || !eligibleMatchGold(state, surrenderRewardRound)) return true
      const status = pendingMatchRewards.get(room)
      if (status === 'saving') return false
      if (status) {
        pendingMatchRewards.delete(room)
        return { matchGold: status }
      }
      pendingMatchRewards.set(room, 'saving')
      const activity = missionActivity(state, seat, surrenderRewardRound)
      void latest().update(current => {
        const id = 'local-plaza-' + room
        if (current.rewarded.includes(id)) return { next: current, result: 0 }
        const { missions, gold } = applyMissionActivity(currentMissions(current.missions, end), activity, readMissionRewards())
        const outcome = state.winner === null ? 'draw' : state.winner === seat ? 'win' : 'loss'
        const elapsed = playMs?.[seat] ?? 0
        const rewarded = elapsed > 0 ? recordAchievementMatch(addNewCardPlayTime(current, elapsed), outcome, forecasts?.[seat]) : current
        return { next: { ...rewarded, missions, coins: addCoins(current.coins, gold), rewarded: [...current.rewarded.slice(-63), id] }, result: gold }
      }).then(gold => { pendingMatchRewards.set(room, gold > 0 ? { [seat]: gold } : {}); onError('') }, error => {
        pendingMatchRewards.delete(room)
        onError(error instanceof Error ? error.message : '任务进度保存失败。')
      })
      return false
    },
    onBet: (_account, room, wager: PlazaWager) => spend(data => placePlazaWager(data, room, wager)),
    onGuestDeckChange: (_account, price) => spend(data => chargePlazaGuestDeck(data, price)),
    onPayout: (_account, notice: PlazaNotice) => {
      const status = pendingPayouts.get(notice.room)
      if (status === 'saved') {
        pendingPayouts.delete(notice.room)
        return true
      }
      if (!status) {
        pendingPayouts.set(notice.room, 'saving')
        void latest().update(current => {
          const account = toAccount(current)
          const settled = settlePlazaWager(account, notice)
          return { next: settled === account ? current : fromAccount(settled), result: undefined }
        }).then(() => { pendingPayouts.set(notice.room, 'saved'); onError('') }, error => {
          pendingPayouts.delete(notice.room)
          onError(error instanceof Error ? error.message : '广场结算保存失败。')
        })
      }
      return false
    },
  })
  const requestRoom: RoomTransport = async <T,>(body: Parameters<RoomTransport>[0]) => {
    if (body.command.startsWith('team-')) return service.handlePlazaTeam(
      body as import('../data/onlineTeam').TeamRequest, localAccount) as T
    const { selectDeck, visitor, transact } = latest()
    const mode = service.plazaMode(localAccount)
    const request = (body.command === 'prepare' ? { ...body, identity: mode && mode !== 'classic'
      ? { ...visitor, deck: sampleDeck, tier: 1 } : selectDeck(body.deckId) }
      : body.command === 'plaza-change-guest-deck' && mode === 'classic' ? { ...body, deck: selectDeck(body.deckId).deck }
      : body.command === 'sit' ? { ...body, name: visitor.name } : body) as RoomRequest
    const present = ['plaza', 'plaza-area', 'plaza-move', 'plaza-invite', 'plaza-cancel-invite', 'plaza-change-guest-deck', 'sit', 'stand', 'prepare', 'unprepare', 'bet',
      'plaza-approach-table', 'plaza-approach-watch', 'plaza-watch-return']
      .includes(request.command)
    const handle = () => service.handle(request, localAccount, [], present ? visitor : undefined) as T
    if (request.command !== 'bet' && request.command !== 'plaza-change-guest-deck') return handle()
    return transact((current, save) => {
      write = change => save(fromAccount(change(toAccount(current))))
      try { return handle() }
      finally { write = undefined }
    })
  }
  return {
    options, service, requestRoom,
    readMatch: () => service.activeMatch(localAccount),
    readGame: () => service.activePlazaGame(localAccount),
    active: () => !!service.activeMatch(localAccount) || service.playingPlazaGame(localAccount) ||
      pendingPayouts.size > 0 || pendingMatchRewards.size > 0,
  }
}

export function useLocalPlaza(open: boolean, options: LocalOptions) {
  const latest = useRef(options)
  latest.current = options
  const [owned, setOwned] = useState(false)
  const [runtime, setRuntime] = useState<ReturnType<typeof localRuntime>>()
  const [error, setError] = useState('')
  const [requested, setRequested] = useState(false)
  useEffect(() => { if (open) setRequested(true) }, [open])
  useEffect(() => {
    if (!requested) return
    let stopped = false
    let release: () => void = () => {}
    const lifetime = new Promise<void>(resolve => { release = resolve })
    async function activate() {
      if (stopped) return
      await latest.current.update(current => ({ next: refundLocalPlazaWagers(current), result: undefined }))
      if (!stopped) { setError(''); setOwned(true) }
      return lifetime
    }
    const start = navigator.locks ? navigator.locks.request('dimension-summon.local-plaza', { ifAvailable: true }, lock => {
      if (lock) return activate()
      if (!stopped) { setError('广场已在另一个本地标签页打开。'); setRequested(false) }
    }) : activate()
    void start.catch(failure => { if (!stopped) { setError(failure.message); setRequested(false) } })
    return () => { stopped = true; release() }
  }, [requested])

  useEffect(() => {
    if (!owned) return
    function tick() {
      if ((!runtime || runtime.options.layout !== latest.current.layout || runtime.options.examples !== latest.current.examples ||
          runtime.options.registry !== latest.current.registry || runtime.options.restrictions !== latest.current.restrictions ||
          JSON.stringify(runtime.options.activity) !== JSON.stringify(latest.current.activity) ||
          runtime.options.tipPercent !== latest.current.tipPercent) &&
          !runtime?.active() && !latest.current.hasWagers) {
        setRuntime(localRuntime(latest.current, () => latest.current, setError))
      } else runtime?.service.tick()
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [owned, runtime])
  return { runtime, error }
}
