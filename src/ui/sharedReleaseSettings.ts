import { readArenaAi } from '../data/arenaSettings'
import { readActivity, type ActivityConfig } from '../data/activity'
import { readMatchRewards, type MatchRewards } from '../data/matchRewards'
import { readMissionRewards, type MissionRewards } from '../data/missions'
import { readOnlineDeckTools, type OnlineDeckTools } from '../data/onlineDeckTools'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { readTurnTimes, type TurnTimes } from './turnClock'

export type SharedReleaseSettings = { times: TurnTimes; deckTools: OnlineDeckTools; arenaTrainingOpen: boolean;
  activity?: ActivityConfig; matchRewards?: MatchRewards; missionRewards?: MissionRewards }

export const readSharedReleaseSettings = () => requestOnlinePublisher<{ settings: SharedReleaseSettings; saved: boolean }>({
  command: 'shared-release-settings',
})

export const saveSharedReleaseSettings = (settings: Partial<SharedReleaseSettings>) =>
  requestOnlinePublisher<{ settings: SharedReleaseSettings }>({ command: 'save-native-release-settings', settings,
    seed: { times: readTurnTimes(), deckTools: readOnlineDeckTools(), arenaTrainingOpen: readArenaAi(),
      activity: readActivity(), matchRewards: readMatchRewards(), missionRewards: readMissionRewards() } })
