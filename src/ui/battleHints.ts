import { currentLanguage, t } from './language'
import { displayCardName } from './cardLanguage'
import type { PlayerId } from '../engine/events'
import type { AiAdvice } from '../engine/ai'
import { attackTargets } from '../engine/actions'
import { laneName, other, type Action, type Catalog, type GameState } from '../engine/model'
import { declineCipherOption, visibleViewOptions } from '../engine/view'

export const hintsKey = 'dimension-summon.battle-hints'
export function readHints() {
  try { return localStorage.getItem(hintsKey) === 'true' }
  catch { return false }
}

export function describeHint(action: Action, state: GameState, seat: PlayerId, catalog: Catalog): string {
  const own = state.players[seat]
  const enemy = state.players[other(seat)]
  const unitName = (id: string) => {
    const unit = own.units.find(unit => unit.id === id) ?? enemy.units.find(unit => unit.id === id)
    if (!unit) return t('随从')
    if (enemy.units.includes(unit) && unit.status === 'NOT_DEPLOYED') return t('敌方未入场随从')
    return displayCardName(catalog.units[unit.definitionId].name, unit.definitionId)
  }
  switch (action.type) {
    case 'END_TURN': return (own.extraTurns ?? 0) > 0 ? t('进入额外回合') : t('结束回合')
    case 'KEEP_OPENING': return action.group === undefined ? t('保留起手牌') : t('选取第 {number} 组', { number: action.group + 1 })
    case 'REDRAW_OPENING': return action.group === undefined ? t('重抽起手牌') : t('替换第 {number} 组', { number: action.group + 1 })
    case 'ATTACK': {
      const attacker = own.units.find(unit => unit.id === action.unitId)
      const targets = attacker ? attackTargets(state, seat, attacker, catalog) : []
      const aim = targets.length > 1 ? ' → ' + t('受玄惑影响') : targets[0]?.unitId ? ' → ' + unitName(targets[0].unitId) :
        targets.length ? ' → ' + t('敌方牌手') : ''
      return t('{minion}攻击', { minion: unitName(action.unitId) }) + aim
    }
    case 'ENTER': return t(own.units.find(unit => unit.id === action.unitId)?.status === 'DORMANT'
      ? '{minion}提前唤醒' : '{minion}入场', { minion: unitName(action.unitId) })
    case 'SWAP': return action.lane ? t('{side}路随从与中路换位', { side: t(laneName[action.lane]) }) : t('换位')
    case 'ACTIVE_SKILL': return t('发动{minion}的技能', { minion: unitName(action.unitId) })
    case 'ACTIVE_IMAGE': return own.image ? t('发动影像「{card}」', { card: displayCardName(catalog.cards[own.image.card.definitionId].name, own.image.card.definitionId) }) : t('发动影像')
    case 'PLAY_CARD': {
      const card = own.hand.find(card => card.id === action.cardId)
      const target = action.targetId === own.id ? t('己方牌手') : action.targetId === enemy.id ? t('敌方牌手')
        : action.targetId ? unitName(action.targetId) : undefined
      return (card ? t('使用「{card}」', { card: displayCardName(catalog.cards[card.definitionId].name, card.definitionId) }) : t('出牌')) + (target ? ' → ' + target : '')
    }
    case 'CHOOSE_OPTION': {
      const choice = state.pendingChoice
      if (!choice) return t('选择')
      const option = visibleViewOptions(choice).find(option => option.id === action.optionId)
      if (!option) return t('选择')
      if (option.kind === 'text') return displayCardName(t(option.label))
      const name = option.kind === 'unit' ? catalog.units[option.definitionId].name : catalog.cards[option.card.definitionId].name
      return t(choice.mode === 'cipher' ? '发动「{card}」' : '选择「{card}」', { card: displayCardName(name) })
    }
    default: return t('继续结算')
  }
}

export type Hint = { action: Action; label: string; reason: string; detail: string }

export function explainHint(advice: AiAdvice, state: GameState, seat: PlayerId, catalog: Catalog): Hint {
  const { action, cost, effect, reason, uncertain } = advice
  const own = state.players[seat]
  const enemy = state.players[other(seat)]
  const label = describeHint(action, state, seat, catalog)
  const outcomes: string[] = []
  if (effect) {
    if (effect.ownHealth > 0) outcomes.push(t('己方牌手预计恢复 {amount} 点生命', { amount: effect.ownHealth }))
    if (effect.enemyHealth < 0) outcomes.push(t('敌方牌手预计少 {amount} 点生命', { amount: -effect.enemyHealth }))
    if (effect.enemyUnits < 0) outcomes.push(t('敌方预计少 {amount} 名存活随从', { amount: -effect.enemyUnits }))
    else if (effect.enemyUnitHealth < 0) outcomes.push(t('敌方在场随从总生命预计减少 {amount} 点', { amount: -effect.enemyUnitHealth }))
    if (effect.ownUnits > 0) outcomes.push(t('己方预计多 {amount} 名存活随从', { amount: effect.ownUnits }))
    if (effect.markSkills > 0) outcomes.push(t('推进己方随从的印记技能'))
    else if (effect.marks > 0) outcomes.push(t('己方预计增加 {amount} 枚印记', { amount: effect.marks }))
    if (effect.images > 0) outcomes.push(t('把影像留在场上持续发挥作用'))
    if (effect.ciphers > 0) outcomes.push(t('提前布置密文，等到回合外再找机会发动'))
    if (effect.hand > 0) outcomes.push(t('手牌预计增加 {amount} 张', { amount: effect.hand }))
    if (effect.energy > 0) outcomes.push(t('能量预计净增加 {amount} 点', { amount: effect.energy }))
    if (effect.ownHealth < 0) outcomes.push(t('代价是己方牌手预计少 {amount} 点生命', { amount: -effect.ownHealth }))
    if (effect.ownUnits < 0) outcomes.push(t('己方预计也会失去 {amount} 名存活随从', { amount: -effect.ownUnits }))
    else if (effect.ownUnitHealth < 0) outcomes.push(t('己方在场随从总生命预计减少 {amount} 点', { amount: -effect.ownUnitHealth }))
  }
  const card = action.type === 'PLAY_CARD' ? own.hand.find(card => card.id === action.cardId) : undefined
  const fallback = () => {
    switch (action.type) {
      case 'KEEP_OPENING': return t('我会保留这手牌，先用手上的资源展开')
      case 'REDRAW_OPENING': return t('这手牌的开局选择比较弱，可以整手重抽找更合适的牌')
      case 'END_TURN': return reason === 'only-action' ? t('目前没有其他合法行动，可以把回合交给对手') :
        t('我暂时没看到值得消耗更多资源的行动，可以先结束回合')
      case 'ENTER': {
        const unit = own.units.find(unit => unit.id === action.unitId)
        return unit?.status === 'DORMANT' ? t('它只剩 1 层休眠，现在就可以提前唤醒') :
          t('先让{lane}路有存活随从，接住对位攻击，并为下回合出手做准备', { lane: t(laneName[action.lane]) })
      }
      case 'ATTACK': return t('用已经能行动的随从施压，出手前也要留意对位反伤')
      case 'SWAP': return action.lane ? t('换位能改变中路和{lane}路的对位，重新分配两路的压力', { lane: t(laneName[action.lane]) }) : t('换位')
      case 'PLAY_CARD': return uncertain ? t('可以先用这张牌，等抽牌、随机或查看结果出来再决定下一步') :
        card && catalog.cards[card.definitionId]?.type === 'cipher' ? t('先布置这张密文，等回合外满足条件再考虑发动') : t('我会先用这张牌处理眼前的场面')
      case 'ACTIVE_SKILL': return t('这项主动技能现在可用，可以先用它改变场面')
      case 'ACTIVE_IMAGE': return t('可以先利用已经布置好的影像发挥效果')
      case 'CHOOSE_OPTION': return action.optionId === declineCipherOption ? t('我会先保留密文，等之后再满足触发条件时使用') :
        state.pendingChoice?.mode === 'cipher' ? t('现在满足发动条件，可以用这张密文处理正在发生的事') : t('先选这一项，再根据显示的结算结果安排下一步')
      default: return t('先让当前效果结算')
    }
  }
  const tactical = reason === 'lethal' ? t('按现在能看到的场面，这一步有机会直接取胜')
    : reason === 'lethal-line' ? t('按公开场面，我看到了从这一步开始、本回合内取胜的路线')
      : reason === 'survival' ? t('直接交回合有被斩杀的风险，我会先用这一步找活路')
        : reason === 'unknown-choice' ? t('答案还没公开，我也只能猜一项') : undefined
  const mechanics = action.type === 'KEEP_OPENING' || action.type === 'REDRAW_OPENING' ?
    t('可以查看每张牌的说明。把对手打倒就能赢，需要抽牌时牌堆见底也会落败。')
    : action.type === 'ENTER' && own.units.find(unit => unit.id === action.unitId)?.status === 'NOT_DEPLOYED' ?
      t('刚入场的随从本回合不能普通攻击。可以点击随从打开操作菜单，也可以向上拖过半场。')
      : action.type === 'PLAY_CARD' ? t('可以点击选牌后按提示出牌，也可以把牌拖出手牌区；有指定目标时，在合法目标上松手。')
        : action.type === 'END_TURN' && (own.deck.length <= 3 || enemy.deck.length <= 3) ?
          t('牌堆见底时要算抽牌时机。需要抽牌却无牌可抽的牌手会落败。') : undefined
  const detail = [tactical ? outcomes.join(t('、')) : outcomes.slice(1).join(t('、')),
    !state.opening && action.type !== 'CHOOSE_OPTION' && action.type !== 'END_TURN' ?
      t(cost === 0 ? '当前能量 {energy} 点，发动这一步不消耗能量' : '当前能量 {energy} 点，发动这一步要花 {cost} 点', { energy: own.energy, cost }) : '',
    mechanics, uncertain ? t('这一步涉及抽牌或随机结果，等结果出来我会重新分析。') : '',
    tactical && reason !== 'unknown-choice' ? t('未公开的牌与后续触发可能改变结果。') : '',
  ].filter(Boolean).map(line => /[。！？.!?]$/.test(line!) ? line : line + t('。')).join(currentLanguage() === 'en' ? ' ' : '')
  return { action, label, reason: (tactical ?? outcomes[0] ?? fallback()) + t('。'), detail }
}
