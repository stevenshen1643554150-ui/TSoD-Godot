import { officialPlayerSkins, battleOnlyPlayerSkins, playerSkinName, savedPlayerSkinId, type PlayerSkinRegistry } from '../data/playerSkins'
import { loadSkinClassifications, skinClassification } from '../data/playerSkinClassification'
import { currentLanguage, t } from './language'
import { defaultExampleDecks } from '../data/exampleDecks'
import { collectionEntries, packNames } from '../data/collection'
import type { ChallengeReward } from '../data/challengeRewards'
import { playerTitleName } from '../data/playerTitles'
import { cosmeticName } from '../data/playerCosmetics'
import { displayCardName } from './cardLanguage'
import { aiPlayerName, seatNames } from './playerSkins'

const englishExamples: Readonly<Record<string, string>> = {
  'example-after-disaster': 'After the Disaster', 'example-shared-fate': 'Shared Fate', 'example-demon-king': 'Demon King’s Descent',
  'example-malignant-healing': 'Malignant Healing', 'example-debt-king': 'King of Debt', 'example-explosion-magic': 'Explosion Magic',
  'example-strength-in-unity': 'Strength in Unity', 'example-eternal-promise': 'Eternal Promise', 'example-lucky-star': 'Lucky Star',
  'example-healing-blessing': 'Healing Blessing', 'example-deep-sea-terror': 'Terror of the Deep', 'example-literary-legend': 'Literary Legend',
  'example-dazzled': 'Dazed and Dazzled', 'example-eye-of-authority': 'Eye of Dominion', 'example-fortress': 'Impenetrable Fortress',
  'example-sidestep-shot': 'Sidestep Shot', 'example-illusion': 'Fleeting Illusions', 'example-top-secret': 'Top Secret',
  'example-empire-end': 'End of the Empire',
  'example-revival-attack': 'Fight Without End', 'example-precision-strike': 'Precision Strike',
  'example-death-echo': 'Echoes of the Dead', 'example-loaded-dice': 'A Roll of Fate',
  'example-lone-blade': 'Tireless Blade', 'example-discard-cycle': 'Discard and Reclaim',
  'example-portal-loop': 'Time Loop', 'example-draw-pressure': 'Drain the Pond',
  'example-low-health-cipher': 'Bloodforged Blade', 'example-temple-light': 'Light of the Temple',
  'example-borrowed-archive': 'Borrowed Books, Burning Shelves', 'example-entry-assault': 'Opening Assault',
  'example-gabriel': 'Heavenly Judgment',
}
const defaultNames = new Map(defaultExampleDecks.map(deck => [deck.id, deck]))
const publishedLegacyNames = new Map([
  ['a2a3aea2-ef03-47d4-8f1d-ecd02c1989fe', { name: '咒术爆发', englishName: 'Spellburst' }],
  ['d8ae381e-7c99-4d04-99cf-bb2abafe9db9', { name: '负负得正', englishName: 'Double Negative' }],
  ['3c895df2-a79a-4c76-a532-2b581b7fff36', { name: '弃车保帅', englishName: 'Sacrificial Escort' }],
  ['8a60fbe8-2f5c-47c7-9d1b-30e6aefdf51c', { name: '以守代攻', englishName: 'Passive Aggressive' }],
])

export function defaultEnglishDeckName(deck: { id?: string; name: string }) {
  if (!deck.id) return
  const original = defaultNames.get(deck.id)
  if (original?.name === deck.name) {
    const english = original.englishName ?? englishExamples[deck.id]
    if (english) return english
  }
  const legacy = publishedLegacyNames.get(deck.id)
  return legacy?.name === deck.name ? legacy.englishName : undefined
}

export function displayDeckName(deck: { id?: string; name: string; englishName?: string }) {
  return currentLanguage() === 'en' ? deck.englishName || defaultEnglishDeckName(deck) || deck.name : deck.name
}

export function displayChallengeReward(reward: ChallengeReward, registry: PlayerSkinRegistry): string {
  if (reward.type === 'bundle') return reward.rewards.map(prize => displayChallengeReward(prize, registry)).join(' · ')
  if (reward.type === 'coins') return t('{amount} 金币', { amount: reward.amount })
  if (reward.type === 'skin') return t('牌手皮肤「{skin}」', { skin: displaySkinName(reward.id, registry) })
  if (reward.type === 'pack') return t('完整卡包「{pack}」', { pack: t(packNames[reward.id] ?? reward.id) })
  if (reward.type === 'title') return t('称号「{title}」', { title: t(playerTitleName(reward.id)) })
  if (reward.type === 'trail' || reward.type === 'frame') return t(reward.type === 'trail' ? '尾迹「{name}」' : '头像框「{name}」', { name: t(cosmeticName(reward)) })
  const name = displayCardName(collectionEntries.get(reward.id)?.name ?? reward.id, reward.id)
  return t('{amount} 张「{card}」', { amount: reward.type === 'card' ? reward.amount : 1, card: name })
}

export function displaySkinName(id: string, registry: PlayerSkinRegistry = officialPlayerSkins) {
  id = savedPlayerSkinId(id, registry) ?? id
  const name = playerSkinName(id, registry)
  if (currentLanguage() !== 'en') return name
  const artwork = (registry.find(skin => skin.id === id) ?? battleOnlyPlayerSkins.find(skin => skin.id === id))?.artwork ?? name
  let overrides = {}
  try { overrides = loadSkinClassifications(localStorage) } catch { /* Use bundled names when storage is unavailable. */ }
  return skinClassification(artwork, overrides).englishName || name
}

export function displayTableName(name: string) {
  const match = /^(.+?)( 2v2)?桌(\d+)$/.exec(name)
  if (!match) return name
  const [, type, format, number] = match
  return t('{type}桌{number}', { type: t(type) + (format ?? ''), number })
}

export function displayAiPlayerName(name: string, skin: string, registry?: PlayerSkinRegistry) {
  if (currentLanguage() !== 'en') return name
  const label = displaySkinName(skin, registry)
  return /\p{Script=Han}/u.test(label) ? t('AI 对手') : label + ' (AI)'
}

export function displayBattlePlayerName(name: string, skin: string, registry?: PlayerSkinRegistry, computer?: boolean) {
  const botName = aiPlayerName(skin, registry)
  if (computer ?? (name === botName || name === botName.replace('（AI）', ' (AI)'))) return displayAiPlayerName(name, skin, registry)
  return name === seatNames.p1 || name === seatNames.p2 ? t(name) : name
}
