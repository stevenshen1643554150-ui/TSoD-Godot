import { useBattleMenu, useDragMotion, useDragPreview } from './battleInteraction'
import { useBattleArt } from './battleWarmup'
import { LocalTeamBattle } from './LocalTeamBattle'
import { CipherMuteOverlay } from './CipherMuteOverlay'
import { PageLayer } from './pageLayer'
import { Spark } from './themes/Spark'
import { t, useLanguage } from './language'
import { LifeChange } from './starTable/LifeChange'
import { StarTable } from './starTable/StarTable'
import { useLandscapeViewport } from './useLandscapeViewport'
import { DraggedUnitFace } from './DraggedUnitFace'
import { UnitStats } from './PrintedStat'
import { UnitActionControls, UnitActionLabel, UnitAttackCount } from './UnitActionControls'
import { displayCardName } from './cardLanguage'
import { memo, useCallback, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { battleCatalog, gameCardArt, sampleDeck } from '../data/collection'
import type { ChallengeReward } from '../data/challengeRewards'
import { clearedChallenge } from '../data/challenges'
import { newCardPlaySegment } from '../data/economy'
import type { PlayerTitle } from '../data/playerTitles'
import type { FrameId } from '../data/playerCosmetics'
import { noteForecast, type ForecastMilestones } from '../data/forecastMilestones'
import { displayBattlePlayerName, displayChallengeReward, displaySkinName } from './displayNames'
import { validate } from '../engine/actions'
import { handPlayHighlight } from './handPlayHighlight'
import { currentAttack, currentAttackLimit } from '../engine/auras'
import { BurdenStrip } from './BurdenStrip'
import { act, createMatch, legalActions } from '../engine/game'
import { readAiPolicy } from '../engine/aiPolicy'
import { chooseMatchAiAction, initialAiDeck } from '../engine/matchAi'
import { decisionOwner, explainAiActions, humanSeats, type MatchSeats } from '../engine/ai'
import { localAiExperience } from './localAiTraining'
import type { DeckList } from '../engine/deck'
import type { PlayerId } from '../engine/events'
import { forecastPosition } from '../engine/positionForecast'
import { declineCipherOption, isWaitingOnOpponentCipher, timedTurnView, timeoutViewOption, viewOperation, viewOptionRole, visibleViewOptions, type PendingView } from '../engine/view'
import { UnitArt } from './unitArt'
import { controlledSide, currentHealthValue, energyGainLimit, eventsWithControl, handLimitOf, hasHandEdgeLock, laneName, lanes, maxHealthValue, other, roundNumber, statLabel, targetIdOf, unitAt,
  type Action, type Catalog, type GameState, type Player, type Unit } from '../engine/model'
import { DisplayCardArt, GameCardPicture, cardGlyph, cardType, previewOfCard, unitPreviewDetails, unitStateLabel, useBattleCardPreview, type BattlePreviewBinding, type PreviewBinding } from './CardPreview'
import { unitArtworkId } from './unitArtworkId'
import { useGameConfirm } from './GameConfirm'
import { buildReplay, packReplayAnimation, type ReplayTape } from '../data/matchReplay'
import type { MatchIncident, OnlineFrame, SpectatorOpeningView, SpectatorVisibility } from '../data/onlineProtocol'
import { ReplayExport } from './ReplayLibrary'
import { CardMarks, cardMarksOf } from './CardMarks'
import { EventTester } from './EventTester'
import { CardPileWindow, DiscardButton, discardContents } from './DiscardPile'
import { BattleEffects, BattleHealthEdge, BattlefieldRewindVisual, CardShowcase, ControlSwapVisual, DiceRollVisual, skinTakeoverOf, SurrenderVisual, useBattlePlayback, type AttackPose } from './presentation/playback'
import { createPresentationRecorder, handSlot, portraitAnchor, zone, type PresentationStep } from './presentation/records'
import { SpectatorTurnNotice } from './SpectatorTurnNotice'
import { OperationLimitNotice } from './OperationLimitNotice'
import { animationSpeedFactors, type AnimationSpeed } from '../data/animationSpeed'
import { AnimationSpeedControl } from './presentation/AnimationSpeedControl'
import { RatingBreakdown } from './RankedRating'
import type { RatingResult } from '../data/rank'
import { finishPhoto, retainFinishMoments, type FinishPhoto } from './presentation/finishPhoto'
import { BattleResultPhoto } from './BattleResultPhoto'
import { matchOutcome, matchResultDetails } from './matchResult'
import { MatchOutro } from './MatchOutro'
import { cipherPrompt, isConcealedUnit } from './battleVisibility'
import { readTurnTimes, rewindTurnTime, timeForTurn, useTurnClock, type TimerMode } from './turnClock'
import { explainHint, readHints } from './battleHints'
import { avalonOrderLabel, playerDetails, unitAttributesText, unitDetails, type AvalonOrder, type CharacterStatus } from './unitDetails'
import { StatusStrip, UnitSidebar } from './UnitSidebar'
import { KeywordReference } from './KeywordReference'
import { LinkedCardDescription } from './CollectionDetails'
import { CharacterAttackBadges, CharacterKeywordAuras, CharacterKeywordLayers, CharacterStatusBadges } from './CharacterKeywordLayers'
import { useKeywordAnimationClock } from './useKeywordAnimationClock'
import { DiceOdds } from './DiceOdds'
import { DeckPeek } from './DeckPeek'
import { PlayerSkinAvatar } from './PlayerSkin'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { defaultPlayerSkin, type PlayerSkinId } from '../data/playerSkins'
import { aiPlayerName, seatNames, type PlayerNames, type PlayerSkins } from './playerSkins'
import { battleOutcomeRows, createLogTokenizer, damageLogCard, damageLogImpacts, damageLogKind, describeDamageLog, describeLogEvent, indexLogEvents, isBattleLogRow, logCardOf, logImpacts, logPilePlacement, logTurnOwners, logTurnTint, logUnitOf, openingHandLogIds, type LogKind } from './battleLog'
import { BattleLogOverlay } from './BattleLogOverlay'
import { BattleLogFace } from './BattleLogFace'
import { OpeningHandGroups, SpectatorOpeningHands } from './OpeningHandGroups'
import { StevenGuide, useTutorialGuide } from './BattleTutorial'
import { getTutorialLesson, TutorialLesson } from './TutorialLesson'
import { tutorialProgress } from '../data/tutorial'
import { clearedTutorialStage, isGuidedTutorial, matchesTutorialAction, tutorialCourseStep, type TutorialStage } from '../data/tutorialCourse'
import { TutorialCourseGuide } from './TutorialCourseGuide'
import { TutorialSpotlight } from './TutorialSpotlight'
import { ruleLessons, type RuleLessonId } from '../data/tutorialRules'
import { TutorialRules } from './TutorialRules'
import { useStevenAdvice } from './stevenAdvicePreference'
import { displayActionTone, ViewOptionArt } from './ViewOptionArt'
import { BattleIcon, ConcealedUnitIcon } from './BattleIcon'
import { BattleLogMaterial } from './BattleLogMaterial'
import { MusicPlayerButton } from './MusicPlayer'
import { playBattleSound } from './clickSound'
import { useCountdownTick } from './useCountdownTick'
import { battleCardBounds, containsDropPoint, crossedDragThreshold, dragCardCenter, handFanAngle, releaseOffset, swapDropRect, unitDragAction, type BattleRelease } from './battleGestures'
import { BattleDropGuides, aboveHandDropRect, dropViewport, intersectDropRect, type DropGuide } from './BattleDropGuides'
import { useBattleLogScroll } from './useBattleLogScroll'
import { animateChoiceWindow } from './choiceMotion'
import { RewardReveal } from './RewardReveal'

const BattlePlayerNames = createContext<PlayerNames>(seatNames)
const unitActionSounds = { ATTACK: 'attack', ENTER: 'enter', SWAP: 'swap', ACTIVE_SKILL: 'skill' } as const
const BattleCatalog = createContext<Catalog>(battleCatalog)
type Selection = { kind: 'unit' | 'hand' | 'image'; id: string } | null
type UnitDragFace = { artId: string; tone?: string; status: Unit['status']; sleep: number; attack: number | '∞'; health: string }
type DragSubject = { kind: 'hand'; id: string; tray: HTMLElement; outsideHand?: boolean; swipeToScroll: boolean } | { kind: 'unit'; id: string; face: UnitDragFace }
type BattleDrag = DragSubject & { pointer: number; source: HTMLElement; startX: number; startY: number; moved: boolean;
  grabOffset: { x: number; y: number }; width: number; height: number }
type DraggedCard = { kind: DragSubject['kind']; id: string; x: number; y: number; outsideHand: boolean;
  center: { x: number; y: number }; width: number; height: number;
  unit?: UnitDragFace; returnTo?: { x: number; y: number; scale: number } }

function RequiredActionNotice({ player }: { player: Player }) {
  const order = player.avalonOrders?.at(-1)
  const orderKey = order && (order.id ?? order.ownTurn + ':' + order.type)
  const [notice, setNotice] = useState<{ key: number | string; order: AvalonOrder }>()
  useEffect(() => {
    if (!order || order.fulfilled || orderKey === undefined) return
    setNotice({ key: orderKey, order })
    const timer = window.setTimeout(() => setNotice(undefined), 3200)
    return () => window.clearTimeout(timer)
  }, [orderKey])
  if (!notice || notice.key !== orderKey || order?.fulfilled) return null
  return <div className="required-action-notice" key={notice.key} role="status">
    <small>{displayCardName('抗命意味着毁灭', 'avalon-9')}</small>
    <strong>{avalonOrderLabel(notice.order, player.ownTurns)}</strong>
  </div>
}

function HandHud({ player, state, showDiceOdds }: { player: Player; state: GameState; showDiceOdds?: boolean }) {
  const playerName = useContext(BattlePlayerNames)
  const catalog = useContext(BattleCatalog)
  const energyCells = Math.max(0, Math.min(player.energyLimit ?? 7, player.energyCap))
  const maximumEnergy = energyGainLimit(state, player)
  const energyLimitLabel = Number.isFinite(maximumEnergy) ? maximumEnergy : '∞'
  const maxHealthWidth = Math.max(0, Math.min(40, player.maxHealth)) / 40
  const visibleHealth = Math.max(0, player.health)
  const healthFill = player.maxHealth > 0 ? Math.max(0, Math.min(1, player.health / player.maxHealth)) : 0
  const energy = <div className="hero-energy" data-battle-anchor={zone(player.id, 'energy')} data-expanded-energy={player.energyLimit === 15 || undefined}
    role="img" aria-label={t('能量 {energy}，回合上限 {cap}，可达到 {limit}', { energy: player.energy, cap: player.energyCap, limit: energyLimitLabel })}>
    <span className="hero-energy-cells" aria-hidden="true">
      {Array.from({ length: energyCells }, (_, index) => <i key={index} data-filled={index < player.energy || undefined} />)}
    </span>
    <span className="hero-energy-label" aria-hidden="true"><b>{player.energy}</b>/{player.energyCap}（{energyLimitLabel}）</span>
  </div>
  const resources = <div className="energy-burden">
    {energy}
    <BurdenStrip player={player} state={state} catalog={catalog} name={playerName[player.id]} />
  </div>
  return <div className="hand-hud" aria-label={t('{player}的战斗资源', { player: playerName[player.id] })}>
    <div className="hero-life" data-critical={healthFill <= .25 || undefined} role="img" aria-label={`生命 ${visibleHealth} / ${player.maxHealth}`}>
      <span className="hero-life-label" aria-hidden="true"><BattleIcon name="heart" /><b>{visibleHealth}</b>/{player.maxHealth}</span>
      <span className="hero-life-space" aria-hidden="true">
        <span className="hero-life-track" data-life-seat={player.id} style={{ width: maxHealthWidth * 100 + '%', '--lanterns': Math.max(1, player.maxHealth) } as CSSProperties}>
          <i style={{ width: healthFill * 100 + '%' }} />
          <LifeChange seat={player.id} health={player.health} maximum={player.maxHealth} />
        </span>
      </span>
    </div>
    {showDiceOdds ? <div className="portrait-energy-row">{resources}<DiceOdds player={player} /></div> : resources}
  </div>
}

function PlayerPiles({ player, viewer, onOpenDiscard }: {
  player: Player
  viewer: Player['id']
  onOpenDiscard: () => void
}) {
  const catalog = useContext(BattleCatalog)
  const playerName = useContext(BattlePlayerNames)
  const discard = discardContents(player.discard)
  return <dl className="resources">
    <DeckPeek player={player} viewer={viewer} catalog={catalog} ownerName={playerName[player.id]} />
    <div className="hero-pile">
      <dt><DiscardButton owner={player.id} ownerName={playerName[player.id]} cards={discard} catalog={catalog} onOpen={onOpenDiscard} /></dt>
      <dd>{discard.length}</dd>
    </div>
  </dl>
}

function PlayerPanel({ player, skin, avatarFrame, viewer, enemy, status, aimingCard, onTarget, validTarget, onOpenDiscard, takeover, defeat, phonePortrait }: {
  player: Player
  skin: PlayerSkinId
  avatarFrame?: FrameId
  viewer: Player['id']
  enemy: boolean
  status: CharacterStatus
  aimingCard: boolean
  onTarget?: () => void
  validTarget?: boolean
  onOpenDiscard?: () => void
  phonePortrait?: boolean
  takeover?: ReturnType<typeof skinTakeoverOf>
  defeat?: boolean
}) {
  const playerName = useContext(BattlePlayerNames)
  const { registry } = usePlayerSkinRegistry()
  const portraitName = player.battleSkin ? displaySkinName(player.battleSkin, registry) : playerName[player.id]
  const skinLabel = player.battleSkin ? undefined : displaySkinName(skin, registry)
  const crest = <><PlayerSkinAvatar skin={player.battleSkin ?? skin} frame={avatarFrame} className="crest" battleAnchor={portraitAnchor(player.id)}>
    <CharacterKeywordAuras keywords={status.keywords} aimingCard={aimingCard} />
    <CharacterAttackBadges keywords={status.keywords} />
    <CharacterKeywordLayers keywords={status.keywords} />
  </PlayerSkinAvatar>
    {phonePortrait ? enemy && <span className="portrait-cipher-count" data-battle-anchor={zone(player.id, 'cipher')}>
      <span className="sr-only">{t('密文')} </span>
      <BattleIcon name="cipherSeal" />{player.ciphers.length}
      {player.ciphers.map(card => <span key={card.id} className="cipher-count-anchor" aria-hidden="true" data-battle-anchor={card.id} />)}
    </span> : <span className="hero-label"><strong title={portraitName}>
      <span className="hero-name-current">{portraitName}</span>
      {takeover && <span className="hero-name-outgoing" aria-hidden="true">
        {takeover.cue.previousSkin ? displaySkinName(takeover.cue.previousSkin, registry) : playerName[player.id]}
      </span>}
    </strong>
      {skinLabel && <small>{skinLabel}</small>}
    </span>}</>
  return <section data-battle-anchor={player.id} aria-label={t('{player}牌手信息', { player: playerName[player.id] })}
    className={'player-panel ' + (enemy ? 'enemy-hud' : 'friendly-hud')}>
    <div className="hero-heading" data-skin-takeover={takeover ? '' : undefined} data-battle-animation={takeover ? '' : undefined}
      data-portrait-defeat={defeat || undefined}
      style={takeover ? { '--takeover-time': takeover.duration + 'ms' } as CSSProperties : undefined}>
      {onTarget
        ? <button className={'hero-id hero-target' + (validTarget ? ' target' : '')} data-action-ui data-click-sound={validTarget ? 'confirm' : 'blocked'} data-hand-drop-target={player.id}
            onClick={onTarget} aria-label={t('选择{player}为目标', { player: playerName[player.id] })}>{crest}</button>
        : <div className="hero-id" data-hand-drop-target={player.id}>{crest}</div>}
      {!phonePortrait && <DiceOdds player={player} />}
    </div>
    {onOpenDiscard && <PlayerPiles player={player} viewer={viewer} onOpenDiscard={onOpenDiscard} />}
  </section>
}

function ImageZone({ player, enemy, onImage, actionsDisabled, imageSelected, tutorialFocus, dropReady, preview }: {
  player: Player
  enemy: boolean
  onImage?: () => void
  actionsDisabled?: boolean
  imageSelected?: boolean
  tutorialFocus?: boolean
  dropReady?: boolean
  preview: PreviewBinding
}) {
  const catalog = useContext(BattleCatalog)
  const placedImage = player.image
  const image = placedImage && catalog.cards[placedImage.card.definitionId]
  const imagePreview = image && placedImage
    ? preview(placedImage.card.id, previewOfCard(image,
      t('{card} · {count} 耐久', { card: t('影像'), count: placedImage.durability }), placedImage.card)) : undefined
  const imageContents = <>
    <span className="support-image-art">
      {image && <GameCardPicture cardId={image.id} glyph={cardGlyph.image} />}
      {placedImage && <CardMarks marks={cardMarksOf(placedImage.card)} />}
      {placedImage && <span className="durability" aria-label={t('{count} 耐久', { count: placedImage.durability })}>
        <b>{placedImage.durability}</b><span>{t("耐久")}</span>
      </span>}
    </span>
    {image && <strong className="support-image-name">{displayCardName(image.name, image.id)}</strong>}
  </>
  return <section className="image-zone" data-side={enemy ? 'enemy' : 'friendly'} data-empty={!image || undefined}
    aria-label={enemy ? t('上方影像') : t('下方影像')}>
    <div className="image-zone-card" data-battle-anchor={zone(player.id, 'image')} data-support-drop={dropReady || undefined}>{image && (onImage
      ? <button data-battle-anchor={placedImage?.card.id} className={'image-button card-surface' + (imageSelected ? ' selected' : '')} data-card-tone="image" data-action-ui data-click-sound="image"
          {...imagePreview} aria-label={t('{card} · {count} 耐久', { card: displayCardName(image.name, image.id), count: placedImage?.durability })}
          aria-expanded={!!imageSelected} aria-disabled={actionsDisabled || undefined} data-tutorial-focus={tutorialFocus || undefined}
          onClick={actionsDisabled ? undefined : onImage}>{imageContents}</button>
      : <div className="image-box card-surface" data-card-tone={image?.type} data-click-sound={image ? 'image' : undefined} data-battle-anchor={placedImage?.card.id}
          tabIndex={0} {...imagePreview}>{imageContents}</div>)}</div>
  </section>
}

function CipherZone({ player, enemy, hideCiphers = enemy, spectating = false, compact = false, preview, dropReady,
  onCipherPrompt, mutedCipherIds = player.mutedCipherIds, cipherPromptDisabled }: {
  player: Player
  enemy: boolean
  hideCiphers?: boolean
  spectating?: boolean
  compact?: boolean
  preview: PreviewBinding
  dropReady?: boolean
  onCipherPrompt?: (cardId: string, ask: boolean) => void
  mutedCipherIds?: readonly string[]
  cipherPromptDisabled?: boolean
}) {
  const catalog = useContext(BattleCatalog)
  const playerName = useContext(BattlePlayerNames)
  const ownCiphers = hideCiphers ? [] : player.ciphers.map(card => catalog.cards[card.definitionId])
  const cipherLabel = hideCiphers ? (enemy ? '对手的隐藏密文' : 'AI 的隐藏密文') : spectating ? t('{player}的密文', { player: playerName[player.id] }) : '我的密文'
  const cipherOverview = ownCiphers.length === 1 ? previewOfCard(ownCiphers[0], undefined, player.ciphers[0]) : {
    name: cipherLabel,
    caption: '已布置 ' + ownCiphers.length + ' 张',
    description: ownCiphers.map(card => card.name).join('、') + '\n将鼠标移到已布置的密文上查看说明。',
    tone: 'cipher' as const,
    glyph: cardGlyph.cipher,
  }
  return <section className="support-zone cipher-zone"
    aria-label={t('{player}的密文', { player: playerName[player.id] })} data-click-sound={ownCiphers.length ? 'cipher' : undefined} tabIndex={ownCiphers.length ? 0 : undefined}
        {...(ownCiphers.length ? preview(player.id + '-cipher-zone', cipherOverview) : undefined)}
        onPointerEnter={undefined}>
        <ul className="cipher-slots" aria-label={cipherLabel} data-battle-anchor={zone(player.id, 'cipher')}>
          {Array.from({ length: 4 }, (_, index) => {
            const card = player.ciphers[index]
            const definition = ownCiphers[index]
            const label = definition ? displayCardName(definition.name, definition.id) : t(card ? '已布置隐藏密文' : '空')
            const muted = !!(card && mutedCipherIds?.includes(card.id))
            const toggle = definition && card && onCipherPrompt
            const art = card && <span className={'cipher-slot-art' + (compact ? ' card-surface' : '')}
              data-card-tone={compact ? 'cipher' : undefined} data-battle-anchor={compact ? card.id : undefined}>
                {!definition ? <span className="sealed-cipher"><BattleIcon name="lock" /></span>
                  : <GameCardPicture cardId={definition?.id} glyph="◇" />}
                {definition && <CardMarks marks={cardMarksOf(card)} />}
              </span>
            return <li key={index} data-battle-anchor={compact ? undefined : card?.id}
              className={card ? compact ? 'occupied' : 'occupied card-surface' : ''} data-empty={!card || undefined}
              data-support-drop={dropReady && index === player.ciphers.length || undefined}
              data-card-tone={card && !compact ? 'cipher' : undefined} data-cipher-visible={definition ? '' : undefined}
              tabIndex={definition && !toggle ? 0 : undefined}
              {...(definition && card ? preview(card.id, previewOfCard(definition, undefined, card)) : undefined)}>
              {toggle ? <button type="button" className="cipher-card-toggle" data-action-ui
                disabled={cipherPromptDisabled} aria-label={t('询问「{card}」', { card: label })} aria-pressed={!muted}
                onPointerDown={event => event.stopPropagation()}
                onClick={() => toggle(card.id, muted)}>
                {art}
                {muted && <CipherMuteOverlay />}
              </button> : art}
              {card && <span className={definition ? 'cipher-slot-name' : 'sr-only'}>{label}</span>}
            </li>
          })}
        </ul>
  </section>
}

const boardArtFallback = <span className="sigil">◇</span>

function BoardRow({ state, player, viewer, enemy = false, landscape = false, concealUndeployed = enemy, selectedId, targetIds, onUnit, onUnitPointer, draggedId, tutorialFocus,
  targeting, aimingCard, sweeping, preview, attackPoses }: {
  state: GameState
  player: Player
  viewer?: PlayerId
  enemy?: boolean
  landscape?: boolean
  concealUndeployed?: boolean
  selectedId?: string
  targetIds: ReadonlySet<string>
  onUnit?: (unit: Unit) => void
  onUnitPointer?: (event: PointerEvent<HTMLElement>, unit: Unit) => void
  draggedId?: string
  tutorialFocus?: string
  targeting: boolean
  aimingCard: boolean
  sweeping: ReadonlySet<string>
  preview: BattlePreviewBinding
  attackPoses: ReadonlyMap<string, AttackPose>
}) {
  const catalog = useContext(BattleCatalog)
  const playerName = useContext(BattlePlayerNames)
  const language = useLanguage()
  const readings = useMemo(() => new Map(player.units.filter(unit => !isConcealedUnit(unit, concealUndeployed))
    .map(unit => [unit, { details: unitDetails(unit, state, catalog, viewer), attack: statLabel(currentAttack(state, player, unit, catalog)) }])),
    [player, state, catalog, viewer, concealUndeployed, language])
  return <div className={'battle-row ' + (enemy ? 'enemy-row' : 'friendly-row')} data-battle-seat={player.id}
    data-attacking-row={player.units.some(unit => attackPoses.has(unit.id)) || undefined}
    aria-label={t('{player}战斗槽', { player: playerName[player.id] })}>
    {lanes.map(lane => {
      const unit = unitAt(player, lane)
      const swapLane = enemy ? undefined : lane
      if (!unit) return <div key={lane} className="slot-wrap empty-slot" data-swap-lane={swapLane} data-battle-lane={lane}><span>{t('{lane} · 空', { lane: t(laneName[lane] + '路') })}</span></div>
      if (isConcealedUnit(unit, concealUndeployed)) {
        const target = targetIds.has(unit.id)
        const label = t('{lane}，未公开随从', { lane: t(laneName[lane] + '路') })
        return <div key={unit.id} className="slot-wrap" data-swap-lane={swapLane} data-battle-lane={lane}>
          <div className="slot">
            <div className={'unit-card concealed-unit' + (target ? ' target' : '')} data-battle-anchor={unit.id} data-hand-drop-target={unit.id}
              data-unit-concealed aria-label={targeting && onUnit ? undefined : label}>
              <ConcealedUnitIcon />
              {targeting && onUnit && <button className="slot-hit" data-action-ui data-click-sound={target ? 'confirm' : 'blocked'}
                aria-label={label} onClick={() => onUnit(unit)} />}
            </div>
          </div>
        </div>
      }
      const { details, attack } = readings.get(unit)!
      const attackPose = attackPoses.get(unit.id)
      const selected = selectedId === unit.id
      const target = targetIds.has(unit.id)
      const cardClass = 'unit-card card-surface' + (selected ? ' selected' : '') + (target ? ' target' : '')
      const definition = catalog.units[unit.definitionId]
      const equipment = unit.plugin
      const plugin = equipment && catalog.cards[equipment.card.definitionId]
      const { onFocus, onBlur, 'aria-describedby': describedBy, ...pointerPreview } =
        preview(unit.id, unit.id)
      const selectable = !!onUnit
      const health = statLabel(currentHealthValue(unit)) + '/' + statLabel(maxHealthValue(unit))
      const statsLabel = t('攻击 {attack}，生命 {health}', { attack, health })
      const label = [t(laneName[lane] + '路'), unitStateLabel(unit), displayCardName(definition.name, definition.id), ...details.skillLimits, statsLabel].join(' · ')
      const stats = <UnitStats attack={attack} health={health} heart={landscape} />
      const pluginBadge = plugin && equipment && <span className="unit-plugin" data-battle-anchor={equipment.card.id}
        data-unit-targeting={targeting || undefined} tabIndex={0} aria-label={equipment.durability === null
          ? t('{card} · {count} 耐久', { card: displayCardName(plugin.name, plugin.id), count: '∞' }) : t('{name} · 耐久 {current}/{max}', {
          name: displayCardName(plugin.name, plugin.id), current: equipment.durability, max: equipment.maxDurability ?? '∞',
        })} {...preview(equipment.card.id, previewOfCard(plugin,
          t('插件') + ' · ' + (equipment.durability === null ? '∞' : equipment.durability + '/' + equipment.maxDurability), equipment.card))}>
        <GameCardPicture cardId={plugin.id} glyph={cardGlyph.plugin} />
        <small aria-hidden="true">{equipment.durability ?? '∞'}</small>
      </span>
      const influences = landscape && details.influences.map(name => displayCardName(t(name))).join(t('、'))
      return <div key={unit.id} className={'slot-wrap' + (selected ? ' expanded' : '')} data-swap-lane={swapLane} data-battle-lane={lane}>
        <div className="slot">
          <div {...pointerPreview} className={cardClass} data-card-tone={definition.appearance} data-unit-status={unit.status} data-battle-anchor={unit.id} data-hand-drop-target={unit.id}
            data-unit-lane={lane} data-unit-dragged={draggedId === unit.id || undefined} data-tutorial-focus={tutorialFocus === unit.id || undefined}
            data-attack-pose={attackPose?.phase} data-release-windup={attackPose?.phase === 'windup' && !!attackPose.release || undefined}
            data-contact-ms={attackPose?.phase === 'contact' ? attackPose.contactAt : undefined}
            style={attackPose?.phase === 'contact' ? {
              '--attack-x': attackPose.x + 'px', '--attack-y': attackPose.y + 'px',
            } as CSSProperties : attackPose?.release ? {
              '--attack-x': attackPose.release.x + 'px', '--attack-y': attackPose.release.y + 'px',
            } as CSSProperties : undefined}
            tabIndex={selectable ? undefined : 0} aria-describedby={selectable ? undefined : describedBy} aria-label={selectable ? undefined : label}
            onFocus={selectable ? undefined : onFocus} onBlur={selectable ? undefined : onBlur}>
            <canvas className="table-piece" aria-hidden="true" />
            <span className="piece-foil" aria-hidden="true"><span className="piece-hit-light" /></span>
            <CharacterKeywordAuras piece keywords={details.keywords} aimingCard={aimingCard}>
              {!landscape && <CharacterAttackBadges keywords={details.keywords} sweeping={sweeping.has(unit.id)} />}
            </CharacterKeywordAuras>
            {/* Keep the absolute hit surface in layout across playback. Focus
                and inspection move to the card while actions are unavailable. */}
            <button type="button" inert={!selectable} style={selectable ? undefined : { visibility: 'hidden' }}
              className="slot-hit" data-action-ui data-click-sound={target ? 'confirm' : targeting ? 'blocked' : 'unit'} data-unit-draggable={!!onUnitPointer || undefined}
              aria-label={label} aria-describedby={describedBy} aria-expanded={target ? undefined : selected}
              onFocus={onFocus} onBlur={onBlur} onClick={() => onUnit?.(unit)}
              onPointerDown={selectable && onUnitPointer ? event => onUnitPointer(event, unit) : undefined} />
            <div className="portrait card-art" aria-hidden="true">
              <UnitArt unitId={unitArtworkId(unit, { state, catalog })} surface="board" onTable fallback={boardArtFallback} />
              <CharacterKeywordLayers keywords={details.keywords} frenzyReady={details.frenzyReady} showBadges={!landscape} />
              {unit.status === 'DORMANT' && <span className="unit-sleep-count">{unit.sleep}</span>}
            </div>
            {pluginBadge}
            {!landscape && stats}
          </div>
          {landscape ? <div className="unit-sidebar landscape-unit-sidebar">
            <strong title={displayCardName(definition.name, definition.id)}>{displayCardName(definition.name, definition.id)}</strong>
            {stats}
            <div className="unit-board-effects">
              <div className="unit-board-effect-row">
                <CharacterStatusBadges keywords={details.keywords} sweeping={sweeping.has(unit.id)} />
                {details.marks && <small className="unit-status-label" title={t("印记数 / 上限")}>
                  {t("印记")} {details.marks.count}/{details.marks.limit ?? '∞'}
                </small>}
              </div>
              {influences && <small className="unit-board-influences" title={influences}>{influences}</small>}
            </div>
          </div> : <UnitSidebar unit={unit} laneLabel={t(laneName[lane] + '路')} details={details} catalog={catalog} />}
        </div>
      </div>
    })}
  </div>
}

const previewSkins: PlayerSkins = { p1: defaultPlayerSkin, p2: defaultPlayerSkin }

export function BattlefieldEffectPreview({ catalog, scenario, stage }: { catalog: Catalog; stage?: RefObject<HTMLDivElement | null>; scenario?: import('./presentation/effectScenario').EffectScenario }) {
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!scenario) return
    // A cold 3D table may still be covered by the loading screen after 420 ms.
    // Once ready (or back on the flat board), leave the opening pose visible.
    let timer: number
    let frame: number
    function waitForBoard() {
      const table = stage?.current?.querySelector('.star-table')
      if (table && !table.parentElement?.hasAttribute('data-star-table')) {
        frame = requestAnimationFrame(waitForBoard)
        return
      }
      timer = window.setTimeout(() => setRunning(true), 420)
    }
    frame = requestAnimationFrame(waitForBoard)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [scenario, stage])
  const state = useMemo(() => {
    if (scenario) return scenario.base
    const position = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 1)
    for (const player of Object.values(position.players)) {
      for (const unit of player.units) unit.status = 'ALIVE'
    }
    return position
  }, [catalog, scenario])
  const game = running && scenario ? scenario.game : state
  const recording = scenario?.recording
  if (scenario && recording && state.teamBattle) {
    const { names, skins } = recording
    return <LocalTeamBattle catalog={catalog} speed="normal" onExit={() => {}} hiddenLogTypes={[]}
      remote={{ replay:true, effectPreview:true, sending:false, send:() => {}, view:{
        game, seat:'p1', mode:'casual', revision: running ? 2 : 1, introUntil:0, serverTime:0,
        spectator:true, spectatorVisibility:'full', controllers:{p1:'ai',p2:'ai',p3:'ai',p4:'ai'},
        names:{p1:names.p1,p2:names.p2,p3:names.p3,p4:names.p4},
        skins:{p1:skins.p1,p2:skins.p2,p3:skins.p3,p4:skins.p4},
        steps:running ? scenario.steps : [], actions:[],
      } }} />
  }
  return <Battle catalog={catalog} newMatch={() => state} mode="local" skins={recording?.skins ?? previewSkins} animationSpeed="normal"
    hiddenLogTypes={[]} onExit={() => {}} effectPreview spectator={{ title: '战斗特效预览', game, viewer: 'p1', replayNames: recording?.names,
      animationBase: scenario?.base, steps: running ? scenario?.steps : undefined }} />
}

function UnitDrawer({ state, unit, onAction, onBlocked, tutorialAction }: {
  state: GameState; unit: Unit; onAction: (action: Action) => void; onBlocked: (reason: string) => void; tutorialAction?: Action
}) {
  const catalog = useContext(BattleCatalog)
  const owner = state.players.p1.units.some(item => item.id === unit.id) ? 'p1' : 'p2'
  const owned = state.players[state.active].units.some(item => item.id === unit.id)
  const actions: { label: string; action: Extract<Action, { type: keyof typeof unitActionSounds }> }[] = [
    { label: '攻击', action: { type: 'ATTACK', unitId: unit.id } },
    { label: unit.status === 'DORMANT' ? '提前唤醒' : '入场', action: { type: 'ENTER', unitId: unit.id, lane: unit.lane } },
    { label: '换位', action: { type: 'SWAP', lane: unit.lane } },
    { label: '技能', action: { type: 'ACTIVE_SKILL', unitId: unit.id } },
  ]
  return <UnitActionControls className={owned ? '' : 'borrowed-skill'}>
    {actions.filter(({ action }) => owned || action.type === 'ACTIVE_SKILL').map(({ label, action }) => {
      const verdict = validate(state, catalog, action)
      return <button key={action.type} data-click-sound={unitActionSounds[action.type]}
        data-tutorial-focus={verdict.ok && tutorialAction?.type === action.type &&
          ('unitId' in tutorialAction ? tutorialAction.unitId === unit.id : tutorialAction.type === 'SWAP' && tutorialAction.lane === unit.lane) || undefined}
        aria-disabled={!verdict.ok} onClick={() => { if (verdict.ok) onAction(action); else onBlocked(verdict.reason) }}>
        <UnitActionLabel action={action.type} label={label} />
        {action.type === 'ATTACK' && <UnitAttackCount used={unit.attacks} limit={currentAttackLimit(state, catalog, owner, unit)} />}
        <small>{verdict.ok ? t('{cost} 能量', { cost: verdict.cost }) : t(verdict.reason)}</small>
      </button>
    })}
  </UnitActionControls>
}

function CardPrompt({ description, message, id }: { description: string; message: string; id: string }) {
  return <div className="drawer card-prompt" data-action-ui role="status">
    <details>
      <summary><strong>{displayCardName(t(message))}</strong><span>{t('详情')}</span></summary>
      <LinkedCardDescription text={description} id={id} />
    </details>
  </div>
}

const GameLog = memo(function GameLog({ state, open, onToggle, viewer, hidden, originalNames, board, reveal, skins }: {
  state: GameState; open: boolean; onToggle: () => void
  viewer: Player['id']; hidden: LogKind[]
  originalNames: PlayerNames
  skins: PlayerSkins
  board?: RefObject<HTMLElement | null>; reveal?: boolean
}) {
  const language = useLanguage()
  const catalog = useContext(BattleCatalog)
  const [hovered, setHovered] = useState<number>()
  const eventIndex = useMemo(() => indexLogEvents(state.history), [state.history])
  const tokenize = useMemo(() => createLogTokenizer(
    [...Object.values(catalog.cards), ...Object.values(catalog.units)].map(definition => definition.name),
  ), [catalog])
  const visible = open || !!board
  const { limit, ...logScroll } = useBattleLogScroll(visible)
  const rows = useMemo(() => {
    const disabled = new Set(hidden)
    const damageKind = damageLogKind(disabled)
    const outcome = battleOutcomeRows(eventIndex, disabled)
    const openingIds = openingHandLogIds(state.history)
    const turnOwners = logTurnOwners(state.history, state.active)
    const swappedNames = { p1: originalNames.p2, p2: originalNames.p1 }
    const ordered = Array.from(eventsWithControl(state.history, state.controlSwapped))
    ordered.sort((a, b) =>
      (outcome.placements.get(a.event.id) ?? a.event.id) - (outcome.placements.get(b.event.id) ?? b.event.id))
    const recent = []
    for (let i = ordered.length - 1; i >= 0 && recent.length < limit; i--) {
      const { event, swapped } = ordered[i]
      if (outcome.suppressed.has(event.id) || !isBattleLogRow(event, openingIds)) continue
      const historicalViewer = swapped !== !!state.controlSwapped ? other(viewer) : viewer
      const damage = outcome.rows.get(event.id)
      if (event.type === 'RECEIVE_DAMAGE' && (!damage || !damageKind)) continue
      const card = damage ? damageLogCard(event, damage.action, historicalViewer, catalog, reveal)
        : logCardOf(event, historicalViewer, catalog, reveal)
      const kind = damage?.kind ?? damageKind
      const line = damage && kind ? { kind,
        text: describeDamageLog(damage, kind, seatNames, state, catalog, historicalViewer, reveal, card) }
        : describeLogEvent(event, historicalViewer, seatNames, catalog, reveal)
      if (line && !disabled.has(line.kind)) recent.push({ id: event.id, event, damage, kind: line.kind, historicalViewer, card, placement: logPilePlacement(event),
          turnTint: logTurnTint(state, historicalViewer, turnOwners.get(event.id) ?? state.active),
          actorSkin: skins[swapped ? other(event.playerId) : event.playerId],
          unitId: logUnitOf(event, state, historicalViewer, reveal),
          text: tokenize(line.text, swapped ? swappedNames : originalNames)
            .map(({ text, reference }) => reference ? displayCardName(reference) : text).join('') })
    }
    return recent.reverse()
  }, [catalog, tokenize, state, viewer, hidden, originalNames, language, reveal, skins, eventIndex, limit])
  const active = board ? rows.find(row => row.id === hovered) : undefined
  const artwork = useMemo(() => {
    const card = active?.card && catalog.cards[active.card.definitionId]
    return active && active.card && card ? { card, action: active.card.action, kind: active.kind, owner: active.event.playerId } : undefined
  }, [active, catalog])
  const impacts = useMemo(() => {
    if (!active) return []
    const anchors = new Set<string>(['p1', 'p2'])
    for (const player of Object.values(state.players)) for (const unit of player.units) {
      if (reveal || unit.status !== 'NOT_DEPLOYED' || player.id === viewer) anchors.add(unit.id)
    }
    return active.damage ? damageLogImpacts(active.damage, anchors)
      : logImpacts(eventIndex, active.id, active.historicalViewer, anchors, reveal)
  }, [active, eventIndex, state.players, viewer, reveal, language])
  useLayoutEffect(() => {
    if (!visible) setHovered(undefined)
  }, [visible])
  return <aside className={'log' + (open ? '' : ' collapsed')} aria-label={t("对局日志")}>
    <div className="section-heading">
      <button className="log-toggle" onClick={onToggle} aria-expanded={open} aria-controls="game-log-entries"
        title={t('对局日志')} aria-label={t('对局日志')}><BattleIcon name="eventLog" /></button>
    </div>
    <ol id="game-log-entries" {...logScroll} aria-label={t("日志记录")} aria-live="polite" hidden={!visible}
      tabIndex={visible ? 0 : undefined}>
      {rows.map(({ id, event, damage, kind, text, card, unitId, placement, actorSkin, historicalViewer, turnTint }) => <li key={id} data-log-kind={kind} className="log-visual-row"
        data-log-selected={active?.id === id || undefined}
        onMouseEnter={() => setHovered(id)} onMouseLeave={() => setHovered(current => current === id ? undefined : current)}
        onFocus={() => setHovered(id)} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setHovered(current => current === id ? undefined : current)
        }}>
        <button type="button" className="log-entry-icon" data-action-ui aria-label={text} title={text} onClick={() => setHovered(id)}>
          <BattleLogFace collapsed={!open} event={event} damage={damage} kind={kind} card={card} unitId={unitId} catalog={catalog} placement={placement}
            state={state} viewer={historicalViewer} reveal={reveal} skins={skins} actorSkin={actorSkin}
            turnTint={turnTint} preview={active?.id === id} />
        </button>
      </li>)}
    </ol>
    {board && <BattleLogOverlay board={board} impacts={impacts} artwork={artwork}
      actor={active?.kind === 'SYSTEM_ROLL_DICE' ? undefined : active?.event.playerId} />}
  </aside>
})

function HandTray({ player, selection, onCard, actionsDisabled, onCardKey, onCardPointer, preview, upper = false, concealed = false, battleState, status, playState, movingSlot, draggedId, tutorialFocus, targetPrompt, showDiceOdds }: {
  player: Player
  selection: Selection
  onCard?: (id: string) => void
  actionsDisabled?: boolean
  onCardKey?: (id: string) => void
  onCardPointer?: (event: PointerEvent<HTMLElement>, id: string) => void
  preview: PreviewBinding
  upper?: boolean
  targetPrompt?: string
  showDiceOdds?: boolean
  concealed?: boolean
  battleState?: GameState
  status?: CharacterStatus
  playState?: GameState
  movingSlot?: string
  draggedId?: string
  tutorialFocus?: string
}) {
  const catalog = useContext(BattleCatalog)
  const playerName = useContext(BattlePlayerNames)
  const label = onCard ? t('我的手牌') : concealed && upper ? t('对手手牌') : t('{player}的手牌', { player: playerName[player.id] })
  const CardFace = onCard ? 'button' : 'div'
  const hud = battleState && <HandHud player={player} state={battleState} showDiceOdds={showDiceOdds} />
  const count = player.hand.length
  const limit = handLimitOf(player)
  const indicators = <div className="hand-tray-indicators">
    {targetPrompt && <span className="hand-target-prompt" role="status">{targetPrompt}</span>}
    {status && (!upper || !battleState) && <StatusStrip details={status} name={playerName[player.id]} player />}
    <span className="hand-tray-count">
      <BattleIcon name="hand" /><span className="sr-only">{t("手牌数量与上限")} </span>{count}/{limit}
    </span>
  </div>
  return <section className={upper ? 'opponent-tray' + (concealed ? '' : ' open-hand-tray') : 'hand-tray'} data-hand-tray
    aria-label={label} data-battle-anchor={zone(player.id, 'hand')}>
    {!upper && hud}
    {upper && indicators}
    {concealed ? <div className="card-backs" aria-hidden="true" style={{ '--hand-count': Math.max(1, count) } as CSSProperties}>
      {player.hand.map((_, index) => <span key={index} className="card-back" data-battle-anchor={handSlot(player.id, index)}
        style={{ '--hand-fan-angle': handFanAngle(index, count) } as CSSProperties}
        data-card-in-motion={movingSlot === handSlot(player.id, index) || undefined}>◇<span className="stock-rim" aria-hidden="true" /></span>)}
    </div> : <div className="hand" style={{ '--hand-count': Math.max(1, count) } as CSSProperties}>
      {player.hand.map((card, index) => {
        const def = catalog.cards[card.definitionId]
        const selected = selection?.kind === 'hand' && selection.id === card.id
        const locked = hasHandEdgeLock(player) && index > 0 && index < player.hand.length - 1
        const highlight = handPlayHighlight(playState, catalog, card)
        const details = previewOfCard(def, undefined, card)
        if (battleState?.activityRule === 'imageDurability' && typeof details.initialDurability === 'number') details.initialDurability *= 2
        const previewProps = preview(card.id, details)
        return <CardFace key={card.id} data-battle-anchor={card.id} className={'card card-surface ' + def.type + (selected ? ' selected' : '')}
          data-battle-hand-slot={handSlot(player.id, index)} data-playable={highlight} data-hand-locked={locked || undefined}
          data-hand-hover-card
          data-hand-brush-sound={!!onCard && movingSlot !== handSlot(player.id, index) && !draggedId || undefined}
          data-tutorial-focus={tutorialFocus === card.id || undefined}
          data-hand-draggable={onCardPointer ? true : undefined} data-hand-dragged={draggedId === card.id || undefined}
          data-card-in-motion={movingSlot === handSlot(player.id, index) || undefined}
          data-card-tone={def.type} data-action-ui={onCard ? '' : undefined} data-click-sound={onCard ? def.type : undefined}
          {...previewProps} tabIndex={onCard ? undefined : 0}
          style={{ '--hand-fan-angle': handFanAngle(index, count) } as CSSProperties}
          role={onCard ? undefined : 'group'} aria-label={displayCardName(def.name, def.id) + (locked ? t('，受封城限制') : '')}
          aria-expanded={onCard ? selected : undefined} aria-disabled={onCard && actionsDisabled || undefined}
          onClick={!actionsDisabled && onCard ? () => onCard(card.id) : undefined}
          onPointerDown={event => {
            previewProps.onPointerDown?.(event)
            onCardPointer?.(event, card.id)
          }}
          onKeyDown={onCardKey && (event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            if (!event.repeat) onCardKey(card.id)
          })} onDragStart={onCard && (event => event.preventDefault())}>
          <span className="stock-rim" aria-hidden="true" />
          <span className="hand-glyph card-art" aria-hidden="true">
            <GameCardPicture cardId={def.id} glyph={cardGlyph[def.type]} />
          </span>
          {card.phantom && <span className="hand-phantom-mist" aria-hidden="true"><i /></span>}
          {locked && <span className="hand-chain" aria-hidden="true" />}
          <CardMarks marks={cardMarksOf(card)} />
        </CardFace>
      })}
      {!player.hand.length && <span className="muted">{t("手牌为空")}</span>}
    </div>}
    {upper && hud}
    {upper && battleState && <div className="opponent-status-slot">
      {status && <StatusStrip details={status} name={playerName[player.id]} player />}
    </div>}
    {!upper && indicators}
  </section>
}

export type LocalBattleSnapshot = { game: GameState; tape: ReplayTape; playTime?: { elapsed: number; acted: boolean; id: string };
  forecast?: ForecastMilestones }

export function Battle({ catalog, newMatch, testerDeck, authorizeConsole, mode, skins, seats = humanSeats, localPlayer, onExit, onFinish, spectator, online, defaultLogOpen = false, hiddenLogTypes, animationSpeed, tutorial = false, tutorialStage, tutorialSaving, autoReturnToTutorial, onNextTutorial, challenge = false, onResetChallenge, onNextChallenge, onPlayAgain, playAgainPending, playAgainError, headerControls, effectPreview = false, resume, onSuspendChallenge }: {
  mode: TimerMode
  skins: PlayerSkins
  catalog: Catalog; newMatch: () => GameState; testerDeck?: DeckList; onExit: () => void; defaultLogOpen?: boolean
  authorizeConsole?: () => Promise<void>
  hiddenLogTypes: LogKind[]
  animationSpeed: AnimationSpeed
  seats?: MatchSeats
  localPlayer?: { seat: Player['id']; nickname: string; title?: PlayerTitle; avatarFrame?: FrameId }
  tutorial?: boolean
  challenge?: boolean
  onResetChallenge?: () => void
  tutorialStage?: TutorialStage
  tutorialSaving?: boolean
  autoReturnToTutorial?: boolean
  onNextTutorial?: () => void
  onNextChallenge?: () => void
  resume?: LocalBattleSnapshot
  onSuspendChallenge?: (snapshot: LocalBattleSnapshot) => void
  onPlayAgain?: () => void
  playAgainPending?: boolean
  playAgainError?: string
  headerControls?: ReactNode
  effectPreview?: boolean
  onFinish?: (id: string, state: GameState, durationMs: number, playMs: number, forecast: ForecastMilestones) => Promise<{ gold: number; missionGold: number } | { challengeReward: ChallengeReward } | void>
  spectator?: { title: string; inspectionClock?: { remainingMs: number; limitMs: number }; modeName?: string; perspective?: string; game: GameState; steps?: PresentationStep[]; finishMoments?: PresentationStep[]; controls?: ReactNode;
    recording?: () => ReplayTape; recordingId?: string; replayNames?: PlayerNames; viewer?: Player['id']; initialViewer?: Player['id'];
    controllerSeat?: Player['id']; computerSeats?: readonly Player['id'][]; titles?: Partial<Record<PlayerId, PlayerTitle>>;
    avatarFrames?: Partial<Record<PlayerId, FrameId>>;
    animationBase?: GameState; onPlaybackChange?: (busy: boolean) => void; publicView?: boolean; visibility?: SpectatorVisibility; exitLabel?: string
    waitingLabel?: string; opening?: SpectatorOpeningView
    incident?: MatchIncident; downloadReplay?: () => Promise<import('../data/matchReplay').MatchReplay> }
  online?: OnlineFrame & { seat: Player['id']; controllerSeat?: Player['id']; names: PlayerNames; waiting: boolean; running: boolean; seconds: number; error: string;
    titles?: Partial<Record<PlayerId, PlayerTitle>>;
    avatarFrames?: Partial<Record<PlayerId, FrameId>>;
    connectionNotice?: string; returnToPlaza?: boolean; computerSeats?: readonly Player['id'][];
    ratingResult?: RatingResult;
    matchGold?: number;
    incident?: MatchIncident;
    coachAdvice?: import('../engine/ai').AiAdvice[];
    actionFailure?: { message: string };
    cipherSeconds?: number;
    inspectionClock?: { remainingMs: number; limitMs: number };
    mutedCipherIds?: readonly string[]; fullReplayControls?: ReactNode;
    animationBase?: GameState; release?: BattleRelease; computer?: boolean; matchLabel?: string; send: (action: Action, release?: BattleRelease) => boolean;
    promptComputer?: () => void;
    onPlaybackChange: (busy: boolean) => void;
    downloadReplay: () => Promise<import('../data/matchReplay').MatchReplay> }
}) {
  const { confirm, confirming } = useGameConfirm()
  const { registry } = usePlayerSkinRegistry()
  const language = useLanguage()
  const { seat: profileSeat, nickname, title: localTitle } = localPlayer ?? {}
  const roomTitles = online?.titles ?? spectator?.titles
  const titleAt = (seat: PlayerId) => roomTitles?.[seat] ?? (profileSeat === seat ? localTitle : undefined)
  const roomFrames = online?.avatarFrames ?? spectator?.avatarFrames
  const avatarFrameAt = (side: PlayerId, game: GameState) => {
    const controller = controlledSide(game, side)
    return roomFrames?.[controller] ?? (profileSeat === controller ? localPlayer?.avatarFrame : undefined)
  }
  const names = useMemo<PlayerNames>(() => ({
    p1: seats.p1 === 'ai' ? aiPlayerName(skins.p1, registry) : (profileSeat === 'p1' ? nickname : undefined) ?? seatNames.p1,
    p2: seats.p2 === 'ai' ? aiPlayerName(skins.p2, registry) : (profileSeat === 'p2' ? nickname : undefined) ?? seatNames.p2,
  }), [registry, seats.p1, seats.p2, skins.p1, skins.p2, profileSeat, nickname])
  const sourceNames = online?.names ?? spectator?.replayNames ?? names
  const computerSeats = online?.computerSeats ?? spectator?.computerSeats
  const originalNames = useMemo<PlayerNames>(() => ({
    p1: displayBattlePlayerName(sourceNames.p1, skins.p1, registry, computerSeats?.includes('p1')),
    p2: displayBattlePlayerName(sourceNames.p2, skins.p2, registry, computerSeats?.includes('p2')),
  }), [sourceNames, skins.p1, skins.p2, registry, language, computerSeats])
  const [turnTimes] = useState(readTurnTimes)
  const [hintsEnabled] = useState(readHints)
  const stevenAdvice = useStevenAdvice()
  const [surrenderRequest, setSurrenderRequest] = useState<Player['id'] | null>(null)
  const [clockReset, setClockReset] = useState(0)
  const [rewoundClock, setRewoundClock] = useState<{ eventId: number; key: string; initialMs: number }>()
  const [clockDisabled, setClockDisabled] = useState(false)
  const [aiPolicy] = useState(readAiPolicy)
  const [localState, setState] = useState(() => resume?.game ?? newMatch())
  const recording = useRef<ReplayTape>(resume?.tape ?? { initial: localState, actions: [] })
  const suspendState = useRef(localState)
  suspendState.current = localState
  const localLearning = useRef(new Map<Player['id'], ReturnType<typeof localAiExperience.start>>())
  const liveState = online?.game ?? spectator?.game ?? localState
  const [localPhoto, setLocalPhoto] = useState<FinishPhoto>()
  const finishMoments = useRef<PresentationStep[]>([])
  const spectatorMoments = spectator?.finishMoments ?? spectator?.steps
  const resultPhoto = useMemo(() => {
    if (liveState.phase !== 'ended' || liveState.eventsHalted) return
    return localPhoto ?? finishPhoto(liveState, spectatorMoments)
  }, [liveState, localPhoto, spectatorMoments])
  const [rewardId, setRewardId] = useState(() => resume?.playTime?.id ?? crypto.randomUUID())
  const matchStartedAt = useRef(performance.now())
  const cardPlay = useRef({ since: matchStartedAt.current, elapsed: resume?.playTime?.elapsed ?? 0, acted: resume?.playTime?.acted ?? false })
  const forecastMilestones = useRef<ForecastMilestones>({ ...resume?.forecast })
  const settledReward = useRef<string | undefined>(undefined)
  const [localReward, setLocalReward] = useState<{ attempt: string; reward: ChallengeReward }>()
  const [rewardError, setRewardError] = useState('')
  const [rewardDismissed, setRewardDismissed] = useState(false)
  useEffect(() => {
    if (!onFinish || liveState.phase !== 'ended' || liveState.eventsHalted || settledReward.current === rewardId) return
    settledReward.current = rewardId
    const now = performance.now()
    const durationMs = Math.max(0, Math.round(now - matchStartedAt.current))
    const { since, elapsed, acted } = cardPlay.current
    void onFinish(rewardId, liveState, durationMs, acted ? elapsed + newCardPlaySegment(since, now) : 0, forecastMilestones.current).then(result => {
      if (!result || settledReward.current !== rewardId) return
      const reward: ChallengeReward = 'challengeReward' in result ? result.challengeReward
        : { type: 'coins', amount: result.gold + result.missionGold }
      if (reward.type !== 'coins' || reward.amount > 0) setLocalReward({ attempt: rewardId, reward })
    }, error => {
      if (settledReward.current === rewardId) setRewardError(error instanceof Error ? error.message : '对局记录保存失败。')
    })
  }, [liveState, onFinish, rewardId])
  const grantedReward = online?.challengeReward ?? (online?.matchGold && online.matchGold > 0
    ? { type: 'coins' as const, amount: online.matchGold } : localReward?.attempt === rewardId ? localReward.reward : undefined)
  const [speed, setSpeed] = useState(animationSpeed)
  const [observedSeat, setObservedSeat] = useState<Player['id']>(spectator?.initialViewer ?? 'p1')
  const presentation = useBattlePlayback(speed, spectator?.visibility === 'public' || !!spectator?.publicView)
  useLandscapeViewport(presentation.root)
  useKeywordAnimationClock(presentation.root)
  const { playback, showcase, attackPoses } = presentation
  const motion = useDragMotion<DraggedCard>(speed === 'off')
  const busy = presentation.busy || !!motion.landing
  const releaseFlight = !!(playback?.release && playback.release.action !== 'PLAY_CARD') ||
    [...attackPoses.values()].some(pose => pose.phase === 'windup' ? pose.release : pose.fromRelease)
  const skinTakeover = skinTakeoverOf(playback)
  const externalSteps = online?.steps ?? spectator?.steps
  const shownSteps = useRef(spectator?.steps)
  const startingFrame = externalSteps?.length && speed !== 'off' && !document.hidden && externalSteps !== shownSteps.current
    ? online?.animationBase ?? spectator?.animationBase : undefined
  const onPlaybackChange = online?.onPlaybackChange ?? spectator?.onPlaybackChange
  useLayoutEffect(() => { onPlaybackChange?.(busy) }, [busy, onPlaybackChange])
  const dock = useRef<HTMLDivElement>(null)
  const playbackFrame = playback && (presentation.boardStep ?? playback.step).frame
  const displayedState = useMemo(() => playbackFrame ? { ...liveState, ...playbackFrame, pendingChoice: undefined,
    opening: undefined, pendingTurnStart: undefined, phase: 'action' as const, winner: null } : startingFrame ?? liveState,
    [playbackFrame, startingFrame, liveState])
  const state = motion.landing?.state ?? displayedState
  const playerName = useMemo<PlayerNames>(() => state.controlSwapped
    ? { p1: originalNames.p2, p2: originalNames.p1 } : originalNames, [state.controlSwapped, originalNames])
  const resultDetails = useMemo(() => resultPhoto ? matchResultDetails(liveState, catalog, playerName) : [], [resultPhoto, liveState, catalog, playerName])
  const [selection, setSelection] = useState<Selection>(null)
  const [handoff, setHandoff] = useState(false)
  const [actionFailure, setActionFailure] = useState<{ id: number; message: string }>()
  function showActionFailure(message: string) {
    setActionFailure(last => ({ id: (last?.id ?? 0) + 1, message }))
  }
  const remoteFailure = online?.actionFailure
  useEffect(() => { if (remoteFailure) showActionFailure(remoteFailure.message) }, [remoteFailure])
  useEffect(() => {
    if (!actionFailure) return
    const timer = window.setTimeout(() => setActionFailure(undefined), 1400)
    return () => window.clearTimeout(timer)
  }, [actionFailure])
  const toggleWideLog = useCallback(() => setLogOpen(open => !open), [])
  const toggleCompactLog = useCallback(() => setCompactLogOpen(open => !open), [])
  const [logOpen, setLogOpen] = useState(!tutorial && defaultLogOpen)
  const [compactLogOpen, setCompactLogOpen] = useState(!tutorial && defaultLogOpen)
  const landscapeQuery = '(orientation: landscape) and (max-width: 799px), (orientation: landscape) and (max-width: 1100px) and (max-height: 500px) and (pointer: coarse)'
  const portraitQuery = '(orientation: portrait) and (max-width: 799px)'
  const compactQuery = '(max-width: 799px), (orientation: portrait) and (min-width: 800px) and (max-width: 1100px), ' + landscapeQuery
  const [phoneLandscape, setPhoneLandscape] = useState(() => window.matchMedia(landscapeQuery).matches)
  const [phonePortrait, setPhonePortrait] = useState(() => window.matchMedia(portraitQuery).matches)
  const [compactBattle, setCompactBattle] = useState(() => window.matchMedia(compactQuery).matches)
  useEffect(() => {
    const landscape = window.matchMedia(landscapeQuery)
    const portrait = window.matchMedia(portraitQuery)
    const compact = window.matchMedia(compactQuery)
    const update = () => {
      setPhoneLandscape(landscape.matches)
      setPhonePortrait(portrait.matches)
      setCompactBattle(compact.matches)
    }
    update()
    landscape.addEventListener('change', update)
    portrait.addEventListener('change', update)
    compact.addEventListener('change', update)
    return () => {
      landscape.removeEventListener('change', update)
      portrait.removeEventListener('change', update)
      compact.removeEventListener('change', update)
    }
  }, [landscapeQuery, portraitQuery, compactQuery])
  const [hiddenChoice, setHiddenChoice] = useState<PendingView | null>(null)
  const battleDrag = useRef<BattleDrag | null>(null)
  const ignoreDragClick = useRef(false)
  const [dragged, setDragged] = useState<DraggedCard | null>(null)
  const [releasedDrag, setReleasedDrag] = useState<DraggedCard | null>(null)
  const dragging = !!dragged && !dragged.returnTo
  useDragPreview(motion, dragging)
  const pointer = useRef({ x: 0, y: 0 })
  const dragOverlay = motion.landing?.visual ?? dragged ?? releasedDrag
  const halfLine = useRef<HTMLDivElement>(null)
  const masthead = useRef<HTMLElement>(null)
  const restoreChoice = useRef<HTMLButtonElement>(null)
  const choicePanel = useRef<HTMLElement>(null)
  const choiceScrim = useRef<HTMLDivElement>(null)
  const choiceMotion = useRef<{ choice: PendingView; direction: 'hide' | 'show' }>(undefined)
  const cancelChoiceMotion = useRef<() => void>(undefined)
  const choiceHidden = !!state.pendingChoice && hiddenChoice === state.pendingChoice
  useLayoutEffect(() => {
    const header = masthead.current
    const board = presentation.root.current
    if (!state.pendingChoice || !header || !board) return
    const setOffset = () => board.style.setProperty('--choice-resume-top', `${header.offsetHeight + 10}px`)
    setOffset()
    const observer = new ResizeObserver(setOffset)
    observer.observe(header)
    return () => observer.disconnect()
  }, [state.pendingChoice, presentation.root])
  const [openPile, setOpenPile] = useState<Player['id'] | 'removed' | null>(null)
  const { current: cardPreview, bind: preview, renderPreview, dismissHover } = useBattleCardPreview()
  const ready = useRef<HTMLButtonElement>(null)
  const choiceHeading = useRef<HTMLHeadingElement>(null)
  const announcedTurn = useRef('')
  const challengeStartingTurn = useRef(liveState.turn)
  const [turnNotice, setTurnNotice] = useState<string | null>(null)
  useEffect(() => { if (handoff && !busy) ready.current?.focus() }, [handoff, busy])
  useEffect(() => {
    if (state.pendingChoice && !handoff && !busy) (choiceHidden ? restoreChoice : choiceHeading).current?.focus({ preventScroll: true })
  }, [state.pendingChoice, handoff, busy, choiceHidden])
  const menuRef = useBattleMenu(selection?.id, () => setSelection(null))

  const seat = decisionOwner(state)
  const openingSeat = online?.seat ?? seat
  const openingKept = state.opening?.kept?.[openingSeat]
  const aiOwnsDecision = online ? online.decision !== online.seat : seats[controlledSide(liveState, decisionOwner(liveState))] === 'ai'
  const sharedByHumans = !online && seats.p1 === 'human' && seats.p2 === 'human'
  const spectating = seats.p1 === 'ai' && seats.p2 === 'ai'
  const publicSpectating = spectator?.visibility === 'public' || !!spectator?.publicView
  const liveSpectating = !!spectator?.visibility
  const canSwitchPerspective = spectating && !spectator?.viewer
  const showOpponentSecrets = canSwitchPerspective && !publicSpectating
  const localMatch = mode === 'local'
  const humanTurn = seats[controlledSide(liveState, liveState.active)] === 'human'
  const pauseOnBlur = localMatch && humanTurn && seats.p1 !== seats.p2
  const perspectiveSeat = online?.controllerSeat ?? spectator?.controllerSeat ??
    (!online && !spectator && !spectating && !sharedByHumans ? seats.p2 === 'human' ? 'p2' : 'p1' : undefined)
  const viewSeat = perspectiveSeat ? controlledSide(state, perspectiveSeat) :
    online?.seat ?? spectator?.viewer ?? (spectating ? observedSeat : playback?.viewer ?? seat)
  const viewedResultPhoto = useMemo(() => resultPhoto && { ...resultPhoto, viewer: viewSeat }, [resultPhoto, viewSeat])
  const playbackPerspective = perspectiveSeat ?? (sharedByHumans ? controlledSide(state, viewSeat) : undefined)
  const playbackViewer = playbackPerspective
    ? (frame: Pick<GameState, 'controlSwapped'>) => controlledSide(frame, playbackPerspective)
    : viewSeat
  const statusViewer = spectating ? undefined : viewSeat
  useLayoutEffect(() => {
    if (externalSteps === shownSteps.current) return
    shownSteps.current = externalSteps
    if (spectator?.steps || spectator?.replayNames) presentation.skip()
    if (externalSteps) motion.afterLanding(() => presentation.play(externalSteps, playbackViewer, true, showOpponentSecrets, online?.release,
      online?.release ? () => setReleasedDrag(null) : undefined))
  }, [externalSteps, viewSeat])
  useEffect(() => {
    if (releasedDrag && !busy && !online?.waiting) setReleasedDrag(null)
  }, [releasedDrag, busy, online?.waiting])
  const me = state.players[viewSeat]
  useBattleArt(liveState, catalog, viewSeat, publicSpectating ? [] : showOpponentSecrets ? [viewSeat, other(viewSeat)] : [viewSeat],
    !spectating, spectator?.visibility === 'full' ? spectator.opening : undefined)
  const enemy = state.players[other(viewSeat)]
  const sweeping = new Set<string>()
  for (const cue of playback?.step.cues ?? []) {
    if (cue.visuals?.includes('sweep')) {
      if (me.units.some(unit => unit.id === cue.source) || enemy.units.some(unit => unit.id === cue.source)) sweeping.add(cue.source)
      else for (const target of cue.targets) sweeping.add(target)
    }
  }
  const myStatus = playerDetails(me, state, catalog)
  const enemyStatus = playerDetails(enemy, state, catalog)
  const handMovement = playback?.step.cues.find(cue => cue.handMotion?.direction === 'in' ||
    (cue.kind === 'card' && cue.handMotion?.direction === 'out'))
  const movingSlot = handMovement?.handMotion && handSlot(handMovement.owner, handMovement.handMotion.index)
  const defeatPortrait = (player: Player) => (busy || state.phase === 'ended') && presentation.fallen?.has(player.id)
  const isYourTurn = state.active === viewSeat && seats[controlledSide(state, viewSeat)] === 'human'
  const extraTurns = state.players[state.active].extraTurns ?? 0
  const turnLabel = isYourTurn ? t('你的回合') : t('{player}的回合', { player: playerName[state.active] })
  function readPreviewUnit(key: string) {
    const opponent = enemy.units.find(item => item.id === key)
    const hovered = opponent ?? me.units.find(item => item.id === key)
    const conceal = !!opponent && !showOpponentSecrets
    if (!hovered || isConcealedUnit(opponent, conceal)) return
    return unitPreviewDetails(hovered, conceal, catalog, unitDetails(hovered, state, catalog, statusViewer), opponent ? enemy : me, state)
  }
  const selectedEnemy = selection?.kind === 'unit' ? enemy.units.find(unit => unit.id === selection.id) : undefined
  const unit = selection?.kind === 'unit' && !isConcealedUnit(selectedEnemy, true)
    ? selectedEnemy ?? me.units.find(unit => unit.id === selection.id) : undefined
  const handFocusId = dragged?.outsideHand ? dragged.id : selection?.kind === 'hand' ? selection.id : undefined
  const card = me.hand.find(card => card.id === handFocusId)
  const draggedCard = dragOverlay?.kind === 'hand' ? me.hand.find(item => item.id === dragOverlay.id) : undefined
  const draggedDefinition = draggedCard && catalog.cards[draggedCard.definitionId]
  const image = me.image?.card
  const selectedImage = selection?.kind === 'image' && image?.id === selection.id ? image : undefined
  const handAction = card && { type: 'PLAY_CARD' as const, cardId: card.id }
  const verdict = handAction && validate(state, catalog, handAction)
  const supportDrop = dragged?.kind === 'hand' && !dragged.returnTo && verdict?.ok ? draggedDefinition?.type : undefined
  const portraitCipherDrop = phonePortrait && dragged?.kind === 'hand' && !dragged.returnTo &&
    draggedDefinition?.type === 'cipher' && validate(state, catalog, { type: 'PLAY_CARD', cardId: dragged.id }).ok
  const targets = new Set(verdict?.candidates?.map(targetIdOf))
  const targeting = targets.size > 0
  const targetPrompt = targeting ? t('点击高亮目标，或拖到目标上松开。') : undefined
  const imageAction = selectedImage && { type: 'ACTIVE_IMAGE' as const, cardId: selectedImage.id }
  const imageVerdict = imageAction && validate(state, catalog, imageAction)
  const cardPrompt = !dragged && card && verdict
    ? <CardPrompt id={card.definitionId} description={catalog.cards[card.definitionId].description}
      message={targetPrompt ?? (verdict.ok ? t('再点此牌或拖出手牌区即可打出。') : verdict.reason)} />
    : selectedImage && imageVerdict && <CardPrompt id={selectedImage.definitionId} description={catalog.cards[selectedImage.definitionId].description}
      message={imageVerdict.ok ? t('再次点击这张场上影像以释放。') : imageVerdict.reason} />
  const finished = state.phase === 'ended' || state.eventsHalted
  const incident = online?.incident ?? spectator?.incident
  const [presentedResult, setPresentedResult] = useState<string>()
  const resultId = rewardId + ':' + liveState.id
  const viewingReplay = !!spectator?.replayNames && !spectator?.downloadReplay
  const awaitingOutro = finished && !incident && !state.eventsHalted && !viewingReplay && speed !== 'off' && presentedResult !== resultId
  const showSettlement = finished && !awaitingOutro && !busy
  const tutorialSettlementPending = finished && !!tutorialStage && tutorialSaving && !rewardError &&
    (online || clearedTutorialStage(tutorialStage, liveState))
  const tutorialExit = useRef(onExit)
  useEffect(() => { tutorialExit.current = onExit }, [onExit])
  useEffect(() => {
    if (!showSettlement || !autoReturnToTutorial) return
    const timer = window.setTimeout(() => tutorialExit.current(), 1400)
    return () => window.clearTimeout(timer)
  }, [showSettlement, autoReturnToTutorial])
  useEffect(() => {
    if (finished && speed === 'off') setPresentedResult(resultId)
  }, [finished, resultId, speed])
  const turnStatus = state.opening ? playerName[openingSeat] : finished ? t('对局结束') : handoff && !busy ? t('等待交接') : turnLabel
  const watchingChoice = liveSpectating && !publicSpectating && !effectPreview
  const humanChoice = handoff || busy ? undefined : spectator
    ? watchingChoice ? timedTurnView(state.pendingChoice, state.active) : undefined
    : !aiOwnsDecision ? state.pendingChoice : undefined
  useLayoutEffect(() => {
    const motion = choiceMotion.current
    choiceMotion.current = undefined
    if (!motion || motion.choice !== humanChoice || !choicePanel.current || !choiceScrim.current || !restoreChoice.current) return
    const cancel = animateChoiceWindow(choicePanel.current, choiceScrim.current, restoreChoice.current, motion.direction, speed,
      () => { cancelChoiceMotion.current = undefined })
    if (!cancel) return
    cancelChoiceMotion.current = cancel
    return () => { cancelChoiceMotion.current = undefined; cancel() }
  }, [humanChoice, choiceHidden, speed])
  const choiceLabel = humanChoice?.mode === 'cipher' ? '密文触发' : humanChoice?.sharesInspectionClock ? '查看' :
    humanChoice ? viewOperation(humanChoice) : ''
  const cipherChoice = humanChoice?.mode === 'cipher'
  const choiceOptions = humanChoice
    ? visibleViewOptions(humanChoice).filter(option => !cipherChoice || option.id !== declineCipherOption) : []
  const firstRowSize = choiceOptions.length > 4 ? Math.ceil(choiceOptions.length / 2) : choiceOptions.length
  const choiceRows = [choiceOptions.slice(0, firstRowSize), choiceOptions.slice(firstRowSize)].filter(row => row.length)
  const privateChoice = humanChoice && humanChoice.owner !== state.active && !choiceHidden
  const currentCipher = humanChoice ? online?.cipher ?? cipherPrompt(state, humanChoice, catalog, playerName) : undefined
  const waitingForOpponentCipher = !busy && !handoff && !spectating && !finished &&
    (online ? online.waitingForOpponentCipher : !sharedByHumans && isWaitingOnOpponentCipher(state, viewSeat))
  const readOnly = effectPreview || spectating || busy || aiOwnsDecision || !!state.pendingChoice || !!online?.waiting
  const showPile = !finished && !state.opening && (!state.pendingChoice || choiceHidden) && (!handoff || busy)
  useEffect(() => { if (!showPile) setOpenPile(null) }, [showPile])
  const turnKey = liveState.id + ':' + liveState.turn + ':' + liveState.active
  const showTurnNotice = !finished && !handoff && !waitingForOpponentCipher && turnNotice === turnKey
  const canAnnounceTurn = !spectating && !effectPreview && liveState.phase === 'action' && !finished && !handoff && !busy && !liveState.pendingTurnStart &&
    (!challenge || liveState.turn > challengeStartingTurn.current) &&
    state.turn === liveState.turn && state.active === liveState.active
  useEffect(() => {
    if (!canAnnounceTurn || announcedTurn.current === turnKey) return
    announcedTurn.current = turnKey
    setTurnNotice(turnKey)
    if (isYourTurn && !spectating) playBattleSound('your-turn')
  }, [canAnnounceTurn, isYourTurn, spectating, turnKey])
  useEffect(() => {
    if (!turnNotice) return
    const timer = window.setTimeout(() => setTurnNotice(null), 1600)
    return () => window.clearTimeout(timer)
  }, [turnNotice])

  function inspectPile(pile: Player['id'] | 'removed') {
    setSelection(null)
    setOpenPile(pile)
  }

  function recordFinish(next: GameState, steps?: PresentationStep[]) {
    finishMoments.current = retainFinishMoments(finishMoments.current, steps)
    if (next.phase === 'ended' && !next.eventsHalted) setLocalPhoto(finishPhoto(next, finishMoments.current))
    else if (!steps) setLocalPhoto(undefined)
  }

  function commit(action: Action, automated = false, release?: BattleRelease) {
    if (spectator) return false
    const fail = (reason: string) => {
      if (!automated) showActionFailure(reason)
      return false
    }
    if (!automated && isGuidedTutorial(tutorialStage) && action.type !== 'SURRENDER' && action.type !== 'BEGIN_TURN' &&
        (reviewingTutorial || !courseStep?.action || !matchesTutorialAction(courseStep.action, action))) return fail('请先完成史蒂文提示的教学步骤。')
    if (action.type === 'SET_CIPHER_PROMPT') {
      if (busy || online?.waiting) return fail('请等待当前事件结算。')
      if (action.playerId !== viewSeat) return fail('只能设置己方已布置的密文。')
      if (online) return online.send(action) || fail('对局正在同步，请稍后重试。')
      const result = act(liveState, catalog, action)
      if (!result.ok) return fail(result.error)
      recording.current.actions.push(action)
      if (choiceHidden) setHiddenChoice(result.state.pendingChoice ?? null)
      setState(result.state)
      return true
    }
    if (online) {
      if (action.type !== 'SURRENDER' && (busy || online.waiting)) return fail('请等待当前事件结算。')
      if (action.type !== 'SURRENDER' && aiOwnsDecision) return fail('现在不是你的行动时机。')
      if (!online.send(action, release)) return fail('对局正在同步，请稍后重试。')
      setSelection(null)
      return true
    }
    if (action.type === 'HALT_EVENTS' && (!testerDeck || liveState.pendingChoice)) return false
    if (action.type !== 'HALT_EVENTS' && busy) return fail('请等待当前事件结算。')
    if (action.type !== 'HALT_EVENTS' && aiOwnsDecision && !automated) return fail('现在不是你的行动时机。')
    if (action.type === 'HALT_EVENTS') presentation.skip()
    const recorder = action.type === 'HALT_EVENTS' || action.type === 'REDRAW_OPENING'
      ? undefined : createPresentationRecorder(liveState, catalog)
    const result = act(liveState, catalog, action, undefined, recorder?.observe, {
      pauseForHandoff: sharedByHumans, turnRemainingMs: localTimed && humanTurn ? remainingMs.current() : undefined,
    })
    if (!result.ok) return fail(result.error)
    if (onFinish && !automated && liveState.phase !== 'ended') {
      const now = performance.now()
      cardPlay.current.elapsed += newCardPlaySegment(cardPlay.current.since, now)
      cardPlay.current.since = now
      cardPlay.current.acted = true
    }
    if (automated) {
      const side = decisionOwner(liveState)
      localLearning.current.get(side)?.played(liveState, side, action, result.state)
    }
    if (result.state.phase === 'ended' && !result.state.eventsHalted && action.type !== 'SURRENDER') {
      for (const [side, learning] of localLearning.current) {
        learning.finish(result.state.winner === null ? .5 : Number(result.state.winner === side))
      }
    }
    if (recorder) motion.afterLanding(() => presentation.play(recorder.steps, playbackViewer, true, showOpponentSecrets, release,
      release ? () => setReleasedDrag(null) : undefined))
    const rewind = recorder?.steps.flatMap(step => step.cues).find(cue => cue.kind === 'rewind-clear')
    if (rewind) {
      const { id, turn, active } = result.state
      setRewoundClock({ eventId: rewind.eventId, key: `${id}:${turn}:${active}:${clockReset}`,
        initialMs: rewindTurnTime(rewind.value, turnTimes.first * 1000, timeForTurn(turnTimes, turn) * 1000) })
    }
    recording.current.actions.push(action)
    recordFinish(result.state, recorder?.steps)
    setState(result.state)
    setSelection(null)
    if (sharedByHumans && (result.state.pendingTurnStart || decisionOwner(result.state) !== seat ||
        result.state.controlSwapped !== liveState.controlSwapped) &&
        result.state.phase !== 'ended' && !result.state.eventsHalted) {
      setHandoff(true)
    }
    return true
  }

  function acceptHandoff() {
    setHandoff(false)
    if (liveState.pendingTurnStart && !commit({ type: 'BEGIN_TURN' })) setHandoff(true)
  }

  const commitRef = useRef(commit)
  useLayoutEffect(() => { commitRef.current = commit })
  const surrenderQueued = liveState.eventQueue.some(event => event.type === 'PLAYER_DEATH' && event.payload.surrender)
  useEffect(() => {
    if (!surrenderRequest || busy) return
    if (finished || surrenderQueued || commitRef.current({
      type: 'SURRENDER', playerId: controlledSide(liveState, surrenderRequest),
    }, true) || !online) {
      setSurrenderRequest(null)
    }
  }, [surrenderRequest, busy, finished, surrenderQueued, liveState.controlSwapped, online?.waiting, online?.revision])
  const canAct = !effectPreview && liveState.phase === 'action' && !liveState.pendingChoice && !liveState.pendingTurnStart &&
    !handoff && !busy && !finished && !surrenderRequest && !confirming && (!online || !online.waiting)
  const canDragHand = canAct && isYourTurn && !readOnly && !aiOwnsDecision
  const aimingCard = canDragHand && verdict?.candidates !== undefined
  const finishDragRef = useRef(dropBattleCard)
  useLayoutEffect(() => { finishDragRef.current = dropBattleCard })
  useEffect(() => {
    if (!canDragHand) cancelBattleDrag()
    const finishDrag = (event: globalThis.PointerEvent) => finishDragRef.current(event)
    window.addEventListener('blur', cancelBattleDrag)
    window.addEventListener('pointerup', finishDrag, true)
    return () => {
      window.removeEventListener('blur', cancelBattleDrag)
      window.removeEventListener('pointerup', finishDrag, true)
    }
  }, [canDragHand])
  useEffect(() => {
    if (!dragging || !window.matchMedia('(max-width: 799px)').matches) return
    let frame: number
    const scroll = () => {
      const drag = battleDrag.current
      if (!drag) return
      const { y } = pointer.current
      const push = y < 58 ? y - 58 : Math.max(0, y - innerHeight + 58)
      if (push) {
        window.scrollBy({ top: Math.sign(push) * Math.max(2, Math.abs(push) * .28), behavior: 'instant' })
        updateHandBoundary(drag)
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    return () => cancelAnimationFrame(frame)
  }, [dragging])
  const coachEnabled = !effectPreview && stevenAdvice && !spectating && (!online || !!online.computer)
  const advice = useMemo(() => {
    if (tutorial || effectPreview || (!hintsEnabled && !coachEnabled) || busy || startingFrame || handoff || finished ||
        aiOwnsDecision || spectating || surrenderRequest || online?.waiting) return []
    const analysis = online ? coachEnabled ? online.coachAdvice : undefined
      : explainAiActions(liveState, catalog, viewSeat, aiPolicy)
    return analysis?.map(item => explainHint(item, liveState, viewSeat, catalog)) ?? []
  }, [effectPreview, hintsEnabled, tutorial, coachEnabled, busy, startingFrame, handoff, finished, aiOwnsDecision, spectating, online, viewSeat, surrenderRequest, liveState, catalog, aiPolicy])
  const tutorialGuide = useTutorialGuide(!tutorial && coachEnabled, liveState, busy || !!startingFrame, !!online?.waiting, advice)
  const [tutorialCollapsed, setTutorialCollapsed] = useState(false)
  const [tutorialReadThrough, setTutorialReadThrough] = useState(0)
  const [tutorialReviewIndex, setTutorialReviewIndex] = useState<number>()
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesCompleted, setRulesCompleted] = useState<RuleLessonId[]>([])
  const guidePlacement = finished ? 'settlement' : state.opening ? 'opening' : humanChoice ? 'choice' : 'battle'
  const freeTutorial = tutorial && (!tutorialStage || tutorialStage === 5)
  const currentCourseStep = tutorialCourseStep(tutorialStage, state, tutorialReadThrough, online?.tutorialCursor)
  const reviewingTutorial = currentCourseStep && tutorialReviewIndex !== undefined && tutorialReviewIndex < currentCourseStep.index
  const courseStep = reviewingTutorial
    ? tutorialCourseStep(tutorialStage, state, tutorialReadThrough, online?.tutorialCursor, tutorialReviewIndex)
    : currentCourseStep
  const advanceTutorial = courseStep && (reviewingTutorial || !courseStep.action) ? () => {
    const next = courseStep.index + 1
    if (reviewingTutorial) setTutorialReviewIndex(next < currentCourseStep.index ? next : undefined)
    else setTutorialReadThrough(next)
  } : undefined
  const milestones = freeTutorial ? !busy && online?.tutorialProgress || tutorialProgress(state) : []
  const practice = freeTutorial && getTutorialLesson({
    state, catalog, completed: milestones,
    available: canAct && !tutorialCollapsed && !busy && !startingFrame && !online?.waiting,
    preferred: online?.tutorialAdvice?.[0]?.action,
  })
  const tutorialAction = reviewingTutorial ? undefined : courseStep?.action ?? (practice && !tutorialCollapsed ? practice.action : undefined)
  const recommendation = tutorialAction ?? tutorialGuide.lesson?.hints?.[0]?.action
  const recommendedUnit = recommendation?.type === 'SWAP' && recommendation.lane ? unitAt(me, recommendation.lane)?.id
    : tutorial && recommendation?.type === 'PLAY_CARD' && card?.id === recommendation.cardId ? recommendation.targetId
    : recommendation && 'unitId' in recommendation ? recommendation.unitId : undefined
  const drawer = unit && <UnitDrawer unit={unit} state={state} onAction={commit} onBlocked={showActionFailure} tutorialAction={tutorialAction} />
  const guide = courseStep ? <TutorialCourseGuide step={courseStep} advance={advanceTutorial}
    previous={courseStep.index > 0 ? () => setTutorialReviewIndex(courseStep.index - 1) : undefined} />
    : practice ? <TutorialLesson lesson={practice} catalog={catalog} state={state} completed={milestones}
    placement={guidePlacement} collapsed={tutorialCollapsed} onToggle={() => setTutorialCollapsed(value => !value)}
    rulesEntry={<button className="lobby-button quiet tutorial-rules-entry" type="button" aria-haspopup="dialog"
      onClick={() => setRulesOpen(true)}>{t('规则练习 {count}/{total}', { count: rulesCompleted.length, total: ruleLessons.length })}</button>} />
    : tutorialGuide.lesson && <StevenGuide lesson={tutorialGuide.lesson} skip={tutorialGuide.skip} placement={guidePlacement} />
  const showHints = !tutorial && !online && hintsEnabled && advice.length > 0
  const adviceRows = (showHints ? advice : []).map((hint, index) => <details key={index} className="tactical-advice-item">
    <summary><b>{index === 0 ? t('最优') : t('次选')}</b> {hint.label}</summary>
    <p>{hint.reason} {hint.detail}</p>
  </details>)
  const trackLocalForecast = !!onFinish && !tutorial && !testerDeck && !effectPreview && !online && !spectator && !liveState.puzzle &&
    !spectating && !handoff && viewSeat === controlledSide(liveState, profileSeat ?? 'p1')
  const forecastState = trackLocalForecast ? liveState : state
  const forecast = useMemo(() => effectPreview || liveSpectating || publicSpectating || handoff && !busy ? null
    : online?.positionForecast ?? forecastPosition(forecastState, catalog, viewSeat),
  [effectPreview, forecastState, catalog, viewSeat, handoff, busy, liveSpectating, publicSpectating, online?.positionForecast])
  useLayoutEffect(() => {
    if (trackLocalForecast && forecast && liveState.phase !== 'ended') noteForecast(forecastMilestones.current, forecast.chance)
  }, [trackLocalForecast, forecast, liveState.phase])
  const likelihood = forecast?.chance ?? 50
  const advantage = likelihood >= 57 ? '占优' : likelihood <= 43 ? '落后' : '均势'
  const onlyEndTurn = useMemo(() => canAct && !aiOwnsDecision &&
    legalActions(liveState, catalog).every(action => action.type === 'END_TURN'), [canAct, aiOwnsDecision, liveState, catalog])
  const localTimed = !online && !spectator && !tutorial && !challenge && !testerDeck && !clockDisabled
  const clockRunning = localTimed && canAct && humanTurn
  const pauseFor = !localMatch || !humanTurn ? 'never' : pauseOnBlur ? 'unfocused' : 'hidden'
  const inspection = timedTurnView(humanChoice, state.active)
  const localInspection = !spectator && localTimed && humanTurn && inspection
  const clockKey = turnKey + ':' + clockReset
  const rewindClock = rewoundClock?.key === clockKey ? rewoundClock : undefined
  const { seconds, pagePaused, remainingMs } = useTurnClock(clockKey + ':' + (rewindClock?.eventId ?? ''),
    timeForTurn(turnTimes, liveState.turn), clockRunning, pauseFor,
    () => { commitRef.current({ type: 'END_TURN' }, true) },
    { minimum: localInspection ? turnTimes.first : 0, initialMs: rewindClock?.initialMs })
  const { seconds: localInspectionSeconds, pagePaused: inspectionPaused } = useTurnClock(turnKey + ':' + clockReset + ':inspection',
    turnTimes.early, !!localInspection && !confirming && !surrenderRequest, pauseFor, () => {
      if (inspection) commitRef.current({ type: 'CHOOSE_OPTION', optionId: timeoutViewOption(inspection).id }, true)
    }, { runKey: inspection?.eventId })
  const clockLabel = t(online ? online.waiting ? '等待结算' : '回合剩余' : testerDeck || tutorial ? '不限时'
    : !humanTurn ? 'AI 不计时' : clockDisabled ? '计时关闭' : pagePaused && pauseOnBlur ? '失焦暂停'
    : !clockRunning || pagePaused ? '计时暂停' : '回合剩余')
  const turnSeconds = online?.seconds ?? seconds
  const localCipherTimed = !online && !tutorial && !challenge && !testerDeck && !!cipherChoice
  const cipherQuestion = cipherChoice ? humanChoice.options.map(option => option.id).join(',') : ''
  const cipherKey = `${turnKey}:${clockReset}:cipher:${humanChoice?.eventId ?? ''}:${cipherQuestion}`
  const localCipherRunning = localCipherTimed && !clockDisabled && !confirming && !surrenderRequest
  const { seconds: localCipherSeconds, pagePaused: cipherPaused } = useTurnClock(cipherKey,
    turnTimes.first, localCipherRunning,
    sharedByHumans ? 'hidden' : 'unfocused', () => { commitRef.current({ type: 'CHOOSE_OPTION', optionId: declineCipherOption }) })
  const decisionSeconds = online ? online.cipherSeconds : localCipherTimed ? localCipherSeconds : undefined
  const cipherClock = decisionSeconds === undefined ? null : <strong className="cipher-clock" role="timer" aria-label={t("密文选择倒计时")}>
    {t('{seconds} 秒', { seconds: decisionSeconds })}
  </strong>
  const inspectionTime = inspection && (online?.inspectionClock ?? spectator?.inspectionClock ??
    (localInspection ? { remainingMs: localInspectionSeconds * 1000, limitMs: turnTimes.early * 1000 } : undefined))
  const inspectionSeconds = inspectionTime && Math.ceil(inspectionTime.remainingMs / 1000)
  const inspectionClock = inspectionTime && <span className="inspection-clock">
    <strong role="timer" aria-label={t("本回合查看剩余时间")}>{t('{seconds} 秒', { seconds: inspectionSeconds })}</strong>
    <progress aria-label={t("本回合查看剩余时间")} value={inspectionTime.remainingMs} max={inspectionTime.limitMs} />
  </span>
  const lastTenSeconds = !state.opening && isYourTurn && !spectating && turnSeconds >= 1 && turnSeconds <= 10
  const urgentTurn = lastTenSeconds && canAct &&
    (online ? !online.computer && online.running : clockRunning && !pagePaused)
  useCountdownTick(`${turnKey}:${clockReset}`, turnSeconds, urgentTurn)
  useCountdownTick(`${liveState.id}:opening`, online?.seconds,
    !!state.opening && !openingKept && !spectating && !!online?.running && !online.computer)
  useCountdownTick(cipherKey, decisionSeconds, !!cipherChoice && !spectating &&
    (online ? !online.waiting : localCipherRunning && !cipherPaused))
  useCountdownTick(turnKey + ':inspection', inspectionSeconds, !!inspection && !spectating &&
    (online ? !online.waiting : !!localInspection && !inspectionPaused && !confirming && !surrenderRequest))
  const promptLocalComputer = useRef<() => void>(undefined)
  useEffect(() => {
    if (online || spectator || !aiOwnsDecision || busy || finished || surrenderRequest || confirming) return
    const advance = () => {
      promptLocalComputer.current = undefined
      const side = decisionOwner(liveState)
      let learning = localLearning.current.get(side)
      if (!learning && !challenge && !tutorial && !testerDeck && liveState.activityRule !== 'controlSwap') {
        learning = localAiExperience.start(initialAiDeck(recording.current.initial, side))
        localLearning.current.set(side, learning)
      }
      const deck = !learning && !tutorial && !liveState.puzzle && liveState.activityRule !== 'controlSwap'
        ? testerDeck ?? initialAiDeck(recording.current.initial, side) : undefined
      const action = chooseMatchAiAction(liveState, catalog, {
        policy: challenge ? undefined : aiPolicy, context: learning?.search(liveState, side), deck,
      })
      if (action && commitRef.current(action, true)) return
      const legal = legalActions(liveState, catalog)
      const fallback = legal.find(item => item.type === 'END_TURN' ||
        (item.type === 'CHOOSE_OPTION' && item.optionId === 'cipher:decline')) ?? legal[0]
      if (fallback) commitRef.current(fallback, true)
    }
    const timer = window.setTimeout(advance, liveState.opening ? 150 : speed === 'off' ? 180 : 280)
    promptLocalComputer.current = () => {
      window.clearTimeout(timer)
      advance()
    }
    return () => { window.clearTimeout(timer); promptLocalComputer.current = undefined }
  }, [aiOwnsDecision, aiPolicy, busy, catalog, challenge, confirming, finished, liveState, speed, surrenderRequest, spectator, online, testerDeck, tutorial])

  function pickTarget(targetId: string) {
    if (!handAction) return
    const action = { ...handAction, targetId }
    const legal = validate(liveState, catalog, action)
    if (legal.ok) commit(action)
    else showActionFailure(legal.reason)
  }

  function pickUnit(chosen: Unit) {
    if (targeting) {
      pickTarget(chosen.id)
      return
    }
    if (enemy.units.some(item => item.id === chosen.id) && !catalog.units[chosen.definitionId].skills.active?.enemyMayActivate) return
    dismissHover()
    setSelection(unit?.id === chosen.id ? null : { kind: 'unit', id: chosen.id })
  }

  function pickCard(kind: 'hand' | 'image', id: string) {
    dismissHover()
    if (selection?.kind === kind && selection.id === id) {
      const action = kind === 'hand' ? handAction : imageAction
      const legal = kind === 'hand' ? verdict : imageVerdict
      if (action && legal?.ok) commit(action)
      else if (legal && !legal.candidates?.length) showActionFailure(legal.reason)
      return
    }
    setSelection({ kind, id })
  }

  function activateHandByKeyboard(id: string) {
    dismissHover()
    const action = { type: 'PLAY_CARD' as const, cardId: id }
    const legal = validate(liveState, catalog, action)
    if (canDragHand && legal.ok) commit(action)
    else {
      setSelection({ kind: 'hand', id })
      if (canDragHand && !legal.candidates?.length) showActionFailure(legal.reason)
    }
  }

  function beginHandDrag(event: PointerEvent<HTMLElement>, cardId: string) {
    const tray = event.currentTarget.closest<HTMLElement>('[data-hand-tray]')
    const hand = event.currentTarget.parentElement
    if (tray) beginBattleDrag(event, event.currentTarget, { kind: 'hand', id: cardId, tray,
      swipeToScroll: event.pointerType === 'touch' && !!hand && hand.scrollWidth > hand.clientWidth && getComputedStyle(hand).overflowX === 'auto' })
  }

  function isHandSwipe(drag: BattleDrag, event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
    return drag.kind === 'hand' && drag.swipeToScroll && Math.abs(event.clientX - drag.startX) >= Math.abs(event.clientY - drag.startY)
  }

  function beginUnitDrag(event: PointerEvent<HTMLElement>, unit: Unit) {
    const source = event.currentTarget.closest<HTMLElement>('.unit-card')
    if (!source) return
    beginBattleDrag(event, source, { kind: 'unit', id: unit.id, face: {
      artId: unitArtworkId(unit, { state, catalog }), tone: catalog.units[unit.definitionId].appearance,
      status: unit.status, sleep: unit.sleep, attack: statLabel(currentAttack(state, me, unit, catalog)),
      health: statLabel(currentHealthValue(unit)) + '/' + statLabel(maxHealthValue(unit)),
    } })
  }

  function beginBattleDrag(event: PointerEvent, source: HTMLElement, subject: DragSubject) {
    if (!canDragHand || !event.isPrimary || event.button !== 0 || battleDrag.current) return
    const bounds = battleCardBounds(source)
    const grabOffset = releaseOffset({ x: event.clientX, y: event.clientY }, bounds)
    setDragged(current => current?.returnTo ? null : current)
    motion.begin({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
    battleDrag.current = { ...subject, pointer: event.pointerId, source, width: bounds.width, height: bounds.height,
      startX: event.clientX, startY: event.clientY, grabOffset, moved: false }
  }

  function updateHandBoundary(drag: BattleDrag) {
    if (drag.kind !== 'hand') return
    const outsideHand = pointer.current.y < drag.tray.getBoundingClientRect().top
    if (drag.outsideHand === outsideHand) return
    drag.outsideHand = outsideHand
    setDragged(current => current && !current.returnTo ? { ...current, outsideHand } : current)
  }

  function dragVisual(drag: BattleDrag, x: number, y: number, outsideHand = false): DraggedCard {
    return { kind: drag.kind, id: drag.id, x, y, outsideHand, center: dragCardCenter({ x, y }, drag.grabOffset),
      width: drag.width, height: drag.height, unit: drag.kind === 'unit' ? drag.face : undefined }
  }

  function moveBattleDrag(event: PointerEvent) {
    const drag = battleDrag.current
    if (!drag || drag.pointer !== event.pointerId) return
    if (!drag.moved) {
      if (!crossedDragThreshold(drag, event) || isHandSwipe(drag, event)) return
      event.currentTarget.setPointerCapture(event.pointerId)
      startDragPreview(drag)
    }
    pointer.current = { x: event.clientX, y: event.clientY }
    motion.move(dragCardCenter(pointer.current, drag.grabOffset))
    if (dragging) updateHandBoundary(drag)
    else {
      const outside = drag.kind === 'hand' && event.clientY < drag.tray.getBoundingClientRect().top
      if (drag.kind === 'hand') drag.outsideHand = outside
      setDragged(dragVisual(drag, event.clientX, event.clientY, outside))
    }
  }

  function startDragPreview(drag: BattleDrag) {
    drag.moved = true
    if (cardPreview?.touch) cardPreview.close()
    setSelection(null)
  }

  function cancelBattleDrag() {
    if (!battleDrag.current) return
    if (battleDrag.current.moved) ignoreDragClick.current = true
    battleDrag.current = null
    setDragged(null)
  }

  function returnDraggedCard(drag: BattleDrag, point?: { x: number; y: number }) {
    cancelBattleDrag()
    if (speed === 'off' || !drag.moved || !point || !drag.source.isConnected) return
    const bounds = battleCardBounds(drag.source)
    if (!bounds.width || !bounds.height) return
    const visual = dragVisual(drag, point.x, point.y)
    const offset = releaseOffset(visual.center, bounds)
    setDragged({ ...visual, returnTo: {
      x: -offset.x, y: -offset.y, scale: bounds.width / visual.width,
    } })
  }

  function commitReleased(action: Action, visual: DraggedCard, release: BattleRelease) {
    const animate = speed !== 'off' && !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (animate) setReleasedDrag(visual)
    const accepted = commit(action, false, animate ? release : undefined)
    if (accepted) cancelBattleDrag()
    else if (animate) setReleasedDrag(null)
    return accepted
  }

  function dropBattleCard(event: globalThis.PointerEvent) {
    const drag = battleDrag.current
    const board = presentation.root.current
    if (!board || !drag || drag.pointer !== event.pointerId) return
    // A quick release can be the first event beyond the drag threshold.
    if (!drag.moved && canDragHand && crossedDragThreshold(drag, event) && !isHandSwipe(drag, event)) startDragPreview(drag)
    const point = { x: event.clientX, y: event.clientY }
    if (drag.moved && canDragHand) {
      const visual = dragVisual(drag, point.x, point.y)
      motion.land(visual, state, visual.center)
    }
    const hit = drag.moved && canDragHand ? document.elementFromPoint(point.x, point.y) : null
    if (hit && (drag.kind === 'unit' || board.contains(hit))) {
      const visual = dragVisual(drag, point.x, point.y)
      const cipherDrop = drag.kind === 'hand' && phonePortrait
        ? board.querySelector('.portrait-cipher-rail [data-support-drop]')?.getBoundingClientRect() : undefined
      if (drag.kind === 'hand' && (event.clientY < drag.tray.getBoundingClientRect().top || cipherDrop && containsDropPoint(cipherDrop, point))) {
        const action = { type: 'PLAY_CARD' as const, cardId: drag.id }
        const legal = validate(liveState, catalog, action)
        const targetId = hit.closest<HTMLElement>('[data-hand-drop-target]')?.dataset.handDropTarget
        const attempted = !legal.ok && legal.candidates?.length && targetId ? { ...action, targetId } : action
        const finalVerdict = attempted === action ? legal : validate(liveState, catalog, attempted)
        if (finalVerdict.ok && commitReleased(attempted, visual, { action: 'PLAY_CARD', cardId: drag.id, ...visual.center,
          width: visual.width, height: visual.height })) return
        if (!finalVerdict.ok) showActionFailure(finalVerdict.reason)
      }
      if (drag.kind === 'unit') {
        const unit = liveState.players[viewSeat].units.find(item => item.id === drag.id)
        const line = halfLine.current?.getBoundingClientRect()
        const friendlyRow = board.querySelector('.friendly-row')?.getBoundingClientRect()
        const slot = hit.closest<HTMLElement>('[data-swap-lane]')
        const destinationLane = slot && board.contains(slot) ? lanes.find(lane => lane === slot.dataset.swapLane) : undefined
        const action = unit && line && friendlyRow && unitDragAction(unit, point, {
          midfield: line.top + line.height / 2, friendlyBottom: friendlyRow.bottom,
          destination: slot && destinationLane ? { lane: destinationLane, bounds: slot.getBoundingClientRect() } : undefined,
        })
        const legal = action && typeof action !== 'string' ? validate(liveState, catalog, action) : undefined
        if (unit && action && typeof action !== 'string' && legal?.ok) {
          if ((action.type === 'SWAP' || action.type === 'ATTACK' || action.type === 'ACTIVE_SKILL') &&
              commitReleased(action, visual, { action: action.type, unitId: unit.id, ...visual.center,
                ...(action.type === 'ATTACK' && { pointer: point }) })) return
          if (action.type === 'ENTER' && commit(action)) { returnDraggedCard(drag, point); return }
        }
        if (typeof action === 'string') showActionFailure(action)
        else if (legal && !legal.ok) showActionFailure(legal.reason)
      }
    }
    returnDraggedCard(drag, point)
  }

  function measureDropGuides(): DropGuide[] {
    const board = presentation.root.current
    const drag = battleDrag.current
    if (!board || !drag || !canDragHand) return []
    const guides: DropGuide[] = []
    if (drag.kind === 'hand') {
      const action = { type: 'PLAY_CARD', cardId: drag.id } as const
      const verdict = validate(liveState, catalog, action)
      const { top } = drag.tray.getBoundingClientRect()
      if (verdict.ok) {
        const cipherSlot = board.querySelector('.portrait-cipher-rail [data-support-drop]')
        const bounds = board.getBoundingClientRect()
        return [
          { bounds: aboveHandDropRect(bounds, top), action: 'play' },
          ...(cipherSlot ? [{ bounds: cipherSlot.getBoundingClientRect(), action: 'play' as const }] : []),
        ]
      }
      const targetIds = new Set(verdict.candidates?.map(target => target.unitId ?? target.playerId))
      for (const element of board.querySelectorAll<HTMLElement>('[data-hand-drop-target]')) {
        const targetId = element.dataset.handDropTarget!
        if (targetIds.has(targetId) && validate(liveState, catalog, { ...action, targetId }).ok) {
          guides.push({ bounds: aboveHandDropRect(element.getBoundingClientRect(), top), action: 'play' })
        }
      }
      return guides
    }
    const unit = liveState.players[viewSeat].units.find(item => item.id === drag.id)
    const line = halfLine.current?.getBoundingClientRect()
    const friendly = board.querySelector('.friendly-row')?.getBoundingClientRect()
    if (!unit || !line || !friendly) return guides
    const viewport = dropViewport()
    const midfield = line.top + line.height / 2
    const attackZone = { ...viewport, bottom: midfield }
    const abilityZone = { ...viewport, top: friendly.bottom }
    const field = { ...viewport, top: midfield, bottom: friendly.bottom }
    const forward = unitDragAction(unit, { x: 0, y: midfield - 1 }, { midfield, friendlyBottom: friendly.bottom })
    if (forward && typeof forward !== 'string' && validate(liveState, catalog, forward).ok) {
      guides.push({ bounds: attackZone, action: forward.type === 'ATTACK' ? 'attack' : unit.status === 'DORMANT' ? 'wake' : 'enter' })
    }
    if (validate(liveState, catalog, { type: 'ACTIVE_SKILL', unitId: unit.id }).ok) guides.push({ bounds: abilityZone, action: 'ability' })
    for (const element of board.querySelectorAll<HTMLElement>('.friendly-row [data-swap-lane]')) {
      const lane = lanes.find(item => item === element.dataset.swapLane)
      if (!lane) continue
      const slot = element.getBoundingClientRect()
      const action = unitDragAction(unit, { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 },
        { midfield, friendlyBottom: friendly.bottom, destination: { lane, bounds: slot } })
      if (action && typeof action !== 'string' && action.type === 'SWAP' && validate(liveState, catalog, action).ok) {
        guides.push({ bounds: intersectDropRect(swapDropRect(slot), field), action: 'swap' })
      }
    }
    return guides
  }

  function restart() {
    matchStartedAt.current = performance.now()
    cardPlay.current = { since: matchStartedAt.current, elapsed: 0, acted: false }
    forecastMilestones.current = {}
    presentation.skip()
    tutorialGuide.reset()
    setTutorialReadThrough(0)
    setTutorialCollapsed(false)
    setSurrenderRequest(null)
    announcedTurn.current = ''
    setTurnNotice(null)
    setClockReset(value => value + 1)
    finishMoments.current = []
    setLocalPhoto(undefined)
    const fresh = newMatch()
    challengeStartingTurn.current = fresh.turn
    recording.current = { initial: fresh, actions: [] }
    localLearning.current.clear()
    setState(fresh)
    setRewardId(crypto.randomUUID())
    settledReward.current = undefined
    setLocalReward(undefined)
    setRewardError('')
    setRewardDismissed(false)
    setSelection(null)
    setOpenPile(null)
    setHiddenChoice(null)
    setHandoff(sharedByHumans)
  }
  const resetChallenge = online ? onResetChallenge : restart
  const resetChallengeRef = useRef(resetChallenge)
  useLayoutEffect(() => { resetChallengeRef.current = resetChallenge })
  async function confirmChallengeReset() {
    if (await confirm({ title: '重置关卡？', description: '当前尝试将结束，关卡会恢复到初始状态。', confirmLabel: '确认重置' })) {
      resetChallengeRef.current?.()
    }
  }
  const failedPuzzle = challenge && showSettlement && !incident && !busy && !confirming && state.puzzle?.result === 'failed'
  useEffect(() => {
    if (!failedPuzzle) return
    const timer = window.setTimeout(() => resetChallengeRef.current?.(), 1700)
    return () => window.clearTimeout(timer)
  }, [failedPuzzle, liveState.id])
  async function halt() {
    if (await confirm({ title: '终结全部事件？', description: '当前测试对局将停止。', confirmLabel: '终结事件' })) {
      commitRef.current({ type: 'HALT_EVENTS' })
    }
  }

  function switchPerspective() {
    // Existing animation anchors refer to the outgoing board positions.
    presentation.skip()
    setOpenPile(null)
    setObservedSeat(other)
  }

  const battleLog = <GameLog state={state} skins={skins} viewer={viewSeat} hidden={hiddenLogTypes} open={compactBattle ? compactLogOpen : logOpen}
    originalNames={originalNames}
    board={presentation.root} reveal={showOpponentSecrets}
    onToggle={compactBattle ? toggleCompactLog : toggleWideLog} />
  const friendlyCiphers = <CipherZone player={me} enemy={false} compact={phonePortrait}
    hideCiphers={publicSpectating || !spectating && seats[controlledSide(state, me.id)] === 'ai'} spectating={spectating}
    preview={preview} mutedCipherIds={online?.mutedCipherIds} dropReady={phonePortrait ? portraitCipherDrop : supportDrop === 'cipher'}
    cipherPromptDisabled={busy || (!online && aiOwnsDecision) || !!online?.waiting}
    onCipherPrompt={!spectating && !spectator && (online || seats[controlledSide(state, me.id)] === 'human')
      ? (cardId, ask) => commit({ type: 'SET_CIPHER_PROMPT', playerId: me.id, cardId, ask }) : undefined} />
  return <BattleCatalog.Provider value={catalog}><BattlePlayerNames.Provider value={playerName}><main className={'game' + (spectating ? ' spectating' : '')} ref={presentation.root}
    data-battle-speed={speed} style={{ '--battle-motion-factor': animationSpeedFactors[speed] } as CSSProperties}
    data-tutorial={tutorial || undefined}
    data-tutorial-area={courseStep?.focus}
    data-tester-covered={testerDeck && (humanChoice || playback?.step.cues.some(cue => cue.kind === 'dice' && cue.value !== undefined)) ? true : undefined}
    data-steven-coach={coachEnabled || undefined}
    onPointerDownCapture={() => { ignoreDragClick.current = false }}
    onPointerMove={moveBattleDrag}
    onPointerCancel={event => { if (battleDrag.current?.pointer === event.pointerId) returnDraggedCard(battleDrag.current, battleDrag.current.moved ? pointer.current : undefined) }}
    onKeyDown={event => { if (event.key === 'Escape' && battleDrag.current) returnDraggedCard(battleDrag.current, battleDrag.current.moved ? pointer.current : undefined) }}
    onClickCapture={event => {
      if (!(event.target instanceof Element)) return
      if (ignoreDragClick.current && event.detail !== 0) {
        ignoreDragClick.current = false
        event.stopPropagation()
        return
      }
      if (event.target.closest('button:not(:disabled):not([aria-disabled="true"]), a, input, select, textarea, label, .event-tester')) return
      const dialog = event.target.closest('dialog, [role="dialog"]')
      if (cancelChoiceMotion.current && (!dialog || dialog === choiceScrim.current)) {
        cancelChoiceMotion.current()
        cancelChoiceMotion.current = undefined
      }
      if (dialog) return
      if (busy || presentation.heldEffect) {
        event.preventDefault()
        event.stopPropagation()
        presentation.fastForward()
      } else {
        if (aiOwnsDecision && !spectating && !confirming) {
          if (online?.computer) online.promptComputer?.()
          else promptLocalComputer.current?.()
        }
        if (dragged?.returnTo) setDragged(null)
        if (turnNotice === turnKey) setTurnNotice(null)
      }
    }}>
    <header ref={masthead} className="masthead" data-live-spectating={liveSpectating || undefined}>
      <div className="masthead-main">
      <div className="masthead-info">
      <div className="wordmark"><span aria-hidden="true"><Spark /></span><div>
        <h1>{t("次元召唤")}</h1>
        {spectator?.modeName && <span className="spectator-mode" title={spectator.perspective && t(spectator.perspective)}>
          {t('观战 · {mode}', { mode: t(spectator.modeName) })}
        </span>}
      </div></div>
      {(!spectator?.modeName || spectator.perspective) && <span className="build" title={state.puzzle?.title && t(state.puzzle.title)}>{challenge ? t(state.puzzle?.title ?? '挑战') : tutorial ? t('新手教学') : online ? t(online.matchLabel ?? (online.computer && localMatch ? '本地广场人机' : '联网对战'))
        : spectator?.modeName && spectator.perspective ? t(spectator.perspective)
        : spectator ? <>{t(spectator.title)}{spectator.perspective && ' · ' + t(spectator.perspective)}</>
        : spectating ? t('AI 对战观战') : sharedByHumans ? t('本地双人') : t('本地 AI 对战')}</span>}
      <span className="turn" data-turn-highlight={(showTurnNotice && !isYourTurn) || undefined}>
        <span>{state.opening || (liveSpectating || publicSpectating) && state.phase === 'setup' ? t('起手阶段') : t('第 {round} 轮', { round: roundNumber(state) })}</span>
        <b title={turnStatus}>{turnStatus}</b>
      </span>
      {challenge && state.puzzle ? <div className="challenge-goal" aria-label={t("关卡目标")}>{state.puzzle.goal === 'survive'
        ? t('挺过 {damage} 点伤害', { damage: state.puzzle.damage })
        : state.puzzle.goal === 'clear' ? t('清空随从')
        : t('造成 {damage} 点伤害', { damage: Math.max(0, state.players.p2.health) })}</div>
        : !liveSpectating && !publicSpectating && <div className="position-meter" aria-label={t("局势分析与估计胜率")} title={forecast?.reasons.map(reason => t(reason)).join(' · ') || t('依据当前视角的公开局面与己方手牌估算')}>
        <span title={spectating ? playerName[viewSeat] : undefined}>{spectating ? playerName[viewSeat] : t('己方')} · {handoff && !busy ? t('等待交接') : advantage}</span>
        <meter min={0} max={100} value={likelihood} aria-label={t("估计胜率")} />
        <strong>{handoff && !busy ? '—' : t('胜率估计 {chance}%', { chance: likelihood })}</strong>
      </div>}
      </div>
      <div className="masthead-actions">
      {canSwitchPerspective && !finished && <button type="button" className="lobby-button quiet battle-exit spectator-view-switch"
        aria-label={t('切换观察视角，当前为{player}', { player: playerName[viewSeat] })} onClick={switchPerspective}>
        <span aria-hidden="true">↔</span> {t('{player}视角', { player: playerName[viewSeat] })}
      </button>}
      {!spectator && <button type="button" className="lobby-button quiet battle-exit" data-click-sound="back" disabled={!!tutorialSettlementPending} onClick={async () => {
        if (finished || await confirm(testerDeck ? { title: '退出练习对局？', confirmLabel: '返回设置' }
          : challenge && (online || onSuspendChallenge) ? { title: '暂离当前对局？', description: '可通过右上角的窗口回到对局。', confirmLabel: '返回大厅' }
          : challenge ? { title: '退出本次挑战？', confirmLabel: '退出挑战' } : online?.computer
          ? { title: tutorial ? '暂离教学对局？' : '暂离当前对局？', description: '可通过右上角的窗口回到对局。', confirmLabel: online.returnToPlaza ? '返回广场' : '返回大厅' }
          : online
          ? { title: '暂离联机对局？', description: '对局会继续进行。可通过右上角的窗口回到对局。', confirmLabel: online.returnToPlaza ? '返回广场' : '返回大厅' }
          : { title: '结束对局并返回大厅？', confirmLabel: '结束并返回' })) {
          if (onSuspendChallenge && suspendState.current.phase !== 'ended') {
            const { since, elapsed, acted } = cardPlay.current
            onSuspendChallenge({ game: suspendState.current, tape: recording.current,
              playTime: { id: rewardId, elapsed: elapsed + newCardPlaySegment(since, performance.now()), acted }, forecast: forecastMilestones.current })
          } else onExit()
        }
      }}>{tutorialStage ? t('返回新手教学') : testerDeck ? t('返回设置') : challenge && (finished || !online && !onSuspendChallenge) ? t('返回挑战地图')
        : online?.returnToPlaza ? t('返回广场') : t('返回大厅')}</button>}
      {spectator?.controls}
      <KeywordReference className="lobby-button quiet battle-keywords" />
      <AnimationSpeedControl value={speed} onChange={value => {
        if (value === 'off') { presentation.skip(); setReleasedDrag(null) }
        setSpeed(value)
      }} />
      {localMatch && !online && !spectator && !finished && !tutorial && !challenge && <button type="button" className="lobby-button quiet clock-toggle"
        data-action-ui data-click-sound="confirm" data-clock-disabled={clockDisabled}
        onClick={() => setClockDisabled(disabled => !disabled)}>
        {clockDisabled ? t('开启倒计时') : t('停止倒计时')}
      </button>}
      {effectPreview || liveSpectating ? null : spectator
        ? <button type="button" className="lobby-button quiet battle-exit" data-click-sound="back" onClick={onExit}>{t(spectator.exitLabel ?? (spectator.replayNames && !spectator.downloadReplay ? '返回回放' : '返回广场'))}</button>
        : <button type="button" className="lobby-button surrender-button" disabled={spectating || finished || !!surrenderRequest || surrenderQueued}
          onClick={async () => {
            const controller = controlledSide(state, viewSeat)
            if (await confirm({ title: t('确认由{player}投降？', { player: originalNames[controller] }),
              description: '当前事件链会先结算完毕。', confirmLabel: '确认投降' })) setSurrenderRequest(controller)
          }}>{surrenderRequest || surrenderQueued ? t('等待投降结算') : t('投降')}</button>}
      </div>
      </div>
      <div className="masthead-tools">
        {liveSpectating && !effectPreview && <button type="button" className="lobby-button quiet battle-exit" data-click-sound="back"
          onClick={onExit}>{t(spectator?.exitLabel ?? '返回广场')}</button>}
        <MusicPlayerButton />{headerControls}
      </div>
    </header>
    {spectating && !effectPreview && !finished && <SpectatorTurnNotice frame={state} names={playerName} />}
    {/* Keep both the notice and its text node mounted. Removing either
        invalidates :has() styles across the board when the timer expires. */}
    {!spectating && <div className={isYourTurn ? 'turn-notice' : 'sr-only'} data-your-turn={isYourTurn || undefined}
      style={showTurnNotice ? undefined : { display: 'none' }} role="status">
      {turnLabel}
    </div>}
    {!finished && <OperationLimitNotice key={liveState.id} notice={liveState.operationLimitNotice} names={originalNames} />}
    {actionFailure && <div key={actionFailure.id} className="battle-action-failure" role="status">{t(actionFailure.message)}</div>}
    {!spectating && !finished && !handoff && <RequiredActionNotice key={liveState.id + ':' + me.id} player={me} />}
    {online?.connectionNotice && !finished && <div className="cipher-wait-banner" role="status">{t(online.connectionNotice)}</div>}
    {waitingForOpponentCipher && !online?.connectionNotice && <div className="cipher-wait-banner" role="status">
      <span className="cipher-wait-symbol" aria-hidden="true">◇</span>
      <div><strong>{t("等待对方决定")}</strong><span>{t("对方正在选择是否发动密文")}</span></div>
      {cipherClock}
    </div>}
    {freeTutorial && rulesOpen && <TutorialRules completed={rulesCompleted}
      onComplete={id => setRulesCompleted(previous => previous.includes(id) ? previous : [...previous, id])}
      onClose={() => setRulesOpen(false)} onKeywords={() => {
        setRulesOpen(false)
        const root = presentation.root.current
        window.requestAnimationFrame(() => root?.querySelector<HTMLButtonElement>('.battle-keywords')?.click())
      }} />}
    {showcase && <CardShowcase key={showcase.cue.eventId + ':' + showcase.cue.order} item={showcase} dock={dock.current} />}
    {!spectating && !spectator && state.phase === 'action' && <BattleHealthEdge health={me.health} />}
    <BattleEffects dock={dock} exchange={presentation.exchange} root={presentation.root.current} playback={playback ?? presentation.heldEffect} layer={presentation.effectsLayer} skins={skins}
      revealUnits={showOpponentSecrets} spectating={spectating || !!spectator} />
    <SurrenderVisual playback={playback} names={playerName} />
    <ControlSwapVisual playback={playback} />
    <BattlefieldRewindVisual playback={playback} scene={presentation.root.current} />
    {awaitingOutro && !busy && !confirming && <MatchOutro key={resultId} winner={state.winner} viewer={viewSeat} names={playerName}
      titles={{ p1: titleAt(controlledSide(state, 'p1')), p2: titleAt(controlledSide(state, 'p2')) }}
      avatarFrames={{ p1: avatarFrameAt('p1', state), p2: avatarFrameAt('p2', state) }}
      skins={{ p1: state.players.p1.battleSkin ?? skins.p1, p2: state.players.p2.battleSkin ?? skins.p2 }}
      factor={animationSpeedFactors[speed]} finish={() => setPresentedResult(resultId)} />}
    {showSettlement && !busy && !confirming && !rewardDismissed && grantedReward && <RewardReveal reward={grantedReward}
      animate={speed !== 'off'} dismiss={() => setRewardDismissed(true)} />}

    {(handoff && !busy && !finished) || showSettlement ? <section data-outcome={!finished || incident || state.eventsHalted ? undefined : challenge && state.puzzle ? (state.puzzle.result === 'passed' ? 'win' : 'loss') : matchOutcome(state.winner, viewSeat).kind} className={'intermission' + (finished ? ' match-result' : ' turn-handoff')} aria-live="polite">
      <span className="intermission-mark" aria-hidden="true"><Spark /></span>
      <h2>{finished && incident ? t('对局异常中止') : state.eventsHalted ? t('事件已终结') : finished ? (challenge ? (state.puzzle?.result === 'passed' || !state.puzzle && state.winner === 'p1' ? t('挑战成功') : t('挑战失败'))
        : t(matchOutcome(state.winner, viewSeat).title))
        : t('交给{player}', { player: playerName[seat] })}</h2>
      <p className={finished ? 'result-details' : undefined}>{finished && incident ? t('结算异常，本场战绩作废。') : state.eventsHalted ? t('可以重新开始一场对局。')
        : finished ? failedPuzzle ? t('未达成关卡目标，即将重置。') : resultDetails.join('\n')
        : state.pendingTurnStart ? t('请由下一位玩家接手。确认后开始新回合，并结算该回合的抽牌等事件。')
          : t('请由下一位玩家接手，再显示该玩家的手牌。')}</p>
      {finished && !!incident?.compensation && <p className="economy-balance">
        {incident.settled ? t('已补偿 {amount} 金币', { amount: incident.compensation }) : t('正在处理金币补偿…')}</p>}
      {finished && online?.ratingResult && <RatingBreakdown result={online.ratingResult} animate={speed !== 'off'} />}
      {finished && viewedResultPhoto && <BattleResultPhoto photo={viewedResultPhoto} catalog={catalog} skins={skins} names={playerName} />}
      {finished && guide}
      {finished && challenge && online?.error && <p role="alert">{online.error}</p>}
      {finished && rewardError && <p role="alert">{t(rewardError)}</p>}
      {tutorialSettlementPending && <p role="status">{t('正在保存教学进度…')}</p>}
      {finished && grantedReward && <p className="economy-balance">{t(challenge ? '首通获得 ·' : '奖励已发放')}{' '}
        {displayChallengeReward(grantedReward, registry)}</p>}
      {finished && online && !incident && <ReplayExport downloadOnly={!localMatch} create={online.downloadReplay} />}
      {finished && online?.fullReplayControls}
      {finished && !incident && spectator?.downloadReplay && <ReplayExport downloadOnly={!localMatch} create={spectator.downloadReplay} />}
      {finished && !online && !state.eventsHalted && !spectator?.replayNames && <ReplayExport key={rewardId} downloadOnly={!!authorizeConsole} create={() => {
        if (spectator && !spectator.recording) throw new Error('这场广场对局在录像功能启用前开始，缺少完整的操作记录。')
        const tape = spectator?.recording?.() ?? { ...recording.current, pauseForHandoff: sharedByHumans }
        const replay = buildReplay(tape, catalog, {
          id: spectator?.recordingId ?? rewardId, savedAt: Date.now(), title: sourceNames.p1 + ' 对阵 ' + sourceNames.p2, names: sourceNames, skins,
        })
        const final = replay.frames.at(-1)!.board
        if (final.phase !== 'ended' || final.winner !== liveState.winner ||
            final.randomState !== liveState.randomState || JSON.stringify(final.players) !== JSON.stringify(liveState.players)) {
          throw new Error('本局录像未能复现最终结果，文件未保存。')
        }
        return replay
      }} />}
      {finished
        ? <><div className="match-result-actions">
          <button type="button" className="lobby-button quiet" data-click-sound="back" disabled={playAgainPending || !!tutorialSettlementPending} onClick={onExit}>
            {tutorialStage ? t('返回新手教学') : testerDeck ? t('返回设置') : challenge ? t('返回挑战地图') : spectator ? t(spectator.exitLabel ?? (spectator.replayNames && !spectator.downloadReplay ? '返回回放' : '返回广场'))
              : online?.returnToPlaza ? t('返回广场') : t('返回大厅')}
          </button>
          {onPlayAgain && <button type="button" className="primary" disabled={playAgainPending} onClick={onPlayAgain}>
            {playAgainPending ? t('正在加入队列…') : t('再来一把')}
          </button>}
          {!spectator && (challenge || testerDeck) && (!online || onResetChallenge) &&
            <button type="button" className="primary" disabled={playAgainPending} onClick={challenge ? confirmChallengeReset : restart}>
              {challenge ? t('重置关卡') : t('开始新对局')}
            </button>}
          {!tutorialSettlementPending && !incident && onNextTutorial &&
            <button type="button" className="primary" disabled={playAgainPending || online?.waiting} onClick={onNextTutorial}>
              {playAgainPending ? t('正在进入下一关…') : t('下一关')}
            </button>}
          {!spectator && challenge && !incident && clearedChallenge(state) && onNextChallenge &&
            <button type="button" className="primary" disabled={playAgainPending || online?.waiting} onClick={onNextChallenge}>
              {playAgainPending ? t('正在进入下一关…') : t('下一关')}
            </button>}
        </div>
          {spectator?.waitingLabel && <p role="status">{spectator.waitingLabel}</p>}
          {playAgainError && <p className="reason" role="alert">{playAgainError}</p>}</>
        : <button ref={ready} className="primary" onClick={acceptHandoff}>
          {state.pendingChoice ? t('查看我的选择') : state.opening ? t('查看我的起手牌') : t('开始我的回合')}
        </button>}
    </section> : spectator?.opening && state.phase === 'setup' ? <SpectatorOpeningHands hands={spectator.opening}
      seats={[enemy.id, me.id]} names={playerName} catalog={catalog} preview={preview} full={spectator.visibility === 'full'} />
    : (liveSpectating || publicSpectating) && state.phase === 'setup' ? <section className="intermission">
      <h2 role="status">{t("双方正在准备起手牌")}</h2>
      {liveSpectating && !publicSpectating && <div className="spectator-opening-hands">
        <HandTray player={enemy} selection={null} preview={preview} upper concealed={!showOpponentSecrets} />
        <HandTray player={me} selection={null} preview={preview} />
      </div>}
    </section> : state.opening && aiOwnsDecision ? <section className="intermission">
      <h2 role="status">{t('{player}正在选择起手牌', { player: playerName[seat] })}</h2>
      {guide}
      {spectating && <div className="spectator-opening-hands">
        {showOpponentSecrets && <HandTray player={enemy} selection={null} preview={preview} upper />}
        <HandTray player={me} selection={null} preview={preview} />
      </div>}
    </section> : state.opening ? <section className={'intermission opening-hand' + (state.opening.offers?.[openingSeat] ? ' opening-group-screen' : '')} aria-label={t("起手牌")}>
      <h2>{t('{player}的起手牌', { player: playerName[openingSeat] })}</h2>
      {guide}
      {online && !online.computer && <p aria-label={t('起手倒计时')}>{t('起手剩余 {seconds} 秒', { seconds: online.seconds })}</p>}
      {state.opening.offers?.[openingSeat] ? <OpeningHandGroups key={openingSeat} offers={state.opening.offers[openingSeat]}
        catalog={catalog} preview={preview} speed={online && !online.computer && online.seconds <= 1 ? 'off' : speed}
        hint={recommendation} busy={online?.waiting}
        onAction={openingKept ? undefined : action => { commit(action) }} /> : <>
      <p>{t('剩余重抽机会 {count} 次', { count: state.opening.redrawsLeft[openingSeat] })}</p>
      <div className="opening-cards">
        {state.players[openingSeat].hand.map(card => {
          const def = catalog.cards[card.definitionId]
          return <div key={card.id} tabIndex={0} role="group" aria-label={displayCardName(def.name, def.id)}
            className={'card card-surface ' + def.type} data-card-tone={def.type} data-click-sound={def.type}
            {...preview(card.id, previewOfCard(def, undefined, card))}>
            <span className="hand-glyph card-art" aria-hidden="true">
              <GameCardPicture cardId={def.id} glyph={cardGlyph[def.type]} />
            </span>
            <CardMarks marks={cardMarksOf(card)} />
          </div>
        })}
      </div>
      {!openingKept && <div className="opening-actions">
        <button className="lobby-button" data-tutorial-focus={recommendation?.type === 'REDRAW_OPENING' || undefined}
          disabled={online?.waiting} aria-disabled={!state.opening.redrawsLeft[openingSeat]} onClick={() => {
          if (state.opening?.redrawsLeft[openingSeat]) commit({ type: 'REDRAW_OPENING' })
          else showActionFailure('重抽机会已用完。')
        }}>{t("重抽全部手牌")}</button>
        <button className="primary" data-tutorial-focus={recommendation?.type === 'KEEP_OPENING' || undefined}
          disabled={online?.waiting} onClick={() => commit({ type: 'KEEP_OPENING' })}>{t("保留起手牌")}</button>
      </div>}
      </>}
      {showHints && <aside className="opening-advice" aria-label={t("起手提示")}>{adviceRows}</aside>}
      {openingKept && <p role="status">{t("起手牌已确认，等待对手。")}</p>}
      {online?.error && <p className="reason" role="alert">{online.error}</p>}
    </section> : privateChoice ? null : <div className="battle-layout" data-animation-busy={busy}
      data-hand-targeting={(targeting || dragged?.kind === 'hand' && !dragged.returnTo) || undefined}
      inert={(!!state.pendingChoice && !busy && !spectating && !choiceHidden) || state.phase !== 'action'}>
      <PageLayer name="duel" />
      <StarTable step={presentation.boardStep} allies={[me.id]} players={[me, enemy]} />
      <div className="battle-side battle-event-rail">
        <button className="removed-zone" type="button" data-action-ui aria-haspopup="dialog"
          disabled={!spectating && (busy || !online && aiOwnsDecision)} onClick={() => inspectPile('removed')}
          title={t('移出对局') + ' ' + state.removedCards.length} aria-label={t('移出对局') + ' ' + state.removedCards.length}>
          <BattleLogMaterial name="exile" /><span aria-hidden="true">{state.removedCards.length}</span>
        </button>
        {phonePortrait && <div className="portrait-pile-seat">
          <span>{t("对手")}</span>
          <PlayerPiles player={enemy} viewer={viewSeat} onOpenDiscard={() => inspectPile(enemy.id)} />
        </div>}
        {battleLog}
        {phonePortrait && <>
          <div className="portrait-pile-seat">
            <span>{t("己方")}</span>
            <PlayerPiles player={me} viewer={viewSeat} onOpenDiscard={() => inspectPile(me.id)} />
          </div>
          <div className="battle-support portrait-cipher-rail">{friendlyCiphers}</div>
        </>}
      </div>
      {(cardPrompt || online?.error || !readOnly && drawer) &&
        <section ref={menuRef} key={card?.id ?? selectedImage?.id ?? 'unselected'} className="orders-details" aria-label={t("行动详情")} data-action-ui tabIndex={0}>
          {!readOnly && drawer}
          {cardPrompt}
          {online?.error && <p className="reason" role="alert">{online.error}</p>}
        </section>}
      {showHints && <div className="battle-advice-dock" data-action-ui>
        <aside className="battle-advice" aria-label={t('行动提示')}>{adviceRows}</aside>
      </div>}
      {!humanChoice && !(showPile && openPile) && !dragOverlay && guide}
      {courseStep && !busy && !humanChoice && !(showPile && openPile) && !dragOverlay &&
        <TutorialSpotlight key={courseStep.index} board={presentation.root} focus={courseStep.focus}
          advance={advanceTutorial} pointToAction={!!courseStep.action && !reviewingTutorial} />}
      <PlayerPanel player={enemy} skin={skins[enemy.id]} avatarFrame={avatarFrameAt(enemy.id, state)} takeover={skinTakeover?.cue.owner === enemy.id ? skinTakeover : undefined} defeat={defeatPortrait(enemy)} phonePortrait={phonePortrait}
        viewer={viewSeat} enemy status={enemyStatus} aimingCard={aimingCard} validTarget={targets.has(enemy.id)}
        onTarget={!readOnly && !aiOwnsDecision && !busy && targeting ? () => pickTarget(enemy.id) : undefined}
        onOpenDiscard={phonePortrait ? undefined : () => inspectPile(enemy.id)} />
      <PlayerPanel player={me} skin={skins[me.id]} avatarFrame={avatarFrameAt(me.id, state)} takeover={skinTakeover?.cue.owner === me.id ? skinTakeover : undefined} defeat={defeatPortrait(me)} phonePortrait={phonePortrait}
        viewer={viewSeat} enemy={false} status={myStatus} aimingCard={aimingCard} validTarget={targets.has(me.id)}
        onTarget={!readOnly && !aiOwnsDecision && !busy && targeting ? () => pickTarget(me.id) : undefined}
        onOpenDiscard={phonePortrait ? undefined : () => inspectPile(me.id)} />
      <div className="battle-controls">
      <HandTray player={enemy} selection={null} preview={preview} upper concealed={!showOpponentSecrets} movingSlot={movingSlot} battleState={state} status={enemyStatus} showDiceOdds={phonePortrait} />
      <aside className="battle-support enemy-support">
        <ImageZone player={enemy} enemy preview={preview} />
        {!phonePortrait && <CipherZone player={enemy} enemy hideCiphers={!showOpponentSecrets} spectating={spectating} preview={preview} />}
      </aside>

      <section className="arena" aria-label={t("三路战场")} data-release-flight={releaseFlight || undefined}>
        <DiceRollVisual playback={playback} names={playerName} />
        <BoardRow state={state} player={enemy} viewer={statusViewer} enemy landscape={phoneLandscape} concealUndeployed={!showOpponentSecrets} targetIds={targets} targeting={targeting} aimingCard={aimingCard} onUnit={readOnly ? undefined : pickUnit}
          sweeping={sweeping}
          selectedId={unit?.id} preview={preview} attackPoses={attackPoses} tutorialFocus={recommendedUnit} />
        <div ref={halfLine} className={'duel-lines' + (targeting ? ' targeting' : '')}
          data-unit-dragging={dragged?.kind === 'unit' && !dragged.returnTo || undefined} aria-hidden="true">
          <span /><span /><span />
        </div>
        <BoardRow state={state} player={me} viewer={statusViewer} landscape={phoneLandscape} concealUndeployed={publicSpectating} targetIds={targets} targeting={targeting} aimingCard={aimingCard} onUnit={readOnly ? undefined : pickUnit} selectedId={unit?.id}
          sweeping={sweeping}
          onUnitPointer={canDragHand && !targeting ? beginUnitDrag : undefined} draggedId={dragOverlay?.kind === 'unit' ? dragOverlay.id : undefined}
          preview={preview} attackPoses={attackPoses} tutorialFocus={recommendedUnit} />
      </section>

      <aside className="orders" aria-label={t("回合操作")}>
        <div className="orders-footer">
          {!tutorial && !challenge && !liveSpectating && !publicSpectating && !online?.computer && <div className="turn-clock"
            style={{ '--last-ten': Math.max(0, Math.min(10, turnSeconds)) * 10 + '%' } as CSSProperties}
            aria-label={t("回合倒计时")} data-urgent={urgentTurn || undefined} data-paused={online ? !online.running || busy : !clockRunning || pagePaused}>
            <span title={clockLabel}>{clockLabel}</span><strong>{t('{seconds} 秒', { seconds: turnSeconds })}</strong>
          </div>}
          {challenge && !spectating && <button type="button" className="lobby-button quiet" disabled={busy || confirming || !!online?.waiting}
            onClick={confirmChallengeReset}>{t("重置关卡")}</button>}
          {!spectating && <button className={'primary end-turn' + (onlyEndTurn ? ' end-turn-ready' : '')}
            data-tutorial-focus={recommendation?.type === 'END_TURN' || undefined}
            data-urgent={urgentTurn || undefined} disabled={!canAct || aiOwnsDecision} onClick={() => commit({ type: 'END_TURN' })}>
            {extraTurns > 0 ? <>{t("新的回合")}<span>{t('剩余 {count} 个额外回合', { count: extraTurns })}</span></> : t('结束回合')}
            <i className="end-turn-tick" data-even={turnSeconds % 2 === 0 || undefined} aria-hidden="true" />
          </button>}
        </div>
      </aside>

      <HandTray player={me} selection={selection} concealed={publicSpectating} battleState={state} status={myStatus} targetPrompt={targetPrompt} showDiceOdds={phonePortrait}
        tutorialFocus={recommendation?.type === 'PLAY_CARD' ? recommendation.cardId : undefined}
        onCard={spectating ? undefined : id => pickCard('hand', id)} actionsDisabled={readOnly} movingSlot={movingSlot}
        onCardPointer={canDragHand ? beginHandDrag : undefined} onCardKey={readOnly ? undefined : activateHandByKeyboard}
        draggedId={dragOverlay?.kind === 'hand' ? dragOverlay.id : undefined} playState={canDragHand ? state : undefined} preview={preview} />
      <aside className="battle-support friendly-support">
        <ImageZone player={me} enemy={false} preview={preview} onImage={!spectating && image ? () => pickCard('image', image.id) : undefined}
          actionsDisabled={readOnly} imageSelected={!!selectedImage} tutorialFocus={recommendation?.type === 'ACTIVE_IMAGE'}
          dropReady={supportDrop === 'image'} />
        {!phonePortrait && friendlyCiphers}
      </aside>
      </div>
    </div>}
    {showPile && openPile && (openPile === 'removed'
      ? <CardPileWindow removed={state.removedCards} names={playerName} catalog={catalog} onClose={() => setOpenPile(null)} />
      : <CardPileWindow ownerName={playerName[openPile]} cards={discardContents(state.players[openPile].discard)}
        catalog={catalog} onClose={() => setOpenPile(null)} />)}
    {humanChoice && <aside className="choice-resume" data-stashed={!choiceHidden || undefined}
      inert={!choiceHidden} aria-label={t("挂起的选择")}>
      <span>{humanChoice.mode === 'cipher' ? t('等待密文选择') : t('等待{type}选择', { type: t(choiceLabel) })}</span>
      {cipherChoice ? cipherClock : inspectionClock}
      <button ref={restoreChoice} type="button" className="lobby-button accent choice-resume-button" onClick={() => {
        choiceMotion.current = { choice: humanChoice, direction: 'show' }
        setOpenPile(null)
        setHiddenChoice(null)
      }}>
        <span className="choice-resume-icon" aria-hidden="true"><BattleIcon name="eye" /></span>
        {humanChoice.mode === 'cipher' ? t('返回密文选择') : t('返回{type}选择', { type: t(choiceLabel) })}
      </button>
    </aside>}
    {humanChoice && <div ref={choiceScrim} className="choice-scrim" data-stashed={choiceHidden || undefined} inert={choiceHidden}
      role="dialog" aria-modal="true" aria-labelledby="choice-title">
      <PageLayer name="choice" />
      <section ref={choicePanel} className="choice-panel">
        <div className="choice-heading"><strong>{t(choiceLabel)}</strong>
          {cipherChoice ? cipherClock : inspectionClock}
          <button type="button" className="lobby-button quiet" onClick={() => {
            choiceMotion.current = { choice: humanChoice, direction: 'hide' }
            setHiddenChoice(humanChoice)
          }}>{t("暂时隐藏")}</button>
        </div>
        <h2 id="choice-title" ref={choiceHeading} tabIndex={-1} aria-live="polite">{t(displayCardName(humanChoice.title), humanChoice.titleValues)}</h2>
        <p>{t('{player}选择', { player: playerName[humanChoice.owner] })}</p>
        {online?.error && <p className="reason" role="alert">{online.error}</p>}
        {currentCipher && <dl className="cipher-prompt">
          <div><dt>{t("触发原因")}</dt><dd>{currentCipher.cause}</dd></div>
          <div><dt>{t("触发对象")}</dt><dd>{currentCipher.target}</dd></div>
        </dl>}
        {tutorial && !choiceHidden && guide}
        {showHints && <aside className="choice-advice" aria-label={t("选择提示")}>{adviceRows}</aside>}
        <div className="choice-options">
          {choiceRows.map((row, rowIndex) => <div className="choice-option-row" key={rowIndex} data-slots={row.length}>
            {row.map(option => {
              const unit = option.kind === 'unit' ? catalog.units[option.definitionId] : undefined
              const choiceUnitId = option.kind === 'unit' ? option.unitId : undefined
              const ownInstance = choiceUnitId && state.players[seat].units.find(unit => unit.id === choiceUnitId)
              const instance = ownInstance || (choiceUnitId
                ? state.players[other(seat)].units.find(unit => unit.id === choiceUnitId && unit.status !== 'NOT_DEPLOYED') : undefined)
              const instanceOwner = state.players[ownInstance ? seat : other(seat)]
              const artworkId = instance ? unitArtworkId(instance, { state, catalog }) : unit?.id
              const card = option.kind === 'card' ? catalog.cards[option.card.definitionId] : undefined
              const details = unit ? {
                name: unit.name, caption: '随从',
                description: (instance ? unitStateLabel(instance) + (instance.marks ? ' · 印记 ' +
                  instance.marks.count + '/' + (instance.marks.limit ?? '∞') : '') + '\n' +
                  unitAttributesText(state, instanceOwner, instance, catalog) + '\n' : '') +
                  (unit.description ?? '随从说明待录入。'),
                tone: unit.appearance, glyph: '◇', unitId: artworkId, unitStatus: instance?.status,
                unitDetails: instance && unitDetails(instance, state, catalog, statusViewer),
              } : option.kind === 'card' && card ? previewOfCard(card, currentCipher?.targetsByOption?.[option.id], option.card) : undefined
              return <button key={option.id} data-action-ui data-choice-role={viewOptionRole(humanChoice, option)}
                aria-disabled={watchingChoice || undefined} disabled={online?.waiting || inspectionTime?.remainingMs === 0}
                data-tutorial-focus={recommendation?.type === 'CHOOSE_OPTION' && recommendation.optionId === option.id || undefined}
                aria-label={card && currentCipher?.targetsByOption?.[option.id]
                  ? t('{card}，触发对象：{target}', { card: displayCardName(card.name, card.id), target: currentCipher.targetsByOption[option.id] }) : undefined}
                className="view-option card-surface" data-card-tone={option.kind === 'text' ? displayActionTone(option) : details?.tone}
                data-unit-status={details?.unitStatus} title={option.kind === 'text' ? displayCardName(t(option.label)) : undefined}
                data-click-sound={option.kind === 'text' ? (option.action === 'cancel' ? 'back' : 'confirm') : option.kind === 'unit' ? 'unit' : card?.type}
                {...(details ? preview('choice-' + option.id, details) : {})}
                onClick={watchingChoice ? undefined : () => commit({ type: 'CHOOSE_OPTION', optionId: option.id })}>
                <span className="view-art-space">
                  {option.kind === 'text' ? <ViewOptionArt option={option} />
                    : <DisplayCardArt cardId={details?.cardId} unitId={artworkId} art={details?.art} glyph={details?.glyph ?? '◇'} />}
                </span>
                <strong className="view-option-label">{option.kind === 'text' ? displayCardName(t(option.label))
                  : details && displayCardName(details.name, card?.id ?? unit?.id)}</strong>
                {option.kind === 'text' && <span className="view-option-type">{t("展示项")}</span>}
                {unit && <span className="view-option-type">{t('攻击')} {
                  instance ? statLabel(currentAttack(state, instanceOwner, instance, catalog)) : unit.infiniteAttack ? '∞' : unit.baseAttack
                } {t('· 生命')} {instance ? statLabel(currentHealthValue(instance)) + '/' + statLabel(maxHealthValue(instance))
                  : unit.infiniteHealth ? '∞' : unit.baseMaxHealth}</span>}
                {card && <span className="view-option-type">{t(cardType[card.type])} <CardMarks marks={details?.marks} /></span>}
              </button>
            })}
          </div>)}
        </div>
        {cipherChoice && <div className="choice-footer">
          <button type="button" className="lobby-button quiet" data-action-ui data-click-sound="back" disabled={online?.waiting}
            data-tutorial-focus={recommendation?.type === 'CHOOSE_OPTION' && recommendation.optionId === declineCipherOption || undefined}
            onClick={() => commit({ type: 'CHOOSE_OPTION', optionId: declineCipherOption })}>
            {t("放弃发动")}
          </button>
          <button type="button" className="lobby-button quiet" data-action-ui data-click-sound="back" disabled={online?.waiting}
            onClick={() => commit({ type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })}>
            {t("本次事件链不再询问")}
          </button>
        </div>}
      </section>
      {!tutorial && !choiceHidden && guide}
    </div>}
    {!dragOverlay && renderPreview(readPreviewUnit)}
    {dragged && !dragged.returnTo && <BattleDropGuides board={presentation.root.current} measure={measureDropGuides} />}
    {dragOverlay && (dragOverlay.unit || draggedCard && draggedDefinition) && <div
      ref={motion.ref} className={'hand-drag-preview card-surface' + (dragOverlay.unit ? ' unit-drag-preview' : '')} aria-hidden="true"
      data-card-tone={dragOverlay.unit?.tone ?? (draggedDefinition || undefined)?.type} data-unit-status={dragOverlay.unit?.status}
      data-returning={!!dragOverlay.returnTo || undefined}
      onAnimationEnd={event => { if (event.target === event.currentTarget && event.animationName === 'hand-return') setDragged(null) }}
      style={{ left: dragging || motion.landing ? 0 : dragOverlay.center.x, top: dragging || motion.landing ? 0 : dragOverlay.center.y, width: dragOverlay.width, height: dragOverlay.height,
        '--return-x': `${dragOverlay.returnTo?.x ?? 0}px`,
        '--return-y': `${dragOverlay.returnTo?.y ?? 0}px`, '--return-scale': dragOverlay.returnTo?.scale ?? 1 } as CSSProperties}>
      {dragOverlay.unit ? <DraggedUnitFace {...dragOverlay.unit} /> : draggedCard && draggedDefinition && <>
        <span className="stock-rim" aria-hidden="true" />
        <span className="hand-glyph card-art">
          <GameCardPicture cardId={draggedDefinition.id} glyph={cardGlyph[draggedDefinition.type]} />
        </span>
        <CardMarks marks={cardMarksOf(draggedCard)} />
      </>}
    </div>}
    {testerDeck && <EventTester state={liveState} catalog={catalog} deck={testerDeck} busy={busy} authorize={authorizeConsole} onHalt={halt} onState={(next, steps) => {
      if (!steps) finishMoments.current = []
      recordFinish(next, steps)
      if (steps) presentation.play(steps, seat)
      else {
        presentation.skip()
        setClockReset(value => value + 1)
        announcedTurn.current = ''
        setTurnNotice(null)
      }
      setSelection(null)
      setHandoff(!!next.pendingChoice && next.pendingChoice.owner !== next.active)
      if (next.id !== liveState.id || next.history.length < liveState.history.length ||
          next.eventTrace.length < liveState.eventTrace.length) {
        recording.current = { initial: next, actions: [] }
        localLearning.current.clear()
      } else {
        (recording.current.edits ??= []).push({
          after: recording.current.actions.length, state: next,
          animation: steps && packReplayAnimation(steps, liveState.history),
        })
      }
      setState(next)
    }} />}
  </main>
  <div className="battle-showcase-dock" ref={dock} />
  </BattlePlayerNames.Provider></BattleCatalog.Provider>
}
