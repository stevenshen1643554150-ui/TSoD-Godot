import { expect, it } from 'vitest'
import { sampleDeck } from './collection'
import { decodeDeck, encodeDeck, encodeNamedDeck, recoverDeckDraft, sortDeckCards } from './deckCode'

const mixed = {
  units: ['knights-lansiluote', 'classic-kc', 'capital-wolun'],
  cards: [...sampleDeck.cards.filter(id => id !== "classic-01").slice(0, 14), 'classic-01', 'yuepunk-1', 'constellations-1', 'potato-1', 'gods-1', 'capital-1'],
}
const mixedCode = encodeDeck(mixed)
const sorted = sortDeckCards(mixed)

it('新版套牌码保留中文、空格、表情和分隔符，并保持卡牌段兼容', () => {
  const name = '赛季 ~ 伏击 🐉 / 100%'
  const code = encodeNamedDeck({ ...mixed, name })
  expect(code.slice(0, 46)).toBe(mixedCode)
  expect(decodeDeck(code)).toEqual({ ...sorted, name })
  expect(decodeDeck(mixedCode)).toEqual(sorted)
  expect(decodeDeck(code.slice(0, 46) + '\n' + code.slice(46))).toEqual({ ...sorted, name })
  expect(recoverDeckDraft('9Z' + code.slice(2))).toEqual({ ...sorted, units: mixed.units.slice(1), name })
  expect(() => decodeDeck(mixedCode + '~1~%GG')).toThrow('名称信息')
  expect(recoverDeckDraft(mixedCode + '~1~0a0a%GG')).toEqual(sorted)
})

it('套牌码保留随从左中右站位，游戏牌按卡包和编号升序', () => {
  expect(mixedCode.slice(0, 6)).toBe('2C0B6E')
  expect(mixedCode.slice(6, 8)).toBe('0a')
  expect(mixedCode.slice(-10)).toBe('1a3a4a5a6a')
  expect(mixedCode).toHaveLength(46)
  expect(decodeDeck(mixedCode.match(/.{2}/g)!.join(' \n'))).toEqual(sorted)
  expect(encodeDeck({ ...mixed, cards: [...mixed.cards].reverse() })).toBe(mixedCode)
  const oldCode = mixedCode.slice(0, 6) + mixedCode.slice(-2) + mixedCode.slice(6, -2)
  expect(decodeDeck(oldCode).cards[0]).toBe('capital-1')
  expect(encodeDeck(decodeDeck(oldCode))).toBe(mixedCode)
  const other = { ...mixed, units: ['knights-lanmaluoke', ...mixed.units.slice(1)] }
  expect(encodeDeck(other).slice(0, 2)).toBe('2B')
  expect(decodeDeck('2B' + mixedCode.slice(2)).units[0]).toBe('knights-lanmaluoke')
  const undertaker = { ...mixed, units: ['potato-songzangzhe', ...mixed.units.slice(1)] }
  expect(encodeDeck(undertaker).slice(0, 2)).toBe('4M')
  expect(decodeDeck('4M' + mixedCode.slice(2))).toEqual({ ...sorted, units: undertaker.units })
})

it('拒绝不完整代码、未知卡牌，以及大小写类别或位置错误', () => {
  expect(() => decodeDeck(mixedCode.slice(2))).toThrow('46 个字符')
  expect(() => decodeDeck('9B' + mixedCode.slice(2))).toThrow('第 1 张牌')
  expect(() => decodeDeck('2c' + mixedCode.slice(2))).toThrow('应为随从牌')
  expect(() => decodeDeck(mixedCode.slice(0, 6) + '2B' + mixedCode.slice(8))).toThrow('应为游戏牌')
})

it('保存草稿按编号排序，保留重复牌、随从位置及草稿信息', () => {
  const draft = { units: mixed.units, cards: ['capital-1', 'yuepunk-10', 'yuepunk-2', 'yuepunk-2'], invalidCode: true }
  expect(sortDeckCards(draft)).toEqual({ ...draft, cards: ['yuepunk-2', 'yuepunk-2', 'yuepunk-10', 'capital-1'] })
  expect(draft.cards[0]).toBe('capital-1')
})

it('导入出错时草稿恢复可识别的牌，并保持严格导入判定', () => {
  expect(() => decodeDeck(mixedCode + '99')).toThrow()
  expect(recoverDeckDraft(mixedCode + '99')).toEqual(sorted)
  expect(recoverDeckDraft('2C 99 0a')).toEqual({ units: ['knights-lansiluote'], cards: ['classic-01'] })
})

it('导入导出都执行正式构筑校验，拒绝重复随从和超过两张同名牌', () => {
  expect(() => decodeDeck('2C2C' + mixedCode.slice(4))).toThrow('三个不同的随从')
  expect(() => decodeDeck(mixedCode.slice(0, 6) + '0a'.repeat(20))).toThrow('同名游戏牌最多两张')
  expect(() => encodeDeck({ units: mixed.units, cards: mixed.cards.slice(1) })).toThrow('二十张游戏牌')
  expect(() => encodeDeck({ ...mixed, units: ['capital-10.1', ...mixed.units.slice(1)] })).toThrow('三个不同的随从')
})

it('两种模式独立勾选，保留旧码、无名码和草稿的显示偏好', async () => {
  const { toggleDeckMode, shownIn, readDecks } = await import('./localDecks')
  const original = { ...mixed, name: '~2~0~ 双人套牌', id: 'modes', visibleIn: undefined }
  let deck: import('./localDecks').SavedDeck = original
  for (const [solo, team, toggleTeam] of [[true,true,false],[false,true,true],[false,false,false],[true,false,true]]) {
    for (const copy of [decodeDeck(encodeDeck(deck)), decodeDeck(encodeNamedDeck(deck)),
      recoverDeckDraft(encodeNamedDeck(deck)), readDecks({ getItem: () => JSON.stringify([deck]), setItem: () => {} })[0]]) {
      expect(shownIn(copy, false)).toBe(solo)
      expect(shownIn(copy, true)).toBe(team)
    }
    expect(decodeDeck(encodeNamedDeck(deck)).name).toBe(original.name)
    deck = toggleDeckMode(deck, toggleTeam)
  }
  expect(encodeDeck(deck)).toBe(mixedCode)
  expect(() => decodeDeck(mixedCode + '~2~9~')).toThrow()
})

