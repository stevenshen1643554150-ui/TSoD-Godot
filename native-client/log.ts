import { isPlayerId, type PlayerId } from '../src/engine/events'
import { controlledSide, eventsWithControl, type Catalog, type GameState } from '../src/engine/model'
import { sameSide } from '../src/engine/teamBattle'
import { battleOutcomeRows, damageLogCard, damageLogImpacts, damageLogKind, describeDamageLog, describeLogEvent,
  indexLogEvents, isBattleLogRow, logCardOf, logEvents, logGroups, logImpacts, logKindList, logTurnOwners, logTurnTint,
  logUnitOf, openingHandLogIds, type LogKind } from '../src/ui/battleLog'
import { unitArtworkId } from '../src/ui/unitArtworkId'
import type { PlayerNames } from '../src/ui/playerSkins'
import { boardSeats, defaultNames } from './boardProjection'

export { defaultHiddenLogTypes, normalizeHiddenLogTypes } from '../src/ui/battleLog'
export const logFilters = logKindList.map(kind => ({ kind, name: logEvents[kind][0], group: logGroups[logEvents[kind][1]] }))
export type NativeLogFilters = LogKind[]

export function battleLog(state: GameState, catalog: Catalog, hidden: LogKind[], perspective: PlayerId = 'p1',
  playerNames: PlayerNames = defaultNames, publicView = false) {
  const disabled = new Set(hidden)
  const index = indexLogEvents(state.history)
  const damageKind = damageLogKind(disabled)
  const outcome = battleOutcomeRows(index, disabled)
  const openingIds = openingHandLogIds(state.history)
  const owners = logTurnOwners(state.history, state.active)
  const seats = boardSeats(state)
  const visible = new Set([...seats, ...seats.flatMap(seat => state.players[seat].units
    .filter(unit => (!publicView && seat === perspective) || unit.status !== 'NOT_DEPLOYED').map(unit => unit.id))])
  const units = seats.flatMap(seat => state.players[seat].units)
  const faceOf = (id: string, privateViewer: PlayerId = perspective) => {
    if (isPlayerId(id)) return sameSide(state, id, privateViewer) ? 'avatar' : 'opponent-avatar'
    const unit = units.find(unit => unit.id === id)
    if (unit && ((!publicView && state.players[privateViewer].units.includes(unit)) || unit.status !== 'NOT_DEPLOYED')) {
      return unitArtworkId(unit, { state, catalog })
    }
    return ''
  }
  return [...eventsWithControl(state.history, state.controlSwapped)].flatMap(({ event, swapped }) => {
    if (outcome.suppressed.has(event.id) || !isBattleLogRow(event, openingIds)) return []
    const viewer = swapped !== !!state.controlSwapped ? controlledSide({ controlSwapped: true }, perspective) : perspective
    const names = swapped ? { ...playerNames, p1: playerNames.p2, p2: playerNames.p1 } : playerNames
    const damage = outcome.rows.get(event.id)
    if (event.type === 'RECEIVE_DAMAGE' && (!damage || !damageKind)) return []
    const audience = publicView ? undefined : viewer
    const card = damage ? damageLogCard(event, damage.action, audience, catalog) : logCardOf(event, audience, catalog)
    const kind = damage?.kind ?? damageKind
    const line = damage && kind ? { kind, text: describeDamageLog(damage, kind, names, state, catalog, audience, false, card) }
      : describeLogEvent(event, audience, names, catalog)
    if (!line || disabled.has(line.kind)) return []
    const impacts = damage ? damageLogImpacts(damage, visible) : logImpacts(index, event.id, audience, visible)
    const actor = logUnitOf(event, state, audience) ?? event.playerId
    const source = damage?.action?.sourceId || event.sourceId
    const turnTint = logTurnTint(state, viewer, owners.get(event.id) ?? state.active)
    const art = card?.definitionId || faceOf(source, viewer) || faceOf(actor, viewer)
    const artSeat = card ? undefined : isPlayerId(source) ? source : !faceOf(source, viewer) && isPlayerId(actor) ? actor : undefined
    const targets = damage ? [...new Set([...damage.targets.keys(), ...(damage.effects?.keys() ?? [])])]
      .filter(id => visible.has(id)).map(id => ({
        id, art: faceOf(id, viewer), amount: damage.targets.get(id)?.amount, labels: damage.effects?.get(id)?.labels ?? [],
      })) : []
    return [{ id: event.id, placement: outcome.placements.get(event.id) ?? event.id, text: line.text,
      kind: line.kind, turnTint, art, artSeat, targets, impacts }]
  }).sort((a, b) => a.placement - b.placement)
}
