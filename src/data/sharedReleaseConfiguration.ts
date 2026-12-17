import { validActivity } from './activity'
import { validMatchRewards } from './matchRewards'
import { validMissionRewards } from './missions'

export function checkSharedReleaseExtras(settings: Record<string, unknown>) {
  if (settings.activity !== undefined && !validActivity(settings.activity)) throw Error('活动配置无效。')
  if (settings.matchRewards !== undefined && !validMatchRewards(settings.matchRewards)) throw Error('对局金币奖励配置无效。')
  if (settings.missionRewards !== undefined && !validMissionRewards(settings.missionRewards)) throw Error('任务金币奖励配置无效。')
  return { activity: settings.activity, matchRewards: settings.matchRewards, missionRewards: settings.missionRewards }
}
