import { other, type Effect, type GameState } from '../engine/model'

type Side = 'p1' | 'p2'
type TurnEnd = GameState['turnEndEffects'][number]
type Timed = NonNullable<GameState['timedEffects']>[number]
type Preset = {
  effect: Effect
  target?: 'unit' | 'alliedUnit' | 'enemyUnit'
  timing: 'ownerEnd' | 'opponentEnd' | 'currentEnd' | 'ownerStart' | 'opponentStart' | 'nextOwnerEnd' |
    'swap' | 'nextHeal' | 'turnPlay' | 'evade'
  stage?: TurnEnd['stage']
}

export const challengeDelayedCards: Record<string, Preset> = {
  'classic-15': {
    effect: { handler: 'destroyUnit', target: 'selected' }, target: 'unit', timing: 'opponentEnd',
  },
  'avalon-1': {
    effect: { handler: 'destroyUnit', target: 'selected' }, target: 'enemyUnit', timing: 'opponentEnd', stage: 'after',
  },
  'knights-1': { effect: { handler: 'knight', rule: 'cityBuild' }, timing: 'ownerEnd', stage: 'after' },
  'gods-1': {
    effect: { handler: 'gods', gods: 'relief', target: 'selected' }, target: 'unit', timing: 'currentEnd', stage: 'when',
  },
  'gods-13': {
    effect: { handler: 'gods', gods: 'rearmSword', target: 'selected' }, timing: 'currentEnd', stage: 'after',
  },
  'wulin-20': { effect: { handler: 'wulin', wulin: 'replaceDart' }, timing: 'currentEnd', stage: 'when' },
  'capital-1': {
    effect: { handler: 'modifyStats', target: 'selected', stats: { attack: 4, health: 4, untilDeath: true } },
    target: 'unit', timing: 'ownerStart',
  },
  'capital-9': { effect: { handler: 'capital', capital: 'bribeChoice' }, timing: 'opponentStart' },
  'capital-18': { effect: { handler: 'capital', capital: 'closeDebt' }, timing: 'nextOwnerEnd' },
  'yuepunk-8': { effect: { handler: 'heal', credit: 'player', amount: 12 }, timing: 'ownerStart' },
  'yuepunk-18': {
    effect: { handler: 'modifyStats', target: 'selected', stats: { attack: 1, health: 2 } },
    target: 'alliedUnit', timing: 'swap',
  },
  'gods-8': { effect: { handler: 'gods', gods: 'divineGaze' }, timing: 'nextHeal' },
  'gods-14': { effect: { handler: 'gods', gods: 'killPlayedTarget' }, timing: 'turnPlay' },
  'gods-16': { effect: { handler: 'gods', gods: 'divineGaze' }, target: 'unit', timing: 'evade' },
}

export const challengeDelayedPlayerCards = {
  'avalon-9': { timing: '对方下次回合结束', input: 'command' },
  'constellations-12': { timing: '对方下次消耗能量', input: 'command' },
  'avalon-6': { timing: '使用方下次回合开始', input: 'energy' },
  'yuepunk-5': { timing: '使用方下次回合开始' },
  'potato-14': { timing: '对方下次回合开始' },
  'potato-11': { timing: '双方各自下次回合开始' },
  'knights-7': { timing: '持续至对方回合结束' },
  'capital-12': { timing: '使用方回合结束' },
} as const satisfies Record<string, { timing: string; input?: 'command' | 'energy' }>

type PlayerPreset = { timing: string; input?: 'command' | 'energy' }
type PendingPlayerEffect = NonNullable<GameState['challengeDelayedSetup']>[number]
export const delayedPlayerPreset = (id: string): PlayerPreset | undefined =>
  Object.hasOwn(challengeDelayedPlayerCards, id)
    ? challengeDelayedPlayerCards[id as keyof typeof challengeDelayedPlayerCards] : undefined

export function validDelayedPlayerEffect(entry: PendingPlayerEffect) {
  if (!entry || entry.caster !== 'p1' && entry.caster !== 'p2') return false
  const preset = delayedPlayerPreset(entry.definitionId)
  if (!preset) return false
  if (preset.input === 'command') return entry.parameter === 'ATTACK' || entry.parameter === 'SWAP' || entry.parameter === 'PLAY_CARD'
  if (preset.input === 'energy') return typeof entry.parameter === 'string' && /^\d+$/.test(entry.parameter) && Number.isSafeInteger(Number(entry.parameter))
  return entry.parameter === undefined
}

export function prepareChallengeDelayedPlayerEffects(scene: GameState) {
  const entries = scene.challengeDelayedSetup ?? []
  delete scene.challengeDelayedSetup
  let id = Math.min(0, ...scene.turnEndEffects.map(entry => entry.id ?? 0), ...(scene.timedEffects ?? []).map(entry => entry.id))
  for (const entry of entries) {
    if (!validDelayedPlayerEffect(entry)) continue
    const owner = scene.players[entry.caster]
    const opponent = scene.players[other(entry.caster)]
    const command = entry.parameter as 'ATTACK' | 'SWAP' | 'PLAY_CARD'
    const opponentTurn = opponent.ownTurns + Number(opponent.id !== scene.active)
    switch (entry.definitionId) {
      case 'avalon-9':
        (opponent.avalonOrders ??= []).push({ id: --id, type: command, ownTurn: opponentTurn, fulfilled: false })
        break
      case 'constellations-12':
        (opponent.starPenalties ??= []).push({ id: --id, sourceId: 'challenge-delayed-' + String(-id), command, ownTurn: opponentTurn })
        break
      case 'avalon-6':
        owner.avalonNextTurnEnergy = (owner.avalonNextTurnEnergy ?? 0) + Number(entry.parameter)
        owner.avalonNextTurnOverflow = true
        break
      case 'yuepunk-5':
        owner.skipNextTurnDraw = true
        break
      case 'potato-14':
        opponent.skipNextTurnDraw = true
        break
      case 'potato-11':
        for (const player of [owner, opponent]) player.pendingExtraTurns = (player.pendingExtraTurns ?? 0) + 1
        break
      case 'knights-7':
        opponent.handEdgeLockThroughOwnTurn = Math.max(opponent.handEdgeLockThroughOwnTurn ?? 0, opponentTurn)
        break
      case 'capital-12':
        if (owner.id === scene.active) owner.skipEndSettlementTurn = scene.turn
        break
    }
  }
}

export const delayedTimingLabels: Record<Preset['timing'], string> = {
  ownerEnd: '使用方回合结束后',
  opponentEnd: '对方下次回合结束',
  currentEnd: '当前回合结束',
  ownerStart: '使用方下次回合开始',
  opponentStart: '对方下次回合开始',
  nextOwnerEnd: '使用方下个回合结束后',
  swap: '本回合换位后',
  nextHeal: '本回合下次治疗',
  turnPlay: '本回合使用牌后',
  evade: '持续至使用方下个回合',
}

export function challengeDelayedTargets(scene: GameState, definitionId: string, caster: Side) {
  const target = challengeDelayedCards[definitionId]?.target
  const seats: Side[] = target === 'alliedUnit' ? [caster] : target === 'enemyUnit' ? [caster === 'p1' ? 'p2' : 'p1'] : ['p1', 'p2']
  return target ? seats.flatMap(seat => scene.players[seat].units.map(unit => ({ seat, unit }))) : []
}

export function addChallengeDelayedEffect(scene: GameState, definitionId: string, caster: Side, target?: string): GameState {
  if (delayedPlayerPreset(definitionId)) {
    const entry = { definitionId, caster, parameter: target }
    if (!validDelayedPlayerEffect(entry) || definitionId === 'capital-12' && caster !== scene.active) return scene
    return { ...scene, challengeDelayedSetup: [...(scene.challengeDelayedSetup ?? []), entry] }
  }
  const preset = challengeDelayedCards[definitionId]
  if (!preset || (preset.target && !challengeDelayedTargets(scene, definitionId, caster).some(({ unit }) => unit.id === target))) return scene
  const { timing, effect, stage } = preset
  const effects = scene.timedEffects ?? []
  // Event sequences start at one. Authored pending effects have their own IDs.
  const id = Math.min(0, ...scene.turnEndEffects.map(entry => entry.id ?? 0), ...effects.map(entry => entry.id)) - 1
  const playerId = timing === 'opponentStart' ? other(caster) : caster
  const entry = {
    id, playerId, targetId: target ?? playerId, effect,
    sourceId: 'challenge-delayed-' + String(-id),
    origin: { kind: 'card' as const, definitionId },
  }
  if (timing === 'ownerEnd' || timing === 'opponentEnd' || timing === 'currentEnd') {
    const turnOwner = timing === 'ownerEnd' ? caster : timing === 'opponentEnd' ? other(caster) : scene.active
    return { ...scene, turnEndEffects: [...scene.turnEndEffects, { ...entry, turnOwner, stage }] }
  }
  const kind = timing === 'ownerStart' || timing === 'opponentStart' ? 'turnStart' : timing === 'nextOwnerEnd' ? 'delayedPlayerDeath' : timing
  const turn = kind === 'delayedPlayerDeath' ? scene.players[caster].ownTurns + Number(scene.active !== caster) : scene.turn
  return { ...scene, timedEffects: [...effects, { ...entry, kind, turn }] }
}

export function challengeDelayedCaster(entry: TurnEnd | Timed) {
  return entry.origin?.definitionId === 'capital-9' ? other(entry.playerId) : entry.playerId
}
