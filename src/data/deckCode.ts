import { collection, collectionDeckErrors } from './collection'
import { classicUnits } from './classic'
import { legacyUnits } from './legacyCollectionData'
import type { DeckList } from '../engine/deck'
import { deckVisibility, type DeckVisibility, maxDeckNameLength } from './localDecks'

export type ImportedDeck = DeckList & DeckVisibility & { name?: string }

const packs = ['classic', 'yuepunk', 'knights', 'constellations', 'potato', 'gods', 'capital', 'avalon', 'wulin'] as const
const letters = 'abcdefghijklmnopqrstuvwxyz'
const slots = 3
const gameCards = 20
const codeLength = (slots + gameCards) * 2

// Existing codes must stay stable when the collection is rearranged.
const yueUnitOrder = ['akai', 'shicheng', 'xinran', 'yeying', 'nie', 'yinhua', 'jinghe', 'laoma', 'hongwu']
const avalonUnitOrder = ['merlin', 'viviane', 'green-knight', 'elaine', 'agravain', 'pellinore', 'balin', 'taliesin', 'morgana', 'oberon',
  'loyal', 'minion', 'assassin']
const wulinUnitOrder = ['pietro', 'kamiizumi', 'bayard', 'smith', 'quixote', 'muguiying', 'malgana', 'morgan', 'ronin', 'huangdong']
const unitNumbers = new Map<string, number>([
  ...classicUnits.map(unit => [unit.id, unit.number] as const),
  ...yueUnitOrder.map((tag, index) => ['yuepunk-' + tag, index + 1] as const),
  ...legacyUnits.map(unit => [unit.pack + '-' + unit.tag, Number(unit.number)] as const),
  ...avalonUnitOrder.map((tag, index) => ['avalon-' + tag, index + 1] as const),
  ...wulinUnitOrder.map((tag, index) => ['wulin-' + tag, index + 1] as const),
])
const byId = new Map<string, string>()
const byCode = new Map<string, { id: string; unit: boolean }>()
for (const entry of collection) {
  const pack = packs.findIndex(id => id === entry.pack)
  const unit = entry.kind === 'unit'
  const number = unit ? unitNumbers.get(entry.id) : Number(entry.id.split('-').at(-1))
  const letter = letters[(number ?? 0) - 1]
  if (pack < 0 || !letter) throw new Error('套牌码缺少卡牌映射 ' + entry.id)
  const code = String(pack) + (unit ? letter.toUpperCase() : letter)
  if (byCode.has(code)) throw new Error('套牌码映射重复 ' + code)
  byId.set(entry.id, code)
  byCode.set(code, { id: entry.id, unit })
}

function verify(deck: DeckList) {
  const errors = collectionDeckErrors(deck)
  if (errors.length) throw new Error(errors.join(' '))
}

export function sortDeckCards<T extends DeckList>(deck: T): T {
  const sortKey = (id: string) => byId.get(id) ?? '~' + id
  return { ...deck, cards: [...deck.cards].sort((a, b) => {
    const first = sortKey(a)
    const second = sortKey(b)
    return first < second ? -1 : first > second ? 1 : 0
  }) }
}

export function encodeDeck(deck: DeckList & DeckVisibility) {
  verify(deck)
  return [...deck.units, ...sortDeckCards(deck).cards].map(id => byId.get(id)!).join('') +
    (deck.visibleIn === undefined ? '' : '~2~' + deck.visibleIn + '~')
}

const nameMarker = '~1~'

export function encodeNamedDeck(deck: DeckList & DeckVisibility & { name: string }) {
  const body = encodeDeck(deck)
  const name = deck.name.trim()
  return name ? body + (deck.visibleIn === undefined ? nameMarker : '') + encodeURIComponent(name) : body
}

function unpack(source: string): DeckVisibility & { body: string; name?: string; invalidName?: boolean } {
  const delimiter = source.indexOf('~')
  if (delimiter < 0) return { body: source }
  const body = source.slice(0, delimiter)
  const metadata = source.slice(delimiter).trim().replace(/\s/g, '')
  const modes = /^~2~([012])~/.exec(metadata)
  if (modes || metadata.startsWith(nameMarker)) {
    const visibility = modes ? deckVisibility(Number(modes[1])) : {}
    if (modes && metadata === modes[0]) return { body, ...visibility }
    try {
      const name = decodeURIComponent(metadata.slice(modes?.[0].length ?? nameMarker.length)).trim()
      if (name && name.length <= maxDeckNameLength) return { body, name, ...visibility }
    } catch { /* Preserve the card portion for draft recovery. */ }
  }
  return { body, invalidName: true }
}

export function recoverDeckDraft(source: string): ImportedDeck {
  const { body, name, visibleIn } = unpack(source)
  const compact = body.replace(/\s/g, '')
  const units: string[] = []
  const cards: string[] = []
  for (let index = 0; index + 1 < compact.length; index += 2) {
    const entry = byCode.get(compact.slice(index, index + 2))
    if (!entry) continue
    if (entry.unit) {
      if (units.length < slots) units.push(entry.id)
    } else cards.push(entry.id)
  }
  return { units, cards, ...deckVisibility(visibleIn), ...(name && { name }) }
}

export function decodeDeck(source: string): ImportedDeck {
  const { body, name, visibleIn, invalidName } = unpack(source)
  if (invalidName) throw new Error('套牌名称信息无法识别。')
  const compact = body.replace(/\s/g, '')
  if (compact.length !== codeLength) throw new Error('套牌码须包含 46 个字符，对应 3 名随从和 20 张游戏牌。')

  const units: string[] = []
  const cards: string[] = []
  for (let index = 0; index < slots + gameCards; index++) {
    const token = compact.slice(index * 2, index * 2 + 2)
    const entry = byCode.get(token)
    if (!entry) throw new Error('第 ' + (index + 1) + ' 张牌的代码「' + token + '」无法识别。请保留字母大小写。')
    const unitSlot = index < slots
    if (entry.unit !== unitSlot) throw new Error('第 ' + (index + 1) + ' 张牌应为' + (unitSlot ? '随从牌。' : '游戏牌。'))
    ;(unitSlot ? units : cards).push(entry.id)
  }
  const deck = { units, cards }
  verify(deck)
  return { ...deck, ...deckVisibility(visibleIn), ...(name && { name }) }
}
