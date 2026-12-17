import { expect, it } from 'vitest'
import { collection, sampleDeck } from './collection'
import { availablePlayerSkin, contentUnlocked, lockedDeckCards, readContentUnlocks,
  setContentUnlocked, skinUnlockId, writeContentUnlocks } from './contentUnlocks'
import { defaultPlayerSkin, officialPlayerSkins } from './playerSkins'

it('现有随从牌和游戏牌默认全开放，其余皮肤需要解锁', () => {
  expect(collection.every(entry => contentUnlocked({}, entry.id))).toBe(true)
  expect(officialPlayerSkins.map(skin => skin.id).filter(id => contentUnlocked({}, skinUnlockId(id)))).toEqual([defaultPlayerSkin])
  expect(lockedDeckCards({}, sampleDeck)).toEqual([])
})

it('解锁和测试锁定都可持久化，已有套牌保留内容及皮肤绑定', () => {
  const card = sampleDeck.cards[0]
  const unit = sampleDeck.units[0]
  const skin = skinUnlockId('Dorathy')
  const deck = { ...sampleDeck, skin: 'Dorathy' }
  const locked = setContentUnlocked({}, [card, unit], false)
  const changed = setContentUnlocked(locked, [skin], true)
  const values = new Map<string, string>()
  writeContentUnlocks({ setItem: (key, value) => { values.set(key, value) } }, changed)
  const restored = readContentUnlocks({ getItem: key => values.get(key) ?? null })
  expect(lockedDeckCards(restored, deck)).toEqual([unit, card])
  expect(availablePlayerSkin(restored, deck.skin)).toBe('Dorathy')
  const relocked = setContentUnlocked(restored, [skin, skinUnlockId(defaultPlayerSkin)], false)
  expect(availablePlayerSkin(relocked, deck.skin)).toBe(defaultPlayerSkin)
  expect(deck.skin).toBe('Dorathy')
  const reset = setContentUnlocked(relocked, [card, unit, 'unknown-content'], true)
  expect(lockedDeckCards(reset, deck)).toEqual([])
  expect(reset).toEqual({})
})

it('损坏的解锁记录和未登记条目不会影响可用内容', () => {
  expect(readContentUnlocks({ getItem: () => '{bad-json' })).toEqual({})
  const saved = JSON.stringify({ ['skin:' + defaultPlayerSkin]: false, ['skin:Daniel']: 'yes', unknown: true })
  const profile = readContentUnlocks({ getItem: () => saved })
  expect(profile).toEqual({})
  expect(contentUnlocked(profile, skinUnlockId(defaultPlayerSkin))).toBe(true)
  expect(contentUnlocked(profile, 'unknown')).toBe(false)
})
