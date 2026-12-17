import { expect, it } from 'vitest'
import { defaultExampleDecks, readExampleDecks, writeExampleDecks } from '../data/exampleDecks'
import { displayAiPlayerName, displayBattlePlayerName, displayDeckName } from './displayNames'
import { displayCardName } from './cardLanguage'
import { currentLanguage, setLanguage } from './language'
import { defaultPlayerSkin, officialPlayerSkins, type PlayerSkinRegistry } from '../data/playerSkins'
import { aiPlayerName } from './playerSkins'

it('localizes the traditional AI opponent without translating player nicknames', () => {
  const language = currentLanguage()
  const name = aiPlayerName(defaultPlayerSkin)
  try {
    setLanguage('en')
    expect(displayBattlePlayerName(name, defaultPlayerSkin)).toBe('Steven (AI)')
    expect(displayBattlePlayerName('史蒂文的朋友', defaultPlayerSkin)).toBe('史蒂文的朋友')
    expect(displayBattlePlayerName(name, defaultPlayerSkin, undefined, false)).toBe(name)
    expect(displayBattlePlayerName(name, 'Elsa', undefined, true)).toBe('Aisha (AI)')
    expect(displayBattlePlayerName(name, '尼克', undefined, true)).toBe('Yi-jun (AI)')
    expect(displayBattlePlayerName(name, '新皮肤', undefined, true)).toBe('AI Opponent')
    setLanguage('zh-CN')
    expect(displayBattlePlayerName(name, defaultPlayerSkin)).toBe('史蒂文（AI）')
  } finally { setLanguage(language) }
})

it('provides a distinct English name for AI using every current player skin artwork', () => {
  const files = Object.keys(import.meta.glob('../../美术/卡绘/牌手皮肤/*.{png,webp,jpg,jpeg}'))
  const registry: PlayerSkinRegistry = files.map(file => {
    const artwork = file.slice(file.lastIndexOf('/') + 1, file.lastIndexOf('.'))
    return officialPlayerSkins.find(skin => skin.artwork === artwork) ?? { id: artwork, name: artwork, artwork, contentRating: null }
  })
  expect(registry.length).toBeGreaterThan(1)
  const language = currentLanguage()
  try {
    setLanguage('en')
    for (const skin of registry) {
      expect(displayAiPlayerName(aiPlayerName(skin.id, registry), skin.id, registry), skin.artwork).toMatch(/^[^\p{Script=Han}]+ \(AI\)$/u)
    }
  } finally { setLanguage(language) }
})

it('provides an English name for every bundled and known legacy example', () => {
  const legacy = [
    { id: 'a2a3aea2-ef03-47d4-8f1d-ecd02c1989fe', name: '咒术爆发' },
    { id: 'd8ae381e-7c99-4d04-99cf-bb2abafe9db9', name: '负负得正' },
    { id: '3c895df2-a79a-4c76-a532-2b581b7fff36', name: '弃车保帅' },
    { id: '8a60fbe8-2f5c-47c7-9d1b-30e6aefdf51c', name: '以守代攻' },
  ]
  const language = currentLanguage()
  try {
    setLanguage('en')
    for (const deck of [...defaultExampleDecks, ...legacy]) expect(displayDeckName(deck)).not.toMatch(/\p{Script=Han}/u)
    expect(displayDeckName({ ...legacy[0], name: '我改过的示例' })).toBe('我改过的示例')
  } finally { setLanguage(language) }
})

it('uses English names for all four Xiaoyao forms, including the original artwork label', () => {
  const language = currentLanguage()
  try {
    setLanguage('en')
    expect(['懵懂的小瑶', '幸运的小瑶', '机敏的小瑶', '天命的小瑶'].map(name => displayCardName(name)))
      .toEqual(['Naive Xiaoyao', 'Lucky Xiaoyao', 'Nimble Xiaoyao', 'Destined Xiaoyao'])
    expect(displayCardName('机敏的小瑶', 'classic-duoluolisi-nimble')).toBe('Nimble Xiaoyao')
  } finally { setLanguage(language) }
})

it('示例套牌英文名保存后优先显示，清空后使用原有英文名', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
  const original = defaultExampleDecks.find(deck => deck.id === 'example-literary-legend')!
  const language = currentLanguage()
  try {
    writeExampleDecks(storage, [{ ...original, englishName: '  Archive of Legends  ' }])
    const [saved] = readExampleDecks(storage)
    expect(saved.englishName).toBe('Archive of Legends')
    setLanguage('zh-CN')
    expect(displayDeckName(saved)).toBe('文史传奇')
    setLanguage('en')
    expect(displayDeckName(saved)).toBe('Archive of Legends')
    writeExampleDecks(storage, [{ ...saved, englishName: '' }])
    const [cleared] = readExampleDecks(storage)
    expect(cleared.englishName).toBeUndefined()
    expect(displayDeckName(cleared)).toBe('Literary Legend')
  } finally {
    setLanguage(language)
  }
})
