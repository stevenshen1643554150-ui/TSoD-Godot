import { expect, it } from 'vitest'
import type { Card } from '../engine/model'
import { discardContents, discardFromTop } from './DiscardPile'
import { cardMarksOf } from './CardMarks'

it('最后弃置的普通牌在最上，预览取三张，整堆展示最多四十张', () => {
  const cards: Card[] = Array.from({ length: 44 }, (_, i) => ({ id: String(i + 1), definitionId: 'classic-01' }))
  cards.push({ id: 'generated-card-99', definitionId: 'classic-04' }, { id: 'other-derived', definitionId: 'classic-04', derived: true })
  const visible = discardContents(cards)
  expect(discardFromTop(visible, 3).map(card => card.id)).toEqual(['44', '43', '42'])
  expect(discardFromTop(visible).map(card => card.id)).toEqual(Array.from({ length: 40 }, (_, i) => String(44 - i)))
  expect(cards.at(-1)?.id).toBe('other-derived')
  expect(discardFromTop([])).toEqual([])
})

it('衍生和幻影分别读取，双标记可同时显示，兼容旧生成牌编号', () => {
  const card = { id: 'test', definitionId: 'classic-04' }
  expect(cardMarksOf(card)).toEqual([])
  expect(cardMarksOf({ ...card, phantom: true })).toEqual(['phantom'])
  expect(cardMarksOf({ ...card, derived: true, phantom: true })).toEqual(['derived', 'phantom'])
  expect(cardMarksOf({ ...card, id: 'generated-card-42' })).toEqual(['derived'])
})
