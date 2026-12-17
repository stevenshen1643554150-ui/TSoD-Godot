import { battleCatalog } from '../src/data/collection'
import { challengeLevels, nextChallengeLevel, validateChallengePages, validateChallenges, visibleChallengeMap,
  type Challenge } from '../src/data/challenges'
import { publishedRestrictions } from '../src/data/contentRestrictions'
import { publishedPlayerSkins } from '../src/data/playerSkins'
import { publishedContent } from '../src/data/publishedContent'
import { isTutorialStage, nextTutorialStage, tutorialMap } from '../src/data/tutorialCourse'
import type { Economy } from '../src/data/economy'
import { rewardView } from './offlineProfile'

declare const __TSOD_NATIVE_CHALLENGES__: { pages?: unknown; levels: unknown[] } | undefined

export function createOfflineCampaigns(input = typeof __TSOD_NATIVE_CHALLENGES__ === 'undefined' ? undefined : __TSOD_NATIVE_CHALLENGES__) {
  const pages = validateChallengePages(input?.pages)
  const registry = [...publishedPlayerSkins, ...(publishedContent?.removedSkinIds ?? []).map(id =>
    ({ id, name: id, artwork: id, contentRating: null }))]
  const definitions = validateChallenges(input?.levels ?? [], battleCatalog, pages, registry)
  const map = (economy: Economy) =>
    challengeLevels(definitions, publishedRestrictions, economy.clearedChallenges ?? [], publishedPlayerSkins, pages)
  const withPrizes = <T extends ReturnType<typeof visibleChallengeMap>>(view: T) => ({
    ...view, levels: view.levels.map(level => ({ ...level, prizes: rewardView(level.reward) })),
  })
  return {
    view(economy: Economy, tutorial: boolean) {
      return withPrizes(tutorial ? tutorialMap(economy.tutorialStage, 'Daniel') : visibleChallengeMap(map(economy), pages))
    },
    challenge(id: unknown, economy: Economy): Challenge {
      const info = map(economy).find(level => level.id === id)
      if (!info || info.locked || info.blocked) throw Error('这关尚不可开始。')
      return definitions.find(level => level.id === id)!
    },
    tutorial(id: unknown, economy: Economy) {
      const stage = Number(id)
      if (!isTutorialStage(stage) || stage > (economy.tutorialStage ?? 0) + 1) throw Error('这关尚不可开始。')
      return stage
    },
    next(economy: Economy, kind: 'challenge' | 'tutorial', id: string) {
      if (kind === 'tutorial') {
        const next = nextTutorialStage(Number(id))
        return next !== undefined && next <= (economy.tutorialStage ?? 0) + 1 ? String(next) : undefined
      }
      return nextChallengeLevel(map(economy), id)?.id
    },
  }
}
