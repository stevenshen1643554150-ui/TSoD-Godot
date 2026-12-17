import { expect, test } from 'vitest'
import { deckErrors } from '../engine/deck'
import { battleCatalog, collection, collectionDeckErrors, collectionDisplayEntries, collectionEntries, displayOptionArtwork, gameCardArt, gameCardIllustrations, relatedFaces, sampleDeck, waitingForBattle } from './collection'
import { lotteryPool, newCardPool, readEconomy, tradeCard } from './economy'
import { indexGameCardArtwork } from './gameCardArtwork'
import { forgeOptions, trumpOptions, vitalPointOptions, wulinCards, wulinMasterId } from './wulin'
import { hasUnitArt, unitArtUrl } from '../ui/unitArt'
import { avalonCards, avalonUnits } from './avalon'

test('宗师仅列入图鉴，不能抽取、购买或加入套牌', () => {
  const economy = { ...readEconomy(), coins: 10000 }
  const master = collectionDisplayEntries.find(entry => entry.id === wulinMasterId)
  expect(master).toMatchObject({
    kind: 'unit', pack: 'wulin', playable: false, description: battleCatalog.units[wulinMasterId].description,
    catalogOnly: { appearanceCondition: expect.any(String) }, stats: { attack: '∞', health: '∞' },
  })
  expect(collectionEntries.has(wulinMasterId)).toBe(false)
  expect(lotteryPool(['wulin']).some(entry => entry.id === wulinMasterId)).toBe(false)
  expect(newCardPool(economy.owned, 'wulin').some(entry => entry.id === wulinMasterId)).toBe(false)
  expect(() => tradeCard(economy, wulinMasterId, 'buy')).toThrow('找不到这张牌。')
  expect(collectionDeckErrors({ ...sampleDeck, units: [wulinMasterId, ...sampleDeck.units.slice(1)] })).not.toEqual([])
})

test('the five legacy packs expose their real deck-builder rosters and eighteen cards each', () => {
  const unitCounts = { knights: 16, constellations: 12, potato: 13, gods: 14, capital: 10 }
  expect(new Set(collection.map(entry => entry.id)).size).toBe(collection.length)
  for (const [pack, units] of Object.entries(unitCounts)) {
    const entries = collection.filter(entry => entry.pack === pack)
    expect(entries.filter(entry => entry.kind === 'unit')).toHaveLength(units)
    expect(entries.filter(entry => entry.kind !== 'unit')).toHaveLength(18)
    expect(entries.every(entry => entry.description.length > 0)).toBe(true)
    const ready = entries.filter(entry => entry.playable)
    expect(ready).toHaveLength(entries.length)
  }
  for (const entry of collection) {
    if (!entry.playable) expect(entry.art, entry.name).toContain('/legacy-cards/' + entry.pack + '/')
    for (const group of relatedFaces(entry.id)) {
      expect(entry.description).toContain(group.keyword)
      expect(group.entries.length).toBeGreaterThan(0)
      for (const face of group.entries) {
        expect(face.description).not.toBe('')
        if (face.cardId) expect(face.art).toBe(gameCardArt(face.cardId))
        else if (face.kind === 'option') expect(face.art, face.name).toBeTruthy()
        else if (!face.unitId || !hasUnitArt(face.unitId)) expect(face.art, face.name).toContain('/legacy-cards/' + face.pack + '/')
      }
    }
  }
})

test('游戏牌卡绘自动按所属卡包与文件名匹配，允许以卡牌 ID 区分文件', () => {
  const find = indexGameCardArtwork({
    '../../美术/卡绘/次元召唤/卡牌/军用无人机.png': 'classic-drone',
    '../../美术/卡绘/粤朋克/卡牌/备用/军用无人机.webp': 'other-drone',
    '../../美术/卡绘/次元召唤/随从/能源解锁.png': 'wrong-folder',
    '../../美术/卡绘/罪名与荣耀/卡牌/gods-21.1.PNG': 'grace',
  })
  expect(find('次元召唤', '军用无人机', 'classic-02')).toBe('classic-drone')
  expect(find('粤朋克', '军用无人机', 'yuepunk-02')).toBe('other-drone')
  expect(find('罪名与荣耀', '恩泽', 'gods-21.1')).toBe('grace')
  expect(find('次元召唤', '能源解锁', 'classic-01')).toBeUndefined()
  expect(gameCardIllustrations.map(card => card.id)).toEqual(expect.arrayContaining(['classic-01', 'classic-02']))
  expect(gameCardArt('classic-02')).not.toContain('/legacy-cards/')
  const tradeFaces = relatedFaces('capital-liujie').flatMap(group => group.entries)
  for (const name of ['购入', '卖出']) {
    const face = tradeFaces.find(face => face.name === name)
    expect(decodeURIComponent(face?.art ?? '')).toContain(`/资本的游戏/卡牌/${name}.png`)
  }
})

test('武林大会的游戏牌、强化牌、死穴和杀手锏选项均使用自己的卡绘', () => {
  const illustrations = gameCardIllustrations.filter(card => card.pack === 'wulin')
  expect(illustrations.map(card => card.id).sort()).toEqual(wulinCards.map(card => card.id).sort())
  for (const card of wulinCards) {
    const filename = card.name.replace(/（强化）$/, '强化')
    expect(decodeURIComponent(gameCardArt(card.id) ?? '')).toContain(`/武林大会/卡牌/${filename}.png`)
  }
  for (const option of [...vitalPointOptions, ...trumpOptions, ...forgeOptions]) {
    expect(decodeURIComponent(displayOptionArtwork(option.artwork) ?? '')).toContain(`/武林大会/卡牌/${option.file}.png`)
  }
})

test('阿瓦隆的随从、游戏牌和诗歌按实际文件名加载卡绘', () => {
  for (const unit of avalonUnits) {
    const artworkName = unit.id === 'avalon-merlin' ? '梅林1' : unit.name
    expect(decodeURIComponent(unitArtUrl(unit.id) ?? '')).toContain(`/阿瓦隆/随从/${artworkName}.png`)
  }
  expect(decodeURIComponent(unitArtUrl('avalon-merlin-art-2') ?? '')).toContain('/阿瓦隆/随从/梅林2.png')
  const cardsWithArt = avalonCards.filter(card => card.id !== 'avalon-4.1')
  expect(gameCardIllustrations.filter(card => card.pack === 'avalon').map(card => card.id))
    .toEqual(expect.arrayContaining(cardsWithArt.map(card => card.id)))
  const filenames: Record<string, string> = { 'avalon-10': '爱意蒙蔽了双眼', 'avalon-11': '知识不再是力量' }
  for (const card of cardsWithArt) {
    expect(decodeURIComponent(gameCardArt(card.id) ?? '')).toContain(`/阿瓦隆/卡牌/${filenames[card.id] ?? card.name}.png`)
  }
})

test('the designer-retired Genesis Spirit is absent from the complete collection', () => {
  expect(collection.some(entry => entry.id === 'gods-chuangshizhiling')).toBe(false)
  expect(battleCatalog.units['gods-chuangshizhiling']).toBeUndefined()
})

test('capital cards can satisfy construction and start a mixed-pack battle', () => {
  const deck = {
    units: [...sampleDeck.units.slice(0, 2), 'capital-chali'],
    cards: [...sampleDeck.cards.slice(0, -1), 'capital-3'],
  }
  expect(collectionDeckErrors(deck)).toEqual([])
  expect(waitingForBattle(deck)).toEqual([])
  expect(deckErrors(battleCatalog, deck)).toEqual([])
  expect(deckErrors(battleCatalog, sampleDeck)).toEqual([])
})

test('the Eyes of Authority use the confirmed four original cards, outside the constructible list', () => {
  const [eyes] = relatedFaces('gods-shaliye')
  expect(eyes.keyword).toBe('权能之眼')
  expect(eyes.entries.map(entry => entry.name)).toEqual(['庇佑', '恩泽', '降罚', '绝杀'])
  expect(eyes.entries.every(entry => entry.kind === 'cipher')).toBe(true)
  expect(collection.some(entry => eyes.entries.some(face => face.name === entry.name))).toBe(false)
})
