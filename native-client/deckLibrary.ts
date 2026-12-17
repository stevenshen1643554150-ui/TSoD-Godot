import { battleCatalog, collectionDeckErrors, collectionDisplayEntries, packNames, waitingForBattle } from '../src/data/collection'
import { decodeDeck, encodeNamedDeck, sortDeckCards } from '../src/data/deckCode'
import { maxDeckNameLength, type SavedDeck } from '../src/data/localDecks'
import { displayCardDescription, displayCardName, displayPack } from '../src/ui/cardLanguage'
import { isPlayerSkin, publishedPlayerSkins } from '../src/data/playerSkins'

export type NativeDeck = SavedDeck & { version: string }

const idPattern = /^personal-[a-f0-9-]{36}$/
const versionPattern = /^[a-f0-9-]{36}$/
export const builderCards = collectionDisplayEntries
  .filter(entry => !entry.catalogOnly && !battleCatalog.units[entry.id]?.derivedOnly && !battleCatalog.cards[entry.id]?.derivedOnly)
  .map(entry => ({
    id: entry.id, name: entry.name, kind: entry.kind, pack: entry.pack,
    description: entry.description, playable: entry.playable,
    stats: entry.kind === 'unit' ? entry.stats : undefined,
  }))
const cardsById = new Map(builderCards.map(card => [card.id, card]))

type Draft = Pick<NativeDeck, 'name' | 'units' | 'cards' | 'skin'>

export function readDeckDraft(value: unknown): Draft {
  if (!value || typeof value !== 'object') throw new Error('套牌格式无效。')
  const { name, units, cards, skin } = value as Partial<Draft>
  if (typeof name !== 'string' || !name.trim() || name.trim().length > maxDeckNameLength) throw new Error('请填写套牌名称。')
  if (!Array.isArray(units) || !Array.isArray(cards) || units.length > 3 || cards.length > 20) throw new Error('随从最多三名，游戏牌最多二十张。')
  const unitNames = new Set<string>()
  const cardCounts = new Map<string, number>()
  for (const id of units) {
    const card = typeof id === 'string' ? cardsById.get(id) : undefined
    if (card?.kind !== 'unit') throw new Error('构筑包含无效随从。')
    if (unitNames.has(card.name)) throw new Error('套牌已有同名随从。')
    unitNames.add(card.name)
  }
  for (const id of cards) {
    const card = typeof id === 'string' ? cardsById.get(id) : undefined
    if (!card || card.kind === 'unit') throw new Error('构筑包含无效游戏牌。')
    const count = (cardCounts.get(card.name) ?? 0) + 1
    if (count > 2) throw new Error('同名游戏牌最多携带两张。')
    cardCounts.set(card.name, count)
  }
  if (skin && !isPlayerSkin(skin, publishedPlayerSkins)) throw new Error('请选择可用的牌手皮肤。')
  return sortDeckCards({ name: name.trim(), units: [...units], cards: [...cards], ...(skin && { skin }) })
}

export function deckProblems(deck: Draft) {
  return [...collectionDeckErrors(deck), ...waitingForBattle(deck).map(name => name + '尚不可用于对战。')]
}

export function presentDeck(deck: NativeDeck) {
  const problems = deckProblems(deck)
  return { ...deck, problems, playable: problems.length === 0, code: problems.length ? '' : encodeNamedDeck(deck) }
}

export function deckEditorView(decks: NativeDeck[]) {
  return {
    cards: builderCards.map(card => ({ ...card, name: displayCardName(card.name, card.id),
      description: displayCardDescription(card.description, card.id) })),
    packs: Object.fromEntries(Object.keys(packNames).map(id => [id, displayPack(id)])),
    maxNameLength: maxDeckNameLength, decks: decks.map(presentDeck),
  }
}

export function importDeckDraft(code: unknown) {
  if (typeof code !== 'string' || code.length > 1024) throw new Error('套牌码格式无效。')
  const decoded = decodeDeck(code)
  return readDeckDraft({ ...decoded, name: decoded.name ?? '导入的套牌' })
}

export type DeckStorage = {
  ids(): Promise<string[]>
  read(id: string): Promise<unknown>
  write(deck: NativeDeck): Promise<void>
  delete(id: string): Promise<void>
}

export function createDeckLibrary(storage?: DeckStorage) {
  const memory = new Map<string, NativeDeck>()
  let tail = Promise.resolve()
  const change = <T>(run: () => Promise<T>) => {
    const next = tail.then(run)
    tail = next.then(() => undefined, () => undefined)
    return next
  }
  async function get(id: string) {
    if (!idPattern.test(id)) return
    if (!storage) return memory.get(id)
    const saved = await storage.read(id) as Partial<NativeDeck> | undefined
    if (saved === undefined) return
    if (!saved || saved.id !== id || !versionPattern.test(saved.version ?? '')) throw new Error('本地套牌文件格式无效。')
    return { ...readDeckDraft(saved), id, version: saved.version! }
  }

  async function list() {
    const decks = storage ? await Promise.all((await storage.ids()).map(get)) : [...memory.values()]
    return decks.filter((deck): deck is NativeDeck => !!deck)
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id))
  }

  async function checkVersion(id: string, version: unknown) {
    const existing = await get(id)
    if (!existing || existing.version !== version) throw new Error('套牌已变更，请重新打开后再操作。')
  }

  return {
    get,
    list,
    async editor() {
      return deckEditorView(await list())
    },
    import: importDeckDraft,
    reset(after: () => Promise<unknown>) {
      return change(async () => {
        const saved = await list()
        try {
          if (storage) for (const deck of saved) await storage.delete(deck.id)
          else memory.clear()
          await after()
        } catch (error) {
          for (const deck of saved) {
            if (storage) await storage.write(deck)
            else memory.set(deck.id, deck)
          }
          throw error
        }
      })
    },
    save(value: unknown, id?: unknown, version?: unknown) {
      return change(async () => {
        const draft = readDeckDraft(value)
        const editing = id !== undefined && id !== ''
        if (editing && (typeof id !== 'string' || !idPattern.test(id))) throw new Error('请选择可编辑的个人套牌。')
        const key = editing ? id as string : 'personal-' + crypto.randomUUID()
        if (editing) await checkVersion(key, version)
        const deck: NativeDeck = { ...draft, id: key, version: crypto.randomUUID() }
        if (storage) await storage.write(deck)
        else memory.set(key, deck)
        return presentDeck(deck)
      })
    },
    delete(id: unknown, version: unknown) {
      return change(async () => {
        if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('请选择可删除的个人套牌。')
        await checkVersion(id, version)
        if (storage) await storage.delete(id)
        else memory.delete(id)
      })
    },
  }
}
