import type { EventType, GameEvent, PlayerId } from '../engine/events'
import { laneName, livingUnitsByDefinition, type Card, type Catalog, type Effect, type GameState, type Unit } from '../engine/model'
import type { PendingView } from '../engine/view'
import { seatNames, type PlayerNames } from './playerSkins'

export const isConcealedUnit = (unit: Unit | undefined, enemy: boolean) =>
  enemy && unit?.status === 'NOT_DEPLOYED'

const eventNames: Partial<Record<EventType, string>> = {
  PLAY_CARD: '使用游戏牌', ATTACK: '发动攻击', SWAP: '换位', RECEIVE_DAMAGE: '受到伤害',
  DEAL_DAMAGE: '造成伤害', HEAL: '获得治疗', DEATH: '随从阵亡', PLAYER_DEATH: '牌手濒死',
  DRAW: '抽牌', DISCARD: '弃置', CARD_DESTROY: '销毁', SPEND_ENERGY: '消耗能量',
  TURN_START: '回合开始', TURN_END: '回合结束', IMAGE_DECAY: '影像耐久减少',
}
export function cipherPrompt(state: GameState, view: PendingView, catalog: Catalog, seats: PlayerNames = seatNames) {
  if (view.mode !== 'cipher') return
  const cipher = state.history.find(event => event.id === view.eventId)
  const observed = cipher && state.history.find(event => event.id === cipher.payload.observedEventId)
  if (!cipher || !observed) return

  function cardName(card: Card, owner: PlayerId, concealed = false) {
    const definition = catalog.cards[card.definitionId]
    return concealed && owner !== view.owner && definition?.type === 'cipher'
      ? '一张未公开的密文' : definition ? '「' + definition.name + '」' : '一张游戏牌'
  }

  function eventCard(event: GameEvent) {
    const player = state.players[event.playerId]
    const candidates = [event.context.card, event.payload.card, event.payload.releasedCard] as (Card | undefined)[]
    return candidates.find(card => card?.id === event.sourceId) ??
      player.hand.find(card => card.id === event.sourceId) ??
      (player.image?.card.id === event.sourceId ? player.image.card : undefined)
  }

  function entity(id: string) {
    if (id === 'p1' || id === 'p2') return seats[id]
    for (const [owner, player] of Object.entries(state.players)) {
      const unit = player.units.find(unit => unit.id === id)
      if (unit) return isConcealedUnit(unit, owner !== view.owner)
        ? laneName[unit.lane] + '路未公开随从' : catalog.units[unit.definitionId].name
      if (player.image?.card.id === id) return cardName(player.image.card, player.id)
    }
    return
  }

  let playedEvent = observed
  let used = eventCard(observed)
  if (!used && observed.payload.damageSource === 'CARD_DAMAGE') {
    for (let id = observed.parentId; id !== null;) {
      const parent = state.history.find(event => event.id === id)
      if (!parent) break
      if (parent.type === 'PLAY_CARD' || parent.type === 'CARD_EFFECT') {
        used = eventCard(parent)
        if (used) {
          playedEvent = parent
          break
        }
      }
      id = parent.parentId
    }
  }
  const card = used && cardName(used, playedEvent.playerId, playedEvent.type === 'PLAY_CARD' || playedEvent.type === 'SPEND_ENERGY')
  const source = card ?? entity(observed.sourceId) ?? seats[observed.playerId]
  const subjects = observed.targets.flatMap(id => entity(id) ?? [])
  const action = eventNames[observed.type] ?? '当前事件'
  const cause = observed.type === 'PLAY_CARD' && card ? seats[observed.playerId] + '使用' + card
    : observed.type === 'SPEND_ENERGY' && card ? seats[observed.playerId] + '为' + card + '支付能量'
      : action + '（来源：' + source + '）'
  const defaultTarget = [...new Set(subjects)].join('、') || card || source
  const observedPlayer = observed.playerId
  function effectTarget(effects?: readonly Effect[]) {
    if (card && effects?.some(effect => effect.handler === 'copyPlayedCard' || effect.gods === 'baptism' || effect.gods === 'divineAid')) return card
    const guardDefinitions = effects?.find(effect => effect.handler === 'sacrificeGuard')?.definitions
    const guards = guardDefinitions ? livingUnitsByDefinition(state, view.owner, guardDefinitions) : []
    if (guards.length) return guards.map(unit =>
      (guards.length > 1 ? laneName[unit.lane] + '路' : '') + catalog.units[unit.definitionId].name).join('、')
    return effects?.some(effect => effect.capital === 'bubble') ? seats[observedPlayer] : defaultTarget
  }
  const entries = view.options.filter(option => option.kind === 'card').map(option =>
    [option.id, effectTarget(option.effects ?? cipher.payload.effects as readonly Effect[] | undefined)] as const)
  const target = [...new Set(entries.map(([, target]) => target))].join('、') || defaultTarget
  return { cause, target, ...(entries.length > 1 && { targetsByOption: Object.fromEntries(entries) }) }
}
