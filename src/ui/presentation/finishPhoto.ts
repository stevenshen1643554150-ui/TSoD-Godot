import type { GameState } from '../../engine/model'
import type { DamageOutcome } from '../../engine/damageOutcome'
import { other } from '../../engine/model'
import { isPlayerId, type PlayerId } from '../../engine/events'
import { teamOf } from '../../engine/teamBattle'
import { battleFrame, type BattleFrame, type PresentationStep } from './records'

export type FinishPhoto = {
  frame: BattleFrame
  impact?: DamageOutcome
  caption: string
  viewer: PlayerId
}

export function retainFinishMoments(previous: readonly PresentationStep[], steps: readonly PresentationStep[] = []) {
  const candidates = steps.filter(step => step.cues.some(cue => {
    const target = cue.targets[0]
    return cue.kind === 'damage' && isPlayerId(target) && step.frame.players[target]?.health <= 0
  }))
  return [...previous, ...candidates].slice(-8)
}

export function finishPhoto(state: GameState, steps?: readonly PresentationStep[]): FinishPhoto {
  const loser = state.winner && other(state.winner)
  const impact = state.history.findLast(event =>
    event.damageOutcome?.kill?.cause === 'playerDefeat' &&
    (state.teamBattle && state.winner && isPlayerId(event.damageOutcome.targetId)
      ? teamOf(event.damageOutcome.targetId) !== teamOf(state.winner)
      : !loser || event.damageOutcome.targetId === loser),
  )?.damageOutcome
  const hit = impact && steps?.findLast(step =>
    step.cues.some(cue => cue.kind === 'damage' && cue.eventId === impact.eventId),
  )
  const surrendered = state.history.some(event => event.type === 'PLAYER_DEATH' && event.result?.surrender === true)
  const caption = hit ? '斩杀瞬间' : surrendered ? '投降时刻' : '终局留影'
  return { frame: hit?.frame ?? battleFrame(state, false), impact, caption, viewer: state.winner ?? 'p1' }
}
