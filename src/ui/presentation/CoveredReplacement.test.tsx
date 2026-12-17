import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CoveredReplacement } from './CoveredReplacement'

it('双方绳降到不同高度的槽位时，轴心仍固定在画面上边缘之外', () => {
  const viewport = { width: 1440, height: 900 }
  const height = 120
  const anchors = [260, 640].map(y => {
    const markup = renderToStaticMarkup(<CoveredReplacement animation="rappel" duration={1620} viewport={viewport}
      at={{ x: 720, y, width: 90, height }} />)
    const pivot = Number(markup.match(/--rope-pivot:([\d.]+)px/)?.[1])
    return y - height / 2 - pivot
  })
  expect(anchors[0]).toBeLessThan(0)
  expect(anchors[1]).toBe(anchors[0])
})
