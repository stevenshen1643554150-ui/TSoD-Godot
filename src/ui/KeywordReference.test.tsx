import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { battleCatalog, collectionEntries } from '../data/collection'
import { CardDescription } from './KeywordReference'
import { keywordsInText, phantomKeyword } from './keywords'

it('黑暗祭祀牌面只保留本牌效果，幻影重复出现时只列一条释义', () => {
  const text = battleCatalog.cards['potato-16'].description
  expect(text).toBe('效果一：将你的所有手牌变为幻影牌。\n效果二：本回合内，每当你使用一张幻影牌时，将一张非幻影复制置入你的手牌。')
  expect(keywordsInText(text)).toEqual([phantomKeyword])
  const html = renderToStaticMarkup(<CardDescription text={text} />)
  expect(html.match(/<mark class="card-keyword">幻影<\/mark>/g)).toHaveLength(3)
  expect(html.match(/<dt>幻影<\/dt>/g)).toHaveLength(1)
  expect(html).toContain(phantomKeyword.meaning)
})

it('军用加工厂的幻影描述复用统一释义', () => {
  const text = battleCatalog.cards['classic-09'].description
  expect(text).toContain('耐久为4、3、2或1')
  expect(text).toMatch(/军用望远镜.*军用强心剂.*军用口粮.*军用无人机/)
  expect(collectionEntries.get('classic-09')?.description).toBe(text)
  expect(keywordsInText(text)).toEqual([phantomKeyword])
  expect(renderToStaticMarkup(<CardDescription text={text} />)).toContain('。</span><br/><span>效果二：')
})

it('宏武在构筑和对局共用两条完整的技能描述', () => {
  const text = battleCatalog.units['yuepunk-hongwu'].description!
  expect(text).toBe('技能一：每当其他己方随从与此随从换位后，为其恢复4点生命，然后使此随从获得1枚印记。\n技能二：每当此随从拥有至少3枚印记后，重置此随从的印记，然后为你恢复4点生命。')
  expect(collectionEntries.get('yuepunk-hongwu')?.description).toBe(text)
  expect(renderToStaticMarkup(<CardDescription text={text} />)).toContain('。</span><br/><span>技能二：')
})

it('单项描述保留次数限制并且没有编号或额外换行', () => {
  const text = battleCatalog.units['gods-mamen'].description!
  expect(text).toContain('每回合限一次。')
  const html = renderToStaticMarkup(<CardDescription text={text} />)
  expect(html).not.toContain('技能一')
  expect(html).not.toContain('<br')
})
