export const playerTitles = {
  newcomer: '初来乍到',
  'first-victory': '初露锋芒',
  'ten-victories': '十战之星',
  'hundred-wins': '百战百胜',
  elder: '长老',
  comeback: '逆风翻盘',
  'let-it-slip': '放虎归山',
  'nova-traveler': '星途旅者',
  'challenge-master': '试炼宗师',
  'super-lucky-star': '超级幸运星',
  'rising-nova': '冉冉新星',
  'formation-breaker': '破阵者',
} as const

export type PlayerTitle = keyof typeof playerTitles

export function isPlayerTitle(id: unknown): id is PlayerTitle {
  return typeof id === 'string' && Object.hasOwn(playerTitles, id)
}

export const currentTitleId = (id: unknown) => id === 'hundred-victories' ? 'hundred-wins' : isPlayerTitle(id) ? id : undefined
export const playerTitleName = (id: unknown) => {
  const title = currentTitleId(id)
  return title ? playerTitles[title] : '暂无称号'
}
