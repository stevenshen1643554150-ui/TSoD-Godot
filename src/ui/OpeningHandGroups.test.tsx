import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { battleCatalog } from '../data/collection'
import { SpectatorOpeningHands } from './OpeningHandGroups'

it('观战只展示获准的起手牌面，其余为牌背，四席都没有选牌按钮', () => {
  const hidden = { confirmed: false, groups: [{ size: 3 }, { size: 3 }, { size: 3 }] }
  const html = renderToStaticMarkup(<SpectatorOpeningHands
    seats={['p2', 'p4', 'p1', 'p3']} names={{ p1: 'A1', p2: 'B1', p3: 'A2', p4: 'B2' }}
    catalog={battleCatalog} preview={() => ({ 'data-preview-trigger': '' })}
    hands={{ p1: hidden, p2: hidden, p4: hidden, p3: {
      confirmed: true, groups: [{ size: 1, cards: [{ id: 'visible', definitionId: 'classic-02' }], selected: true }],
    } }} />)
  for (const seat of ['A1', 'A2', 'B1', 'B2']) expect(html).toContain(seat + '的起手牌')
  expect(html.match(/spectator-opening-back/g)).toHaveLength(27)
  expect(html.match(/data-preview-trigger/g)).toHaveLength(1)
  expect(html).toContain('军用无人机')
  expect(html).not.toContain('<button')
})
