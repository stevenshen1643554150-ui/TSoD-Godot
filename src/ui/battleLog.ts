import type { CardActivation, EventType, GameEvent, LogCard, PlayerId } from '../engine/events'
import { sameSide } from '../engine/teamBattle'
import type { CardSource } from '../engine/effectRuntime'
import { displayPlayerText, seatNames, type PlayerNames } from './playerSkins'
import { laneName, matchRoundLimit, matchTurnLimit, type Card, type Catalog, type GameState } from '../engine/model'
import { skillSubject, type SkillSubject } from '../engine/skillOutcome'
import { currentLanguage, t } from './language'

export const logGroups = {
  turns: '回合与胜负', dice: '骰子与概率', battle: '攻击、伤害与治疗', field: '随从与状态',
  cards: '手牌与牌堆', support: '影像与密文', skills: '随从技能', costs: '能量与费用', effects: '通用效果与选择',
} as const
type Group = keyof typeof logGroups
export type LogKind = EventType | 'IMAGE_ACTIVATE'
export type LogTurnTint = 'blue' | 'red' | 'blue-light' | 'red-light' | 'blue-deep' | 'red-deep'

export function logTurnOwners(history: readonly GameEvent[], active: PlayerId) {
  const boundary = (event: GameEvent) =>
    event.turnOwner ?? (event.type === 'TURN_START' || event.type === 'TURN_END' ? event.playerId : undefined)
  const first = history.find(event => boundary(event) !== undefined)
  let owner = (first && boundary(first)) ?? active
  const owners = new Map<number, PlayerId>()
  for (const event of history) {
    owner = boundary(event) ?? owner
    owners.set(event.id, owner)
  }
  return owners
}

export function logTurnTint(state: Pick<GameState, 'teamBattle'>, viewer: PlayerId, owner: PlayerId): LogTurnTint {
  const side = sameSide(state, viewer, owner) ? 'blue' : 'red'
  if (!state.teamBattle) return side
  return owner === 'p1' || owner === 'p2' ? `${side}-light` : `${side}-deep`
}
export const logEvents = {
  TURN_START: ['回合开始', 'turns'], TURN_END: ['回合结束', 'turns'], PLAYER_DEATH: ['牌手死亡', 'turns'], MATCH_RESULT: ['胜负判定', 'turns'],
  ROLL_DICE: ['投掷骰子', 'dice'],
  SYSTEM_ROLL_DICE: ['系统投掷骰子', 'dice'], SWAP_CONTROL: ['双方交换牌手控制权', 'turns'],
  ATTACK: ['攻击', 'battle'], DEAL_DAMAGE: ['造成伤害', 'battle'], RECEIVE_DAMAGE: ['受到伤害', 'battle'],
  DAMAGE_GUARD: ['伤害防护', 'battle'], HEAL: ['治疗', 'battle'], LOSE_HEALTH: ['失去生命', 'battle'], SET_LOST_HEALTH: ['设定已损失生命', 'battle'],
  ENTER: ['随从入场', 'field'], LEAVE: ['随从退场', 'field'], DEATH: ['随从阵亡', 'field'],
  REPLACE_UNIT: ['替换随从', 'field'], SWAP: ['随从换位', 'field'], HEALTH_AURA: ['生命光环更新', 'field'],
  WAKE: ['唤醒随从', 'field'], REMOVE_SLEEP: ['减少休眠', 'field'], ADD_SLEEP: ['增加休眠', 'field'],
  ADD_STUN: ['增加眩晕', 'field'], REMOVE_STUN: ['减少眩晕', 'field'],
  DRAW: ['抽牌', 'cards'], HAND_INSERT: ['置入手牌', 'cards'], DECK_INSERT: ['置入牌堆', 'cards'],
  DISCARD_INSERT: ['置入弃牌堆', 'cards'], CARD_STAGE: ['移入结算区', 'cards'], DECK_REORDER: ['调整牌堆顺序', 'cards'],
  DECK_SHUFFLE: ['洗牌', 'cards'], TRANSFORM_CARD: ['变形', 'cards'],
  DISCARD: ['弃置', 'cards'], CARD_DESTROY: ['销毁游戏牌', 'cards'], CARD_REMOVE: ['移出对局', 'cards'],
  PLAY_CARD: ['使用游戏牌', 'cards'],
  CIPHER_WINDOW: ['密文询问', 'support'], CIPHER_TRIGGER: ['密文触发', 'support'], PLACE_CIPHER: ['置密文于场上', 'support'],
  CIPHER_DESTROY: ['摧毁密文', 'support'], PLACE_IMAGE: ['置影像于场上', 'support'],
  IMAGE_ACTIVATE: ['影像发动', 'support'], IMAGE_DECAY: ['影像耐久变化', 'support'], IMAGE_DESTROY: ['摧毁影像', 'support'],
  PLACE_PLUGIN: ['装备插件', 'support'], PLUGIN_DECAY: ['插件耐久变化', 'support'],
  PLUGIN_DESTROY: ['摧毁插件', 'support'], PLUGIN_TRANSFER: ['转移插件', 'support'],
  SKILL_EFFECT: ['随从技能', 'skills'], SKILL_RECORD: ['技能次数调整', 'skills'],
  SPEND_ENERGY: ['支付能量与处理负担', 'costs'],
  CARD_EFFECT: ['卡牌效果', 'effects'],
  PLAYER_SKIN_CHANGE: ['牌手皮肤替换', 'field'],
  BATTLEFIELD_REWIND: ['回溯战场', 'field'],
} as const satisfies Record<LogKind, readonly [string, Group]>

export const logKindList = (Object.keys(logEvents) as LogKind[]).filter(kind => kind !== 'CIPHER_WINDOW')
export const normalizeHiddenLogTypes = (types: unknown): LogKind[] =>
  Array.isArray(types) ? logKindList.filter(type => types.includes(type)) : []
export const defaultHiddenLogTypes = normalizeHiddenLogTypes([
  'TURN_END', 'PLAYER_DEATH', 'MATCH_RESULT', 'SWAP_CONTROL',
  'DEAL_DAMAGE', 'DAMAGE_GUARD', 'LOSE_HEALTH', 'SET_LOST_HEALTH',
  'HEALTH_AURA', 'REMOVE_SLEEP', 'ADD_SLEEP', 'ADD_STUN', 'REMOVE_STUN', 'PLAYER_SKIN_CHANGE',
  'HAND_INSERT', 'DECK_INSERT', 'DISCARD_INSERT', 'CARD_STAGE', 'DECK_REORDER', 'DECK_SHUFFLE',
  'IMAGE_DECAY', 'PLUGIN_DECAY', 'PLUGIN_TRANSFER', 'SKILL_RECORD', 'SPEND_ENERGY',
])
const storageKey = 'dimension-summon.hidden-log-types'
export function readHiddenLogTypes(): LogKind[] {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    return Array.isArray(stored) ? normalizeHiddenLogTypes(stored) : defaultHiddenLogTypes
  } catch { return defaultHiddenLogTypes }
}
export const saveHiddenLogTypes = (types: LogKind[]) => localStorage.setItem(storageKey, JSON.stringify(types))

export function hasLogOutcome(event: Readonly<GameEvent>) {
  return !!event.message || event.context.logInspection === true || event.status === 'resolved' || event.status === 'skipped'
}

export function isOpeningHandLog(event: Readonly<GameEvent>) {
  return (event.type === 'DRAW' || event.type === 'HAND_INSERT') &&
    (event.payload.reason === 'opening' || event.payload.openingHand === true)
}

export function openingHandLogIds(history: readonly GameEvent[]) {
  const ids = new Set<number>()
  // History is in execution order. Older recordings lack opening metadata, and child event IDs can exceed TURN_START's ID.
  if (history[0]?.id !== 1) return ids
  for (const event of history) {
    if (event.type === 'TURN_START') break
    if (event.type === 'DRAW' || event.type === 'HAND_INSERT') ids.add(event.id)
  }
  return ids
}

export function isBattleLogRow(event: Readonly<GameEvent>, openingIds?: ReadonlySet<number>) {
  if (openingIds?.has(event.id) || isOpeningHandLog(event)) return false
  if (event.rewound || event.type === 'DEAL_DAMAGE') return false
  if (event.type === 'RECEIVE_DAMAGE') return (event.damageOutcome?.lifeLost ?? event.settledValue ?? 0) > 0
  return true
}

const cardObjectEvents: ReadonlySet<LogKind> = new Set([
  'DRAW', 'HAND_INSERT', 'DECK_INSERT', 'DISCARD', 'DISCARD_INSERT', 'CARD_STAGE', 'CARD_REMOVE', 'CARD_DESTROY', 'TRANSFORM_CARD',
  'PLACE_IMAGE', 'IMAGE_DECAY', 'IMAGE_DESTROY', 'PLACE_CIPHER', 'CIPHER_DESTROY', 'CIPHER_TRIGGER',
  'PLACE_PLUGIN', 'PLUGIN_DECAY', 'PLUGIN_DESTROY', 'PLUGIN_TRANSFER', 'PLAY_CARD', 'IMAGE_ACTIVATE',
])

export function hasCardLogObject(event: Readonly<GameEvent>, kind: LogKind) {
  return cardObjectEvents.has(kind) || event.type === 'CARD_EFFECT' &&
    (!!event.logCard || !!event.payload.viewedCard || !!event.payload.releasedCard ||
      !!event.payload.drawnCard || !!event.payload.discardedCard || event.context.logHiddenCardObject === true)
}

export function logObjectCardOf(event: Readonly<GameEvent>, viewer: PlayerId | undefined, catalog: Catalog, reveal = false) {
  if (!cardObjectEvents.has(event.type) || event.type === 'PLAY_CARD' || event.type === 'CIPHER_TRIGGER') return
  const { payload, context, result } = event
  if (typeof context.logVisibleCardObject === 'string') {
    return reveal || context.logCardObjectAudience === 'public' || !!viewer && context.logCardObjectAudience === viewer
      ? catalog.cards[context.logVisibleCardObject] : undefined
  }
  if (event.status === 'skipped' && !result || !hasLogOutcome(event)) return
  const from = payload.from as CardSource | undefined
  const own = viewer === event.playerId
  const publicSource = from?.zone === 'discard' || from?.zone === 'removed' || from?.zone === 'image'
  const card = (context.destroyedImage ?? context.destroyedCipher ?? context.destroyedPlugin ?? context.card ?? payload.card) as Card | undefined
  const definitionId = event.type === 'TRANSFORM_CARD' ? result?.before :
    result?.originalDefinitionId ?? context.logObjectCard ?? card?.definitionId
  if (typeof definitionId !== 'string' || !Object.hasOwn(catalog.cards, definitionId)) return
  const definition = catalog.cards[definitionId]
  switch (event.type) {
    case 'DRAW': case 'PLACE_CIPHER': case 'CIPHER_DESTROY':
      return own || reveal ? definition : undefined
    case 'HAND_INSERT':
      return own || reveal || publicSource || !!viewer && from?.zone === 'hand' && from.playerId === viewer ? definition : undefined
    case 'DECK_INSERT':
      return reveal || payload.revealInsertion || from?.zone === 'discard' || from?.zone === 'removed' ||
        viewer === (payload.knownTo ?? from?.playerId ?? event.playerId) ? definition : undefined
    case 'TRANSFORM_CARD':
      return reveal || payload.image || own && !payload.fromDeck ? definition : undefined
    case 'CARD_STAGE':
      return reveal || payload.fromCipher || payload.fromHand && definition.type !== 'cipher' ||
        own && !payload.fromDeck ? definition : undefined
    case 'CARD_DESTROY':
      return definition.type !== 'cipher' || own || reveal || publicSource ? definition : undefined
    default:
      return definition
  }
}

export function isLogInspection(event: Readonly<GameEvent>) {
  return event.context.logInspection === true || event.type === 'CARD_EFFECT' &&
    (!!event.payload.viewedCard || event.logCard?.action === 'inspect')
}

export function logPilePlacement(event: Readonly<GameEvent>): 'top' | 'bottom' | undefined {
  if (event.status === 'skipped') return
  const destination = event.type === 'DECK_INSERT' ? 'deck' : event.type === 'DISCARD_INSERT' ? 'discard' : undefined
  if (!destination || event.result?.destination && event.result.destination !== destination) return
  const placement = event.payload.placement
  if (placement === 'top' || placement === 'bottom') return placement
  if (placement === undefined && destination === 'discard' && (event.result?.destination === 'discard' || event.message)) return 'top'
}

export function createLogTokenizer(titles: Iterable<string>) {
  const references = [...titles].filter(Boolean).sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const tokens = new RegExp('(' + [seatNames.p1, seatNames.p2, ...references].join('|') + ')')
  return (text: string, names: PlayerNames) => text.split(tokens).map((value, index) => {
    if (index % 2 === 0) return { text: value }
    if (value === seatNames.p1) return { text: names.p1 }
    if (value === seatNames.p2) return { text: names.p2 }
    return { text: value, reference: value }
  })
}

export const isHiddenLogSubject = (subject: SkillSubject, viewer?: PlayerId, reveal = false) =>
  !reveal && !!subject.concealed && subject.owner !== viewer

export function logCardOf(event: Readonly<GameEvent>, viewer: PlayerId | undefined, catalog: Catalog, reveal = false): LogCard | undefined {
  const { payload, context } = event
  if (event.type === 'PLAY_CARD') {
    const card = (context.card ?? payload.card) as Card | undefined
    const detail = event.logCard ?? (card && { definitionId: card.definitionId, action: 'play' as const })
    const type = detail && catalog.cards[detail.definitionId]?.type || event.result?.cardType
    return type === 'cipher' && !reveal && event.playerId !== viewer ? undefined : detail
  }
  if (!event.message && event.status !== 'resolved') return
  if (event.logCard) {
    const hiddenRelease = event.type === 'CARD_EFFECT' && (event.logCard.action === 'inspect' || !!payload.viewedCard ||
      catalog.cards[event.logCard.definitionId]?.type === 'cipher')
    return hiddenRelease && !reveal && event.playerId !== viewer ? undefined : event.logCard
  }
  if (event.type !== 'CARD_EFFECT') return
  const activation = (context.cardActivation ?? payload.cardActivation) as CardActivation | undefined
  if (activation?.publicReveal) return { definitionId: activation.card.definitionId, action: 'release' }
  const card = (payload.releasedCard ?? payload.drawnCard ?? payload.discardedCard ?? payload.viewedCard) as Card | undefined
  if (!card || (!reveal && event.playerId !== viewer && (catalog.cards[card.definitionId]?.type === 'cipher' || payload.viewedCard))) return
  return { definitionId: card.definitionId, action: payload.drawnCard ? 'draw' : payload.discardedCard ? 'discard'
    : payload.viewedCard ? 'inspect' : 'release' }
}

export function logUnitOf(event: GameEvent, state: GameState, viewer?: PlayerId, reveal = false) {
  if (event.type !== 'ATTACK' && event.type !== 'SKILL_EFFECT') return
  const subject = event.logSource ?? event.skillLog?.source ?? skillSubject(state, event.sourceId)
  return subject && !isHiddenLogSubject(subject, viewer, reveal) ? subject.definitionId : undefined
}

function subjectName(subject: SkillSubject, names: PlayerNames, catalog: Catalog, viewer?: PlayerId, reveal = false) {
  const player = names[subject.owner]
  if (isHiddenLogSubject(subject, viewer, reveal)) return t('{player}的{lane}未公开随从', { player, lane: subject.lane ? t(laneName[subject.lane] + '路') : '' })
  if (!subject.definitionId) return player
  return t('{player}的{minion}', { player, minion: catalog.units[subject.definitionId]?.name ?? t('随从') })
}

export function describeLogEvent(event: Readonly<GameEvent>, viewer: PlayerId | undefined,
  names: PlayerNames = seatNames, catalog?: Catalog, reveal = false): { kind: LogKind; text: string } | undefined {
  if (event.type === 'CIPHER_WINDOW') return
  if (!hasLogOutcome(event) && !event.skillLog) return
  // An opponent declining a face-down cipher is a private decision.
  if (event.type === 'CIPHER_TRIGGER' && !event.message && event.playerId !== viewer) return
  const imageActivation = event.type === 'CARD_EFFECT' && (event.payload.imageTrigger ||
    (event.payload.action as { type?: string } | undefined)?.type === 'ACTIVE_IMAGE' || Array.isArray(event.result?.guardianRaisedFaces))
  const kind = imageActivation ? 'IMAGE_ACTIVATE' : event.type
  const player = names[event.playerId]
  const label = t(logEvents[kind]?.[0] ?? '规则事件')
  if (event.type === 'SYSTEM_ROLL_DICE' && typeof event.result?.points === 'number')
    return { kind, text: t('系统掷出 {count} 点', { count: event.result.points }) }
  if (event.context.logInspection === true && !event.message && !event.skillLog)
    return { kind, text: player + ' · ' + t('查看') }
  if (event.type === 'SWAP_CONTROL' || event.type === 'BATTLEFIELD_REWIND') return { kind, text: label }
  if (event.type === 'MATCH_RESULT' && event.result?.turnLimit === 'rounds')
    return { kind, text: t('已完成 {count} 轮，对局平局', { count: matchRoundLimit }) }
  if (event.type === 'MATCH_RESULT' && event.result?.turnLimit === 'turns')
    return { kind, text: t('已完成 {count} 个牌手回合，对局平局', { count: matchTurnLimit }) }
  if (event.type === 'PLAY_CARD' && !reveal && viewer !== event.playerId && event.result?.cardType === 'cipher') {
    return { kind, text: t(event.context.replacedPlay || event.status === 'skipped' ? '{player}的密文使用未生效' : '{player}使用了一张密文', { player }) }
  }
  if (catalog && viewer !== event.playerId && !reveal &&
      (event.type === 'CIPHER_DESTROY' || event.type === 'CARD_DESTROY' && (event.payload.card as Card | undefined)?.definitionId) &&
      !logObjectCardOf(event, viewer, catalog, reveal)) return { kind, text: player + ' · ' + label }
  const card = catalog && logCardOf(event, viewer, catalog, reveal)
  if (kind === 'IMAGE_ACTIVATE' && event.message && currentLanguage() === 'zh-CN') {
    return { kind, text: displayPlayerText(event.message, names) }
  }
  if (catalog && card && catalog.cards[card.definitionId]) {
    const titles = { play: '使用「{card}」', release: '释放「{card}」', draw: '抽到后释放「{card}」',
      discard: '弃置后释放「{card}」', inspect: '查看后释放「{card}」' } as const
    const targets = (event.logSubjects ?? []).map(subject => subjectName(subject, names, catalog, viewer, reveal))
    const failed = event.status === 'skipped' || event.context.replacedPlay || event.context.invalidTarget || event.context.avalonNullified
    const title = kind === 'IMAGE_ACTIVATE' ? '影像发动「{card}」' : kind === 'CIPHER_TRIGGER' ? '密文发动「{card}」' : titles[card.action]
    return { kind, text: t(title, { card: catalog.cards[card.definitionId].name }) +
      (targets.length ? ' · ' + t('目标') + ' ' + targets.join(t('、')) : '') + (failed ? t('未执行') : '') }
  }
  if (event.type === 'CARD_EFFECT' && !reveal && event.playerId !== viewer &&
      (event.payload.viewedCard || event.payload.releasedCard && catalog?.cards[(event.payload.releasedCard as Card).definitionId]?.type === 'cipher')) {
    return { kind, text: player + ' · ' + label }
  }
  if (catalog && event.skillLog) {
    const { source, targets, changes, eventTypes } = event.skillLog
    const nameOf = (subject: SkillSubject) => subjectName(subject, names, catalog, viewer, reveal)
    const changeText = changes.filter(({ subject }) => !isHiddenLogSubject(subject, viewer, reveal)).map(({ subject, changes }) =>
      nameOf(subject) + '：' + changes.map(({ field, before, after }) => t(field) + ' ' + before + ' → ' + after).join(t('、')))
    const types = [...new Set(eventTypes)].map(type => t(logEvents[type][0]))
    return { kind, text: t(event.payload.action ? '{source}发动主动技能' : '{source}发动随从技能', { source: nameOf(source) }) +
      (targets.length ? ' · ' + t('目标') + ' ' + targets.map(nameOf).join(t('、')) : '') +
      (types.length ? ' · ' + t('效果') + ' ' + types.join(t('、')) : '') + (changeText.length ? ' · ' + changeText.join(t('；')) : '') }
  }
  if (event.message && currentLanguage() === 'zh-CN') return { kind, text: displayPlayerText(event.message, names) }
  const value = event.settledValue
  const amount = typeof value === 'number' ? t('（结算值 {value}）', { value }) : ''
  const reference = catalog && event.message && currentLanguage() === 'en' ? Object.values(catalog.cards)
    .find(card => event.message?.includes('「' + card.name + '」'))?.name : undefined
  return { kind, text: player + ' · ' + label + (reference ? ' · ' + reference : '') + (event.status === 'skipped' ? t('未执行') : amount) }
}

export type LogTone = 'attack' | 'skill' | 'card' | 'other'
export type LogImpact = { source: string; target: string; tone: LogTone; labels: string[] }
export type LogEventIndex = { events: Map<number, GameEvent>; children: Map<number, GameEvent[]> }

export function indexLogEvents(history: readonly GameEvent[]): LogEventIndex {
  const events = new Map<number, GameEvent>()
  const children = new Map<number, GameEvent[]>()
  for (const event of history) {
    events.set(event.id, event)
    if (event.parentId === null) continue
    const siblings = children.get(event.parentId)
    if (siblings) siblings.push(event)
    else children.set(event.parentId, [event])
  }
  return { events, children }
}

export type DamageLogRow = {
  event: GameEvent
  action?: GameEvent
  targets: Map<string, { event: GameEvent; amount: number }>
  effects?: Map<string, { subject?: SkillSubject; labels: string[]; badge: string }>
  kind?: LogKind
}

export function damageLogAction(index: Pick<LogEventIndex, 'events'>, event: GameEvent) {
  const retained = event.context.logDamageActionId
  if (typeof retained === 'number') return index.events.get(retained)
  let action: GameEvent | undefined
  for (let id = event.parentId; id !== null;) {
    const parent = index.events.get(id)
    if (!parent || parent.rewound) break
    if (parent.type === 'ATTACK' || parent.type === 'SKILL_EFFECT' ||
        parent.type === 'PLAY_CARD' || parent.type === 'CIPHER_TRIGGER') return parent
    if (parent.type === 'CARD_EFFECT') {
      action = parent
      if (parent.logCard || parent.payload.imageTrigger || parent.payload.cardActivation ||
          parent.payload.releasedCard || parent.payload.drawnCard || parent.payload.discardedCard ||
          parent.payload.viewedCard) return parent
    } else if (parent.type !== 'DEAL_DAMAGE' && parent.type !== 'RECEIVE_DAMAGE') break
    id = parent.parentId
  }
  return action
}

export function damageLogCard(event: GameEvent, action: GameEvent | undefined,
  viewer: PlayerId | undefined, catalog: Catalog, reveal = false) {
  return logCardOf(event, viewer, catalog, reveal) ??
    (event.payload.damageSource === 'CARD_DAMAGE' && action ? logCardOf(action, viewer, catalog, reveal) : undefined)
}

export function groupDamageLog(index: LogEventIndex) {
  const groups = new Map<string, DamageLogRow>()
  const rows = new Map<number, DamageLogRow>()
  for (const event of index.events.values()) {
    if (event.type !== 'RECEIVE_DAMAGE' || !isBattleLogRow(event) || event.status === 'skipped') continue
    const target = event.targets[0]
    if (!target) continue
    const action = damageLogAction(index, event)
    const key = JSON.stringify([event.context.logDamageActionId ?? action?.id ?? event.id,
      event.payload.damageSource === 'ATTACK_DAMAGE' ? 'attack' : event.sourceId || event.playerId, event.payload.damageSource])
    let group = groups.get(key)
    if (!group) {
      group = { event, action, targets: new Map() }
      groups.set(key, group)
      rows.set(event.id, group)
    }
    const amount = event.damageOutcome?.lifeLost ?? event.settledValue ?? 0
    const entry = group.targets.get(target)
    if (entry) entry.amount += amount
    else group.targets.set(target, { event, amount })
  }
  return rows
}

const subjectEffects = new Set<EventType>(['HEAL', 'LOSE_HEALTH', 'SET_LOST_HEALTH', 'DAMAGE_GUARD',
  'ADD_STUN', 'REMOVE_STUN', 'ADD_SLEEP', 'REMOVE_SLEEP', 'ENTER', 'LEAVE', 'WAKE', 'DEATH',
  'REPLACE_UNIT', 'SWAP', 'HEALTH_AURA', 'PLACE_PLUGIN', 'PLUGIN_DESTROY', 'PLUGIN_DECAY', 'PLUGIN_TRANSFER'])

function outcomeLabel(event: GameEvent, target: string) {
  const value = event.settledValue ?? 0
  if (event.type === 'HEAL' || event.type === 'LOSE_HEALTH' || event.type === 'RECEIVE_DAMAGE')
    return value > 0 ? (event.type === 'HEAL' ? '+' : '−') + value : undefined
  const changes = (event.logChanges ?? event.skillLog?.changes)?.filter(change => change.subject.id === target)
    .flatMap(change => change.changes)
  if (changes?.length) return changes.map(({ field, before, after }) =>
    keywordFields.has(field) ? `${after ? '+' : '−'}${t(field)}` : `${t(field)} ${before}→${after}`).join(' · ')
  return subjectEffects.has(event.type) ? t(logEvents[event.type][0]) : undefined
}

export function battleOutcomeRows(index: LogEventIndex, hidden: ReadonlySet<LogKind>) {
  const rows = groupDamageLog(index)
  const suppressed = new Set<number>()
  const placements = new Map<number, number>()
  const actions = new Map<number, { action: GameEvent; children: GameEvent[] }>()
  for (const event of index.events.values()) {
    if (event.rewound || event.status !== 'resolved' && event.status !== 'running' && event.status !== 'paused') continue
    if (!isBattleOutcomeEvent(event)) continue
    const root = event.type === 'SKILL_EFFECT' ? event : damageLogAction(index, event)
    if (root?.type !== 'SKILL_EFFECT' && root?.type !== 'ATTACK') continue
    const group = actions.get(root.id)
    if (group) group.children.push(event)
    else actions.set(root.id, { action: root, children: [event] })
  }
  const damageKind = damageLogKind(hidden)
  for (const [id, row] of rows) {
    if (row.action && row.action.status !== 'resolved') {
      suppressed.add(id)
      continue
    }
    if (row.action) placements.set(id, Math.max(id, row.action.id, ...[...row.targets.values()].map(hit => hit.event.id)))
  }
  for (const { action, children } of actions.values()) {
    if (action.type === 'SKILL_EFFECT' && action.status !== 'resolved') {
      suppressed.add(action.id)
      children.forEach(event => suppressed.add(event.id))
      continue
    }
    const affected = new Set<string>()
    const effectKinds = new Set<LogKind>()
    const effects = new Map<string, { subject?: SkillSubject; labels: string[]; badge: string }>()
    const targets = new Map<string, { event: GameEvent; amount: number }>()
    const includeSkill = action.type === 'SKILL_EFFECT' && !hidden.has('SKILL_EFFECT')
    for (const event of children) {
      const damage = event.type === 'RECEIVE_DAMAGE'
      const kind = damage ? damageKind : event.type
      const ids = new Set([...event.targets, ...(event.logChanges ?? event.skillLog?.changes ?? []).map(change => change.subject.id)])
      for (const id of ids) {
        if (damage && id !== event.targets[0]) continue
        const label = outcomeLabel(event, id)
        if (!label) continue
        affected.add(id)
        if ((!kind || hidden.has(kind)) && (!includeSkill || damage)) continue
        if (kind) effectKinds.add(kind)
        if (damage) {
          const amount = event.damageOutcome?.lifeLost ?? event.settledValue ?? 0
          const hit = targets.get(id)
          if (hit) hit.amount += amount
          else targets.set(id, { event, amount })
        } else {
          const subject = event.logSubjects?.find(subject => subject.id === id) ??
            (event.logChanges ?? event.skillLog?.changes)?.find(change => change.subject.id === id)?.subject
          const hit = effects.get(id)
          if (hit) {
            if (event.type === 'HEAL' && hit.badge.startsWith('+')) hit.badge = '+' + (Number(hit.badge) + (event.settledValue ?? 0))
            else if (!hit.labels.includes(label)) hit.badge = '✦'
            hit.labels.push(label)
          } else effects.set(id, { subject, labels: [label], badge: /^[-−+]\d+$/.test(label) ? label : '✦' })
        }
      }
    }
    if (affected.size < 2) continue
    // The parent represents the whole action. Do not expose its intermediate effects while it is still running.
    for (const event of children) {
      suppressed.add(event.id)
      rows.delete(event.id)
    }
    if (action.type === 'SKILL_EFFECT') suppressed.add(action.id)
    if (action.status !== 'resolved' || !targets.size && !effects.size) {
      if (action.status === 'resolved' && includeSkill) suppressed.delete(action.id)
      continue
    }
    const kind = targets.size && damageKind ? damageKind : includeSkill ? 'SKILL_EFFECT' : effectKinds.values().next().value
    if (!kind) continue
    const latest = Math.max(action.id, ...children.map(event => event.id))
    rows.set(action.id, { event: action, action, targets, effects, kind })
    suppressed.delete(action.id)
    placements.set(action.id, latest)
  }
  return { rows, suppressed, placements }
}

export function isBattleOutcomeEvent(event: GameEvent) {
  return subjectEffects.has(event.type) || event.type === 'RECEIVE_DAMAGE' || !!event.logChanges?.length ||
    !!event.skillLog?.changes.length
}

export function damageLogKind(hidden: ReadonlySet<LogKind>): LogKind | undefined {
  if (!hidden.has('DEAL_DAMAGE')) return 'DEAL_DAMAGE'
  if (!hidden.has('RECEIVE_DAMAGE')) return 'RECEIVE_DAMAGE'
}

export function describeDamageLog(row: DamageLogRow, kind: LogKind, names: PlayerNames,
  state: GameState, catalog: Catalog, viewer?: PlayerId, reveal = false, card?: LogCard) {
  const { event, targets } = row
  const sourceRecord = row.action?.type === 'ATTACK' || row.action?.type === 'SKILL_EFFECT' ? row.action : event
  const source = sourceRecord.logSource ?? skillSubject(state, sourceRecord.sourceId)
  const sourceName = card ? catalog.cards[card.definitionId]?.name :
    source ? subjectName(source, names, catalog, viewer, reveal) : names[event.playerId]
  return [sourceName, t(logEvents[kind][0]), ...[...new Set([...targets.keys(), ...row.effects?.keys() ?? []])].map(id => {
    const hit = targets.get(id)
    const effect = row.effects?.get(id)
    const subject = hit?.event.logSubjects?.[0] ?? effect?.subject ?? skillSubject(state, id)
    const name = subject ? subjectName(subject, names, catalog, viewer, reveal) : t('目标')
    return [name, ...(hit ? ['−' + hit.amount] : []), ...effect?.labels ?? []].join(' ')
  })].filter(Boolean).join(' · ')
}

const keywordFields = new Set(['格挡', '魔免', '沉默', '狡诈', '穿心', '谨慎', '暴走', '玄惑', '回避', '坚韧', '横扫', '连锁', '伤害免疫'])
const categoryOfDamage = (event: GameEvent): LogTone => event.payload.damageSource === 'ATTACK_DAMAGE' ? 'attack'
  : event.payload.damageSource === 'SKILL_DAMAGE' ? 'skill' : event.payload.damageSource === 'CARD_DAMAGE' ? 'card' : 'other'

export function damageLogImpacts(row: DamageLogRow, visible: ReadonlySet<string>): LogImpact[] {
  const damage = [...row.targets].flatMap(([target, { event, amount }]) => {
    const source = visible.has(event.sourceId) ? event.sourceId : event.playerId
    return visible.has(target) ? [{ source, target, tone: categoryOfDamage(event), labels: [`−${amount} ♥`] }] : []
  })
  const source = visible.has(row.event.sourceId) ? row.event.sourceId : row.event.playerId
  return [...damage, ...[...row.effects ?? []].flatMap(([target, { labels }]) =>
    visible.has(target) ? [{ source, target, tone: 'skill' as const, labels }] : [])]
}
const collectChildren = new Set<EventType>(['PLAY_CARD', 'CARD_EFFECT', 'CIPHER_TRIGGER', 'SKILL_EFFECT', 'ATTACK', 'DEAL_DAMAGE'])
const isHiddenPlay = (event: GameEvent, viewer: PlayerId | undefined, reveal: boolean) =>
  !reveal && event.playerId !== viewer && event.type === 'PLAY_CARD' && event.result?.cardType === 'cipher'

export function logImpacts(index: LogEventIndex, id: number, viewer: PlayerId | undefined, visible: ReadonlySet<string>, reveal = false): LogImpact[] {
  const selected = index.events.get(id)
  if (!selected || isHiddenPlay(selected, viewer, reveal)) return []
  const impacts = new Map<string, LogImpact>()
  const seen = new Set<number>()
  const visit = (event: GameEvent, follow: boolean) => {
    if (seen.has(event.id) || isHiddenPlay(event, viewer, reveal)) return
    seen.add(event.id)
    const source = visible.has(event.sourceId) ? event.sourceId : event.playerId
    const add = (target: string, tone: LogTone, label: string) => {
      if (!visible.has(target)) return
      const key = `${source}|${target}|${tone}`
      const item = impacts.get(key)
      if (item) item.labels.push(label)
      else impacts.set(key, { source, target, tone, labels: [label] })
    }
    if (event.status !== 'skipped') {
      const target = event.targets[0]
      const value = event.settledValue ?? 0
      if (target && value > 0) {
        if (event.type === 'RECEIVE_DAMAGE' || event.type === 'LOSE_HEALTH') {
          const lost = event.damageOutcome?.infinite && !event.damageOutcome.savedByTough ? '∞' : value
          add(target, categoryOfDamage(event), `−${lost} ♥`)
        } else if (event.type === 'HEAL') add(target, 'other', `+${value} ♥`)
        else if (event.type === 'DEAL_DAMAGE' && !(index.children.get(event.id) ?? []).some(child => child.type === 'RECEIVE_DAMAGE')) {
          add(target, categoryOfDamage(event), `−${value} ♥`)
        }
      }
      const hasHealthValue = event.type === 'RECEIVE_DAMAGE' || event.type === 'HEAL' || event.type === 'LOSE_HEALTH'
      for (const { subject, changes } of event.logChanges ?? event.skillLog?.changes ?? []) {
        if (isHiddenLogSubject(subject, viewer, reveal)) continue
        for (const { field, before, after } of changes) {
          if (hasHealthValue && field === '生命' || before === after) continue
          const label = keywordFields.has(field) ? `${after ? '+' : '−'} ${t(field)}`
            : after === '∞' ? `+∞ ${t(field)}` : before === '∞' ? `−∞ ${t(field)}`
            : `${after > before ? '+' : '−'}${Math.abs(after - before)} ${t(field)}`
          add(subject.id, 'other', label)
        }
      }
      if (follow && collectChildren.has(event.type)) {
        for (const child of index.children.get(event.id) ?? []) visit(child, true)
      } else if (follow || event.type === 'CARD_EFFECT') {
        // Effects can wrap child actions without changing the board themselves.
        for (const child of index.children.get(event.id) ?? []) visit(child, false)
      }
    }
  }
  visit(selected, collectChildren.has(selected.type))
  if (selected.status !== 'skipped' && (selected.type === 'ATTACK' || !impacts.size && selected.type === 'PLAY_CARD')) {
    const source = visible.has(selected.sourceId) ? selected.sourceId : selected.playerId
    const tone = selected.type === 'ATTACK' ? 'attack' : selected.type === 'PLAY_CARD' ? 'card' : 'other'
    for (const target of selected.targets) {
      const key = `${source}|${target}|${tone}`
      if (visible.has(target) && !impacts.has(key)) impacts.set(key, { source, target, tone, labels: [t('目标')] })
    }
  }
  return [...impacts.values()]
}
