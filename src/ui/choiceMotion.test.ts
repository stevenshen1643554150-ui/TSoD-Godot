import { expect, it } from 'vitest'
import { choiceDockTransform } from './choiceMotion'

it('查看和密文飞向恢复按钮的中心，等比缩小后装入按钮', () => {
  const panel = { left: 100, top: 160, width: 480, height: 300 }
  const dock = { left: 592, top: 73, width: 118, height: 45 }
  expect(choiceDockTransform(panel, dock)).toBe('translate(311px, -214.5px) scale(0.15)')
  expect(choiceDockTransform(panel, { ...dock, width: 0 })).toBeUndefined()
})
