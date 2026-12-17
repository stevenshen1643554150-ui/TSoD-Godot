import { playerSkinName, savedPlayerSkinId, type PlayerSkinId, type PlayerSkinRegistry } from '../data/playerSkins'
import type { PlayerId, SeatMap } from '../engine/events'

export type PlayerSkins = SeatMap<PlayerSkinId>
export type PlayerNames = Readonly<SeatMap<string>>
export const seatNames: PlayerNames = { p1: '玩家一', p2: '玩家二' }
export const aiPlayerName = (skin: PlayerSkinId, registry?: PlayerSkinRegistry) =>
  playerSkinName(savedPlayerSkinId(skin, registry) ?? skin, registry) + '（AI）'
export const battlePortraitName = (name: string, battleSkin?: PlayerSkinId) =>
  battleSkin ? playerSkinName(battleSkin) : name

export function displayPlayerText(text: string, names: PlayerNames) {
  return text.replace(/玩家[一二]/g, seat => names[seat === '玩家一' ? 'p1' : 'p2'])
}
