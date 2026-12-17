import { isPlayerId, isSkillEvent, type CardActivation, type EventType, type GameEvent, type PlayerId, type TargetSearch } from '../../engine/events'
import { opponentOf, ownerOfUnit, scopedEffectState, unitAtSeat } from '../../engine/teamBattle'
import type { SettlementObserver } from '../../engine/game'
import type { CardSource } from '../../engine/effectRuntime'
import { attackOf, cardAuraDiscount, isBurdenIncreaseBlocked, distinctDiscardedAudio, currentHealthValue, isSilenced, isStunned, lanes, maxHealthValue, type Card, type Catalog, type GameState, type Unit } from '../../engine/model'
import { auraOf, auraSources, guardsLowHealth, hasFrenzy, unitKeyword } from '../../engine/auras'
import type { BattleTone } from '../clickSound'
import { damageLogAction, hasLogOutcome, isBattleOutcomeEvent } from '../battleLog'
import { previewOfCard, type PreviewDetails } from '../CardPreview'
import { unitArtworkId } from '../unitArtworkId'
import { isSkillRayEffect } from './UtilityEffects'
import { beamContact, blackHoleClose, burstContact, defeatsInResult, mordredShatter, slashContact, virgoImpact, type DefeatStyle } from './defeat'
import { auraVisual, effectRows, fixedEffectAssignments, isAreaEffect, isDriftEffect, isEquipmentHandoff, isProjectileEffect, isReplacementOnly, isStreamSweep, isSweep, pluginEquipVisual, pluginReleaseVisual, readEffectAssignments, skillCastVisuals, unitEntryAnimation, visualContext,
  type AreaFrame, type EffectAssignments, type ReplacementAnimation, type VisualEffect } from './visualEffects'

export type BattleFrame = Pick<GameState, 'players' | 'turn' | 'round' | 'active' | 'history' | 'turnEndEffects' | 'timedEffects' | 'removedCards' | 'controlSwapped' | 'teamBattle'>
type CueKind = 'attack-windup' | 'attack-cancel' | 'attack-return' | 'attack' | 'damage' | 'heal' | 'guard' | 'death' | 'defeat' | 'wake' | 'enter' | 'leave' | 'swap' | 'replace' | 'artwork' |
  'surrender' | 'skill' | 'draw' | 'discard' | 'destroy' | 'image' | 'energy' | 'stats' | 'status' | 'sleep' | 'card' | 'dice' | 'insert' | 'view' |
  'skin-takeover' | 'control-swap-darken' | 'control-swap-reveal' | 'rewind-obscure' | 'rewind-clear' | 'fx' | 'area'

export type Cue = {
  kind: CueKind
  eventId: number
  parentId: number | null
  eventType: EventType
  order: number
  owner: PlayerId
  source: string
  targets: readonly string[]
  label?: string
  value?: number
  result?: Readonly<Record<string, unknown>>
  dieSize?: number
  swapsControl?: true
  discardFrom?: CardSource['zone'] | 'table'
  discardHandIndex?: number
  cardReveal?: 'everyone' | 'opponent' | 'owner'
  cardRelease?: 'inspect' | 'draw'
  cardOrigin?: string
  targetSearch?: TargetSearch & { origin: string }
  handMotion?: { direction: 'in' | 'out'; index: number }
  defeatStyle?: DefeatStyle
  cunningImpact?: true
  attackHit?: { id: number; strike: boolean }
  rapidHit?: number
  silentSkillSound?: true
  visuals?: readonly VisualEffect[]
  fallbackDamageVisual?: VisualEffect
  areas?: readonly AreaFrame[]
  move?: readonly { id: string; from: string; to: string }[]
  swapAroundEdges?: true
  display?: PreviewDetails
  previousSkin?: string
  replacementAnimation?: ReplacementAnimation
  takeoverUnitArt?: string
  replacement?: {
    owner: PlayerId
    previousUnitId: string
    before: ReplacementFace
    after: ReplacementFace
  }
}
export type ReplacementFace = { artId?: string; concealed: boolean }

export type PresentationStep = { frame: BattleFrame; cues: Cue[] }

// Cue order starts over in every recorded batch. A consecutive action at
// the same position must restart its one-shot effects, unlike persistent areas.
export function cueKey(cue: Pick<Cue, 'eventId' | 'order'>) {
  return cue.eventId + ':' + cue.order
}

export const areasInStep = (step?: PresentationStep) => step?.cues.find(cue => cue.areas?.length)?.areas ?? []

function attackHitOf(state: GameState, damage: GameEvent): Cue['attackHit'] {
  if (damage.payload.damageSource !== 'ATTACK_DAMAGE') return
  const originalId = damage.payload.originalDamageId
  const original = typeof originalId === 'number' ? state.history.findLast(event => event.id === originalId) ?? damage : damage
  const parent = state.history.findLast(event => event.id === original.parentId)
  const attack = parent?.type === 'DEAL_DAMAGE' ? state.history.findLast(event => event.id === parent.parentId) : parent
  // Splash, chain damage and triggered counterattacks have independent settlement events.
  const strike = !damage.payload.reflection && !damage.payload.chainTrail && !damage.payload.sweepHit
  if (attack?.type === 'ATTACK' && (!strike || attack.sourceId === damage.sourceId)) return { id: attack.id, strike }
  if (damage.payload.chainTrail || damage.payload.sweepHit) return { id: original.id, strike: false }
}

export function withSweepFinishes(steps: PresentationStep[]): PresentationStep[] {
  return steps.flatMap((step, index) => {
    const cue = step.cues.find(cue => cue.areas?.length)
    if (!cue?.areas) return [step]
    const nextAreas = areasInStep(steps[index + 1])
    const areas = cue.areas.map(area => {
      if (isSweep(area.style) && !area.holdForChoice && !nextAreas.some(next => next.id === area.id)) {
        return { ...area, phase: 'finish' as const, target: undefined }
      }
      return { ...area, phase: area.phase === 'paused' ? 'paused' as const : 'continue' as const }
    })
    if (!areas.some(area => area.phase === 'finish')) return [step]
    const { eventId, parentId, eventType, order, owner, source } = cue
    return [step, { frame: step.frame, cues: [{ kind: 'area', eventId, parentId, eventType, order, owner, source, targets: [], areas }] }]
  })
}

export const zone = (owner: PlayerId, name: 'deck' | 'hand' | 'discard' | 'energy' | 'image' | 'cipher') => `${owner}:${name}`
export const handSlot = (owner: PlayerId, index: number) => zone(owner, 'hand') + ':' + index
export const portraitAnchor = (owner: PlayerId) => owner + ':portrait'
export const presentationLimit = 140

export const cardShowcaseDisplay = (cue: Cue, viewer?: PlayerId, revealHands = false) =>
  cue.cardReveal === 'owner' && cue.owner !== viewer && !revealHands ? undefined : cue.display

export const isTableBreak = (cue: Pick<Cue, 'eventType'>) =>
  cue.eventType === 'IMAGE_DESTROY' || cue.eventType === 'PLUGIN_DESTROY' || cue.eventType === 'CIPHER_DESTROY'

export function cardProcessTiming(cue: Cue, viewer: PlayerId, speed: number, revealHands = false, reduced = false) {
  const isDestroy = cue.kind === 'destroy'
  if (!isDestroy && !(cue.kind === 'discard' && cue.discardFrom)) return
  const flip = !!cue.display && (cue.cardReveal === 'everyone' ||
    cue.cardReveal === 'opponent' && viewer !== cue.owner && !revealHands)
  const fromResolution = cue.kind === 'discard' && cue.discardFrom === 'table' && cue.cardOrigin === 'table'
  if (fromResolution) {
    const ending = (reduced ? 150 : 300) * speed
    return { arrival: 0, turn: 0, hold: 0, ending, exitAt: 0, duration: ending }
  }
  const arrival = (reduced ? 0 : 280) * speed
  const turn = (flip && !reduced ? 320 : 0) * speed
  const hold = 1200 * speed
  const ending = (reduced ? 200 : isDestroy ? isTableBreak(cue) ? 480 : 1000 : 380) * speed
  return { arrival, turn, hold, ending, exitAt: arrival + turn + hold, duration: arrival + turn + hold + ending }
}

export function soundForCue(cue: Cue): BattleTone | undefined {
  switch (cue.kind) {
    case 'attack': return 'impact'
    case 'defeat': return cue.defeatStyle === 'slash' || cue.defeatStyle === 'scythe' ? 'impact' : 'death'
    case 'damage': case 'heal': return (cue.value ?? 0) > 0 ? cue.kind : undefined
    case 'draw': return cue.eventType === 'DRAW' || cue.eventType === 'HAND_INSERT' ? 'draw' : undefined
    case 'discard': return cue.discardFrom ? 'discard' : undefined
    case 'destroy': return isTableBreak(cue) ? 'destroy' : 'card-burn'
    case 'leave': return cue.replacement ? 'unit-turn-down' : undefined
    case 'card': case 'enter': case 'death': case 'wake': case 'insert': case 'view':
    case 'replace': case 'skin-takeover': return cue.kind
  }
}

const defeatSoundBeats: Record<DefeatStyle, number> = {
  burst: burstContact, 'card-beam': beamContact, 'skill-beam': beamContact, 'black-hole': blackHoleClose,
  slash: slashContact, scythe: .54, mordred: mordredShatter, virgo: virgoImpact,
}

export function soundOffsetForCue(cue: Cue, duration: number, contactAt: number, reducedMotion: boolean) {
  if (reducedMotion) return 0
  if (cue.kind === 'attack') return contactAt
  if (cue.kind === 'defeat') return duration * defeatSoundBeats[cue.defeatStyle ?? 'burst']
  // Match the reveal and collision keyframes in battle-effects.css.
  if ((cue.kind === 'replace' || cue.kind === 'enter') && cue.replacement) return duration * .68
  if (cue.kind === 'leave' && cue.replacement) return duration * .72
  if (cue.kind === 'skin-takeover') return duration * .51
  return 0
}

export function battleFrame(state: Readonly<GameState>, includeLog = true): BattleFrame {
  return captureFrame(state, includeLog)
}

function copyChanges(rows: NonNullable<GameEvent['logChanges']>) {
  return rows.map(({ subject, changes }) => ({ subject: { ...subject }, changes: changes.map(change => ({ ...change })) }))
}

function captureFrame(state: Readonly<GameState>, includeLog: boolean, settled?: GameEvent[]): BattleFrame {
  const { players, turnEndEffects, removedCards, timedEffects } = state
  const history: GameEvent[] = []
  if (includeLog) {
    let actionIndex: { events: Map<number, GameEvent> } | undefined
    for (const event of state.history) {
      if (!hasLogOutcome(event) && !event.skillLog) continue
      const prior = settled?.[history.length]
      if (prior && prior.id === event.id && prior.rewound === event.rewound && prior.status === event.status) {
        history.push(prior)
        continue
      }
      const action = isBattleOutcomeEvent(event)
        ? damageLogAction(actionIndex ??= { events: new Map(state.history.map(item => [item.id, item])) }, event) : undefined
      const skill = event.skillLog
      history.push({ ...event, ...(action && { context: { ...event.context, logDamageActionId: action.id } }),
        skillLog: skill && { ...skill, source: { ...skill.source }, targets: skill.targets.map(target => ({ ...target })),
          changes: copyChanges(skill.changes), eventTypes: skill.eventTypes.slice() },
        logChanges: event.logChanges && copyChanges(event.logChanges) })
    }
  }
  return { ...structuredClone({ players, turnEndEffects, removedCards, timedEffects }), history,
    turn: state.turn, round: state.round, active: state.active, controlSwapped: state.controlSwapped,
    ...(state.teamBattle && { teamBattle: state.teamBattle }) }
}

const statusLabels = {
  block: '格挡', cardImmune: '魔免', cunning: '狡诈', keen: '穿心', prudent: '谨慎',
  frenzy: '暴走', taunt: '玄惑', evade: '回避', silencedUntil: '沉默',
} as const
const statusKeys = Object.keys(statusLabels) as (keyof typeof statusLabels)[]
const signed = (n: number) => n === Infinity ? '+∞' : n === -Infinity ? '−∞' : n > 0 ? '+' + n : String(n)
const statChange = (next: number, before: number) => next === before ? 0 : next - before

function playCardOf(event: Readonly<GameEvent>, previous: BattleFrame) {
  const owner = previous.players[event.playerId]
  if (event.type === 'PLAY_CARD' && event.position === 0 && event.result?.cardType) {
    return owner.hand.find(card => card.id === event.sourceId)
  }
  if (event.type === 'CARD_EFFECT' && event.position === 0) {
    const release = (event.payload.viewedCard ?? event.payload.drawnCard ?? event.payload.releasedCard) as Card | undefined
    if (release) return release
    if (event.payload.imageTrigger) return (event.payload.card as Card | undefined) ?? owner.image?.card
    if ((event.payload.action as { type?: string } | undefined)?.type === 'ACTIVE_IMAGE' &&
      owner.image?.card.id === event.sourceId) return owner.image.card
  }
  if (event.type === 'CIPHER_TRIGGER' && event.message) return owner.ciphers.find(card => card.id === event.sourceId)
}

function cardActivationOf(event: Readonly<GameEvent>) {
  const declared = event.type === 'DEAL_DAMAGE' || event.type === 'CARD_EFFECT' ? event.payload.cardActivation : undefined
  return (event.context.cardActivation ?? declared) as CardActivation | undefined
}

function inspectedCardOrigin(frame: BattleFrame, card: Card) {
  for (const player of Object.values(frame.players)) {
    for (const location of ['deck', 'hand', 'discard', 'cipher'] as const) {
      const cards = location === 'cipher' ? player.ciphers : player[location]
      if (cards.some(item => item.id === card.id)) return zone(player.id, location)
    }
  }
}

const damagingVisuals = new Set<VisualEffect>([
  'claw', 'slash', 'sword', 'arrow', 'hammer', 'blast', 'large-blast', 'mushroom-blast', 'laser', 'sniper-shot',
  'meteor', 'fire', 'ice', 'poison', 'lightning', 'judgement-lightning', 'execution-lightning',
  'rising-cross-cuts', 'fist-stamp', 'crimson-cut', 'quake-fissure', 'fang-bite', 'heavy', 'keen', 'sweep',
])
const isImpactVisual = (style: VisualEffect) => damagingVisuals.has(style) || isProjectileEffect(style) || style === 'drift-soul'
const openingVisuals = new Set<VisualEffect>(['curse', 'chain', 'gold-chain', 'rune-chain', 'alternating-arrows', 'crystal-ball'])
const viewOpeningEffects = new Set(['offerDeckView', 'offerDeckTops', 'star:diana', 'avalon:merlin'])
const statVisuals = new Set<VisualEffect>(['steal', 'buff-gold', 'buff-up', 'debuff-down', 'debuff-black', 'sword-handoff'])

function stateChanges(previous: BattleFrame, current: Readonly<GameState>, event: Readonly<GameEvent>,
  catalog: Catalog, push: (kind: CueKind, source: string, targets: string[], label?: string, value?: number) => Cue) {
  if (event.stage === 'resolve' && (event.type === 'CARD_EFFECT' || isSkillEvent(event.type))) {
    const oldEffects = [...previous.turnEndEffects, ...(previous.timedEffects ?? [])]
    const scheduled = [...current.turnEndEffects, ...(current.timedEffects ?? [])].filter(effect => effect.id === event.id &&
      !oldEffects.some(old => old.id === effect.id && old.targetId === effect.targetId))
    for (const effect of scheduled) {
      const target = isPlayerId(effect.targetId) ? portraitAnchor(effect.targetId) : effect.targetId
      const style = effect.origin?.definitionId === 'avalon-1' ? 'curse'
        : effect.effect.handler === 'heal' || effect.effect.gods === 'relief' ? 'heal-gold'
        : effect.effect.handler === 'modifyStats' ? 'buff-up' : 'buff-gold'
      push('fx', event.sourceId, [target]).visuals = [style]
    }
  }
  for (const { id } of Object.values(current.players)) {
    const before = previous.players[id]
    const after = current.players[id]
    for (const lane of lanes) {
      const old = unitAtSeat({ players: previous.players, teamBattle: current.teamBattle }, id, lane)
      const incoming = unitAtSeat(current, id, lane)
      if (!old || !incoming) continue
      const changedInstance = old.id !== incoming.id
      const replacedInPlace = event.stage === 'resolve' && event.position === 0 && event.result?.replacedUnitId === incoming.id
      if (changedInstance && ownerOfUnit(previous, incoming.id)) continue
      if (changedInstance || replacedInPlace || old.definitionId !== incoming.definitionId) {
        push('replace', event.sourceId, [incoming.id]).replacement = {
          owner: ownerOfUnit(current, incoming.id)?.id ?? id, previousUnitId: old.id,
          before: { artId: unitArtworkId(old, { state: previous, catalog }), concealed: old.status === 'NOT_DEPLOYED' },
          after: { artId: unitArtworkId(incoming, { state: current, catalog }), concealed: incoming.status === 'NOT_DEPLOYED' },
        }
      } else if (unitArtworkId(old, { state: previous, catalog }) !== unitArtworkId(incoming, { state: current, catalog })) {
        push('artwork', event.sourceId, [incoming.id])
      }
    }
    const energy = after.energy - before.energy
    if (energy) push('energy', event.sourceId, [zone(id, 'energy')], signed(energy) + ' 能量', energy)
    if ((!before.freeAction && after.freeAction) || (after.freePlayTurn !== before.freePlayTurn && after.freePlayTurn === current.turn) ||
        (after.freeLeftPlayTurn !== before.freeLeftPlayTurn && after.freeLeftPlayTurn === current.turn)) {
      push('fx', event.sourceId, [zone(id, 'energy')]).visuals = ['buff-gold']
    }
    if ((after.pendingExtraTurns ?? 0) > (before.pendingExtraTurns ?? 0) || (after.extraTurns ?? 0) > (before.extraTurns ?? 0)) {
      push('fx', event.sourceId, [portraitAnchor(id)]).visuals = ['buff-gold']
    }
    if ((after.diceRewards?.length ?? 0) > (before.diceRewards?.length ?? 0)) {
      push('fx', event.sourceId, [portraitAnchor(id)]).visuals = ['buff-gold']
    }
    const energyCap = after.energyCap - before.energyCap
    if (energyCap && event.type !== 'TURN_START') {
      push('status', event.sourceId, [zone(id, 'energy')], signed(energyCap) + ' 能量上限', energyCap).visuals =
        [energyCap > 0 ? 'buff-up' : 'debuff-down']
    }
    const cardDamage = (after.cardDamageBonus ?? 0) - (before.cardDamageBonus ?? 0)
    if (cardDamage) push('status', event.sourceId, [portraitAnchor(id)], signed(cardDamage) + ' 卡牌伤害', cardDamage).visuals =
      [cardDamage > 0 ? 'buff-gold' : 'debuff-down']
    if (!before.skipNextTurnDraw && after.skipNextTurnDraw) {
      push('status', event.sourceId, [portraitAnchor(id)], '下回合禁抽').visuals = ['curse']
    }
    if (before.handEdgeLockThroughOwnTurn !== after.handEdgeLockThroughOwnTurn && after.handEdgeLockThroughOwnTurn !== undefined) {
      push('status', event.sourceId, [zone(id, 'hand')], '手牌锁定').visuals = ['curse']
    }
    if (before.skipEndSettlementTurn !== after.skipEndSettlementTurn && after.skipEndSettlementTurn === current.turn) {
      push('status', event.sourceId, [portraitAnchor(id)], '跳过回合结束结算').visuals = ['curse']
    }
    if (!before.cardImmune && after.cardImmune) push('fx', event.sourceId, [portraitAnchor(id)]).visuals = ['cloak']
    if (!before.block && after.block) push('fx', event.sourceId, [portraitAnchor(id)]).visuals = ['tough']
    if (before.block && !after.block && event.type === 'DAMAGE_GUARD') push('fx', event.sourceId, [portraitAnchor(id)]).visuals = ['block-break']
    if ((after.viewOptionBonus ?? 0) > (before.viewOptionBonus ?? 0)) {
      push('status', event.sourceId, [portraitAnchor(id)], signed((after.viewOptionBonus ?? 0) - (before.viewOptionBonus ?? 0)) + ' 查看选项').visuals = ['buff-up']
    }
    if (after.image && before.image?.card.id !== after.image.card.id) {
      push('insert', event.sourceId, [zone(id, 'image')], '布置影像')
    }
    if (after.ciphers.some(card => !before.ciphers.some(old => old.id === card.id))) {
      push('insert', event.sourceId, [zone(id, 'cipher')], '布置密文')
    }
    if (before.image && after.image && before.image.card.id === after.image.card.id && before.image.durability !== after.image.durability) {
      const delta = after.image.durability - before.image.durability
      const naturalDecay = event.type === 'IMAGE_DECAY' && current.history.some(item => item.id === event.parentId && item.type === 'TURN_END')
      push('image', event.sourceId, [zone(id, 'image')], signed(delta) + ' 耐久').visuals =
        delta > 0 ? ['repair'] : naturalDecay ? undefined : ['debuff-down']
    }
    for (const unit of after.units) {
      const old = before.units.find(item => item.id === unit.id)
      if (!old || old.definitionId !== unit.definitionId ||
          (event.sourceId === unit.id && ['DEATH', 'WAKE', 'ENTER', 'LEAVE'].includes(event.type))) continue
      if (event.type === 'PLUGIN_DESTROY' && old.plugin && !unit.plugin) {
        push('fx', event.sourceId, [old.plugin.card.id]).visuals = ['block-break']
      }
      if (unit.plugin && old.plugin?.card.id === unit.plugin.card.id &&
          unit.plugin.durability !== null && old.plugin.durability !== null && unit.plugin.durability > old.plugin.durability) {
        push('fx', event.sourceId, [unit.id]).visuals = ['repair']
      }
      const attack = statChange(attackOf(unit), attackOf(old))
      const health = statChange(maxHealthValue(unit), maxHealthValue(old))
      const life = statChange(currentHealthValue(unit), currentHealthValue(old))
      if (attack || health) {
        const pairedHealth = health !== 0 && health === life
        const label = attack && pairedHealth ? signed(attack) + '/' + signed(health) : [
          attack ? signed(attack) + '攻击力' : '',
          health && life ? signed(life) + '生命值' : '',
          health && !pairedHealth ? signed(health) + '生命上限' : '',
        ].filter(Boolean).join(' · ')
        const change = attack || health
        const cue = push('stats', event.sourceId, [unit.id], label, Number.isFinite(change) ? change : undefined)
        cue.visuals = [
          ...((attack > 0 || health > 0) ? ['buff-gold', 'buff-up'] as const : []),
          ...((attack < 0 || health < 0) ? ['debuff-black', 'debuff-down'] as const : []),
        ]
      }
      if (life && !health && (event.type === 'LOSE_HEALTH' || event.type === 'SET_LOST_HEALTH' || event.result?.healthExchange === unit.id)) {
        push('stats', event.sourceId, [unit.id], signed(life) + '生命值', Number.isFinite(life) ? life : undefined).visuals =
          life < 0 ? ['debuff-black', 'debuff-down'] : ['buff-up']
      }
      if (unit.sleep !== old.sleep) {
        const delta = unit.sleep - old.sleep
        push('sleep', event.sourceId, [unit.id], '休眠 ' + unit.sleep, delta).visuals = delta > 0 ? ['curse'] : undefined
      }
      const changed = statusKeys.filter(key => key !== 'silencedUntil' && Boolean(unit[key]) !== Boolean(old[key]))
        .map(key => (unit[key] ? '+' : '−') + statusLabels[key])
      if (isSilenced(unit) !== isSilenced(old)) changed.push(isSilenced(unit) ? '+沉默' : '−沉默')
      if (unit.tough !== old.tough) changed.push(unit.tough ? '+坚韧' : '−坚韧')
      if (unit.attackLockedTurn !== old.attackLockedTurn && unit.attackLockedTurn === current.turn) changed.push('无法攻击')
      if (unit.stun !== old.stun) changed.push(unit.stun ? '眩晕 ' + unit.stun : '−眩晕')
      if (unit.marks?.count !== old.marks?.count) changed.push('印记 ' + (unit.marks?.count ?? 0))
      if (changed.length) {
        const direction = changed.every(label => label.startsWith('−')) ? -1 : 1
        const cue = push('status', event.sourceId, [unit.id], changed.join(' · '), direction)
        const visuals: VisualEffect[] = []
        if (!isSilenced(old) && isSilenced(unit)) visuals.push('mute')
        if (!old.block && unit.block) visuals.push('tough')
        if (old.block && !unit.block && event.type === 'DAMAGE_GUARD') visuals.push('block-break')
        if (!old.cardImmune && unit.cardImmune) visuals.push('cloak')
        if (!old.taunt && unit.taunt) visuals.push('taunt')
        if (!old.frenzy && unit.frenzy) visuals.push('frenzy')
        if (!old.cunning && unit.cunning) visuals.push('cunning')
        if (!old.tough && unit.tough) visuals.push('tough')
        if (!old.keen && unit.keen) visuals.push('keen')
        if (unit.attackLockedTurn !== old.attackLockedTurn && unit.attackLockedTurn === current.turn) visuals.push('curse')
        if ((!old.prudent && unit.prudent) || (!old.evade && unit.evade)) visuals.push('buff-gold')
        if ((unit.marks?.count ?? 0) > (old.marks?.count ?? 0)) visuals.push('mark')
        if ((unit.marks?.count ?? 0) < (old.marks?.count ?? 0)) visuals.push('debuff-down')
        if (old.stun > 0 && unit.stun === 0) visuals.push('unstun')
        if (unit.stun > old.stun) visuals.push('heavy')
        cue.visuals = visuals
      }
    }
  }
}

export function createPresentationRecorder(initial: GameState, catalog: Catalog, saved: EffectAssignments = readEffectAssignments()) {
  const assignments = fixedEffectAssignments(effectRows(catalog), saved)
  const base = battleFrame(initial)
  // A single action can generate many animation frames. Finished events from
  // before this action are immutable except for the rewind marker checked above.
  const firstActive = base.history.findIndex(e => e.status !== 'resolved' && e.status !== 'skipped')
  const settled = firstActive < 0 ? base.history : base.history.slice(0, firstActive)
  let previous = base
  const steps: PresentationStep[] = []
  const windingUp = new Set(initial.eventStack.filter(id => initial.history.some(event =>
    event.id === id && event.type === 'ATTACK' && event.stage === 'when' && !event.context.replaced)))
  const inContact = new Set(initial.eventStack.filter(id => initial.history.some(event =>
    event.id === id && event.type === 'ATTACK' && (typeof event.result?.attack === 'number' || event.result?.attack === '∞'))))
  let previousViewId = initial.pendingChoice?.eventId
  let order = 0
  const activeEvents = initial.eventStack.length ? initial.history.filter(event => initial.eventStack.includes(event.id)) : []
  const enteredAreas = new Set(activeEvents.filter(event =>
    Number(event.context.effectIndex) > 0).map(event => event.id + ':' + event.context.effectIndex))
  const streamTargets = new Map<string, string>()
  const pendingDamage = activeEvents.findLast(item => item.type === 'RECEIVE_DAMAGE' && item.targets.length > 0)
  if (pendingDamage && initial.history.some(item => item.id === pendingDamage.parentId && item.type === 'DEAL_DAMAGE')) {
    for (const area of visualContext(initial, pendingDamage, catalog, assignments).areaFrames) {
      if (isStreamSweep(area.style)) streamTargets.set(area.id, pendingDamage.targets[0])
    }
  }
  const cardActivations = new Set(activeEvents.filter(event =>
    (event.context.cardActivation || event.stage === 'resolve' && event.position > 0 && cardActivationOf(event))).map(event => event.id))
  const emittedAccents = new Set<string>()
  const observe: SettlementObserver = (current, event) => {
    if (steps.length >= presentationLimit) return
    const cues: Cue[] = []
    const push = (kind: CueKind, source: string, targets: string[], label?: string, value?: number, related = event) => {
      const cue: Cue = { kind, source, targets, label, value, order: ++order, eventId: related.id, parentId: related.parentId,
        eventType: related.type, owner: related.playerId, result: related.result && { ...related.result } }
      cues.push(cue)
      return cue
    }
    const owner = event.playerId
    const source = event.sourceId
    const target = event.targets[0]
    const fresh = event.position === 0
    if (event.type === 'SWAP_CONTROL' && event.stage === 'resolve' && fresh && typeof event.result?.controlSwapped === 'boolean') {
      const darken = push('control-swap-darken', 'system', [])
      const reveal = push('control-swap-reveal', 'system', [])
      steps.push({ frame: previous, cues: [darken] })
      previous = captureFrame(current, true, settled)
      steps.push({ frame: previous, cues: [reveal] })
      return
    }
    if (event.type === 'BATTLEFIELD_REWIND' && event.stage === 'resolve' && fresh && event.result?.rewound) {
      const obscure = push('rewind-obscure', 'system', [])
      const clear = push('rewind-clear', 'system', [], undefined,
        typeof event.result.turnRemainingMs === 'number' ? event.result.turnRemainingMs : undefined)
      steps.push({ frame: previous, cues: [obscure] })
      previous = captureFrame(current, true, settled)
      steps.push({ frame: previous, cues: [clear] })
      return
    }
    for (const defeat of defeatsInResult(current, event)) {
      const cue = push('defeat', defeat.source, [portraitAnchor(defeat.playerId)])
      cue.defeatStyle = defeat.style
      cue.owner = defeat.playerId
    }
    if (event.type === 'PLAYER_SKIN_CHANGE' && previous.players[owner].battleSkin !== current.players[owner].battleSkin) {
      push('skin-takeover', source, [portraitAnchor(owner)]).previousSkin = previous.players[owner].battleSkin
    }
    if (event.type === 'ATTACK' && event.stage === 'when') {
      windingUp.add(event.id)
      push('attack-windup', source, target ? [target] : [])
    }
    for (const id of windingUp) {
      const attack = current.history.findLast(entry => entry.id === id)
      if (attack && (attack.context.replaced || attack.status === 'skipped')) {
        windingUp.delete(id)
        push('attack-cancel', attack.sourceId, [attack.sourceId], '攻击取消', undefined, attack)
      }
    }
    if (event.type === 'ATTACK' && event.status === 'resolved' && inContact.delete(event.id)) {
      push('attack-return', source, [source])
    }
    if (event.status !== 'skipped') {
      if (event.stage === 'resolve' && event.type === 'PLACE_PLUGIN' && event.result?.destination === 'plugin' && target) {
        const plugin = (event.payload.card as Card | undefined)?.definitionId
        if (plugin) {
          const style = pluginEquipVisual(plugin, assignments)
          if (isAreaEffect(style)) {
            push('area', source, []).areas = [{ id: event.id + ':plugin', style, owner, source: target, phase: 'start' }]
          } else if (style !== 'none') push('fx', source, [target]).visuals = [style]
        }
      }
      const activation = event.stage === 'resolve' && !cardActivations.has(event.id)
        ? cardActivationOf(event)
        : undefined
      const placedCipher = fresh && event.stage === 'resolve' && event.type === 'PLACE_CIPHER' && event.result?.destination === 'cipher'
        ? current.players[owner].ciphers.find(card => card.id === event.result?.cardId) : undefined
      const parent = placedCipher && current.history.findLast(item => item.id === event.parentId)
      const alreadyShown = placedCipher && parent && (parent.type === 'PLAY_CARD' && parent.sourceId === placedCipher.id ||
        parent.type === 'CARD_EFFECT' && (parent.payload.releasedCard as Card | undefined)?.id === placedCipher.id)
      const played = activation?.card ?? playCardOf(event, previous) ?? (alreadyShown ? undefined : placedCipher)
      const definition = played && catalog.cards[played.definitionId]
      if (definition) {
        const hidden = definition.type === 'cipher' && (event.type === 'PLAY_CARD' ||
          event.type === 'PLACE_CIPHER' || !!event.payload.releasedCard)
        const cue = push('card', played.id, hidden || activation ? [] : [...event.targets], hidden ? '布置密文' : undefined)
        if (activation) {
          cardActivations.add(event.id)
          cue.owner = activation.owner
          if (activation.publicReveal) cue.cardReveal = 'everyone'
        }
        if (event.type === 'PLAY_CARD') {
          cue.handMotion = { direction: 'out', index: previous.players[owner].hand.findIndex(card => card.id === played.id) }
        }
        if (event.type === 'CARD_EFFECT' && event.payload.viewedCard) {
          cue.cardRelease = 'inspect'
          cue.cardOrigin = inspectedCardOrigin(previous, played)
        } else if (event.type === 'CARD_EFFECT' && event.payload.drawnCard) {
          cue.cardRelease = 'draw'
        }
        cue.display = previewOfCard(definition, undefined, played)
        if (hidden) {
          cue.cardReveal = 'owner'
          delete cue.result
        }
        const releaseTarget = event.targets[0]
        if (fresh && releaseTarget && (event.type === 'PLAY_CARD' && event.context.placingPlay || event.payload.releasedCard)) {
          const releaseVisual = pluginReleaseVisual(definition, assignments)
          if (isAreaEffect(releaseVisual)) {
            push('area', played.id, []).areas = [{ id: event.id + ':plugin-release', style: releaseVisual, owner,
              source: releaseTarget, phase: 'start' }]
          } else if (releaseVisual && releaseVisual !== 'none') {
            push('fx', played.id, [releaseTarget]).visuals = [releaseVisual]
          }
        }
      }
      if (fresh) {
        const known = previous.players[owner].units.find(unit => unit.id === source)
        if (event.type === 'PLAYER_DEATH' && event.result?.surrender) {
          push('surrender', source, (event.payload.teamSurrender as string[] | undefined) ?? [source], event.message)
        }
        if (event.type === 'ATTACK' && event.stage === 'resolve' && target) {
          windingUp.delete(event.id)
          inContact.add(event.id)
          push('attack', source, [target])
        }
        if (event.type === 'RECEIVE_DAMAGE' && target && (event.settledValue ?? 0) > 0) {
          const cue = push('damage', source, [target],
            '−' + (event.damageOutcome?.infinite && !event.damageOutcome.savedByTough ? '∞' : event.settledValue), event.settledValue)
          cue.attackHit = attackHitOf(current, event)
          if (event.context.cunningReduced === true) cue.cunningImpact = true
          if (event.damageOutcome?.savedByTough) cue.visuals = ['tough']
        } else if (event.type === 'RECEIVE_DAMAGE' && target && event.damageOutcome?.savedByTough) {
          push('fx', source, [target]).visuals = ['tough']
        }
        if (event.type === 'HEAL' && target && event.settledValue !== undefined) {
          push('heal', source, [target], '+' + event.settledValue, event.settledValue)
        }
        if (target && typeof event.payload.chainFrom === 'string' && (event.settledValue ?? 0) > 0 &&
            (event.type === 'RECEIVE_DAMAGE' || event.type === 'HEAL')) {
          const from = event.payload.chainFrom
          push('fx', isPlayerId(from) ? portraitAnchor(from) : from, [target], '连锁').visuals = ['chain']
        }
        if (event.type === 'DEATH' && event.result?.status === 'DORMANT') push('death', source, [source], '阵亡 · 休眠 ' + event.result.sleep)
        if (event.type === 'WAKE' && event.result?.status === 'ALIVE') push('wake', source, [source]).visuals = ['wake']
        if (event.type === 'ENTER') {
          const before = previous.players[owner].units.find(unit => unit.id === source)
          const after = current.players[owner].units.find(unit => unit.id === source)
          if (before?.status === 'NOT_DEPLOYED' && after?.status === 'ALIVE') {
            const cue = push('enter', source, [source])
            cue.replacementAnimation = unitEntryAnimation(after.definitionId, assignments)
            cue.replacement = { owner, previousUnitId: source,
              before: { artId: unitArtworkId(before, { state: previous, catalog }), concealed: true },
              after: { artId: unitArtworkId(after, { state: current, catalog }), concealed: false } }
          }
        }
        if (event.type === 'HAND_INSERT' && event.result?.destination === 'hand') {
          const isDraw = event.payload.reason === 'draw'
          if (event.payload.reason !== 'opening') {
            const index = current.players[owner].hand.findIndex(card => card.id === event.result?.cardId)
            const card = current.players[owner].hand[index]
            const from = event.payload.from as { playerId?: PlayerId; zone?: 'deck' | 'discard' | 'hand' | 'image' | 'cipher' } | undefined
            const cue = push(isDraw ? 'draw' : 'insert', isDraw ? zone(owner, 'deck')
              : from?.zone && from.playerId ? zone(from.playerId, from.zone) : source,
            [zone(owner, 'hand')], isDraw ? '抽牌' : '置入手牌')
            if (card) {
              cue.handMotion = { direction: 'in', index }
              cue.display = previewOfCard(catalog.cards[card.definitionId], undefined, card)
            }
          }
        }
        if ((event.type === 'ROLL_DICE' || event.type === 'SYSTEM_ROLL_DICE') && event.settledValue !== undefined) {
          const cue = push('dice', source, [], event.type === 'ROLL_DICE' ? event.message : undefined, event.settledValue)
          cue.dieSize = Number(event.result?.dieSize ?? 6)
          if (event.result?.swapsControl) cue.swapsControl = true
        }
        if (event.type === 'DECK_INSERT' && event.result?.destination === 'deck') {
          push('insert', source, [zone(owner, 'deck')], '置入牌堆')
        }
        if (event.type === 'TRANSFORM_CARD' && event.result?.cardId) {
          const location = event.payload.image ? 'image' : event.payload.fromDeck ? 'deck' : 'hand'
          push('fx', source, [zone(owner, location)]).visuals = ['buff-gold']
        }
        if (event.type === 'CARD_REMOVE' && event.result?.destination === 'removed') {
          const from = event.payload.from as CardSource | undefined
          const location = from?.zone === 'deck' || from?.zone === 'hand' || from?.zone === 'discard' || from?.zone === 'cipher' || from?.zone === 'image'
            ? zone(from.playerId, from.zone) : portraitAnchor(owner)
          push('fx', source, [location], '移出对局').visuals = ['curse']
        }
        if (event.type === 'DISCARD_INSERT' && (event.payload.formalDiscard || event.payload.fromTableDestroy) && event.result?.destination === 'discard') {
          const card = current.players[owner].discard.find(item => item.id === event.result?.cardId)
          if (card) {
            const origin = event.payload.from as CardSource | undefined
            const from = origin?.zone ?? (event.payload.fromDeck ? 'deck' : event.payload.fromHand ? 'hand'
              : event.payload.fromCipher ? 'cipher' : event.payload.fromDiscard ? 'discard' : 'table')
            const fromOwner = origin?.playerId ?? owner
            const cue = push('discard', card.id, [zone(owner, 'discard')], event.payload.fromTableDestroy ? '置入弃牌堆' : '弃置')
            cue.discardFrom = from
            cue.cardOrigin = event.payload.fromTableDestroy ? 'table'
              : from === 'removed' || from === 'destroyed' || from === 'table' ? fromOwner : zone(fromOwner, from)
            cue.cardReveal = from === 'deck' ? 'everyone' : from === 'cipher' || from === 'hand' ? 'opponent' : undefined
            cue.display = previewOfCard(catalog.cards[card.definitionId], undefined, card)
            const index = from === 'hand' ? previous.players[fromOwner].hand.findIndex(item => item.id === card.id) : -1
            if (index >= 0) {
              cue.discardHandIndex = index
              cue.cardOrigin = handSlot(fromOwner, index)
            }
          }
        }
        if (isTableBreak({ eventType: event.type }) && event.result?.destination === 'resolution') {
          const table = event.type === 'IMAGE_DESTROY' ? 'image' : event.type === 'CIPHER_DESTROY' ? 'cipher' : 'plugin'
          const card = (event.context.destroyedImage ?? event.context.destroyedCipher ?? event.context.destroyedPlugin) as Card | undefined
          if (card) {
            const origin = table === 'image' ? zone(owner, 'image') : card.id
            const cue = push('destroy', card.id, [origin], table === 'image' ? '摧毁影像' : table === 'cipher' ? '摧毁密文' : '摧毁插件')
            cue.cardOrigin = origin
            if (table === 'cipher') cue.cardReveal = 'opponent'
            cue.display = previewOfCard(catalog.cards[card.definitionId], undefined, card)
          }
        }
        if (event.type === 'CARD_DESTROY' && event.result?.destination === 'destroyed') {
          const card = current.players[owner].destroyed.find(item => item.id === event.result?.cardId)
          const recordedFrom = event.payload.from as CardSource | undefined
          const from = recordedFrom?.zone ?? (event.payload.fromDiscard ? 'discard'
            : event.payload.fromDeck || event.payload.cause === 'deckLimit' ? 'deck'
            : event.payload.fromCipher || event.payload.force && card && catalog.cards[card.definitionId]?.type === 'cipher' ? 'cipher'
            : 'hand')
          const fromOwner = recordedFrom?.playerId ?? owner
          const anchor = from === 'removed' || from === 'destroyed' ? fromOwner : zone(fromOwner, from)
          const cue = push('destroy', card?.id ?? source, [anchor], '销毁')
          cue.cardOrigin = from === 'hand' && !event.payload.fromHand && !recordedFrom && event.payload.cause !== 'handLimit'
            ? 'table' : anchor
          cue.cardReveal = from === 'deck' || event.payload.cause === 'handLimit' && !event.payload.fromHand && !recordedFrom
            ? 'everyone' : from === 'cipher' || (from === 'hand' && cue.cardOrigin !== 'table')
            ? 'opponent' : undefined
          if (card) {
            cue.display = previewOfCard(catalog.cards[card.definitionId], undefined, card)
            const index = previous.players[fromOwner].hand.findIndex(item => item.id === card.id)
            if (index >= 0) {
              cue.handMotion = { direction: 'out', index }
              cue.cardOrigin = handSlot(fromOwner, index)
            }
          }
        }
        if (isSkillEvent(event.type) && known && event.settledValue === 1 && !event.payload.silentSkillVisual) {
          const definition = catalog.units[known.definitionId]
          const caster = current.players[owner].units.find(unit => unit.id === source) ?? known
          const skill = typeof event.payload.skillName === 'string' ? event.payload.skillName
            : (event.payload.action as { type?: string } | undefined)?.type === 'ACTIVE_SKILL' ? '主动技能' : '被动技能'
          const cue = push('skill', source, event.targets, definition.name + ' · ' + skill)
          if (skillCastVisuals(current, event, definition.id, assignments).some(style =>
            style !== 'none' && (isAreaEffect(style) || isImpactVisual(style)))) cue.silentSkillSound = true
          cue.display = { name: definition.name, caption: skill,
            description: definition.description ?? '', tone: definition.appearance, glyph: '◇',
            unitId: unitArtworkId(caster, { state: current, catalog }), definitionId: definition.id, unitStatus: known.status }
        }
      }
      if (fresh && event.type === 'SWAP') {
        const [first, second] = (event.result?.swapped as string[] | undefined) ?? []
        const from = event.result?.from
        const to = event.result?.to
        const other = owner === 'p1' ? 'p2' : 'p1'
        const moves = event.result?.moves as Cue['move'] ?? (first && second && event.result?.exchangeAllies
          ? [{ id: first, from: owner, to: other }, { id: second, from: other, to: owner }]
          : first && typeof from === 'string' && typeof to === 'string'
            ? [{ id: first, from, to }, ...(second ? [{ id: second, from: to, to: from }] : [])] : [])
        if (moves.length) {
          const swap = push('swap', source, moves.map(move => move.id))
          swap.move = moves
          if (event.result?.aroundEdges) swap.swapAroundEdges = true
        }
      }
      if (fresh && event.type === 'LEAVE') {
        const departed = previous.players[owner].units.find(unit => unit.id === source)
        const remaining = current.players[owner].units.find(unit => unit.id === source)
        if (departed && (!remaining || (departed.status !== 'NOT_DEPLOYED' && remaining.status === 'NOT_DEPLOYED'))) {
          const destination = event.result?.destination
          const anchor = destination === 'hand' || destination === 'deck' || destination === 'discard'
            ? zone(owner, destination) : source
          const cue = push('leave', source, [anchor], catalog.units[departed.definitionId].name + ' · 退场')
          cue.replacement = { owner, previousUnitId: source,
            before: { artId: unitArtworkId(departed, { state: previous, catalog }), concealed: false },
            after: { artId: remaining && unitArtworkId(remaining, { state: current, catalog }), concealed: true } }
        }
      }
    }
    if (fresh && event.type === 'RECEIVE_DAMAGE' && target && (event.originalValue ?? 0) > 0 && (event.pendingValue ?? 1) <= 0) {
      push('guard', source, [target], '抵消', 0)
    }
    const view = current.pendingChoice
    const openedView = !!view && view.eventId !== previousViewId
    if (openedView && view.mode !== 'cipher') push('view', source, [])
    previousViewId = view?.eventId
    stateChanges(previous, current, event, catalog, push)
    const pluginTransfer = event.type === 'PLUGIN_TRANSFER' && fresh && event.stage === 'resolve' && event.status !== 'skipped' && target
    const intercept = event.type === 'RECEIVE_DAMAGE' && fresh && event.stage === 'resolve' &&
      event.status !== 'skipped' && target && Array.isArray(event.payload.damageInterceptors)
    const phaseChanged = previous.active !== current.active
    const passiveEvent = fresh && event.stage === 'resolve' && event.status !== 'skipped' &&
      (event.type === 'SKILL_RECORD' && event.payload.deathSkillBonus || event.type === 'PLAY_CARD' ||
        event.type === 'SPEND_ENERGY' || event.type === 'PLACE_CIPHER')
    if (phaseChanged || passiveEvent || cues.length || openedView || pluginTransfer || intercept || (event.type === 'CARD_EFFECT' || event.type === 'SKILL_EFFECT' ||
      (event.type === 'DEAL_DAMAGE' && fresh)) && event.stage === 'resolve' ||
      event.type === 'DAMAGE_GUARD' && fresh && event.status !== 'skipped') {
      const info = visualContext(current, event, catalog, assignments)
      if (info.entryAnimation) {
        for (const cue of cues) if (cue.kind === 'enter' && cue.replacement) cue.replacementAnimation = info.entryAnimation
      }
      if (info.replacementAnimation) {
        for (const cue of cues) {
          if (cue.kind === 'replace') cue.replacementAnimation = info.replacementAnimation
          if (cue.kind === 'skin-takeover' && info.replacementAnimation !== 'portal') {
            cue.replacementAnimation = info.replacementAnimation
            const caster = previous.players[owner].units.find(unit => unit.id === source)
            if (caster && caster.status !== 'NOT_DEPLOYED') cue.takeoverUnitArt = info.definitionId ?? caster.definitionId
          }
        }
      }
      const hitArea = info.areaFrames.findLast(area => area.phase === 'hit')
      // The cipher changes an existing damage event, so its release is a child of the hit.
      const execution = event.type === 'RECEIVE_DAMAGE' && fresh && event.stage === 'resolve'
        ? current.history.findLast(item => item.type === 'CIPHER_TRIGGER' && item.status === 'resolved' &&
          item.logCard?.definitionId === 'gods-21.3' && item.payload.observedEventId === event.id)
        : undefined
      const executionRow = execution && effectRows(catalog).find(row =>
        row.definitionId === 'gods-21.3' && row.tag === 'gods:executionEye')
      const executionChoice = executionRow && assignments[executionRow.key]
      const executionVisual = isReplacementOnly(executionChoice) ? executionRow?.defaultFx : executionChoice ?? executionRow?.defaultFx
      const executionImpact = executionVisual && executionVisual !== 'none' && !isReplacementOnly(executionVisual) &&
        !isAreaEffect(executionVisual) ? executionVisual : undefined
      const own = (id: string) => Object.values(current.players).find(player => player.units.some(unit => unit.id === id))
      const unitOf = (id: string) => own(id)?.units.find(unit => unit.id === id)
      const actingUnit = unitOf(source)
      // An aura changes the feedback for a confirmed combat event only.
      // Entering, waking and replacing a unit never count as a hit.
      const auraFeedback = (unit: Unit, fallback: VisualEffect): VisualEffect[] => {
        const style = auraVisual(catalog, assignments, unit.definitionId)
        if (style === 'none') return []
        if (isAreaEffect(style)) {
          info.areaFrames.push({ id: event.id + ':aura:' + unit.id, style, source: unit.id,
            owner: own(unit.id)?.id ?? owner, phase: 'start', target })
          return []
        }
        return [style ?? fallback]
      }
      // Only animate a passive when its combat condition has actually occurred.
      // Keep the provider as source, even if a different unit landed the hit.
      const showAura = (provider: Unit, destination: string) => {
        const key = 'aura:' + event.id + ':' + provider.id
        if (emittedAccents.has(key)) return
        emittedAccents.add(key)
        const visuals = auraFeedback(provider, 'buff-gold')
        if (visuals.length) push('fx', provider.id, [destination]).visuals = visuals
      }
      const player = current.players[owner]
      if (phaseChanged) {
        const outgoing = current.players[previous.active]
        for (const helper of auraSources(outgoing, catalog, 'offTurnImmunity')) {
          const ally = outgoing.units.find(u => u.id !== helper.id && !u.cardImmune &&
            unitKeyword(current, catalog, outgoing.id, u, 'cardImmune'))
          if (ally) showAura(helper, ally.id)
        }
      }
      if (passiveEvent && event.type === 'SKILL_RECORD' && target && actingUnit &&
        auraOf(catalog, actingUnit) === 'deathSkillRepeat') showAura(actingUnit, target)
      if (passiveEvent && event.type === 'SPEND_ENERGY' && event.result?.burdenIncreased === false) {
        const payment = event.payload.payment as {command?:string; freePlay?:boolean; freeAction?:boolean}
        if (payment?.command === 'PLAY_CARD' && !payment.freePlay && !payment.freeAction && player.burden.PLAY_CARD > 0) {
          const played = player.hand.find(c => c.id === source)
          if (played && !played.noPlayBurden && !catalog.cards[played.definitionId]?.noPlayBurden &&
            !cardAuraDiscount(player,played,catalog) && !isBurdenIncreaseBlocked(player,'PLAY_CARD') &&
            !(player.freezePhantomBurdenTurn === current.turn && played.phantom)) {
            const helper = auraSources(player,catalog,'freezePlayBurden')[0]
            if (helper) showAura(helper, zone(owner,'energy'))
          }
        }
      }
      // Never disclose a hidden debt when it enters a private hand.
      if (passiveEvent && event.type === 'PLAY_CARD' && cues.some(cue => cue.kind === 'card') &&
        previous.players[owner].hand.some(c => c.id === source && c.definitionId === 'capital-20' && c.phantom)) {
        const helper = auraSources(player,catalog,'phantomDebt')[0]
        if (helper) showAura(helper, zone(owner,'hand'))
      }
      if (passiveEvent && event.type === 'PLACE_CIPHER' && event.result?.destination === 'cipher') {
        const helper = auraSources(player,catalog,'morganaCiphers')[0]
        if (helper && previous.players[owner].hand.some(c => c.id === event.result?.cardId))
          showAura(helper, zone(owner,'cipher'))
      }
      if (openedView && view.continuation.kind === 'capitalChoice' && view.continuation.plan.choice === 'predict') {
        const predictor = unitOf(view.continuation.plan.unitId)
        if (predictor) showAura(predictor, zone(view.owner,'image'))
      }
      for (const cue of cues) {
        if (cue.kind === 'heal' && isPlayerId(cue.targets[0])) {
          const id = cue.targets[0]
          if (previous.players[id].health <= 20 && current.players[id].health > 20)
            for (const helper of auraSources(current.players[id],catalog,'healthyOwnerAttackBan')) showAura(helper,helper.id)
        }
        if (cue.kind !== 'stats' && cue.kind !== 'status') continue
        const changed = unitOf(cue.targets[0])
        const seat = own(cue.targets[0])
        if (!changed || !seat) continue
        const old = previous.players[seat.id].units.find(u => u.id === changed.id)
        if (!old || old.definitionId !== changed.definitionId || old.status !== 'ALIVE') continue
        if (changed.baseMaxHealth > old.baseMaxHealth && auraOf(catalog,changed) === 'retainHealthRecord')
          showAura(changed,changed.id)
        if (changed.silencedByViviane && !old.silencedByViviane) {
          const provider = unitAtSeat(current,opponentOf(current,seat.id,changed.id),changed.lane)
          if (provider && auraOf(catalog,provider) === 'vivianeSilence') {
            cue.visuals = cue.visuals?.filter(style => style !== 'mute')
            showAura(provider,changed.id)
          }
        }
      }
      if (actingUnit && target && cues.some(cue => cue.kind === 'attack')) {
        const defender = unitOf(target)
        if (!actingUnit.infiniteAttack) {
          const attackers = scopedEffectState(current,owner,source).players[owner]
          if (auraSources(attackers,catalog,'phantomDebt').some(w =>
            Math.abs(lanes.indexOf(w.lane)-lanes.indexOf(actingUnit.lane)) === 1)) {
            const helper = auraSources(attackers,catalog,'warrenNeighbors')[0]
            if (helper) showAura(helper,source)
          }
          if (auraOf(catalog, actingUnit) === 'burdenAttack') showAura(actingUnit, source)
          if (defender && isStunned(defender)) {
            const seat = scopedEffectState(current, owner, source).players[owner]
            for (const helper of auraSources(seat, catalog, 'attackStunned'))
              if (helper.id !== source) showAura(helper, source)
          }
        }
        if (!defender && !event.payload.forced && isPlayerId(target)) {
          const opposite = unitAtSeat(current, target, actingUnit.lane)
          if (opposite?.definitionId === 'capital-yilishabai' && !opposite.evade && unitKeyword(current,catalog,target,opposite,'evade')) {
            const helper = auraSources(scopedEffectState(current,target,opposite.id).players[target],catalog,'evelynSupport')[0]
            if (helper) showAura(helper,opposite.id)
          }
          if (opposite && !opposite.evade && auraOf(catalog, opposite) === 'alliedEvade' &&
            unitKeyword(current, catalog, target, opposite, 'evade')) showAura(opposite, opposite.id)
        }
      }
      if (target && event.type === 'RECEIVE_DAMAGE' && cues.some(cue => cue.kind === 'damage')) {
        const defender = unitOf(target)
        if (defender?.plugin && defender.plugin.durability !== null && auraOf(catalog, defender) === 'morganPlugins')
          showAura(defender, target)
        if (event.payload.damageSource === 'CARD_DAMAGE' && info.tag === 'playerCardDamage') {
          const seat = scopedEffectState(current, owner, owner).players[owner]
          for (const helper of auraSources(seat, catalog, 'extraCardDamage')) showAura(helper, portraitAnchor(owner))
          if (!seat.cardsUsedThisTurn)
            for (const helper of auraSources(seat, catalog, 'firstCardDamage')) showAura(helper, portraitAnchor(owner))
        }
      }
      if (actingUnit && event.type === 'SKILL_EFFECT' && event.stage === 'resolve' &&
        event.status !== 'skipped' && info.effectEventId === event.id) {
        if (info.tag === 'avalon:elaineGrail' && auraOf(catalog, actingUnit) === 'elaineGrail') showAura(actingUnit, zone(owner,'hand'))
        if (info.tag === 'star:cancer' && auraOf(catalog, actingUnit) === 'attackAsDice') showAura(actingUnit, portraitAnchor(owner))
      }
      if (event.type === 'DAMAGE_GUARD' && fresh && event.stage === 'resolve' && event.status !== 'skipped' &&
          event.payload.seatGuard && actingUnit && !current.players[owner].damageImmune &&
          guardsLowHealth(current.players[owner], catalog, actingUnit)) {
        const styles = auraFeedback(actingUnit, 'block-break')
        if (styles.length) push('fx', source, [portraitAnchor(owner)]).visuals = styles
      }
      const skillCaster = info.definitionId && catalog.units[info.definitionId] ? actingUnit : undefined
      const kamiizumiAttack = info.tag === 'wulin:kamiizumiAttack'
      const kamiizumiImpact = kamiizumiAttack && event.type === 'RECEIVE_DAMAGE' &&
        !event.payload.reflection && !event.payload.sweepHit && !event.payload.chainTrail && attackHitOf(current, event)?.strike
      const hitVisual = kamiizumiAttack && !kamiizumiImpact ? undefined : info.visual
      const tuned = kamiizumiAttack && !kamiizumiImpact ? undefined : info.tuned
      const visual = hitVisual === 'none' || isAreaEffect(hitVisual) || isSkillRayEffect(hitVisual) ? undefined : hitVisual
      const impactVisual = visual && isImpactVisual(visual)
      if (pluginTransfer && info.visual && info.visual !== 'none' && !isAreaEffect(info.visual)) {
        push('fx', String(event.payload.fromUnitId ?? source), [pluginTransfer]).visuals = [info.visual]
      }
      for (const cue of cues) {
        if (cue.kind === 'skill' && (impactVisual || isAreaEffect(info.visual))) cue.silentSkillSound = true
        if ((cue.kind === 'enter' || cue.kind === 'leave') && cue.replacement) continue
        // Sagittarius gains its own mark before the separately styled shot hits.
        if (info.tag === 'star:sagittarius' && cue.kind === 'status' && cue.visuals?.includes('mark')) continue
        if (info.tag === 'wulin:dart' && cue.kind !== 'damage') continue
        const damageDeath = cue.kind === 'death' && typeof event.payload.damageEventId === 'number'
        if (event.damageOutcome?.savedByTough && target && cue.visuals?.includes('tough') &&
            (cue.kind === 'damage' || cue.kind === 'fx')) {
          const defender = own(target)
          const before = defender && previous.players[defender.id].units.find(u => u.id === target)
          if (defender && before && !before.tough) {
            const seat = scopedEffectState(current, defender.id, target).players[defender.id]
            const protector = auraSources(seat, catalog, 'attackTough')[0]
            if (protector) {
              const styles = auraFeedback(protector, 'tough')
              if (protector.id !== target && styles.length && styles[0] !== 'tough') {
                cue.visuals = undefined
                push('fx', protector.id, [target]).visuals = styles
              } else cue.visuals = styles
            }
          }
        }
        if (cue.kind === 'damage') {
          const family: VisualEffect = event.payload.sweepHit ? 'sweep' : event.payload.damageSource === 'ATTACK_DAMAGE'
            ? event.payload.reflection ? 'sword' : auraOf(catalog, actingUnit) === 'heavyStrike' ? 'hammer' : 'slash'
            : event.payload.damageSource === 'CARD_DAMAGE' ? 'blast' : 'lightning'
          const damageVisual = event.payload.sweepHit ? 'sweep'
            : visual === 'sniper-scan' ? info.definitionId === 'classic-16' ? 'sniper-shot' : family : impactVisual ? visual : family
          const impacts = family === 'hammer' && !impactVisual && actingUnit
            ? auraFeedback(actingUnit, family) : [damageVisual]
          cue.visuals = [...(cue.visuals ?? []), ...(hitArea || hitVisual === 'none' ? [] : impacts)]
          if (damageVisual === family && !impactVisual && (family === 'slash' || family === 'blast' || family === 'lightning')) cue.fallbackDamageVisual = family
        }
        if (kamiizumiImpact && (cue.kind === 'damage' || cue.kind === 'guard') &&
          hitVisual && hitVisual !== 'none' && !isAreaEffect(hitVisual)) {
          cue.visuals = [...new Set([...(cue.visuals ?? []).filter(style => style !== cue.fallbackDamageVisual), hitVisual])]
          delete cue.fallbackDamageVisual
        }
        if (cue.kind === 'heal' && (cue.value ?? 0) > 0 && info.visual !== 'none') {
          cue.visuals = [visual === 'heal-gold' || visual === 'drift-heart' ? visual : 'heal-green']
        }
        if (damageDeath && event.payload.destroy) {
          const damage = current.history.findLast(item => item.id === event.payload.damageEventId)
          const attacker = damage && unitOf(damage.sourceId)
          const styles = attacker?.plugin && !attacker.keen && auraOf(catalog, attacker) === 'pietroPlugins'
            ? auraFeedback(attacker, 'keen') : ['keen' as const]
          if (attacker && styles.length && styles[0] !== 'keen') {
            push('fx', attacker.id, [source]).visuals = styles
          } else cue.visuals = [...(cue.visuals ?? []), ...styles]
        }
        if (cue.kind === 'attack-windup' && target && !event.payload.forced) {
          const defender = unitOf(target)
          const defending = own(target)
          if (defender && defending && unitKeyword(current, catalog, defending.id, defender, 'taunt')) {
            const aura = auraOf(catalog, defender)
            const styles = !defender.taunt && (aura === 'taunt' || aura === 'tauntCunning')
              ? auraFeedback(defender, 'taunt') : ['taunt' as const]
            if (styles.length) push('fx', source, [target]).visuals = styles
          }
        }
        if (cue.kind === 'attack' && actingUnit && actingUnit.attacks > 1 &&
          hasFrenzy(current, catalog, owner, actingUnit)) {
          cue.visuals = !actingUnit.frenzy && actingUnit.plugin?.card.definitionId !== 'wulin-14.1' &&
            auraOf(catalog, actingUnit) === 'isolatedFrenzy' ? auraFeedback(actingUnit, 'frenzy') : ['frenzy']
        }
        if (cue.kind === 'attack' && visual && info.tag !== 'avalon:duel' && ['slash', 'sword', 'hammer', 'sweep', 'heavy'].includes(visual)) {
          cue.visuals = [...(cue.visuals ?? []), visual]
        }
        if (cue.kind === 'stats' && visual && statVisuals.has(visual)) {
          const signSpecific = visual === 'buff-up' || visual === 'buff-gold' ? (cue.value ?? 0) > 0
            : visual === 'debuff-down' || visual === 'debuff-black' ? (cue.value ?? 0) < 0 : true
          if (signSpecific) cue.visuals = [visual]
        }
        if (visual === 'shield-handoff' && cue.visuals?.includes('tough') && ['fx', 'status'].includes(cue.kind)) {
          cue.visuals = cue.visuals.map(style => style === 'tough' ? 'shield-handoff' : style)
        }
        // A batch of derived ciphers already has one cast at the zone.
        // Its individual insertions retain their ordinary card motion.
        if (cue.kind === 'insert' && (info.tag === 'placeDerivedCipher' || info.tag === 'capital:gini') &&
          emittedAccents.has('direct:' + info.effectEventId + ':' + info.tag)) continue
        if (visual && (
          (cue.kind === 'death' && !damageDeath && !hitArea && (impactVisual || visual === 'curse')) ||
          (cue.kind === 'image' && ['repair', 'debuff-down', 'steal'].includes(visual)) ||
          (cue.kind === 'sleep' && (visual === 'curse' && (cue.value ?? 0) > 0 || visual === 'wake' && (cue.value ?? 0) < 0)) ||
          (cue.kind === 'energy' && (visual === 'buff-gold' || visual === 'steal' || visual === 'curse')) ||
          (cue.kind === 'dice' && ['buff-gold', 'lightning', 'chain'].includes(visual)) ||
          (cue.kind === 'status' && ['mark', 'cloak', 'tough', 'taunt', 'mute'].includes(visual) && cue.visuals?.includes(visual)) ||
          ((cue.kind === 'insert' || cue.kind === 'discard') && ['steal', 'sword-handoff'].includes(visual))
        )) cue.visuals = [...new Set([...(cue.visuals ?? []), visual])]
        if (executionImpact && (cue.kind === 'damage' || cue.kind === 'guard')) {
          cue.visuals = [executionImpact, ...(cue.visuals?.includes('tough') ? ['tough' as const] : [])]
          delete cue.fallbackDamageVisual
        } else if (tuned === 'none') cue.visuals = undefined
        else if (damageDeath || (isProjectileEffect(tuned) || isDriftEffect(tuned)) && cue.kind === 'attack') {
          cue.visuals = cue.visuals?.filter(visual => visual !== tuned)
        } else if (tuned && !kamiizumiImpact && !isSkillRayEffect(tuned) && (tuned !== 'sniper-scan' || cue.kind === 'sleep') && !isAreaEffect(tuned) &&
          !(skillCaster && info.tag !== 'wakeBonus' && cue.targets.includes(skillCaster.id) && impactVisual && !['damage', 'death', 'guard'].includes(cue.kind)) &&
          ['attack', 'stats', 'status', 'damage', 'heal', 'death', 'guard', 'enter', 'wake', 'leave', 'image', 'energy', 'insert', 'draw', 'discard', 'sleep', 'dice', 'fx'].includes(cue.kind)) {
          cue.visuals = [tuned]
        }
        if (info.rapidHit !== undefined && event.type === 'RECEIVE_DAMAGE' && (cue.kind === 'damage' || cue.kind === 'guard')) {
          cue.rapidHit = info.rapidHit
          if (cue.kind === 'guard' && visual) cue.visuals = [...new Set([...(cue.visuals ?? []), visual])]
        }
      }
      if (intercept && target && info.tag === 'interceptDamage' && visual === 'gold-chain') {
        const redirectedFrom = current.history.findLast(item => item.id === event.payload.replacesDamageId)?.targets[0]
        if (redirectedFrom && redirectedFrom !== target) {
          push('fx', isPlayerId(redirectedFrom) ? portraitAnchor(redirectedFrom) : redirectedFrom,
            [target]).visuals = ['gold-chain']
        }
      }
      if (!kamiizumiAttack && event.stage === 'resolve' && event.status !== 'skipped' && !event.payload.silentSkillVisual &&
        info.tag !== 'avalon:elaineGrail' && info.tag !== 'potato:undertakerWake' &&
        (event.type === 'CARD_EFFECT' || event.type === 'SKILL_EFFECT')) {
        const focus = target ?? (actingUnit ? actingUnit.id : portraitAnchor(owner))
        const accent = event.id + ':' + event.context.effectIndex
        const styled = info.tuned ?? info.visual
        // The resolver revisits the same effect after applying its changes.
        // A hit that was already attached to the stat change must not repeat.
        if (styled && styled !== 'none' && cues.some(cue => cue.visuals?.includes(styled))) emittedAccents.add(accent)
        const resolvedOnChild = info.tag === 'destroyUnit' || info.tag === 'heal'
        const search = event.context.targetSearch as TargetSearch | undefined
        const openingAccent = (styled !== undefined && styled !== 'none' && openingVisuals.has(styled) &&
          (!info.tag || !viewOpeningEffects.has(info.tag) || openedView)) ||
          (Array.isArray(event.result?.guardianRaisedFaces) && event.result.guardianRaisedFaces.length > 0)
        // These skills mutate state directly. There is no later hit to carry
        // their assignment. Keep the cast attached to the affected zone.
        const transitionTarget = info.tag === 'changePlayerSkin' ? portraitAnchor(owner)
          : info.tag === 'placeDerivedCipher' && (event.payload.markThreshold || event.payload.effectOrigin) ? zone(owner, 'cipher')
          : info.tag === 'deployReplacements' || info.tag === 'replaceSourceUnit' || info.tag === 'avalon:merlinTransform' ? source : undefined
        const directTarget = transitionTarget ?? (info.tag === 'avalon:balin' || info.tag === 'leave' && event.type === 'SKILL_EFFECT' ? focus
          : info.tag === 'wulin:smith' || info.tag === 'avalon:agravain' ||
          (info.tag === 'potato:soulAfterAttack' && previous.players[owner].handLimit !== current.players[owner].handLimit)
          ? zone(owner, 'hand')
          : info.tag === 'knight:arthurSkipDraw' || info.tag === 'avalon:pellinore' ? zone(owner, 'deck')
          : info.tag === 'avalon:morganaTurn' ? portraitAnchor(owner)
          : info.tag === 'recordSkill' || info.tag === 'knight:comboAttack' ? focus
          : info.tag === 'capital:gini' && actingUnit
            ? unitAtSeat(current,opponentOf(current,owner,source),actingUnit.lane)?.id
          : info.tag === 'setPlayerDie' || info.tag === 'capital:loadedDie' ? portraitAnchor(owner)
          : info.tag === 'knight:gaheris' ? zone(owner,'deck')
          : info.tag === 'avalon:oberon' ? zone(opponentOf(current,owner,source),'hand')
          : info.tag === 'knight:mordred' && actingUnit &&
            distinctDiscardedAudio(player,catalog) === catalog.units[actingUnit.definitionId]?.discardAudioThreshold
            ? portraitAnchor(opponentOf(current,owner,source))
          : info.tag === 'star:taurus' ? target
          : info.tag === 'star:scorpio' || info.tag === 'gods:transformLucifer' ||
            info.tag === 'gods:leviathanRelease' || info.tag === 'gods:reduceOwnSleep' ? source
          : info.tag === 'wulin:huangdongDamage'
            ? current.history.findLast(e => e.id === event.payload.observedEventId)?.targets[0] : undefined)
        const waitsForView = info.tag === 'avalon:pellinore' || info.tag === 'knight:gaheris' ||
          info.tag === 'avalon:oberon' || info.tag === 'capital:loadedDie'
        const directKey = 'direct:' + event.id + ':' + info.tag
        // Distinct stages of one threshold may address the unit, cipher zone
        // and portrait. Only coalesce identical rays on the same anchor.
        const rayTarget = transitionTarget ?? actingUnit?.id ?? portraitAnchor(owner)
        const skillRelease = 'skill-release:' + event.id + (event.payload.markThreshold ? ':' + rayTarget + ':' + styled : '')
        if (styled === 'portal' && info.definitionId === 'potato-11' && info.effectEventId === event.id && !emittedAccents.has(accent)) {
          if (!cues.some(cue => cue.visuals?.includes('portal'))) push('fx', source, [focus]).visuals = ['portal']
          emittedAccents.add(accent)
        } else if (!emittedAccents.has(skillRelease) && (transitionTarget || actingUnit || info.definitionId && catalog.cards[info.definitionId]) &&
          info.effectEventId === event.id && isSkillRayEffect(styled)) {
          push('fx', source, [rayTarget]).visuals = [styled]
          emittedAccents.add(skillRelease)
        } else if (directTarget && (!waitsForView || openedView) && styled && styled !== 'none' && !isSkillRayEffect(styled) &&
          !isAreaEffect(styled) && info.effectEventId === event.id && !emittedAccents.has(accent) && !emittedAccents.has(directKey)) {
          emittedAccents.add(directKey)
          push('fx', source, [directTarget]).visuals = [styled]
          emittedAccents.add(accent)
        } else if (!emittedAccents.has(accent) && styled === 'sniper-scan' && (search || info.tuned && target)) {
          const selection = search ?? { candidates: [target], target }
          const card = info.definitionId && catalog.cards[info.definitionId]
          const origin = actingUnit ? source : card && card.type === 'cipher' ? zone(owner, 'cipher')
            : card && card.type === 'image' ? zone(owner, 'image') : 'showcase'
          const cue = push('fx', source, [selection.target])
          cue.targetSearch = { ...selection, origin }
          emittedAccents.add(accent)
        } else if (!directTarget && !resolvedOnChild && info.tag !== 'gods:seal' && info.tag !== 'star:sagittarius' && info.tag !== 'wulin:dart' && info.tag !== 'wulin:morganTransfer' &&
          info.tag !== 'wulin:bayardPoint' &&
          (info.tag !== 'interceptDamage' || styled !== 'gold-chain') &&
          info.tag !== 'gods:executionEye' && !emittedAccents.has(accent) && styled && !isSkillRayEffect(styled) &&
          !isEquipmentHandoff(styled) && !isProjectileEffect(styled) && !isDriftEffect(styled) &&
          styled !== 'sniper-scan' && styled !== 'none' && !isAreaEffect(styled) &&
          info.effectEventId === event.id && !cues.some(cue => cue.visuals?.length) && (info.tuned || openingAccent) &&
          // A unit's point effect is displayed by the resulting hit or state change.
          // Keep deliberate cast rays and explicit area launches on their own tracks.
          (!skillCaster || focus !== skillCaster.id && !impactVisual)) {
          push('fx', source, [focus]).visuals = [styled]
          emittedAccents.add(accent)
        }
      }
      const starts = info.areaFrames.filter(area => area.phase === 'start' && !enteredAreas.has(area.id) && event.status !== 'skipped')
      for (const area of starts) {
        enteredAreas.add(area.id)
        push('area', area.source, [])
      }
      if (cues.length && info.areaFrames.length && cues.every(cue => cue.kind === 'skill' || cue.kind === 'card')) push('area', source, [])
      const changedTarget = cues.find(cue => ['stats', 'status', 'enter', 'wake', 'leave', 'sleep'].includes(cue.kind))?.targets[0]
      const frames = info.areaFrames.map(area => {
        if (openedView && isStreamSweep(area.style)) return { ...area, phase: 'paused' as const, holdForChoice: true as const }
        if (area.phase === 'start' && starts.includes(area)) return area
        if (changedTarget && (area.phase === 'continue' || area.phase === 'start') &&
          !isSweep(area.style) && !['meteor-shower', 'armageddon'].includes(area.style)) {
          return { ...area, phase: 'hit' as const, target: changedTarget }
        }
        return area.phase === 'start' ? { ...area, phase: 'continue' as const } : area
      })
      const unpositionedHits = frames.filter(area => isStreamSweep(area.style) && area.phase === 'hit' &&
        area.target && streamTargets.get(area.id) !== area.target)
      if (unpositionedHits.length && cues.length) {
        steps.push({ frame: previous, cues: [{ kind: 'area', eventId: event.id, parentId: event.parentId, eventType: event.type,
          order: cues[0].order, owner, source, targets: [], areas: frames.map(area => unpositionedHits.includes(area)
            ? { ...area, phase: 'travel' } : { ...area, phase: 'paused', target: undefined }) }] })
      }
      for (const area of frames) {
        if (isStreamSweep(area.style) && area.target && (area.phase === 'travel' || area.phase === 'hit')) {
          streamTargets.set(area.id, area.target)
        }
      }
      if (!cues.length && frames.some(area => area.phase === 'travel' || area.holdForChoice)) push('area', source, [])
      // Entering, waking or replacing a unit does not activate its passive
      // artwork. Only resolved skill and keyword changes emit those effects.
      if (cues.length && frames.length) (cues.find(cue => cue.kind === 'area') ?? cues[0]).areas = frames
    }
    previous = captureFrame(current, cues.length > 0, settled)
    if (cues.length) steps.push({ frame: previous, cues })
  }
  return { base, steps, observe: Object.assign(observe, { combatLog: true }) }
}
