import type { SavedDeck } from './localDecks'
import type { CardTextOverrides } from './cardText'
import type { PlayerSkin } from './playerSkins'
import type { ContentRestrictions } from './contentRestrictions'
import type { OnlineDeckTools } from './onlineDeckTools'
import type { ActivityConfig } from './activity'
import type { PlazaLayout } from './plazaLayout'
import { defaultMatchRewards, normalizeMatchRewards, type MatchRewards } from './matchRewards'
import { validMissionRewards, type MissionRewards } from './missions'

type Crop = { x: number; y: number; zoom: number }
type CropTable<Surface extends string, Value> = Partial<Record<string, Partial<Record<Surface, Value>>>>

export type PublishedContent = {
  id: string
  version?: string
  skins: PlayerSkin[]
  removedSkinIds?: string[]
  skinOrder?: string[]
  decks: SavedDeck[]
  times: { first: number; early: number; later: number }
  restrictions?: ContentRestrictions
  deckTools?: OnlineDeckTools
  activity?: ActivityConfig
  arenaTrainingOpen?: boolean
  matchRewards?: MatchRewards
  missionRewards?: MissionRewards
  plaza?: PlazaLayout
  effectAssignments?: Record<string, string>
  cardText?: CardTextOverrides
  crops: {
    cards?: CropTable<'card', Crop>
    skins?: CropTable<'avatar' | 'deck', Crop>
    units?: CropTable<'board' | 'hover' | 'library' | 'detail' | 'choice' | 'showcase', Crop & { fit: 'cover' | 'contain' }>
  }
}

declare const __TSOD_RELEASE_CONTENT__: PublishedContent | undefined
declare global {
  var __tsodDestinationRestrictions: ContentRestrictions | undefined
}
const bundledContent = typeof __TSOD_RELEASE_CONTENT__ === 'undefined' ? undefined : __TSOD_RELEASE_CONTENT__
const destinationRestrictions = globalThis.__tsodDestinationRestrictions
export const publishedContent = bundledContent && destinationRestrictions
  ? { ...bundledContent, restrictions: destinationRestrictions } : bundledContent
export const publishedMatchRewards = normalizeMatchRewards(publishedContent?.matchRewards) ?? defaultMatchRewards
export const publishedMissionRewards = validMissionRewards(publishedContent?.missionRewards) ? publishedContent.missionRewards : undefined
