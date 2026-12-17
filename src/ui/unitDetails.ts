import { currentHealthValue, distinctDiscardedAudio, hasFreePlay, hasHandEdgeLock, hasLivingBard, isSilenced, isStunned, maxHealthValue, originalHealthOf, statLabel, ultimatumNextHealthCost,
  type Catalog, type EffectOrigin, type GameState, type Player, type Unit } from '../engine/model'
import type { PlayerId } from '../engine/events'
import { auraOf, auraSources, cardDamageBonus, currentAttack, guardsLowHealth, hasFrenzy, hasLoyalty, unitKeyword } from '../engine/auras'
import { validate } from '../engine/actions'
import { characterKeyword, combatKeywords, type CharacterKeyword } from './keywords'
import { t } from './language'
export type CharacterStatus = { keywords: CharacterKeyword[]; influences: string[]; requiredActions?: string[] }
export type AvalonOrder = NonNullable<Player['avalonOrders']>[number]

const requiredAction = { ATTACK: '攻击一次', SWAP: '换位一次', PLAY_CARD: '使用一张牌' } as const
export function avalonOrderLabel(order: AvalonOrder, ownTurns: number) {
  return t(order.ownTurn > ownTurns ? '下个回合必须{action}' : '本回合必须{action}', { action: t(requiredAction[order.type]) })
}

export function unitAttributesText(state: GameState, player: Player, unit: Unit, catalog: Catalog) {
  const originalAttack = unit.infiniteAttack ? Infinity : unit.baseAttack + unit.permanentAttackModifier
  const originalHealth = unit.infiniteHealth ? Infinity : originalHealthOf(unit)
  const maxHealth = maxHealthValue(unit)
  return t('攻击 {attack}（{originalAttack}） · 生命 {health}（{originalHealth}）', {
    attack: statLabel(currentAttack(state, player, unit, catalog)), originalAttack: statLabel(originalAttack),
    health: statLabel(currentHealthValue(unit)), originalHealth: statLabel(originalHealth),
  }) + (maxHealth === originalHealth ? '' : '\n' + t('当前生命上限 {max}', { max: statLabel(maxHealth) }))
}

const effectName = (catalog: Catalog, source?: EffectOrigin) => source && (source.kind === 'card'
  ? catalog.cards[source.definitionId]?.name : catalog.units[source.definitionId]?.name)

export function playerDetails(player: Player, state: GameState, catalog: Catalog): CharacterStatus {
  const keywords: CharacterKeyword[] = []
  const influences = new Set<string>()
  if (player.cardImmune) keywords.push(characterKeyword('cardImmune'))
  if (player.chain) keywords.push(characterKeyword('chain'))
  for (const id of ['block', 'taunt', 'tough'] as const) if (player[id]) keywords.push(characterKeyword(id))
  if (player.cunning) keywords.push(characterKeyword('cunning', { meaning: '此关键词在牌手上仅显示状态。' }))
  for (const id of player.displayKeywords ?? []) keywords.push(characterKeyword(id, { meaning: '此关键词在牌手上仅显示状态。' }))
  const guards = player.units.filter(unit => guardsLowHealth(player, catalog, unit))
  if (player.damageImmune) keywords.push(characterKeyword('damageImmune'))
  else if (guards.length) keywords.push(characterKeyword('damageImmune', { meaning: '目前受到的伤害会被迈德战士抵消。' }))
  if (guards.length) {
    for (const unit of guards) influences.add(catalog.units[unit.definitionId].name)
  }
  if (player.skipNextTurnDraw) keywords.push(characterKeyword('skipDraw'))
  if (player.freeAction) influences.add('下一次行动免费')
  if (hasFreePlay(state, player)) influences.add('下次出牌免费')
  if (player.freeLeftPlayTurn === state.turn) influences.add('最左手牌免费')
  if (player.freezePhantomBurdenTurn === state.turn) influences.add(catalog.cards['capital-11'].name)
  if (player.energyOverflowTurn === state.turn) influences.add('能量可超上限')
  if (player.skipEndSettlementTurn === state.turn) influences.add('跳过回合结束结算')
  if (hasHandEdgeLock(player)) influences.add(catalog.cards['knights-7']?.name ?? '封城')
  if (player.starPenalties?.length || player.starPenaltyActive) influences.add(catalog.cards['constellations-12']?.name ?? '星罚')
  if (player.avalonNextTurnEnergy) influences.add(catalog.cards['avalon-6'].name)
  if (player.avalonEnergyCapBonus || player.avalonBardOverflow && hasLivingBard(player)) influences.add(catalog.cards['avalon-poem-4'].name)
  if (hasLivingBard(player)) {
    if (player.avalonWorlds) influences.add(catalog.cards['avalon-poem-6'].name)
    if (player.avalonChair) influences.add(catalog.cards['avalon-poem-7'].name)
  }
  const ultimatumCost = ultimatumNextHealthCost(player)
  if (player.image?.card.definitionId === 'wulin-18' || ultimatumCost) {
    influences.add(catalog.cards['wulin-18'].name)
    if (ultimatumCost && player.image?.card.definitionId !== 'wulin-18') {
      influences.add(t('下一张幻影牌消耗{amount}点生命值', { amount: ultimatumCost }))
    }
  }
  if (player.wulinEnergyCapPenalty) influences.add(catalog.cards['wulin-9'].name)
  const damageBonus = cardDamageBonus(state, player.id, catalog)
  if (damageBonus > 0) influences.add(t('+{amount}卡牌伤害', { amount: damageBonus }))
  for (const effect of [...(state.timedEffects ?? []), ...state.turnEndEffects]) {
    const name = effect.targetId === player.id && effectName(catalog, effect.origin)
    if (name) influences.add(name)
  }
  const pendingOrders = player.avalonOrders?.filter(order => !order.fulfilled)
  return { keywords, influences: [...influences],
    ...(pendingOrders?.length && { requiredActions: [...new Set(pendingOrders.map(order => avalonOrderLabel(order, player.ownTurns)))] }),
  }
}

export function unitDetails(unit: Unit, state: GameState, catalog: Catalog, viewer?: PlayerId) {
  const definition = catalog.units[unit.definitionId]
  const active = definition.skills.active
  const owner = Object.values(state.players).find(player => player.units.some(item => item.id === unit.id))
  const skillLimits: string[] = []
  if (active?.perTurn !== undefined) skillLimits.push(t('本回合 {used}/{limit}', { used: unit.skillUses?.turn ?? 0, limit: active.perTurn }))
  if (active?.perGame !== undefined) skillLimits.push(t('本局 {used}/{limit}', { used: unit.skillUses?.game ?? 0, limit: active.perGame }))
  for (const [index, skill] of (definition.skills.passive ?? []).entries()) {
    if (skill.perTurn !== undefined) skillLimits.push(t('本回合 {used}/{limit}', { used: unit.triggerUses?.[index] ?? 0, limit: skill.perTurn }))
  }

  const keywords = (Object.keys(combatKeywords) as (keyof typeof combatKeywords)[])
    .filter(key => {
      if (key === 'frenzy') return owner ? hasFrenzy(state, catalog, owner.id, unit) : unit.frenzy
      if (key === 'heavyStrike') return auraOf(catalog, unit) === 'heavyStrike'
      if (key !== 'cardImmune' && key !== 'cunning' && key !== 'taunt' && key !== 'tough' && key !== 'evade' &&
          key !== 'prudent' && key !== 'sweep' && key !== 'keen') return unit[key]
      return owner ? unitKeyword(state, catalog, owner.id, unit, key) : unit[key]
    }).map(key => characterKeyword(key))
  if (isStunned(unit)) keywords.push(characterKeyword('stun', unit.stun > 0 ? { name: `眩晕 ${unit.stun}` } : undefined))
  if (isSilenced(unit)) keywords.push(characterKeyword('silence'))
  if (unit.status === 'DORMANT') keywords.push(characterKeyword('sleep', { name: `休眠 ${unit.sleep}` }))

  const influences = new Set<string>()
  if (viewer && unit.infiltration?.some(effect => effect.playerId === viewer)) {
    influences.add(catalog.cards['knights-14']?.name ?? '莫德雷德内线')
  }
  const printedSleep = definition.baseSleep ?? 3
  if (unit.baseSleep !== printedSleep) influences.add(t('基础休眠 {base}（卡面 {printed}）', { base: unit.baseSleep, printed: printedSleep }))
  if ((unit.healthAuraModifier ?? 0) < 0) influences.add('伊芙琳')
  if (owner && hasLoyalty(owner, unit, catalog)) influences.add('愚忠')
  if (unit.silencedByViviane) influences.add('薇薇安')
  if (unit.plugin && catalog.cards[unit.plugin.card.definitionId]) influences.add(catalog.cards[unit.plugin.card.definitionId].name)
  if (owner && unit.definitionId === 'capital-yifulin' && auraSources(owner, catalog, 'warrenNeighbors').length) influences.add('伊丽莎白')
  if (owner && unit.definitionId === 'capital-yilishabai' && auraSources(owner, catalog, 'evelynSupport').length) influences.add('伊芙琳')
  const nameOf = (source?: EffectOrigin) => effectName(catalog, source)
  if (isSilenced(unit)) influences.add(nameOf(unit.effectOrigins?.silence) ?? '沉默效果')
  if (unit.stun > 0 && unit.effectOrigins?.stun) influences.add(nameOf(unit.effectOrigins.stun) ?? '眩晕效果')
  if (unit.attackLockedTurn === state.turn) influences.add(nameOf(unit.effectOrigins?.attackLock) ?? '禁止攻击')
  if (unit.block && unit.effectOrigins?.block) influences.add(nameOf(unit.effectOrigins.block) ?? '格挡效果')
  if (owner && !unit.cardImmune && unitKeyword(state, catalog, owner.id, unit, 'cardImmune')) {
    for (const source of auraSources(owner, catalog, 'offTurnImmunity')) influences.add(catalog.units[source.definitionId].name)
  }
  if (owner?.image && catalog.cards[owner.image.card.definitionId]?.allyAttackBonus) {
    influences.add(catalog.cards[owner.image.card.definitionId].name)
  }
  for (const effect of state.timedEffects ?? []) {
    if (effect.targetId === unit.id) influences.add(nameOf(effect.origin) ?? '持续效果')
  }
  for (const delayed of state.turnEndEffects) {
    if (delayed.targetId !== unit.id) continue
    const owner = state.players[delayed.playerId]
    // Older snapshots only stored the originating instance ID.
    const legacyCard = [...owner.discard, ...owner.destroyed].find(card => card.id === delayed.sourceId)
    influences.add(nameOf(delayed.origin) ?? (legacyCard && catalog.cards[legacyCard.definitionId]?.name) ?? '延迟效果')
  }
  if (unit.temporaryAttackModifier || unit.temporaryHealthModifier || unit.lifeStats?.attack || unit.lifeStats?.health) {
    const names = [...(unit.effectOrigins?.temporaryStats ?? []), ...(unit.lifeStats?.origins ?? [])]
      .flatMap(origin => nameOf(origin) ?? [])
    for (const name of names.length ? names : ['临时属性变化']) influences.add(name)
  }
  if (unit.permanentAttackModifier || unit.permanentHealthModifier) {
    const names = unit.effectOrigins?.permanentStats?.flatMap(origin => nameOf(origin) ?? [])
    for (const name of names?.length ? names : ['永久属性变化']) influences.add(name)
  }
  const marks = owner && definition.discardAudioThreshold !== undefined
    ? { count: distinctDiscardedAudio(owner, catalog), limit: definition.discardAudioThreshold }
    : unit.marks
  const frenzyReady = unit.attacks === 1 && owner?.id === state.active && keywords.some(keyword => keyword.id === 'frenzy') &&
    validate(state, catalog, { type: 'ATTACK', unitId: unit.id }).ok
  return { skillLimits, keywords, influences: [...influences], marks, frenzyReady }
}

export type UnitDetails = ReturnType<typeof unitDetails>
