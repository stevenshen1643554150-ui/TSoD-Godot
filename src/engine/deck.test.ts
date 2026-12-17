import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { readDecks, writeDecks, type SavedDeck } from '../data/localDecks'
import { deckErrors } from './deck'
import { createMatch } from './game'

it('同名跨 ID 的牌共用两张限制，构筑与发起对战使用同一校验', () => {
  const alias = { ...battleCatalog.cards['classic-01'], id: 'copy-from-new-pack' }
  const catalog = { ...battleCatalog, cards: { ...battleCatalog.cards, [alias.id]: alias } }
  const invalid = { ...sampleDeck, cards: [...sampleDeck.cards.slice(0, -1), alias.id] }
  expect(deckErrors(catalog, invalid)).toEqual(['同名游戏牌最多两张。'])
  expect(() => createMatch(catalog, { p1: invalid, p2: sampleDeck }, 32)).toThrow('同名游戏牌最多两张。')
})

it('本地草稿可保存，合法套牌还原后保留三路顺序并实际用于双方对战', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) } }
  const ordered = { ...sampleDeck, id: 'trio', name: '测试套牌', units: [...sampleDeck.units].reverse() }
  const draft = { id: 'draft', name: '草稿', units: [], cards: [] }
  writeDecks(storage, [ordered, draft])
  const [restored, unfinished] = readDecks(storage)
  expect(restored).toEqual(ordered)
  expect(deckErrors(battleCatalog, unfinished)).toHaveLength(2)
  const state = createMatch(battleCatalog, { p1: restored, p2: sampleDeck }, 15)
  expect(state.players.p1.units.map(unit => unit.definitionId)).toEqual(ordered.units)
  expect(state.players.p2.units.map(unit => unit.definitionId)).toEqual(sampleDeck.units)
  expect([...state.players.p1.hand, ...state.players.p1.deck].map(card => card.definitionId).sort())
    .toEqual([...sampleDeck.cards].sort())
})

it('本地套牌分别保存绑定皮肤，并兼容没有皮肤或皮肤无效的旧数据', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) } }
  const first: SavedDeck = { ...sampleDeck, id: 'a', name: '同构筑 A', skin: 'Lisa' }
  const second: SavedDeck = { ...first, id: 'b', name: '同构筑 B', skin: 'Steven' }
  const legacy = { ...sampleDeck, id: 'old', name: '旧套牌' }
  writeDecks(storage, [first, second, legacy])
  const [key, raw] = [...values.entries()][0]
  const saved = JSON.parse(raw)
  saved.push({ ...legacy, id: 'invalid', skin: 'unknown' })
  storage.setItem(key, JSON.stringify(saved))

  expect(readDecks(storage)).toEqual([first, second, legacy, { ...legacy, id: 'invalid' }])
  expect(createMatch(battleCatalog, { p1: first, p2: second }, 18))
    .toEqual(createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 18))
})

it('从旧套牌移除退出牌库的占位项，保留正式牌、套牌身份和其他未知定义', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) } }
  const saved = { id: 'mixed', name: '旧混合套牌', units: ['classic-js', 'sentinel', 'classic-as'],
    cards: ['audio-1', 'classic-01', 'cipher-1', 'future-pack-card', 'image-1', 'audio-8'] }
  writeDecks(storage, [saved])
  const expected = { ...saved, units: ['classic-js', 'classic-as'], cards: ['classic-01', 'future-pack-card'] }
  expect(readDecks(storage)).toEqual([expected])
  expect(JSON.parse([...values.values()][0])).toEqual([expected])
  expect(deckErrors(battleCatalog, expected)).toContain('必须构筑三个不同的随从。')
})
