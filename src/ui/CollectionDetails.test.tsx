import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test } from 'vitest'
import { collectionDisplayEntries } from '../data/collection'
import { wulinMasterId } from '../data/wulin'
import { CollectionDescription } from './CollectionDetails'
import { CollectionBrowser } from './DeckBuilder'
import { setLanguage } from './language'

afterEach(() => setLanguage('zh-CN'))

test('宗师在图鉴以暗色显示，出现条件单独用斜体标注', () => {
  const master = collectionDisplayEntries.find(entry => entry.id === wulinMasterId)!
  const library = renderToStaticMarkup(<CollectionBrowser banned={[]} />)
  const tile = library.match(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<strong>宗师<\/strong>[\s\S]*?<\/button>/)?.[0]
  expect(tile).toContain('data-content-locked="true"')
  expect(tile).toContain('<small>随从 · 未拥有</small>')
  expect(renderToStaticMarkup(<CollectionBrowser banned={[]} playableOnly />)).not.toContain('<strong>宗师</strong>')
  const description = renderToStaticMarkup(<CollectionDescription entry={master} />)
  expect(description).toContain('无法加入构筑。')
  expect(description).toContain('<em>' + master.catalogOnly!.appearanceCondition + '</em>')
  expect(description.match(/替换一个己方随从/g)).toHaveLength(1)
})

test('宗师的英文技能与斜体说明分别翻译', () => {
  setLanguage('en')
  const master = collectionDisplayEntries.find(entry => entry.id === wulinMasterId)!
  const description = renderToStaticMarkup(<CollectionDescription entry={master} />)
  expect(description).toContain('Cannot be added to a deck.')
  expect(description).toContain('<em>If you have seven different Martial Arts Tournament Plugin cards in your hand')
  expect(description).toContain('regardless of whether it is deployed or alive. 2. Do nothing. Once per match.</em>')
})
