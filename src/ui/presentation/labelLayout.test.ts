import { expect, it, vi } from 'vitest'
import { arrangeLabels, positionBattleLabels } from './labelLayout'

it('同一随从的伤害、属性、休眠和关键词提示在放大时仍然分开', () => {
  const boxes = [30, 55, 24, 38].map(height => ({ x: 130, y: 145, width: 80, height }))
  const positions = arrangeLabels(boxes, 844, 390)
  for (const [index, offset] of positions.entries()) {
    if (!index) expect(offset.x).toBe(0)
    for (let j = 0; j < index; j++) {
      if (Math.abs(offset.x - positions[j].x) >= 80 * 1.15) continue
      expect(Math.abs(offset.y - positions[j].y)).toBeGreaterThan((boxes[index].height + boxes[j].height) * .575)
    }
  }
})

it('靠近屏幕边缘时保留缩放空间，另一列的独立提示维持原位', () => {
  const boxes = [{ x: 5, y: 8 }, { x: 385, y: 840 }, { x: 190, y: 300 }]
    .map(point => ({ ...point, width: 136, height: 40 }))
  const moves = arrangeLabels(boxes, 390, 844)
  expect(moves[0].x + 5).toBeGreaterThan(136 * .575)
  expect(moves[0].y + 8).toBeGreaterThan(34 + 40 * .575)
  expect(moves[1].x + 385).toBeLessThan(390 - 136 * .575)
  expect(moves[1].y + 840).toBeLessThan(844 - 40 * .575)
  expect(moves[2]).toEqual({ x: 0, y: 0 })
})


it('独立伤害数字在场内跳过测量并清理旧偏移，靠近边缘则重新避让', () => {
  vi.stubGlobal('window', { innerWidth: 844, innerHeight: 390 })
  try {
    const read = vi.fn(() => 56)
    const parent = { matches: () => true, style: { left: '200px', top: '130px' } }
    const label = { parentElement: parent, textContent: '-2', style: { translate: '20px 10px' },
      offsetLeft: 0, offsetTop: -19, get offsetWidth() { return read() }, offsetHeight: 32 }
    const layer = { querySelectorAll: () => [label] } as unknown as HTMLElement
    positionBattleLabels(layer)
    expect(read).not.toHaveBeenCalled()
    expect(label.style.translate).toBe('')
    parent.style.left = '4px'
    positionBattleLabels(layer)
    expect(read).toHaveBeenCalledOnce()
    expect(parseFloat(label.style.translate)).toBeGreaterThan(20)
    parent.style.left = '400px'
    label.textContent = '-123456'
    positionBattleLabels(layer)
    expect(read).toHaveBeenCalledTimes(2)
  } finally { vi.unstubAllGlobals() }
})

it('扣费和互击只在有重叠或越界风险时读取实际尺寸', () => {
  vi.stubGlobal('window', { innerWidth: 844, innerHeight: 390 })
  try {
    const read = vi.fn(() => 56)
    const make = (kind: string, textContent: string, top: number) => ({
      parentElement: { matches: (selector:string) => selector.includes(kind), style:{ left:'300px', top:top+'px' } },
      textContent, style:{ translate:'12px 0' }, offsetLeft:0, offsetTop:-19, offsetHeight:32,
      get offsetWidth() { return read() },
    })
    const labels = [make('.fx-energy', '-1 能量', 120)]
    const layer = { querySelectorAll: () => labels } as unknown as HTMLElement
    positionBattleLabels(layer)
    labels[0].textContent = '+1 Energy'
    positionBattleLabels(layer)
    labels.splice(0, 1, make('.fx-damage','-3',110), make('.fx-damage','-5',270))
    positionBattleLabels(layer)
    expect(read).not.toHaveBeenCalled()
    expect(labels.map(label => label.style.translate)).toEqual(['',''])
    labels[1].parentElement.style.top = '110px'
    positionBattleLabels(layer)
    expect(read).toHaveBeenCalledTimes(2)
    expect(labels[1].style.translate).not.toBe('')
    labels[1].parentElement.style.left = '610px'
    positionBattleLabels(layer)
    expect(read).toHaveBeenCalledTimes(2)
    expect(labels[1].style.translate).toBe('')
    labels[1].parentElement.style.top = '15px'
    positionBattleLabels(layer)
    expect(read).toHaveBeenCalledTimes(4)
  } finally { vi.unstubAllGlobals() }
})
