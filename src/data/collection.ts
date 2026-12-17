import { classicCards, classicCatalog, classicUnits, doloresDerivedUnits, futiyaGuards, guardCiphers } from './classic'
import { yuepunkCards, yuepunkCatalog, yuepunkUnits } from './yuepunk'
import type { CardDefinition, Catalog } from '../engine/model'
import { deckErrors, type DeckList } from '../engine/deck'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'
import { knightsCatalog } from './knights'
import { constellationsCatalog } from './constellations'
import { potatoCatalog } from './potato'
import { capitalCatalog } from './capital'
import { godsCatalog } from './gods'
import { importedGameCardArt } from './gameCardArtwork'
import { avalonCards, avalonCatalog, avalonPoems, avalonUnits, merlinObserver } from './avalon'
import { crystalBallId, crystalBallOptions } from '../engine/crystalBall'
import { wulinCards, wulinCatalog, wulinMasterAppearanceCondition, wulinMasterId, wulinOptionArtwork, wulinUnits } from './wulin'

export const packNames: Record<string, string> = {
  classic: '次元召唤', yuepunk: '粤朋克', knights: '圆桌骑士', constellations: '十二星座',
  potato: '冰封土豆', gods: '罪名与荣耀', capital: '资本的游戏',
  avalon: '阿瓦隆', wulin: '武林大会',
}
export const battleCatalog: Catalog = {
  units: { ...classicCatalog.units, ...yuepunkCatalog.units, ...knightsCatalog.units, ...constellationsCatalog.units, ...potatoCatalog.units, ...godsCatalog.units, ...capitalCatalog.units,
    ...avalonCatalog.units, ...wulinCatalog.units },
  cards: { ...classicCatalog.cards, ...yuepunkCatalog.cards, ...knightsCatalog.cards, ...constellationsCatalog.cards, ...potatoCatalog.cards, ...godsCatalog.cards, ...capitalCatalog.cards,
    ...avalonCatalog.cards, ...wulinCatalog.cards },
}

type EntryBase = {
  id: string; name: string; pack: string; description: string; playable: boolean; art?: string
  catalogOnly?: { appearanceCondition: string }
}
declare const __TSOD_LEGACY_ART_VERSIONS__: Readonly<Record<string, string>>
export type CollectionEntry = EntryBase &
  ({ kind: 'unit'; stats: { attack: number | '∞'; health: number | '∞'; sleep: number } } |
    { kind: CardDefinition['type']; durability?: CardDefinition['durability'] })

function legacyArt(pack: string, kind: string, number: string) {
  const file = pack + '/' + (kind === 'unit' ? 'minions_outgame' : 'cards') + '/' + number + '.png'
  const version = typeof __TSOD_LEGACY_ART_VERSIONS__ === 'undefined' ? undefined : __TSOD_LEGACY_ART_VERSIONS__[file]
  return import.meta.env.BASE_URL + 'legacy-cards/' + file + (version ? '?v=' + version : '')
}

function cardArt(pack: string, kind: string, number: string, name: string, id: string) {
  return importedGameCardArt(packNames[pack], name, id) ?? legacyArt(pack, kind, number)
}

export const collection: readonly CollectionEntry[] = [
  ...classicUnits.map((unit): CollectionEntry => ({
    ...unit, pack: 'classic', kind: 'unit', description: unit.skill, playable: !!classicCatalog.units[unit.id],
    stats: { attack: unit.attack, health: unit.health, sleep: unit.sleep },
  })),
  ...classicCards.map((card): CollectionEntry => ({
    ...card, pack: 'classic', kind: card.type, playable: !!classicCatalog.cards[card.id],
    art: cardArt('classic', card.type, String(card.number), card.name, card.id),
  })),
  ...yuepunkUnits.map((unit): CollectionEntry => ({
    id: unit.id, name: unit.name, pack: 'yuepunk', kind: 'unit', description: unit.description!, playable: true,
    stats: { attack: unit.baseAttack, health: unit.baseMaxHealth, sleep: unit.baseSleep! },
  })),
  ...yuepunkCards.map((card): CollectionEntry => ({
    ...card, kind: card.type, playable: true, art: cardArt('yuepunk', card.type, card.id.split('-').at(-1)!, card.name, card.id),
  })),
  ...legacyUnits.map((unit): CollectionEntry => ({
    ...unit, id: unit.pack + '-' + unit.tag, playable: !!battleCatalog.units[unit.pack + '-' + unit.tag], art: legacyArt(unit.pack, unit.kind, unit.number),
  })),
  ...legacyCards.map((card): CollectionEntry => ({
    ...card, id: card.pack + '-' + card.number, playable: !!battleCatalog.cards[card.pack + '-' + card.number],
    art: cardArt(card.pack, card.kind, card.number, card.name, card.pack + '-' + card.number),
  })),
  ...[...avalonUnits, ...wulinUnits].filter(unit => !unit.derivedOnly).map((unit): CollectionEntry => ({
    id: unit.id, name: unit.name, pack: unit.pack!, kind: 'unit', description: unit.description!, playable: true,
    stats: { attack: unit.baseAttack, health: unit.baseMaxHealth, sleep: unit.baseSleep! },
  })),
  ...[...avalonCards, ...wulinCards].filter(card => !card.derivedOnly).map((card): CollectionEntry => ({
    ...card, kind: card.type, playable: true, art: importedGameCardArt(packNames[card.pack], card.name, card.id),
  })),
]

export const collectionEntries = new Map(collection.map(entry => [entry.id, entry]))

const grandmaster = wulinCatalog.units[wulinMasterId]
export const collectionDisplayEntries: readonly CollectionEntry[] = [
  ...collection,
  {
    id: grandmaster.id, name: grandmaster.name, pack: grandmaster.pack!, description: grandmaster.description!,
    kind: 'unit', playable: false, stats: { attack: '∞', health: '∞', sleep: grandmaster.baseSleep! },
    catalogOnly: { appearanceCondition: wulinMasterAppearanceCondition },
  },
]

const collectionDeckCatalog = {
  units: Object.fromEntries(collection.filter(entry => entry.kind === 'unit').map(entry => [entry.id, entry])),
  cards: Object.fromEntries(collection.filter(entry => entry.kind !== 'unit').map(entry => [entry.id, entry])),
}
export const collectionDeckErrors = (deck: DeckList) => deckErrors(collectionDeckCatalog, deck)

export function waitingForBattle(deck: DeckList) {
  return [...new Set([...deck.units, ...deck.cards])].flatMap(id => {
    const entry = collectionEntries.get(id)
    return entry && !entry.playable ? [entry.name] : []
  })
}

type RelatedFace = {
  name: string; pack: string; description: string; kind: CollectionEntry['kind'] | 'option'
  art?: string; unitId?: string; cardId?: string; durability?: CardDefinition['durability']; stats?: { attack: number | '∞'; health: number | '∞'; sleep?: number }
}
type RelatedGroup = { keyword: string; entries: readonly RelatedFace[] }
type Reference = readonly [keyword: string, ...targets: string[]]
const derivedFaces = new Map<string, RelatedFace>(derived.map(entry => [
  entry.pack + '/' + (entry.kind === 'unit' ? 'unit/' : '') + entry.number,
  { ...entry, ...(entry.kind === 'unit' ? { unitId: entry.pack + '-' + entry.number, art: legacyArt(entry.pack, entry.kind, entry.number) }
    : entry.kind === 'option' ? { art: cardArt(entry.pack, entry.kind, entry.number, entry.name, entry.pack + '-' + entry.number) }
      : { cardId: entry.pack + '-' + entry.number, art: cardArt(entry.pack, entry.kind, entry.number, entry.name, entry.pack + '-' + entry.number) }) },
]))
for (const card of guardCiphers) {
  const number = card.id.slice('classic-'.length)
  derivedFaces.set('classic/' + number, {
    ...card, kind: card.type, cardId: card.id, art: cardArt(card.pack, card.type, number, card.name, card.id),
  })
}
for (const guard of futiyaGuards) {
  const definition = classicCatalog.units[guard.id]
  derivedFaces.set(guard.id, {
    name: guard.name, kind: 'unit', pack: 'classic', unitId: guard.id, description: definition.description!,
    stats: { attack: guard.attack, health: guard.health, sleep: definition.baseSleep },
  })
}
for (const unit of doloresDerivedUnits) {
  derivedFaces.set(unit.id, { name: unit.name, kind: 'unit', pack: 'classic', unitId: unit.id, description: unit.description!,
    stats: { attack: unit.baseAttack, health: unit.baseMaxHealth, sleep: unit.baseSleep },
  })
}
for (const unit of wulinUnits.filter(unit => unit.derivedOnly)) {
  derivedFaces.set(unit.id, {
    name: unit.name, kind: 'unit', pack: unit.pack!, unitId: unit.id, description: unit.description!,
    stats: { attack: unit.infiniteAttack ? '∞' : unit.baseAttack,
      health: unit.infiniteHealth ? '∞' : unit.baseMaxHealth, sleep: unit.baseSleep },
  })
}
for (const card of [...avalonCards, ...wulinCards].filter(card => card.derivedOnly)) {
  derivedFaces.set(card.id.replace('-', '/'), {
    name: card.name, pack: card.pack, kind: card.type, cardId: card.id, description: card.description,
    durability: card.durability, art: importedGameCardArt(packNames[card.pack], card.name, card.id),
  })
}
derivedFaces.set(merlinObserver.id, {
  unitId: merlinObserver.id, kind: 'unit', name: merlinObserver.name, pack: merlinObserver.pack!,
  description: merlinObserver.description!,
  stats: { attack: merlinObserver.baseAttack, health: merlinObserver.baseMaxHealth, sleep: merlinObserver.baseSleep },
})
const optionArtworkByCard: typeof wulinOptionArtwork = {
  ...wulinOptionArtwork,
  [crystalBallId]: crystalBallOptions,
}
export const cardOptionArtwork = (id: string) => optionArtworkByCard[id] ?? []
for (const [id, options] of Object.entries(optionArtworkByCard)) {
  const pack = battleCatalog.cards[id].pack
  for (const option of options ?? []) {
    derivedFaces.set(option.artwork, {
      pack, kind: 'option', name: option.label, description: option.label,
      art: importedGameCardArt(packNames[pack], option.file, option.artwork),
    })
  }
}
export const gameCardArt = (id: string) => collectionEntries.get(id)?.art ?? derivedFaces.get(id.replace('-', '/'))?.art
export function displayOptionArtwork(key?: string) {
  const entry = key && derivedFaces.get(key)
  return entry && entry.kind === 'option' ? entry.art : undefined
}
export function collectionArtworkUrls(hasUnitArt: (id: string) => boolean) {
  return [
    ...collection.map(entry => entry.kind === 'unit' && hasUnitArt(entry.id) ? undefined : entry.art),
    ...[...derivedFaces.values()].map(entry => entry.unitId && hasUnitArt(entry.unitId) ? undefined : entry.art),
  ]
}
export const gameCardIllustrations = [
  ...collection.flatMap(entry => entry.kind === 'unit' ? [] : [{ id: entry.id, name: entry.name, pack: entry.pack }]),
  ...[...derivedFaces.values()].flatMap(entry => entry.cardId ? [{ id: entry.cardId, name: entry.name, pack: entry.pack }] : []),
].filter(card => importedGameCardArt(packNames[card.pack], card.name, card.id))
const regularFaces = new Map<string, RelatedFace>(collection.map(entry => [
  entry.id, entry.kind === 'unit' ? { ...entry, unitId: entry.id } : { ...entry, cardId: entry.id },
]))
const market: Reference = ['上涨', 'capital/5.1']
const decline: Reference = ['下跌', 'capital/5.2']
const debt: Reference = ['债务', 'capital/20']
const powder: Reference = ['简易火药', 'potato/20']
const references: Record<string, Reference[]> = {
  'classic-09': [['军用', 'classic-11', 'classic-05', 'classic-04', 'classic-02', 'classic-09']],
  'classic-futiya': [['卫兵', ...futiyaGuards.map(guard => guard.id)],
    ['弃车保帅', ...guardCiphers.map(card => card.id.replace('-', '/'))]],
  'classic-duoluolisi': [['幸运的小瑶', ...doloresDerivedUnits.map(unit => unit.id)]],
  'knights-11': [['圣剑', 'knights/11.1']],
  'constellations-mojiezuo': [['点缀星云', 'constellations/20']],
  'constellations-2': [['斗獬·荫庇', 'constellations-2']],
  'constellations-4': [['奎狼·复燃', 'constellations-4']],
  'constellations-6': [['角蛟·激变', 'constellations-6']],
  'constellations-8': [['井犴·陨星', 'constellations-8']],
  'constellations-16': [['余热', 'constellations-16']],
  'constellations-17': [['赐福', 'constellations/17.1']],
  'potato-qianxingbaotu': [powder],
  'potato-4': [powder],
  'potato-10': [['火种', 'potato-10']],
  'gods-luxifa': [['魔王·路西法', 'gods/unit/1.1']],
  'gods-liweitan': [['深海恐惧·利维坦', 'gods/unit/2.1']],
  'gods-mamen': [['瓶装精魄', 'gods/20']],
  'gods-shaliye': [['权能之眼', 'gods/21', 'gods/21.1', 'gods/21.2', 'gods/21.3']],
  'gods-13': [['烈焰之剑', 'gods-13']],
  'capital-chali': [debt],
  'capital-jini': [['召回', 'capital/21']],
  'capital-liujie': [['令你选择一项', 'capital/22', 'capital/23']],
  'capital-gedeng': [['鬼手·戈登', 'capital/unit/10.1'], ['神抽·戈登', 'capital/unit/10.2']],
  'capital-3': [debt, market],
  'capital-5': [market, decline],
  'capital-11': [decline],
  'capital-13': [debt],
  'capital-14': [debt],
  'capital-15': [debt],
  'avalon-elaine': [['圣杯', 'knights-5']],
  'avalon-merlin': [[merlinObserver.name, merlinObserver.id]],
  [merlinObserver.id]: [['魔法水晶球', crystalBallId.replace('-', '/')]],
  'avalon-pellinore': [['圣杯', 'knights-5']],
  'avalon-viviane': [['湖仙子', 'knights-12']],
  'avalon-taliesin': [['诗歌', ...avalonPoems.map(card => card.id.replace('-', '/'))]],
  'avalon-4': [['回敬', 'avalon/4.1']],
  'avalon-14': [['附骨之疽', 'avalon/14.1']],
  'wulin-malgana': [['暗箭', 'wulin/20']],
  'wulin-muguiying': [['长杖', 'wulin-14', 'wulin/14.1']],
  'wulin-7': [['斩首大刀', 'wulin/7.1', 'wulin/7.2']],
  'wulin-smith': [['强化', ...wulinCards.flatMap(card => card.pluginUpgrade ? [card.pluginUpgrade.replace('-', '/')] : [])]],
}

export function relatedFaces(id: string): RelatedGroup[] {
  return (references[id] ?? []).map(([keyword, ...targets]) => ({
    keyword,
    entries: targets.map(target => {
      const entry = derivedFaces.get(target) ?? regularFaces.get(target)
      if (!entry) throw new Error('Missing collection reference: ' + target)
      return entry
    }),
  }))
}

export const editableCards = new Map<string, RelatedFace>()
for (const [id, face] of regularFaces) editableCards.set(id, face)
for (const face of derivedFaces.values()) {
  const id = face.unitId ?? face.cardId
  if (id) editableCards.set(id, face)
}
for (const unit of Object.values(battleCatalog.units)) {
  const face = editableCards.get(unit.id)
  editableCards.set(unit.id, { ...face, name: unit.name, kind: 'unit', pack: unit.pack ?? face?.pack ?? 'classic',
    unitId: unit.id, description: unit.description ?? face?.description ?? '',
    stats: { attack: unit.infiniteAttack ? '∞' : unit.baseAttack,
      health: unit.infiniteHealth ? '∞' : unit.baseMaxHealth, sleep: unit.baseSleep } })
}
for (const card of Object.values(battleCatalog.cards)) editableCards.set(card.id, {
  ...editableCards.get(card.id), name: card.name, kind: card.type, pack: card.pack, cardId: card.id,
  description: card.description, durability: card.durability,
})

const featuredCards = ['classic-09', 'classic-13', 'classic-16', 'classic-18']
export const sampleDeck = {
  units: classicUnits.slice(0, 3).map(unit => unit.id),
  cards: [...featuredCards, ...classicCards.filter(card => !featuredCards.includes(card.id)).slice(0, 6).map(card => card.id)]
    .flatMap(id => [id, id]),
}

export const viewTestSetup = {
  // This seed places the scope in the opening hand and Battle Will in the first view.
  seed: 32,
  deck: {
    ...sampleDeck,
    cards: sampleDeck.cards.map(id => id === 'classic-09' ? 'classic-11' : id === 'classic-02' ? 'classic-17' : id),
  },
}
