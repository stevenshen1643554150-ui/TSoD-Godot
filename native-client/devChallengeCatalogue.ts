import { battleCatalog, collection, packNames } from '../src/data/collection'
import { challengeRewardPacks } from '../src/data/challengeRewards'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { cosmeticCatalog } from '../src/data/playerCosmetics'
import { publishedPlayerSkins } from '../src/data/playerSkins'
import { playerTitles } from '../src/data/playerTitles'
import { createUnit } from '../src/engine/setup'
import { handLimit } from '../src/engine/model'
import { displayCardName } from '../src/ui/cardLanguage'
import { wulinPluginFamilies } from '../src/engine/matchCardUsage'
import { addChallengeDelayedEffect, challengeDelayedCards, challengeDelayedPlayerCards, delayedTimingLabels } from '../src/data/challengeDelayedEffects'
import type { GameState } from '../src/engine/model'

export function devChallengeCatalogue() {
  const upgrades = new Set(Object.values(battleCatalog.cards).flatMap(card => card.pluginUpgrade ? [card.pluginUpgrade] : []))
  const cards = Object.values(battleCatalog.cards).map(card => ({
    id: card.id, name: displayCardName(card.name, card.id), type: card.type, pack: packNames[card.pack],
    durability: card.durability, derived: !!card.derivedOnly && !upgrades.has(card.id),
  }))
  const units = Object.values(battleCatalog.units).map(unit => ({
    id: unit.id, name: displayCardName(unit.name, unit.id), pack: unit.pack && packNames[unit.pack],
    template: createUnit(unit, '', 0, 'left'),
  }))
  const delayed = Object.fromEntries([...Object.entries(challengeDelayedCards).map(([id, preset]) =>
    [id, { target: preset.target, timing: delayedTimingLabels[preset.timing] }] as const), ...Object.entries(challengeDelayedPlayerCards)]
    .filter(([id]) => battleCatalog.cards[id]))
  const skins = Object.fromEntries(publishedPlayerSkins.map(skin => [skin.id, skin.name]))
  const rewardChoices = {
    skin: skins, pack: Object.fromEntries(challengeRewardPacks.map(pack => [pack, packNames[pack]])),
    title: playerTitles, trail: cosmeticCatalog.trail, frame: cosmeticCatalog.frame,
    unit: Object.fromEntries(collection.filter(entry => entry.kind === 'unit').map(entry => [entry.id, entry.name])),
    card: Object.fromEntries(collection.filter(entry => entry.kind !== 'unit').map(entry => [entry.id, entry.name])),
  }
  return { cards, units, handLimit, delayed, packs: packNames, skins, rewardChoices,
    exampleDecks: publishedExampleDecks.map(deck => ({ id: deck.id, name: deck.name, units: deck.units, cards: deck.cards })),
    plugins: wulinPluginFamilies(battleCatalog).map(family => ({
    id: family.card.id, name: displayCardName(family.card.name, family.card.id), ids: family.ids,
  })) }
}

export function withDevDelayedEffect(scene: GameState, definitionId: string, caster: 'p1' | 'p2', target?: string) {
  const next = addChallengeDelayedEffect(scene, definitionId, caster, target)
  if (next === scene) throw Error('请选择符合条件的使用方、卡牌和目标。')
  return { turnEndEffects: next.turnEndEffects, timedEffects: next.timedEffects, challengeDelayedSetup: next.challengeDelayedSetup }
}
