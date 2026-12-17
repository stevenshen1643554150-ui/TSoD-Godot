import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { editableCards } from '../data/collection'
import { updateCardTextBody } from '../data/cardText'
import { cardDescriptionPresentation, displayCardName, setLocalCardText } from './cardLanguage'
import { LinkedCardDescription } from './CollectionDetails'
import { setLanguage } from './language'

afterEach(() => { setLocalCardText({}); setLanguage('zh-CN') })

it('名称、描述和衍生牌链接分别按卡牌编号和语言读取，并保留战场属性前缀', () => {
  const id = 'classic-futiya'
  const original = editableCards.get(id)!
  setLocalCardText({ [id]: { englishName: 'Test Officer', en: { text: 'Summon a Guard.', links: [{ start: 9, end: 14, targetId: 'classic-tiruisha' }] } } })
  expect(editableCards.has('classic-tiruisha')).toBe(true)
  expect(displayCardName(original.name, id)).toBe(original.name)
  expect(cardDescriptionPresentation(original.description, id).text).toBe(original.description)
  setLanguage('en')
  expect(displayCardName(original.name, id)).toBe('Test Officer')
  expect(cardDescriptionPresentation('Attack 4\n' + original.description, id)).toEqual({ text: 'Attack 4\nSummon a Guard.',
    links: [{ start: 18, end: 23, targetId: 'classic-tiruisha' }] })
  const html = renderToStaticMarkup(<LinkedCardDescription text={original.description} id={id} />)
  expect(html).toMatch(/<button[^>]+aria-haspopup="dialog"[^>]*>Guard<\/button>/)
})

it('在链接之前插入文字时移动链接范围，改写链接词时移除该链接', () => {
  const body = { text: '生成卫兵，然后抽牌。', links: [{ start: 2, end: 4, targetId: 'classic-tiruisha' }] }
  const updated = updateCardTextBody(body, '你生成卫兵，然后抽牌。')
  expect(updated.links).toEqual([{ start: 3, end: 5, targetId: 'classic-tiruisha' }])
  expect(updateCardTextBody(updated, '你生成士兵，然后抽牌。').links).toEqual([])
})
