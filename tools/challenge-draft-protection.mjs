import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

export function retainProtectedChallenges(previous, next, pages) {
  const protectedChallenges = JSON.parse(readFileSync(new URL('../src/data/protectedChallenges.json', import.meta.url), 'utf8'))
  const protectedLevels = new Map(previous.filter(level => Object.hasOwn(protectedChallenges, level.id))
    .map(level => [level.id, level]))
  const retained = new Set()
  const pageIds = new Set(pages?.map(page => page?.id) ?? ['main'])
  const levels = next.map(level => {
    const original = protectedLevels.get(level?.id)
    if (!original) return level
    if (retained.has(level.id) || !isDeepStrictEqual(level, original)) {
      throw new Error('作者关卡「' + original.title + '」已锁定，不能修改。')
    }
    if (!pageIds.has(original.pageId ?? 'main')) {
      throw new Error('作者关卡「' + original.title + '」所在的地图页不能删除。')
    }
    retained.add(level.id)
    return original
  })
  for (const [id, level] of protectedLevels) {
    if (!retained.has(id)) throw new Error('作者关卡「' + level.title + '」已锁定，不能删除。')
  }
  return levels
}
