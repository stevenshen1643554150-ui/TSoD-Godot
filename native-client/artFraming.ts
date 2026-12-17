import { battleCatalog } from '../src/data/collection'
import { defaultPlayerSkinCrop } from '../src/data/playerSkinCrops'
import { battleOnlyPlayerSkins, publishedPlayerSkins } from '../src/data/playerSkins'
import { publishedContent, type PublishedContent } from '../src/data/publishedContent'
import { artSurfaces, defaultCrop, illustratedUnits, type ArtSurface } from '../src/ui/unitArt'

declare const __TSOD_NATIVE_ART_CROPS__: PublishedContent['crops']
const crops = typeof __TSOD_NATIVE_ART_CROPS__ === 'undefined' ? publishedContent?.crops : __TSOD_NATIVE_ART_CROPS__
const legacyUnitIds: Record<string, string> = {
  'avalon-assassin': 'round-table-assassin',
  'avalon-loyal': 'round-table-loyal',
  'avalon-minion': 'round-table-minion',
  'avalon-oberon': 'round-table-oberon',
}
const allUnitIds = [...new Set([...Object.keys(battleCatalog.units), ...illustratedUnits])]
const unitDefault = (id: string) => Object.fromEntries((Object.keys(artSurfaces) as ArtSurface[]).map(surface => [surface, defaultCrop(id, surface)]))
const skinKeys = [...publishedPlayerSkins.map(skin => [skin.id, 'skin-' + skin.id] as const),
  ...battleOnlyPlayerSkins.map(skin => [skin.id, 'battle-skin-' + skin.id] as const),
  ['Steven', 'avatar'], ['Zack', 'opponent-avatar']]
export const artworkDefaultFraming = Object.fromEntries([
  ...allUnitIds.map(id => [id, unitDefault(id)]),
  ...skinKeys.map(([id, key]) => [key, { avatar: defaultPlayerSkinCrop(id, 'avatar'), deck: defaultPlayerSkinCrop(id, 'deck') }]),
])
export const artworkFraming = Object.fromEntries([
  ...Object.entries(crops?.units ?? {}),
  ...allUnitIds.map(id => [id, {
    ...unitDefault(id),
    ...crops?.units?.[legacyUnitIds[id]],
    ...crops?.units?.[id],
  }]),
  ...Object.entries(crops?.cards ?? {}),
  ...skinKeys.map(([id, key]) => [key, {
    avatar: crops?.skins?.[id]?.avatar ?? defaultPlayerSkinCrop(id, 'avatar'),
    deck: crops?.skins?.[id]?.deck ?? defaultPlayerSkinCrop(id, 'deck'),
  }]),
])
