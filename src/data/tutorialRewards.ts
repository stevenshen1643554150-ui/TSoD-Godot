import { settleChallengeClear } from './challengeRewards'
import { migrateTutorialReward, recordTutorialStage, type Economy } from './economy'
import type { PlayerSkinRegistry } from './playerSkins'
import { tutorialStageReward, type TutorialStage } from './tutorialCourse'

export function settleTutorialStage(economy: Economy, stage: TutorialStage, registry: PlayerSkinRegistry) {
  const current = migrateTutorialReward(economy)
  const next = recordTutorialStage(current, stage)
  if (next === current || stage < 5 || (stage === 5 && next.tutorialGoldSettled)) return { economy: next }
  const result = settleChallengeClear(next, [], 'tutorial-' + stage, tutorialStageReward(stage), registry, false)
  return { economy: stage === 5 ? { ...result.economy, tutorialGoldSettled: true as const } : result.economy,
    granted: result.granted }
}
