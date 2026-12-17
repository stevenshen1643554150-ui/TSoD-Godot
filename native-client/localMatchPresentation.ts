import { diceChances, dieSize } from '../src/engine/dice'
import type { PlayerId } from '../src/engine/events'
import type { Catalog, GameState, Player } from '../src/engine/model'
import { sameSide } from '../src/engine/teamBattle'
import { matchOutcome, matchResultDetails } from '../src/ui/matchResult'
import { finishPhoto } from '../src/ui/presentation/finishPhoto'
import type { PresentationStep } from '../src/ui/presentation/records'
import type { PlayerNames } from '../src/ui/playerSkins'

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 })

export function diceOddsDetails(player: Player) {
  const chances = diceChances(player, { includeZero: true })
  if (chances.every(chance => chance.probability === chances[0]?.probability)) return
  return {
    size: dieSize(player.diceSize),
    faces: chances.map(chance => ({ face: chance.face, percent: percent.format(chance.probability) })),
  }
}

export function localSettlement<T>(state: GameState, catalog: Catalog, names: PlayerNames,
  steps: readonly PresentationStep[], projectBoard: (state: GameState) => T, viewer: PlayerId = 'p1') {
  if (state.phase !== 'ended') return
  const photo = finishPhoto(state, steps)
  const outcome = state.puzzle?.result === 'passed' ? { kind: 'win', title: '挑战成功' }
    : state.puzzle?.result === 'failed' ? { kind: 'loss', title: '挑战失败' }
      : matchOutcome(state.winner && sameSide(state, state.winner, viewer) ? viewer : state.winner, viewer)
  return {
    ...outcome,
    winner: state.winner, turn: state.turn,
    details: matchResultDetails(state, catalog, names),
    photo: {
      caption: photo.caption, turn: photo.frame.turn,
      sourceId: photo.impact?.sourceId, targetId: photo.impact?.targetId, lifeLost: photo.impact?.lifeLost,
      board: projectBoard({ ...state, ...photo.frame }),
    },
  }
}
