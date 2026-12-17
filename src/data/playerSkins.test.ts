import { expect, it } from 'vitest'
import { contentUnlocked, setContentUnlocked, readContentUnlocks, writeContentUnlocks } from './contentUnlocks'
import { readDecks, writeDecks } from './localDecks'
import { futiyaBattleSkin } from '../engine/model'
import { contentRatingLabel } from './playerSkinContentRating'
import { battleOnlyPlayerSkins, futiyaPlayerSkin, isPlayerSkin, mergePlayerSkinRegistry, officialPlayerSkins, orderPlayerSkins, pendingPlayerSkins, playerSkinArt, playerSkinName,
  readPlayerSkinRegistration, readPlayerSkinRegistry, registerPlayerSkin, savedPlayerSkinId, unregisterPlayerSkin, writePlayerSkinRegistry } from './playerSkins'

it('尼克改名为以俊，旧登记和旧名称仍使用原来的皮肤标识', () => {
  const registry = mergePlayerSkinRegistry([{ id: 'Nico', name: '尼克', artwork: '尼克' }])
  expect(playerSkinName('Nico', registry)).toBe('以俊')
  expect(savedPlayerSkinId('尼克', registry)).toBe('Nico')
  expect(savedPlayerSkinId('以俊', registry)).toBe('Nico')
  expect(decodeURI(playerSkinArt('Nico', registry) ?? '')).toMatch(/\/以俊\.png$/)
  expect(pendingPlayerSkins(registry).some(item => item.filename === '以俊')).toBe(false)
})

it('军官芙提雅是隐藏皮肤，普通芙提雅单独登记并使用不同卡绘', () => {
  expect(playerSkinName(futiyaBattleSkin)).toBe('军官芙提雅')
  expect(playerSkinName(futiyaPlayerSkin)).toBe('芙提雅')
  expect(decodeURI(playerSkinArt(futiyaBattleSkin) ?? '')).toMatch(/\/军官芙提雅\.png$/)
  expect(decodeURI(playerSkinArt(futiyaPlayerSkin) ?? '')).toMatch(/\/芙提雅\.png$/)
  expect(pendingPlayerSkins(officialPlayerSkins).some(file => file.filename.endsWith('芙提雅'))).toBe(false)
  const registry = mergePlayerSkinRegistry([{ id: futiyaBattleSkin, name: futiyaBattleSkin, artwork: futiyaBattleSkin }])
  expect(isPlayerSkin(futiyaPlayerSkin, registry)).toBe(true)
  expect(isPlayerSkin(futiyaBattleSkin, registry)).toBe(false)
  expect(savedPlayerSkinId(futiyaBattleSkin, registry)).toBeUndefined()
  const unlockId = 'skin:' + futiyaBattleSkin
  expect(contentUnlocked({ [unlockId]: true }, unlockId, registry)).toBe(false)
  expect(setContentUnlocked({}, [unlockId], true, registry)).toEqual({})
})

it('目录图片只有确认后才入册，误放图片移走后不留待登记角色', () => {
  const files = new Map([['Dorothy', '/dorothy.png'], ['ToReview', '/preview.png'], ['Accidental', '/accidental.png']])
  const candidates = pendingPlayerSkins(officialPlayerSkins, files)
  expect(candidates.map(file => file.filename)).toEqual(['Accidental', 'ToReview'])
  expect(isPlayerSkin('ToReview')).toBe(false)
  expect(() => registerPlayerSkin(officialPlayerSkins, 'ToReview', ' Dorothy ', files)).toThrow('该牌手名称已经使用')
  const registry = registerPlayerSkin(officialPlayerSkins, 'ToReview', ' 新牌手 ', files)
  files.delete('Accidental')
  expect(pendingPlayerSkins(registry, files)).toEqual([])
  expect(isPlayerSkin('Accidental', registry)).toBe(false)
  expect(playerSkinName('ToReview', registry)).toBe('新牌手')
  expect(() => registerPlayerSkin(registry, 'ToReview', '重复登记', files)).toThrow('已经登记')
})

it('中文文件名和旧英文名称指向同一牌手，保留套牌与解锁数据', () => {
  const files = new Map([['Dorothy', '/old.png'], ['多萝西', '/new.png'], ['任意误放图片', '/stray.png']])
  expect(savedPlayerSkinId('Dorothy')).toBe('Dorathy')
  expect(savedPlayerSkinId('多萝西')).toBe('Dorathy')
  expect(savedPlayerSkinId('凯文')).toBe('Kelvin')
  expect(playerSkinName('Dorathy')).toBe('多萝西')
  expect(playerSkinArt('Dorathy', officialPlayerSkins, files)).toBe('/new.png')
  expect(pendingPlayerSkins(officialPlayerSkins, files).map(file => file.filename)).toEqual(['任意误放图片'])
  files.delete('多萝西')
  expect(playerSkinArt('Dorathy', officialPlayerSkins, files)).toBe('/old.png')

  const legacy = { id: 'd', name: '旧套牌', skin: 'Dorothy', units: [], cards: [] }
  const storage = { getItem: () => JSON.stringify([legacy]), setItem: () => {} }
  expect(readDecks(storage)).toEqual([{ ...legacy, skin: 'Dorathy' }])
  const unlocks = readContentUnlocks({ getItem: () => JSON.stringify({ 'skin:多萝西': true, 'skin:威廉': true }) })
  expect(unlocks).toEqual({ 'skin:Dorathy': true, 'skin:William': true })
})

it('六位中文牌手保留原画，英文占位名只用于迁移旧数据', () => {
  const aliases = [
    ['Mayuki', '真由纪'], ['Lily', '莉莉'], ['Noa', '诺娅'],
    ['Youhei', '阳平'], ['Vincent', '文森特'], ['Valerie', '瓦莱丽'],
  ]
  const files = new Map(aliases.flatMap(([english, chinese]) => [[english, '/old.png'], [chinese, '/new.png']]))
  const registry = readPlayerSkinRegistry({
    getItem: () => JSON.stringify(aliases.map(([name]) => ({ id: name, name, artwork: name }))),
  })
  expect(registry).toEqual(officialPlayerSkins)
  expect(pendingPlayerSkins(registry, files)).toEqual([])
  for (const [english, chinese] of aliases) {
    expect(isPlayerSkin(english, registry)).toBe(false)
    expect(savedPlayerSkinId(english, registry)).toBe(chinese)
    expect(playerSkinName(chinese, registry)).toBe(chinese)
    expect(playerSkinArt(chinese, registry, files)).toBe('/new.png')
  }
  const legacy = { id: 'deck', name: '旧套牌', skin: 'Lily', units: [], cards: [] }
  expect(readDecks({ getItem: () => JSON.stringify([legacy]), setItem: () => {} })).toEqual([{ ...legacy, skin: '莉莉' }])
  expect(readContentUnlocks({ getItem: () => JSON.stringify({ 'skin:Lily': true }) })).toEqual({ 'skin:莉莉': true })
})

it('已登记皮肤丢失原画时，仍能加载名册、解锁和所有套牌绑定', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) } }
  const filename = 'MissingTestArtwork'
  const registry = registerPlayerSkin(officialPlayerSkins, filename, '缺图测试', new Map([[filename, '/temporary.png']]))
  writePlayerSkinRegistry(storage, registry)
  const deck = { id: 'deck', name: '保留皮肤', skin: filename, units: [], cards: [] }
  writeDecks(storage, [deck])
  writeContentUnlocks(storage, setContentUnlocked({}, ['skin:' + filename], true, registry))
  const restored = readPlayerSkinRegistry(storage)
  expect(restored).toEqual(registry)
  expect(playerSkinArt(filename, restored)).toBeUndefined()
  expect(isPlayerSkin(filename, restored)).toBe(true)
  expect(isPlayerSkin('Dorathy', restored)).toBe(true)
  expect(readDecks(storage, undefined, restored)).toEqual([deck])
  expect(contentUnlocked(readContentUnlocks(storage, restored), 'skin:' + filename, restored)).toBe(true)
})

it('删除登记凭实际原画决定是否回待登记，刷新后保留删除结果', () => {
  const files = new Map([['丽莎', '/lisa.png'], ['待删除', '/custom.png']])
  const registered = registerPlayerSkin(officialPlayerSkins, '待删除', '测试牌手', files)
  files.delete('待删除')
  const deleted = ['Lisa', '待删除']
  const registry = unregisterPlayerSkin(unregisterPlayerSkin(registered, deleted[0]), deleted[1])
  let value = ''
  const storage = { getItem: () => value, setItem: (_key: string, data: string) => { value = data } }
  writePlayerSkinRegistry(storage, registry, deleted)
  const restored = readPlayerSkinRegistration(storage)
  expect(restored.removedIds).toEqual(deleted)
  expect(restored.registry).toEqual(registry)
  expect(pendingPlayerSkins(restored.registry, files)).toEqual([{ filename: '丽莎', url: '/lisa.png', contentRating: 7 }])
  expect(() => unregisterPlayerSkin(registry, 'Steven')).toThrow('默认皮肤')
})

it('图鉴顺序单独保存，忽略失效和重复项，新登记皮肤排在末尾', () => {
  let value = ''
  const storage = { getItem: () => value, setItem: (_key: string, data: string) => { value = data } }
  const registry = unregisterPlayerSkin(officialPlayerSkins, 'Lisa')
  writePlayerSkinRegistry(storage, registry, ['Lisa'], ['Daniel', 'Lisa', 'Daniel', 'Steven'])
  const restored = readPlayerSkinRegistration(storage)
  expect(restored.registry).toEqual(registry)
  expect(restored.skinOrder.slice(0, 3)).toEqual(['Daniel', 'Steven', 'Dorathy'])
  const expanded = registerPlayerSkin(registry, 'ExtraArtwork', '新增皮肤', new Map([['ExtraArtwork', '/extra.png']]))
  expect(orderPlayerSkins(expanded, restored.skinOrder).map(skin => skin.id)).toEqual([...restored.skinOrder, 'ExtraArtwork'])
})

it('重新登记内置皮肤时使用原标识，已删除的皮肤不会从发布记录中恢复', () => {
  const files = new Map([['多萝西', '/dorothy.png']])
  const registry = mergePlayerSkinRegistry([{ id: 'Extra', name: '旧皮肤', artwork: 'Extra' }], ['Dorathy', 'Extra'])
  expect(isPlayerSkin('Extra', registry)).toBe(false)
  const registered = registerPlayerSkin(registry, '多萝西', '新版多萝西', files)
  const skin = registered.at(-1)!
  expect(skin).toMatchObject({ id: 'Dorathy', name: '新版多萝西' })
  expect(mergePlayerSkinRegistry([skin], ['Extra']).find(item => item.id === 'Dorathy')).toEqual(skin)
})

it('内容分级由原画文件名决定，显示名、旧登记和隐藏身份不影响取值', () => {
  const registry = mergePlayerSkinRegistry([
    { id: 'custom', name: '别名', artwork: '羽乃花' },
    { id: 'unrated', name: '丽莎', artwork: '未知原画' },
  ], ['Lisa'])
  expect(registry.find(skin => skin.id === 'custom')?.contentRating).toBe(1)
  expect(registry.find(skin => skin.id === 'unrated')?.contentRating).toBeNull()
  expect(registry.find(skin => skin.id === 'Steven')?.contentRating).toBe(1)
  expect(registry.find(skin => skin.id === 'Futiya')?.contentRating).toBe(5)
  expect(battleOnlyPlayerSkins.find(skin => skin.id === futiyaBattleSkin)?.contentRating).toBe(3)
  const pending = pendingPlayerSkins(officialPlayerSkins, new Map([['奥莉薇娅', '/unrated.png'], ['茵黛可', '/rated.png']]))
  expect(pending.map(skin => [skin.filename, contentRatingLabel(skin.contentRating)])).toEqual([['奥莉薇娅', '待审核'], ['茵黛可', '16+']])
})

it('内容分级区间覆盖 1 到 10，缺失或非法的值标记为待审核', () => {
  expect(Array.from({ length: 10 }, (_, index) => contentRatingLabel(index + 1))).toEqual([
    '全年龄', '全年龄', '全年龄', '全年龄', '12+', '12+', '16+', '16+', '18+', '21+',
  ])
  for (const invalid of [null, undefined, 0, 11, 6.5, '8', NaN]) {
    expect(contentRatingLabel(invalid)).toBe('待审核')
  }
})
