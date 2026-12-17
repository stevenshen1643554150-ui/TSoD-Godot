export const cosmeticSets = {
  frosting: '糖霜派对', cassette: '磁带时代', kite: '纸鸢游园', stargazer: '星轨观测',
} as const

export const cosmeticCatalog = {
  trail: { rainbow: '骄傲', wind: '来去如风', footprints: '千里之行', dust: '一骑绝尘', shadow: '恶劣行径',
    hearts: '情人节', skulls: '万圣节', ornaments: '圣诞节', ...cosmeticSets,
    ink: '墨迹', fiber: '光纤', fireflies: '萤火', ripples: '涟漪', fragments: '碎星', dandelion: '蒲公英' },
  frame: { rainbow: '骄傲', sun: '太阳', gear: '齿轮', nurse: '护士', sunglasses: '墨镜',
    hearts: '情人节', bat: '万圣节', antlers: '圣诞节', ...cosmeticSets,
    laurel: '桂冠', vinyl: '唱片', origami: '折纸', corona: '日冕', moonphase: '月相', enamel: '珐琅' },
} as const

export type CosmeticKind = keyof typeof cosmeticCatalog
export type TrailId = keyof typeof cosmeticCatalog.trail
export type FrameId = keyof typeof cosmeticCatalog.frame
export type EquippedCosmetics = { trail?: TrailId; frame?: FrameId }
export type CosmeticPrize = { type: 'trail'; id: TrailId } | { type: 'frame'; id: FrameId }
export type PlayerCosmetics = {
  unlocked?: { trail?: readonly TrailId[]; frame?: readonly FrameId[] }
  equipped?: EquippedCosmetics
}

export function cosmeticPrize(type: unknown, id: unknown): CosmeticPrize | undefined {
  if (typeof id !== 'string') return
  if (type === 'trail' && Object.hasOwn(cosmeticCatalog.trail, id)) return { type, id: id as TrailId }
  if (type === 'frame' && Object.hasOwn(cosmeticCatalog.frame, id)) return { type, id: id as FrameId }
}

export function cosmeticName(prize: CosmeticPrize) {
  return prize.type === 'trail' ? cosmeticCatalog.trail[prize.id] : cosmeticCatalog.frame[prize.id]
}

export function unlockedCosmetic(cosmetics: PlayerCosmetics | undefined, prize: CosmeticPrize) {
  return prize.type === 'trail' ? cosmetics?.unlocked?.trail?.includes(prize.id) : cosmetics?.unlocked?.frame?.includes(prize.id)
}

export function availableCosmeticPrizes(kind: CosmeticKind, cosmetics?: PlayerCosmetics, revoked: readonly string[] = []) {
  return Object.keys(cosmeticCatalog[kind]).flatMap(id => {
    const prize = cosmeticPrize(kind, id)!
    return unlockedCosmetic(cosmetics, prize) || revoked.includes(kind + ':' + id) ? [] : [prize]
  })
}

export function unlockCosmetic(cosmetics: PlayerCosmetics | undefined, prize: CosmeticPrize): PlayerCosmetics {
  const unlocked = prize.type === 'trail' ? { ...cosmetics?.unlocked, trail: [...(cosmetics?.unlocked?.trail ?? []), prize.id] }
    : { ...cosmetics?.unlocked, frame: [...(cosmetics?.unlocked?.frame ?? []), prize.id] }
  return { ...cosmetics, unlocked }
}

export function revokeCosmetic(cosmetics: PlayerCosmetics = {}, prize: CosmeticPrize): PlayerCosmetics {
  const unlocked = prize.type === 'trail'
    ? { ...cosmetics.unlocked, trail: cosmetics.unlocked?.trail?.filter(id => id !== prize.id) }
    : { ...cosmetics.unlocked, frame: cosmetics.unlocked?.frame?.filter(id => id !== prize.id) }
  const next = { ...cosmetics, unlocked }
  return cosmetics.equipped?.[prize.type] === prize.id ? equipCosmetic(next, prize.type, '') : next
}

export function equipCosmetic(cosmetics: PlayerCosmetics | undefined, type: unknown, id: unknown): PlayerCosmetics {
  if (type !== 'trail' && type !== 'frame') throw new Error('请选择有效的装饰类别。')
  if (id === '') return { ...cosmetics, equipped: { ...cosmetics?.equipped, [type]: undefined } }
  const prize = cosmeticPrize(type, id)
  if (!prize || !unlockedCosmetic(cosmetics, prize)) throw new Error('该装饰尚未解锁。')
  return { ...cosmetics, equipped: { ...cosmetics?.equipped, [prize.type]: prize.id } }
}

export function readPlayerCosmetics(value: unknown): PlayerCosmetics {
  const saved = value as PlayerCosmetics | null
  const trail = Array.isArray(saved?.unlocked?.trail) ? [...new Set(saved.unlocked.trail.filter(id => cosmeticPrize('trail', id)))] : []
  const frame = Array.isArray(saved?.unlocked?.frame) ? [...new Set(saved.unlocked.frame.filter(id => cosmeticPrize('frame', id)))] : []
  return { unlocked: { trail, frame }, equipped: {
    ...(saved?.equipped?.trail && trail.includes(saved.equipped.trail) && { trail: saved.equipped.trail }),
    ...(saved?.equipped?.frame && frame.includes(saved.equipped.frame) && { frame: saved.equipped.frame }),
  } }
}
