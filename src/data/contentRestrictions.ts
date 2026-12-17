import type { DeckList } from '../engine/deck'
import { publishedContent } from './publishedContent'
import type { PlayerSkinRegistry } from './playerSkins'
import { skinClassification, type SkinClassifications } from './playerSkinClassification'

export type ContentRestrictions = { cards: readonly string[]; skins: readonly string[] }
export type LocalContentRestrictions = ContentRestrictions & { skinSexinessLimit: number | null }
export const emptyContentRestrictions: ContentRestrictions = { cards: [], skins: [] }
export const publishedRestrictions = publishedContent?.restrictions ?? emptyContentRestrictions
export const contentRestrictionsKey = 'dimension-summon.dev-content-restrictions.v1'
export const temporarilyBanned = '暂时禁止使用'

export function bannedDeckCards(deck: DeckList, cardIds: readonly string[]) {
  return [...new Set([...deck.units, ...deck.cards])].filter(id => cardIds.includes(id))
}

export function allowedSkin(skin: string, disabled: readonly string[], fallback: string) {
  return disabled.includes(skin) ? fallback : skin
}

export function skinsAboveSexinessLimit(registry: PlayerSkinRegistry, classifications: SkinClassifications, limit: number | null) {
  return limit === null ? [] : registry.filter(skin => skinClassification(skin.artwork, classifications).sexiness > limit)
}

export function effectiveContentRestrictions(settings: LocalContentRestrictions, automaticSkinIds: readonly string[]): ContentRestrictions {
  return { cards: settings.cards, skins: [...new Set([...settings.skins, ...automaticSkinIds])] }
}

export function readContentRestrictions(storage?: Pick<Storage, 'getItem'>): LocalContentRestrictions {
  try {
    const source = JSON.parse((storage ?? localStorage).getItem(contentRestrictionsKey) ?? '{}')
    const ids = (input: unknown) => Array.isArray(input)
      ? [...new Set(input.filter((id): id is string => typeof id === 'string' && id.length > 0))]
      : []
    const limit = source?.skinSexinessLimit
    return { cards: ids(source?.cards), skins: ids(source?.skins),
      skinSexinessLimit: Number.isInteger(limit) && limit >= 1 && limit <= 10 ? limit : null }
  } catch { return { ...emptyContentRestrictions, skinSexinessLimit: null } }
}
