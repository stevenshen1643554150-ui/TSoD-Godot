import { isPlayerId, type GameEvent, type PlayerId } from '../../engine/events'
import type { Effect, EffectOrigin, GameState } from '../../engine/model'

export type DefeatStyle = 'slash' | 'scythe' | 'skill-beam' | 'card-beam' | 'burst' | 'mordred' | 'virgo' | 'black-hole'
type Defeat = { playerId: PlayerId; source: string; style: DefeatStyle }
export const isDeployedDefeatSource = (state: Pick<GameState, 'players'>, source: string) =>
  Object.values(state.players).some(player => player.units.some(unit => unit.id === source && unit.status !== 'NOT_DEPLOYED'))

const mordredActionMs = 3310
const mordredBeats = [.24, .295, .35, .405, .46, .515, .57] as const
const cutLead = .018
const cutSpan = .095
const mordredLastCutEnd = (mordredBeats[6] - cutLead + cutSpan) * mordredActionMs
const mordredShatterAt = mordredLastCutEnd + 1500
const mordredDuration = mordredShatterAt + 840
export const mordredActionShare = mordredActionMs / mordredDuration
export const mordredCuts = mordredBeats.map(beat => beat * mordredActionShare)
export const mordredCutLead = cutLead * mordredActionShare
export const mordredCutSpan = cutSpan * mordredActionShare
export const mordredAngles = [-29, 213, -54, 196, 55, 166, -38] as const
export const mordredShatter = mordredShatterAt / mordredDuration
// Even without a source rising, leave 340ms to focus the defeated seat.
const mordredIntro = mordredCuts[0] - mordredCutLead - 340 / mordredDuration
export function mordredTimeline(skipRise = false) {
  const start = skipRise ? mordredIntro : 0
  const span = 1 - start
  return { actionShare: mordredActionShare / span, cutSpan: mordredCutSpan / span,
    cuts: mordredCuts.map(beat => (beat - start) / span), lead: mordredCutLead / span,
    shatter: (mordredShatter - start) / span }
}
const virgoDuration = 3950
const virgoHitAt = 1490
const virgoHoldMs = 1000
const virgoFadeMs = 830
export const virgoImpact = virgoHitAt / virgoDuration
export const virgoHold = (virgoHitAt + virgoHoldMs) / virgoDuration
export const virgoBeamEnd = (virgoHitAt + virgoHoldMs + virgoFadeMs) / virgoDuration

// Shared by the stroke, debris, contact sound and cinematic recoil.
export const slashContact = .24
export const slashBreak = .63
export const beamContact = .29
export const burstContact = .34
export const blackHoleSwallow = .71
export const blackHoleClose = .76

// Ordinary finishes stay brief. Deck exhaustion and signature kills get
// a longer build-up. Accelerated playback compresses only the excess.
const finishTimes: Record<DefeatStyle,number> = {
  slash: 2100, burst: 2300, 'card-beam': 2500, 'skill-beam': 2700,
  scythe: 3600, virgo: virgoDuration, 'black-hole': 4250, mordred: mordredDuration,
}
export function defeatDuration(style: DefeatStyle = 'burst', skipRise = false) {
  return style === 'mordred' && skipRise ? mordredDuration * (1-mordredIntro) : finishTimes[style]
}

export function pacedDefeat(duration: number, factor: number) {
  return factor <= 0 ? 0 : Math.min(5000, 2000 + Math.max(0,duration-2000)*factor)
}

// Fraction of the square portrait between the two ends of the cut.
export const defeatCutRise = .54

export function defeatSlashLine(target: { x: number; y: number }, viewport: { width: number; height: number }, count = 1) {
  // A full diagonal on a split stage can pass through another player's face.
  if (count > 1) {
    const run = Math.min(viewport.width / (count === 2 && viewport.height > viewport.width ? 2 : 4),
      viewport.height / ((count > 2 || viewport.height > viewport.width ? 4 : 2) * defeatCutRise)) * .87
    return { left: target.x - run, top: target.y + run * defeatCutRise,
      width: 2 * run * Math.hypot(1, defeatCutRise), rotate: -Math.atan(defeatCutRise) + 'rad' }
  }
  const leading = Math.min(target.x, (viewport.height - target.y) / defeatCutRise)
  const trailing = Math.min(viewport.width - target.x, target.y / defeatCutRise)
  return {
    left: target.x - leading, top: target.y + leading * defeatCutRise,
    width: (leading + trailing) * Math.hypot(1, defeatCutRise),
    rotate: -Math.atan(defeatCutRise) + 'rad',
  }
}

export function defeatsInResult(state: Readonly<GameState>, result: Readonly<GameEvent>): Defeat[] {
  if (result.type !== 'MATCH_RESULT' || result.stage !== 'resolve' || result.position !== 0) return []
  const causes = result.result?.causes as Partial<Record<PlayerId, number>> | undefined
  if (!causes) return []
  const events = new Map(state.history.map(event => [event.id, event]))
  const skill = (id: PlayerId, source: string): Defeat =>
    Object.values(state.players).some(player => player.units.some(unit => unit.id === source && unit.status !== 'NOT_DEPLOYED'))
      ? { playerId: id, source, style: 'skill-beam' } : { playerId: id, source: id, style: 'burst' }
  const card = (id: PlayerId, owner: PlayerId): Defeat => owner === id
    ? { playerId: id, source: id, style: 'burst' } : { playerId: id, source: owner, style: 'card-beam' }

  return result.targets.flatMap(id => {
    if (!isPlayerId(id) || !state.players[id]) return []
    const cause = events.get(causes[id] ?? -1)
    if (cause?.result?.surrender) return []
    if (cause?.type === 'DRAW' && cause.result?.emptyDeck) return [{ playerId: id, source: id, style: 'scythe' } satisfies Defeat]
    const damage = events.get(Number(cause?.payload.damageEventId))?.damageOutcome
    if (damage?.kill?.cause === 'playerDefeat') {
      if (damage.damageSource === 'ATTACK_DAMAGE') return [{ playerId: id, source: damage.sourceId, style: 'slash' } satisfies Defeat]
      if (damage.damageSource === 'SKILL_DAMAGE') return [skill(id, damage.sourceId)]
      if (damage.damageSource === 'CARD_DAMAGE' && isPlayerId(damage.sourceId)) return [card(id, damage.sourceId)]
    }
    const seen = new Set<number>()
    for (let event = cause; event && !seen.has(event.id); event = events.get(event.parentId ?? -1)) {
      seen.add(event.id)
      const origin = event.payload.effectOrigin as EffectOrigin | undefined
      if (origin?.kind === 'card' || event.type === 'CARD_EFFECT' || event.type === 'PLAY_CARD') return [card(id, event.playerId)]
      if (cause?.type === 'PLAYER_DEATH' && event.type === 'SKILL_EFFECT' && cause.sourceId === event.sourceId) {
        const effects = event.payload.effects as Effect[] | undefined
        if (effects?.some(effect => effect.handler === 'knight' && effect.rule === 'mordred'))
          return [{ playerId: id, source: event.sourceId, style: 'mordred' } satisfies Defeat]
        if (effects?.some(effect => effect.handler === 'star' && effect.star === 'virgoFinish'))
          return [{ playerId: id, source: event.sourceId, style: 'virgo' } satisfies Defeat]
      }
      if (origin?.kind === 'unit' || event.type === 'SKILL_EFFECT') return [skill(id, event.sourceId)]
    }
    return [{ playerId: id, source: id, style: 'burst' } satisfies Defeat]
  })
}

// Keep the initial frame at the HUD anchor, then give the portrait and
// blade room to separate even when a team avatar is only 23 CSS pixels.
export function defeatStage(target: { x:number; y:number }, size: number, bounds: { width:number; height:number }, index=0, count=1, slash=false, singleTop=false) {
  const {width,height} = bounds
  const cols = count === 1 || (count === 2 && height > width) ? 1 : 2
  const rows = Math.ceil(count / cols)
  const w = width/cols, h = height/rows
  const offset = count === 3 && singleTop ? index + 1 : index
  const x = count === 3 && index === (singleTop ? 0 : 2) ? width/2 : (offset%cols+.5)*w
  const y = (Math.floor(offset/cols)+.5)*h
  const reach = Math.min(h*.275,w*.178,580)
  const portrait = Math.min(Math.min(w,h)*.26, Math.max(Math.min(w,h)*(slash ? .212 : .164), size))
  return {
    x, y, portrait, dx:target.x-x, dy:target.y-y, scale:size/portrait,
    style: {
      '--finish-x': x+'px', '--finish-y': y+'px', '--reaper-reach': reach+'px',
      '--portrait-size': portrait+'px',
    }
  }
}
