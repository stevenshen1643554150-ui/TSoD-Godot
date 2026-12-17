import type { GameState } from '../engine/model'
import { voluntarySurrender } from './matchRewards'

export const tutorialMilestones = ['opening', 'enter', 'play', 'pass', 'attack'] as const
export type TutorialMilestone = typeof tutorialMilestones[number]

export function tutorialProgress(state: GameState): TutorialMilestone[] {
  const completed = new Set<TutorialMilestone>()
  if ((!state.opening && state.phase !== 'setup') || state.opening?.kept?.p1 || state.opening?.offers?.p1?.selected !== undefined) {
    completed.add('opening')
  }
  if (state.players.p1.ownTurns > 1 || state.active === 'p2' && !state.opening) completed.add('pass')
  for (const event of state.history) {
    if (event.playerId !== 'p1' || event.rewound || event.parentId !== null) continue
    // A real attack can be interrupted by a triggered effect after the player commits it.
    const paidAttack = event.type === 'SPEND_ENERGY' && event.status === 'resolved' &&
      (event.payload.payment as { source?: string } | undefined)?.source === 'ATTACK'
    if (paidAttack) completed.add('attack')
    const submittedAttack = event.type === 'ATTACK' && event.status === 'skipped' &&
      (event.payload.action as { type?: string } | undefined)?.type === 'ATTACK'
    if (event.status !== 'resolved' && !submittedAttack) continue
    switch (event.type) {
      case 'ENTER': completed.add('enter'); break
      case 'PLAY_CARD': completed.add('play'); break
      case 'TURN_END': completed.add('pass'); break
      case 'ATTACK': completed.add('attack'); break
    }
  }
  return tutorialMilestones.filter(step => completed.has(step))
}

export function completedTutorial(state: GameState) {
  return state.phase === 'ended' && !state.eventsHalted && !voluntarySurrender(state) &&
    !state.history.some(event => event.type === 'MATCH_RESULT' && event.result?.disconnectForfeits)
}
