export type PlayerSkinCrop = { x: number; y: number; zoom: number }
export type PlayerSkinCropSurface = 'avatar' | 'deck'

export const defaultPlayerSkinCrops: Readonly<Record<string, Record<PlayerSkinCropSurface, PlayerSkinCrop>>> = {
  Steven: { avatar: { x: 49, y: 0, zoom: 2.5 }, deck: { x: 50, y: 1, zoom: 1 } },
  Dorathy: { avatar: { x: 58, y: 9, zoom: 2.3 }, deck: { x: 50, y: 16, zoom: 1 } },
  Daniel: { avatar: { x: 79, y: 0, zoom: 2.35 }, deck: { x: 50, y: 0, zoom: 1 } },
  Lisa: { avatar: { x: 40, y: 10, zoom: 2.2 }, deck: { x: 50, y: 12, zoom: 1 } },
  Nico: { avatar: { x: 70, y: 0, zoom: 2.3 }, deck: { x: 50, y: 4, zoom: 1 } },
  Elsa: { avatar: { x: 55, y: 10, zoom: 2.15 }, deck: { x: 50, y: 0, zoom: 1 } },
  暮雨朝云: { avatar: { x: 58, y: 0, zoom: 1.8 }, deck: { x: 50, y: 0, zoom: 1 } },
}

export function defaultPlayerSkinCrop(skin: string, surface: PlayerSkinCropSurface): PlayerSkinCrop {
  return (Object.hasOwn(defaultPlayerSkinCrops, skin) ? defaultPlayerSkinCrops[skin][surface] : undefined)
    ?? { x: 50, y: surface === 'avatar' ? 50 : 25, zoom: 1 }
}
