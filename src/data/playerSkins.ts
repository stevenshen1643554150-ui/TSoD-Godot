import { publishedContent } from './publishedContent'
import { futiyaBattleSkin, futiyaBattleSkinName } from '../engine/model'
import { skinContentRating, type ContentRating } from './playerSkinContentRating'

export type PlayerSkinId = string
export type PlayerSkin = { id: PlayerSkinId; name: string; artwork: string; formerName?: string; contentRating: ContentRating | null }
export type PlayerSkinRegistry = readonly PlayerSkin[]

function withContentRating(skin: Omit<PlayerSkin, 'contentRating'>): PlayerSkin {
  return { ...skin, contentRating: skinContentRating(skin.artwork) }
}

export const defaultPlayerSkin = 'Steven'
export const futiyaPlayerSkin = 'Futiya'
export const battleOnlyPlayerSkins: PlayerSkinRegistry = [
  { id: futiyaBattleSkin, name: futiyaBattleSkinName, artwork: futiyaBattleSkinName },
].map(withContentRating)
export const officialPlayerSkins: PlayerSkinRegistry = [
  { id: 'Steven', name: '史蒂文', artwork: '史蒂文' },
  { id: 'Daniel', name: '丹尼尔', artwork: '丹尼尔' },
  { id: 'Lisa', name: '丽莎', artwork: '丽莎' },
  { id: 'Dorathy', name: '多萝西', artwork: '多萝西' },
  { id: 'Nico', name: '以俊', artwork: '以俊', formerName: '尼克' },
  { id: 'Elsa', name: '爱莎', artwork: '爱莎' },
  { id: 'Kelvin', name: '凯文', artwork: '凯文' },
  { id: 'William', name: '威廉', artwork: '威廉' },
  { id: futiyaPlayerSkin, name: '芙提雅', artwork: '芙提雅' },
  ...[
    ['真由纪', 'Mayuki'], ['莉莉', 'Lily'], ['诺娅', 'Noa'],
    ['阳平', 'Youhei'], ['文森特', 'Vincent'], ['瓦莱丽', 'Valerie'],
  ].map(([name, formerName]) => ({ id: name, name, artwork: name, formerName })),
  ...['沧月', '雾赊'].map(name => ({ id: name, name, artwork: name })),
].map(withContentRating)

const artFiles = import.meta.glob<string>('../../美术/卡绘/牌手皮肤/*.{png,webp,jpg,jpeg}',
  { eager: true, query: '?url', import: 'default' })
const art = new Map<string, string>()
const extensions = ['png', 'webp', 'jpg', 'jpeg']

for (const [path, url] of Object.entries(artFiles).sort(([a], [b]) =>
  extensions.indexOf(a.split('.').at(-1)!) - extensions.indexOf(b.split('.').at(-1)!))) {
  const filename = path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'))
  if (!art.has(filename)) art.set(filename, url)
}

export const playerSkinRegistryStorageKey = 'dimension-summon.player-skin-registry.v1'
const nameKey = (name: string) => name.normalize('NFKC').trim().toLowerCase()
const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
function artworkNames(skin: PlayerSkin) {
  // Keep the hidden skin ID for older replays and crops, while reserving 芙提雅.png for the collectible skin.
  if (skin.id === futiyaBattleSkin) return [skin.artwork]
  return skin.id === 'Dorathy' ? [skin.artwork, 'Dorothy', skin.id] : [skin.artwork, skin.id]
}
const matchesStoredName = (skin: PlayerSkin, name: string) =>
  matchesArtwork(skin, name) || (skin.formerName !== undefined && sameName(skin.formerName, name))
const matchesArtwork = (skin: PlayerSkin, filename: string) => artworkNames(skin).some(name => sameName(name, filename))
const isBattleOnlyName = (name: string) => battleOnlyPlayerSkins.some(skin => matchesStoredName(skin, name) || sameName(skin.name, name))
const isBattleOnlyId = (id: string) => battleOnlyPlayerSkins.some(skin => sameName(skin.id, id))

export function removedPlayerSkinIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string =>
    typeof id === 'string' && id.length > 0 && id !== defaultPlayerSkin))] : []
}

export function mergePlayerSkinRegistry(additions: unknown, removed: unknown = []): PlayerSkinRegistry {
  const deleted = new Set(removedPlayerSkinIds(removed))
  const registry = officialPlayerSkins.filter(skin => !deleted.has(skin.id))
  if (!Array.isArray(additions)) return registry
  for (const entry of additions) {
    if (typeof entry?.id !== 'string' || typeof entry.name !== 'string' || typeof entry.artwork !== 'string' ||
        !entry.id.trim() || !entry.name.trim() || !entry.artwork.trim() || entry.name.length > 60 ||
        deleted.has(entry.id) || entry.id === defaultPlayerSkin || isBattleOnlyId(entry.id) ||
        [entry.id, entry.name, entry.artwork].some(isBattleOnlyName)) continue
    const original = officialPlayerSkins.find(skin => skin.id === entry.id)
    if (original && !matchesStoredName(original, entry.artwork)) continue
    if (registry.some(skin => skin.id !== original?.id && (matchesStoredName(skin, entry.id) || sameName(skin.name, entry.name) ||
      matchesStoredName(skin, entry.name) || matchesStoredName(skin, entry.artwork)))) continue
    const rename = original?.id === 'Nico' ? original : undefined
    const previousName = rename?.formerName
    const skin = withContentRating({ ...original, id: entry.id,
      name: rename && previousName && sameName(entry.name, previousName) ? rename.name : entry.name,
      artwork: rename && previousName && sameName(entry.artwork, previousName) ? rename.artwork : entry.artwork })
    const position = registry.findIndex(item => item.id === skin.id)
    if (position === -1) registry.push(skin)
    else registry[position] = skin
  }
  return registry
}

export function orderPlayerSkins(registry: PlayerSkinRegistry, order: unknown): PlayerSkinRegistry {
  if (!Array.isArray(order)) return registry
  const remaining = new Map(registry.map(skin => [skin.id, skin]))
  const ordered: PlayerSkin[] = []
  for (const id of order) {
    if (typeof id !== 'string') continue
    const skin = remaining.get(id)
    if (skin) { ordered.push(skin); remaining.delete(id) }
  }
  return [...ordered, ...remaining.values()]
}

export const publishedPlayerSkins = mergePlayerSkinRegistry(publishedContent?.skins, publishedContent?.removedSkinIds)
export const publishedSkinOrder = orderPlayerSkins(publishedPlayerSkins, publishedContent?.skinOrder).map(skin => skin.id)

export function savedPlayerSkinId(id: unknown, registry = officialPlayerSkins): PlayerSkinId | undefined {
  if (typeof id !== 'string' || isBattleOnlyId(id)) return
  return registry.find(skin => skin.id === id)?.id ?? officialPlayerSkins.find(skin => matchesStoredName(skin, id))?.id
}

export const isPlayerSkin = (id: unknown, registry = officialPlayerSkins): id is PlayerSkinId =>
  typeof id === 'string' && registry.some(skin => skin.id === id)
export const registeredPlayerSkin = (id: unknown, registry: PlayerSkinRegistry) =>
  isPlayerSkin(id, registry) ? id : defaultPlayerSkin
export const playerSkinName = (id: PlayerSkinId, registry = officialPlayerSkins) =>
  (battleOnlyPlayerSkins.find(skin => skin.id === id) ?? registry.find(skin => skin.id === id))?.name ?? id
export function playerSkinArt(id: PlayerSkinId, registry = officialPlayerSkins, artwork: ReadonlyMap<string, string> = art) {
  const skin = battleOnlyPlayerSkins.find(entry => entry.id === id) ?? registry.find(entry => entry.id === id)
  return skin && artworkNames(skin).map(filename => artwork.get(filename)).find(Boolean)
}

export function pendingPlayerSkins(registry: PlayerSkinRegistry, artwork: ReadonlyMap<string, string> = art) {
  return [...artwork].filter(([filename]) => !isBattleOnlyName(filename) && !registry.some(skin => matchesStoredName(skin, filename)))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([filename, url]) => ({ filename, url, contentRating: skinContentRating(filename) }))
}

export function registerPlayerSkin(registry: PlayerSkinRegistry, filename: string, displayName: string,
  artwork: ReadonlyMap<string, string> = art): PlayerSkinRegistry {
  const name = displayName.trim()
  if (!name || name.length > 60) throw new Error('请输入 1 至 60 个字符的牌手名称。')
  if (isBattleOnlyName(name)) throw new Error('该名称仅用于对局内的隐藏皮肤。')
  if (!pendingPlayerSkins(registry, artwork).some(file => file.filename === filename)) throw new Error('图片不存在或已经登记。')
  if (registry.some(skin => sameName(skin.name, name) || matchesStoredName(skin, name))) throw new Error('该牌手名称已经使用。')
  const original = officialPlayerSkins.find(skin => matchesStoredName(skin, filename))
  const entry = withContentRating({ ...original, id: original?.id ?? filename, name, artwork: filename })
  return [...registry, entry]
}

export function unregisterPlayerSkin(registry: PlayerSkinRegistry, id: string): PlayerSkinRegistry {
  if (id === defaultPlayerSkin) throw new Error('史蒂文是默认皮肤，无法删除登记。')
  return registry.filter(skin => skin.id !== id)
}

export function parsePlayerSkinRegistration(input: unknown) {
  const saved = input as { skins?: unknown; removedIds?: unknown; order?: unknown } | unknown[] | null
  if (saved != null && (typeof saved !== 'object' ||
    (!Array.isArray(saved) && Object.hasOwn(saved, 'skins') && !Array.isArray(saved.skins)))) {
    throw new Error('皮肤登记数据格式无效。')
  }
  const record = Array.isArray(saved) ? { skins: saved } : saved
  const removedIds = removedPlayerSkinIds(record?.removedIds)
  const registry = mergePlayerSkinRegistry(record?.skins, removedIds)
  return { registry, removedIds, skinOrder: orderPlayerSkins(registry, record?.order).map(skin => skin.id) }
}

export function loadPlayerSkinRegistration(storage: Pick<Storage, 'getItem'>) {
  return parsePlayerSkinRegistration(JSON.parse(storage.getItem(playerSkinRegistryStorageKey) ?? '[]'))
}

export function readPlayerSkinRegistration(storage?: Pick<Storage, 'getItem'>) {
  try { return loadPlayerSkinRegistration(storage ?? localStorage) }
  catch { return { registry: officialPlayerSkins, removedIds: [], skinOrder: officialPlayerSkins.map(skin => skin.id) } }
}

export function readPlayerSkinRegistry(storage?: Pick<Storage, 'getItem'>): PlayerSkinRegistry {
  return readPlayerSkinRegistration(storage).registry
}

export function playerSkinRegistrationRecord(registry: PlayerSkinRegistry,
  removedIds: readonly string[] = [], skinOrder?: readonly string[]) {
  const originals = new Map(officialPlayerSkins.map(skin => [skin.id, skin]))
  const skins = registry.filter(skin => {
    const original = originals.get(skin.id)
    return !original || original.name !== skin.name || original.artwork !== skin.artwork
  })
  return { skins, removedIds, order: skinOrder }
}

export function writePlayerSkinRegistry(storage: Pick<Storage, 'setItem'>, registry: PlayerSkinRegistry,
  removedIds: readonly string[] = [], skinOrder?: readonly string[]) {
  storage.setItem(playerSkinRegistryStorageKey, JSON.stringify(playerSkinRegistrationRecord(registry, removedIds, skinOrder)))
}
