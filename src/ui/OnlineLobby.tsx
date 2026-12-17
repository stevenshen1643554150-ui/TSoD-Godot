import { LobbyPreparation, useSelectedDeckArt } from './battleWarmup'
import { MenuMark } from './themes/Astrolabe'
import { Spark } from './themes/Spark'
import { HallAtmosphere } from './themes/HallAtmosphere'
import { rpc, OnlineError, interrupted, idleLogoutEvent, idleLogoutMessage, moderationEvent, hotPatchEvent, hotPatchMessage } from './onlineTransport'
import { currentLanguage, t, useLanguage } from './language'
import { defaultHiddenLogTypes } from './battleLog'
import { LogSettings } from './LogSettings'
import { MatchFormatPicker } from './MatchFormatPicker'
import { animatePageArrival, transitionPage, type PageDirection } from './pageMotion'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { battleCatalog, viewTestSetup, type CollectionEntry } from '../data/collection'
import { createTesterMatch } from '../engine/tester'
import { deckShortages, surplusCards, type DrawPrize } from '../data/economy'
import { isTutorialStage, nextTutorialStage, tutorialMap, type TutorialStage } from '../data/tutorialCourse'
import { settleTutorialStage } from '../data/tutorialRewards'
import { allowedSkin, bannedDeckCards, publishedRestrictions, temporarilyBanned } from '../data/contentRestrictions'
import { battleDeckGroups, DeckSelect } from './DeckSelect'
import { shownIn, type SavedDeck } from '../data/localDecks'
import { publishedExampleDecks, exampleDeckError } from '../data/exampleDecks'
import { casualComputerWaitMs, onlineTurn, queueModeName, type ArenaMove, type ActiveOnlineMatch, type ActiveOnlineQueue, type FriendRequestNotice, type MatchQueueView, type OnlineFrame, type OnlineFriend, type PlazaTable, type PlazaView,
  type OnlineMode, type MatchIntro as MatchIntroData, type QueueMode, type RoomTicket, type RoomView, type TrainingTurnOrder } from '../data/onlineProtocol'
import { defaultProfile } from '../data/playerProfile'
import { publishedContent, publishedMatchRewards, publishedMissionRewards } from '../data/publishedContent'
import { defaultPlazaEntrances, plazaEntrances, plazaExit, plazaGameCapacity, plazaGameSeatPosition, plazaGuestDeckPrice, plazaSeatPosition, plazaTableApproach, plazaTableGameNames,
  plazaTableName, type PlazaArea, type PlazaMotion, type PlazaPoint, type PlazaTableMode } from '../data/plazaLayout'
import { PlazaGameTable } from './FourSymbolTable'
import { plazaSoloBonusPercent } from '../data/plaza'
import { activityRules, defaultActivity } from '../data/activity'
import { onlineMatchGold, type OutcomeGold } from '../data/matchRewards'
import { defaultOnlineDeckTools } from '../data/onlineDeckTools'
import type { PlayerId } from '../engine/events'
import { controlledSide, type Action, type GameState } from '../engine/model'
import type { AccountView, IdleSessionStatus } from '../online/accountData'
import { OnlineIdleWarning, type IdleClock } from './OnlineIdleWarning'
import { moderationReason, type ModerationNotice, type ServerAnnouncement } from '../data/playerModeration'
import type { MatchReplay } from '../data/matchReplay'
import { missionPeriods } from '../data/missions'
import { Battle } from './App'
import { ArenaDraftScreen, ArenaSpectatorDraftScreen } from './ArenaDraft'
import { MatchIntro } from './MatchIntro'
import { OnlineTeamMode } from './OnlineTeamMode'
import { onlineModeEntries, PlayModeMenu, playModes, type PlayMode } from './OnlineModeEntry'
import { teamModes, type TeamInvitation, type TeamLobbyView, type TeamMode, type TeamRequest } from '../data/onlineTeam'
import { RewardReveal } from './RewardReveal'
import { MatchResumeDock, PlazaGameResumeDock, TeamQueueDock, TeamResumeDock } from './MatchResumeDock'
import { PlazaGuestPicker } from './PlazaGuestPicker'
import { ChallengeBrowser } from './ChallengeMode'
import { clearedChallenge, nextChallengeLevel, type ChallengeInfo, type ChallengeMapView } from '../data/challenges'
import { AudioSettings, QuickAudioSettings, QuickSettingsButton } from './AudioSettings'
import { BattleIcon } from './BattleIcon'
import { ArcadeDock, GameNoticeStack, NoticeSettings, useArcadeDock } from './Arcade'
import { noticePreferences, type JackpotNotice } from '../data/arcade'
import { useApplyAudioProfile } from './audioMixer'
import { readAudioPreferences, type AudioPreferenceKey } from '../data/audioPreferences'
import { MusicPlayerButton, useMusicControls } from './MusicPlayer'
import { AppearanceSettings } from './AppearanceSettings'
import { GraphicsQualitySettings } from './GraphicsQualitySettings'
import { LanguageSettings } from './LanguageSettings'
import { displayAiPlayerName, displayBattlePlayerName, displayDeckName, displayTableName } from './displayNames'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { plazaSettlementText } from './plazaNoticeLanguage'
import { DeckBuilder } from './DeckBuilder'
import { BackpackScreen, CardTradeDialog, LotteryScreen } from './EconomyViews'
import { useGameConfirm } from './GameConfirm'
import { PlayerProfileDialog } from './PlayerProfileDialog'
import { PlayerSkinCatalog } from './PlayerSkinCatalog'
import { PlayerSkinAvatar } from './PlayerSkin'
import { approachPlazaPortal, PlazaEdgeExit, PlazaMap, PlazaPawn, PlazaPortalFace, PlazaTableFace, plazaPlacement } from './PlazaMap'
import { defaultPlayerSkin, publishedPlayerSkins, registeredPlayerSkin, type PlayerSkinRegistry } from '../data/playerSkins'
import { availablePlayerSkin } from '../data/contentUnlocks'
import { WelcomeDialog } from './WelcomeDialog'
import { OnlineTestNotice } from './OnlineTestNotice'
import { onlineTestNoticeVersion } from '../data/onlineTestNotice'
import { FullReplayControls, ReplayImport } from './ReplayLibrary'
import { ReplayPlayer } from './ReplayPlayer'
import { LobbyMissionAccess, useMissionClock } from './MissionPanels'
import type { AnimationSpeed } from '../data/animationSpeed'
import { AnimationSpeedControl } from './presentation/AnimationSpeedControl'
import { RatingStatus } from './RankedRating'
import { OnlineFriends } from './OnlineFriends'
import { OnlinePlayerProfileDialog, PlayerProfileAvatar } from './OnlinePlayerProfile'
import { SpectatorRoster } from './SpectatorRoster'
import type { FriendWatchView, OnlinePlayerProfileTarget } from '../data/onlineProtocol'
import { HintSettings } from './HintSettings'
import { BattleConsoleSettings } from './BattleConsoleSettings'
import { useStevenAdvice } from './stevenAdvicePreference'
import type { BattleRelease } from './battleGestures'
import './online.css'
import './plaza.css'
import './profile.css'

export type RoomInput = Record<string, unknown> & { command: string }
export type RoomTransport = <T>(body: RoomInput, signal?: AbortSignal) => Promise<T>
type Request = RoomInput
type AccountUpdate<T> = { account: AccountView; result: T }
const message = (error: unknown) => error instanceof Error ? error.message : '请求失败，请重试。'
const currentActivity = publishedContent?.activity ?? defaultActivity
const arenaTrainingOpen = publishedContent?.arenaTrainingOpen !== false
const activityComputerGold = {
  win: onlineMatchGold(publishedMatchRewards, 'activity', 'win', 0, true),
  loss: onlineMatchGold(publishedMatchRewards, 'activity', 'loss', 0, true),
  draw: onlineMatchGold(publishedMatchRewards, 'activity', 'draw', 0, true),
}
const computerGoldText = 'AI 对手的奖励档位为 1，对局金币按玩家对战规则算出后减半。'
const outcomeGoldText = (gold: OutcomeGold) => t('胜利 {win} · 失败 {loss} · 平局 {draw}', gold)
const tierGoldText = (gold: OutcomeGold) => t('金币基数 · 胜利 {win} · 失败 {loss} · 平局 {draw}。实际奖励为基数乘以双方奖励档位的平均值，向下取整。奖励档位为段位等级加 1，尚未定级为 1。', gold)
const newActionId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('')

const roomRpc: RoomTransport = (body, signal) => rpc('online', body, signal)

const legalExampleDecks = publishedExampleDecks.filter(deck => !deck.invalidCode && !exampleDeckError(deck, []))
const personalChoices = (account: AccountView) => account.decks.filter(deck =>
  !deck.invalidCode && !exampleDeckError(deck, []) && !deckShortages(account.economy.owned, deck).length)
const restricted = (deck: SavedDeck) => bannedDeckCards(deck, publishedRestrictions.cards).length > 0
const simulationPool = legalExampleDecks.filter(deck => !restricted(deck)).map(deck => ({ ...deck, sampleSource: '示例套牌' as const }))
const deckTools = publishedContent?.deckTools ?? defaultOnlineDeckTools

function buildAssets(page: Document) {
  return Array.from(page.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]'),
    tag => tag.getAttribute('src') ?? tag.getAttribute('href')).join('|')
}
const loadedBuildAssets = buildAssets(document)

function OnlineUpdateCheck() {
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!checking) return
    const controller = new AbortController()
    let pending = false
    let timer: number | undefined
    const done = (label: string) => { setStatus(label); setChecking(false) }
    const check = async () => {
      try {
        const options = { cache: 'no-store' as const, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]) }
        const [home, info] = await Promise.all([fetch('/', options), fetch('/api/version', options)])
        if (!home.ok) throw new Error('首页暂时无法访问')
        const assets = buildAssets(new DOMParser().parseFromString(await home.text(), 'text/html'))
        if (!assets) throw new Error('无法识别联机页面版本')
        if (controller.signal.aborted) return
        if (assets !== loadedBuildAssets) {
          setStatus('已找到新版，正在重新加载…')
          window.location.reload()
          return
        }
        if (info.ok && (await info.json()).pending) {
          pending = true
          setStatus('新版已发布，正在等待当前对局结算。')
          timer = window.setTimeout(check, 2500)
        } else done('当前已是最新发布的版本。')
      } catch {
        if (controller.signal.aborted) return
        if (pending) timer = window.setTimeout(check, 2500)
        else done('暂时无法检查更新，请稍后重试。')
      }
    }
    void check()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [checking])
  return <section className="lobby-panel online-update">
    <button className="lobby-button quiet" disabled={checking} onClick={() => {
      setStatus('正在检查更新…')
      setChecking(true)
    }}>{t("检查更新")}</button>
    <p role="status">{t(status)}</p>
  </section>
}

function DeckPicker({ team = false, account, deck, setDeck, disabled, pageSize }: {
  team?: boolean; account: AccountView; deck: string; setDeck: (id: string) => void; disabled?: boolean; pageSize?: number
}) {
  useSelectedDeckArt(account.decks.find(item => item.id === deck) ?? legalExampleDecks.find(item => item.id === deck))
  return <DeckSelect pageSize={pageSize} label={t("出战套牌")} disabled={disabled} value={deck} choose={setDeck} placeholder={t("请选择可出战套牌")}
    groups={battleDeckGroups(personalChoices(account).filter(d => shownIn(d, team)), legalExampleDecks)}
    skinOf={item => allowedSkin(legalExampleDecks.includes(item)
      ? registeredPlayerSkin(item.skin, publishedPlayerSkins)
      : availablePlayerSkin(account.economy.skins, item.skin, publishedPlayerSkins), publishedRestrictions.skins, defaultPlayerSkin)}
    blockedReason={item => restricted(item) ? '含' + temporarilyBanned + '的卡牌' : undefined} />
}

const onlineSeats = [['p1', '座位一'], ['p2', '座位二']] as const
const plazaTeamSeats = [['p1', 'A1'], ['p3', 'A2'], ['p2', 'B1'], ['p4', 'B2']] as const
const visibleTableSeats = (table: PlazaTable) => table.team ? plazaTeamSeats : onlineSeats

function useWaitingArea<T>(command: 'plaza' | 'ai-status', onSessionLost: () => void, requestRoom = roomRpc) {
  const [view, setView] = useState<T>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const loading = useRef(false)
  const requestNumber = useRef(0)
  const active = useRef(false)
  const refresh = useCallback(async (request: Request) => {
    const number = ++requestNumber.current
    loading.current = true
    if (request.command !== command) setPending(true)
    try {
      const next = await requestRoom<T>(request)
      if (!active.current || number !== requestNumber.current) return
      setView(next)
      if (request.command !== command) setError('')
      return next
    } catch (failure) {
      if (!active.current || number !== requestNumber.current) return
      if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
      else setError(message(failure))
    } finally {
      if (number === requestNumber.current) {
        loading.current = false
        if (active.current && request.command !== command) setPending(false)
      }
    }
  }, [command, onSessionLost, requestRoom])
  useEffect(() => {
    active.current = true
    const poll = () => { if (!loading.current) void refresh({ command }) }
    poll()
    const timer = window.setInterval(poll, 750)
    return () => { active.current = false; window.clearInterval(timer) }
  }, [command, refresh])
  return { view, pending, error, refresh }
}

type WaitingAreaProps = {
  account: AccountView; deck: string; setDeck: (id: string) => void; onMatch: (ticket: RoomTicket) => void
  onSessionLost: () => void; activeMatch?: ActiveOnlineMatch
}

function OnlineQueue({ account, deck, setDeck, activeMatch, mode, openBuilder, view, activeQueue, pending, error, join, cancel, startComputer,
  allowComputer, setAllowComputer }:
  Pick<WaitingAreaProps, 'account' | 'deck' | 'setDeck' | 'activeMatch'> & {
  openBuilder: () => void; mode: QueueMode; view?: MatchQueueView; activeQueue?: ActiveOnlineQueue;
  pending: boolean; error: string; join: () => void; cancel: () => void; startComputer?: () => void
  allowComputer: boolean; setAllowComputer: (allowed: boolean) => void
}) {
  const queuedHere = activeQueue?.mode === mode
  const arena = mode === 'arena'
  return <section className="lobby-panel online-card">
    <h1>{arena ? t(queueModeName[mode]) : t('{mode}对局', { mode: t(queueModeName[mode]) })}</h1>
    {mode === 'ranked' && account.rating && <p><RatingStatus rating={account.rating} /></p>}
    {(mode === 'casual' || mode === 'ranked') && <p>{tierGoldText(publishedMatchRewards[mode])}</p>}
    {arena && <p>{tierGoldText(publishedMatchRewards.arena)}</p>}
    {!arena && <p aria-live="polite">{t('当前排队 {count} 人', { count: view?.count ?? '…' })}</p>}
    {view?.ticket || activeMatch ? <p>{t("已有进行中的对局。")}</p> : <>
      {activeQueue && !queuedHere && <p>{t('正在排{mode}队列。', { mode: t(queueModeName[activeQueue.mode]) })}</p>}
      {!arena && <DeckPicker account={account} deck={deck} setDeck={setDeck} disabled={!view || pending || !!activeQueue} />}
      {mode === 'casual' && <>
        <label className="queue-computer-option">
          <input type="checkbox" checked={queuedHere ? activeQueue.allowComputer === true : allowComputer}
            disabled={pending || !!activeQueue} onChange={event => setAllowComputer(event.currentTarget.checked)} />
          {t("允许匹配到人机对手")}
        </label>
        <p>{t('优先匹配玩家。等待 {seconds} 秒后，可匹配 AI。AI 的示例套牌和皮肤分别随机选择。', { seconds: casualComputerWaitMs / 1000 })} {t(computerGoldText)}</p>
      </>}
      <div className="online-actions">
        {queuedHere ? <button className="lobby-button quiet" disabled={pending} onClick={cancel}>{t("结束排队")}</button> :
          <button className="lobby-button accent" disabled={!view || pending || !arena && !deck || !!activeQueue}
            onClick={join}>{arena ? t('开始队列') : t('开始{mode}', { mode: t(queueModeName[mode]) })}</button>}
        <button className="lobby-button quiet" disabled={pending} onClick={openBuilder}>{t("构筑和图鉴")}</button>
      </div>
    </>}
    {arena && <p aria-live="polite">{t('玩家传统队列 · {count} 人', { count: view?.count ?? '…' })}</p>}
    {arena && <>
      <p>{startComputer ? t(computerGoldText) : t('传统人机尚未开放。')}</p>
      <div className="online-actions">
        <button className="lobby-button accent" disabled={!startComputer || pending || !!activeMatch || !!view?.ticket || !!activeQueue}
          onClick={startComputer}>{t("开始人机对战")}</button>
      </div>
    </>}
    <p role="alert" className="online-error">{t(error)}</p>
  </section>
}

function OnlineAi({ account, deck, setDeck, onMatch, onSessionLost, activeMatch, start, openBuilder, opponent, setOpponent, turnOrder, setTurnOrder }: WaitingAreaProps & {
  start: (deckId: string, opponentId: string, turnOrder: TrainingTurnOrder) => Promise<MatchQueueView>
  openBuilder: () => void; opponent: string; setOpponent: (id: string) => void
  turnOrder: TrainingTurnOrder; setTurnOrder: (order: TrainingTurnOrder) => void
}) {
  const choices = legalExampleDecks.filter(item => !restricted(item))
  const activeOpponent = choices.some(item => item.id === opponent) ? opponent : choices[0]?.id ?? ''
  const { view, error: statusError, refresh } = useWaitingArea<MatchQueueView>('ai-status', onSessionLost)
  const { confirm } = useGameConfirm()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  return <section className="lobby-panel online-card">
    <h1>{t("训练模式")}</h1>
    {!view?.ticket && <><DeckPicker account={account} deck={deck} setDeck={setDeck} disabled={pending} />
      <DeckSelect label={t("对手示例套牌")} value={activeOpponent} disabled={pending} groups={[{ decks: choices }]} choose={setOpponent}
        skinOf={item => allowedSkin(registeredPlayerSkin(item.skin, publishedPlayerSkins), publishedRestrictions.skins, defaultPlayerSkin)} />
      <label>{t("先后手")}<select value={turnOrder} disabled={pending} onChange={event => setTurnOrder(event.currentTarget.value === 'second' ? 'second' : 'first')}>
        <option value="first">{t("固定先手")}</option><option value="second">{t("固定后手")}</option>
      </select></label></>}
    <p>{t("与指定示例套牌不限时练习，金币和胜点均为 0。")}</p>
    <div className="online-actions">
      {view?.ticket ? <>
        <button className="lobby-button quiet" disabled={pending} onClick={async () => {
          if (!await confirm({ title: '结束训练？', description: '本局将关闭，不计入战绩。', confirmLabel: '结束训练' })) return
          setPending(true)
          setError('')
          try {
            await rpc('online', { command: 'leave-ai', ticket: view.ticket })
            await refresh({ command: 'ai-status' })
          } catch (failure) {
            if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
            else setError(message(failure))
          } finally { setPending(false) }
        }}>{t("结束训练")}</button>
      </> : <button className="lobby-button accent" disabled={pending || !!activeMatch || !view || !activeOpponent || !deck} onClick={async () => {
        setPending(true)
        setError('')
        try { const result = await start(deck, activeOpponent, turnOrder); if (result.ticket) onMatch(result.ticket) }
        catch (failure) { setError(message(failure)) }
        finally { setPending(false) }
      }}>{t("开始训练模式")}</button>}
      <button className="lobby-button quiet" disabled={pending} onClick={openBuilder}>{t("构筑和图鉴")}</button>
    </div>
    <p role="alert" className="online-error">{t(error || statusError)}</p>
  </section>
}

function OnlineChallenges({ account, deck, setDeck, onMatch, onSessionLost, activeMatch, returnLevel }:
  Omit<WaitingAreaProps, 'onMatch'> & { onMatch: (ticket: RoomTicket, intro?: MatchIntroData) => void; returnLevel?: string }) {
  const [map, setMap] = useState<ChallengeMapView>()
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const fail = useCallback((failure: unknown) => {
    if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
    else setError(message(failure))
  }, [onSessionLost])
  useEffect(() => {
    let cancelled = false
    void rpc<ChallengeMapView>('online', { command: 'challenges' }).then(map => { if (!cancelled) setMap(map) },
      failure => { if (!cancelled) fail(failure) })
    return () => { cancelled = true }
  }, [fail])
  if (!map) return <section className="lobby-panel online-card"><h1>{t("挑战")}</h1>
    <p role="status">{error || t('正在读取挑战关卡…')}</p></section>
  return <ChallengeBrowser map={map} returnLevel={returnLevel} error={error || (activeMatch ? '已有进行中的对局。' : '')}
    busy={starting || !!activeMatch} deckPicker={<DeckPicker pageSize={4} account={account} deck={deck} setDeck={setDeck} disabled={starting} />}
    start={id => {
      const level = map.levels.find(item => item.id === id)
      if (!level) return
      if (level.kind === 'duel' && !deck) { setError('请选择一套可用于对战的套牌。'); return }
      setStarting(true)
      setError('')
      void rpc<MatchQueueView>('online', { command: 'start-challenge', id, ...(level.kind === 'duel' && { deckId: deck }) })
        .then(result => { if (result.ticket) onMatch(result.ticket, result.matchIntro) }, fail).finally(() => setStarting(false))
    }} />
}

function plazaSeatName(player: PlazaTable['seats'][PlayerId], registry: PlayerSkinRegistry) {
  return player?.ai ? displayAiPlayerName(player.name, player.skin ?? defaultPlayerSkin, registry) : player?.name
}

function OnlineWager({ table, balance, pending, place, watch, initialSide, blocked }: {
  table: PlazaTable; balance: number; pending: boolean
  place: (side: PlayerId, amount: number) => Promise<boolean>; watch: () => void; initialSide?: PlayerId; blocked: boolean
}) {
  const { registry } = usePlayerSkinRegistry()
  const match = table.match!
  const [side, setSide] = useState<PlayerId>(initialSide ?? 'p1')
  const [amount, setAmount] = useState('')
  const max = Math.floor(balance)
  const teamSides = { p1: ['p1', 'p3'], p2: ['p2', 'p4'] } as const
  const sideName = (side: 'p1' | 'p2') => table.team ? t('{team} 队', { team: side === 'p1' ? 'A' : 'B' })
    : plazaSeatName(table.seats[side], registry)
  const aiOnly = (table.team ? [...teamSides.p1, ...teamSides.p2] : ['p1', 'p2'] as const).every(id => table.seats[id]?.ai)
  const tipPercent = aiOnly ? 0 : match.tipPercent ?? publishedMatchRewards.plazaTipPercent
  return <div className="online-wager">
    <p>{match.open ? match.secondsToClose !== undefined ? t('下注剩余 {seconds} 秒', { seconds: match.secondsToClose })
      : t('下注开放 · 第四次回合结束后收盘') : t('已收盘')}</p>
    <div className="wager-rules"><p>{t('单边下注押中返还本金并额外获得 {percent}%。押错扣除本金，平局原额退款。', { percent: plazaSoloBonusPercent })}</p>
    <p>{tipPercent > 0 ? t(table.team ? '两队都有下注时，胜队的真人牌手平分输方下注池的 {percent}% 小费，其余由押中的人平分。'
      : '两边都有下注时，获胜的真人牌手从输方下注池获得 {percent}% 小费，其余由押中的人平分。', { percent: tipPercent })
      : aiOnly ? t('两边都有下注时，押中的人平分输方下注池。此桌免小费。') : t('两边都有下注时，押中的人平分输方下注池。')}</p></div>
    {table.team && <dl className="plaza-wager-teams">{(['p1', 'p2'] as const).map(seat => <div key={seat}>
      <dt>{sideName(seat)}</dt><dd>{teamSides[seat].map(id => plazaSeatName(table.seats[id], registry) ?? t('空位')).join(' / ')}</dd>
    </div>)}</dl>}
    {match.own && <p>{t('已为 {player} 下注 {count} 金币', { player: sideName(match.own.side), count: match.own.amount })}</p>}
    {match.open && <form aria-label={plazaTableName(table) + t('下注')} onSubmit={event => {
        event.preventDefault()
        if (Number(amount) >= 1 && Number(amount) <= max) {
          void place(match.own?.side ?? side, Number(amount)).then(placed => { if (placed) setAmount('') })
        }
      }}>
        <small>{t("当前余额")} <strong className="coin-balance">{Math.round(balance)} {t("金币")}</strong></small>
        <label>{t(table.team ? '支持队伍' : '支持牌手')}<select value={match.own?.side ?? side} disabled={pending || !!match.own} onChange={event => setSide(event.target.value === 'p2' ? 'p2' : 'p1')}>
          {onlineSeats.map(([seat]) => <option key={seat} value={seat}>{t('{player} · 已下注 {count}', { player: sideName(seat), count: match.totals[seat] })}</option>)}
        </select></label>
        <label>{t("下注金额")}<input type="number" min="1" max={max} step="1" value={amount} disabled={pending}
          onChange={event => setAmount(event.target.value === '' ? '' : String(Math.min(max, Math.max(0, Math.floor(Number(event.target.value))))))} /></label>
        <button className="lobby-button accent" disabled={pending || !Number(amount) || Number(amount) > max}>{match.own ? t('追加下注') : t('确认下注')}</button>
      </form>}
    <button className="lobby-button quiet" disabled={blocked || pending || match.open && !match.own} onClick={watch}>
      {match.open && !match.own ? t('下注后观战') : t(table.team ? '观战' : '走到桌边观战')}
    </button>
  </div>
}

function PlazaPortalLink({ mode, href, close }: {
  mode: QueueMode; href: string; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  const label = t(queueModeName[mode])
  return <dialog ref={dialog} className="lobby-panel plaza-portal-dialog" aria-labelledby="plaza-portal-title"
    onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <h2 id="plaza-portal-title">{t("联机")}{label}{t("准备")}</h2>
    <div className="plaza-portal-actions">
      <button type="button" className="lobby-button quiet" onClick={close} autoFocus>{t("取消")}</button>
      <a href={href} target="_blank" rel="noopener" className="lobby-button accent" onClick={() => requestAnimationFrame(close)}>{t('选择对战人数')}</a>
    </div>
  </dialog>
}

export type PlazaTableFocus = { id: number; match?: { room: string; seat: PlayerId; friend?: WatchedFriend } }
export type PlazaGameFocus = { table: number }
type LocalPlazaWalk = { actorId: string; point: PlazaPoint; confirmed?: { motion: PlazaMotion; arriveAt: number } }

const samePlazaPoint = (a: PlazaPoint, b: PlazaPoint) => a.x === b.x && a.y === b.y

export function WalkablePlaza({ balance, examples, allowedDecks: allDecks, deck: preferredDeck, deckPicker, onMatch, onSessionLost, activeMatch, onWatch, focusTable,
  onBalanceChange, openMode, modeHref, leave, requestRoom = roomRpc, activityOpen = currentActivity.open, gameFocus, headerControls, openProfile, onTeam }: {
  balance: number; examples: readonly SavedDeck[]; allowedDecks: readonly SavedDeck[]; deck: string; deckPicker: (disabled: boolean, team: boolean, selected: string) => ReactNode;
  onMatch: (ticket: RoomTicket) => void; onSessionLost: () => void; activeMatch?: ActiveOnlineMatch;
  onWatch: (room: string) => void; onBalanceChange: () => void; openMode?: (mode: QueueMode) => void; focusTable?: PlazaTableFocus;
  onTeam?: (room: string, spectating: boolean) => void
  modeHref?: (mode: QueueMode) => string; leave: () => void; requestRoom?: RoomTransport;
  activityOpen?: boolean;
  gameFocus?: PlazaGameFocus;
  headerControls?: ReactNode;
  openProfile?: (actorId: string) => void
}) {
  useLanguage()
  const { registry } = usePlayerSkinRegistry()
  const { confirm } = useGameConfirm()
  const { view, pending, error, refresh } = useWaitingArea<PlazaView>('plaza', onSessionLost, requestRoom)
  const [localWalk, setLocalWalk] = useState<LocalPlazaWalk>()
  const self = view?.actors.find(actor => actor.id === view.self)
  const ownMotion = self?.seated ? undefined : self?.motion
  const inGameHall = self?.area === 'game-hall'
  const visibleTables = view?.tables.filter(table => !!table.game === inGameHall) ?? []
  const visibleActors = view?.actors.filter(actor => (actor.area === 'game-hall') === inGameHall) ?? []
  const confirmedMotion = localWalk?.confirmed?.motion
  const predictedWalk = localWalk && localWalk.actorId === view?.self && ownMotion &&
    (!confirmedMotion || ownMotion.start === confirmedMotion.start && ownMotion.end === confirmedMotion.end &&
      samePlazaPoint(ownMotion.from, confirmedMotion.from) && samePlazaPoint(ownMotion.to, confirmedMotion.to)) ? localWalk : undefined
  const walk = useCallback(async (request: Request, point: PlazaPoint) => {
    const prediction = view?.self && ownMotion ? { actorId: view.self, point } : undefined
    setLocalWalk(prediction)
    const next = await refresh(request)
    if (!prediction) return next
    const motion = next?.actors.find(actor => actor.id === next.self && !actor.seated)?.motion
    const confirmed = next?.self === prediction.actorId && motion && samePlazaPoint(motion.to, point)
      ? { motion, arriveAt: performance.now() + Math.max(0, motion.end - next.serverTime) } : undefined
    setLocalWalk(current => current !== prediction ? current : confirmed ? { ...prediction, confirmed } : undefined)
    return next
  }, [ownMotion, refresh, view?.self])
  const [inspected, setInspected] = useState<number>()
  const [gameTable, setGameTable] = useState<number>()
  const [reclaimGame, setReclaimGame] = useState(false)
  const [watchGame, setWatchGame] = useState(false)
  useEffect(() => {
    if (gameFocus) setGameTable(gameFocus.table)
  }, [gameFocus])
  const [follow, setFollow] = useState<string>()
  const [watchIntent, setWatchIntent] = useState<string>()
  const [guestDeck, setGuestDeck] = useState('')
  const [portal, setPortal] = useState<{ mode: QueueMode | PlazaArea | 'exit'; point: PlazaPoint; arrived: boolean }>()
  const [tableApproach, setTableApproach] = useState<{ id: number; name: string; point: PlazaPoint; actor?: string; room?: string }>()
  const handledFocus = useRef<PlazaTableFocus>(undefined)
  const ticket = view?.own?.ticket
  const [table, own] = [view?.tables.find(item => item.id === view.own?.table), view?.own]
  const walkingToSeat = !!(table && own && table.seats[own.seat]?.arriving)
  const inspectedTable = visibleTables.find(item => item.id === inspected)
  const shownBattleTable = inGameHall ? undefined : table
  const item = tableApproach ? undefined : shownBattleTable?.playing ? inspectedTable ?? shownBattleTable : shownBattleTable ?? inspectedTable
  const neighbor = own && table?.seats[own.seat === 'p1' ? 'p2' : 'p1']
  const allowedDecks = allDecks.filter(d => shownIn(d, !!table?.team))
  const deck = allowedDecks.find(d => d.id === preferredDeck)?.id ?? allowedDecks[0]?.id ?? ''
  const ownMode = table?.mode ?? 'classic'
  const usesTableDeck = ownMode !== 'classic'
  useEffect(() => {
    if (view?.returnedToTable !== undefined) {
      setInspected(view.returnedToTable)
      setFollow(undefined)
      setWatchIntent(undefined)
    }
  }, [view?.returnedToTable])
  useEffect(() => {
    if (tableApproach?.actor && tableApproach.actor !== view?.self) setTableApproach(undefined)
  }, [tableApproach, view?.self])
  const visibleMatch = item?.match
  const readyToWatch = view?.watchApproach?.ready ? view.watchApproach.room : undefined
  const seated = !!own && !table?.playing
  const controllingClone = view?.actors.some(actor => actor.id === view.self && actor.clone)
  const lockedToGame = view?.ownGameTable !== undefined && !controllingClone
  useEffect(() => {
    if (!follow || pending || seated || !item || !visibleMatch || follow !== visibleMatch.room ||
        visibleMatch.open && !visibleMatch.own || activeMatch?.ticket.room === visibleMatch.room) return
    setFollow(undefined)
    setWatchIntent(visibleMatch.room)
    void walk({ command: 'plaza-approach-watch', room: visibleMatch.room }, plazaTableApproach(item)).then(next => {
      if (!next) setWatchIntent(undefined)
    })
  }, [follow, pending, seated, visibleMatch, activeMatch?.ticket.room, item, walk])
  useEffect(() => {
    if (!watchIntent || watchIntent !== readyToWatch || pending) return
    setWatchIntent(undefined)
    onWatch(watchIntent)
  }, [watchIntent, readyToWatch, pending, onWatch])
  useEffect(() => { setGuestDeck('') }, [neighbor?.guestId])
  const readyToStart = !!(table && own && !table.playing && table.seats[own.seat]?.ready)
  const awaitingMatch = useRef(false)
  useEffect(() => {
    if (readyToStart) awaitingMatch.current = true
    if (table?.teamRoom && own && awaitingMatch.current) {
      awaitingMatch.current = false
      onTeam?.(table.teamRoom, false)
    }
    if (ticket && awaitingMatch.current) {
      awaitingMatch.current = false
      onMatch(ticket)
    }
  }, [readyToStart, ticket, onMatch, onTeam, own, table?.teamRoom])
  const seatState = (seat: PlazaTable['seats'][PlayerId]) =>
    seat?.arriving ? seat.spontaneous ? '主动走来' : '正在走来'
      : seat?.waitingForPlayer ? '等待对手' : seat?.ready ? '已准备' : seat ? '选牌中' : '空座'
  const guests = visibleActors.filter(actor => actor.available)
  const moveToTable = useCallback((target: PlazaTable, room?: string) => {
    setPortal(undefined)
    setFollow(undefined)
    setWatchIntent(undefined)
    if (target.id === own?.table) {
      setTableApproach(undefined)
      setInspected(target.id)
      return
    }
    const destination = { id: target.id, name: plazaTableName(target), point: plazaTableApproach(target), room }
    setInspected(undefined)
    setTableApproach(destination)
    void walk({ command: 'plaza-approach-table', table: target.id }, destination.point).then(next => {
      setTableApproach(current => current !== destination ? current : next ? { ...destination, actor: next.self } : undefined)
    })
  }, [own?.table, walk])
  useEffect(() => {
    if (pending || !view?.self || !focusTable || focusTable === handledFocus.current) return
    const target = view.tables.find(item => item.id === focusTable.id)
    if (!target) return
    handledFocus.current = focusTable
    moveToTable(target, focusTable.match?.room)
  }, [focusTable, moveToTable, pending, view])
  function moveToPortal(mode: QueueMode | PlazaArea | 'exit', point: PlazaPoint) {
    const destination = { mode, point, arrived: false }
    setInspected(undefined)
    setTableApproach(undefined)
    setFollow(undefined)
    setWatchIntent(undefined)
    setPortal(destination)
    void walk({ command: 'plaza-move', point }, point).then(next => {
      if (!next) setPortal(current => current?.point === point ? undefined : current)
    })
  }
  const arrivedAt = useCallback((point: PlazaPoint) => {
    if (tableApproach && point.x === tableApproach.point.x && point.y === tableApproach.point.y) {
      setInspected(tableApproach.id)
      setFollow(tableApproach.room)
      setTableApproach(undefined)
    }
    setPortal(current => current && !current.arrived && Math.hypot(current.point.x - point.x, current.point.y - point.y) < .025
      ? { ...current, arrived: true } : current)
  }, [tableApproach])
  useEffect(() => {
    if (!predictedWalk?.confirmed) return
    const timer = window.setTimeout(() => arrivedAt(predictedWalk.point), Math.max(0, predictedWalk.confirmed.arriveAt - performance.now()))
    return () => window.clearTimeout(timer)
  }, [arrivedAt, predictedWalk])
  useEffect(() => {
    if (!portal?.arrived) return
    if (portal.mode === 'square' || portal.mode === 'game-hall') {
      setPortal(undefined)
      setLocalWalk(undefined)
      void refresh({ command: 'plaza-area', area: portal.mode })
    } else if (portal.mode === 'exit') {
      setPortal(undefined)
      leave()
    } else if (!own && openMode) {
      setPortal(undefined)
      openMode(portal.mode)
    }
  }, [portal, own, openMode, leave, refresh])
  const profileAction = (actorId?: string) => openProfile && actorId && actorId !== view?.self && actorId !== view?.selfActor
    ? () => openProfile(actorId) : undefined
  const hallGate = inGameHall ? 'square' : 'game-hall'
  const hallGateLabel = t(inGameHall ? '返回广场' : '前往游戏厅')
  return <section aria-label={t(inGameHall ? '游戏厅' : '广场')} className="online-walkable-plaza"
    data-plaza-area={inGameHall ? 'game-hall' : 'square'}>
    {!view && !error && <p role="status">{t("正在进入广场…")}</p>}
    {view && <div className="plaza-map-layout">
      <div className="plaza-map-board">
        <header className="plaza-map-heading"><h1>{t(inGameHall ? '游戏厅' : '广场')}</h1>
          <div className="plaza-population">{view.onlinePlayers !== undefined &&
            <span>{t('全服在线 {count} 人', { count: view.onlinePlayers })}</span>}
            <span>{inGameHall ? t('游戏厅 {count} 人', { count: visibleActors.filter(actor => !actor.ai).length })
              : t('广场 {count} 人', { count: view.plazaPlayers ?? view.actors.filter(actor => !actor.ai && !actor.clone).length })}</span>
          </div>
        </header>
        <PlazaMap key={hallGate} tableCount={visibleTables.length} move={lockedToGame || own && !controllingClone ? undefined : point => {
          if (!pending) {
            if (!inGameHall && Math.abs(point.x - plazaExit.x) < .07 && point.y >= plazaExit.y) {
              moveToPortal('exit', plazaExit)
              return
            }
            setPortal(undefined)
            setTableApproach(undefined)
            setInspected(undefined)
            setFollow(undefined)
            setWatchIntent(undefined)
            void walk({ command: 'plaza-move', point }, point)
          }
        }}>
          {!inGameHall && plazaEntrances.map(mode => <button key={mode} type="button" className="plaza-entrance"
            disabled={pending || !view.self || !!own || lockedToGame || !!activeMatch || mode === 'activity' && !activityOpen}
            aria-pressed={portal?.mode === mode}
            style={plazaPlacement((view.entrances ?? defaultPlazaEntrances)[mode])}
            onClick={event => {
              const approach = approachPlazaPortal(event.currentTarget)
              if (approach) moveToPortal(mode, approach)
            }}>
            <PlazaPortalFace mode={mode} /></button>)}
          <PlazaEdgeExit edge={inGameHall ? 'left' : 'right'} label={hallGateLabel}
            disabled={pending || !view.self || lockedToGame || !!own && !controllingClone}
            aria-pressed={portal?.mode === hallGate} onClick={event => {
              const approach = approachPlazaPortal(event.currentTarget)
              if (approach) moveToPortal(hallGate, approach)
            }} />
          {visibleTables.map(item => <Fragment key={item.id}><div className="plaza-world-table" style={plazaPlacement(item)}>
            <button type="button" className="plaza-table-marker" data-playing={item.playing}
              title={displayTableName(plazaTableName(item))}
              disabled={pending || !view.self || lockedToGame || seated && item.id !== own?.table}
              aria-pressed={(tableApproach?.id ?? inspected ?? own?.table) === item.id} onClick={() => moveToTable(item)}>
              <PlazaTableFace table={item} status={item.locked ? t('未开放') : item.playing ? t('对局中') :
                item.game ? (item.gamePlayers ?? 0) + '/' + (item.gameCapacity ?? plazaGameCapacity(item.game)) : Object.keys(item.seats).length + (item.team ? '/4' : '/2')}
                availability={item.game || item.locked ? undefined : item.playing ? 'watch' : Object.values(item.seats).some(Boolean) ? 'wait' : 'empty'}
                occupied={item.game ? item.gameSeats?.map(Boolean) : visibleTableSeats(item).map(([seat]) => !!item.seats[seat])} />
            </button>
          </div>
            {visibleTableSeats(item).map(([seat]) => {
              const player = item.seats[seat]
              if (!player || player.arriving) return null
              const name = plazaSeatName(player, registry)
              return <div key={seat} className="plaza-table-occupant" data-battle-seat={seat} style={plazaPlacement(plazaSeatPosition(item, seat))} title={name}>
                <PlayerProfileAvatar skin={player.skin ?? defaultPlayerSkin} name={name ?? player.name} open={profileAction(player.actorId)}
                  frame={view.actors.find(actor => actor.id === player.actorId)?.cosmetics?.frame} />
              </div>
            })}
            {item.gameSeats?.map((player, seat) => player && !player.arriving && <div key={seat} className="plaza-table-occupant"
              style={plazaPlacement(plazaGameSeatPosition(item, seat))} title={player.name}>
              <PlayerProfileAvatar skin={player.skin || defaultPlayerSkin} name={player.name} open={profileAction(player.actorId)}
                frame={view.actors.find(actor => actor.id === player.actorId)?.cosmetics?.frame} />
            </div>)}
          </Fragment>)}
          {visibleActors.filter(actor => !actor.seated).map(actor => <PlazaPawn
            key={actor.id}
            actor={actor} self={view.self === actor.id} serverTime={view.serverTime}
            openProfile={actor.ai ? undefined : profileAction(actor.id)}
            localDestination={predictedWalk?.actorId === actor.id ? predictedWalk.point : undefined}
            onArrival={view.self === actor.id && !predictedWalk ? arrivedAt : undefined} />)}
          {!inGameHall && <button type="button" className="plaza-map-exit" onClick={() => moveToPortal('exit', plazaExit)}
            disabled={pending || !view.self || lockedToGame || !!own && !table?.playing} aria-label={t("走向广场出口")}
            title={own && !table?.playing ? t('请先从牌桌起立') : undefined}>
            <span aria-hidden="true">↓</span> {t("离开广场")}
          </button>}
        </PlazaMap>
        {portal && !portal.arrived && <p className="plaza-walking-status" role="status">
          {t('正在走向{destination}…', { destination: portal.mode === 'exit' ? t('广场出口')
            : portal.mode === 'square' || portal.mode === 'game-hall' ? t(portal.mode === 'square' ? '广场' : '游戏厅')
              : t('{mode}传送门', { mode: t(queueModeName[portal.mode]) }) })}
        </p>}
        {tableApproach && <p className="plaza-walking-status" role="status">{t('正在走向{destination}…', { destination: displayTableName(tableApproach.name) })}</p>}
        {watchIntent && <p className="plaza-walking-status" role="status">{t("正在走向牌桌…")}</p>}
      </div>
      {portal?.arrived && portal.mode !== 'exit' && portal.mode !== 'square' && portal.mode !== 'game-hall' && !own && modeHref &&
        <PlazaPortalLink mode={portal.mode} href={modeHref(portal.mode)} close={() => setPortal(undefined)} />}
      {gameTable === undefined && (item?.game ? <section key={item.id} className="lobby-panel plaza-table-panel">
        <header className="plaza-panel-heading"><h2>{displayTableName(plazaTableName(item))}</h2>
          <button type="button" className="lobby-button quiet" aria-label={t('关闭牌桌详情')} onClick={() => setInspected(undefined)}>×</button>
        </header>
        <p>{t(plazaTableGameNames[item.game])} · {item.gamePlayers ?? 0}/{item.gameCapacity ?? plazaGameCapacity(item.game)}</p>
        <div className="online-actions">
        <button type="button" className="lobby-button accent" disabled={pending || !view.self || !!own || !!activeMatch ||
          view.ownGameTable !== item.id && (view.ownGameTable !== undefined || !item.canRejoinGame && (item.playing ||
            item.gamePlayers === (item.gameCapacity ?? plazaGameCapacity(item.game))))}
          onClick={() => { setReclaimGame(!!item.canRejoinGame); setGameTable(item.id) }}>
          {t(item.canRejoinGame ? '回到对局' : view.ownGameTable === item.id ? '回到游戏桌' : item.playing ? '对局中' : '入座')}
        </button>
        {item.playing && view.ownGameTable !== item.id && <button type="button" className="lobby-button quiet" disabled={pending || !view.self}
          onClick={() => { setWatchGame(true); setGameTable(item.id) }}>{t('观战')}</button>}
        </div>
      </section> : table && own && item?.id === table.id ? walkingToSeat ? <section className="lobby-panel online-card plaza-table-panel">
        <header className="plaza-panel-heading">
          <p role="status">{t('正在走向{destination}…', { destination: displayTableName(plazaTableName(table)) })}</p>
          <button type="button" className="lobby-button quiet" disabled={pending} onClick={() => void refresh({ command: 'stand' })}>{t("取消入座")}</button>
        </header>
      </section> : <section className="lobby-panel online-card plaza-table-panel">
      <h1>{displayTableName(plazaTableName(table))} {t('· 对战准备')}</h1>
      <ul className="online-seats">{visibleTableSeats(table).map(([seat, label]) => <li key={seat}>
        <div className="plaza-seat-label"><small>{t(label)}</small><strong title={plazaSeatName(table.seats[seat], registry)}>
          {plazaSeatName(table.seats[seat], registry) ?? t('等待入座')}</strong></div>
        <strong>{seatState(table.seats[seat])}</strong>
      </li>)}</ul>
      {table.playing ? <p>{t("对局进行中。")} {table.teamRoom && onTeam &&
        <button className="lobby-button" onClick={() => onTeam(table.teamRoom!, false)}>{t('回到对局')}</button>}</p> : <>
        {!modeHref && !neighbor?.guestId && <p>{t('玩家对战金币。')} {ownMode === 'activity' ? t('有效对局 · {rewards} 金币。', { rewards: outcomeGoldText(publishedMatchRewards.plazaActivity) }) +
          ' ' + t('第 {round} 轮前主动投降不计入有效对局。', { round: publishedMatchRewards.surrenderRewardRound }) : tierGoldText(publishedMatchRewards[ownMode === 'arena' ? 'plazaArena' : 'plaza'])}</p>}
        {usesTableDeck ? <label>{t("出战套牌")}<select disabled>
          <option>{ownMode === 'arena' ? t('禁选环节临时构筑') : t('活动自动分配套牌')}</option>
        </select></label> : deckPicker(pending || !!table.seats[own.seat]?.ready, !!table.team, deck)}
        <div className="online-actions">
          {!table.team && !neighbor && <PlazaGuestPicker guests={guests} disabled={pending}
            invite={actorId => void refresh({ command: 'plaza-invite', actorId })} />}
          {neighbor?.guestId && (!neighbor.arriving || !neighbor.spontaneous) && <button className="lobby-button quiet" disabled={pending}
            onClick={() => void refresh({ command: 'plaza-cancel-invite' })}>{neighbor.arriving ? t('取消邀请') : t('请离人机')}</button>}
        {table.seats[own.seat]?.ready ?
          <button className="lobby-button" disabled={pending} onClick={() => { awaitingMatch.current = false; void refresh({ command: 'unprepare' }) }}>{t("取消准备")}</button> :
          <button className="lobby-button accent" disabled={pending || table.locked || !usesTableDeck && !deck}
            onClick={() => { awaitingMatch.current = true; void refresh({ command: 'prepare', ...(!usesTableDeck && { deckId: deck }) }) }}>{t("准备")}</button>}
          <button className="lobby-button quiet" disabled={pending} onClick={() => { awaitingMatch.current = false; void refresh({ command: 'stand' }) }}>{t("起立")}</button>
        </div>
        {neighbor?.guestId && (usesTableDeck ? <div className="plaza-guest-deck">
          <label>{t("人机套牌")}<select disabled><option>{t("由模式决定")}</option></select></label>
          <button type="button" className="lobby-button" disabled>{t("更换套牌")}</button>
        </div> : <div className="plaza-guest-deck">
          <DeckSelect label={t("人机套牌")} disabled={pending} value={guestDeck || neighbor.guestDeckId || ''}
            groups={battleDeckGroups(allowedDecks.filter(deck => !examples.includes(deck)), allowedDecks.filter(deck => examples.includes(deck)))}
            choose={setGuestDeck} />
          <button type="button" className="lobby-button" disabled={pending || balance < plazaGuestDeckPrice ||
            !guestDeck || guestDeck === neighbor.guestDeckId} onClick={async () => {
            const match = allowedDecks.find(item => item.id === guestDeck)
            if (!match || !await confirm({ title: '更换人机套牌？',
              description: t('花费 {gold} 金币临时换成「{deck}」。人机保留原头像，离桌后恢复默认套牌。',
                { gold: plazaGuestDeckPrice, deck: displayDeckName(match) }),
              confirmLabel: '确认更换' })) return
            const next = await refresh({ command: 'plaza-change-guest-deck', guestId: neighbor.guestId, deckId: match.id })
            if (next) { setGuestDeck(''); onBalanceChange() }
          }}>{t('更换套牌 · {count} 金币', { count: plazaGuestDeckPrice })}</button>
          {balance < plazaGuestDeckPrice && <small>{t("金币不足")}</small>}
        </div>)}
      </>}
    </section> : item ? <article key={item.id} className="lobby-panel plaza-table-panel" data-match={!!item.match} data-team={!!item.team}>
        <header className="plaza-panel-heading"><h2>{displayTableName(plazaTableName(item))}{item.playing ? ' · ' + t('对局中') : ''}</h2>
          <button type="button" className="lobby-button quiet" aria-label={t("关闭牌桌详情")} onClick={() => {
            setInspected(undefined); setFollow(undefined); setWatchIntent(undefined)
          }}>×</button>
        </header>
        <ul className="online-seats">{visibleTableSeats(item).map(([seat, label]) => <li key={seat}>
          <div className="plaza-seat-label"><small>{t(label)}</small>{item.seats[seat] && <strong title={plazaSeatName(item.seats[seat], registry)}>
            {plazaSeatName(item.seats[seat], registry)}</strong>}</div>
          {item.seats[seat] ? item.match?.players ? <div className="plaza-seat-stats">
            <span>{t("生命")} {item.match.players[seat].hp}</span><span>{t("牌堆")} {item.match.players[seat].deck}</span>
          </div> : <span>{seatState(item.seats[seat])}</span> :
            item.locked ? <span>{t("活动未开放")}</span> : item.ai ? <span>{t("等待人机入座")}</span> : <button className="lobby-button quiet" disabled={pending || !view.self || !!own || !!activeMatch || item.playing}
              aria-label={plazaTableName(item) + ' ' + label + t('坐下')}
              onClick={() => void walk({ command: 'sit', table: item.id, seat }, plazaSeatPosition(item, seat))}>{t("坐下")}</button>}
        </li>)}</ul>
        {item.teamRoom && onTeam && (!item.match || own?.table === item.id) && <button className="lobby-button quiet" disabled={pending}
          onClick={() => onTeam(item.teamRoom!, own?.table !== item.id)}>{t(own?.table === item.id ? '回到对局' : '观战')}</button>}
        {item.match && (!item.team || own?.table !== item.id) && <><p>{item.match.players ? t('第 {round} 轮', { round: item.match.round }) : t('禁选中')}</p><OnlineWager key={item.match.room} table={item} balance={balance}
          initialSide={focusTable?.match?.room === item.match.room ? focusTable.match.seat : undefined}
          blocked={activeMatch?.ticket.room === item.match.room}
          pending={pending || watchIntent === item.match.room} watch={() => {
            if (item.teamRoom) onTeam?.(item.teamRoom, true)
            else setFollow(item.match!.room)
          }}
          place={async (side, amount) => {
            const next = await refresh({ command: 'bet', room: item.match!.room, side, amount })
            if (next) onBalanceChange()
            return !!next
          }} /></>}
    </article> : null)}
    {gameTable !== undefined && <PlazaGameTable key={gameTable} table={gameTable}
      tableName={displayTableName(plazaTableName({ id: gameTable, game: view.tables.find(table => table.id === gameTable)?.game }))} request={requestRoom}
      alreadySeated={!watchGame && view.ownGameTable === gameTable}
      guests={guests} reclaim={reclaimGame} spectator={watchGame} headerControls={headerControls}
      close={() => { setGameTable(undefined); setReclaimGame(false); setWatchGame(false); void refresh({ command: 'plaza' }) }}
      sessionLost={failure => { if (failure instanceof OnlineError && failure.status === 401) onSessionLost() }} />}
    </div>}
    {gameTable === undefined && view?.activeGame && <PlazaGameResumeDock game={view.activeGame}
      resume={() => setGameTable(view.activeGame!.table)} />}
    <p role="alert" className="online-error">{t(error)}</p>
  </section>
}

export function OnlineRoom({ ticket, speed, onExit, onSessionLost, onQueueAgain, onNextChallenge, onNextTutorial, requestRoom = roomRpc,
  local = false, logOpen = false, hiddenLogTypes = defaultHiddenLogTypes, returnToPlaza = false, headerControls, onCompensation, initialIntro }: {
  ticket: RoomTicket; speed: AnimationSpeed; onExit: (game?: GameState, tutorial?: TutorialStage, challenge?: boolean, closed?: boolean, mode?: OnlineMode, fromPlaza?: boolean, challengeId?: string, tutorialCleared?: boolean) => void; onSessionLost: () => void
  onQueueAgain?: (mode: QueueMode) => Promise<void>
  onNextChallenge?: (level: ChallengeInfo) => Promise<void>
  onNextTutorial?: (stage: TutorialStage) => Promise<void>
  onCompensation?: () => void
  requestRoom?: RoomTransport; local?: boolean; logOpen?: boolean; hiddenLogTypes?: Parameters<typeof Battle>[0]['hiddenLogTypes']
  returnToPlaza?: boolean
  headerControls?: ReactNode
  initialIntro?: MatchIntroData
}) {
  useLanguage()
  const { registry } = usePlayerSkinRegistry()
  const { confirm } = useGameConfirm()
  const [view, setView] = useState<RoomView>()
  const [dismissedDraftReward, setDismissedDraftReward] = useState<string>()
  const stevenAdvice = useStevenAdvice()
  const [display, setDisplay] = useState<{ frame: OnlineFrame; base?: GameState; release?: BattleRelease }>()
  const [sending, setSending] = useState(false)
  const [requeueing, setRequeueing] = useState(false)
  const [requeueError, setRequeueError] = useState('')
  const [nextChallenge, setNextChallenge] = useState<{ attempt: string; level: ChallengeInfo }>()
  const [error, setError] = useState('')
  const [actionFailure, setActionFailure] = useState<{ message: string }>()
  const current = useRef<{ revision: number; frame?: OnlineFrame }>({ revision: -1 })
  const painted = useRef(-1)
  const inFlight = useRef<{ command: string; abort: AbortController; promptComputer: boolean }>(undefined)
  const recovering = useRef(false)
  const bufferedFrame = useRef<RoomView>(undefined)
  const linkSample = useRef<{ rttMs: number; backlog: number }>(undefined)
  const nextLinkReport = useRef(0)
  const pollRoom = useRef<() => void>(undefined)
  const present = useRef(false)
  const entering = useRef<Promise<void> | undefined>(undefined)
  const leaving = useRef(false)
  const queued = useRef<{ revision: number; action: Action; release?: BattleRelease } | undefined>(undefined)
  const queuedDraft = useRef<ArenaMove | 'surrender' | undefined>(undefined)
  const busy = useRef(false)
  const mounted = useRef(false)
  const draftOpened = useRef(false)
  const exitRoom = useRef(onExit)
  exitRoom.current = onExit
  const compensationSettled = !!view?.incident?.compensation && view.incident.settled
  const clearedAttempt = view?.challengeId && !view.incident && display && clearedChallenge(display.frame.game)
    ? display.frame.game.id : undefined
  const challengeId = view?.challengeId
  const canAdvanceChallenge = !!onNextChallenge
  useEffect(() => {
    if (!canAdvanceChallenge || !challengeId || !clearedAttempt) return
    let active = true
    void requestRoom<ChallengeMapView>({ command: 'challenges' }).then(map => {
      const level = nextChallengeLevel(map.levels, challengeId)
      if (active && level) setNextChallenge({ attempt: clearedAttempt, level })
    }, failure => {
      if (!active) return
      if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
      else setError(message(failure))
    })
    return () => { active = false }
  }, [canAdvanceChallenge, challengeId, clearedAttempt, requestRoom, onSessionLost])
  const applyView = useCallback(({ frame, ...next }: RoomView, release?: BattleRelease) => {
    if (next.revision < current.current.revision) return
    setView(next)
    if (frame && frame.revision > current.current.revision) {
      const previous = current.current.frame
      current.current = { revision: frame.revision, frame }
      setDisplay({ frame, base: frame.steps.length ? previous?.game : undefined, release })
    }
  }, [])
  const playbackChange = useCallback((playing: boolean) => {
    const finished = busy.current && !playing
    busy.current = playing
    if (!playing && bufferedFrame.current) {
      const next = bufferedFrame.current
      bufferedFrame.current = undefined
      applyView(next)
    }
    if (finished) queueMicrotask(() => pollRoom.current?.())
  }, [applyView])
  useLayoutEffect(() => { painted.current = display?.frame.revision ?? -1 }, [display])
  useEffect(() => { if (compensationSettled) onCompensation?.() }, [compensationSettled, onCompensation])

  const sync = useCallback(async (command: 'present' | 'poll' | 'ready' | 'act' | 'reset-challenge' | 'arena-move',
    action?: Action, move?: ArenaMove, release?: BattleRelease, promptComputer = false) => {
    inFlight.current?.abort.abort()
    const flight = { command, abort: new AbortController(), promptComputer }
    inFlight.current = flight
    const revision = current.current.revision
    const actionId = command === 'act' ? newActionId() : undefined
    let catchUp = recovering.current && (command === 'act' || command === 'poll')
    const active = () => mounted.current && !leaving.current && inFlight.current === flight
    let started = 0
    const request = () => {
      started = performance.now()
      const report = command === 'poll' && started >= nextLinkReport.current ? linkSample.current : undefined
      if (report) nextLinkReport.current = started + 5000
      return requestRoom<RoomView>({ command, ticket, revision, action, move, actionId, ...(catchUp && { catchUp }),
        ...(promptComputer && { promptComputer: true }),
        ...(report && { linkSample: report }),
        ...(command === 'poll' && !busy.current && stevenAdvice && view?.computer && !view.tutorial && { coach: true }) }, flight.abort.signal)
    }
    try {
      let next: RoomView
      try { next = await request() }
      catch (failure) {
        if (!active()) return
        if (!actionId || !interrupted(failure)) throw failure
        recovering.current = catchUp = true
        setError(message(failure))
        await new Promise(resolve => window.setTimeout(resolve, 300))
        if (!active()) return
        next = await request()
      }
      if (!active() || next.revision < current.current.revision) return
      if (next.handledMs !== undefined) linkSample.current = {
        rttMs: Math.max(0, performance.now() - started - next.handledMs),
        backlog: busy.current ? Math.max(0, next.revision - revision) : 0,
      }
      if (command === 'present') present.current = true
      if (next.draft) draftOpened.current = true
      if (command === 'poll' && busy.current && next.frame && !catchUp) bufferedFrame.current = next
      else {
        bufferedFrame.current = undefined
        applyView(next, command === 'act' && !catchUp && next.frame?.revision === revision + 1 ? release : undefined)
      }
      if (actionId && catchUp && next.acceptedAction !== actionId && !next.disconnect && next.frame?.game.phase !== 'ended') {
        setActionFailure({ message: '操作未确认，请核对当前局面。' })
      }
      if (catchUp && (!actionId || !next.disconnect)) recovering.current = false
      if (command === 'present' || command === 'reset-challenge' || command === 'arena-move' || action || catchUp) setError('')
      else if (command === 'poll') setError(previous => previous.startsWith('联机服务器') ? '' : previous)
    } catch (failure) {
      if (!active()) return
      if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
      else if (draftOpened.current && !current.current.frame && message(failure) === '房间不存在或凭证已失效。') {
        exitRoom.current(undefined, undefined, undefined, true, 'arena')
      }
      else if (interrupted(failure)) { recovering.current = true; setError(message(failure)) }
      else if (action && command === 'act' && current.current.frame) setActionFailure({ message: message(failure) })
      else setError(message(failure))
    } finally {
      if (inFlight.current === flight) {
        inFlight.current = undefined
        if (mounted.current && (action || command === 'reset-challenge' || command === 'arena-move')) setSending(false)
      }
    }
  }, [ticket, onSessionLost, requestRoom, stevenAdvice, view?.computer, view?.tutorial, applyView])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; inFlight.current?.abort.abort(); inFlight.current = undefined }
  }, [])

  useEffect(() => {
    function poll() {
      const { frame, revision } = current.current
      if (leaving.current || inFlight.current || view?.draftResult && !view.settlingDraft || painted.current !== revision) return
      if (busy.current) {
        if (!bufferedFrame.current && present.current) void sync('poll')
        return
      }
      if (!present.current) { entering.current = sync('present'); return }
      const nextDraft = queuedDraft.current
      if (nextDraft) {
        queuedDraft.current = undefined
        if (nextDraft === 'surrender') void sync('act', { type: 'SURRENDER', playerId: ticket.seat })
        else void sync('arena-move', undefined, nextDraft)
        return
      }
      const nextAction = queued.current
      if (nextAction && view?.revision === revision) {
        queued.current = undefined
        const stillOpening = !!frame?.game.opening &&
          (nextAction.action.type === 'REDRAW_OPENING' || nextAction.action.type === 'KEEP_OPENING')
        if (nextAction.revision !== revision && nextAction.action.type !== 'SURRENDER' &&
            nextAction.action.type !== 'SET_CIPHER_PROMPT' && !stillOpening) {
          setSending(false)
          setActionFailure({ message: '对局已更新，请确认场面后重新操作。' })
        } else void sync('act', nextAction.action.type === 'SURRENDER'
          ? { ...nextAction.action, playerId: controlledSide(frame?.game, ticket.seat) } : nextAction.action,
        undefined, nextAction.release)
        return
      }
      const ready = !view?.disconnect && view?.waitingForPlayback && view.revision === revision && frame &&
        (view.computer || frame.decision === controlledSide(frame.game, ticket.seat)) && (!document.hidden || !!frame.game.opening)
      void sync(ready ? 'ready' : 'poll')
    }
    pollRoom.current = poll
    const timer = window.setInterval(poll, 400)
    return () => { pollRoom.current = undefined; window.clearInterval(timer) }
  }, [sync, ticket.seat, view])

  function send(action: Action, release?: BattleRelease) {
    if (leaving.current || queued.current || sending || !display || !view || display.frame.game.phase === 'ended') return false
    const synchronized = !busy.current && view.revision === display.frame.revision
    if (action.type !== 'SURRENDER' && (!synchronized || view.waitingForPlayback || view.disconnect ||
        (action.type !== 'SET_CIPHER_PROMPT' && display.frame.decision !== controlledSide(display.frame.game, ticket.seat)))) return false
    setError('')
    setSending(true)
    if (inFlight.current && inFlight.current.command !== 'poll' || !synchronized) queued.current = { revision: display.frame.revision, action, release }
    else void sync('act', action, undefined, release)
    return true
  }

  async function leave(game?: GameState) {
    if (leaving.current) return
    leaving.current = true
    let closed = !!view?.draftResult
    let fromPlaza = returnToPlaza || !!view?.returnToPlaza || view?.mode === 'plaza'
    if (view?.challenge && game?.phase === 'ended') {
      try { await requestRoom({ command: 'leave-challenge', ticket }) }
      catch (failure) {
        if (failure instanceof OnlineError && failure.status === 401) { onSessionLost(); return }
        if (mounted.current) { setError(message(failure)); leaving.current = false }
        return
      }
    } else if (game?.phase !== 'ended') {
      await entering.current
      if (!mounted.current) return
      try {
        const latest = await requestRoom<RoomView>({ command: 'away', ticket, revision: Number.MAX_SAFE_INTEGER })
        game = latest.frame?.game ?? game
        closed ||= !!latest.draftResult
        fromPlaza ||= !!latest.returnToPlaza || latest.mode === 'plaza'
      } catch (failure) {
        if (failure instanceof OnlineError && failure.status === 401) { onSessionLost(); return }
      }
    }
    if (mounted.current) onExit(game, view?.tutorialStage, view?.challenge, closed, view?.mode, fromPlaza, view?.challengeId, view?.tutorialCleared)
  }

  async function queueAgain(mode: QueueMode) {
    if (onQueueAgain) await continueMatch(() => onQueueAgain(mode))
  }

  async function continueMatch(start: () => Promise<void>) {
    if (leaving.current) return
    leaving.current = true
    setRequeueing(true)
    setRequeueError('')
    try { await start() }
    catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
      else if (mounted.current) {
        leaving.current = false
        setRequeueError(message(failure))
        setRequeueing(false)
      }
    }
  }

  const queueMode = view?.mode === 'casual' || view?.mode === 'ranked' ? view.mode : undefined
  const connectionNotice = view?.disconnect ? (view.disconnect.seats.includes(ticket.seat) ? '正在恢复连接' : '对手连接中断') +
    ' · 等待重连 ' + Math.max(0, Math.ceil((view.disconnect.deadline - view.disconnect.serverTime) / 1000)) + ' 秒'
    : recovering.current ? '正在恢复连接' : sending ? '正在确认操作…' : undefined
  function submitDraft(move: ArenaMove | 'surrender') {
    if (sending || queuedDraft.current || leaving.current || !mounted.current) return
    setSending(true)
    setError('')
    if (inFlight.current && inFlight.current.command !== 'poll') queuedDraft.current = move
    else if (move === 'surrender') void sync('act', { type: 'SURRENDER', playerId: ticket.seat })
    else void sync('arena-move', undefined, move)
  }

  const matchIntro = view ? view.matchIntro : initialIntro
  if (matchIntro) return <MatchIntro intro={matchIntro} error={error} />

  const nextLesson = view?.tutorialCleared ? nextTutorialStage(view.tutorialStage) : undefined
  if (display && view) return <Battle key={display.frame.game.id} catalog={battleCatalog} newMatch={() => display.frame.game}
    skins={view.skins} mode={local ? 'local' : 'network'} onExit={() => void leave(display.frame.game)} defaultLogOpen={logOpen}
    hiddenLogTypes={hiddenLogTypes} animationSpeed={speed} headerControls={headerControls}
    onPlayAgain={queueMode && display.frame.game.phase === 'ended' ? () => void queueAgain(queueMode) : undefined}
    playAgainPending={requeueing} playAgainError={requeueError}
    tutorial={view.tutorial} tutorialStage={view.tutorialStage} tutorialSaving={view.tutorialSaving}
    autoReturnToTutorial={view.tutorialStage === 1 && view.tutorialCleared}
    onNextTutorial={nextLesson ? view.tutorialStage === 1 ? () => void leave(display.frame.game)
      : onNextTutorial && (() => void continueMatch(() => onNextTutorial(nextLesson))) : undefined}
    onNextChallenge={onNextChallenge && nextChallenge && nextChallenge.attempt === clearedAttempt
      ? () => void continueMatch(() => onNextChallenge(nextChallenge.level)) : undefined}
    challenge={view.challenge} onResetChallenge={view.challenge ? () => {
      if (leaving.current || busy.current || queued.current || sending || view.revision !== display.frame.revision) return
      setSending(true)
      void sync('reset-challenge')
    } : undefined}
    online={{ ...display.frame, animationBase: display.base, release: display.release,
      seat: controlledSide(display.frame.game, ticket.seat), controllerSeat: ticket.seat, names: view.names, computer: view.computer,
      computerSeats: view.computerSeats, titles: view.titles, avatarFrames: view.avatarFrames,
      ...(view.computer && !local && { matchLabel: view.mode === 'casual' ? '匹配 · AI 对手'
        : view.mode === 'arena' ? '传统 · 人机' : view.mode === 'activity' ? '活动 · 人机'
          : view.mode === 'plaza' ? '广场 · AI 对手' : '训练模式' }),
      ratingResult: view.ratingResult, matchGold: view.matchGold, challengeReward: view.tutorialReward ?? display.frame.challengeReward,
      incident: view.incident, actionFailure, coachAdvice: view.coachAdvice,
      mutedCipherIds: view.mutedCipherIds,
      waiting: sending || !!view.disconnect || view.waitingForPlayback || view.revision !== display.frame.revision, running: view.deadline !== undefined,
      connectionNotice, returnToPlaza: returnToPlaza || view.returnToPlaza || view.mode === 'plaza',
      cipherSeconds: view.cipherRemainingMs === undefined ? undefined : Math.ceil(view.cipherRemainingMs / 1000),
      inspectionClock: view.inspectionClock,
      seconds: Math.ceil(view.remainingMs / 1000), error, send, onPlaybackChange: playbackChange,
      promptComputer: () => {
        if (!view.computer || busy.current || inFlight.current && (inFlight.current.command !== 'poll' || inFlight.current.promptComputer) ||
          queued.current || sending || view.disconnect ||
          view.waitingForPlayback || view.revision !== display.frame.revision) return
        void sync('poll', undefined, undefined, undefined, true)
      },
      downloadReplay: () => requestRoom<MatchReplay>({ command: 'replay', ticket }),
      fullReplayControls: !local && view.fullReplay && <FullReplayControls {...view.fullReplay}
        change={async approved => {
          const next = await requestRoom<RoomView>({ command: 'share-full-replay', ticket, approved })
          setView(previous => previous && { ...previous, fullReplay: next.fullReplay })
        }} create={() => requestRoom<MatchReplay>({ command: 'full-replay', ticket })} /> }} />

  const draftNames = view && {
    p1: displayBattlePlayerName(view.names.p1, view.skins.p1, registry, view.computerSeats?.includes('p1')),
    p2: displayBattlePlayerName(view.names.p2, view.skins.p2, registry, view.computerSeats?.includes('p2')),
  }
  return <main className="lobby online-shell">
    <header className="lobby-top"><span className="lobby-wordmark"><Spark /> {t("次元召唤")}</span>
      <div className="online-actions">
        {headerControls}
        {view && !view.draftResult && <button className="lobby-button quiet" onClick={() => void leave()}>
          {returnToPlaza || view.returnToPlaza || view.mode === 'plaza' ? t('返回广场') : t('返回大厅')}
        </button>}
        {view?.draft && <button type="button" className="lobby-button surrender-button" disabled={sending}
          onClick={async () => {
            if (await confirm({ title: '确认投降？', description: '投降会记录为本场传统对局失败。', confirmLabel: '投降' })) submitDraft('surrender')
          }}>{t("投降")}</button>}
      </div></header>
    {view?.draft && draftNames ? <>{connectionNotice && <p role="status">{connectionNotice}</p>}
      <ArenaDraftScreen draft={view.draft} seat={ticket.seat} names={draftNames} pending={sending || !!view.disconnect} move={submitDraft} />
      {error && <p role="alert" className="online-error">{t(error)}</p>}</> : view?.draftResult && draftNames ? <section className="lobby-panel online-card" aria-live="polite">
      <h1>{view.draftResult.winner === null ? t('平局') : view.draftResult.winner === ticket.seat ? t('胜利') : t('失败')}</h1>
      <p>{view.draftResult.forfeits.map(seat => draftNames[seat]).join('、')}
        {view.draftResult.reason === 'surrender' ? t('在禁选环节投降。') : t('在禁选环节断线超时。')}</p>
      {!!view.matchGold && dismissedDraftReward !== ticket.room && <RewardReveal reward={{ type: 'coins', amount: view.matchGold }}
        animate={speed !== 'off'} dismiss={() => setDismissedDraftReward(ticket.room)} />}
      <button type="button" className="lobby-button quiet" onClick={() => void leave()}>
        {returnToPlaza || view.returnToPlaza || view.mode === 'plaza' ? t('返回广场') : t('返回大厅')}</button>
    </section> : <section className="lobby-panel online-card">
      <h1>{t("正在同步对局")}</h1>
      <p role="alert" className="online-error">{t(error)}</p>
    </section>}
  </main>
}

const onlineMenu = [
  ['play', '开始游戏', '人机、匹配、排位、传统、活动和挑战', '◇'],
  ['plaza', '广场', '走动、入座、下注和观战', '▦'],
  ['decks', '构筑和图鉴', '编辑套牌、查看和交易卡牌', '▤'],
  ['lottery', '抽卡', '抽取牌手皮肤或卡牌', '✦'],
  ['backpack', '背包', '查看和使用道具', '▣'],
  ['replay', '回放', '打开已下载的录像文件', '▷'],
  ['settings', '设置', '调整游戏音量和动画速度', '⚙'],
] as const
const teamRequest = <T,>(body: TeamRequest, signal?: AbortSignal) => rpc<T>('online', body, signal)
const teamFriends = (signal?: AbortSignal) => rpc<OnlineFriend[]>('online', { command: 'friends' }, signal)
type OnlinePage = 'home' | 'play-format' | 'team' | typeof onlineMenu[number][0] | PlayMode
const observers = { p1: 'ai', p2: 'ai' } as const

const spectatorModeNames: Record<OnlineMode, string> = {
  ...queueModeName, plaza: '广场', ai: '训练模式', tutorial: '新手教学', challenge: '挑战',
}
const spectatorPlazaModeNames: Record<PlazaTableMode, string> = {
  classic: '广场经典', arena: '广场传统', activity: '广场活动',
}

type WatchedFriend = { username: string; name: string; plazaRoom?: string }

export function OnlineSpectator({ room, friend, speed, onExit, onSessionLost, onIdleStatus, requestRoom = roomRpc, local = false, logOpen = false, hiddenLogTypes = defaultHiddenLogTypes, resumeLocal, headerControls }: {
  room: string; friend?: WatchedFriend; speed: AnimationSpeed; onExit: (table?: number) => void; onSessionLost: () => void
  onIdleStatus?: (status: IdleSessionStatus) => void
  requestRoom?: RoomTransport; local?: boolean; logOpen?: boolean; hiddenLogTypes?: Parameters<typeof Battle>[0]['hiddenLogTypes']
  resumeLocal?: (ticket: RoomTicket) => void
  headerControls?: ReactNode
}) {
  const [display, setDisplay] = useState<{ frame: OnlineFrame; view: RoomView; base?: GameState }>()
  const [modeName, setModeName] = useState<string>()
  const [spectatorNames, setSpectatorNames] = useState<string[]>()
  const [error, setError] = useState('')
  const busy = useRef(false)
  const leaving = useRef(false)
  const returnFromClone = useRef<() => void>(undefined)
  const retryWatch = useRef<() => void>(undefined)
  const exitLabel = friend ? '停止追踪观战' : '返回广场'
  const [followingWait, setFollowingWait] = useState<Extract<FriendWatchView, { waiting: string }>['waiting']>()
  const [waitingForDraft, setWaitingForDraft] = useState(false)
  const [spectatorDraft, setSpectatorDraft] = useState<RoomView['spectatorDraft']>()
  const [matchIntro, setMatchIntro] = useState<MatchIntroData>()
  const [draftEnded, setDraftEnded] = useState(false)
  const [localMatch, setLocalMatch] = useState<ActiveOnlineMatch | null>(null)
  useEffect(() => {
    if (!resumeLocal) return
    let mounted = true
    const read = () => {
      void requestRoom<ActiveOnlineMatch | null>({ command: 'match-status' }).then(match => {
        if (mounted) setLocalMatch(match)
      }).catch(() => undefined)
    }
    read()
    const timer = window.setInterval(read, 750)
    return () => { mounted = false; window.clearInterval(timer) }
  }, [resumeLocal, requestRoom])
  useEffect(() => {
    const subscription = friend && newActionId()
    const watchKey = subscription ? { follow: subscription } : { room }
    let currentRoom = room
    let disposed = false
    let running = false
    let frame: OnlineFrame | undefined
    let watching = false
    let usingClone = false
    let endedDraft = false
    let recovering = false
    let nextFrame: RoomView | undefined
    let lastWatch = 0
    let waitingForFriend = false
    let refreshingAudience = false
    function updateAudience(names: string[] | undefined) {
      if (!names) return
      setSpectatorNames(previous => previous?.length === names.length && previous.every((name, index) => name === names[index]) ? previous : names)
    }
    function keepSession() {
      if (local || !watching || disposed || leaving.current || refreshingAudience || Date.now() - lastWatch < 2500) return
      refreshingAudience = true
      void rpc<Pick<RoomView, 'spectatorNames'>>('account', { command: 'watch-heartbeat', ...watchKey }).then(view => {
        if (!disposed && !leaving.current && Date.now() - lastWatch >= 2500) updateAudience(view.spectatorNames)
      }).catch(failure => {
        if (!disposed && !leaving.current && failure instanceof OnlineError && failure.status === 401) onSessionLost()
      }).finally(() => { refreshingAudience = false })
    }
    function showFrame(view: RoomView) {
      if (!view.frame) {
        if (view.inspectionClock && frame?.game.pendingChoice && frame.revision === view.revision) {
          setDisplay(current => current?.frame.revision === view.revision
            ? { ...current, view: { ...current.view, inspectionClock: view.inspectionClock } } : current)
        }
        return
      }
      setDisplay({ frame: view.frame, view, base: view.frame.steps.length && frame?.game.id === view.frame.game.id ? frame.game : undefined })
      frame = view.frame
    }
    async function poll() {
      if (disposed || running || leaving.current || (friend ? busy.current : endedDraft || !usingClone && frame?.game.phase === 'ended')) return
      if (friend && (waitingForFriend || endedDraft || frame?.game.phase === 'ended') && Date.now() - lastWatch < 2250) return
      if (nextFrame) {
        if (busy.current) return
        showFrame(nextFrame)
        nextFrame = undefined
        return
      }
      running = true
      try {
        const options = { room: currentRoom, revision: frame?.revision ?? -1, ...(recovering && { catchUp: true }) }
        const response = friend
          ? await requestRoom<FriendWatchView>({ command: 'friend-follow', friend: friend.username, follow: subscription, ...options })
          : { room: currentRoom, view: await requestRoom<RoomView>({ command: 'watch', ...options }) }
        if (disposed || leaving.current) {
          if (friend && !local) void rpc('account', { command: 'watch-end', ...watchKey }).catch(() => undefined)
          return
        }
        const catchUp = recovering
        recovering = false
        setError('')
        watching = true
        lastWatch = Date.now()
        if ('waiting' in response) {
          waitingForFriend = true
          setFollowingWait(response.waiting)
          setMatchIntro(undefined)
          setWaitingForDraft(false)
          setSpectatorDraft(undefined)
          setSpectatorNames(undefined)
          if (frame?.game.phase !== 'ended') {
            frame = undefined
            setDisplay(undefined)
          }
          return
        }
        waitingForFriend = false
        const { room: nextRoom, view } = response
        setFollowingWait(undefined)
        if (nextRoom !== currentRoom) {
          currentRoom = nextRoom
          frame = undefined
          setDisplay(undefined)
          setSpectatorNames(undefined)
          setWaitingForDraft(false)
          setDraftEnded(false)
          endedDraft = false
        }
        updateAudience(view.spectatorNames)
        if (view.mode) setModeName(view.mode === 'plaza' && view.plazaMode
          ? spectatorPlazaModeNames[view.plazaMode] : spectatorModeNames[view.mode])
        usingClone = !!view.spectatorClone
        if (view.spectatorClone?.returned) { returnFromClone.current?.(); return }
        setMatchIntro(view.matchIntro)
        setSpectatorDraft(view.spectatorDraft)
        if (view.draftResult) { endedDraft = true; setDraftEnded(true); return }
        if (!frame && !view.frame && (view.drafting || view.mode === 'arena')) setWaitingForDraft(true)
        if (view.frame && busy.current && !catchUp) nextFrame = view
        else showFrame(view)
      } catch (failure) {
        if (!disposed && !leaving.current) {
          if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
          else {
            if (interrupted(failure) || failure instanceof DOMException && failure.name === 'TimeoutError') recovering = true
            if (failure instanceof OnlineError && failure.status === 400) watching = false
            setError(failure instanceof DOMException && failure.name === 'TimeoutError'
              ? '观战连接超时，正在重新连接…' : message(failure))
          }
        }
      } finally { running = false }
    }
    retryWatch.current = () => {
      if (running) return
      setError('')
      lastWatch = 0
      void poll()
    }
    void poll()
    const timer = window.setInterval(poll, 750)
    const heartbeat = local ? undefined : window.setInterval(keepSession, 3_000)
    return () => {
      disposed = true
      retryWatch.current = undefined
      window.clearInterval(timer)
      window.clearInterval(heartbeat)
      if (!local) void rpc<IdleSessionStatus>('account', { command: 'watch-end', ...watchKey })
        .then(status => { if (status) onIdleStatus?.(status) }).catch(() => undefined)
    }
  }, [room, friend, onSessionLost, onIdleStatus, requestRoom, local])
  async function exit(localTicket?: RoomTicket) {
    if (leaving.current) return
    leaving.current = true
    if (friend && !friend.plazaRoom) return onExit()
    try {
      const view = await requestRoom<PlazaView>({ command: 'plaza-watch-return', room: friend?.plazaRoom ?? room })
      onExit(view.returnedToTable)
    } catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) onSessionLost()
      else onExit()
    }
    if (localTicket) resumeLocal?.(localTicket)
  }
  returnFromClone.current = () => void exit()
  const visibility = display?.view.spectatorVisibility ?? 'public'
  const privacyLabel = visibility === 'full' ? '上帝视角' : visibility === 'player' ? '主视角' : '无视角'
  const roster = spectatorNames && <SpectatorRoster names={spectatorNames} />
  const waitingLabel = friend && (followingWait === 'wager' ? t('正在追踪 {name}，收盘后自动进入观战。', { name: friend.name })
    : t('正在追踪 {name}，等待下一局。', { name: friend.name }))
  if (matchIntro) return <MatchIntro intro={matchIntro} error={error} spectatorMode={modeName} controls={<>
    {roster}
    <button type="button" className="lobby-button quiet" onClick={() => void exit()}>{t(exitLabel)}</button>
    {localMatch && <button type="button" className="lobby-button accent" onClick={() => void exit(localMatch.ticket)}>{t("回到对局")}</button>}
  </>} />
  return display ? <Battle key={display.frame.game.id} catalog={battleCatalog} newMatch={() => display.frame.game} mode={local ? 'local' : 'network'} seats={observers}
    skins={display.view.skins} onExit={() => void exit()} defaultLogOpen={logOpen} hiddenLogTypes={hiddenLogTypes} animationSpeed={speed} headerControls={headerControls}
    spectator={{ inspectionClock: display.view.inspectionClock, title: friend ? '好友观战' : local ? '广场观战' : '联机广场观战', modeName, perspective: privacyLabel, exitLabel, waitingLabel,
      game: display.frame.game, steps: display.frame.steps, animationBase: display.base, opening: display.frame.spectatorOpening,
      replayNames: display.view.names, computerSeats: display.view.computerSeats, titles: display.view.titles, avatarFrames: display.view.avatarFrames,
      incident: display.view.incident, viewer: visibility === 'player' ? display.view.spectatorSeat : undefined,
      controllerSeat: visibility === 'player' && display.view.spectatorSeat
        ? controlledSide(display.frame.game, display.view.spectatorSeat) : undefined,
      initialViewer: display.view.spectatorSeat, visibility, onPlaybackChange: playing => { busy.current = playing },
      downloadReplay: friend ? undefined : () => requestRoom<MatchReplay>({ command: 'watch-replay', room }),
    controls: <>{roster}{error && <span role="status">{t(error)}</span>}
        {localMatch && <button type="button" className="lobby-button accent battle-exit" onClick={() => void exit(localMatch.ticket)}>{t("回到对局")}</button>}
      </> }} /> : <main className="lobby online-shell">
    <header className="lobby-top"><span className="lobby-wordmark"><Spark /> {t("次元召唤")}</span>{roster}
      {modeName && <span className="spectator-mode">{t('观战 · {mode}', { mode: t(modeName) })}</span>}
      {localMatch && <button type="button" className="lobby-button accent" onClick={() => void exit(localMatch.ticket)}>{t("回到对局")}</button>}
      <button className="lobby-button quiet" onClick={() => void exit()}>{t(exitLabel)}</button>{headerControls}</header>
    {!error && spectatorDraft && !draftEnded ? <ArenaSpectatorDraftScreen draft={spectatorDraft} /> :
      <p role="status">{error ? t(error) : waitingForDraft && !draftEnded ? t('正在禁选，对局开始后会自动进入。')
        : waitingLabel && (followingWait || draftEnded) ? waitingLabel : draftEnded ? t('对局已在禁选环节结束。') : t('正在连接观战…')}</p>}
    {error && <button type="button" className="lobby-button quiet" onClick={() => retryWatch.current?.()}>{t('重试')}</button>}
  </main>
}

export function OnlineLobby() {
  const { confirm } = useGameConfirm()
  const { pause: pauseMusic, pauseForIdleCheck } = useMusicControls() ?? {}
  const [account, setAccount] = useState<AccountView | null>()
  const [idleClock, setIdleClock] = useState<IdleClock>()
  const syncIdle = useCallback((status?: IdleSessionStatus) => {
    if (!status) return
    const localDeadline = status.deadline === null ? null : Date.now() + status.deadline - status.serverTime
    setIdleClock(current => current && current.serverTime > status.serverTime ? current : { ...status, localDeadline })
  }, [])
  const arcadeDock = useArcadeDock()
  const setArcadeMode = arcadeDock.setMode
  const savedAudio = account?.economy.profile?.audio
  const audioPreferences = useMemo(() => readAudioPreferences(savedAudio), [savedAudio])
  useApplyAudioProfile(account ? 'online:' + account.username : undefined,
    account ? audioPreferences : { ...audioPreferences, autoplay: false })
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'change-password'>('login')
  const [moderation, setModeration] = useState<ModerationNotice>()
  const [hotPatch, setHotPatch] = useState(false)
  const [announcements, setAnnouncements] = useState<ServerAnnouncement[]>([])
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<string[]>([])
  const [testNoticePreview, setTestNoticePreview] = useState(false)
  const idleLogin = useRef<{ username: string; password: string }>(undefined)
  const [savedUsername, setSavedUsername] = useState(() => {
    try { return localStorage.getItem('tsod.last-online-username') ?? '' }
    catch { return '' }
  })
  const [passwordChanged, setPasswordChanged] = useState(false)
  const register = authMode === 'register'
  const changingPassword = authMode === 'change-password'
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [ticket, setTicket] = useState<RoomTicket>()
  const [watchRoom, setWatchRoom] = useState<string>()
  const [plazaTeam, setPlazaTeam] = useState<{ room: string; spectating: boolean }>()
  const [friendWatch, setFriendWatch] = useState<WatchedFriend>()
  const [friendsOpen, setFriendsOpen] = useState(false)
  const [playerProfileTarget, setPlayerProfileTarget] = useState<OnlinePlayerProfileTarget>()
  const [quickSettings, setQuickSettings] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [friendInbox, setFriendInbox] = useState<FriendRequestNotice[]>([])
  const [hiddenFriendNotices, setHiddenFriendNotices] = useState<string[]>([])
  const [hiddenTeamInvites, setHiddenTeamInvites] = useState<string[]>([])
  const [teamInvitePending, setTeamInvitePending] = useState(false)
  const [teamInviteError, setTeamInviteError] = useState<{ id: string; message: string }>()
  const joiningTeamInvite = useRef(false)
  const teamLobbyVersion = useRef(0)
  const friendInboxVersion = useRef(0)
  const [plazaFocus, setPlazaFocus] = useState<PlazaTableFocus>()
  const [gameFocus, setGameFocus] = useState<PlazaGameFocus>()
  const [closedMatch, setClosedMatch] = useState<string>()
  const [trackedMatch, setTrackedMatch] = useState<ActiveOnlineMatch>()
  const [reconnect, setReconnect] = useState<RoomTicket>()
  const plazaReturn = useRef<string>(undefined)
  const launchIntro = useRef<{ room: string; intro: MatchIntroData } | undefined>(undefined)
  const [matchCollapsed, setMatchCollapsed] = useState(false)
  const [surrendering, setSurrendering] = useState(false)
  const [deck, setDeck] = useState('')
  const [opponent, setOpponent] = useState('')
  const [trainingTurnOrder, setTrainingTurnOrder] = useState<TrainingTurnOrder>('first')
  const [challengeReturnLevel, setChallengeReturnLevel] = useState<string>()
  const [tutorialReturnLevel, setTutorialReturnLevel] = useState<TutorialStage>()
  const [entry] = useState(() => new URLSearchParams(location.search))
  const linkedMode = teamModes.find(mode => mode === entry.get('mode'))
  const linkedFormat = entry.get('format')
  const linkedArrival = useRef(false)
  useLayoutEffect(() => {
    if (!linkedMode || !linkedFormat || account === undefined || linkedArrival.current) return
    linkedArrival.current = true
    animatePageArrival()
  }, [account, linkedFormat, linkedMode])
  const [page, setPage] = useState<OnlinePage>(linkedMode
    ? linkedFormat === '1v1' ? linkedMode : linkedFormat === '2v2' ? 'team' : 'play-format'
    : entry.get('mode') === 'challenge' ? 'challenge' : 'home')
  const [modeReturn, setModeReturn] = useState<'play' | 'plaza'>('play')
  const [formatMode, setFormatMode] = useState<TeamMode>(linkedMode ?? 'ai')
  const [teamMode, setTeamMode] = useState<TeamMode | undefined>(linkedFormat === '2v2' ? linkedMode : undefined)
  const [queue, setQueue] = useState<ActiveOnlineQueue>()
  const [allowComputer, setAllowComputer] = useState(false)
  const [queueView, setQueueView] = useState<{ mode: QueueMode; view: MatchQueueView }>()
  const [queuePending, setQueuePending] = useState(false)
  const [queueError, setQueueError] = useState('')
  const queueMutation = useRef(false)
  const queueVersion = useRef(0)
  const [builderReturn, setBuilderReturn] = useState<QueueMode | 'ai' | 'home'>('home')
  const [replay, setReplay] = useState<MatchReplay>()
  const [catalogSection, setCatalogSection] = useState<'cards' | 'skins'>('cards')
  const [profile, setProfile] = useState(false)
  const [trade, setTrade] = useState<CollectionEntry>()
  const [shopNotice, setShopNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [dismissedJackpots, setDismissedJackpots] = useState<string[]>([])
  const [battleJackpots, setBattleJackpots] = useState<JackpotNotice[]>([])
  const notices = noticePreferences(account?.economy.notices)
  const username = account?.username
  const hiddenLogTypes = account?.hiddenLogTypes ?? defaultHiddenLogTypes
  const testNotice = account?.testNotice
  const needsTestNotice = testNotice?.accepted === false
  useEffect(() => {
    setHiddenTeamInvites([])
    setTeamInviteError(undefined)
  }, [username])
  useEffect(() => {
    setAnnouncements([])
    setDismissedAnnouncements([])
    if (!username || needsTestNotice) return
    let active = true
    let fetching = false
    async function poll() {
      if (fetching) return
      fetching = true
      try {
        const notices = await rpc<ServerAnnouncement[]>('account', { command: 'announcements' })
        if (active && Array.isArray(notices)) setAnnouncements(notices)
      } catch { /* Recheck on the next poll. The session listener handles administrative removal. */ }
      finally { fetching = false }
    }
    void poll()
    const timer = window.setInterval(poll, 4000)
    return () => { active = false; window.clearInterval(timer) }
  }, [username, needsTestNotice])
  useEffect(() => {
    if (!username) setIdleClock(undefined)
    else syncIdle(account?.idleSession)
  }, [username, account?.idleSession, syncIdle])
  useEffect(() => {
    setFriendInbox([])
    setHiddenFriendNotices([])
    if (!username || needsTestNotice) return
    let mounted = true
    let polling = false
    async function readInbox() {
      if (polling) return
      polling = true
      const version = friendInboxVersion.current
      try {
        const next = await roomRpc<FriendRequestNotice[]>({ command: 'friend-inbox' })
        if (mounted && version === friendInboxVersion.current) setFriendInbox(next)
      } catch { /* Account polling handles session changes. */ }
      finally { polling = false }
    }
    void readInbox()
    const timer = window.setInterval(readInbox, 3200)
    return () => { mounted = false; window.clearInterval(timer) }
  }, [username, needsTestNotice])
  const pageQueue = page === 'casual' || page === 'ranked' || page === 'arena' ? page : undefined
  const queuePollMode = queue?.mode ?? pageQueue ?? (page === 'activity' && currentActivity.open ? 'activity' : undefined)
  const onboarding = account?.economy.profile?.onboarding
  const assignedRoom = account?.activeMatch?.ticket.room
  const activeMatch = assignedRoom && assignedRoom !== closedMatch
    ? trackedMatch?.ticket.room === assignedRoom ? trackedMatch : account?.activeMatch : undefined
  const teamLobby = account?.teamLobby
  const blocksTeamRoom = !!(ticket || activeMatch || queue || account?.activeQueue || account?.activeGame || plazaTeam || teamLobby?.room)
  const missionTime = useMissionClock()
  const missionDay = missionPeriods(missionTime).day
  const release = account?.release
  useEffect(() => {
    if (release && publishedContent?.id && release !== publishedContent.id && !ticket && !watchRoom && !replay &&
        !dirty && !trade && !profile && !pending) window.location.reload()
  }, [release, ticket, watchRoom, replay, dirty, trade, profile, pending])
  const eligible = account ? [...personalChoices(account), ...legalExampleDecks].filter(item => !restricted(item)) : []
  const teamDecks = eligible.filter(d => shownIn(d, true))
  const soloDecks = eligible.filter(d => shownIn(d, false))
  const selectedDeck = soloDecks.some(item => item.id === deck) ? deck : soloDecks[0]?.id ?? ''
  const surplus = account && page === 'decks' && catalogSection === 'cards' ? surplusCards(account.economy).copies : 0

  const sessionLost = useCallback((reason?: string) => {
    // A concurrent status request can report a missing session before the idle response arrives.
    if (reason && reason !== idleLogoutMessage) idleLogin.current = undefined
    pauseMusic?.()
    setAccount(null)
    setTicket(undefined)
    setWatchRoom(undefined)
    setFriendWatch(undefined)
    setFriendsOpen(false)
    setPlayerProfileTarget(undefined)
    setQuickSettings(false)
    setConsoleOpen(false)
    setPlazaFocus(undefined)
    setClosedMatch(undefined)
    setTrackedMatch(undefined)
    setReconnect(undefined)
    queueVersion.current++
    queueMutation.current = false
    setQueue(undefined)
    setQueueView(undefined)
    setQueuePending(false)
    setQueueError('')
    setPage('home')
    setProfile(false)
    setTrade(undefined)
    setShopNotice('')
    setArcadeMode('closed')
    setError(previous => reason ?? (previous === idleLogoutMessage ? previous : '登录已失效，请重新登录以继续。'))
  }, [pauseMusic, setArcadeMode])

  useEffect(() => {
    const expired = () => sessionLost(idleLogoutMessage)
    window.addEventListener(idleLogoutEvent, expired)
    function removed(event: Event) {
      const notice = (event as CustomEvent<ModerationNotice>).detail
      sessionLost(notice.kind === 'ban' ? '此账号已被封禁。' : '你已被管理员踢下线。')
      setReplay(undefined)
      setAuthMode('login')
      setModeration(notice)
    }
    window.addEventListener(moderationEvent, removed)
    function updating() {
      sessionLost(hotPatchMessage)
      setReplay(undefined)
      setAuthMode('login')
      setModeration(undefined)
      setHotPatch(true)
    }
    window.addEventListener(hotPatchEvent, updating)
    return () => {
      window.removeEventListener(idleLogoutEvent, expired)
      window.removeEventListener(moderationEvent, removed)
      window.removeEventListener(hotPatchEvent, updating)
    }
  }, [sessionLost])

  useEffect(() => {
    if (!hotPatch) return
    let active = true
    let timer: number | undefined
    async function check() {
      try {
        const response = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (response.ok) {
          const version = await response.json()
          if (active && version.game === 'dimension-summon' && !version.maintenance && !version.pending) {
            window.location.reload()
            return
          }
        }
      } catch { /* The restart can briefly close the connection. */ }
      if (active) timer = window.setTimeout(check, 1500)
    }
    timer = window.setTimeout(check, 1500)
    return () => { active = false; window.clearTimeout(timer) }
  }, [hotPatch])

  const authorizeConsole = useCallback(async () => {
    try { await rpc('account', { command: 'battle-console-check' }) }
    catch (failure) {
      if (failure instanceof OnlineError) {
        if (failure.status === 401) sessionLost()
        if (failure.status === 403) {
          setConsoleOpen(false)
          setError(message(failure))
          const updated = await rpc<AccountView | null>('account', { command: 'status' }).catch(() => null)
          if (updated) setAccount(current => current?.username === updated.username ? updated : current)
        }
      }
      throw failure
    }
  }, [sessionLost])
  useEffect(() => {
    if (!consoleOpen) return
    const timer = window.setInterval(() => void authorizeConsole().catch(() => {}), 3000)
    return () => window.clearInterval(timer)
  }, [consoleOpen, authorizeConsole])

  useEffect(() => {
    if (!username) return
    let disposed = false
    let timer: number | undefined
    let lastInteractionSent = -Infinity
    const interactionInterval = Math.min(4000, (idleClock?.timeoutSeconds ?? 120) * 500)
    function sendInteraction() {
      timer = undefined
      lastInteractionSent = performance.now()
      void rpc<IdleSessionStatus>('account', { command: 'interaction' }).then(status => {
        if (!disposed) syncIdle(status)
      }).catch(failure => {
        if (!disposed && failure instanceof OnlineError && failure.status === 401) sessionLost()
      })
    }
    function interaction(event: Event) {
      if (!event.isTrusted || timer !== undefined) return
      const remaining = interactionInterval - (performance.now() - lastInteractionSent)
      if (remaining > 0) timer = window.setTimeout(sendInteraction, remaining)
      else sendInteraction()
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'input'] as const
    for (const type of events) window.addEventListener(type, interaction, { capture: true, passive: true })
    return () => {
      disposed = true
      for (const type of events) window.removeEventListener(type, interaction, true)
      window.clearTimeout(timer)
    }
  }, [username, sessionLost, syncIdle, idleClock?.timeoutSeconds])

  const applyQueueView = useCallback((mode: QueueMode, next: MatchQueueView, follow: boolean) => {
    setQueueView(current => current?.mode === mode && current.view.count === next.count && current.view.queued === next.queued &&
      current.view.ticket?.room === next.ticket?.room ? current : { mode, view: next })
    if (next.ticket && follow) {
      setQueue(undefined)
      setQueueError('')
      setMatchCollapsed(false)
      setDirty(false)
      setTrade(undefined)
      setProfile(false)
      setReplay(undefined)
      setWatchRoom(undefined)
      setFriendWatch(undefined)
      setFriendsOpen(false)
      setPlayerProfileTarget(undefined)
      if (next.matchIntro) launchIntro.current = { room: next.ticket.room, intro: next.matchIntro }
      setTicket(next.ticket)
      return
    }
    setQueue(current => {
      if (!next.queued) return current?.mode === mode ? undefined : current
      if (current?.mode === mode && (next.queue === undefined || current.joinedAt === next.queue.joinedAt)) return current
      const now = Date.now()
      return next.queue ?? { mode, joinedAt: now, serverTime: now }
    })
  }, [])

  useEffect(() => {
    // Only restore on sign-in or reload. Later account polls can arrive out of order with a cancellation.
    if (username && !needsTestNotice) {
      setQueue(account?.activeQueue)
      setAllowComputer(account?.activeQueue?.mode === 'casual' && account.activeQueue.allowComputer === true)
    }
  }, [username, needsTestNotice])

  useEffect(() => {
    if (!username || needsTestNotice || ticket || !queuePollMode) return
    let disposed = false
    let fetching = false
    async function poll() {
      if (fetching || queueMutation.current) return
      const version = queueVersion.current
      fetching = true
      try {
        const next = await rpc<MatchQueueView>('online', { command: 'queue-status', mode: queuePollMode })
        if (!disposed && version === queueVersion.current) applyQueueView(queuePollMode!, next, queue?.mode === queuePollMode)
      } catch (failure) {
        if (!disposed && version === queueVersion.current) {
          if (failure instanceof OnlineError && failure.status === 401) sessionLost()
          else setQueueError(message(failure))
        }
      } finally { fetching = false }
    }
    void poll()
    const timer = window.setInterval(poll, 750)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [username, needsTestNotice, ticket, queuePollMode, queue?.mode, applyQueueView, sessionLost])

  useEffect(() => {
    rpc<AccountView | null>('account', { command: 'status' }).then(signedIn)
      .catch(failure => { setAccount(null); setError(message(failure)) })
  }, [])

  function signedIn(next: AccountView | null) {
    setAccount(next)
    if (next) {
      setModeration(undefined)
      setSavedUsername(next.username)
      try { localStorage.setItem('tsod.last-online-username', next.username) }
      catch { /* The login form still remembers the username until this page closes. */ }
    }
    if (next?.testNotice?.accepted === false) return
    const match = next?.activeMatch
    if (match && (match.queueMatched || match.matchIntro)) {
      if (match.returnToPlaza) plazaReturn.current = match.ticket.room
      if (match.matchIntro) launchIntro.current = { room: match.ticket.room, intro: match.matchIntro }
      setTicket(match.ticket)
    } else if (match) setReconnect(match.ticket)
  }

  async function signInWithPassword(username: string, password: string, remember: boolean, command: 'login' | 'register' = 'login') {
    const previous = idleLogin.current
    if (!remember || previous?.username !== username.trim().toLowerCase() || previous.password !== password) {
      idleLogin.current = undefined
    }
    try {
      const next = await rpc<AccountView>('account', { command, username, password, remember })
      if (remember) {
        idleLogin.current = { username: next.username, password }
        try {
          const PasswordCredential = (window as Window & {
            PasswordCredential?: new (data: { id: string; password: string }) => Credential
          }).PasswordCredential
          if (window.isSecureContext && PasswordCredential) {
            void navigator.credentials?.store(new PasswordCredential({ id: next.username, password })).catch(() => undefined)
          }
        } catch { /* Password saving is controlled by the browser. */ }
      }
      await transitionPage('enter', () => signedIn(next))
    } catch (failure) {
      if (failure instanceof OnlineError && failure.status === 400 && failure.message === '账号或密码有误。') {
        idleLogin.current = undefined
      }
      throw failure
    }
  }

  const refreshCompensation = useCallback(() => {
    void rpc<AccountView | null>('account', { command: 'status' }).then(next => {
      if (next) setAccount(current => current && current.serverTime <= next.serverTime ? next : current)
    }).catch(() => { /* The lobby refresh also retrieves the saved notice. */ })
  }, [])
  const confirmIdleDeadline = useCallback(() => {
    const resumeMusic = pauseForIdleCheck?.()
    void rpc<AccountView | null>('account', { command: 'status' }).then(next => {
      if (!next) { sessionLost(); return }
      const idle = next.idleSession
      syncIdle(idle)
      if (idle && (idle.deadline === null || idle.deadline > idle.serverTime)) resumeMusic?.()
    }).catch(() => { /* The authenticated status response handles idle logout. */ })
  }, [pauseForIdleCheck, sessionLost, syncIdle])

  useEffect(() => {
    if (!reconnect || ticket || !username || needsTestNotice) return
    setReconnect(undefined)
    setMatchCollapsed(false)
    void confirm({ title: '你有一场正在进行的对局', description: '可以现在回到对局，也可以从右上角的窗口继续。',
      confirmLabel: '回到对局', cancelLabel: '关闭' }).then(accepted => { if (accepted) void returnToMatch(reconnect) })
  }, [reconnect, ticket, username, needsTestNotice])

  useEffect(() => {
    if (!username || ticket) return
    let disposed = false
    let fetching = false
    const poll = async () => {
      if (fetching) return
      fetching = true
      const teamVersion = teamLobbyVersion.current
      try {
        const next = await rpc<AccountView | null>('account', { command: 'status' })
        if (!disposed) {
          if (next) setAccount(current => {
            if (current?.username !== next.username || current.serverTime > next.serverTime) return current
            return teamVersion === teamLobbyVersion.current ? next : { ...next, teamLobby: current.teamLobby }
          })
          else sessionLost()
        }
      } catch { /* Waiting areas and explicit account actions report connection errors. */ }
      finally { fetching = false }
    }
    void poll()
    const timer = window.setInterval(poll, 3000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [username, ticket, sessionLost, missionDay])

  useEffect(() => {
    if (!username || !ticket || !notices.all || !notices.jackpot) return
    let disposed = false
    let fetching = false
    async function pollNotices() {
      if (fetching) return
      fetching = true
      try {
        const recent = await rpc<JackpotNotice[]>('account', { command: 'notice-feed' })
        if (!disposed) setBattleJackpots(recent)
      } catch { /* The match connection reports session failures. */ }
      finally { fetching = false }
    }
    void pollNotices()
    const timer = window.setInterval(pollNotices, 4000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [username, ticket, notices.all, notices.jackpot])

  const trackedRoom = activeMatch?.ticket.room
  useEffect(() => {
    if (!username || needsTestNotice || ticket || !trackedRoom) return
    let disposed = false
    let fetching = false
    async function poll() {
      if (fetching) return
      fetching = true
      try {
        const next = await rpc<ActiveOnlineMatch | null>('online', { command: 'match-status' })
        if (!disposed) {
          if (next && next.ticket.room === trackedRoom) setTrackedMatch(next)
          else setClosedMatch(trackedRoom)
        }
      } catch (failure) {
        if (!disposed && failure instanceof OnlineError && failure.status === 401) sessionLost()
      } finally { fetching = false }
    }
    void poll()
    const timer = window.setInterval(poll, 750)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [username, needsTestNotice, ticket, trackedRoom, sessionLost])

  async function execute(operation: () => Promise<void>) {
    setPending(true)
    setError('')
    try { await operation() }
    catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) sessionLost()
      else setError(message(failure))
    } finally { setPending(false) }
  }

  async function update<T = void>(request: Request) {
    try {
      const data = await rpc<AccountUpdate<T>>('account', request)
      setAccount(current => current && current.serverTime > data.account.serverTime ? current : data.account)
      return data.result
    } catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) sessionLost()
      throw failure
    }
  }

  async function startTutorial(stage: TutorialStage = 1) {
    const result = await rpc<MatchQueueView & { account: AccountView }>('online', { command: 'start-tutorial', stage })
    const { ticket: next } = result
    if (!next) throw new Error('暂时无法开始教学关卡。')
    await transitionPage('enter', () => {
      if (ticket) setClosedMatch(ticket.room)
      setAccount(result.account)
      setPage('tutorial')
      setTicket(next)
    })
  }

  function requestAccountDeletion() {
    if (!account || pending) return
    void execute(async () => {
      if (!await confirm({ title: '注销账号？',
        description: t('账号 {account} 的套牌、金币、收藏、战绩和好友关系将永久删除。', { account: account.username }),
        confirmLabel: '继续注销' })) return
      const { confirmation } = await rpc<{ confirmation: string }>('account', { command: 'prepare-account-deletion' })
      if (!await confirm({ title: '最后确认注销账号', description: t('确定永久删除 {account}？注销后无法恢复。', { account: account.username }),
        confirmLabel: '永久注销账号', cancelLabel: '保留账号' })) return
      await rpc('account', { command: 'delete-account', confirmation })
      setAuthMode('login')
      sessionLost('账号已注销。')
    })
  }

  async function go(next: OnlinePage, portalMode?: QueueMode, direction: PageDirection = 'enter') {
    if (next === page || dirty && !await confirm({ title: '放弃套牌修改？', confirmLabel: '放弃修改' })) return
    if (page === 'plaza') {
      setPlazaFocus(undefined)
      try { await rpc('online', portalMode ? { command: 'plaza-portal', mode: portalMode } : { command: 'plaza-leave' }) }
      catch (failure) {
        if (failure instanceof OnlineError && failure.status === 401) sessionLost()
        else setError(message(failure))
        return
      }
      if (portalMode) {
        setFormatMode(portalMode)
        setModeReturn('plaza')
      }
    } else if (page === 'play') setModeReturn('play')
    if (next === 'decks') setBuilderReturn(page === 'casual' || page === 'ranked' || page === 'arena' || page === 'ai' || page === 'activity' ? page : 'home')
    if (next === 'challenge') setChallengeReturnLevel(undefined)
    return transitionPage(direction, () => {
      setPage(next)
      if (next !== 'plaza') setGameFocus(undefined)
      setDirty(false)
      setShopNotice('')
      setError('')
    })
  }

  const openReplay = (next: MatchReplay) => void transitionPage('enter', () => setReplay(next))
  const openRoom = (next: RoomTicket) => void transitionPage('enter', () => setTicket(next))

  const friendsRpc: RoomTransport = useCallback(async <T,>(request: RoomInput) => {
    try { return await roomRpc<T>(request) }
    catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) sessionLost()
      throw failure
    }
  }, [sessionLost])

  async function watchFriend(friend: OnlineFriend) {
    const match = friend.match
    if (!match || match.opponent) return
    const plazaMatch = match.mode === 'plaza' && match.table !== undefined
    if (plazaMatch) {
      if (match.needsWager && !await confirm({
        title: '前往牌桌下注？', description: '这场对局尚未收盘。下注后即可走到桌边观战。',
        confirmLabel: '前往下注',
      })) return
      if (page !== 'plaza' && !await go('plaza')) return
    } else if (dirty && !await confirm({ title: '放弃套牌修改并观战？', confirmLabel: '前往观战' })) return
    if (watchRoom === match.room && friendWatch?.username === friend.username) { setFriendsOpen(false); return }
    if (ticket) {
      const current = await friendsRpc<RoomView>({ command: 'away', ticket, revision: Number.MAX_SAFE_INTEGER })
      if (current.frame?.game.phase !== 'ended' && !current.draftResult) {
        const ongoing = { ticket, mode: current.mode, returnToPlaza: current.returnToPlaza,
          turn: current.drafting ? 'opening' as const : current.frame && onlineTurn(current.frame.game, ticket.seat) }
        setTrackedMatch(ongoing)
        setAccount(previous => previous && { ...previous, activeMatch: ongoing })
        setMatchCollapsed(false)
      } else setClosedMatch(ticket.room)
      if (current.mode === 'plaza') plazaReturn.current = ticket.room
    }
    if (watchRoom && !friendWatch && page === 'plaza')
      await friendsRpc<PlazaView>({ command: 'plaza-watch-return', room: watchRoom })
    const show = () => {
      if (ticket) setTicket(undefined)
      setReplay(undefined)
      setDirty(false)
      if (plazaMatch) {
        setFriendWatch(undefined)
        setWatchRoom(undefined)
        setPlazaFocus({ id: match.table!, match: { room: match.room, seat: match.seat,
          friend: { username: friend.username, name: friend.name, plazaRoom: match.room } } })
      } else {
        setFriendWatch({ username: friend.username, name: friend.name })
        setWatchRoom(match.room)
      }
      setFriendsOpen(false)
    }
    if (plazaMatch) show()
    else await transitionPage('enter', show)
  }

  async function changeQueue(mode: QueueMode, command: 'enqueue' | 'dequeue') {
    if (queueMutation.current) return
    const version = ++queueVersion.current
    queueMutation.current = true
    setQueuePending(true)
    setQueueError('')
    try {
      const next = await rpc<MatchQueueView>('online', { command, mode, ...(command === 'enqueue' && {
        deckId: selectedDeck, ...(mode === 'casual' && allowComputer && { allowComputer: true }),
      }) })
      if (version === queueVersion.current) {
        if (command === 'enqueue') setMatchCollapsed(false)
        applyQueueView(mode, next, true)
      }
    } catch (failure) {
      if (version === queueVersion.current) {
        if (failure instanceof OnlineError && failure.status === 401) sessionLost()
        else setQueueError(message(failure))
      }
    } finally {
      if (version === queueVersion.current) {
        queueMutation.current = false
        setQueuePending(false)
      }
    }
  }

  async function returnToMatch(room: RoomTicket) {
    if (dirty && !await confirm({ title: '放弃套牌修改？', confirmLabel: '放弃并回到对局' })) return
    setDirty(false)
    setTrade(undefined)
    setProfile(false)
    const plazaWatchRoom = friendWatch ? friendWatch.plazaRoom : watchRoom
    if (plazaWatchRoom) {
      try {
        const returned = await roomRpc<PlazaView>({ command: 'plaza-watch-return', room: plazaWatchRoom })
        setPlazaFocus(returned.returnedToTable === undefined ? undefined : { id: returned.returnedToTable })
      } catch (failure) {
        if (failure instanceof OnlineError && failure.status === 401) { sessionLost(); return }
      }
    }
    await transitionPage('enter', () => {
      setReplay(undefined)
      setWatchRoom(undefined)
      setFriendWatch(undefined)
      setFriendsOpen(false)
      if (activeMatch?.mode === 'plaza' || activeMatch?.returnToPlaza) plazaReturn.current = room.room
      setTicket(room)
    })
  }

  async function surrenderMatch(room: RoomTicket) {
    setSurrendering(true)
    setError('')
    try {
      if (activeMatch?.mode === 'challenge' && activeMatch.ticket.room === room.room) {
        await roomRpc({ command: 'leave-challenge', ticket: room })
        setClosedMatch(room.room)
        return
      }
      const current = await rpc<RoomView>('online', { command: 'act', ticket: room, revision: -1,
        action: { type: 'SURRENDER', playerId: room.seat } })
      if (current.frame?.game.phase === 'ended' || current.draftResult) setClosedMatch(room.room)
    } catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) sessionLost()
      else setError(message(failure))
    } finally { setSurrendering(false) }
  }

  const quickControls = <span className="hud-quick-controls">
    <button type="button" className="lobby-button quiet hud-icon-button" title={t("好友")}
      aria-label={friendInbox.some(item => item.kind !== 'accepted') ? t('好友，有待答复的申请') :
        friendInbox.length ? t('好友，有新的好友通知') : t('好友')} aria-haspopup="dialog" onClick={() => setFriendsOpen(true)}>
      <BattleIcon name="friends" />
      {!!friendInbox.length && <span className="hud-friend-badge" aria-hidden="true">!</span>}
    </button>
    <QuickSettingsButton open={() => setQuickSettings(true)} />
  </span>
  const saveAudio = async (key: AudioPreferenceKey, value: boolean | number) => {
    await update({ command: 'audio-preference', key, value })
  }
  function resolveFriendNotice(username: string) {
    friendInboxVersion.current++
    setFriendInbox(current => current.filter(item => item.username !== username))
  }
  function storeTeamLobby(status: TeamLobbyView) {
    teamLobbyVersion.current++
    setAccount(current => current && current.username === username ? {
      ...current, teamLobby: { ...status, invitations: status.invitations.map(invite => ({ ...invite,
        fromName: invite.fromName ?? current.teamLobby?.invitations.find(previous => previous.from === invite.from)?.fromName,
      })) },
    } : current)
  }

  async function resumeTeam() {
    if (await go('team')) setTeamMode(undefined)
  }

  async function acceptTeamInvite(invite: TeamInvitation, id: string) {
    if (joiningTeamInvite.current) return
    joiningTeamInvite.current = true
    setTeamInvitePending(true)
    setTeamInviteError(undefined)
    try {
      if (blocksTeamRoom) throw new Error('请先离开当前桌席、对局或匹配队列。')
      if (dirty && !await confirm({ title: '放弃套牌修改？', confirmLabel: '放弃修改' })) return
      const joined = await teamRequest<TeamLobbyView>({ command: 'team-join', party: invite.party })
      if (joined.party?.id !== invite.party) throw new Error('邀请已失效。')
      setHiddenTeamInvites(current => [...current, id])
      storeTeamLobby(joined)
      if (page === 'plaza') void rpc('online', { command: 'plaza-leave' }).catch(() => undefined)
      setTeamMode(undefined)
      setModeReturn('play')
      setWatchRoom(undefined)
      setFriendWatch(undefined)
      setReplay(undefined)
      setPlazaFocus(undefined)
      setGameFocus(undefined)
      setDirty(false)
      setError('')
      setPage('team')
    } catch (failure) {
      if (failure instanceof OnlineError && failure.status === 401) sessionLost()
      else setTeamInviteError({ id, message: message(failure) })
    } finally {
      joiningTeamInvite.current = false
      setTeamInvitePending(false)
    }
  }
  const accountDialogs = account && <>
    {friendsOpen && <OnlineFriends username={account.username} request={friendsRpc} watch={watchFriend} close={() => setFriendsOpen(false)}
      resolved={resolveFriendNotice} openProfile={friend => setPlayerProfileTarget({ friend })} />}
    {playerProfileTarget && <OnlinePlayerProfileDialog target={playerProfileTarget} request={friendsRpc}
      close={() => setPlayerProfileTarget(undefined)} resolved={resolveFriendNotice} />}
    {quickSettings && <QuickAudioSettings preferences={audioPreferences} save={saveAudio} close={() => setQuickSettings(false)}>
      <HintSettings online quick />
    </QuickAudioSettings>}
  </>
  const friendNotices = notices.friends ? friendInbox.flatMap(item => {
    const accepted = item.kind === 'accepted'
    const id = (accepted ? 'friend-accepted:' : 'friend:') + item.username + ':' + item.at
    return hiddenFriendNotices.includes(id) ? [] : [{
      id, title: t(accepted ? '好友申请已通过' : '好友申请'),
      text: t(accepted ? '{player} 已接受你的好友申请。' : '{player} 向你发送了好友申请', { player: item.name }), at: item.at,
      action: { label: '查看', run: () => setFriendsOpen(true) },
      dismiss: () => {
        setHiddenFriendNotices(current => [...current, id])
        if (accepted) void rpc('online', { command: 'dismiss-friend-acceptance', friend: item.username, at: item.at })
          .catch(() => setHiddenFriendNotices(current => current.filter(hidden => hidden !== id)))
      },
    }]
  }) : []
  const teamInviteNotices = (account?.teamLobby?.invitations ?? []).flatMap(invite => {
    const id = 'team-invite:' + invite.party + ':' + invite.at
    if (hiddenTeamInvites.includes(id)) return []
    const text = t('{player} 邀请你参加「{mode}」2v2。', { player: invite.fromName ?? invite.from, mode: t(onlineModeEntries[invite.mode][0]) })
    return [{ id, title: t('2v2 组队邀请'), at: invite.at,
      text: teamInviteError?.id === id ? text + ' ' + t(teamInviteError.message) : text,
      action: { label: '接受', disabled: teamInvitePending, run: () => void acceptTeamInvite(invite, id) },
      dismiss: () => setHiddenTeamInvites(current => [...current, id]),
    }]
  })
  const noticeStack = account && <GameNoticeStack
    jackpot={notices.all && notices.jackpot ? ticket ? battleJackpots : account.jackpotNotices ?? [] : []} dismissed={dismissedJackpots}
    dismiss={id => setDismissedJackpots(current => [...current.slice(-23), id])}
    other={[...announcements.filter(notice => !dismissedAnnouncements.includes(notice.id)).map(notice => ({
      id: 'announcement:' + notice.id, title: t('服务器通告'), at: notice.at,
      text: moderationReason(notice.reason, currentLanguage()),
      dismiss: () => {
        setDismissedAnnouncements(current => [...current.slice(-31), notice.id])
        void rpc('account', { command: 'dismiss-announcement', id: notice.id }).catch(() =>
          setDismissedAnnouncements(current => current.filter(id => id !== notice.id)))
      },
    })), ...(notices.all ? [...friendNotices, ...teamInviteNotices] : []), ...(account.incidentNotices ?? []).filter(notice =>
      notices.all || notice.reason === 'hot-patch').map(notice => ({
      id: 'incident:' + notice.id, title: t(notice.reason === 'hot-patch' ? '热补丁对局补偿' : '对局补偿'), at: notice.at,
      text: notice.reason === 'hot-patch' ? t('您的对局因服务器热补丁中断，已补偿 {gold} 金币。', { gold: notice.gold })
        : t('您的对局出现错误，已补偿您5倍金币。'),
      dismiss: () => { void update({ command: 'dismiss-incident-notice', id: notice.id }).catch(failure => setError(message(failure))) },
    })), ...(account.plazaNotices ?? []).filter(notice => notice.reason === 'hot-patch' ||
      notices.all && notices.plaza && !ticket).map(notice => ({
      id: 'plaza:' + notice.room,
      title: t(notice.reason === 'hot-patch' ? '热补丁下注退款' : notice.outcome === 'tip' ? '广场对局小费' : '广场下注结算'), at: notice.at ?? 0,
      text: notice.reason === 'hot-patch' ? t('服务器热补丁中断了广场对局，已退还 {gold} 金币下注。', { gold: notice.payout })
        : plazaSettlementText(notice.outcome, notice.payout),
      dismiss: () => { void update({ command: 'dismiss-plaza-notice', room: notice.room }).catch(failure => setError(message(failure))) },
    }))]} />
  const gameCorner = account && <>
    {account && !ticket && !activeMatch && !watchRoom && !plazaTeam?.spectating && !account.activeGame && <OnlineIdleWarning clock={idleClock} onDeadline={confirmIdleDeadline} />}
    <div className="game-corner">
      {noticeStack}
      <ArcadeDock control={arcadeDock} activeBattle={!!(ticket || watchRoom || plazaTeam || replay)} state={account.arcade ?? {}} coins={account.economy.coins}
        play={action => update({ command: 'arcade', action })} serverTime={account.serverTime} />
    </div>
  </>
  const waitingQueue = activeMatch ? undefined : queue
  const resumeCorner = account && (activeMatch || waitingQueue ? <MatchResumeDock activeMatch={activeMatch} waitingQueue={waitingQueue}
    matchCollapsed={matchCollapsed} onToggle={() => setMatchCollapsed(!matchCollapsed)}
    surrendering={surrendering} onSurrender={room => void surrenderMatch(room)} onReturn={room => void returnToMatch(room)}
    error={waitingQueue ? queueError : undefined} queuePending={queuePending}
    onCancelQueue={() => { if (waitingQueue) void changeQueue(waitingQueue.mode, 'dequeue') }} />
    : teamLobby?.room && !ticket ? <TeamResumeDock room={teamLobby.room} resume={() => void resumeTeam()} />
    : teamLobby?.party && !blocksTeamRoom ? teamLobby.party.joinedAt !== undefined ?
      <TeamQueueDock party={teamLobby.party} serverTime={teamLobby.serverTime ?? account.serverTime ?? Date.now()} pending={pending}
        resume={() => void resumeTeam()} cancel={() => void execute(async () => {
          storeTeamLobby(await teamRequest<TeamLobbyView>({ command: 'team-cancel-queue' }))
        })} />
      : <TeamResumeDock party={teamLobby.party} resume={() => void resumeTeam()} /> : null)
  const gameResumeCorner = account?.activeGame && page !== 'plaza' && !resumeCorner && <PlazaGameResumeDock game={account.activeGame}
    resume={() => {
      const table = account.activeGame!.table
      void go('plaza').then(entered => { if (entered) setGameFocus({ table }) })
    }} />
  if (needsTestNotice) return <main className="lobby online-shell">
    <OnlineTestNotice key={username + ':' + testNotice.version} pending={pending} error={error}
      onConfirm={(adult, agreed) => void execute(async () => {
        const result = await rpc<AccountUpdate<void>>('account', { command: 'accept-test-notice', version: onlineTestNoticeVersion, adult, agreed })
        signedIn(result.account)
      })}
      onLeave={() => void execute(async () => {
        await rpc('account', { command: 'logout' })
        idleLogin.current = undefined
        setAccount(null)
      })} />
  </main>
  if (consoleOpen && account && !ticket) return <>
    <Battle catalog={battleCatalog} mode="local" skins={{ p1: defaultPlayerSkin, p2: defaultPlayerSkin }}
      localPlayer={{ seat: 'p1', nickname: account.economy.profile?.nickname ?? account.username }}
      newMatch={() => createTesterMatch(battleCatalog, viewTestSetup.deck, viewTestSetup.seed)} testerDeck={viewTestSetup.deck}
      authorizeConsole={authorizeConsole} onExit={() => void transitionPage('back', () => setConsoleOpen(false))} hiddenLogTypes={[]}
      animationSpeed={account.animationSpeed} headerControls={quickControls} />{gameCorner}
  </>
  if (replay && account) return <><ReplayPlayer replay={replay} speed={account.animationSpeed} hiddenLogTypes={hiddenLogTypes}
    close={() => void transitionPage('back', () => setReplay(undefined))}
    headerControls={quickControls} />{gameCorner}{accountDialogs}</>
  if (watchRoom && account) return <><OnlineSpectator key={watchRoom} room={watchRoom} friend={friendWatch} speed={account.animationSpeed} onIdleStatus={syncIdle} hiddenLogTypes={hiddenLogTypes}
    onExit={table => void transitionPage('back', () => {
      setWatchRoom(undefined)
      if (friendWatch) {
        setFriendWatch(undefined)
        setPlazaFocus(table === undefined ? undefined : { id: table })
        setFriendsOpen(true)
      }
      else setPlazaFocus(table === undefined ? undefined : { id: table })
    })} onSessionLost={sessionLost} headerControls={quickControls} />{activeMatch && resumeCorner}{gameCorner}{accountDialogs}</>

  if (account && username && plazaTeam && !ticket) return <><OnlineTeamMode key={plazaTeam.room} username={username} decks={teamDecks}
    speed={account.animationSpeed} activityOpen={currentActivity.open} request={teamRequest} friends={teamFriends} plaza={plazaTeam} hiddenLogTypes={hiddenLogTypes}
    headerControls={quickControls} onExit={() => {
      if (plazaTeam.spectating) void rpc<IdleSessionStatus>('account', { command: 'watch-end', room: plazaTeam.room })
        .then(syncIdle).catch(() => undefined)
      void transitionPage('back', () => {
        setPlazaTeam(undefined)
        setPage('plaza')
      })
    }} />{gameCorner}{accountDialogs}</>
  if (account && username && page === 'team' && !ticket) return <OnlineTeamMode username={username} decks={teamDecks} speed={account.animationSpeed} hiddenLogTypes={hiddenLogTypes}
    activityOpen={currentActivity.open} request={teamRequest} friends={teamFriends} initialMode={teamMode} initialParty={teamMode ? undefined : account.teamLobby?.party}
    returnToPlaza={!!teamMode && modeReturn === 'plaza'} onBack={status => { storeTeamLobby(status); void go(teamMode ? modeReturn : 'play', undefined, 'back') }}
    onExit={status => void transitionPage('back', () => { storeTeamLobby(status); setPage(teamMode && modeReturn === 'plaza' ? 'plaza' : 'home') })}
    onLeave={status => { storeTeamLobby(status); void go('play', undefined, 'back') }} />
  return ticket && account ? <><OnlineRoom key={ticket.room} ticket={ticket} speed={account.animationSpeed} onSessionLost={sessionLost} hiddenLogTypes={hiddenLogTypes}
    initialIntro={launchIntro.current?.room === ticket.room ? launchIntro.current.intro : undefined}
    headerControls={quickControls}
    onCompensation={refreshCompensation}
    returnToPlaza={plazaReturn.current === ticket.room}
    onNextTutorial={startTutorial}
    onNextChallenge={async level => {
      if (level.kind === 'duel' && !selectedDeck) throw new Error('请选择一套可用于对战的套牌。')
      const result = await rpc<MatchQueueView>('online', { command: 'start-challenge', id: level.id,
        ...(level.kind === 'duel' && { deckId: selectedDeck }) })
      if (!result.ticket) throw new Error('暂时无法开始下一关。')
      const next = result.ticket
      await transitionPage('enter', () => {
        launchIntro.current = result.matchIntro ? { room: next.room, intro: result.matchIntro } : undefined
        setClosedMatch(ticket.room)
        setTrackedMatch(undefined)
        setMatchCollapsed(false)
        setPage('challenge')
        setTicket(next)
      })
      void roomRpc({ command: 'leave-challenge', ticket }).catch(() => undefined)
    }}
    onQueueAgain={async mode => {
      if (!selectedDeck) throw new Error('没有可用于对战的套牌。')
      const result = await rpc<MatchQueueView>('online', { command: 'enqueue', deckId: selectedDeck, mode,
        ...(mode === 'casual' && allowComputer && { allowComputer: true }) })
      setClosedMatch(ticket.room)
      setTrackedMatch(undefined)
      setPage(mode)
      setMatchCollapsed(false)
      applyQueueView(mode, result, true)
      if (!result.ticket) setTicket(undefined)
    }}
    onExit={(game, tutorial, challenge, closed, mode, fromPlaza, challengeId, tutorialCleared) => void transitionPage('back', () => {
      launchIntro.current = undefined
      const finished = game?.phase === 'ended'
      const room = ticket
      if (finished || closed) setClosedMatch(room.room)
      else {
        setMatchCollapsed(false)
        setTrackedMatch(undefined)
        setAccount(current => current && { ...current, activeMatch: { ticket: room, mode, returnToPlaza: fromPlaza,
          turn: game ? onlineTurn(game, room.seat) : 'opening' } })
      }
      setTicket(undefined)
      const backToPlaza = fromPlaza || plazaReturn.current === room.room || mode === 'plaza' ||
        activeMatch?.ticket.room === room.room && activeMatch.mode === 'plaza'
      if (challenge && finished) setChallengeReturnLevel(challengeId)
      if (tutorial) {
        if (finished && tutorialCleared) {
          setAccount(current => current && { ...current, economy: settleTutorialStage(current.economy, tutorial, publishedPlayerSkins).economy })
        }
        setTutorialReturnLevel(finished && tutorialCleared ? nextTutorialStage(tutorial) ?? tutorial : tutorial)
      }
      setPage(tutorial ? 'tutorial' : backToPlaza ? 'plaza' : challenge && finished ? 'challenge' : 'home')
    })} />{gameCorner}{accountDialogs}</> : <main className={'lobby ' + (account && page === 'home' ? 'lobby-home online-home'
      : account === null ? 'online-shell online-sign-in' : 'online-shell') +
      (account && (page === 'challenge' || page === 'tutorial') ? ' challenge-lobby' : account && page === 'lottery' ? ' lottery-lobby'
        : account && page === 'settings' ? ' settings-page' : account && page === 'play-format' ? ' online-format-page' : '')}
      data-lobby-screen={account ? page : undefined}>
    <header className="lobby-top">
      <div className="settings-nav"><span className="lobby-wordmark"><Spark /> {t("次元召唤")}</span>
        {account && page === 'home' &&
          <span className="online-player-count">{account.onlinePlayers === undefined
            ? t('全服在线人数暂不可用')
            : t('全服在线 {count} 人', { count: account.onlinePlayers })}</span>}
        {account && page === 'home' && !resumeCorner && !!teamLobby?.invitations.length &&
          <button className="lobby-button quiet" onClick={() => void resumeTeam()}>
            {t('2v2 邀请')}
          </button>}
        {account && page !== 'home' && page !== 'plaza' && <button className={'lobby-button quiet' + (page === 'decks' ? ' lobby-back' : '')} data-click-sound="back"
          onClick={() => void go(page === 'tutorial' ? 'play' : page === 'decks' ? builderReturn : page === 'play-format' ? modeReturn : pageQueue && queue && modeReturn !== 'plaza' ? 'home' : playModes.some(id => page === id) ? modeReturn : 'home', undefined, 'back')}>
          {page === 'tutorial' ? t('返回开始游戏') : page === 'decks' && builderReturn !== 'home' ? t('返回') + (builderReturn === 'ai' ? t('训练模式') : queueModeName[builderReturn] + t('准备'))
            : (page === 'play-format' || playModes.some(id => page === id)) && modeReturn === 'plaza' ? t('返回广场')
              : page === 'play-format' || !(pageQueue && queue) && playModes.some(id => page === id) ? t('返回开始游戏') : t('返回大厅')}
        </button>}
      </div>
      {account && <nav className="online-actions">
        <span className="coin-balance" aria-label={t("金币余额")}>{Math.round(account.economy.coins)} {t("金币")}</span>
        <button className={'lobby-button quiet' + (page === 'decks' ? ' profile-trigger' : '')} onClick={() => setProfile(true)}>{t("个人信息")}</button>
        <button className="lobby-button quiet" disabled={pending} onClick={async () => {
          if (dirty && !await confirm({ title: '放弃套牌修改？', confirmLabel: '放弃并退出' })) return
          void execute(async () => {
            await arcadeDock.requests.current.catch(() => undefined)
            if (arcadeDock.mode !== 'closed' || account.arcade?.blackjack && !account.arcade.blackjack.settled) {
              await rpc('account', { command: 'arcade', action: { type: 'close' } })
            }
            await rpc('account', { command: 'logout' })
            setAccount(null)
            setFriendsOpen(false)
            setPlayerProfileTarget(undefined)
            setQuickSettings(false)
            setFriendWatch(undefined)
            setPlazaFocus(undefined)
            queueVersion.current++
            queueMutation.current = false
            setQueue(undefined)
            setQueueView(undefined)
            setQueuePending(false)
            setQueueError('')
            setArcadeMode('closed')
            setClosedMatch(undefined)
            setTrackedMatch(undefined)
            setPage('home')
            setDirty(false)
            setShopNotice('')
          })
        }}>{t("退出登录")}</button>
        <MusicPlayerButton />
        {quickControls}
      </nav>}
    </header>
    {account === undefined ? <p role="status">{t("正在连接联机服务器…")}</p> : !account ? <>
      <div className="lobby-hero"><h1>{t("次元召唤")}</h1>{currentLanguage() === 'zh-CN' && <p>The Spark of Dimensions</p>}</div>
      {hotPatch && <div className="online-idle-warning" role="status">{t(hotPatchMessage)}</div>}
      {moderation && <div className="online-idle-warning online-moderation-notice" role="alert">
        <strong>{t(moderation.kind === 'ban' ? '此账号已被封禁。' : '你已被管理员踢下线。')}</strong>
        <span>{moderationReason(moderation.reason, currentLanguage())}</span>
        {moderation.kind === 'ban' && <span>{moderation.until === null ? t('永久封禁')
          : t('封禁至 {time}', { time: new Date(moderation.until).toLocaleString(currentLanguage()) })}</span>}
      </div>}
      <form className="lobby-panel online-card" onSubmit={event => {
        event.preventDefault()
        if (hotPatch) return
        const fields = new FormData(event.currentTarget)
        setPasswordChanged(false)
        void execute(async () => {
          const username = String(fields.get('username') ?? '')
          const password = String(fields.get('password') ?? '')
          const newPassword = changingPassword ? fields.get('newPassword') : password
          if ((register || changingPassword) && newPassword !== fields.get('confirmPassword')) {
            throw new Error(changingPassword ? '两次输入的新密码不一致。' : '两次输入的密码不一致。')
          }
          if (changingPassword) {
            await rpc<null>('account', { command: authMode, username, password, newPassword })
            setAuthMode('login')
            setPasswordChanged(true)
            return
          }
          await signInWithPassword(username, password, fields.has('rememberIdleLogin'), authMode)
        })
      }}>
        <h2>{t(changingPassword ? '修改密码' : register ? '注册联机账号' : '登录联机账号')}</h2>
        {authMode === 'login' && idleLogin.current && <button type="button" className="lobby-button accent"
          disabled={pending || hotPatch} onClick={() => {
            const remembered = idleLogin.current
            if (remembered) void execute(() => signInWithPassword(remembered.username, remembered.password, true))
          }}>{t('以 {username} 重新登录', { username: idleLogin.current.username })}</button>}
        <label>{t("账号")}<input key={authMode} name="username" autoComplete="username" defaultValue={register ? undefined : savedUsername} required minLength={3} maxLength={24}
          pattern="[A-Za-z0-9_]{3,24}" title={t("3–24 位字母、数字或下划线")} /></label>
        <label>{t(changingPassword ? '当前密码' : '密码')}<input key={authMode} name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
          required minLength={8} maxLength={128} /></label>
        {changingPassword && <label>{t('新密码')}<input name="newPassword" type="password" autoComplete="new-password"
          required minLength={8} maxLength={128} /></label>}
        {(register || changingPassword) && <label>{t(changingPassword ? '确认新密码' : '确认密码')}
          <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>}
        {authMode === 'login' && <label className="remember-idle-login">
          <input type="checkbox" name="rememberIdleLogin" defaultChecked={!!idleLogin.current} />
          {t('记住登录并允许保存密码')}
        </label>}
        <div className="online-actions">
          <button className="lobby-button accent" disabled={pending || hotPatch}>{t(changingPassword ? '保存新密码' : register ? '注册' : '登录')}</button>
          <button type="button" className="lobby-button quiet" disabled={pending}
            onClick={() => { idleLogin.current = undefined; setAuthMode(authMode === 'login' ? 'register' : 'login'); setError(''); setPasswordChanged(false) }}>
            {t(changingPassword ? '返回登录' : register ? '已有账号，去登录' : '注册新账号')}
          </button>
          {authMode === 'login' && <button type="button" className="lobby-button quiet" disabled={pending}
            onClick={() => { idleLogin.current = undefined; setAuthMode('change-password'); setError(''); setPasswordChanged(false) }}>{t('修改密码')}</button>}
        </div>
        {passwordChanged && <p role="status">{t('密码已修改，请使用新密码登录。')}</p>}
        {!hotPatch && (!moderation || !['登录已失效，请重新登录以继续。', '此账号已被封禁。', '你已被管理员踢下线。'].includes(error)) &&
          <p role="alert" className="online-error">{t(error)}</p>}
        <button className="lobby-button quiet" type="button" onClick={() => setTestNoticePreview(true)}>{t('查看测试须知')}</button>
      </form>
      <LanguageSettings login />
      {testNoticePreview && <OnlineTestNotice onClose={() => setTestNoticePreview(false)} />}
    </> : <>
      {(onboarding === 'nickname' || onboarding === 'tutorial-choice') && <WelcomeDialog key={onboarding} step={onboarding}
        saveNickname={async nickname => { await update({ command: 'onboarding-nickname', nickname }) }}
        chooseTutorial={async start => {
          if (start) await startTutorial()
          else await update({ command: 'finish-onboarding' })
        }} />}
      {page === 'home' ? <>
        <HallAtmosphere />
        <LobbyPreparation decks={account.decks} />
        <section className="lobby-hero" aria-labelledby="online-lobby-title">
          <span className="lobby-mark" aria-hidden="true"><Spark /></span>
          <h1 id="online-lobby-title">{t("次元召唤")}</h1>{currentLanguage() === 'zh-CN' && <p>The Spark of Dimensions</p>}
          {publishedContent?.version && <small>{publishedContent.version}</small>}
        </section>
        <div className="lobby-menu-layout"><nav className="lobby-nav" aria-label={t("联机主菜单")}>
          {onlineMenu.map(([id, label, description], index) => <button key={id} data-home-entry={id}
            className={'menu-entry' + (index === 0 ? ' menu-primary' : '')} data-click-sound="menu" onClick={() => void go(id)}>
            <span className="menu-icon" aria-hidden="true"><MenuMark name={id} /></span><span><strong>{t(label)}</strong><small>{t(description)}</small></span>
            <span className="menu-arrow" aria-hidden="true">›</span>
          </button>)}
        </nav>
          {account.missions && <LobbyMissionAccess missions={account.missions} rewards={publishedMissionRewards}
            replace={async id => { await update({ command: 'replace-mission', id }) }} openArcade={arcadeDock.open} />}
        </div>
      </>
      : page === 'play' ? <PlayModeMenu activityOpen={currentActivity.open} choose={mode => {
        if (mode === 'tutorial') setTutorialReturnLevel(undefined)
        if (mode === 'challenge' || mode === 'tutorial') return void go(mode)
        setFormatMode(mode)
        void go('play-format')
      }} />
      : page === 'play-format' ? <MatchFormatPicker key={formatMode} label={t(onlineModeEntries[formatMode][0]) + ' · ' + t('对战人数')}
        soloDisabled={formatMode === 'activity' && !currentActivity.open}
        teamDisabled={blocksTeamRoom || formatMode === 'activity' && !currentActivity.open}
        choose={format => {
          if (format === 'solo') return void go(formatMode)
          setTeamMode(formatMode)
          void go('team')
        }} />
      : pageQueue ? <OnlineQueue key={pageQueue} mode={pageQueue} account={account} deck={selectedDeck} setDeck={setDeck} activeMatch={activeMatch}
        view={queueView?.mode === page ? queueView.view : undefined} activeQueue={queue} pending={pending || queuePending} error={queueError}
        allowComputer={allowComputer} setAllowComputer={setAllowComputer}
        join={() => void changeQueue(pageQueue, 'enqueue')} cancel={() => void changeQueue(pageQueue, 'dequeue')} openBuilder={() => void go('decks')}
        startComputer={pageQueue === 'arena' && arenaTrainingOpen ? () => void execute(async () => {
          const result = await rpc<MatchQueueView>('online', { command: 'start-arena-ai' })
          if (result.ticket) openRoom(result.ticket)
        }) : undefined} />
      : page === 'activity' ? <section className="lobby-panel online-card">
        <h1>{t(currentActivity.title)}</h1><p>{t(activityRules[currentActivity.rule])}</p>
        <p>{t("玩家有效对局 ·")} {outcomeGoldText(publishedMatchRewards.activity)} {t("金币")}</p>
        <p>{t("人机有效对局 ·")} {outcomeGoldText(activityComputerGold)} {t("金币")}</p>
        <p>{t('第 {round} 轮前主动投降不计入有效对局。', { round: publishedMatchRewards.surrenderRewardRound })}</p>
        <DeckPicker account={account} deck={selectedDeck} setDeck={setDeck} disabled={!currentActivity.open || pending || queuePending || !!activeMatch || !!queue} />
        <div className="online-actions">
          {queue?.mode === 'activity'
            ? <button className="lobby-button quiet" disabled={queuePending} onClick={() => void changeQueue('activity', 'dequeue')}>{t("结束排队")}</button>
            : <button className="lobby-button accent" disabled={!currentActivity.open || !selectedDeck || pending || queuePending || !!activeMatch || !!queue}
              onClick={() => void changeQueue('activity', 'enqueue')}>{t("开始队列")}</button>}
          <button className="lobby-button quiet" disabled={pending} onClick={() => void go('decks')}>{t("构筑和图鉴")}</button>
        </div>
        {currentActivity.open && <>
          <p aria-live="polite">{t('玩家活动队列 · {count} 人', { count: queueView?.mode === 'activity' ? queueView.view.count : '…' })}</p>
          <div className="online-actions">
            <button className="lobby-button accent" disabled={!selectedDeck || pending || queuePending || !!activeMatch || !!queue}
              onClick={() => void execute(async () => {
                const result = await rpc<MatchQueueView>('online', { command: 'start-activity', deckId: selectedDeck })
                if (result.ticket) openRoom(result.ticket)
              })}>{t("开始人机对战")}</button>
          </div>
        </>}
        {queueError && <p role="alert" className="online-error">{t(queueError)}</p>}
      </section>
      : page === 'ai' ? <OnlineAi account={account} deck={selectedDeck} setDeck={setDeck} activeMatch={activeMatch} onMatch={openRoom} onSessionLost={sessionLost}
        openBuilder={() => void go('decks')} opponent={opponent} setOpponent={setOpponent}
        turnOrder={trainingTurnOrder} setTurnOrder={setTrainingTurnOrder}
        start={async (deckId, opponentId, turnOrder) => {
          try { return await rpc<MatchQueueView>('online', { command: 'start-ai', deckId, opponentId, turnOrder }) }
          catch (failure) { if (failure instanceof OnlineError && failure.status === 401) sessionLost(); throw failure }
        }} />
      : page === 'tutorial' ? <ChallengeBrowser tutorial map={tutorialMap(account.economy.tutorialStage, registeredPlayerSkin('Daniel', publishedPlayerSkins))}
        busy={pending || !!activeMatch} returnLevel={String(tutorialReturnLevel ?? nextTutorialStage(account.economy.tutorialStage) ?? account.economy.tutorialStage)} start={id => {
          const stage = Number(id)
          if (isTutorialStage(stage)) void execute(() => startTutorial(stage))
        }} />
      : page === 'challenge' ? <OnlineChallenges account={account} deck={selectedDeck} setDeck={setDeck} activeMatch={activeMatch} returnLevel={challengeReturnLevel}
        onMatch={(next, intro) => {
          if (intro) launchIntro.current = { room: next.room, intro }
          openRoom(next)
        }} onSessionLost={sessionLost} />
      : page === 'plaza' ? <WalkablePlaza balance={account.economy.coins} examples={publishedExampleDecks}
        allowedDecks={eligible}
        openProfile={actorId => setPlayerProfileTarget({ actorId })}
        deck={deck} deckPicker={(disabled, team, selected) => <DeckPicker team={team} account={account} deck={selected} setDeck={setDeck} disabled={disabled} />}
        activeMatch={activeMatch} gameFocus={gameFocus} headerControls={quickControls}
        focusTable={plazaFocus} onMatch={openRoom} onSessionLost={sessionLost}
        onWatch={room => void transitionPage('enter', () => {
          setFriendWatch(plazaFocus?.match?.room === room ? plazaFocus.match.friend : undefined)
          setWatchRoom(room)
        })}
        onTeam={(room, spectating) => void transitionPage('enter', () => setPlazaTeam({ room, spectating }))}
        leave={() => void go('home', undefined, 'back')}
        openMode={mode => void go('play-format', mode)} onBalanceChange={() => {
          void rpc<AccountView | null>('account', { command: 'status' }).then(next => { if (next) setAccount(next) })
            .catch(failure => setError(message(failure)))
        }} />
      : page === 'decks' ? <>
        <div className="catalog-heading">
          <h1 className="page-title"><MenuMark name="builder"/>{t("构筑和图鉴")}</h1>
          <div className="catalog-sections" role="group" aria-label={t("图鉴类型")}>
            <button className="lobby-button quiet" aria-pressed={catalogSection === 'cards'} onClick={() => setCatalogSection('cards')}>{t("卡牌")}</button>
            <button className="lobby-button quiet" aria-pressed={catalogSection === 'skins'} onClick={() => setCatalogSection('skins')}>{t("牌手皮肤")}</button>
          </div>
          {catalogSection === 'cards' && <p className="page-note">{t("随从按构筑中的左、中、右顺序放置。")}</p>}
        </div>
        <div className="builder-workspace" hidden={catalogSection !== 'cards'}>
          <div className="card-shop-controls">
            <button type="button" className="lobby-button" disabled={pending || !surplus} onClick={() => {
              setShopNotice('')
              void execute(async () => {
                const result = await update<{ copies: number; coins: number }>({ command: 'surplus' })
                setShopNotice(result.copies
                  ? '已出售 ' + result.copies + ' 张多余卡牌，获得 ' + result.coins + ' 金币。'
                  : '没有多余卡牌可出售。')
              })
            }}>{t("一键出售")}{surplus ? ' · ' + t('{count} 张', { count: surplus }) : ''}</button>
            {shopNotice && <p role="status">{shopNotice}</p>}
          </div>
          <DeckBuilder unlocks={account.economy.skins} inventory={account.economy.owned} restrictions={publishedRestrictions}
        decks={account.decks} examples={publishedExampleDecks} simulationPool={simulationPool}
        evaluateDeck={deckTools.evaluate} recommendDeck={deckTools.recommend} onDirtyChange={setDirty} openTrade={setTrade}
        save={async next => { try { await update({ command: 'save-deck', deck: next }); return true }
          catch (failure) { setError(message(failure)); return false } }}
        remove={async id => { try { await update({ command: 'remove-deck', id }); return true }
          catch (failure) { setError(message(failure)); return false } }} /></div>
        {catalogSection === 'skins' && <PlayerSkinCatalog unlocks={account.economy.skins} excluded={publishedRestrictions.skins} />}
      </>
      : page === 'lottery' ? <LotteryScreen economy={account.economy} persistPacks={false} excludedSkins={publishedRestrictions.skins}
        draw={(packs, times) => update<DrawPrize[]>({ command: 'draw', packs, times })}
        drawWithTicket={pack => update<DrawPrize[]>({ command: 'draw-new-card', pack })} />
      : page === 'backpack' ? <BackpackScreen economy={account.economy} openLottery={() => void go('lottery')}
        equip={(kind, id) => update({ command: 'equip-cosmetic', kind, id })} />
      : page === 'replay' ? <ReplayImport open={openReplay} />
      : <div className="online-card studio-preferences"><div>
        <section className="lobby-panel animation-speed-setting"><span>{t("战斗动画")}</span>
          <AnimationSpeedControl disabled={pending} value={account.animationSpeed} onChange={value => {
            void execute(async () => { await update({ command: 'animation-speed', value }) })
          }} />
        </section>
        <LogSettings key={account.username} hidden={hiddenLogTypes} onSave={hidden => update({ command: 'log-settings', hidden })} />
        <LanguageSettings />
        <GraphicsQualitySettings />
        <AudioSettings preferences={audioPreferences} save={saveAudio} />
        </div><div><AppearanceSettings />
        <HintSettings online />
        <BattleConsoleSettings online={account.battleConsole} enabled={!!account.battleConsole?.enabled}
          blocked={!!activeMatch || !!queue} unlock={password => update({ command: 'battle-console-unlock', password })}
          toggle={enabled => update({ command: 'battle-console-toggle', enabled })}
          open={async () => {
            await authorizeConsole()
            await transitionPage('enter', () => { setError(''); setConsoleOpen(true) })
          }} />
        <NoticeSettings friendRequests values={account.economy.notices} save={(key, value) => update({ command: 'notice-preference', key, value })} />
        <OnlineUpdateCheck /></div>
        <section className="lobby-panel" aria-label={t("账号管理")}>
          <h2>{t("账号管理")}</h2>
          <button type="button" className="lobby-button game-confirm-accept" disabled={pending || !!activeMatch}
            onClick={requestAccountDeletion}>{t("注销账号")}</button>
          {activeMatch && <p>{t("对局结束后可以注销账号。")}</p>}
        </section>
      </div>}
      {(page !== 'lottery' || error) && <p role="alert" className="online-error">{t(error)}</p>}
      {resumeCorner}{gameResumeCorner}{gameCorner}
      {accountDialogs}
      {trade && <CardTradeDialog entry={trade} economy={account.economy} close={() => setTrade(undefined)}
        trade={async (id, action) => { await update({ command: 'trade', id, action }) }} />}
      {profile && <PlayerProfileDialog online profile={account.economy.profile?.nickname === defaultProfile.nickname
        ? { ...account.economy.profile, nickname: account.username } : account.economy.profile ?? defaultProfile}
        rank={account.economy.rank} rating={account.rating} close={() => setProfile(false)}
        progression={{ economy: account.economy, clearedChallengeCount: account.clearedChallengeCount ?? 0,
          equip: id => update({ command: 'equip-title', id }), claim: id => update({ command: 'claim-achievement', id }) }}
        avatar={{ unlocks: account.economy.skins, excluded: publishedRestrictions.skins,
          save: async skin => { await update({ command: 'profile-avatar', skin }) } }}
        rename={async nickname => { await update({ command: 'nickname', nickname }) }} />}
    </>}
  </main>
}
