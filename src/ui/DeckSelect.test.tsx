import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { battleDeckGroups, DeckSelect } from './DeckSelect'

const personal = [{ id: 'personal', name: '实战自组' }]
const examples = [{ id: 'sample', name: '官方样本' }]

function renderPicker(own: typeof personal, pageSize?: number) {
  return renderToStaticMarkup(<DeckSelect label="出战套牌" value="sample" choose={() => {}}
    groups={battleDeckGroups(own, examples)} pageSize={pageSize} />)
}

it('出战选择器先列个人套牌，即使已选的是示例套牌', () => {
  expect(renderPicker(personal)).toMatch(/你的套牌.*实战自组.*示例套牌.*官方样本/)
  expect(renderPicker(personal, 1)).toMatch(/你的套牌.*实战自组/)
  expect(renderPicker(personal, 1)).not.toContain('示例套牌')
})

it('没有个人套牌时直接显示示例选项', () => {
  const html = renderPicker([], 1)
  expect(html).not.toContain('你的套牌')
  expect(html).toMatch(/示例套牌.*官方样本/)
})
