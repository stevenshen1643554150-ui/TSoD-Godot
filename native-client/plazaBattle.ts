import { battleCatalog, collectionEntries, packNames } from '../src/data/collection'
import type { RoomView } from '../src/data/onlineProtocol'
import type { TeamRoomView } from '../src/data/onlineTeam'
import { legalActions } from '../src/engine/game'
import { consecutiveOperationLimit, controlledSide, unitAt, type Action, type GameState } from '../src/engine/model'
import type { PlayerId } from '../src/engine/events'
import { teammateOf, teamSwap } from '../src/engine/teamBattle'
import { isWaitingOnOpponentCipher, visibleViewOptions } from '../src/engine/view'
import { validate } from '../src/engine/actions'
import { withSweepFinishes } from '../src/ui/presentation/records'
import { battleChoice, glossary } from './battleDetails'
import { boardSeats, describeCard, describeOpening, laneNames, projectBoard } from './boardProjection'
import { localSettlement } from './localMatchPresentation'
import { battleLog, type NativeLogFilters } from './log'
import { projectPresentationBatch } from './presentation'
import { handPlayHighlight } from '../src/ui/handPlayHighlight'

type Battle = { view: RoomView | TeamRoomView; seat: PlayerId; spectator: boolean }

export function plazaFrame({ view, seat, spectator }: Battle, hidden: NativeLogFilters, animate: boolean) {
  const team = 'game' in view || 'introUntil' in view
  const duel = team ? undefined : view as RoomView
  const multi = team ? view as TeamRoomView : undefined
  const state = multi?.game ?? duel?.frame?.game
  const revision = multi?.revision ?? duel?.frame?.revision ?? view.revision
  const draft = multi?.draft?.view ?? duel?.draft
  const draftSeat = multi?.draft?.seat ?? seat
  const spectatorDraft = multi?.spectatorDraft ?? duel?.spectatorDraft
  if (!state || duel?.matchIntro || multi && multi.introUntil > multi.serverTime) return {
    revision, loading: !draft, intro: duel?.matchIntro,
    draft, draftSeat, serverTime: view.serverTime,
    packs: draft?.packs.map(id => packNames[id] ?? id),
    cards: draft && Object.fromEntries([...new Set([...draft.pool, ...draft.offers])].map(id => {
      const entry = collectionEntries.get(id)
      return [id, { name: entry?.name ?? id, description: entry?.description ?? '' }]
    })),
    spectatorDraft: spectatorDraft?.map(player => ({ ...player,
      units: player.units.map(id => collectionEntries.get(id)?.name ?? id),
    })),
  }
  const perspective = spectator ? duel?.spectatorSeat ?? multi?.seat ?? seat : controlledSide(state, seat)
  const visibility = spectator ? duel?.spectatorVisibility ?? 'public' : undefined
  const waiting = isWaitingOnOpponentCipher(state, perspective)
  const acting = multi?.actingSeat ?? duel?.frame?.decision ?? state.active
  const canAct = !spectator && !waiting && (state.opening ? (state.opening.kept ? !state.opening.kept[perspective] : state.opening.playerId === perspective)
    : acting === perspective || state.pendingChoice?.owner === perspective)
  const options = canAct ? multi?.actions ?? legalActions(state.opening && state.opening.playerId !== perspective
    ? { ...state, opening: { ...state.opening, playerId: perspective } } : state, battleCatalog) : []
  const board = (game: GameState) => projectBoard(game, { viewer: perspective, names: view.names,
    blind: visibility === 'public', openInformation: visibility === 'full',
    revealTeammateHand: !!multi && !spectator,
    avatars: Object.fromEntries(boardSeats(state).map(id => [id, 'skin-' + view.skins[id]])) })
  const steps = withSweepFinishes(animate ? multi?.steps ?? duel?.frame?.steps ?? [] : [])
  const actions = options.map((action, index) => {
    const lane = 'lane' in action ? action.lane : undefined
    const source = 'unitId' in action ? action.unitId : 'cardId' in action ? action.cardId
      : action.type === 'SWAP' && lane ? unitAt(state.players[perspective], lane)?.id : undefined
    const swap = action.type === 'SWAP' && 'direction' in action
      ? teamSwap(state, state.players[perspective], action.unitId, action.direction) : undefined
    const target = swap?.adjacent.id ?? ('targetId' in action ? action.targetId : undefined)
    const labels: Partial<Record<Action['type'], string>> = { ATTACK: '攻击', ENTER: '入场', SWAP: '换位',
      ACTIVE_IMAGE: '发动影像', ACTIVE_SKILL: '发动技能', PLAY_CARD: '使用', END_TURN: '结束回合', BEGIN_TURN: '开始回合',
      KEEP_OPENING: '保留起手牌', REDRAW_OPENING: '重抽起手牌', TEAM_SURRENDER: action.type === 'TEAM_SURRENDER' && action.approve ? '同意投降' : '继续对局' }
    return { index, type: action.type, source, target, lane,
      sources: action.type === 'SWAP' && lane ? [source, unitAt(state.players[perspective], 'middle')?.id].filter(Boolean) : [],
      group: 'group' in action ? action.group : undefined, optionId: 'optionId' in action ? action.optionId : undefined,
      label: (labels[action.type] ?? '确认') + (lane ? ' · ' + laneNames[lane] : ''),
      cost: validate(state, battleCatalog, action, state.opening ? perspective : undefined).cost,
    }
  })
  const opening = !spectator ? state.opening?.offers?.[perspective] : undefined
  const audienceOpening = spectator && (multi?.spectatorOpening ?? duel?.frame?.spectatorOpening)
  const choice = !spectator ? battleChoice(state, battleCatalog, perspective, view.names as Parameters<typeof battleChoice>[3]) : undefined
  const playVerdicts = canAct ? Object.fromEntries(state.players[perspective].hand.map(card => {
    const verdict = validate(state, battleCatalog, { type: 'PLAY_CARD', cardId: card.id })
    return [card.id, { needsTarget: !!verdict.candidates?.length, reason: verdict.reason,
      highlight: handPlayHighlight(state, battleCatalog, card) }]
  })) : {}
  return {
    state, perspective, options, snapshot: {
      ...board(state), revision, mode: team ? 'team' : 'solo', active: state.active, turn: state.turn,
      phase: state.phase, ourDecision: canAct, glossary, actions, choice, playVerdicts,
      extraTurns: state.players[state.active].extraTurns ?? 0,
      forecast: !spectator ? duel?.frame?.positionForecast : undefined,
      turnClock: !spectator && state.phase !== 'ended' && (view.deadline !== undefined || duel && !duel.computer)
        ? { key: `${state.id}:${state.turn}:${state.active}`, remainingMs: view.deadline === undefined
          ? duel?.remainingMs ?? 0 : Math.max(0, view.deadline - view.serverTime), running: view.deadline !== undefined }
        : undefined,
      log: battleLog(state, battleCatalog, hidden, perspective, view.names, visibility === 'public'), waitingForCipher: waiting,
      presentation: projectPresentationBatch(steps, perspective, visibility === 'public', visibility === 'full')
        .map((step, index) => ({ ...step, board: board({ ...state, ...steps[index].frame }) })),
      opening: describeOpening(opening),
      teamOpening: opening && multi ? describeOpening(state.opening?.offers?.[teammateOf(perspective)]) : undefined,
      spectatorOpeningVisibility: audienceOpening && (multi?.spectatorOpeningVisibility ?? (visibility === 'full' ? 'full' : undefined)),
      spectatorOpening: audienceOpening ? Object.fromEntries(Object.entries(audienceOpening).map(([id, entry]) =>
        [id, { confirmed: entry.confirmed, groups: entry.groups.map(group => ({
          size: group.size, selected: group.selected, cards: group.cards?.map(describeCard),
        })) }])) : undefined,
      settlement: localSettlement(state, battleCatalog, view.names, steps, board, perspective),
      operationNotice: state.operationLimitNotice && { ...state.operationLimitNotice, limit: consecutiveOperationLimit,
        name: view.names[state.operationLimitNotice.playerId] },
      playbackReady: !spectator && canAct && duel?.waitingForPlayback === true,
      pendingChoices: state.pendingChoice?.owner === perspective ? visibleViewOptions(state.pendingChoice).map(option => option.id) : [],
      spectator,
    },
  }
}
