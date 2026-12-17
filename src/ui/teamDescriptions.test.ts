import { expect, test } from 'vitest'
import text from '../data/teamDescriptions.json'
import { battleCatalog } from '../data/collection'
import { cardDescriptionPresentation } from './cardLanguage'

test('2v2 文案与属性前缀共存，切回原模式恢复原文', () => {
  for (const [id, description] of Object.entries(text)) {
    const source = (battleCatalog.units[id] ?? battleCatalog.cards[id]).description!
    const body = '4/7\n' + source
    expect(cardDescriptionPresentation(body, id, 'zh', true).text, id).toBe('4/7\n' + description)
    expect(cardDescriptionPresentation(body, id, 'zh').text, id).toBe(body)
    expect(cardDescriptionPresentation(body, id, 'en', true).text, id).not.toMatch(/[一-鿿]/)
  }
})

