import assert from 'node:assert/strict'
import { test } from 'vitest'
import { retainProtectedChallenges } from './challenge-draft-protection.mjs'

const original = { id: 'chapter-2-1-puzzle', title: '一根系着悲欢', pageId: 'puzzles-lethal', scene: { randomState: 2046049606 } }
const pages = [{ id: 'puzzles-lethal' }]

test('preserves the original saved scene during an ordinary edit of other levels', () => {
  const edited = { id: 'other', title: 'Edited' }
  const result = retainProtectedChallenges([original], [structuredClone(original), edited], pages)
  assert.equal(result[0], original)
  assert.equal(result[1], edited)
})

test('rejects deleting or replacing an author level and deleting its map page', () => {
  assert.throws(() => retainProtectedChallenges([original], [], pages), /不能删除/)
  assert.throws(() => retainProtectedChallenges([original], [{ ...original, scene: { randomState: 1 } }], pages), /不能修改/)
  assert.throws(() => retainProtectedChallenges([original], [{ id: original.id }], pages), /不能修改/)
  assert.throws(() => retainProtectedChallenges([original], [original], []), /地图页不能删除/)
  assert.deepEqual(retainProtectedChallenges([original], [structuredClone(original)], pages), [original])
})
