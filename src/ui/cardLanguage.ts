import teamText from '../data/teamDescriptions.json'
import { battleCatalog, collection, editableCards, packNames, type CollectionEntry } from '../data/collection'
import { publishedContent } from '../data/publishedContent'
import type { CardTextBody, CardTextOverrides } from '../data/cardText'
import { ownershipCounts, type Inventory } from '../data/economy'
import { currentLanguage, t } from './language'
import { classicEnglish, yuepunkEnglish } from './translations/baseCardsEnglish'
import { knightsEnglish, zodiacEnglish, potatoEnglish, godsEnglish, capitalEnglish } from './translations/expansionCardsEnglish'
import { draftPacksEnglish } from './translations/draftPacksEnglish'
import { derived } from '../data/legacyCollectionData'

const translations = new Map([classicEnglish, yuepunkEnglish, knightsEnglish, zodiacEnglish, potatoEnglish, godsEnglish, capitalEnglish,
  draftPacksEnglish].join('\n').split('\n').map(line => {
  const [id, name, description] = line.split('|')
  return [id, { name, description: description.replaceAll('\\n', '\n') }] as const
}))

const byName = new Map<string, string>()
const byDescription = new Map<string, string>()
const idByName = new Map<string, string>()
const idsByDescription = new Map<string, Set<string>>()
for (const definition of [...collection, ...Object.values(battleCatalog.units), ...Object.values(battleCatalog.cards),
  ...derived.map(entry => ({ ...entry, id: entry.pack + '-' + entry.number }))]) {
  idByName.set(definition.name, definition.id)
  if (definition.description) {
    const ids = idsByDescription.get(definition.description) ?? new Set<string>()
    ids.add(definition.id)
    idsByDescription.set(definition.description, ids)
  }
  const english = translations.get(definition.id)
  if (!english) continue
  byName.set(definition.name, english.name)
  if (definition.description) byDescription.set(definition.description, english.description)
}
let savedTexts: CardTextOverrides = publishedContent?.cardText ?? {}

export const cardTextSnapshot = () => savedTexts
export function setLocalCardText(entries: CardTextOverrides) { savedTexts = entries }
export function defaultCardEnglishName(id: string) { return translations.get(id)?.name ?? '' }
export function defaultCardText(id: string, language: 'zh' | 'en') {
  const base = editableCards.get(id)?.description ?? ''
  return language === 'en' ? translations.get(id)?.description ?? base : base
}

const groups: Record<string, string> = { 卫兵: 'Guards', 弃车保帅: 'Sacrificial Escort', 军用: 'Military', 权能之眼: 'Eyes of Dominion',
  诗歌: 'Poems', 强化: 'Upgrade' }
const englishPacks: Record<string, string> = {
  classic: 'The Spark of Dimensions', yuepunk: 'Yuepunk', knights: 'Knights of the Round Table',
  constellations: 'The Zodiac', potato: 'Frozen Potato', gods: 'Sin and Glory', capital: 'The Game of Capital',
  avalon: 'Avalon', wulin: 'Martial Arts Tournament',
}

export const displayPack = (id: string) => currentLanguage() === 'en' ? englishPacks[id] ?? packNames[id] : packNames[id]

export function displayCardPoolOwnership(inventory: Inventory, entries: readonly CollectionEntry[]) {
  return t('随从牌：{unitsOwned}/{units}，游戏牌：{gamesOwned}/{games}', ownershipCounts(inventory, entries))
}

export function displayCardName(name: string, id?: string) {
  if (currentLanguage() !== 'en') return name
  const definition = id && editableCards.has(id) ? id : idByName.get(name)
  return (definition && savedTexts[definition]?.englishName) || (id && translations.get(id)?.name) || defaultCardLabel(name)
}

export const defaultCardLabel = (name: string) => currentLanguage() === 'en'
  ? byName.get(name) ?? (Object.hasOwn(groups, name) ? groups[name] : name) : name

const teamEnglish: Record<string, string> = {
  'constellations-shuangyuzuo': 'At the end of your turn, set a random Cipher from your hand on your own board. If your Health is 20 or less, also set a random Cipher from your discard pile on your own board.',
  'avalon-poem-7': 'After the opposing player’s turn ends, gain the following effect for the rest of the match: While Taliesin is alive, allied Images do not lose Durability at the end of a turn.',
  'wulin-muguiying': 'After Mu Guiying attacks and kills a minion, if she has a Long Staff equipped, make her attack the slain minion’s owner.',
  'capital-jini': 'After this minion attacks an enemy player, if the minion opposite it is alive, put a Recall into that minion’s owner’s deck, then swap sides with that minion.',
  'capital-hengli': 'Active: Spend 2 Energy to give each allied Image +1 Durability. Once per turn.',
  'avalon-morgana': 'Ciphers in your hand cost no Energy and do not increase Play Burden. This minion gains +1 Health for each Cipher on your team’s boards or in your team’s hands. Whenever you activate at least four Ciphers in a single turn, gain an extra turn at the start of your next turn.',
  'potato-xiehunsan': 'When you play your leftmost or rightmost card, this minion attacks the corresponding left or right enemy minion in its half. After it attacks, reduce your hand limit by 1 if it exceeds 1. Otherwise give this minion +1/+2.',
  'classic-06': 'Choose a minion. Swap the other two minions belonging to its owner, regardless of deployment or survival.',
  'classic-15': 'Awaken a minion. Destroy it at the end of the next turn of the enemy player in the other half.',
  'yuepunk-3': 'Inspect the top card of each deck in your half. Put one on top of your deck and the other on top of your opposing player’s deck. Both players in this half draw a card.',
  'knights-10': 'Each allied Image loses 1 Durability. Add copies of the top card of the opposing player’s deck and the top card of their discard pile to your hand.',
  'knights-14': 'Secretly choose an enemy minion. Give it “At the end of your turn, deal 3 damage to yourself.” The next time it dies, put the top three cards of its owner’s discard pile into that player’s deck.',
  'constellations-10': 'Inspect three random Tracks from the combined hands of both enemies. Cast one, then discard it.',
  'constellations-15': 'Reduce a random allied minion’s Sleep by 1. Repeat once for each allied Cipher.',
  'potato-4': 'Put two Crude Gunpowder cards into each enemy player’s deck.',
  'potato-10': 'Add the top card of each enemy deck to your hand, then put a Kindling on top of each enemy deck.',
  'potato-14': 'Move all Crude Gunpowder in each enemy deck to the top of that deck. Each enemy skips the draw at the start of their next turn.',
  'gods-2': 'Add copies of two random cards from the combined enemy decks to your hand.',
  'gods-11': 'When an enemy player plays a non-Cipher card, if your team has more Ciphers in play than the enemy team, cancel the card and put it into its owner’s deck.',
  'gods-13': 'After an enemy spends Energy, if you have 15 Health or less, deal 4 damage to a random enemy character. Then, if your team has another Cipher in play, set a Flaming Sword on your board at the end of this turn.',
  'gods-18': 'After an enemy plays a Cipher, destroy all your other Ciphers, then set copies of enemy Ciphers on your board, skipping duplicates until full.',
  'capital-3': 'Add three random Phantom cards to your hand. Put a Debt into your deck. Turn all allied Downtrends into Uptrends.',
  'capital-11': 'This turn, your Phantom cards do not increase Burden. Turn all allied Uptrends into Downtrends.',
  'avalon-1': 'Choose an enemy minion. Destroy it at the end of its owner’s next turn.',
  'avalon-12': 'Make a minion attack a random other character. If it survives, make it attack the enemy player in its half.',
  'wulin-9': 'After your Image is destroyed, the active player chooses one available option: Lose 4 maximum Energy, discard four random cards, destroy two random allied minions, or surrender.',
}

export function teamDescription(id: string, language: string = currentLanguage()) {
  const text = (teamText as Record<string, string>)[id]
  if (!text) return
  return language === 'en' ? teamEnglish[id] ?? translations.get(id)?.description ?? text : text
}

export function cardDescriptionPresentation(description: string, id?: string, language: 'en' | 'zh' = currentLanguage() === 'en' ? 'en' : 'zh', fullField = false): CardTextBody {
  let offset = 0
  do {
    const suffix = description.slice(offset)
    const ids = idsByDescription.get(suffix)
    const matchingId = id && (ids?.has(id) || editableCards.get(id)?.description === suffix) ? id
      : !id && ids?.size === 1 ? ids.values().next().value : undefined
    const alternate = fullField && matchingId && teamDescription(matchingId, language)
    if (alternate) return { text: description.slice(0, offset) + alternate }
    const saved = matchingId ? savedTexts[matchingId]?.[language] : undefined
    if (saved) return { text: description.slice(0, offset) + saved.text,
      links: saved.links?.map(link => ({ ...link, start: link.start + offset, end: link.end + offset })) }
    if (language === 'en') {
      const english = matchingId && translations.get(matchingId)?.description || byDescription.get(suffix)
      if (english) return { text: description.slice(0, offset) + english }
    }
    offset = description.indexOf('\n', offset) + 1
  } while (offset > 0)
  return { text: language === 'en' ? t(description) : description }
}

export const displayCardDescription = (description: string, id?: string) => cardDescriptionPresentation(description, id).text
