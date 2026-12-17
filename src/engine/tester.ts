import { migrateLegacyEventTree } from './legacyEventTypes'
import type { EventInput, PlayerId } from './events'
import { deckInsertion, deckOrder, handInsertion } from './effectRuntime'
import { restoreDeckKnowledge } from './deckKnowledge'
import { createMatch, event, resolve, type SettlementObserver } from './game'
import type { Catalog, GameState } from './model'
import type { DeckList } from './setup'

export const manualEventNames = {
  RECEIVE_DAMAGE: '受到伤害', DEAL_DAMAGE: '造成伤害', HEAL: '获得治疗',
  DRAW: '抽牌', HAND_INSERT: '置入手牌（从牌堆）', DISCARD: '弃牌', DISCARD_INSERT: '置入弃牌堆（从手牌）',
  DECK_INSERT: '置入牌堆（从手牌）', PLACE_IMAGE: '置影像于场上', PLACE_CIPHER: '置密文于场上',
  DECK_REORDER: '移至牌堆顶', DECK_SHUFFLE: '洗牌', CARD_DESTROY: '销毁游戏牌', CARD_REMOVE: '移出对局', ATTACK: '攻击', ENTER: '入场', DEATH: '阵亡',
  PLAYER_DEATH: '牌手阵亡（无来源）',
  REMOVE_SLEEP: '减少休眠', WAKE: '唤醒', REMOVE_STUN: '减少眩晕',
  IMAGE_DECAY: '影像耐久减少', IMAGE_DESTROY: '影像摧毁', TURN_START: '回合开始', TURN_END: '回合结束', ROLL_DICE: '投掷骰子',
} as const
export type ManualEventType = keyof typeof manualEventNames
type ManualEvent = { type: ManualEventType; playerId: PlayerId; targetId: string; amount: number }

export function testerSubjects(state: GameState, playerId: PlayerId, type: ManualEventType, catalog: Catalog) {
  const owner = state.players[playerId]
  if (type === 'HAND_INSERT' || type === 'DECK_REORDER') {
    return owner.deck.map(card => ({ id: card.id, name: catalog.cards[card.definitionId].name }))
  }
  if (['DISCARD', 'DISCARD_INSERT', 'DECK_INSERT', 'CARD_DESTROY', 'CARD_REMOVE', 'PLACE_IMAGE', 'PLACE_CIPHER'].includes(type)) {
    return owner.hand.flatMap(card => {
      const definition = catalog.cards[card.definitionId]
      if (type === 'PLACE_IMAGE' && definition.type !== 'image' || type === 'PLACE_CIPHER' && definition.type !== 'cipher') return []
      return [{ id: card.id, name: definition.name }]
    })
  }
  if (type === 'IMAGE_DECAY' || type === 'IMAGE_DESTROY') {
    const card = owner.image?.card
    return card ? [{ id: card.id, name: catalog.cards[card.definitionId].name }] : []
  }
  const units = owner.units.map(unit => ({ id: unit.id, name: catalog.units[unit.definitionId].name }))
  const player = { id: playerId, name: playerId === 'p1' ? '玩家一' : '玩家二' }
  if (type === 'RECEIVE_DAMAGE' || type === 'DEAL_DAMAGE' || type === 'HEAL') return [player, ...units]
  if (type === 'DRAW' || type === 'DECK_SHUFFLE' || type === 'TURN_START' || type === 'TURN_END' || type === 'ROLL_DICE' || type === 'PLAYER_DEATH') return [player]
  return units
}

export function runTesterEvent(state: GameState, catalog: Catalog, request: ManualEvent, observe?: SettlementObserver) {
  const { playerId, targetId, type, amount } = request
  if (state.pendingChoice) throw new Error('请先完成正在结算的查看。')
  if (!testerSubjects(state, playerId, type, catalog).some(item => item.id === targetId)) throw new Error('请选择有效目标。')
  const unit = state.players[playerId].units.find(unit => unit.id === targetId)
  let input: EventInput
  switch (type) {
    case 'RECEIVE_DAMAGE': case 'DEAL_DAMAGE': case 'HEAL':
      if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('数值必须是正整数。')
      input = event(type, playerId, playerId, [targetId], { amount, damageSource: 'SKILL_DAMAGE' })
      break
    case 'DISCARD': case 'DISCARD_INSERT': case 'CARD_DESTROY': case 'CARD_REMOVE': case 'PLACE_IMAGE': case 'PLACE_CIPHER': {
      const card = state.players[playerId].hand.find(item => item.id === targetId)!
      input = event(type, playerId, targetId, [targetId], { card, fromHand: true })
      break
    }
    case 'HAND_INSERT': {
      const card = state.players[playerId].deck.find(item => item.id === targetId)!
      input = handInsertion(playerId, playerId, card, { playerId, zone: 'deck' })
      break
    }
    case 'DECK_INSERT': {
      const card = state.players[playerId].hand.find(item => item.id === targetId)!
      input = deckInsertion(playerId, playerId, card, 'top', { playerId, zone: 'hand' })
      break
    }
    case 'DECK_REORDER': {
      const deck = state.players[playerId].deck
      input = deckOrder(playerId, playerId, [deck.find(card => card.id === targetId)!, ...deck.filter(card => card.id !== targetId)])
      break
    }
    case 'ENTER':
      input = event(type, playerId, targetId, [targetId], { action: { type, unitId: targetId, lane: unit!.lane } })
      break
    case 'DEATH':
      input = event(type, playerId, targetId, [targetId], { destroy: true })
      break
    case 'WAKE':
      input = event(type, playerId, targetId, [targetId], { forced: true })
      break
    default:
      input = event(type, playerId, targetId, [targetId])
  }
  const next = structuredClone(state)
  if (type === 'PLAYER_DEATH' && next.phase !== 'ended' && !next.eventsHalted) {
    next.players[playerId].health = Math.min(0, next.players[playerId].health)
  }
  resolve(next, catalog, [input], undefined, undefined, observe)
  return next
}

export function createTesterMatch(catalog: Catalog, deck: DeckList, seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('种子必须是 0 至 4294967295 的整数。')
  const state = createMatch(catalog, { p1: deck, p2: deck }, seed)
  const left = state.players.p1.units[0]
  resolve(state, catalog, [event('ENTER', 'p1', left.id, [left.id], {
    action: { type: 'ENTER', unitId: left.id, lane: left.lane },
  })])
  // The fixed demonstration starts with a damaged living unit.
  left.currentHealth = Math.min(left.currentHealth, 3)
  return state
}

export function exportTesterSnapshot(state: GameState) {
  return JSON.stringify({ version: 1, state }, null, 2)
}

export function importTesterSnapshot(text: string, catalog: Catalog): GameState {
  const snapshot = JSON.parse(text)
  const state = snapshot?.state as GameState | undefined
  const validCard = (card: { id?: string; definitionId?: string } | undefined) =>
    typeof card?.id === 'string' && typeof card.definitionId === 'string' && Object.hasOwn(catalog.cards, card.definitionId)
  if (snapshot?.version !== 1 || !state || typeof state.id !== 'string' ||
    (state.active !== 'p1' && state.active !== 'p2') || !Number.isInteger(state.turn) ||
    !Number.isInteger(state.randomState) || state.randomState < 0 || state.randomState > 0xffffffff ||
    !Array.isArray(state.history) || !Array.isArray(state.eventQueue) || !Array.isArray(state.eventTrace) ||
    !Array.isArray(state.eventStack) || !Array.isArray(state.turnEndEffects)) {
    throw new Error('无效或不兼容的测试快照。')
  }
  for (const id of ['p1', 'p2'] as const) {
    const player = state.players?.[id]
    if (player?.id !== id || !player.slots || !player.burden ||
      !Array.isArray(player.units) || player.units.length !== 3 ||
      player.units.some(unit => !unit || !Object.hasOwn(catalog.units, unit.definitionId)) ||
      ![player.hand, player.deck, player.discard, player.ciphers, player.destroyed].every(
        cards => Array.isArray(cards) && cards.every(validCard)) ||
      (player.image && !validCard(player.image.card))) {
      throw new Error('快照包含未知牌手、牌区或卡牌。')
    }
    restoreDeckKnowledge(player, catalog)
  }
  if (state.removedCards === undefined) state.removedCards = []
  if (!Array.isArray(state.removedCards) || state.removedCards.some(entry => !entry || !validCard(entry.card) ||
    (entry.owner !== undefined && entry.owner !== 'p1' && entry.owner !== 'p2'))) {
    throw new Error('快照中的移出对局区无效。')
  }
  migrateLegacyEventTree(state.history)
  migrateLegacyEventTree(state.eventQueue)
  const records = [...state.history, ...state.eventQueue]
  const byId = new Map(records.map(record => [record?.id, record]))
  if (byId.size !== records.length || records.some(record => !Number.isSafeInteger(record?.id) ||
    !Array.isArray(record.targets) || !record.payload || !record.context || record.id !== record.sequence ||
    (record.parentId !== null && (!byId.has(record.parentId) || record.parentId >= record.id))) ||
    state.eventStack.some((id, index) => byId.get(id)?.status !== 'paused' ||
      byId.get(id)?.parentId !== (index ? state.eventStack[index - 1] : null)) ||
    (state.eventStack.length && state.pendingChoice?.eventId !== state.eventStack.at(-1))) {
    throw new Error('快照事件栈无效。')
  }
  return state
}
