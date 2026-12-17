import { deckErrors, type DeckList } from '../engine/deck'
import { createOpeningMatch, elaineGrailEvent, resolve } from '../engine/game'
import { createState } from '../engine/setup'
import type { PlayerId } from '../engine/events'
import { commands, lanes, maxHealthOf, type Catalog, type GameState, type Lane, type Player, type Unit } from '../engine/model'
import { healthAura } from '../engine/auras'
import { syncVivianeSilence } from '../engine/avalonEffects'
import { migrateGrandmasterStats, syncPluginStatuses, wulinMasterOffer } from '../engine/wulinEffects'
import { importTesterSnapshot } from '../engine/tester'
import { matchCardUsage, usageCardTypes, wulinPluginFamilies } from '../engine/matchCardUsage'
import { matchCounterKeys, snapshotMatchCounters } from '../engine/matchCounters'
import { prepareChallengeDelayedPlayerEffects, validDelayedPlayerEffect } from './challengeDelayedEffects'
import { bannedDeckCards, type ContentRestrictions } from './contentRestrictions'
import { defaultPlayerSkin, isPlayerSkin, publishedPlayerSkins, type PlayerSkinRegistry } from './playerSkins'
import { validateChallengeReward, type ChallengeReward } from './challengeRewards'
import protectedChallenges from './protectedChallenges.json'

export const isProtectedChallenge = (id: string) => Object.hasOwn(protectedChallenges, id)

export type MapPosition = { x: number; y: number }
export type ChallengeMapPage = { id: string; title: string; layout?: keyof typeof challengeRouteKinds }
export const defaultChallengePage: ChallengeMapPage = { id: 'main', title: '地图 1' }
export const challengeDifficulties = ['easy', 'medium', 'hard'] as const
export type ChallengeDifficulty = (typeof challengeDifficulties)[number]

export type Challenge = { id: string; title: string; description: string; position?: MapPosition; opponentSkin?: string;
  pageId?: string; prerequisiteId?: string; reward?: ChallengeReward } & (
  { kind: 'duel'; opponent: DeckList } |
  { kind: 'fixed'; opponent: DeckList; player: DeckList } |
  { kind: 'lethal'; scene: GameState; difficulty?: ChallengeDifficulty } |
  { kind: 'clear'; scene: GameState; difficulty?: ChallengeDifficulty } |
  { kind: 'survive'; scene: GameState; damage: number; difficulty?: ChallengeDifficulty }
)
export type ChallengeInfo = Pick<Challenge, 'id' | 'title' | 'description' | 'kind'> & {
  damage?: number; startingHealth?: number; difficulty?: ChallengeDifficulty; blocked: boolean; locked: boolean; cleared: boolean; number: number; position: MapPosition; opponentSkin: string;
  pageId: string; prerequisiteId?: string; prerequisiteTitle?: string; reward?: ChallengeReward
}
export type ChallengeMapView = { levels: ChallengeInfo[]; pages: ChallengeMapPage[] }
export const challengeLabels = { duel: '对战', fixed: '固定套牌对战', lethal: '斩杀谜题', survive: '生存谜题', clear: '清场谜题' }
export const puzzleKinds = ['survive', 'lethal', 'clear'] as const
const challengeRouteKinds = {
  'duel-route': ['duel'],
  'puzzle-routes': puzzleKinds,
  'survive-route': ['survive'],
  'lethal-route': ['lethal'],
  'clear-route': ['clear'],
} as const
export const isPuzzleKind = (kind: Challenge['kind']): kind is (typeof puzzleKinds)[number] =>
  puzzleKinds.some(puzzle => puzzle === kind)
export const clearPuzzleObjective = '敌方下个回合可以主动操作前，双方所有随从都须处于休眠或退场状态。'
export function challengePageKinds(layout?: ChallengeMapPage['layout']): readonly Challenge['kind'][] {
  return layout ? challengeRouteKinds[layout] : ['duel', 'fixed', ...puzzleKinds]
}
export const challengeProgressKey = 'dimension-summon.challenge-progress.v1'
export const maxChallengeLevels = 150

export const isPuzzle = (challenge: Challenge): challenge is Extract<Challenge, { kind: (typeof puzzleKinds)[number] }> =>
  isPuzzleKind(challenge.kind)

export const defaultChallengePosition = (index: number): MapPosition => ({ x: 10 + (index % 10) * 9, y: 16 + Math.floor(index / 10) * 8 })
export const challengePageId = (level: Pick<Challenge, 'pageId'>) => level.pageId ?? defaultChallengePage.id

export function deleteChallengeMapPage(pages: readonly ChallengeMapPage[], levels: readonly Challenge[], pageId: string) {
  if (levels.some(level => challengePageId(level) === pageId)) {
    throw new Error('请先在关卡设置中将本页所有关卡移到其他地图页，再删除此页。')
  }
  return pages.filter(page => page.id !== pageId)
}

export function challengeOpponentSkin(level: Challenge, restrictions: ContentRestrictions, registry: PlayerSkinRegistry = publishedPlayerSkins) {
  const skin = level.opponentSkin ?? 'Daniel'
  return isPlayerSkin(skin, registry) && !restrictions.skins.includes(skin) ? skin : defaultPlayerSkin
}

export function challengeLevels(levels: readonly Challenge[], restrictions: ContentRestrictions, progress: readonly string[],
  registry: PlayerSkinRegistry = publishedPlayerSkins, pages: readonly ChallengeMapPage[] = []): ChallengeInfo[] {
  const completed = new Set(progress)
  const titles = new Map(levels.map(level => [level.id, level.title]))
  const pageCounts = new Map<string, number>()
  const layouts = new Map(pages.map(page => [page.id, page.layout]))
  return levels.map((level, index) => {
    const pageId = challengePageId(level)
    const layout = layouts.get(pageId)
    const route = layout === 'puzzle-routes' ? `${pageId}:${level.kind}` : pageId
    const pageIndex = pageCounts.get(route) ?? 0
    pageCounts.set(route, pageIndex + 1)
    const cleared = completed.has(level.id)
    const locked = !cleared && !!level.prerequisiteId && !completed.has(level.prerequisiteId)
    const blocked = !isPuzzle(level) && [level.opponent, ...(level.kind === 'fixed' ? [level.player] : [])]
      .some(deck => bannedDeckCards(deck, restrictions.cards).length > 0)
    return { id: level.id, title: level.title, description: level.description, kind: level.kind, blocked, locked, cleared,
      number: (layout ? pageIndex : index) + 1, pageId, position: level.position ?? defaultChallengePosition(pageIndex), opponentSkin: challengeOpponentSkin(level, restrictions, registry),
      ...(level.prerequisiteId && { prerequisiteId: level.prerequisiteId, prerequisiteTitle: titles.get(level.prerequisiteId) }),
      ...(level.reward && { reward: level.reward }),
      ...(level.kind === 'survive' && { damage: level.damage, startingHealth: level.scene.players.p1.health }),
      ...(isPuzzle(level) && level.difficulty && { difficulty: level.difficulty }) }
  })
}

export function visibleChallengeMap(levels: readonly ChallengeInfo[], pages: readonly ChallengeMapPage[]): ChallengeMapView {
  const unlocked = new Set(levels.filter(level => !level.locked).map(level => level.id))
  const routePages = new Set(pages.filter(page => page.layout).map(page => page.id))
  const visible = levels.filter(level => routePages.has(level.pageId) || !level.locked || !!level.prerequisiteId && unlocked.has(level.prerequisiteId))
  const activePages = new Set(visible.map(level => level.pageId))
  return { levels: visible, pages: pages.filter(page => activePages.has(page.id)) }
}

export function nextChallengeLevel(levels: readonly ChallengeInfo[], currentId: string) {
  const index = levels.findIndex(level => level.id === currentId)
  const current = levels[index]
  if (!current?.cleared) return undefined
  const next = levels.slice(index + 1).find(level => level.pageId === current.pageId && level.kind === current.kind)
  return next && !next.locked && !next.blocked ? next : undefined
}

export function readChallengeProgress(storage: Pick<Storage, 'getItem'>): string[] {
  try {
    const data: unknown = JSON.parse(storage.getItem(challengeProgressKey) ?? '[]')
    return Array.isArray(data) ? data.filter((id): id is string => typeof id === 'string') : []
  } catch { return [] }
}

export function clearedChallenge(state: Pick<GameState, 'phase' | 'winner' | 'puzzle' | 'eventsHalted'>) {
  return state.phase === 'ended' && !state.eventsHalted && (state.puzzle ? state.puzzle.result === 'passed' : state.winner === 'p1')
}

function checkedDeck(deck: DeckList, catalog: Catalog, allowRepeatedCards: boolean) {
  if (!Array.isArray(deck?.units) || !Array.isArray(deck?.cards) || deck.units.length !== 3 || deck.cards.length !== 20 ||
      [...deck.units, ...deck.cards].some(id => typeof id !== 'string')) throw new Error('套牌须填写 3 名随从和 20 张游戏牌。')
  const [error] = deckErrors(catalog, deck, { allowRepeatedCards })
  if (error) throw new Error(error)
  return { units: deck.units, cards: deck.cards }
}

const whole = (value: unknown, minimum = 0): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum

export function challengeUnitMaxHealth(unit: Unit) {
  return unit.infiniteHealth ? 1 : maxHealthOf(unit) - (unit.healthAuraModifier ?? 0)
}

export function swapChallengeLanes(player: Player, from: Lane, to: Lane): Player {
  const first = player.slots[from]
  const second = player.slots[to]
  return {
    ...player,
    slots: { ...player.slots, [from]: second, [to]: first },
    units: player.units.map(unit => {
      if (unit.id === first) return { ...unit, lane: to }
      if (unit.id === second) return { ...unit, lane: from }
      return unit
    }),
  }
}

export function syncChallengeSceneStatuses(state: GameState, catalog: Catalog) {
  if (catalog.units['wulin-pietro']) syncPluginStatuses(state)
  syncVivianeSilence(state, catalog)
  migrateGrandmasterStats(state, catalog)
  for (const { id, units } of Object.values(state.players)) {
    for (const unit of units) {
      const aura = healthAura(state, catalog, id, unit)
      if (aura) unit.healthAuraModifier = aura
      else delete unit.healthAuraModifier
    }
  }
}

export function challengeScene(value: unknown, catalog: Catalog) {
  const state = importTesterSnapshot(JSON.stringify({ version: 1, state: value }), catalog)
  migrateGrandmasterStats(state, catalog)
  if (state.challengeDelayedSetup !== undefined && (!Array.isArray(state.challengeDelayedSetup) ||
      state.challengeDelayedSetup.some(entry => !validDelayedPlayerEffect(entry) || !catalog.cards[entry.definitionId] ||
        entry.definitionId === 'capital-12' && entry.caster !== state.active))) {
    throw new Error('谜题场景的延时卡牌效果无效。')
  }
  if (state.phase !== 'action' || state.active !== 'p1' || !whole(state.turn, 1) ||
      state.round !== undefined && !whole(state.round, 1) || state.pendingChoice || state.opening || state.pendingDefeats ||
      state.pendingTurnAdvance || state.pendingTurnStart || state.eventsHalted || state.eventQueue.length || state.eventStack.length) {
    throw new Error('谜题须从玩家一的行动阶段开始，且没有待结算事件或选择。')
  }
  const ids = new Set<string>(['p1', 'p2'])
  function checkId(id: string) {
    if (!id || id.length > 100 || ids.has(id)) throw new Error('场景内的随从或卡牌 ID 须唯一。')
    ids.add(id)
  }
  const packs = new Set(Object.values(catalog.cards).map(card => card.pack))
  const cardTypes = new Set<string>(usageCardTypes)
  const validCounts = (value: unknown, keys: ReadonlySet<string>) => !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(value).every(([key, count]) => keys.has(key) && whole(count))
  const pluginFamilies = new Map(wulinPluginFamilies(catalog).flatMap(({ card, ids }) =>
    ids.map(id => [id, card.id] as const)))
  for (const player of Object.values(state.players)) {
    if (!whole(player.health, 1) || !whole(player.maxHealth, player.health) || !whole(player.energy) || !whole(player.energyCap) ||
        !whole(player.ownTurns) || (player.extraTurns !== undefined && !whole(player.extraTurns)) ||
        commands.some(command => !whole(player.burden[command]))) {
      throw new Error('请检查牌手生命、能量、回合数、额外回合和负担。')
    }
    if ([player.cardsUsedThisTurn, player.avalonCipherActivations, player.avalonPendingExtraTurns, player.activityDestroyed,
      player.wulinPhantomThroughOwnTurn, player.wulinPhantomPlays,
      player.avalonOrKnightsPlayedTurn].some(value => value !== undefined && !whole(value)) ||
        player.wulinMasterOffered !== undefined && player.wulinMasterOffered !== true ||
        player.hasRolledDice !== undefined && player.hasRolledDice !== true ||
        player.phantomCopies !== undefined && (!player.phantomCopies || !whole(player.phantomCopies.turn) ||
          !whole(player.phantomCopies.count) || player.phantomCopies.count > 7)) {
      throw new Error('牌手的对局计数无效。')
    }
    const usage = player.priorCardUsage
    if (usage !== undefined) {
      if (!usage || typeof usage !== 'object' || Array.isArray(usage) ||
          usage.packs !== undefined && !validCounts(usage.packs, packs) ||
          usage.byType !== undefined && (!usage.byType || typeof usage.byType !== 'object' || Array.isArray(usage.byType) ||
            Object.entries(usage.byType).some(([pack, counts]) => !packs.has(pack) || !validCounts(counts, cardTypes))) ||
          usage.wulinPlugins !== undefined && (!Array.isArray(usage.wulinPlugins) ||
            usage.wulinPlugins.some(id => !pluginFamilies.has(id)))) {
        throw new Error('本局用牌计数或武林大会插件记录无效。')
      }
      if (usage.wulinPlugins?.length) {
        usage.wulinPlugins = [...new Set(usage.wulinPlugins.map(id => pluginFamilies.get(id)!))]
        const wulin = { ...usage.byType?.wulin }
        if ((wulin.plugin ?? 0) < usage.wulinPlugins.length) {
          usage.byType = { ...usage.byType, wulin: { ...wulin, plugin: usage.wulinPlugins.length } }
        }
      }
    }
    const counters = player.priorMatchCounters
    if (counters !== undefined && (!counters || typeof counters !== 'object' || Array.isArray(counters) ||
        counters.match !== undefined && !validCounts(counters.match, matchCounterKeys) ||
        counters.turn !== undefined && (!counters.turn || !whole(counters.turn.index) || !validCounts(counters.turn.values, matchCounterKeys)))) {
      throw new Error('牌手的对局计数无效。')
    }
    for (const lane of lanes) {
      const unit = player.units.find(unit => unit.id === player.slots[lane] && unit.lane === lane)
      if (!unit || !['ALIVE', 'DORMANT', 'NOT_DEPLOYED'].includes(unit.status) ||
          ![unit.baseAttack, unit.baseMaxHealth, unit.baseSleep, unit.currentHealth, unit.permanentAttackModifier,
            unit.permanentHealthModifier, unit.temporaryAttackModifier, unit.temporaryHealthModifier,
            unit.sleep, unit.stun, unit.attacks].every(Number.isSafeInteger) || unit.status === 'ALIVE' && unit.currentHealth <= 0) {
        throw new Error('请检查随从槽位、状态及属性。')
      }
      const definition = catalog.units[unit.definitionId]
      if ((definition.infiniteAttack || unit.infiniteAttack !== undefined) &&
          unit.infiniteAttack !== 'infinite' && unit.infiniteAttack !== 'zero' ||
          (definition.infiniteHealth || unit.infiniteHealth !== undefined) &&
          (unit.infiniteHealth !== true || (unit.currentHealth !== 0 && unit.currentHealth !== 1))) {
        throw new Error('无限属性只能处于 0 或无限状态。')
      }
      checkId(unit.id)
      const plugin = unit.plugin
      if (plugin) {
        const definition = catalog.cards[plugin.card?.definitionId]
        if (definition?.type !== 'plugin' || typeof plugin.card.id !== 'string' ||
            (plugin.card.derived !== undefined && typeof plugin.card.derived !== 'boolean')) {
          throw new Error('随从插件无效。')
        }
        if (plugin.guardUses !== undefined && (!plugin.guardUses || !whole(plugin.guardUses.turn) ||
            !whole(plugin.guardUses.count) || plugin.guardUses.count > 2)) {
          throw new Error('护心铠的本回合计数无效。')
        }
        checkId(plugin.card.id)
        if (definition.durability === null) {
          if (plugin.durability !== null || (plugin.maxDurability !== undefined && plugin.maxDurability !== null)) {
            throw new Error('无限耐久插件不能设置剩余耐久。')
          }
          plugin.maxDurability = null
        } else {
          if (!whole(plugin.durability, 1)) throw new Error('插件剩余耐久须为正整数。')
          if (plugin.maxDurability === undefined) plugin.maxDurability = Math.max(definition.durability ?? 1, plugin.durability)
          if (!whole(plugin.maxDurability, plugin.durability)) throw new Error('插件剩余耐久不能超过耐久上限。')
        }
      }
    }
    for (const card of [...player.hand, ...player.deck, ...player.discard, ...player.ciphers, ...player.destroyed,
      ...(player.image ? [player.image.card] : [])]) checkId(card.id)
    if (player.ciphers.some(card => catalog.cards[card.definitionId].type !== 'cipher') || player.image &&
        (catalog.cards[player.image.card.definitionId].type !== 'image' || !whole(player.image.durability, 1))) {
      throw new Error('场上的影像或密文类型无效。')
    }
    const imageUse = player.image?.activeUse
    if (imageUse !== undefined && (!imageUse || !whole(imageUse.turn) || !whole(imageUse.count))) {
      throw new Error('影像的本回合发动次数无效。')
    }
    const savedCounters = snapshotMatchCounters(state, catalog, player.id)
    if (savedCounters.match || savedCounters.turn) player.priorMatchCounters = savedCounters
    else delete player.priorMatchCounters
    const accumulated = matchCardUsage(state, catalog, player.id)
    if (accumulated.packs || accumulated.wulinPlugins) player.priorCardUsage = accumulated
    else delete player.priorCardUsage
  }
  for (const { card } of state.removedCards) checkId(card.id)
  syncChallengeSceneStatuses(state, catalog)
  for (const player of Object.values(state.players)) {
    // Older scenes could author current health against a positive opening aura.
    if (player.units.some(unit => unit.currentHealth > Math.max(challengeUnitMaxHealth(unit), maxHealthOf(unit)) ||
        unit.status === 'ALIVE' && maxHealthOf(unit) < 1)) {
      throw new Error('随从生命值不能超过生命上限。')
    }
  }
  state.history = []
  state.eventTrace = []
  state.winner = null
  delete state.puzzle
  return state
}

const validMapId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{1,80}$/i.test(value)

export function validateChallengePages(input: unknown): ChallengeMapPage[] {
  if (input === undefined) return [{ ...defaultChallengePage }]
  if (!Array.isArray(input) || input.length > 100) throw new Error('地图页列表无效，最多可保存 100 页。')
  const ids = new Set<string>()
  const pages = input.map((page: ChallengeMapPage) => {
    if (!validMapId(page?.id) || ids.has(page.id) || typeof page.title !== 'string' || !page.title.trim() || page.title.length > 60) {
      throw new Error('地图页名称或 ID 无效。')
    }
    ids.add(page.id)
    if (page.layout !== undefined && (typeof page.layout !== 'string' || !Object.hasOwn(challengeRouteKinds, page.layout))) {
      throw new Error('地图页布局无效。')
    }
    return { id: page.id, title: page.title.trim(), ...(page.layout && { layout: page.layout }) }
  })
  return pages
}

export function validateChallenges(input: unknown, catalog: Catalog, pages: readonly ChallengeMapPage[] = [defaultChallengePage],
  registry: PlayerSkinRegistry = publishedPlayerSkins): Challenge[] {
  if (!Array.isArray(input) || input.length > maxChallengeLevels) throw new Error(`挑战列表无效，最多可保存 ${maxChallengeLevels} 关。`)
  const ids = new Set<string>()
  const pageIds = new Set(pages.map(page => page.id))
  const pageLayouts = new Map(pages.map(page => [page.id, page.layout]))
  const levels: Challenge[] = input.map((value: Challenge) => {
    if (!value || !validMapId(value.id) || ids.has(value.id) ||
        typeof value.title !== 'string' || !value.title.trim() || value.title.length > 60 ||
        typeof value.description !== 'string' || value.description.length > 1500) throw new Error('关卡名称、说明或 ID 无效。')
    ids.add(value.id)
    const position = value.position
    if (position !== undefined && (!whole(position?.x) || !whole(position?.y) || position.x > 100 || position.y > 100)) {
      throw new Error('地图横纵坐标必须是 0 至 100 的整数。')
    }
    if (value.opponentSkin !== undefined && (typeof value.opponentSkin !== 'string' || !value.opponentSkin.trim() || value.opponentSkin.length > 120)) {
      throw new Error('敌方牌手头像无效。')
    }
    if (!pageIds.has(challengePageId(value))) throw new Error('关卡所在地图页不存在。')
    if (!challengePageKinds(pageLayouts.get(challengePageId(value))).includes(value.kind)) throw new Error('关卡类型与地图路线不匹配。')
    if (value.prerequisiteId !== undefined && !validMapId(value.prerequisiteId)) throw new Error('前置关卡 ID 无效。')
    const reward = validateChallengeReward(value.reward, registry)
    const common = { id: value.id, title: value.title.trim(), description: value.description.trim(),
      ...(position && { position: { x: position.x, y: position.y } }), ...(value.opponentSkin && { opponentSkin: value.opponentSkin }),
      ...(value.pageId && { pageId: value.pageId }), ...(value.prerequisiteId && { prerequisiteId: value.prerequisiteId }),
      ...(reward && { reward }) }
    if (value.kind === 'duel') return { ...common, kind: value.kind, opponent: checkedDeck(value.opponent, catalog, false) }
    if (value.kind === 'fixed') return { ...common, kind: value.kind, opponent: checkedDeck(value.opponent, catalog, true),
      player: checkedDeck(value.player, catalog, true) }
    if (value.kind === 'lethal' || value.kind === 'clear') {
      if (value.difficulty !== undefined && !challengeDifficulties.includes(value.difficulty)) throw new Error(challengeLabels[value.kind] + '难度无效。')
      return { ...common, kind: value.kind, scene: challengeScene(value.scene, catalog),
        ...(value.difficulty && { difficulty: value.difficulty }) }
    }
    if (value.kind === 'survive' && whole(value.damage, 1)) {
      if (value.difficulty !== undefined && !challengeDifficulties.includes(value.difficulty)) throw new Error('生存谜题难度无效。')
      return { ...common, kind: value.kind, scene: challengeScene(value.scene, catalog), damage: value.damage,
        ...(value.difficulty && { difficulty: value.difficulty }) }
    }
    throw new Error('关卡类型或生存伤害数额无效。')
  })
  const byId = new Map(levels.map(level => [level.id, level]))
  const visited = new Set<string>()
  function verify(level: Challenge, chain: Set<string>) {
    if (visited.has(level.id)) return
    if (chain.has(level.id)) throw new Error('前置关卡不能形成循环。')
    if (level.prerequisiteId) {
      const prerequisite = byId.get(level.prerequisiteId)
      if (!prerequisite) throw new Error('关卡「' + level.title + '」的前置关卡不存在。')
      chain.add(level.id)
      verify(prerequisite, chain)
      chain.delete(level.id)
    }
    visited.add(level.id)
  }
  for (const level of levels) verify(level, new Set())
  return levels
}

export function defaultChallengeScene(catalog: Catalog, deck: DeckList, seed: number) {
  const state = createState(catalog, { p1: deck, p2: deck }, seed)
  state.phase = 'action'
  for (const player of Object.values(state.players)) {
    player.energy = 2
    player.hand = player.deck.splice(0, 3)
  }
  state.players.p1.ownTurns = 1
  return state
}

export function setChallengeRound(scene: GameState, round: number, firstSeat: PlayerId): GameState {
  return { ...scene, round, firstSeat, players: {
    p1: { ...scene.players.p1, ownTurns: round },
    p2: { ...scene.players.p2, ownTurns: firstSeat === 'p2' ? round : round - 1 },
  } }
}

export function startChallenge(challenge: Challenge, catalog: Catalog, seed: number, playerDeck?: DeckList, simultaneous = false) {
  if (!isPuzzle(challenge)) return createOpeningMatch(catalog,
    { p1: challenge.kind === 'fixed' ? challenge.player : checkedDeck(playerDeck!, catalog, false), p2: challenge.opponent },
    seed, { simultaneous, allowRepeatedCards: challenge.kind === 'fixed', groupedOpening: true })
  const state = structuredClone(challenge.scene)
  delete state.operationStreak
  delete state.operationLimitNotice
  prepareChallengeDelayedPlayerEffects(state)
  syncChallengeSceneStatuses(state, catalog)
  for (const { units } of Object.values(state.players)) {
    for (const unit of units) {
      if (unit.status === 'ALIVE') unit.currentHealth = Math.min(unit.currentHealth, maxHealthOf(unit))
    }
  }
  state.puzzle = challenge.kind === 'survive' ? { title: challenge.title, goal: 'survive', damage: challenge.damage }
    : { title: challenge.title, goal: challenge.kind }
  // Preset scenes enter the action phase without a turn-start event wave.
  if (elaineGrailEvent(state, catalog) || wulinMasterOffer(state, catalog)) resolve(state, catalog, [])
  return state
}
