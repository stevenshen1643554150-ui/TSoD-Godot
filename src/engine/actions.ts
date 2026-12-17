import { activeSkillCost, burdenCost, cipherLife, currentHealthValue, handLimitOf, hasHandEdgeLock, isCardPlayFree, isDerivedCard, isLiving, isLivingPlayer, isStunned, lanes, locksSwap, nunchucksAttackWaiver, other, summonPool, targetIdOf, unitAt,
  type Action, type CardDefinition, type Catalog, type GameState, type Target, type Unit } from './model'
import type { PlayerId } from './events'
import { declineCipherOption, visibleViewOptions } from './view'
import { auraOf, currentAttack, currentAttackLimit, hasFrenzy, isAttackBelowRound, morganaCanWake, unitKeyword } from './auras'
import { isSilenced } from './model'
import { alliedPlayers, halfOf, opponentOf, ownerOfUnit, teammateOf, teamSeats, teamSwap, unitsOnHalf, unitAtSeat } from './teamBattle'

export type Verdict = { ok: boolean; reason: string; cost: number; target?: Target; candidates?: readonly Target[] }

export function decisionOwner(state: GameState): PlayerId {
  if (state.teamSurrender) return teammateOf(state.teamSurrender.proposer)
  return state.pendingChoice?.owner ?? state.opening?.playerId ?? state.pendingTurnStart?.playerId ?? state.active
}

export function attackTargets(state: GameState, playerId: PlayerId, attacker: Unit, catalog?: Catalog): Target[] {
  const enemy = state.players[opponentOf(state, playerId, attacker.id)]
  const unitOwner = (unit: Unit) => state.teamBattle ? ownerOfUnit(state, unit.id)!.id : enemy.id
  const forced: Target[] = unitsOnHalf(state, enemy.id).filter(isLiving)
    .filter(unit => catalog ? unitKeyword(state, catalog, unitOwner(unit), unit, 'taunt') : unit.taunt)
    .map(unit => ({ playerId: unitOwner(unit), unitId: unit.id }))
  if (enemy.taunt && isLivingPlayer(state, enemy.id)) forced.push({ playerId: enemy.id })
  if (forced.length) return forced
  const blocker = attacker.lane && unitAtSeat(state, enemy.id, attacker.lane)
  return blocker && isLiving(blocker) && !(catalog ? unitKeyword(state, catalog, unitOwner(blocker), blocker, 'evade') : blocker.evade)
    ? [{ playerId: unitOwner(blocker), unitId: blocker.id }] : isLivingPlayer(state, enemy.id) ? [{ playerId: enemy.id }] : []
}

export function cardTargets(state: GameState, owner: PlayerId, rule: CardDefinition['targetRules'], catalog?: Catalog, sourceId?: string): Target[] {
  if (rule === 'none') return []
  const enemy = opponentOf(state, owner, sourceId)
  const full = state.teamBattle && state.fullField
  const sides = full ? teamSeats.filter(id => rule.side === 'ally' ? id === owner || id === teammateOf(owner)
    : rule.side === 'enemy' ? id === enemy || id === teammateOf(enemy) : true)
    : rule.side === 'allSeats' && state.teamBattle ? [owner, enemy, teammateOf(owner), teammateOf(enemy)]
    : rule.side === 'either' || rule.side === 'allSeats' ? [owner, enemy] : [rule.side === 'ally' ? owner : enemy]
  const candidates = sides.flatMap(playerId => {
    const result: Target[] = []
    const player = state.players[playerId]
    const heroId = !full && playerId === owner && !rule.ownPlayerOnly ? halfOf(state, owner, sourceId) : playerId
    const hero = state.players[heroId]
    if (rule.kind !== 'unit' && isLivingPlayer(state, heroId) &&
        (!rule.ownPlayerOnly || playerId === owner) && !(rule.excludeImmune && hero.cardImmune)) result.push({ playerId: heroId })
    if (rule.kind !== 'player') {
      for (const lane of lanes) {
        const unit = unitAtSeat(state, !full && playerId === owner ? halfOf(state, owner, sourceId) : playerId, lane)
        const unitOwner = unit && state.teamBattle ? ownerOfUnit(state, unit.id)!.id : playerId
        if (!unit || (rule.excludeImmune && (catalog ? unitKeyword(state, catalog, unitOwner, unit, 'cardImmune') : unit.cardImmune))) continue
        if (rule.unitPacks && catalog && !rule.unitPacks.includes(catalog.units[unit.definitionId]?.pack ?? '')) continue
        if (rule.requiresPlugin && !unit.plugin) continue
        if (rule.overcomeThreshold && catalog) {
          const buffed = unit.permanentAttackModifier > 0 || unit.permanentHealthModifier > 0 ||
            unit.temporaryAttackModifier > 0 || unit.temporaryHealthModifier > 0 || (unit.healthAuraModifier ?? 0) > 0 ||
            (unit.lifeStats?.attack ?? 0) > 0 || (unit.lifeStats?.health ?? 0) > 0 ||
            unit.block || unit.chain || hasFrenzy(state, catalog, playerId, unit) ||
            (['taunt', 'prudent', 'keen', 'tough', 'cardImmune', 'evade', 'cunning', 'sweep'] as const)
              .some(keyword => unitKeyword(state, catalog, playerId, unit, keyword))
          const threshold = 2 ** (Number(!unit.marks?.count) + Number(!buffed) + Number(!unit.plugin))
          if (state.players[owner].energyCap < threshold) continue
        }
        if (rule.capitalDebtThreshold && catalog && state.players[owner].image?.card.definitionId !== 'capital-5.2' &&
          currentAttack(state, player, unit, catalog) + currentHealthValue(unit) >= state.players[owner].deck.filter(card => card.definitionId === 'capital-20').length) continue
        if (rule.maxSleep !== undefined && unit.sleep > rule.maxSleep) continue
        if (rule.requiresMarkCounter && !unit.marks && catalog?.units[unit.definitionId]?.discardAudioThreshold === undefined) continue
        if (rule.unitState === 'any' || (rule.unitState === 'aliveOrUndeployed' && unit.status === 'NOT_DEPLOYED') ||
          (rule.unitState === 'dormant' ? unit.status === 'DORMANT' && unit.sleep > 0 : isLiving(unit))) {
          result.push({ playerId: unitOwner, unitId: unit.id })
        }
      }
    }
    if (full || !rule.weakest || !result.length) return result
    const health = (target: Target) => target.unitId
      ? currentHealthValue(state.players[target.playerId].units.find(unit => unit.id === target.unitId)!) : state.players[target.playerId].health
    const lowest = Math.min(...result.map(health))
    return result.filter(target => health(target) === lowest)
  })
  if (!full || !rule.weakest || !candidates.length) return candidates
  const hp = (target: Target) => target.unitId
    ? currentHealthValue(state.players[target.playerId].units.find(unit => unit.id === target.unitId)!) : state.players[target.playerId].health
  const lowest = Math.min(...candidates.map(hp))
  return candidates.filter(target => hp(target) === lowest)
}

export function validate(state: GameState, catalog: Catalog, action: Action, openingSeat = state.opening?.playerId): Verdict {
  if (action.type === 'DISCONNECT_FORFEIT') {
    const { playerIds } = action
    const ok = state.phase !== 'ended' && Array.isArray(playerIds) && playerIds.length > 0 && playerIds.length <= 2 &&
      new Set(playerIds).size === playerIds.length && playerIds.every(id =>
        state.teamBattle ? teamSeats.includes(id) : id === 'p1' || id === 'p2')
    return { ok, reason: ok ? '' : '无法标记断线判负。', cost: 0 }
  }
  if (action.type === 'SET_CIPHER_PROMPT') {
    const ok = state.phase === 'action' && !state.eventsHalted &&
      !!state.players[action.playerId]?.ciphers.some(card => card.id === action.cardId)
    return { ok, reason: ok ? '' : '只能设置己方已布置的密文。', cost: 0 }
  }
  if (action.type === 'SURRENDER') {
    const ok = !state.teamBattle && state.players[action.playerId]?.id === action.playerId && state.phase !== 'ended' &&
      !state.eventsHalted && !state.eventQueue.some(event => event.type === 'PLAYER_DEATH' && event.payload.surrender)
    return { ok, reason: ok ? '' : '当前无法提交投降。', cost: 0 }
  }
  if (action.type === 'TEAM_SURRENDER') {
    const vote = state.teamSurrender
    const eligible = state.teamBattle && state.phase === 'action' && !state.eventsHalted
    const ok = !!eligible && (vote ? action.playerId === teammateOf(vote.proposer) && typeof action.approve === 'boolean'
      : !state.pendingChoice && !state.pendingTurnStart && action.approve === undefined &&
        action.playerId === state.active && isLivingPlayer(state, action.playerId))
    return { ok, reason: ok ? '' : '当前无法提交队伍投降。', cost: 0 }
  }
  if (action.type === 'REQUEST_TEAM_SURRENDER') {
    const ok = !!state.teamBattle && state.phase === 'action' && !state.eventsHalted && !state.opening && !state.teamSurrender &&
      teamSeats.includes(action.playerId) && isLivingPlayer(state, action.playerId) && !state.queuedTeamSurrenders?.includes(action.playerId)
    return { ok, reason: ok ? '' : '当前无法提交队伍投降。', cost: 0 }
  }
  if (state.teamSurrender && action.type !== 'HALT_EVENTS') {
    return { ok: false, reason: '请先完成队伍投降投票。', cost: 0 }
  }
  const player = state.players[state.active]
  const unit = 'unitId' in action ? player.units.find(item => item.id === action.unitId) ?? (action.type === 'ACTIVE_SKILL' && !state.teamBattle
    ? state.players[other(player.id)].units.find(item => item.id === action.unitId && catalog.units[item.definitionId].skills.active?.enemyMayActivate) : undefined) : undefined
  const image = player.image?.card
  const activeImage = image && catalog.cards[image.definitionId].active
  const activeSkill = unit && catalog.units[unit.definitionId].skills.active
  const baseCost = action.type === 'END_TURN' || action.type === 'BEGIN_TURN' || action.type === 'CHOOSE_OPTION' ||
    action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING' || action.type === 'HALT_EVENTS' ? 0 : action.type === 'ACTIVE_SKILL'
    ? unit && activeSkill ? activeSkillCost(activeSkill, unit) : 0
    : action.type === 'ACTIVE_IMAGE' ? activeImage?.cost ?? 0
    : burdenCost(player, action.type === 'PASS_CARD' ? 'PLAY_CARD' : action.type)
  const cost = (player.freeAction && action.type !== 'PASS_CARD') ||
    (action.type === 'PLAY_CARD' && isCardPlayFree(state, player, action.cardId, catalog)) ||
    (action.type === 'ATTACK' && nunchucksAttackWaiver(unit)) ? 0 : baseCost
  const no = (reason: string): Verdict => ({ ok: false, reason, cost })
  if (state.eventsHalted) return no('事件已终结，请开始新对局。')
  if (action.type === 'HALT_EVENTS') return { ok: true, reason: '', cost: 0 }
  if (action.type === 'BEGIN_TURN') {
    if (!state.pendingTurnStart) return no('当前没有待开始的回合。')
    return { ok: true, reason: '', cost: 0 }
  }
  if (state.pendingTurnStart) return no('请先接手并开始新回合。')
  if (action.type === 'CHOOSE_OPTION') {
    const choice = state.pendingChoice
    if (!choice || !visibleViewOptions(choice).some(option => option.id === action.optionId)) return no('请选择当前显示的查看选项。')
    if (action.muteCipherWave && (choice.mode !== 'cipher' || action.optionId !== declineCipherOption)) {
      return no('只能在密文选择时暂停本事件链的密文询问。')
    }
    return { ok: true, reason: '', cost }
  }
  if (state.pendingChoice) return no('请先完成正在结算的选择。')
  if (action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING') {
    if (state.phase !== 'setup' || !state.opening || !openingSeat) return no('当前不在起手阶段。')
    if (!state.opening.kept && openingSeat !== state.opening.playerId) return no('当前由另一位牌手选择起手牌。')
    if (state.opening.kept?.[openingSeat]) return no('你已确认起手牌。')
    const offers = state.opening.offers?.[openingSeat]
    const group = action.group ?? 0
    if (!Number.isInteger(group) || group < 0 || !offers && group !== 0 || offers && !offers.groups[group]) return no('请选择有效的起手牌组。')
    if (action.type === 'REDRAW_OPENING' && offers?.groups[group].replaced) return no('这组起手牌已经替换过。')
    if (action.type === 'REDRAW_OPENING' && !state.opening.redrawsLeft[openingSeat]) return no('重抽机会已用完。')
    return { ok: true, reason: '', cost }
  }
  if (state.phase !== 'action') return no('当前无法行动。')
  let target: Target | undefined
  let candidates: Target[] | undefined
  switch (action.type) {
    case 'PASS_CARD': {
      if (!state.teamBattle || !player.hand.some(card => card.id === action.cardId)) return no('只能传递自己手中的牌。')
      const partner = state.players[teammateOf(player.id)]
      if (partner.hand.length >= handLimitOf(partner)) return no('队友手牌已满。')
      break
    }
    case 'PLAY_CARD': {
      const card = player.hand.find(item => item.id === action.cardId)
      if (!card) return no('请选择手牌。')
      if (player.image?.card.definitionId === 'wulin-18') return no('最终通牒：无法使用手牌。')
      if (hasHandEdgeLock(player) && card !== player.hand[0] && card !== player.hand.at(-1)) {
        return no('封城期间只能使用最左侧或最右侧的手牌。')
      }
      const def = catalog.cards[card.definitionId]
      if (def.needsSummonPool && !summonPool(catalog).length) return no('当前生成池没有已实装随从。')
      if (def.type === 'cipher') {
        if (player.ciphers.length >= 4) return no('密文区已满。')
        if (player.ciphers.some(item => catalog.cards[item.definitionId].name === def.name)) return no('已有同名密文。')
      }
      if (def.targetRules === 'none') {
        if (action.targetId !== undefined) return no('这张牌无需选择目标。')
      } else {
        if (player.energy < cost) return no('能量不足。')
        candidates = cardTargets(state, player.id, def.targetRules, catalog)
        if (!candidates.length) return { ...no('当前没有合法目标。'), candidates }
        if (action.targetId === undefined) return { ...no('请选择高亮的目标。'), candidates }
        target = candidates.find(item => targetIdOf(item) === action.targetId)
        if (!target) return no('这个目标不符合牌的要求。')
      }
      break
    }
    case 'ATTACK': {
      if (!isLiving(unit)) return no('请选择存活随从。')
      if (currentAttack(state, player, unit, catalog) < 1) return no('攻击力至少为 1。')
      if (unit.enteredTurn === state.turn) return no('刚入场的随从本回合不能普通攻击。')
      if (unit.attackLockedTurn === state.turn) return no('进入壁垒：该随从本回合无法攻击。')
      if (isStunned(unit)) return no('随从处于眩晕。')
      if (auraOf(catalog, unit) === 'healthyOwnerAttackBan' && player.health > 20) return no('牌手生命值大于20，艾克特无法攻击。')
      if (unit.attacks >= currentAttackLimit(state, catalog, player.id, unit)) return no('该随从已用完攻击次数。')
      candidates = attackTargets(state, player.id, unit, catalog)
      if (!candidates.length) return no('没有可攻击的目标。')
      if (candidates.length === 1) target = candidates[0]
      if (action.targetId && action.targetId !== (target?.unitId ?? target?.playerId)) {
        return no('攻击目标由规则引擎决定。')
      }
      break
    }
    case 'SWAP': {
      if (state.teamBattle) {
        if (!('direction' in action) || (action.direction !== -1 && action.direction !== 1)) return no('请选择换位方向。')
        const pair = teamSwap(state, player, action.unitId, action.direction)
        if (!pair || !isLiving(pair.own) || isStunned(pair.own) || !canSwapUnits(pair.own, pair.adjacent)) {
          return no('此方向无法换位。')
        }
        break
      }
      if (action.lane !== 'left' && action.lane !== 'right') return no('请选择左路或右路随从。')
      const from = unitAt(player, action.lane)
      const to = unitAt(player, 'middle')
      if (!from || !to) return no('换位需要两个随从。')
      if (locksSwap(from) || locksSwap(to)) return no('护心铠：装备者无法换位。')
      if (!canSwapUnits(from, to)) return no('至少需要一个存活且未眩晕的随从。')
      break
    }
    case 'ENTER':
      if (!unit || !lanes.includes(action.lane)) return no('请选择随从和槽位。')
      if (unit.lane !== action.lane) return no('必须使用随从所在的槽位。')
      if (unit.status === 'ALIVE') return no('随从已经在场。')
      if (catalog.units[unit.definitionId].aura === 'morganaCiphers' && cipherLife(player, catalog) < 1) return no('需要手牌或场上有密文。')
      if (unit.status === 'DORMANT') {
        if (state.players[other(player.id)].image?.card.definitionId === 'capital-16') return no('进入壁垒禁止提前唤醒。')
        if (unit.sleep !== 1) return no('仅剩 1 层休眠时可提前唤醒。')
        if (catalog.units[unit.definitionId].aura === 'morganaCiphers' && !morganaCanWake(state, catalog, player.id, unit)) return no('唤醒后的生命必须大于 0。')
      }
      break
    case 'ACTIVE_SKILL': {
      const skill = isLiving(unit) && catalog.units[unit.definitionId].skills.active
      if (!skill || !unit) return no('没有可用主动技能。')
      if (isSilenced(unit)) return no('随从处于沉默。')
      if (skill.tradeUses && player.energy < 1 && !unit.marks?.count) return no('没有能量购买资产，也没有可售印记。')
      if (skill.requiresImage && !alliedPlayers(state, player.id).some(p => p.image)) return no('需要己方场上有影像。')
      if (player.deck.length < (skill.minDeckCards ?? 0)) return no('牌堆剩余的牌不足。')
      if (skill.effects[0]?.avalon === 'taliesin' && player.ciphers.length >= 4) return no('密文区已满。')
      if (skill.effects[0]?.avalon === 'merlin') {
        const enemy = state.players[other(player.id)]
        if (!enemy.hand.length && !enemy.deck.length) return no('敌方没有可查看的牌。')
      }
      if (skill.effects[0]?.wulin === 'kamiizumiAttack' && (unit.marks?.count ?? 0) < 3) return no('需要至少3枚印记。')
      if (skill.effects[0]?.wulin === 'bayardVolley' && !unit.marks?.count) return no('需要至少1枚印记。')
      if (skill.effects[0]?.wulin === 'smith' && !player.hand.some(card => catalog.cards[card.definitionId].pluginUpgrade)) return no('手牌中没有可强化的插件。')
      if (skill.useRequiresEnemy && !unitsOnHalf(state, opponentOf(state, player.id, unit.id)).some(isLiving)) return no('没有合法的敌方随从。')
      if (skill.attackBelowRound && !isAttackBelowRound(state, player, unit, catalog)) return no('攻击力须小于当前轮数。')
      if (skill.requiresDiscard && !player.discard.some(card => !isDerivedCard(card))) return no('弃牌堆为空。')
      if ((unit.skillUses?.turn ?? 0) >= (skill.perTurn ?? Infinity)) return no('本回合技能次数已用完。')
      if ((unit.skillUses?.game ?? 0) >= (skill.perGame ?? Infinity)) return no('本局技能次数已用完。')
      break
    }
    case 'ACTIVE_IMAGE':
      if (image?.id !== action.cardId || !activeImage) return no('这张影像无法主动释放。')
      if (player.image?.activeUse?.turn === state.turn && player.image.activeUse.count >= (activeImage.perTurn ?? Infinity)) return no('本回合影像使用次数已用完。')
      break
  }
  if (action.type !== 'END_TURN' && player.energy < cost) return no('能量不足。')
  return { ok: true, reason: '', cost, target, candidates }
}


export function canSwapUnits(from: Unit, to: Unit) {
  return !locksSwap(from) && !locksSwap(to) && (isLiving(from) && !isStunned(from) || isLiving(to) && !isStunned(to))
}

export function actionOptions(state: GameState, catalog?: Catalog): Action[] {
  if (state.eventsHalted) return []
  if (state.teamSurrender) {
    const playerId = teammateOf(state.teamSurrender.proposer)
    return [{ type: 'TEAM_SURRENDER', playerId, approve: true }, { type: 'TEAM_SURRENDER', playerId, approve: false }]
  }
  if (state.pendingTurnStart) return [{ type: 'BEGIN_TURN' }]
  if (state.pendingChoice) return visibleViewOptions(state.pendingChoice).map(option => ({ type: 'CHOOSE_OPTION', optionId: option.id }))
  if (state.opening) {
    const offers = state.opening.offers?.[state.opening.playerId]
    return offers ? offers.groups.flatMap((_, group): Action[] =>
      [{ type: 'REDRAW_OPENING', group }, { type: 'KEEP_OPENING', group }]) : [{ type: 'REDRAW_OPENING' }, { type: 'KEEP_OPENING' }]
  }
  const player = state.players[state.active]
  return [
    ...player.hand.map((card): Action => ({ type: 'PLAY_CARD', cardId: card.id })),
    ...(state.teamBattle ? player.hand.map((card): Action => ({ type: 'PASS_CARD', cardId: card.id })) : []),
    ...player.units.map((unit): Action => ({ type: 'ATTACK', unitId: unit.id })),
    ...[...player.units, ...(state.teamBattle ? [] : state.players[other(player.id)].units.filter(unit => catalog?.units[unit.definitionId].skills.active?.enemyMayActivate))]
      .map((unit): Action => ({ type: 'ACTIVE_SKILL', unitId: unit.id })),
    ...player.units.filter(unit => unit.status !== 'ALIVE')
      .map((unit): Action => ({ type: 'ENTER', unitId: unit.id, lane: unit.lane })),
    ...(state.teamBattle ? player.units.flatMap((unit): Action[] => [
      { type: 'SWAP', unitId: unit.id, direction: -1 }, { type: 'SWAP', unitId: unit.id, direction: 1 },
    ]) : [{ type: 'SWAP', lane: 'left' } as const, { type: 'SWAP', lane: 'right' } as const]),
    ...(player.image ? [{ type: 'ACTIVE_IMAGE', cardId: player.image.card.id } as const] : []),
    { type: 'END_TURN' },
  ]
}

