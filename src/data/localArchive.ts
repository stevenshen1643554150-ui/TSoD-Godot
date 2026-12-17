import { isArtCropStorageKey } from './artCropStorage'
import { isExampleDeckStorageKey } from './exampleDecks'
import { playerSkinRegistryStorageKey } from './playerSkins'
import { contentRestrictionsKey } from './contentRestrictions'
import { onlineDeckToolsKey } from './onlineDeckTools'

export function resetLocalArchive(storage: Pick<Storage, 'key' | 'length' | 'removeItem'>) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
  for (const key of keys) {
    if (key?.startsWith('dimension-summon.') && key !== playerSkinRegistryStorageKey && key !== contentRestrictionsKey && key !== onlineDeckToolsKey &&
        !isArtCropStorageKey(key) && !isExampleDeckStorageKey(key)) storage.removeItem(key)
  }
}
