export const unitArtCropKey = 'dimension-summon.unit-art.v2'
export const legacyUnitArtCropKey = 'dimension-summon.unit-art.v1'
export const playerSkinCropKey = 'dimension-summon.player-skin-crops.v1'
export const gameCardCropKey = 'dimension-summon.game-card-crops.v1'
export const pendingArtCropKey = (key: string) => key + '.pending'

export function isArtCropStorageKey(key: string) {
  return key === legacyUnitArtCropKey || [unitArtCropKey, playerSkinCropKey, gameCardCropKey]
    .some(cropKey => key === cropKey || key === pendingArtCropKey(cropKey))
}
