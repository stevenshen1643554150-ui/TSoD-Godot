import { isPlayerId, type GameEvent, type PlayerId } from '../engine/events'
import { other, type Card, type Catalog, type DamageSource, type EffectOrigin, type GameState } from '../engine/model'
import { sameSide, teamSeats } from '../engine/teamBattle'

import { seatNames, type PlayerNames } from './playerSkins'
const damageLabels: Record<DamageSource, string> = {
  ATTACK_DAMAGE: '攻击伤害', SKILL_DAMAGE: '技能伤害', CARD_DAMAGE: '卡牌伤害',
}

export function matchOutcome(winner: PlayerId | null, perspective: PlayerId) {
  return winner === null ? { kind: 'draw', title: '平局' } as const
    : winner === perspective ? { kind: 'win', title: '获胜' } as const : { kind: 'loss', title: '战败' } as const
}

export function matchResultDetails(state: GameState, catalog: Catalog, names: PlayerNames = seatNames): string[] {
  const { history, players } = state
  const events = new Map(history.map(item => [item.id, item]))
  const result = history.findLast(item => item.type === 'MATCH_RESULT' && item.status === 'resolved')
  const isSeat = (id: string): id is PlayerId => state.teamBattle ? isPlayerId(id) : id === 'p1' || id === 'p2'
  const fallback = state.teamBattle ? teamSeats.filter(id => !state.winner || !sameSide(state, id, state.winner))
    : state.winner ? [other(state.winner)] : ['p1', 'p2'] as const
  const defeats = result ? result.targets.filter(isSeat) : fallback
  const causes = result?.result?.causes as Partial<Record<PlayerId, number>> | undefined

  function unitName(source: GameEvent) {
    const unit = Object.values(players).flatMap(player => player.units).find(unit => unit.id === source.sourceId)
    const recorded = source.context.sourceUnitDefinitionId ?? source.payload.unitDefinitionId
    return catalog.units[typeof recorded === 'string' ? recorded : unit?.definitionId ?? '']?.name
  }

  function effectName(source: GameEvent): { kind: 'card' | 'unit'; name?: string; owner: PlayerId } | undefined {
    const seen = new Set<number>()
    for (let item: GameEvent | undefined = source; item && !seen.has(item.id); item = events.get(item.parentId ?? -1)) {
      seen.add(item.id)
      const origin = item.payload.effectOrigin as EffectOrigin | undefined
      if (origin) {
        const definition = (origin.kind === 'card' ? catalog.cards : catalog.units)[origin.definitionId]
        return { kind: origin.kind, name: definition?.name, owner: item.playerId }
      }
      if (item.type === 'SKILL_EFFECT') return { kind: 'unit', name: unitName(item), owner: item.playerId }
      if (item.type !== 'CARD_EFFECT' && item.type !== 'PLAY_CARD') continue
      const data = item.payload
      const player = players[item.playerId]
      const sourceId = item.sourceId
      const tagged = (data.card ?? data.releasedCard ?? data.drawnCard ?? data.viewedCard ?? data.discardAfter ?? item.context.card) as Card | undefined
      const card = tagged ?? [player.image?.card, ...player.discard, ...player.destroyed, ...state.removedCards.map(entry => entry.card)]
        .find(card => card?.id === sourceId)
      if (card) return { kind: 'card', name: catalog.cards[card.definitionId]?.name, owner: item.playerId }
    }
  }

  return defeats.map(id => {
    if (Array.isArray(result?.result?.disconnectForfeits) && result.result.disconnectForfeits.includes(id)) return names[id] + '断线超时，判负。'
    const causeId = causes?.[id]
    const cause = causeId === undefined ? history.findLast(item => item.playerId === id && item.status === 'resolved' &&
      (item.type === 'PLAYER_DEATH' || (item.type === 'DRAW' && item.result?.emptyDeck))) : events.get(causeId)
    if (cause?.type === 'DRAW' && cause.result?.emptyDeck) return names[id] + '因抽牌时牌堆耗尽而落败。'
    if (cause?.result?.surrender) return names[id] + '举起白旗，投降。'

    const impactId = cause?.payload.damageEventId
    const impact = (typeof impactId === 'number' ? events.get(impactId) : undefined) ??
      history.findLast(item => item.damageOutcome?.targetId === id && item.damageOutcome.kill?.cause === 'playerDefeat')
    const damage = impact?.damageOutcome
    if (impact && damage?.kill?.cause === 'playerDefeat') {
      const owner = isSeat(damage.sourceId) ? damage.sourceId : impact.playerId
      const card = damage.damageSource === 'CARD_DAMAGE' ? effectName(impact) : undefined
      const source = damage.damageSource === 'CARD_DAMAGE' ? card?.name : unitName(impact)
      const from = names[owner] + (source ? '的「' + source + '」' : '')
      const label = damage.damageSource ? damageLabels[damage.damageSource] : '伤害'
      return names[id] + '受到' + from + '造成的 ' + damage.lifeLost + ' 点' + label + '而落败。'
    }
    if (cause?.type === 'PLAYER_DEATH') {
      const effect = effectName(cause)
      if (effect?.kind === 'card') {
        return names[id] + '被' + names[effect.owner] + (effect.name ? '的「' + effect.name + '」' : '的') + '牌效直接消灭。'
      }
      const source = effect?.name ?? unitName(cause)
      if (source) return names[id] + '被「' + source + '」的技能直接消灭。'
    }
    return names[id] + '死亡。'
  })
}
