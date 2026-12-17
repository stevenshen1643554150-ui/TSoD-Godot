import { LobbyPreparation, useSelectedDeckArt } from './battleWarmup'
import { MenuMark } from './themes/Astrolabe'
import { Spark } from './themes/Spark'
import { HallAtmosphere } from './themes/HallAtmosphere'
import { currentLanguage, t } from './language'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { battleCatalog, collectionEntries, sampleDeck, viewTestSetup, type CollectionEntry } from '../data/collection'
import { shownIn, readDecks, writeDecks, type SavedDeck } from '../data/localDecks'
import { defaultExampleDecks, exampleDeckError, readExampleDecks, writeExampleDecks } from '../data/exampleDecks'
import type { MatchSeats, SeatControl } from '../engine/ai'
import { deckErrors, type DeckList } from '../engine/deck'
import { createOpeningMatch } from '../engine/game'
import type { DuelPlayerId, PlayerId } from '../engine/events'
import { controlledSide, type Catalog, type GameState } from '../engine/model'
import { createTesterMatch } from '../engine/tester'
import { Battle, BattlefieldEffectPreview, type LocalBattleSnapshot } from './App'
import { LocalTeamBattle, type LocalTeamSetup } from './LocalTeamBattle'
import { teamSeatLabels } from '../engine/teamBattle'
import { AudioSettings, QuickAudioSettings, QuickSettingsButton } from './AudioSettings'
import { ArcadeDock, GameNoticeStack, NoticeSettings, useArcadeDock } from './Arcade'
import { changeArcade, nextArcadePayout, noticePreferences, publicArcade, updateNoticePreference, type ArcadeAction, type JackpotNotice } from '../data/arcade'
import { readLegacyAudioPreferences, useApplyAudioProfile } from './audioMixer'
import { audioDefaults, updateAudioPreference, type AudioPreferenceKey } from '../data/audioPreferences'
import { MusicPlayerButton } from './MusicPlayer'
import { AppearanceSettings } from './AppearanceSettings'
import { GraphicsQualitySettings } from './GraphicsQualitySettings'
import { LanguageSettings } from './LanguageSettings'
import { SoundPreview } from './SoundPreview'
import { KeywordLayerPreview } from './KeywordLayerPreview'
import { EffectAssignmentsPanel } from './presentation/EffectAssignmentsPanel'
import { useGameConfirm } from './GameConfirm'
import { DeckBuilder } from './DeckBuilder'
import { CardTextEditor } from './CardTextEditor'
import { setLocalCardText } from './cardLanguage'
import type { CardTextSnapshot } from '../data/cardText'
import { animationStorageKey, storedAnimationSpeed } from '../data/animationSpeed'
import { AnimationSpeedControl } from './presentation/AnimationSpeedControl'
import { TurnTimerSettings } from './TurnTimerSettings'
import { OnlinePublisher, requestOnlinePublisher } from './OnlinePublisher'
import { OnlineRoom, OnlineSpectator, WalkablePlaza, type PlazaGameFocus, type PlazaTableFocus } from './OnlineLobby'
import { MatchFormatPicker } from './MatchFormatPicker'
import { transitionPage, type PageDirection } from './pageMotion'
import { onlineModeEntries, PlayModeMenu } from './OnlineModeEntry'
import type { TeamMode } from '../data/onlineTeam'
import { OnlineTeamMode } from './OnlineTeamMode'
import { MatchResumeDock, PlazaGameResumeDock } from './MatchResumeDock'
import { useLocalPlaza } from './useLocalPlaza'
import { loadLocalPlazaLayout } from './localPlazaLayout'
import { defaultPlazaLayout, plazaTableName, type PlazaLayout } from '../data/plazaLayout'
import { readActivity } from '../data/activity'
import { eligibleMatchGold, readMatchRewards } from '../data/matchRewards'
import { MatchRewardsEditor } from './MatchRewardsEditor'
import { matchIntroMs, type ActiveOnlineMatch, type MatchIntro as MatchIntroData, type RoomTicket, type TrainingTurnOrder } from '../data/onlineProtocol'
import { MatchIntro } from './MatchIntro'
import { openingFirstSeat } from '../engine/setup'
import { PlazaLayoutEditor } from './PlazaLayoutEditor'
import { ServerCapacityPanel } from './ServerCapacityPanel'
import { ServerIdleSettings } from './ServerIdleSettings'
import { ServerBotSearchSettings } from './ServerBotSearchSettings'
import { battleDeckGroups, DeckSelect } from './DeckSelect'
import { availableBotDecks, buildPlazaGuests } from '../data/plazaQueue'
import { ActivityEditor } from './ActivityEditor'
import { ArenaSettings } from './ArenaSettings'
import { ChallengeBrowser, ChallengeEditor } from './ChallengeMode'
import { challengeLevels, challengeOpponentSkin, challengeProgressKey, clearedChallenge, isProtectedChallenge, isPuzzle, nextChallengeLevel, readChallengeProgress, startChallenge,
  validateChallengePages, validateChallenges, visibleChallengeMap, type Challenge, type ChallengeMapPage } from '../data/challenges'
import { challengePrizes, settleChallengeClear } from '../data/challengeRewards'
import { ContentRestrictionsPanel } from './ContentRestrictionsPanel'
import { allowedSkin, bannedDeckCards, contentRestrictionsKey, effectiveContentRestrictions, readContentRestrictions,
  skinsAboveSexinessLimit, type ContentRestrictions, type LocalContentRestrictions } from '../data/contentRestrictions'
import { loadSkinClassifications, saveSkinClassifications, skinClassification,
  type SkinClassification, type SkinClassifications } from '../data/playerSkinClassification'
import { LogSettings } from './LogSettings'
import { readHiddenLogTypes, saveHiddenLogTypes } from './battleLog'
import { HintSettings } from './HintSettings'
import { evolvedSamples, loadEvolution, recordEnvironmentReviews, recordEvolution, saveEvolution, type EvolutionArchive } from '../data/evolutionArchive'
import { useEvolutionRun } from './useEvolutionRun'
import type { SimulationSample } from './ExperimentPanel'
import { UnitArtEditor, useUnitCropSave } from './unitArt'
import { GameCardArtEditor, useCardCropSave } from './GameCardArtwork'
import { PlayerSkinAvatar, PlayerSkinCropEditor, useSkinCropSave } from './PlayerSkin'
import { PlayerSkinCatalog } from './PlayerSkinCatalog'
import { defaultPlayerSkin, playerSkinName, registeredPlayerSkin, type PlayerSkinRegistry } from '../data/playerSkins'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { PendingPlayerSkins } from './PendingPlayerSkins'
import { aiPlayerName, type PlayerSkins } from './playerSkins'
import { availablePlayerSkin, setContentUnlocked, type Unlocks } from '../data/contentUnlocks'
import { ContentUnlockPanel } from './ContentUnlockPanel'
import { addNewCardPlayTime, awardAiMatch, deckShortages, drawNewCard, drawPrizes, economyStorageKey, equipPlayerTitle, recordAchievementMatch,
  recordForecastAchievements, recordMatch, recordNewCardPlay, recordSlotJackpot, surplusCards, tradeCard, type Inventory } from '../data/economy'
import type { ForecastMilestones } from '../data/forecastMilestones'
import { equipCosmetic } from '../data/playerCosmetics'
import { claimAchievement } from '../data/achievements'
import { BackpackScreen, CardTradeDialog, LotteryScreen } from './EconomyViews'
import { useEconomy } from './useEconomy'
import { emptyPlaza, plazaRoster, readBetNotice } from '../data/plaza'
import { localPlazaNoticeText, plazaSettlementText } from './plazaNoticeLanguage'
import { displayTableName } from './displayNames'
import { usePlazaScheduler } from './usePlazaScheduler'
import { defaultProfile, onboardingStep } from '../data/playerProfile'
import { currentMissions, grantMission, readMissionRewards, removeMission, replaceMission, type MissionState } from '../data/missions'
import { PlayerProfileDialog } from './PlayerProfileDialog'
import { LobbyMissionAccess, MissionTester, useMissionClock } from './MissionPanels'
import { missionActivity } from '../data/missionActivity'
import { resetLocalArchive } from '../data/localArchive'
import { clearedTutorialStage, createTutorialStage, isTutorialStage, nextTutorialStage, readTutorialStage, tutorialMap, tutorialOpponent, type TutorialStage } from '../data/tutorialCourse'
import { settleTutorialStage } from '../data/tutorialRewards'
import { WelcomeDialog } from './WelcomeDialog'
import { ReplayLibrary, ReplayLimitSetting } from './ReplayLibrary'
import { ReplayPlayer } from './ReplayPlayer'
import { AccountConsole } from './AccountConsole'
import { BattleConsoleSettings } from './BattleConsoleSettings'
import { BugReports } from './BugReports'
import { RatingTester } from './RatingTester'
import type { MatchReplay } from '../data/matchReplay'
import './profile.css'
import './replay.css'

const EvolutionLab = lazy(() => import('./EvolutionLab'))
const DeckTacticsPanel = lazy(() => import('./DeckTacticsPanel'))
const noLocalFriends = async () => []
const TeamTrainingPanel = lazy(() => import('./TeamTrainingPanel').then(module => ({ default: module.TeamTrainingPanel })))
const CardStatisticsPanel = lazy(() => import('./CardStatisticsPanel'))
const OnlineMatchStatisticsPanel = lazy(() => import('./OnlineMatchStatisticsPanel'))

const pageTitles = { menu: '大厅', play: '开始游戏', 'play-format': '对战人数', training: '训练模式', tutorial: '新手教学', challenge: '挑战', challengeEditor: '挑战关卡编辑器', builder: '套牌构筑', lottery: '抽奖', backpack: '背包', plaza: '广场', replay: '回放', settings: '游戏设置', dev: '开发测试', publish: '联机发布', examples: '管理示例套牌', unlocks: '皮肤解锁', pendingSkins: '卡牌与皮肤登记', artCrop: '卡绘取景' }
const releasePages = ['examples', 'pendingSkins', 'artCrop', 'challengeEditor'] as const
type Page = keyof typeof pageTitles
type Match = { catalog: Catalog; start: () => GameState; testerDeck?: DeckList; seats?: MatchSeats; skins?: PlayerSkins; profileSeat?: PlayerId; tutorialStage?: TutorialStage; challenge?: true; rewardLevel?: Challenge; resume?: LocalBattleSnapshot }
const logKey = 'dimension-summon.open-log'
const battleConsoleKey = 'dimension-summon.battle-console'
const ignoreSession = () => {}
const menu = [
  { to: 'play', label: pageTitles.play, description: '训练、匹配、排位、传统、活动和挑战', glyph: '◇' },
  { to: 'plaza', label: pageTitles.plaza, description: '走动、入座、下注和观战', glyph: '▦' },
  { to: 'builder', label: pageTitles.builder, description: '构筑套牌 · 查图鉴 · 买卖卡牌', glyph: '▤' },
  { to: 'lottery', label: pageTitles.lottery, description: '抽取牌手皮肤或卡牌', glyph: '✦' },
  { to: 'backpack', label: pageTitles.backpack, description: '查看和使用道具', glyph: '▣' },
  { to: 'replay', label: pageTitles.replay, description: '播放本机保存的对局录像', glyph: '▷' },
  { to: 'settings', label: pageTitles.settings, description: '调整对局显示和游戏音量', glyph: '⚙' },
] as const

function loadSettings() {
  try { return localStorage.getItem(logKey) === 'true' } catch { return false }
}

function loadSavedDecks(registry: PlayerSkinRegistry) {
  try { return { decks: readDecks(localStorage, undefined, registry), error: '' } } catch {
    return { decks: [], error: '无法读取本地套牌。' }
  }
}

function MatchPicker({ mode, unlocks, inventory, decks, examples, restrictions, onBuilder, onStart, onStartTeam }: {
  mode: 'solo' | 'team'
  unlocks: Unlocks; inventory: Inventory; decks: SavedDeck[]; examples: SavedDeck[]
  restrictions: ContentRestrictions
  onBuilder: () => void; onStart: (p1: SavedDeck, p2: SavedDeck, seats: MatchSeats, skins: PlayerSkins, firstSeat: DuelPlayerId) => void
  onStartTeam: (setup: LocalTeamSetup) => void
}) {
  const { registry } = usePlayerSkinRegistry()
  const [seats, setSeats] = useState<MatchSeats>({ p1: 'human', p2: 'ai' })
  const [turnOrder, setTurnOrder] = useState<TrainingTurnOrder>('first')
  const [p1, chooseP1] = useState('')
  const [p2, chooseP2] = useState('')
  const [fullField, setFullField] = useState(false)
  const [teamDecks, chooseTeamDecks] = useState<Partial<Record<PlayerId, string>>>({})
  const [teamControllers, setTeamControllers] = useState<LocalTeamSetup['controllers']>({
    p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai',
  })
  const canPlay = (deck: SavedDeck) => !deck.invalidCode && !deckErrors(battleCatalog, deck).length && !bannedDeckCards(deck, restrictions.cards).length
  const legalExamples = examples.filter(canPlay)
  const legalPersonal = decks.filter(deck => shownIn(deck, mode === 'team') && canPlay(deck) && !deckShortages(inventory, deck).length)
  const legal = [...legalPersonal, ...legalExamples]
  const blocked = decks.filter(deck => deckShortages(inventory, deck).length).length
  const banned = [...decks, ...examples].filter(deck => bannedDeckCards(deck, restrictions.cards).length).length
  const skinOf = (deck: SavedDeck) => allowedSkin(legalExamples.includes(deck)
    ? registeredPlayerSkin(deck.skin, registry) : availablePlayerSkin(unlocks, deck.skin, registry), restrictions.skins, defaultPlayerSkin)
  const first = legal.find(deck => deck.id === p1) ?? legal[0]
  const second = legal.find(deck => deck.id === p2) ?? (seats.p2 === 'ai' ? legalExamples[0] : undefined)
    ?? legal.find(deck => deck.id !== first?.id) ?? first
  const humanSeat = seats.p1 !== seats.p2 ? seats.p1 === 'human' ? 'p1' : 'p2' : undefined
  const firstSeat = humanSeat ? turnOrder === 'first' ? humanSeat : humanSeat === 'p1' ? 'p2' : 'p1' : openingFirstSeat
  const order = ['p1', 'p3', 'p2', 'p4'] as const
  const selected = order.map((seat, index) => legal.find(deck => deck.id === teamDecks[seat]) ??
    (legalExamples.length ? legalExamples[index % legalExamples.length] : legal[index % legal.length]))
  const localDeck = mode === 'team'
    ? selected[order.findIndex(seat => teamControllers[seat] === 'human')]
    : humanSeat === 'p2' ? second : first
  useSelectedDeckArt(localDeck)
  return <section className="lobby-panel match-picker" data-match-mode={mode}>
    {mode === 'team' ? (() => {
        const [left, right, enemyLeft, enemyRight] = selected
        return <>
          <h2>2v2</h2>
          <label><input type="checkbox" checked={fullField} onChange={event => setFullField(event.target.checked)} />
            {t('全场规则（测试）')}</label>
          <div className="match-seats">{order.map((seat, index) => <div className="match-seat" key={seat}>
            <h3>{teamSeatLabels[seat]}</h3>
            <label>{t('操控')} <select aria-label={teamSeatLabels[seat] + ' · ' + t('操控')} value={teamControllers[seat]}
              onChange={event => {
                const controller = event.target.value === 'human' ? 'human' : 'ai'
                setTeamControllers(previous => ({ ...previous, [seat]: controller }))
              }}>
              <option value="human">{t('真人')}</option><option value="ai">AI</option>
            </select></label>
            <DeckSelect label={teamSeatLabels[seat] + ' ' + t('套牌')} value={selected[index]?.id ?? ''} skinOf={skinOf}
              choose={id => chooseTeamDecks(previous => ({ ...previous, [seat]: id }))} groups={battleDeckGroups(legalPersonal, legalExamples)} />
          </div>)}</div>
          <div className="match-picker-actions">
            <button className="lobby-button accent" disabled={!left || !right || !enemyLeft || !enemyRight} onClick={() => {
              if (left && right && enemyLeft && enemyRight) onStartTeam({
                fullField, controllers: teamControllers, seed: Date.now(),
                decks: { p1: left, p3: right, p2: enemyLeft, p4: enemyRight },
                skins: { p1: skinOf(left), p3: skinOf(right), p2: skinOf(enemyLeft), p4: skinOf(enemyRight) },
              })
            }}>{t('进入战斗')}</button>
            <button className="lobby-button quiet" onClick={onBuilder}>{t('前往套牌构筑')}</button>
          </div>
        </>
      })() : <>
      <h2>1v1</h2>
      <div className="match-seats">
        {([
          { id: 'p1', label: '玩家一', choose: chooseP1, deck: first },
          { id: 'p2', label: '玩家二', choose: chooseP2, deck: second },
        ] as const).map(seat => {
          const skin = seat.deck ? skinOf(seat.deck) : undefined
          const skinLabel = skin ? '牌手皮肤 · ' + playerSkinName(skin, registry) : '选择套牌后显示牌手皮肤'
          return <div className="match-seat" key={seat.id}>
            <h3>{seat.label}</h3>
            <label>{t("操作方式")}<select aria-label={seat.label + t('操作方式')} value={seats[seat.id]} onChange={event => {
              const control = event.target.value as SeatControl
              setSeats(current => ({ ...current, [seat.id]: control }))
            }}><option value="human">{t("真人")}</option><option value="ai">AI</option></select></label>
            <DeckSelect label={seat.label + t('套牌')} value={seat.deck?.id ?? ''} choose={seat.choose} skinOf={skinOf}
              placeholder="暂无可对战套牌"
              groups={battleDeckGroups(legalPersonal, legalExamples)} />
            <div className="match-skin">
              {skin ? <PlayerSkinAvatar skin={skin} /> : <span className="player-skin-avatar match-skin-placeholder" aria-hidden="true">—</span>}
              <span className="match-skin-label" title={skinLabel}>{skinLabel}</span>
            </div>
          </div>
        })}
      </div>
      {blocked > 0 && <small>{t('{count} 套个人套牌的持有份数不足，可先使用示例套牌。', { count: blocked })}</small>}
      {banned > 0 && <small>{t('{count} 套套牌含暂时禁止使用的卡牌，无法出战。', { count: banned })}</small>}
      {humanSeat && <label>{t('先后手')} <select value={turnOrder} onChange={event => setTurnOrder(event.target.value === 'second' ? 'second' : 'first')}>
        <option value="first">{t('固定先手')}</option><option value="second">{t('固定后手')}</option>
      </select></label>}
      {seats.p1 !== seats.p2 && <p>{t('本地人机金币 ·')} {t('胜利 {win} · 失败 {loss} · 平局 {draw}', readMatchRewards().localAi)}</p>}
      <div className="match-picker-actions">
        <button className="lobby-button accent" disabled={!first || !second} onClick={() => {
          if (first && second) onStart(first, second, seats, { p1: skinOf(first), p2: skinOf(second) }, firstSeat)
        }}>{t("进入战斗")}</button>
        <button className="lobby-button quiet" onClick={onBuilder}>{t("前往套牌构筑")}</button>
      </div>
    </>}
  </section>
}

export function Lobby() {
  const [teamMatch, setTeamMatch] = useState<LocalTeamSetup>()
  const cropSaves = [useUnitCropSave(), useCardCropSave(), useSkinCropSave()]
  const pendingCrops = cropSaves.some(crop => crop.pending)
  const loadingCrops = cropSaves.some(crop => crop.busy)
  const cropDiskError = cropSaves.some(crop => crop.diskError)
  const cropDraftError = cropSaves.some(crop => crop.pending && crop.draftError)
  const { confirm } = useGameConfirm()
  const { registry, removedIds } = usePlayerSkinRegistry()
  const [page, setPage] = useState<Page>('menu')
  const [tutorialCleared, setTutorialCleared] = useState(false)
  const [tutorialReturnLevel, setTutorialReturnLevel] = useState<TutorialStage>()
  const [formatMode, setFormatMode] = useState<TeamMode>('ai')
  const [trainingFormat, setTrainingFormat] = useState<'solo' | 'team'>('solo')
  const [builderReturn, setBuilderReturn] = useState<'menu' | 'training'>('menu')
  const [onlinePort, setOnlinePort] = useState(5180)
  const publishing = page === 'publish'
  useEffect(() => {
    let active = true
    void requestOnlinePublisher<{ port: number }>({ command: 'server-port' }).then(({ port }) => {
      if (active && Number.isInteger(port) && port > 0 && port <= 65535) setOnlinePort(port)
    }).catch(() => undefined)
    return () => { active = false }
  }, [publishing])
  const onlineLobbyUrl = 'http://127.0.0.1:' + onlinePort + '/'
  const [registrationTab, setRegistrationTab] = useState<'cards' | 'skins'>('cards')
  const [cardText, setCardText] = useState<CardTextSnapshot>()
  const [cardTextError, setCardTextError] = useState('')
  const [cardTextDirty, setCardTextDirty] = useState(false)
  const cardTextRead = useRef(0)
  const applyCardText = useCallback((snapshot: CardTextSnapshot) => {
    cardTextRead.current++
    setLocalCardText(snapshot.entries)
    setCardText(snapshot)
    setCardTextError('')
  }, [])
  const loadCardText = useCallback(async () => {
    const reading = ++cardTextRead.current
    try {
      const snapshot = await requestOnlinePublisher<CardTextSnapshot>({ command: 'card-text-draft' })
      if (reading === cardTextRead.current) applyCardText(snapshot)
    } catch (failure) {
      if (reading === cardTextRead.current) setCardTextError(failure instanceof Error ? failure.message : '无法读取卡牌文案。')
    }
  }, [applyCardText])
  useEffect(() => { void loadCardText(); return () => { cardTextRead.current++ } }, [loadCardText])
  useEffect(() => {
    if (!cardTextDirty) return
    const verify = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', verify)
    return () => window.removeEventListener('beforeunload', verify)
  }, [cardTextDirty])
  const [trainingHost] = useState(() => {
    const host = document.createElement('div')
    host.style.display = 'contents'
    return host
  })
  const [trainingMounted, setTrainingMounted] = useState(false)
  const attachTraining = useCallback((slot: HTMLDivElement | null) => {
    if (!slot) return
    slot.append(trainingHost)
    setTrainingMounted(true)
    return () => trainingHost.remove()
  }, [trainingHost])
  const [replay, setReplay] = useState<MatchReplay>()
  const [catalogSection, setCatalogSection] = useState<'cards' | 'skins'>('cards')
  const [match, setMatch] = useState<Match | null>(null)
  const [pausedChallenge, setPausedChallenge] = useState<Match | null>(null)
  const [challengeIntro, setChallengeIntro] = useState<MatchIntroData>()
  useEffect(() => {
    if (!challengeIntro) return
    const timer = window.setTimeout(() => setChallengeIntro(undefined), Math.max(0, challengeIntro.deadline - Date.now()))
    return () => window.clearTimeout(timer)
  }, [challengeIntro])
  const [challengeLibrary, setChallengeLibrary] = useState<{
    levels: Challenge[]; protectedLevels: Challenge[]; pages: ChallengeMapPage[]; revision?: string; error: string
  }>({ levels: [], protectedLevels: [], pages: [], error: '' })
  const [challengeDeck, setChallengeDeck] = useState('')
  const [challengeReturnLevel, setChallengeReturnLevel] = useState<string>()
  const [challengeError, setChallengeError] = useState('')
  const [challengeDraft, setChallengeDraft] = useState<Challenge>()
  const [challengeProgress, setChallengeProgress] = useState(() => readChallengeProgress(localStorage))
  useEffect(() => {
    if (page !== 'challenge' && page !== 'challengeEditor' && page !== 'publish') return
    let cancelled = false
    void requestOnlinePublisher<{ levels: Challenge[]; pages?: unknown; revision: string }>({ command: 'challenge-drafts' }).then(drafts => {
      const pages = validateChallengePages(drafts.pages)
      // Retain existing challenge drafts so a reward that references a deleted skin can still be edited.
      const draftRegistry = [...registry, ...removedIds.map(id => ({ id, name: id, artwork: id, contentRating: null }))]
      if (!cancelled) {
        const levels = validateChallenges(drafts.levels, battleCatalog, pages, draftRegistry)
        setChallengeLibrary({ levels, protectedLevels: drafts.levels.filter(level => isProtectedChallenge(level.id)),
          pages, revision: drafts.revision, error: '' })
      }
    }).catch(error => {
      if (!cancelled) setChallengeLibrary({ levels: [], protectedLevels: [], pages: [], error: error instanceof Error ? error.message : '无法读取挑战关卡。' })
    })
    return () => { cancelled = true }
  }, [page, registry, removedIds])
  useEffect(() => {
    function refreshProgress(event: StorageEvent) {
      if (event.key === challengeProgressKey || event.key === null) setChallengeProgress(readChallengeProgress(localStorage))
    }
    window.addEventListener('storage', refreshProgress)
    return () => window.removeEventListener('storage', refreshProgress)
  }, [])
  const { economy, updateEconomy, transactEconomy } = useEconomy(registry)
  const arcadeDock = useArcadeDock()
  const [dismissedJackpots, setDismissedJackpots] = useState<string[]>([])
  const [localJackpots, setLocalJackpots] = useState<JackpotNotice[]>([])
  const notices = noticePreferences(economy.notices)
  const latestSlot = economy.arcade?.slots
  const jackpotName = (economy.profile ?? defaultProfile).nickname
  useEffect(() => {
    if (!latestSlot?.paid || latestSlot.tier !== 'jackpot') return
    setLocalJackpots(current => current.some(notice => notice.id === latestSlot.id) ? current
      : [...current.slice(-23), { id: latestSlot.id, name: jackpotName, payout: latestSlot.payout, at: latestSlot.finishAt }])
  }, [latestSlot, jackpotName])
  const arcadeDeadline = nextArcadePayout(economy.arcade)
  useEffect(() => {
    if (!Number.isFinite(arcadeDeadline)) return
    const timer = window.setTimeout(() => {
      void updateEconomy(current => {
        const next = changeArcade(current.arcade, current.coins, { type: 'collect' })
        return { next: next.arcade === current.arcade ? current : recordSlotJackpot({ ...current, coins: next.coins,
          arcade: next.arcade }, !!next.jackpot), result: undefined }
      }).catch(() => undefined)
    }, Math.max(0, arcadeDeadline - Date.now()) + 5)
    return () => clearTimeout(timer)
  }, [arcadeDeadline, updateEconomy])

  function playArcade(action: ArcadeAction) {
    return updateEconomy(current => {
      const next = changeArcade(current.arcade, current.coins, action)
      return { next: recordSlotJackpot({ ...current, coins: next.coins, arcade: next.arcade }, !!next.jackpot), result: undefined }
    })
  }
  const [legacyAudio] = useState(readLegacyAudioPreferences)
  const audioPreferences = economy.profile?.audio ?? legacyAudio ?? audioDefaults
  useApplyAudioProfile('local', audioPreferences)
  useEffect(() => {
    if (!legacyAudio || economy.profile?.audio) return
    void updateEconomy(current => current.profile?.audio ? { next: current, result: undefined } : {
      next: { ...current, profile: { ...(current.profile ?? defaultProfile), audio: legacyAudio } }, result: undefined,
    }).catch(() => {})
  }, [economy.profile?.audio, legacyAudio, updateEconomy])
  const onboarding = onboardingStep(economy.profile)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const missionTime = useMissionClock()
  const missions = currentMissions(economy.missions, missionTime)
  const [watching, setWatching] = useState<string>()
  const [plazaTeam, setPlazaTeam] = useState<{ room: string; spectating: boolean }>()
  const [plazaFocus, setPlazaFocus] = useState<PlazaTableFocus>()
  const [gameFocus, setGameFocus] = useState<PlazaGameFocus>()
  const [plazaTicket, setPlazaTicket] = useState<RoomTicket>()
  const [plazaMatch, setPlazaMatch] = useState<ActiveOnlineMatch>()
  const [plazaMatchCollapsed, setPlazaMatchCollapsed] = useState(false)
  const [plazaMatchPending, setPlazaMatchPending] = useState(false)
  const [plazaMatchError, setPlazaMatchError] = useState('')
  const [plazaLayout, setPlazaLayout] = useState<PlazaLayout>()
  const [plazaDeck, setPlazaDeck] = useState('')
  const [layoutFailed, setLayoutFailed] = useState(false)
  useEffect(() => {
    if (page !== 'plaza') { setLayoutFailed(false); return }
    if (plazaLayout || layoutFailed) return
    let closed = false
    void loadLocalPlazaLayout(() => closed).then(layout => {
      if (!closed && layout) setPlazaLayout(layout)
    }, () => { if (!closed) setLayoutFailed(true) })
    return () => { closed = true }
  }, [page, plazaLayout, layoutFailed])
  const [plazaError, setPlazaError] = useState('')
  const unlocks = economy.skins
  const [tradeEntry, setTradeEntry] = useState<CollectionEntry>()
  const [shopNotice, setShopNotice] = useState('')
  const [unlockStorageError, setUnlockStorageError] = useState(false)
  const [recommended, setRecommended] = useState<SavedDeck>()
  const [saved, setSaved] = useState(() => loadSavedDecks(registry))
  const [examples, setExamples] = useState(() => {
    try { return { decks: readExampleDecks(localStorage, registry), error: '' } } catch {
      return { decks: [] as SavedDeck[], error: '无法读取本地示例套牌。' }
    }
  })
  const [exampleRevision, setExampleRevision] = useState('')
  useEffect(() => {
    if (page !== 'examples' && page !== 'publish') return
    let active = true
    void requestOnlinePublisher<{ draft: { revision: string; decks: SavedDeck[] } | null }>({ command: 'shared-example-decks' })
      .then(({ draft }) => {
        if (!active || !draft) return
        setExampleRevision(draft.revision)
        setExamples({ decks: draft.decks, error: '' })
      }).catch(() => undefined)
    return () => { active = false }
  }, [page])
  const [restrictionSettings, setRestrictionSettings] = useState(() => readContentRestrictions())
  useEffect(() => {
    if (!publishing) return
    let active = true
    void requestOnlinePublisher<{ policy: LocalContentRestrictions | null }>({ command: 'shared-restriction-policy' })
      .then(({ policy }) => { if (active && policy) setRestrictionSettings(policy) }).catch(() => undefined)
    return () => { active = false }
  }, [publishing])
  useEffect(() => {
    const limit = readContentRestrictions().skinSexinessLimit
    if (limit === null) return
    void requestOnlinePublisher({ command: 'sync-legacy-skin-limit', limit }).catch(() => undefined)
  }, [])
  useEffect(() => {
    function syncRestrictions(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === contentRestrictionsKey || event.key === null)) {
        setRestrictionSettings(readContentRestrictions())
      }
    }
    window.addEventListener('storage', syncRestrictions)
    return () => window.removeEventListener('storage', syncRestrictions)
  }, [])
  const [skinClassifications, setSkinClassifications] = useState(() => loadSkinClassifications(localStorage))
  const [classificationChanges, setClassificationChanges] = useState<SkinClassifications>({})
  const pendingClassifications = Object.keys(classificationChanges).length > 0
  useEffect(() => {
    if (page !== 'pendingSkins' && page !== 'publish') return
    let active = true
    void requestOnlinePublisher<{ classifications: SkinClassifications }>({ command: 'shared-skin-classifications' }).then(({ classifications }) => {
      if (active) setSkinClassifications(current => ({ ...current, ...classifications }))
    }).catch(() => undefined)
    return () => { active = false }
  }, [page])
  const automaticBans = useMemo(() => skinsAboveSexinessLimit(registry, skinClassifications, restrictionSettings.skinSexinessLimit),
    [registry, skinClassifications, restrictionSettings.skinSexinessLimit])
  const restrictions = useMemo(() => effectiveContentRestrictions(restrictionSettings, automaticBans.map(skin => skin.id)),
    [restrictionSettings, automaticBans])
  const allowedPlazaExamples = useMemo(() => availableBotDecks(examples.decks, restrictions), [examples.decks, restrictions])
  const plazaGuests = useMemo(() => buildPlazaGuests(registry, restrictions, allowedPlazaExamples.length > 0), [registry, restrictions, allowedPlazaExamples.length])
  const roster = useMemo(() => plazaRoster(battleCatalog, examples.decks, defaultExampleDecks)
    .filter(deck => !bannedDeckCards(deck, restrictions.cards).length)
    .map(deck => ({ ...deck, skin: allowedSkin(registeredPlayerSkin(deck.skin, registry), restrictions.skins, defaultPlayerSkin) })),
  [examples.decks, registry, restrictions])
  const plazaScheduler = usePlazaScheduler(economy, updateEconomy, roster)
  const plaza = economy.plaza ?? emptyPlaza
  const personalPlazaChoices = saved.decks.filter(deck => !deck.invalidCode && !deckErrors(battleCatalog, deck).length &&
    !deckShortages(economy.owned, deck).length && !bannedDeckCards(deck, restrictions.cards).length)
  const plazaChoices = [...personalPlazaChoices, ...allowedPlazaExamples]
  const selectedPlazaDeck = plazaChoices.find(deck => deck.id === plazaDeck)?.id ?? plazaChoices[0]?.id ?? ''
  const plazaProfile = economy.profile ?? defaultProfile
  const { runtime: localPlaza, error: runtimeError } = useLocalPlaza(page === 'plaza' && !!plazaLayout, {
    layout: plazaLayout ?? defaultPlazaLayout, examples: examples.decks, registry, restrictions, transact: transactEconomy,
    activity: readActivity(),
    tipPercent: readMatchRewards().plazaTipPercent,
    title: economy.equippedTitle,
    update: updateEconomy, hasWagers: !!Object.keys(economy.plazaLedger?.wagers ?? {}).length,
    visitor: { name: plazaProfile.nickname, cosmetics: economy.cosmetics?.equipped, skin: allowedSkin(availablePlayerSkin(economy.skins, plazaProfile.avatarSkin, registry),
      restrictions.skins, defaultPlayerSkin) },
    selectDeck: id => {
      const deck = plazaChoices.find(item => item.id === id)
      if (!deck) throw new Error('请选择可对战的套牌。')
      const skin = allowedPlazaExamples.includes(deck) ? registeredPlayerSkin(deck.skin, registry)
        : availablePlayerSkin(economy.skins, deck.skin, registry)
      return { name: plazaProfile.nickname, skin: allowedSkin(skin, restrictions.skins, defaultPlayerSkin), deck, tier: 1 }
    },
  })
  const plazaMatchRoom = plazaMatch?.ticket.room
  const [plazaGame, setPlazaGame] = useState<ReturnType<NonNullable<typeof localPlaza>['readGame']>>()
  useEffect(() => {
    if (!localPlaza) return
    const sync = () => setPlazaGame(localPlaza.readGame())
    sync()
    const timer = window.setInterval(sync, 750)
    return () => window.clearInterval(timer)
  }, [localPlaza])
  useEffect(() => {
    if (!localPlaza || plazaTicket || page !== 'plaza' && !plazaMatchRoom) return
    const sync = () => setPlazaMatch(localPlaza.readMatch())
    sync()
    const timer = window.setInterval(sync, 750)
    return () => window.clearInterval(timer)
  }, [localPlaza, plazaTicket, page, plazaMatchRoom])
  const [logOpen, setLogOpen] = useState(loadSettings)
  const [battleConsole, setBattleConsole] = useState(() => localStorage.getItem(battleConsoleKey) === 'true')
  const [hiddenLogTypes, setHiddenLogTypes] = useState(readHiddenLogTypes)
  const [animationSpeed, setAnimationSpeed] = useState(storedAnimationSpeed)
  const [settingsError, setSettingsError] = useState('')
  const [quickSettings, setQuickSettings] = useState(false)
  const [builderDirty, setBuilderDirty] = useState(false)
  const [evolution, setEvolution] = useState(() => loadEvolution(battleCatalog))
  const evolutionArchive = useRef(evolution)
  const evolutionRun = useEvolutionRun(page === 'dev' && !(match || replay || watching || plazaTicket),
    report => updateEvolution('study' in report ? recordEvolution(evolutionArchive.current, report.study)
      : recordEnvironmentReviews(evolutionArchive.current, report.reviews, Date.now())))

  function updateEvolution(next: EvolutionArchive) {
    evolutionArchive.current = next
    setEvolution(next)
    try { saveEvolution(next); return true }
    catch { return false }
  }

  const simulationPool: SimulationSample[] = [
    ...examples.decks.map(deck => ({ ...deck, sampleSource: '示例套牌' as const })),
    ...saved.decks.map(deck => ({ ...deck, sampleSource: '个人套牌' as const })),
  ].filter(deck => !deck.invalidCode && !deckErrors(battleCatalog, deck).length)
  if (!simulationPool.length) simulationPool.push({ ...sampleDeck, name: '标准样本', sampleSource: '默认样本' })
  simulationPool.push(...evolvedSamples(evolution, simulationPool, id => collectionEntries.get(id)?.name ?? id))

  function editSkinClassification(artwork: string, next: SkinClassification) {
    const saved = skinClassification(artwork, skinClassifications)
    setClassificationChanges(current => {
      const changes = { ...current }
      if (next.gender === saved.gender && next.sexiness === saved.sexiness &&
          (next.englishName ?? '') === (saved.englishName ?? '')) delete changes[artwork]
      else changes[artwork] = next
      return changes
    })
  }

  useEffect(() => {
    if (page !== 'pendingSkins' && !pendingClassifications) return
    function warnAboutClassificationDraft(event: BeforeUnloadEvent) {
      const field = document.activeElement
      const editingScore = field instanceof HTMLInputElement && field.hasAttribute('data-skin-sexiness') &&
        (field.validity.badInput || field.value !== field.defaultValue)
      if (!pendingClassifications && !editingScore) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warnAboutClassificationDraft)
    return () => window.removeEventListener('beforeunload', warnAboutClassificationDraft)
  }, [page, pendingClassifications])

  async function go(next: Page, game?: PlazaGameFocus, direction: PageDirection = 'enter') {
    if (page === 'artCrop' && next !== page && pendingCrops && !await confirm({
      title: '取景有未保存的修改',
      description: cropDraftError ? '当前浏览器未能缓存草稿。刷新或关闭页面前请先保存取景。'
        : '草稿会留在此浏览器，下次进入可以继续。联机发布使用上一次写入游戏目录的取景。',
      confirmLabel: '暂时离开', cancelLabel: '继续编辑',
    })) return
    if (page === 'pendingSkins' && next !== page && pendingClassifications && !await confirm({
      title: '皮肤资料有未保存的修改',
      description: '草稿会保留在当前页面会话中。尺度禁用和联机发布继续使用上一次保存的分类。',
      confirmLabel: '暂时离开', cancelLabel: '继续编辑',
    })) return
    if (page === 'pendingSkins' && next !== page && cardTextDirty) {
      if (!await confirm({ title: '放弃未保存的卡牌文案？', description: '尚未保存的名称、描述和衍生牌链接会丢失。',
        confirmLabel: '放弃修改', cancelLabel: '继续编辑' })) return
      setCardTextDirty(false)
    }
    if (next === 'pendingSkins' && page !== next) { setRegistrationTab('cards'); void loadCardText() }
    if ((page === 'builder' || page === 'examples') && next !== page && builderDirty) {
      if (!await confirm({ title: '放弃套牌修改？', description: '当前套牌的修改尚未保存。', confirmLabel: '放弃修改' })) return
      setBuilderDirty(false)
    }
    if (page === 'plaza' && next !== page) {
      await localPlaza?.requestRoom({ command: 'plaza-leave' })
      setPlazaFocus(undefined)
    }
    if (next !== 'builder') setRecommended(undefined)
    else if (page !== 'builder') {
      setCatalogSection('cards')
      setBuilderReturn(page === 'training' ? 'training' : 'menu')
    }
    if (next !== 'challengeEditor') setChallengeDraft(undefined)
    if (next === 'challenge' && next !== page) setChallengeReturnLevel(undefined)
    const show = () => {
      setPage(next)
      setGameFocus(game)
      window.scrollTo(0, 0)
    }
    if (next === page) show()
    else await transitionPage(direction, show)
  }

  function persist(decks: SavedDeck[]) {
    try {
      writeDecks(localStorage, decks)
      setSaved({ decks, error: '' })
      return true
    } catch {
      setSaved(current => ({ ...current, error: '保存失败，请检查浏览器是否允许本地储存。' }))
      return false
    }
  }

  async function persistExamples(decks: SavedDeck[]) {
    try {
      const { draft } = await requestOnlinePublisher<{ draft: { revision: string; decks: SavedDeck[] } }>({
        command: 'save-shared-example-decks', revision: exampleRevision, decks,
      })
      setExampleRevision(draft.revision)
      setExamples({ decks: draft.decks, error: '' })
      try { writeExampleDecks(localStorage, draft.decks) } catch { /* The host draft is already saved. */ }
      return true
    } catch (failure) {
      setExamples(current => ({ ...current, error: (failure as Error).message }))
      return false
    }
  }

  function saveExample(deck: SavedDeck) {
    const error = exampleDeckError(deck, examples.decks)
    if (error) {
      setExamples(current => ({ ...current, error }))
      return false
    }
    const exists = examples.decks.some(item => item.id === deck.id)
    return persistExamples(exists ? examples.decks.map(item => item.id === deck.id ? deck : item) : [...examples.decks, deck])
  }

  function leaveBattle() {
    void transitionPage('back', () => {
      if (match?.rewardLevel) setChallengeReturnLevel(match.rewardLevel.id)
      setMatch(null)
      if (match?.tutorialStage) {
        setTutorialReturnLevel(tutorialCleared ? nextTutorialStage(match.tutorialStage) ?? match.tutorialStage : match.tutorialStage)
        setPage('tutorial')
      } else if (!match?.challenge && !match?.testerDeck) setPage('menu')
    })
  }

  const openReplay = (next: MatchReplay) => void transitionPage('enter', () => setReplay(next))
  const openPlazaMatch = (ticket: RoomTicket) => void transitionPage('enter', () => setPlazaTicket(ticket))

  const canPlayChallenge = (deck: SavedDeck) => !deck.invalidCode && !deckErrors(battleCatalog, deck).length &&
    !bannedDeckCards(deck, restrictions.cards).length
  const personalChallengeChoices = saved.decks.filter(deck => shownIn(deck, false) && canPlayChallenge(deck) && !deckShortages(economy.owned, deck).length)
  const exampleChallengeChoices = examples.decks.filter(canPlayChallenge)
  const challengeDeckOptions = [...personalChallengeChoices, ...exampleChallengeChoices]
  const selectedChallengeDeck = challengeDeckOptions.find(deck => deck.id === challengeDeck) ?? challengeDeckOptions[0]
  const availableChallenges = challengeLevels(challengeLibrary.levels, restrictions, [...challengeProgress, ...(economy.clearedChallenges ?? [])], registry, challengeLibrary.pages)
  const nextChallenge = match?.rewardLevel && nextChallengeLevel(availableChallenges, match.rewardLevel.id)
  const nextLocalLevel = nextChallenge && (nextChallenge.kind !== 'duel' || selectedChallengeDeck) &&
    !challengePrizes(nextChallenge.reward).some(prize => prize.type === 'skin' && removedIds.includes(prize.id))
    ? challengeLibrary.levels.find(level => level.id === nextChallenge.id) : undefined

  function playChallenge(level: Challenge, testing = false) {
    if (!testing && pausedChallenge) {
      setChallengeError('已有进行中的挑战。')
      return
    }
    if (!testing && availableChallenges.find(item => item.id === level.id)?.locked) {
      setChallengeError('通过前置关卡后解锁。')
      return
    }
    if (!testing && challengePrizes(level.reward).some(prize => prize.type === 'skin' && removedIds.includes(prize.id))) {
      setChallengeError('这关的首通奖励皮肤已删除，请先在挑战编辑器中更换奖励。')
      return
    }
    const selected = testing ? selectedChallengeDeck ?? sampleDeck : selectedChallengeDeck
    if (level.kind === 'duel' && !selected) { setChallengeError('请选择一套可用于对战的套牌。'); return }
    const seed = Date.now() >>> 0
    const skins = { p1: allowedSkin(level.kind === 'duel'
      ? availablePlayerSkin(unlocks, selectedChallengeDeck?.skin, registry) : defaultPlayerSkin, restrictions.skins, defaultPlayerSkin),
      p2: challengeOpponentSkin(level, restrictions, registry) }
    void transitionPage('enter', () => {
      if (!testing) {
        const profile = economy.profile ?? defaultProfile
        const avatar = allowedSkin(availablePlayerSkin(unlocks, profile.avatarSkin, registry), restrictions.skins, defaultPlayerSkin)
        const firstSeat = isPuzzle(level) ? level.scene.firstSeat : undefined
        const now = Date.now()
        setChallengeIntro({
          source: 'challenge', kind: level.kind, title: level.title, serverTime: now, deadline: now + matchIntroMs,
          first: (firstSeat ?? openingFirstSeat) === 'p1',
          self: { name: profile.nickname, skin: avatar, rank: null, winRate: null, title: economy.equippedTitle,
            avatarFrame: economy.cosmetics?.equipped?.frame },
          opponent: { name: aiPlayerName(skins.p2, registry), skin: skins.p2, computer: true, rank: null, winRate: null },
        })
      }
      setChallengeError('')
      setMatch({ catalog: battleCatalog, challenge: true, rewardLevel: testing ? undefined : level, seats: { p1: 'human', p2: 'ai' },
        skins,
        start: () => startChallenge(level, battleCatalog, seed, selected) })
    })
  }

  async function recordChallengeProgress(level: Challenge, state: GameState, id: string, playMs: number, forecast: ForecastMilestones) {
    return updateEconomy(current => {
      const credited = eligibleMatchGold(state, readMatchRewards().surrenderRewardRound) ? recordNewCardPlay(current, id, playMs) : current
      const timed = credited === current ? current : recordForecastAchievements(credited,
        state.winner === null ? 'draw' : state.winner === 'p1' ? 'win' : 'loss', forecast)
      if (!clearedChallenge(state)) return { next: timed, result: undefined }
      const progress = [...new Set([...readChallengeProgress(localStorage), ...(current.clearedChallenges ?? [])])]
      const settled = settleChallengeClear(timed, progress, level.id, level.reward, registry)
      return { next: settled.progress === progress ? settled.economy : { ...settled.economy, clearedChallenges: settled.progress },
        result: settled.granted && { challengeReward: settled.granted } }
    })
  }

  function startTutorial(stage: TutorialStage = 1) {
    if (stage > readTutorialStage(economy.tutorialStage) + 1) return
    const { skin } = tutorialOpponent(stage, 'Daniel')
    return transitionPage('enter', () => {
      setTutorialCleared(false)
      setPage('tutorial')
      setMatch({ catalog: battleCatalog, start: () => createTutorialStage(stage), seats: { p1: 'human', p2: 'ai' },
        skins: { p1: defaultPlayerSkin, p2: registeredPlayerSkin(skin, registry) }, tutorialStage: stage })
    })
  }

  async function resetArchive() {
    if (resetting || !await confirm({
      title: '重置所有档案？',
      description: '个人套牌、解锁内容、金币、昵称、任务、战绩及玩家设置都会恢复初始状态。此操作不可撤销。示例套牌及其皮肤、皮肤登记名册和卡绘取景会保留。',
      confirmLabel: '确认重置',
    })) return
    setResetting(true)
    setResetError('')
    try {
      const clear = () => resetLocalArchive(localStorage)
      if (navigator.locks) await navigator.locks.request(economyStorageKey, clear)
      else clear()
      window.location.replace(window.location.pathname)
    } catch {
      setResetError('无法重置本机档案，请检查浏览器存储权限。')
      setResetting(false)
    }
  }

  async function changeUnlocks(ids: readonly string[], unlocked: boolean) {
    try {
      await updateEconomy(current => ({
        next: { ...current, skins: setContentUnlocked(current.skins, ids, unlocked, registry) }, result: undefined,
      }))
      setUnlockStorageError(false)
    } catch { setUnlockStorageError(true) }
  }

  const toast = notices.all && <GameNoticeStack jackpot={notices.jackpot ? localJackpots : []}
    dismissed={dismissedJackpots} dismiss={id => setDismissedJackpots(current => [...current.slice(-23), id])}
    other={notices.plaza ? [...plaza.notices.filter(note => !note.read).map(note => ({
      id: 'plaza:' + note.id, title: t('金币奖励 · {table}', { table: displayTableName(plazaTableName({ id: note.table, ai: true })) }),
      text: localPlazaNoticeText(note), at: note.time,
      dismiss: () => { void updateEconomy(current => ({ next: readBetNotice(current, note.id), result: undefined }))
        .catch((failure: Error) => setPlazaError(failure.message)) },
    })), ...(economy.plazaLedger?.notices ?? []).map(note => ({
      id: 'plaza:' + note.room, title: t(note.outcome === 'tip' ? '广场对局小费' : '广场下注结算'), at: note.at ?? 0,
      text: plazaSettlementText(note.outcome, note.payout),
      dismiss: () => { void updateEconomy(current => ({
        next: current.plazaLedger ? { ...current, plazaLedger: { ...current.plazaLedger,
          notices: current.plazaLedger.notices.filter(other => other.room !== note.room) } } : current, result: undefined,
      })).catch((failure: Error) => setPlazaError(failure.message)) },
    }))] : []} />
  const saveAudio = (key: AudioPreferenceKey, value: boolean | number) => updateEconomy(current => ({
    next: { ...current, profile: { ...(current.profile ?? defaultProfile), audio: updateAudioPreference(current.profile?.audio ?? audioPreferences, key, value) } },
    result: undefined,
  }))
  const quickControls = <QuickSettingsButton open={() => setQuickSettings(true)} />
  const suspendedLevel = !match && !plazaTicket && !watching && !replay ? pausedChallenge?.rewardLevel : undefined
  const corner = <><MatchResumeDock activeMatch={!plazaTicket && !watching ? plazaMatch : undefined}
    matchCollapsed={plazaMatchCollapsed} onToggle={() => setPlazaMatchCollapsed(!plazaMatchCollapsed)}
    localChallenge={suspendedLevel && pausedChallenge ? {
      title: suspendedLevel.title,
      resume: async () => {
        if (builderDirty && !await confirm({ title: '放弃套牌修改？', confirmLabel: '放弃并回到对局' })) return
        await transitionPage('enter', () => {
          setBuilderDirty(false)
          setPage('challenge')
          setChallengeError('')
          setMatch(pausedChallenge)
          setPausedChallenge(null)
        })
      },
      discard: async () => {
        if (!await confirm({ title: '退出本次挑战？', confirmLabel: '退出挑战' })) return
        setPausedChallenge(null)
        setChallengeError('')
      },
    } : undefined}
    surrendering={plazaMatchPending} error={plazaMatchError} onReturn={openPlazaMatch} onSurrender={async ticket => {
      if (!localPlaza) return
      setPlazaMatchPending(true)
      setPlazaMatchError('')
      try {
        await localPlaza.requestRoom({ command: 'act', ticket, revision: -1, action: { type: 'SURRENDER', playerId: ticket.seat } })
        setPlazaMatch(localPlaza.readMatch())
      } catch (failure) { setPlazaMatchError(failure instanceof Error ? failure.message : String(failure)) }
      finally { setPlazaMatchPending(false) }
    }} />
    {plazaGame && page !== 'plaza' && !watching && <PlazaGameResumeDock game={plazaGame}
      resume={() => void go('plaza', { table: plazaGame.table })} />}
    <div className="game-corner">
    {toast}
    <ArcadeDock control={arcadeDock} state={publicArcade(economy.arcade, economy.coins)} coins={economy.coins} play={playArcade}
      activeBattle={!!(match || watching || replay || plazaTicket || plazaTeam)} />
  </div>{quickSettings && <QuickAudioSettings preferences={audioPreferences} save={saveAudio} close={() => setQuickSettings(false)}>
    <HintSettings quick />
  </QuickAudioSettings>}</>
  // The portal target stays the same when the development screen detaches it.
  function withTraining(screen: ReactNode) {
    return <>{screen}{trainingMounted && createPortal(
      <Suspense fallback={<p>{t("正在加载套牌战术分析…")}</p>}>
        <DeckTacticsPanel personal={saved.decks} examples={examples.decks} banned={restrictions.cards} />
        <TeamTrainingPanel personal={saved.decks} examples={examples.decks} banned={restrictions.cards} />
      </Suspense>, trainingHost,
    )}</>
  }

  if (replay) return withTraining(<><ReplayPlayer replay={replay} speed={animationSpeed} hiddenLogTypes={hiddenLogTypes}
    close={() => void transitionPage('back', () => setReplay(undefined))} headerControls={quickControls} />{corner}</>)
  if (localPlaza && plazaTeam) return withTraining(<><OnlineTeamMode key={plazaTeam.room} username="" decks={[]} speed={animationSpeed} hiddenLogTypes={hiddenLogTypes}
    activityOpen={readActivity().open} request={localPlaza.requestRoom} friends={noLocalFriends} plaza={plazaTeam}
    headerControls={quickControls} onExit={() => void transitionPage('back', () => setPlazaTeam(undefined))} />{corner}</>)
  if (localPlaza && watching) return withTraining(<><OnlineSpectator key={watching} room={watching} requestRoom={localPlaza.requestRoom} local
    speed={animationSpeed} logOpen={logOpen} hiddenLogTypes={hiddenLogTypes} onSessionLost={ignoreSession}
    resumeLocal={setPlazaTicket} headerControls={quickControls}
    onExit={table => void transitionPage('back', () => {
      setPlazaFocus(table === undefined ? undefined : { id: table })
      setWatching(undefined)
    })} />{corner}</>)
  if (localPlaza && plazaTicket) return withTraining(<><OnlineRoom key={plazaTicket.room} ticket={plazaTicket} requestRoom={localPlaza.requestRoom} local
    speed={animationSpeed} logOpen={logOpen} hiddenLogTypes={hiddenLogTypes} onSessionLost={ignoreSession} headerControls={quickControls}
    onExit={() => void transitionPage('back', () => {
      setPlazaMatch(localPlaza.readMatch())
      setPlazaMatchCollapsed(false)
      setPlazaMatchError('')
      setPlazaTicket(undefined)
      setPage('plaza')
    })} />{corner}</>)

  const surplus = page === 'builder' ? surplusCards(economy) : null

  if (challengeIntro) return withTraining(<MatchIntro intro={challengeIntro} onSkip={() => setChallengeIntro(undefined)} />)

  if (teamMatch) return withTraining(<><LocalTeamBattle key={teamMatch.seed} setup={teamMatch} catalog={battleCatalog} speed={animationSpeed} hiddenLogTypes={hiddenLogTypes}
    headerControls={quickControls} onExit={() => void transitionPage('back', () => {
      setTeamMatch(undefined)
      setPage('menu')
    })} />{corner}</>)
  const nextLesson = match?.tutorialStage && tutorialCleared ? nextTutorialStage(match.tutorialStage) : undefined
  if (match) return withTraining(<><Battle key={match.tutorialStage} mode="local" skins={match.skins ?? { p1: defaultPlayerSkin, p2: defaultPlayerSkin }} catalog={match.catalog} newMatch={match.start} testerDeck={match.testerDeck} tutorial={!!match.tutorialStage} tutorialStage={match.tutorialStage}
    tutorialSaving={!tutorialCleared} autoReturnToTutorial={match.tutorialStage === 1 && tutorialCleared} challenge={match.challenge}
    onNextTutorial={nextLesson ? match.tutorialStage === 1 ? leaveBattle : () => void startTutorial(nextLesson) : undefined}
    onNextChallenge={nextLocalLevel ? () => playChallenge(nextLocalLevel) : undefined}
    resume={match.resume} onSuspendChallenge={match.rewardLevel ? resume => void transitionPage('back', () => {
      setPausedChallenge({ ...match, resume })
      setMatch(null)
      setPage('menu')
    }) : undefined}
    localPlayer={{ seat: match.profileSeat ?? 'p1', nickname: (economy.profile ?? defaultProfile).nickname, title: economy.equippedTitle,
      avatarFrame: economy.cosmetics?.equipped?.frame }}
    seats={match.seats} onExit={leaveBattle} onFinish={match.rewardLevel ? (id, state, _durationMs, playMs, forecast) => recordChallengeProgress(match.rewardLevel!, state, id, playMs, forecast)
      : match.tutorialStage ? async (_id, state) => {
        const stage = match.tutorialStage!
        if (!clearedTutorialStage(stage, state)) return
        const reward = await updateEconomy(current => {
          const settled = settleTutorialStage(current, stage, registry)
          return { next: settled.economy, result: settled.granted }
        })
        setTutorialCleared(true)
        return reward && { challengeReward: reward }
      }
      : match.profileSeat ? (id, state, durationMs, playMs, forecast) => updateEconomy(current => {
      const seat = controlledSide(state, match.profileSeat!)
      const outcome = state.winner === null ? 'draw' : state.winner === seat ? 'win' : 'loss'
      const time = Date.now()
      if (match.seats?.p1 === 'human' && match.seats.p2 === 'human') {
        const timed = !current.rewarded.includes(id) && eligibleMatchGold(state, readMatchRewards().surrenderRewardRound)
          ? recordAchievementMatch(addNewCardPlayTime(current, playMs), outcome, forecast) : current
        return { next: recordMatch(timed, { id, time, outcome, durationMs, mode: 'local-duel' }), result: undefined }
      }
      const rewards = readMatchRewards()
      if (!eligibleMatchGold(state, rewards.surrenderRewardRound)) {
        return { next: recordMatch(current, { id, time, outcome, durationMs, mode: 'local-ai' }), result: undefined }
      }
      const result = awardAiMatch(current, id, outcome, time, missionActivity(state, seat, rewards.surrenderRewardRound), durationMs, rewards.localAi,
        readMissionRewards())
      return { next: result.economy === current ? current : recordAchievementMatch(addNewCardPlayTime(result.economy, playMs), outcome, forecast),
        result: { gold: result.gold, missionGold: result.missionGold } }
    }) : undefined} defaultLogOpen={logOpen} hiddenLogTypes={hiddenLogTypes} animationSpeed={animationSpeed}
    headerControls={quickControls} />{corner}</>)

  const changeMissions = (change: (state: MissionState) => MissionState) => updateEconomy(current => ({
    next: { ...current, missions: change(currentMissions(current.missions, Date.now())) }, result: undefined,
  }))
  const wordmark = <span className="lobby-wordmark"><span aria-hidden="true"><Spark /></span> {t("次元召唤")}</span>
  const playScreen = page === 'play' || page === 'play-format' || page === 'training' || page === 'tutorial' || page === 'challenge'
  const backPage = page === 'builder' ? builderReturn : playScreen && page !== 'play' ? 'play' : 'menu'
  const returnToLobby = page !== 'menu' && (page !== 'plaza' || !localPlaza) && <button className="lobby-button quiet lobby-back"
    data-click-sound="back" onClick={() => go(backPage, undefined, 'back')}>{t(backPage === 'play' ? '返回开始游戏' : backPage === 'training' ? '返回训练模式' : '返回大厅')}</button>
  return withTraining(<main className={'lobby ' + (page === 'menu' ? 'lobby-home' : page === 'play' || page === 'play-format' ? 'online-shell' : 'lobby-page') +
    (page === 'play-format' ? ' online-format-page' : page === 'challenge' || page === 'tutorial' ? ' challenge-lobby' : page === 'lottery' ? ' lottery-lobby' : page === 'settings' ? ' settings-page' : '')}
    data-lobby-screen={page}>
    <header className="lobby-top">
      {page === 'settings' || playScreen ? <div className="settings-nav">{wordmark}{returnToLobby}</div> : wordmark}
      {(page === 'publish' || page === 'unlocks') && <button className="lobby-button quiet lobby-back" data-click-sound="back" onClick={() => go('dev', undefined, 'back')}>{t("返回开发测试")}</button>}
      {releasePages.some(section => section === page) && <button className="lobby-button quiet lobby-back" data-click-sound="back" onClick={() => go('publish', undefined, 'back')}>{t("返回联机发布")}</button>}
      {page !== 'settings' && !playScreen && returnToLobby}
      <div className="lobby-account">
        <span className="coin-balance" aria-label={t("金币余额")}>{Math.round(economy.coins)} {t("金币")}</span>
        {page !== 'settings' && <button type="button" className={'lobby-button quiet' + (playScreen ? '' : ' profile-trigger')} aria-haspopup="dialog"
          onClick={() => setProfileOpen(true)}>{t("个人信息")}</button>}
        <MusicPlayerButton />
        {quickControls}
      </div>
    </header>
    {onboarding && <WelcomeDialog key={onboarding} step={onboarding}
      saveNickname={nickname => updateEconomy(current => ({
        next: { ...current, profile: { ...(current.profile ?? defaultProfile), nickname, onboarding: 'tutorial-choice' } }, result: undefined,
      }))}
      chooseTutorial={async start => {
        await updateEconomy(current => ({
          next: { ...current, profile: { ...(current.profile ?? defaultProfile), onboarding: 'complete' } }, result: undefined,
        }))
        if (start) await startTutorial()
      }} />}
    {profileOpen && page !== 'settings' && <PlayerProfileDialog profile={economy.profile ?? defaultProfile} rank={economy.rank}
      progression={{ economy, clearedChallengeCount: new Set([...challengeProgress, ...(economy.clearedChallenges ?? [])]).size,
        equip: id => updateEconomy(current => ({ next: equipPlayerTitle(current, id), result: undefined })),
        claim: id => updateEconomy(current => ({ next: claimAchievement(current,
          new Set([...readChallengeProgress(localStorage), ...(current.clearedChallenges ?? [])]).size, id, registry), result: undefined })) }}
      avatar={{ unlocks, excluded: restrictions.skins, save: skin => updateEconomy(current => ({
        next: { ...current, profile: { ...(current.profile ?? defaultProfile), avatarSkin: skin } }, result: undefined,
      })) }}
      close={() => setProfileOpen(false)} rename={nickname => updateEconomy(current => ({
        next: { ...current, profile: { ...(current.profile ?? defaultProfile), nickname } }, result: undefined,
      }))} />}
    {corner}

    {page === 'menu' ? <>
      <HallAtmosphere />
        <LobbyPreparation decks={saved.decks} />
      <section className="lobby-hero" aria-labelledby="lobby-title">
        <span className="lobby-mark" aria-hidden="true"><Spark /></span>
        <h1 id="lobby-title">{t("次元召唤")}</h1>
        {currentLanguage() === 'zh-CN' && <p>The Spark of Dimensions</p>}
      </section>
      <div className="lobby-menu-layout">
        <nav className="lobby-nav" aria-label={t("主菜单")}>
          {menu.map((item, index) => <button key={item.to} data-home-entry={item.to} className={'menu-entry' + (index === 0 ? ' menu-primary' : '')}
            data-click-sound="menu" onClick={() => go(item.to)}>
            <span aria-hidden="true" className="menu-icon"><MenuMark name={item.to} /></span>
            <span><strong>{t(item.label)}</strong><small>{t(item.description)}</small></span>
            <span aria-hidden="true" className="menu-arrow">›</span>
          </button>)}
        </nav>
        <LobbyMissionAccess missions={missions} rewards={readMissionRewards()}
          replace={id => changeMissions(state => replaceMission(state, id))} openArcade={arcadeDock.open} />
      </div>
      <footer className="lobby-footer"><span>{t("后台测试版")}</span>
        <button className="lobby-button quiet" data-click-sound="menu" onClick={() => go('dev')}>{t("开发测试")}</button>
      </footer>
    </> : <>
      {page !== 'plaza' && page !== 'builder' && page !== 'challenge' && page !== 'lottery' && page !== 'play' && page !== 'play-format' &&
        <h1 className="page-title"><MenuMark name={page}/>{t(pageTitles[page])}</h1>}
      {page === 'publish' && <OnlinePublisher decks={examples.decks} registry={registry} pendingCrops={pendingCrops}
        pendingClassifications={pendingClassifications}
        challengeCount={challengeLibrary.revision === undefined ? undefined : challengeLibrary.levels.length}
        toolbarItems={releasePages.map(section => <button key={section} type="button" className="lobby-button"
          onClick={() => go(section)}>{pageTitles[section]}</button>)}
        renderRestrictions={(online, stale) =>
          <ContentRestrictionsPanel online={online} stale={stale} restrictions={restrictionSettings} registry={registry} automaticBans={automaticBans} save={async next => {
            await requestOnlinePublisher({ command: 'save-shared-restriction-policy', policy: next })
            localStorage.setItem(contentRestrictionsKey, JSON.stringify(next))
            setRestrictionSettings(next)
          }} />}>
        <TurnTimerSettings />
        <ActivityEditor decks={examples.decks} test={(activity, mode) => {
          const own = selectedChallengeDeck ?? sampleDeck
          const configured = mode === 'pve' ? examples.decks.find(deck => deck.id === activity.opponentId) : undefined
          const opponent = configured ?? (activity.rule === 'controlSwap' ? examples.decks.find(deck =>
            deck.units.join(',') !== own.units.join(',')) : undefined) ?? examples.decks[0]
          const firstSeat = mode === 'pve' && Math.random() < .5 ? 'p2' : 'p1'
          void transitionPage('enter', () => setMatch({ catalog: battleCatalog, seats: { p1: 'human', p2: mode === 'pve' ? 'ai' : 'human' },
            ...(activity.rule === 'controlSwap' && { skins: { p1: defaultPlayerSkin, p2: registeredPlayerSkin('Daniel', registry) } }),
            start: () => createOpeningMatch(battleCatalog, { p1: own,
              p2: opponent ?? sampleDeck }, Date.now() >>> 0, { activityRule: activity.rule, firstSeat, groupedOpening: true }) }))
        }} />
        <ArenaSettings />
        <MatchRewardsEditor />
        <EffectAssignmentsPanel catalog={battleCatalog} Battlefield={BattlefieldEffectPreview} />
        <PlazaLayoutEditor onSaved={setPlazaLayout} guests={plazaGuests} localQueue={localPlaza?.service} />
        <ServerIdleSettings />
        <ServerBotSearchSettings />
        <ServerCapacityPanel />
      </OnlinePublisher>}
      {page === 'challenge' && <ChallengeBrowser map={visibleChallengeMap(availableChallenges, challengeLibrary.pages)} returnLevel={challengeReturnLevel}
        error={challengeError || challengeLibrary.error} deckPicker={<DeckSelect pageSize={4} label={t("出战套牌")} value={selectedChallengeDeck?.id ?? ''}
          groups={battleDeckGroups(personalChallengeChoices, exampleChallengeChoices)} choose={setChallengeDeck}
          skinOf={item => allowedSkin(availablePlayerSkin(unlocks, item.skin, registry), restrictions.skins, defaultPlayerSkin)} />} start={id => {
          const level = challengeLibrary.levels.find(item => item.id === id)
          if (level) playChallenge(level)
        }} />}
      {page === 'challengeEditor' && <>
        {challengeLibrary.error && <p role="alert">{challengeLibrary.error}</p>}
        {challengeLibrary.revision === undefined ? !challengeLibrary.error && <p role="status">{t("正在读取关卡…")}</p> :
          <ChallengeEditor levels={challengeLibrary.levels} pages={challengeLibrary.pages} examples={[...examples.decks, ...saved.decks]} draft={challengeDraft}
            test={level => { setChallengeDraft(level); playChallenge(level, true) }}
          persist={async (levels, pages) => {
            const cleanPages = validateChallengePages(pages)
            const clean = validateChallenges(levels, battleCatalog, cleanPages, registry)
            const saved = await requestOnlinePublisher<{ revision: string }>({ command: 'save-challenge-drafts', revision: challengeLibrary.revision,
              levels: clean.map(level => challengeLibrary.protectedLevels.find(original => original.id === level.id) ?? level), pages: cleanPages })
            setChallengeLibrary({ ...challengeLibrary, levels: clean, pages: cleanPages, revision: saved.revision, error: '' })
            setChallengeDraft(undefined)
          }} />}
      </>}
      {page === 'builder' && <>
        <div className="catalog-heading">
          <h1 className="page-title"><MenuMark name={page}/>{t(pageTitles[page])}</h1>
          <div className="catalog-sections" role="group" aria-label={t("构筑与图鉴")}>
            <button type="button" className="lobby-button" aria-pressed={catalogSection === 'cards'}
              onClick={() => setCatalogSection('cards')}>{t("卡牌与构筑")}</button>
            <button type="button" className="lobby-button" aria-pressed={catalogSection === 'skins'}
              onClick={() => setCatalogSection('skins')}>{t("牌手皮肤")}</button>
          </div>
          {catalogSection === 'cards' && <p className="page-note">{t("随从按构筑中的左、中、右顺序放置。")}</p>}
        </div>
        <div className="builder-workspace" hidden={catalogSection !== 'cards'}>
          {saved.error && <p role="alert">{saved.error}</p>}
          <div className="card-shop-controls">
            <button type="button" className="lobby-button" disabled={!surplus?.copies} onClick={async () => {
              try {
                const result = await updateEconomy(current => {
                  const sale = surplusCards(current)
                  return { next: sale.economy, result: sale }
                })
                if (result.copies) setShopNotice('已出售 ' + result.copies + ' 张多余卡牌，获得 ' + result.coins + ' 金币。')
              } catch (error) { setShopNotice(error instanceof Error ? error.message : '出售失败。') }
            }}>{t("一键出售")}{surplus?.copies ? ' · ' + t('{count} 张', { count: surplus.copies }) : ''}</button>
            {shopNotice && <p role="status">{shopNotice}</p>}
          </div>
          <DeckBuilder unlocks={unlocks} inventory={economy.owned} decks={saved.decks} examples={examples.decks} restrictions={restrictions}
            simulationPool={simulationPool} recommendDeck initialDraft={recommended} onDirtyChange={setBuilderDirty} openTrade={setTradeEntry}
            save={deck => persist(saved.decks.some(current => current.id === deck.id)
              ? saved.decks.map(current => current.id === deck.id ? deck : current) : [...saved.decks, deck])}
            remove={id => persist(saved.decks.filter(deck => deck.id !== id))} />
        </div>
        {catalogSection === 'skins' && <PlayerSkinCatalog unlocks={unlocks} />}
        {tradeEntry && <CardTradeDialog entry={tradeEntry} economy={economy} close={() => setTradeEntry(undefined)}
          trade={(id, action) => updateEconomy(current => ({ next: tradeCard(current, id, action), result: undefined }))} />}
      </>}
      {page === 'examples' && <>
        <p className="page-note">保存后会出现在构筑的示例套牌列表中。</p>
        {examples.error && <p role="alert">{examples.error}</p>}
        <DeckBuilder unlocks={unlocks} inventory={economy.owned} editingExamples decks={examples.decks} restrictions={restrictions} onDirtyChange={setBuilderDirty} save={saveExample}
          remove={id => persistExamples(examples.decks.filter(deck => deck.id !== id))} />
      </>}
      {page === 'backpack' && <BackpackScreen economy={economy} openLottery={() => void go('lottery')}
        equip={(kind, id) => updateEconomy(current => ({ next: { ...current, cosmetics: equipCosmetic(current.cosmetics, kind, id) }, result: undefined }))} />}
      {page === 'lottery' && <LotteryScreen economy={economy} excludedSkins={restrictions.skins} drawWithTicket={pack => updateEconomy(current => {
        const result = drawNewCard(current, pack)
        return { next: result.economy, result: [result.prize] }
      })} draw={(packs, times) => updateEconomy(current => {
        const result = drawPrizes(current, registry.filter(skin => !restrictions.skins.includes(skin.id)), packs, times)
        return { next: result.economy, result: result.prizes }
      })} />}
      {page === 'plaza' && <>
        {localPlaza ? <WalkablePlaza balance={economy.coins} examples={examples.decks} allowedDecks={plazaChoices}
          deck={selectedPlazaDeck} requestRoom={localPlaza.requestRoom} focusTable={plazaFocus} gameFocus={gameFocus} headerControls={quickControls}
          activeMatch={plazaMatch} activityOpen={readActivity().open}
          onMatch={openPlazaMatch} onWatch={room => void transitionPage('enter', () => setWatching(room))}
          onTeam={(room, spectating) => void transitionPage('enter', () => setPlazaTeam({ room, spectating }))}
          onSessionLost={ignoreSession} onBalanceChange={ignoreSession} leave={() => void go('menu', undefined, 'back')}
          modeHref={mode => onlineLobbyUrl + '?mode=' + mode}
          deckPicker={(disabled, team, selected) => <DeckSelect label={t("出战套牌")} value={selected} disabled={disabled}
            groups={battleDeckGroups(personalPlazaChoices.filter(d => shownIn(d, team)), allowedPlazaExamples)} choose={setPlazaDeck}
            placeholder={plazaChoices.length ? t('选择套牌') : t('暂无可对战套牌')}
            skinOf={item => allowedSkin(allowedPlazaExamples.some(deck => deck.id === item.id) ? registeredPlayerSkin(item.skin, registry)
              : availablePlayerSkin(economy.skins, item.skin, registry), restrictions.skins, defaultPlayerSkin)} />} /> : layoutFailed ? <div role="alert">
                <p>{t("广场布局读取失败，请重试。")}</p>
                <button className="lobby-button" onClick={() => setLayoutFailed(false)}>{t("重试")}</button>
              </div> : !runtimeError && <p role="status">{t("正在进入本地广场…")}</p>}
        {(runtimeError || plazaError) && <p className="profile-error" role="alert">{runtimeError || plazaError}</p>}
        {plazaScheduler.error && <button type="button" className="lobby-button" onClick={plazaScheduler.resume}>{t("继续广场结算")}</button>}
      </>}
      {page === 'pendingSkins' && <>
        <div className="catalog-sections" role="group" aria-label={t("卡牌与皮肤登记")}>
          <button type="button" className="lobby-button" aria-pressed={registrationTab === 'cards'} onClick={() => setRegistrationTab('cards')}>随从牌与游戏牌</button>
          <button type="button" className="lobby-button" aria-pressed={registrationTab === 'skins'} onClick={() => setRegistrationTab('skins')}>牌手皮肤登记</button>
        </div>
        <div hidden={registrationTab !== 'cards'}><CardTextEditor snapshot={cardText} error={cardTextError} reload={loadCardText}
          onSaved={applyCardText} onDirty={setCardTextDirty} /></div>
        <div hidden={registrationTab !== 'skins'}><PendingPlayerSkins classifications={skinClassifications}
          classificationChanges={classificationChanges} editClassification={editSkinClassification}
          saveClassifications={async () => {
            const { classifications } = await requestOnlinePublisher<{ classifications: SkinClassifications }>({
              command: 'save-shared-skin-classifications', classifications: classificationChanges,
            })
            setSkinClassifications(current => ({ ...current, ...classifications }))
            try { saveSkinClassifications(localStorage, classifications) } catch { /* The host draft is already saved. */ }
            setClassificationChanges({})
          }} /></div>
      </>}
      {page === 'replay' && <ReplayLibrary open={openReplay} />}
      {page === 'artCrop' && <>
        <div className="lobby-panel art-crop-save">
          <button type="button" className="lobby-button accent" disabled={loadingCrops || (!pendingCrops && !cropDiskError)}
            onClick={() => void Promise.all(cropSaves.filter(crop => crop.pending || crop.diskError).map(crop => crop.save()))}>
            保存全部取景
          </button>
          <span role="status">{loadingCrops ? (pendingCrops ? '正在同步取景…' : '正在读取已保存的取景…')
            : cropDiskError ? (pendingCrops ? '保存失败，未保存的修改已保留。' : '无法读取游戏目录里的取景，可重试。')
            : pendingCrops ? '有未保存的修改。' : '取景已保存到游戏目录，重置玩家档案时会保留。'}
            {cropDraftError && ' 浏览器未能缓存草稿，关闭或刷新页面前请先保存。'}</span>
        </div>
        <UnitArtEditor units={collectionEntries} /><GameCardArtEditor /><PlayerSkinCropEditor />
      </>}
      {page === 'unlocks' && <ContentUnlockPanel unlocks={unlocks} storageError={unlockStorageError} onChange={changeUnlocks} />}
      {page === 'play' && <PlayModeMenu activityOpen={readActivity().open} choose={mode => {
        if (mode === 'tutorial') setTutorialReturnLevel(undefined)
        if (mode === 'challenge' || mode === 'tutorial') return void go(mode)
        setFormatMode(mode)
        void go('play-format')
      }} />}
      {page === 'play-format' && <MatchFormatPicker key={formatMode} label={t(onlineModeEntries[formatMode][0]) + ' · ' + t('对战人数')}
        soloDisabled={formatMode === 'activity' && !readActivity().open}
        teamDisabled={formatMode === 'activity' && !readActivity().open}
        choose={format => {
          if (formatMode !== 'ai') {
            const query = new URLSearchParams({ mode: formatMode, format: format === 'solo' ? '1v1' : '2v2' })
            window.open(onlineLobbyUrl + '?' + query, '_blank', 'noopener')
            return
          }
          setTrainingFormat(format)
          void go('training')
        }} />}
      {page === 'tutorial' && <ChallengeBrowser tutorial map={tutorialMap(economy.tutorialStage, registeredPlayerSkin('Daniel', registry))}
        returnLevel={String(tutorialReturnLevel ?? nextTutorialStage(economy.tutorialStage) ?? economy.tutorialStage)} start={id => {
          const stage = Number(id)
          if (isTutorialStage(stage)) void startTutorial(stage)
        }} />}
      {page === 'training' && <MatchPicker mode={trainingFormat} unlocks={unlocks} inventory={economy.owned} decks={saved.decks}
        examples={examples.decks} restrictions={restrictions} onBuilder={() => go('builder')}
        onStartTeam={setup => void transitionPage('enter', () => setTeamMatch(setup))}
        onStart={(p1, p2, seats, skins, firstSeat) => void transitionPage('enter', () => {
          setMatch({ catalog: battleCatalog, seats, skins,
            profileSeat: seats.p1 === 'human' ? 'p1' : seats.p2 === 'human' ? 'p2' : undefined,
            start: () => createOpeningMatch(battleCatalog, { p1, p2 }, Date.now(), { firstSeat, groupedOpening: true }) })
        })} />}
      {page === 'settings' && <div className="studio-preferences"><div><section className="lobby-panel settings-panel">
        <h2>{t("对局显示")}</h2>
        <label><input type="checkbox" checked={logOpen} onChange={event => {
          setLogOpen(event.target.checked)
          try {
            localStorage.setItem(logKey, String(event.target.checked))
            setSettingsError('')
          } catch { setSettingsError('设置已应用到本次会话。浏览器未能保存设置。') }
        }} /> {t("默认展开对局日志")}</label>
        <div className="animation-speed-setting"><span>{t("战斗动画")}</span>
          <AnimationSpeedControl value={animationSpeed} onChange={speed => {
            setAnimationSpeed(speed)
            try {
              localStorage.setItem(animationStorageKey, speed)
              setSettingsError('')
            } catch { setSettingsError('设置已应用到本次会话。浏览器未能保存设置。') }
          }} />
        </div>
        {settingsError && <p role="alert">{settingsError}</p>}
      </section><LogSettings hidden={hiddenLogTypes} onSave={types => {
        saveHiddenLogTypes(types)
        setHiddenLogTypes(types)
      }} /><LanguageSettings /><GraphicsQualitySettings /><AudioSettings preferences={audioPreferences} save={saveAudio}
      /></div><div><AppearanceSettings /><BattleConsoleSettings enabled={battleConsole} toggle={enabled => {
        localStorage.setItem(battleConsoleKey, String(enabled))
        setBattleConsole(enabled)
      }} open={() => void transitionPage('enter', () => setMatch({ catalog: battleCatalog, testerDeck: viewTestSetup.deck,
        start: () => createTesterMatch(battleCatalog, viewTestSetup.deck, viewTestSetup.seed) }))} />
      <NoticeSettings values={economy.notices} save={(key, value) => updateEconomy(current => ({
        next: { ...current, notices: updateNoticePreference(current.notices, key, value) }, result: undefined,
      }))} /><HintSettings /></div></div>}
      {page === 'dev' && <><nav className="lobby-panel dev-panel" aria-label={t("联机发布")}>
        <button className="lobby-button accent" onClick={() => go('publish')}>{t("联机发布")}</button>
        <a className="lobby-button" href={onlineLobbyUrl} target="_blank" rel="noopener">{t('打开本机联机大厅')}</a>
      </nav>
      <AccountConsole updateEconomy={updateEconomy} challengeProgress={challengeProgress} />
      <hr className="dev-tools-divider" />
      <BugReports open={openReplay} />
      <section className="lobby-panel dev-panel">
        <button className="lobby-button" onClick={() => go('challengeEditor')}>{t("挑战关卡编辑器")}</button>
        <button className="lobby-button" onClick={() => go('unlocks')}>{t("皮肤解锁")}</button>
        <button className="lobby-button" onClick={() => void transitionPage('enter', () => setMatch({ catalog: battleCatalog,
          testerDeck: viewTestSetup.deck, start: () => createTesterMatch(battleCatalog, viewTestSetup.deck, viewTestSetup.seed) }))}>
          {t('事件测试')}
        </button>
        <button type="button" className="lobby-button quiet" disabled={resetting} onClick={() => { void resetArchive() }}>{t("重置所有档案")}</button>
        <p className="profile-error archive-reset-status" role="alert">{resetError}</p>
      </section>
      <RatingTester />
      <ReplayLimitSetting />
      <MissionTester missions={missions} grant={id => changeMissions(state => grantMission(state, id))}
        remove={id => changeMissions(state => removeMission(state, id))} />
      <div ref={attachTraining} style={{ display: 'contents' }} />
      <Suspense fallback={<p>{t("正在加载卡牌统计…")}</p>}><CardStatisticsPanel /></Suspense>
      <Suspense fallback={<p>{t('正在加载联机对局统计…')}</p>}><OnlineMatchStatisticsPanel /></Suspense>
      <section className="lobby-panel ai-tools" aria-label={t("AI 构筑迭代")}>
        <details><summary>{t("AI 构筑迭代")}</summary>
          <Suspense fallback={<p>{t("正在加载构筑工具…")}</p>}>
            <EvolutionLab archive={evolution} run={evolutionRun} examples={examples.decks} bannedCards={restrictions.cards} onArchive={updateEvolution} onBuild={deck => {
              go('builder')
              setRecommended({ ...deck, id: crypto.randomUUID(), name: 'AI 迭代套牌' })
            }} />
          </Suspense>
        </details>
      </section>
      <SoundPreview /><KeywordLayerPreview catalog={battleCatalog} /><EffectAssignmentsPanel catalog={battleCatalog} Battlefield={BattlefieldEffectPreview} /></>}
    </>}
  </main>)
}
