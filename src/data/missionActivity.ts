import type { PlayerId } from '../engine/events'
import { controlledSide, eventsWithControl, other, type GameState } from '../engine/model'
import { eligibleMatchGold } from './matchRewards'
import { publishedMatchRewards } from './publishedContent'
import { missionCardTypes, type MissionActivity } from './missions'

export function missionActivity(state: GameState, finalSide: PlayerId, surrenderRewardRound = publishedMatchRewards.surrenderRewardRound): MissionActivity {
  const activity: MissionActivity = { matches: 0, wins: 0, kills: 0, cards: 0, heroHeal: 0, heroDamage: 0,
    alliedHeal: 0, enemyDamage: 0, destroyed: 0, left: 0, transformed: 0, deckOut: 0, energy: 0, audio: 0, nonAudio: 0, types: 0 }
  if (state.phase !== 'ended' || state.eventsHalted || !eligibleMatchGold(state, surrenderRewardRound)) return activity
  const history = state.history
  const controller = controlledSide(state, finalSide)
  const byId = new Map(history.map(event => [event.id, event]))
  const result = history.findLast(event => event.type === 'MATCH_RESULT' && event.status === 'resolved')
  const causes = result?.result?.causes as Partial<Record<PlayerId, number>> | undefined
  activity.matches = 1
  activity.wins = Number(state.winner === finalSide)

  for (const { event, swapped } of eventsWithControl(history, state.controlSwapped)) {
    if (event.rewound || event.status !== 'resolved') continue
    const seat = swapped ? other(controller) : controller
    const enemy = other(seat)
    const amount = Math.max(0, event.settledValue ?? 0)
    const target = event.targets[0]
    switch (event.type) {
      case 'DEATH': {
        if (event.playerId !== enemy || event.result?.status !== 'DORMANT') break
        const parent = event.parentId === null ? undefined : byId.get(event.parentId)
        if (parent?.playerId === seat && ['RECEIVE_DAMAGE', 'LOSE_HEALTH', 'SET_LOST_HEALTH', 'SKILL_EFFECT', 'CARD_EFFECT'].includes(parent.type)) {
          activity.kills++
        }
        break
      }
      case 'PLAY_CARD': {
        if (event.playerId !== seat || event.context.replacedPlay) break
        const type = event.result?.cardType
        if (type !== 'audio' && type !== 'image' && type !== 'cipher' && type !== 'plugin') break
        activity.cards++
        activity.types |= missionCardTypes[type]
        if (type === 'audio') activity.audio++
        else activity.nonAudio++
        break
      }
      case 'HEAL':
        if (target === seat) activity.heroHeal += amount
        if (target === seat || event.context.healedOwner === seat) activity.alliedHeal += amount
        break
      case 'RECEIVE_DAMAGE':
        if (target === enemy) activity.heroDamage += amount
        if (target === enemy || event.context.damagedOwner === enemy) activity.enemyDamage += amount
        break
      case 'SPEND_ENERGY':
        if (event.playerId === seat) activity.energy += amount
        break
      case 'CARD_DESTROY': case 'IMAGE_DESTROY':
        if (event.result?.destination === 'destroyed') activity.destroyed++
        break
      case 'LEAVE':
        if (event.result?.status === 'NOT_DEPLOYED') activity.left++
        break
      case 'REPLACE_UNIT': case 'CARD_EFFECT': {
        const { replacedUnitId, before, after } = event.result ?? {}
        if (typeof replacedUnitId === 'string' && typeof before === 'string' && typeof after === 'string' && before !== after) {
          activity.transformed++
        }
        break
      }
      case 'DRAW':
        if (event.result?.emptyDeck && causes?.[event.playerId] === event.id) activity.deckOut++
        break
    }
  }
  return activity
}
