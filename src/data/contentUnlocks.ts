import { collection, packNames } from './collection'
import { defaultPlayerSkin, isPlayerSkin, officialPlayerSkins, savedPlayerSkinId, type PlayerSkinId } from './playerSkins'
import type { DeckList } from '../engine/deck'

export const contentKinds = { skin: '牌手皮肤', unit: '随从牌', card: '游戏牌' } as const
export type ContentKind = keyof typeof contentKinds
export type Unlocks = Readonly<Record<string, boolean>>
export const skinUnlockId = (id: PlayerSkinId) => 'skin:' + id

const starterPacks = new Set(['classic', 'yuepunk', 'knights', 'constellations', 'potato', 'gods', 'capital', 'avalon', 'wulin'])
type UnlockableContent = { id: string; name: string; kind: ContentKind; pack?: string; skinId?: PlayerSkinId; defaultUnlocked: boolean }
const cards: readonly UnlockableContent[] = collection.map(entry => ({
  id: entry.id, name: entry.name, kind: entry.kind === 'unit' ? 'unit' : 'card',
  pack: packNames[entry.pack], defaultUnlocked: starterPacks.has(entry.pack),
}))
const byId = new Map(cards.map(item => [item.id, item]))

export function unlockableContent(registry = officialPlayerSkins): readonly UnlockableContent[] {
  return [
    ...registry.map(skin => ({ id: skinUnlockId(skin.id), name: skin.name, skinId: skin.id,
      kind: 'skin' as const, defaultUnlocked: skin.id === defaultPlayerSkin })),
    ...cards,
  ]
}

function defaultUnlock(id: string, registry = officialPlayerSkins) {
  if (id.startsWith('skin:') && isPlayerSkin(id.slice(5), registry)) return id === starterSkinId
  return byId.get(id)?.defaultUnlocked
}
const storageKey = 'dimension-summon.content-unlocks.v1'
const starterSkinId = skinUnlockId(defaultPlayerSkin)

export function contentUnlocked(unlocks: Unlocks, id: string, registry = officialPlayerSkins) {
  if (id === starterSkinId) return true
  const initial = defaultUnlock(id, registry)
  return initial !== undefined && (Object.hasOwn(unlocks, id) ? unlocks[id] : initial)
}

export function availablePlayerSkin(unlocks: Unlocks, id?: PlayerSkinId, registry = officialPlayerSkins): PlayerSkinId {
  return id && contentUnlocked(unlocks, skinUnlockId(id), registry) ? id : defaultPlayerSkin
}

export function lockedDeckCards(unlocks: Unlocks, deck: DeckList) {
  return [...new Set([...deck.units, ...deck.cards])].filter(id => byId.has(id) && !contentUnlocked(unlocks, id))
}

export function setContentUnlocked(unlocks: Unlocks, ids: readonly string[], unlocked: boolean, registry = officialPlayerSkins): Unlocks {
  const next = { ...unlocks }
  for (const id of ids) {
    const initial = defaultUnlock(id, registry)
    if (initial === undefined || id === starterSkinId) continue
    if (unlocked === initial) delete next[id]
    else next[id] = unlocked
  }
  return next
}

export function readContentUnlocks(storage?: Pick<Storage, 'getItem'>, registry = officialPlayerSkins): Unlocks {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(storageKey) ?? 'null')
    const formerKeys = new Map<string, unknown>()
    for (const [key, value] of Object.entries(saved ?? {})) {
      if (!key.startsWith('skin:')) continue
      const id = savedPlayerSkinId(key.slice(5), registry)
      if (id && typeof value === 'boolean') formerKeys.set(skinUnlockId(id), value)
    }
    return Object.fromEntries(unlockableContent(registry).flatMap(item => {
      const value = saved?.[item.id] ?? formerKeys.get(item.id)
      return item.id !== starterSkinId && typeof value === 'boolean' && value !== item.defaultUnlocked
        ? [[item.id, value]] : []
    }))
  } catch { return {} }
}

export function writeContentUnlocks(storage: Pick<Storage, 'setItem'>, unlocks: Unlocks) {
  storage.setItem(storageKey, JSON.stringify(unlocks))
}
