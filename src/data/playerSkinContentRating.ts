export type ContentRating = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
export type ContentRatingLabel = '全年龄' | '12+' | '16+' | '18+' | '21+' | '待审核'

// Configure new skins here using the exact artwork filename without its extension.
const ratings: Readonly<Partial<Record<string, ContentRating>>> = {
  佐伊: 7, 真由纪: 2, 照野: 2, 云舒: 6, 月咏美琴: 7, 羽乃花: 1,
  悠介: 3, 以俊: 1, 伊织: 8, 阳平: 1, 心: 7, 小奈酱: 7, 小奈: 6, 西蒙: 2,
  文森特: 7, 温妮莎: 8, 维斯佩拉: 6, 威廉: 1, 瓦莱丽: 8, 索菲亚: 7,
  史蒂文: 1, 时允: 3, 诗乃: 4, 沙耶: 7, 塞西莉亚: 8, 佩佩: 3, 诺娅: 8, 那由多: 1,
  美咲: 7, 美玲: 6, 露娜: 7, 琉璃: 8, 莉莉: 6, 丽莎: 7, 礼司: 7,
  凯文: 1, 军官芙提雅: 3, 杰瑞米: 1, 慧敏: 7, 芙提雅: 5,
  枫: 1, 多萝西: 2, 丹尼尔: 1, 沧月: 2, 爱丽丝: 2, 千夏: 6, 千翔: 3, 茵黛可: 7,
}

export function skinContentRating(artwork: string): ContentRating | null {
  return Object.hasOwn(ratings, artwork) ? ratings[artwork] ?? null : null
}

export function contentRatingLabel(rating: unknown): ContentRatingLabel {
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 10) return '待审核'
  if (rating <= 4) return '全年龄'
  if (rating <= 6) return '12+'
  if (rating <= 8) return '16+'
  return rating === 9 ? '18+' : '21+'
}
