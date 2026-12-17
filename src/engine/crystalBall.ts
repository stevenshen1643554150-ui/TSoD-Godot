import { noteDeckDeparture } from './deckKnowledge'
import type { PlayerId, SeatMap } from './events'
import type { Card, GameState, Player } from './model'
import type { ViewOption } from './view'
import { unscopedEffectState } from './teamBattle'

export const crystalBallId = 'avalon-crystal-ball'
export const observedMerlinId = 'avalon-merlin-observer'
export const crystalBallOptions = [
  { id: 'rewind', kind: 'text', label: '回溯战场', action: 'confirm',
    artwork: 'avalon/crystal-ball.option1', file: '魔法水晶球·选项1' },
  { id: 'discard-record', kind: 'text', label: '遗弃记录', action: 'cancel',
    artwork: 'avalon/crystal-ball.option2', file: '魔法水晶球·选项2' },
] as const satisfies readonly (ViewOption & { file: string })[]

type Battlefield = Pick<Player, 'health' | 'maxHealth' | 'battleSkin' | 'block' | 'taunt' | 'cunning' | 'tough' |
  'cardImmune' | 'damageImmune' | 'chain' | 'displayKeywords' | 'cardDamageBonus' | 'units' | 'slots' |
  'image' | 'ciphers' | 'mutedCipherIds'>

function battlefieldOf(player: Battlefield): Battlefield {
  const { health, maxHealth, battleSkin, block, taunt, cunning, tough, cardImmune, damageImmune, chain,
    displayKeywords, cardDamageBonus, units, slots, image, ciphers, mutedCipherIds } = player
  return { health, maxHealth, battleSkin, block, taunt, cunning, tough, cardImmune, damageImmune, chain,
    displayKeywords, cardDamageBonus, units, slots, image, ciphers, mutedCipherIds }
}

type LegacyCrystalBallRecord = {
  turn: number
  turnRemainingMs?: number
  sourceId: string
  players: SeatMap<Battlefield>
  timedEffects: NonNullable<GameState['timedEffects']>
  turnEndEffects: GameState['turnEndEffects']
  position?: undefined
}

type RewindPosition = Pick<GameState, 'round' | 'active' | 'randomState' | 'removedCards' | 'skillRecorders' | 'controlSwapped' | 'puzzle'> & {
  historyIds: number[]
  otherRecord?: CrystalBallRecord
  teamRecords?: Partial<Record<PlayerId, CrystalBallRecord>>
}

export type CrystalBallRecord = LegacyCrystalBallRecord | (Omit<LegacyCrystalBallRecord, 'players' | 'position'> & {
  players: GameState['players']
  position: RewindPosition
})

function fieldCards({ image, ciphers, units }: Battlefield) {
  return [...ciphers, ...(image ? [image.card] : []), ...units.flatMap(unit => unit.plugin ? [unit.plugin.card] : [])]
}

function battlefieldIds(players: SeatMap<Battlefield>) {
  return new Set<string>(['p1', 'p2', ...Object.values(players).flatMap(player =>
    [...player.units.map(unit => unit.id), ...fieldCards(player).map(card => card.id)])])
}

export function recordCrystalBall(state: GameState, owner: PlayerId, sourceId: string, cardId = sourceId) {
  state = unscopedEffectState(state)
  const otherOwner = owner === 'p1' ? 'p2' : 'p1'
  const { turn, players, timedEffects = [], turnEndEffects, round, active, randomState, removedCards,
    skillRecorders, controlSwapped, puzzle } = state
  const record = structuredClone({
    turn, sourceId, players, timedEffects, turnEndEffects,
    position: { round, active, randomState, removedCards, skillRecorders, controlSwapped, puzzle,
      historyIds: state.history.filter(event => !event.rewound).map(event => event.id) },
  })
  const play = state.history.findLast(event => event.type === 'PLAY_CARD' && event.sourceId === sourceId &&
    event.playerId === owner && state.eventStack.includes(event.id) && !event.context.replacedPlay)
  const turnRemainingMs = play?.payload.turnRemainingMs ?? state.history.findLast(event =>
    typeof event.payload.turnRemainingMs === 'number' && state.eventStack.includes(event.id))?.payload.turnRemainingMs
  const player = record.players[owner]
  // The card itself may still be in resolution, or in hand during a forced release.
  const usedCard = player.hand.find(card => card.id === cardId) ?? (play?.context.card as Card | undefined)
  if (usedCard) {
    player.hand = player.hand.filter(card => card.id !== cardId)
    if (!player.discard.some(card => card.id === cardId)) player.discard.push(structuredClone(usedCard))
  }
  if (play) player.cardsUsedThisTurn = (player.cardsUsedThisTurn ?? 0) + 1
  const otherRecord = state.crystalBallRecords?.[otherOwner]
  const teamRecords = state.teamBattle ? { ...state.crystalBallRecords } : undefined
  if (teamRecords) delete teamRecords[owner]
  ;(state.crystalBallRecords ??= {})[owner] = {
    ...record, ...(typeof turnRemainingMs === 'number' && { turnRemainingMs }),
    position: { ...record.position, ...(teamRecords ? { teamRecords } : { otherRecord }) },
  }
}

function retainCardKnowledge(restored: Player, current: Player, seats: readonly PlayerId[]) {
  const deck = new Map(restored.deck.map(card => [card.id, card.definitionId]))
  for (const seat of seats) {
    for (const note of current.deckKnowledge?.[seat] ?? []) {
      if (!note.cardId || deck.get(note.cardId) !== note.definitionId) continue
      const knowledge = (restored.deckKnowledge ??= {})[seat] ??= []
      const existing = knowledge.find(item => item.cardId === note.cardId && item.definitionId === note.definitionId)
      if (!existing) knowledge.push({ ...note })
      else if (note.public) existing.public = true
    }
  }
  const cards = new Map([...restored.deck, ...restored.hand].map(card => [card.id, card]))
  for (const known of current.merlinKnowledge ?? []) {
    const card = cards.get(known.id)
    if (card?.definitionId !== known.definitionId) continue
    const memory = restored.merlinKnowledge ??= []
    if (!memory.some(item => item.id === known.id && item.definitionId === known.definitionId)) memory.push(known)
  }
}

export function restoreCrystalBall(state: GameState, record: CrystalBallRecord, owner: PlayerId, rewindEventId: number) {
  if (record.position) {
    const { otherRecord, teamRecords, historyIds, ...position } = record.position
    const seats = Object.values(state.players).map(player => player.id)
    for (const seat of seats) retainCardKnowledge(record.players[seat], state.players[seat], seats)
    Object.assign(state, position, { turn: record.turn, players: record.players,
      timedEffects: record.timedEffects, turnEndEffects: record.turnEndEffects,
      crystalBallRecords: teamRecords ?? (otherRecord ? { [owner === 'p1' ? 'p2' : 'p1']: otherRecord } : {}) })
    const recorded = new Set(historyIds)
    for (const event of state.history) {
      if (event.id === rewindEventId || event.type === 'BATTLEFIELD_REWIND') continue
      if (recorded.has(event.id)) delete event.rewound
      else event.rewound = true
    }
    return
  }
  restoreLegacyBattlefield(state, record)
}

function restoreLegacyBattlefield(state: GameState, record: LegacyCrystalBallRecord) {
  const sameTurn = record.turn === state.turn
  const current: SeatMap<Battlefield> = { p1: battlefieldOf(state.players.p1), p2: battlefieldOf(state.players.p2) }
  const affected = battlefieldIds(current)
  for (const id of battlefieldIds(record.players)) affected.add(id)
  const restored = new Set(Object.values(record.players).flatMap(fieldCards).map(card => card.id))
  const outsideSnapshot = (card: Card) => !restored.has(card.id)
  for (const player of Object.values(state.players)) {
    const departing = fieldCards(current[player.id]).filter(outsideSnapshot)
    const recalledFromDeck = player.deck.filter(card => restored.has(card.id))
    player.deck = player.deck.filter(outsideSnapshot)
    for (const card of recalledFromDeck) noteDeckDeparture(player, card)
    player.hand = player.hand.filter(outsideSnapshot)
    player.discard = [...player.discard.filter(outsideSnapshot), ...departing]
    player.destroyed = player.destroyed.filter(outsideSnapshot)
    Object.assign(player, battlefieldOf(record.players[player.id]))
    if (sameTurn) continue
    for (const unit of player.units) {
      if (unit.skillUses) unit.skillUses.turn = 0
      delete unit.triggerUses
      if (unit.attackLockedTurn !== undefined && unit.attackLockedTurn <= state.turn) {
        delete unit.attackLockedTurn
        if (unit.effectOrigins) delete unit.effectOrigins.attackLock
      }
      if (unit.silencedThroughTurn !== undefined && unit.silencedThroughTurn <= state.turn) {
        delete unit.silencedThroughTurn
        if (!unit.silencedUntil && !unit.silencedUntilCleanse && !unit.silencedByPlugin && !unit.silencedByViviane && unit.effectOrigins) {
          delete unit.effectOrigins.silence
        }
      }
    }
  }
  state.removedCards = state.removedCards.filter(entry => outsideSnapshot(entry.card))
  state.timedEffects = [
    ...(state.timedEffects ?? []).filter(effect => !affected.has(effect.targetId)),
    ...record.timedEffects.filter(effect => sameTurn || !['swap', 'nextHeal', 'turnPlay'].includes(effect.kind) || effect.turn >= state.turn),
  ]
  state.turnEndEffects = [
    ...state.turnEndEffects.filter(effect => !affected.has(effect.targetId)),
    ...record.turnEndEffects.filter(effect => sameTurn || effect.recurring || effect.turnOwner !== state.active),
  ]
}
