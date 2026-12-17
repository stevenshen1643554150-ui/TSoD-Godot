import { activeSkillCost, type Card, type Catalog, type GameState, type Player, type Unit } from '../src/engine/model'
import type { PlayerId } from '../src/engine/events'
import { declineCipherOption, timedTurnView, viewOperation, viewOptionRole, visibleViewOptions } from '../src/engine/view'
import { cardMarksOf } from '../src/ui/CardMarks'
import { cipherPrompt, isConcealedUnit } from '../src/ui/battleVisibility'
import { glossary, keywordsInText } from '../src/ui/keywords'
import { unitArtworkId } from '../src/ui/unitArtworkId'
import { playerDetails, unitAttributesText, unitDetails } from '../src/ui/unitDetails'
import { t } from '../src/ui/language'
import { displayCardDescription, displayCardName } from '../src/ui/cardLanguage'
import { defaultTurnTimes } from '../src/ui/turnClock'
import cancelArtwork from '../美术/卡绘/通用展示项/否.png?url'
import confirmArtwork from '../美术/卡绘/通用展示项/是.png?url'
import addArtwork from '../美术/卡绘/通用展示项/加.png?url'
import subtractArtwork from '../美术/卡绘/通用展示项/减.png?url'
import upArtwork from '../美术/卡绘/通用展示项/上.png?url'
import downArtwork from '../美术/卡绘/通用展示项/下.png?url'
import playArtwork from '../美术/卡绘/通用展示项/出牌.png?url'
import attackArtwork from '../美术/卡绘/通用展示项/攻击.png?url'
import swapArtwork from '../美术/卡绘/通用展示项/换位.png?url'
import enterArtwork from '../美术/卡绘/通用展示项/入场.png?url'

export { glossary, playerDetails }

export const cardKinds = { audio: '音轨', image: '影像', cipher: '密文', plugin: '插件' }
const names = { p1: '你', p2: '训练对手', p3: '队友', p4: '对手' }
const actionArt: Record<string, string> = {
  'common/cancel': cancelArtwork, 'common/confirm': confirmArtwork, 'common/add': addArtwork,
  'common/subtract': subtractArtwork, 'common/up': upArtwork, 'common/down': downArtwork,
  PLAY_CARD: playArtwork, ATTACK: attackArtwork, SWAP: swapArtwork, ENTER: enterArtwork,
}
export const choiceArtId = (key: string) => 'option-' + key.replace(/\//g, '-')
export const basicChoiceArt = Object.entries(actionArt).map(([key, image]) => [choiceArtId(key), image])

export function describeBattleCard(card: Card, catalog: Catalog) {
  const definition = catalog.cards[card.definitionId]
  return {
    id: card.id, art: definition.id, name: displayCardName(definition.name, definition.id),
    kind: t(cardKinds[definition.type]), description: displayCardDescription(definition.description, definition.id),
    marks: cardMarksOf(card), keywords: keywordsInText(definition.description),
  }
}

export function equipmentDetails(unit: Unit, catalog: Catalog) {
  if (!unit.plugin) return
  const { card, durability, maxDurability } = unit.plugin
  return { ...describeBattleCard(card, catalog), durability, maxDurability }
}

export function unitBattleDetails(unit: Unit, player: Player, state: GameState, catalog: Catalog, viewer: PlayerId = 'p1') {
  const definition = catalog.units[unit.definitionId]
  const { active, passive } = definition.skills
  const details = unitDetails(unit, state, catalog, viewer)
  return {
    ...details,
    marks: details.marks && { count: details.marks.count, limit: details.marks.limit ?? null },
    attributes: unitAttributesText(state, player, unit, catalog),
    skills: [active && '主动 ' + activeSkillCost(active, unit) + ' 能量', passive?.length && '被动 ' + passive.length,
      definition.aura && '光环'].filter(Boolean).join(' · '),
    definitions: keywordsInText(definition.description ?? ''),
    plugin: equipmentDetails(unit, catalog),
  }
}

export function ownCipherSlots(player: Player, catalog: Catalog, viewer: PlayerId = 'p1') {
  if (player.id !== viewer) return []
  return player.ciphers.map(card => ({
    ...describeBattleCard(card, catalog), muted: player.mutedCipherIds?.includes(card.id) ?? false,
  }))
}

export function battleChoice(state: GameState, catalog: Catalog, viewer: PlayerId = 'p1', playerNames = names) {
  const view = state.pendingChoice
  if (view?.owner !== viewer) return
  const cipher = cipherPrompt(state, view, catalog, playerNames)
  const clock = view.mode === 'cipher' ? {
    key: [state.turn, view.eventId, ...view.options.map(option => option.id)].join(':'),
    seconds: defaultTurnTimes.first, kind: 'cipher',
  } : timedTurnView(view, state.active) ? {
    key: 'inspection:' + state.turn, seconds: defaultTurnTimes.early, kind: 'inspection',
  } : undefined
  return {
    key: String(view.eventId ?? state.turn) + ':' + view.title,
    page: view.page,
    title: t(view.title, view.titleValues),
    label: view.mode === 'cipher' ? '密文触发' : view.sharesInspectionClock ? '查看' : viewOperation(view),
    clock,
    cipher: view.mode === 'cipher' ? { cause: cipher?.cause ?? '', target: cipher?.target ?? '' } : undefined,
    options: visibleViewOptions(view).map(option => {
      const base = { id: option.id, role: viewOptionRole(view, option), decline: option.id === declineCipherOption }
      if (option.kind === 'text') {
        const key = option.artwork ?? (Object.hasOwn(actionArt, option.id) ? option.id
          : option.action === 'cancel' ? 'common/cancel' : undefined)
        return { ...base, kind: 'text' as const, label: option.label, action: option.action, art: key && choiceArtId(key) }
      }
      if (option.kind === 'card') {
        const { kind: typeLabel, ...card } = describeBattleCard(option.card, catalog)
        return { ...card, ...base, kind: 'card' as const, typeLabel, target: cipher?.targetsByOption?.[option.id] }
      }
      const owner = Object.values(state.players).find(player => player.units.some(unit => unit.id === option.unitId))
      const viewed = owner?.units.find(unit => unit.id === option.unitId)
      const instance = isConcealedUnit(viewed, owner?.id !== viewer) ? undefined : viewed
      const unit = catalog.units[option.definitionId]
      return { ...base, kind: 'unit' as const, name: displayCardName(unit.name, unit.id),
        description: displayCardDescription(unit.description ?? '', unit.id),
        art: instance ? unitArtworkId(instance, { state, catalog }) : unit.id,
        attributes: instance && owner ? unitAttributesText(state, owner, instance, catalog)
          : '攻击 ' + (unit.infiniteAttack ? '∞' : unit.baseAttack) + ' · 生命 ' + (unit.infiniteHealth ? '∞' : unit.baseMaxHealth),
        details: instance && owner ? unitBattleDetails(instance, owner, state, catalog, viewer) : undefined,
        keywords: keywordsInText(unit.description ?? ''),
      }
    }),
  }
}
