import type { BattleTone, HitWeight } from '../clickSound'
import { beamContact, burstContact, slashBreak, slashContact, blackHoleClose, isDeployedDefeatSource, mordredTimeline, virgoBeamEnd, virgoImpact, type DefeatStyle } from './defeat'
import { impactForDamage } from './impactMotion'
import { areasInStep, soundForCue, soundOffsetForCue, type Cue, type PresentationStep } from './records'
import { areaImpact } from './VfxVisual'
import { flourishBeats } from './CrossingCuts'
import { ejectionContactBeat } from './EjectReplacement'
import { earthDashBeat, earthImpactBeat } from './EarthReplacement'
import { daggerFlightShare, daggerGlintBeat, daggerUnsheatheBeat, isProjectileEffect, isStreamSweep, projectileContact,
  createSpotlightFlashBeats, rappelImpactBeat, spotlightIntensity, windowBreakBeat, windowImpactBeat, type ReplacementAnimation, type VisualEffect } from './visualEffects'

export type BattleSound = { tone: BattleTone; position: number; sustainedSeconds?: number; weight?: HitWeight; gain?: number }

export const visualSound = {
  claw: 'claw-hit', slash: 'metal-cut', sword: 'blade-heavy', arrow: 'arrow-hit', hammer: 'hammer-hit', blast: 'blast-hit',
  'large-blast': 'large-blast-hit', 'mushroom-blast': 'mushroom-blast-hit',
  laser: 'fx-laser', 'sniper-scan': 'fx-scan', 'sniper-shot': 'arrow-hit',
  meteor: 'stone-hit', fire: 'fx-fire', ice: 'fx-ice', poison: 'fx-poison', lightning: 'fx-lightning', 'quake-fissure': 'fx-earth',
  'judgement-lightning': 'fx-lightning', 'execution-lightning': 'match-thunder', 'rising-cross-cuts': 'impact', 'fist-stamp': 'stone-hit', 'crimson-cut': 'metal-cut', 'alternating-arrows': 'fx-shift',
  'sword-handoff': 'fx-handoff-sword', 'shield-handoff': 'fx-handoff-shield',
  'dagger-draw': 'dagger-unsheathe',
  portal: 'portal-open',
  'fang-bite': 'beast-growl',
  'throw-dirt-bomb': 'throw-bomb-hit', 'throw-egg': 'throw-egg-hit', 'throw-cake': 'throw-cake-hit',
  'throw-beer': 'throw-beer-hit', 'throw-hammer': 'throw-hammer-hit', 'throw-slipper': 'throw-slipper-hit',
  'rapid-burst': 'rapid-burst',
  'drift-heart': 'drift-heart', 'drift-soul': 'drift-soul',
  'heal-green': 'heal', 'heal-gold': 'fx-gold', steal: 'fx-shift', mark: 'fx-mark',
  'buff-gold': 'fx-gold', 'buff-up': 'fx-mark', 'debuff-black': 'fx-curse', 'debuff-down': 'fx-mute',
  mute: 'fx-mute', 'block-break': 'glass-break', tough: 'fx-guard', keen: 'arrow-hit', heavy: 'hammer-hit',
  sweep: 'blade-heavy', chain: 'fx-chain', 'gold-chain': 'fx-chain', 'rune-chain': 'fx-curse', cloak: 'fx-guard', taunt: 'fx-scan', frenzy: 'fx-fire',
  cunning: 'fx-cunning', curse: 'fx-curse', repair: 'fx-chain', wake: 'wake', enter: 'enter', leave: 'fx-shift', unstun: 'fx-gold',
  'crystal-ball': 'fx-scan',
  'skill-rays-red': 'fx-mark', 'skill-rays-orange': 'fx-mark', 'skill-rays-yellow': 'fx-mark',
  'skill-rays-green': 'fx-mark', 'skill-rays-blue': 'fx-mark', 'skill-rays-indigo': 'fx-mark',
  'skill-rays-violet': 'fx-mark', 'skill-rays-black': 'fx-mark', 'skill-rays-white': 'fx-mark',
  'laser-sweep': 'fx-laser', 'fire-sweep': 'fx-fire', 'water-sweep': 'fx-water', 'meteor-shower': 'stone-hit', 'half-meteor': 'stone-hit', armageddon: 'fx-earth',
  'laser-column-red': 'fx-laser', 'laser-column-blue': 'fx-laser', 'laser-column-green': 'fx-laser',
  'holy-column': 'fx-gold', 'dark-column': 'fx-curse',
  'half-fire': 'fx-fire', 'field-fire': 'fx-fire', 'half-poison': 'fx-poison', 'full-poison': 'fx-poison',
  'half-ice': 'fx-ice', 'full-ice': 'fx-ice', 'half-quake': 'fx-earth', 'full-quake': 'fx-earth',
  'half-hail': 'fx-ice', 'full-hail': 'fx-ice', 'half-arrows': 'arrow-hit', 'full-arrows': 'arrow-hit',
  'half-swords': 'blade-heavy', 'full-swords': 'blade-heavy',
} satisfies Record<VisualEffect, BattleTone>

export function projectileSounds(effect: VisualEffect, duration: number, reduced: boolean): BattleSound[] {
  if (effect === 'rapid-burst') return [{ tone: 'rapid-burst', position: 0 }]
  const hit = { tone: visualSound[effect], position: reduced ? 0 : duration * projectileContact }
  return reduced ? [hit] : [{ tone: 'throw-pass', position: 0 }, hit]
}

export function daggerDrawSounds(duration: number, reduced: boolean): BattleSound[] {
  if (reduced) return [{ tone: 'dagger-unsheathe', position: 0 }]
  const flight = duration * daggerFlightShare
  const draw = duration - flight
  return [{ tone: 'throw-pass', position: 0 }, { tone: 'dagger-unsheathe', position: flight + draw * daggerUnsheatheBeat },
    { tone: 'dagger-glint', position: flight + draw * daggerGlintBeat }]
}

const impactVisuals = new Set<VisualEffect>([
  'claw', 'slash', 'sword', 'arrow', 'hammer', 'blast', 'large-blast', 'mushroom-blast', 'laser', 'sniper-shot', 'meteor',
  'fire', 'ice', 'poison', 'lightning', 'judgement-lightning', 'execution-lightning', 'rising-cross-cuts', 'fist-stamp', 'crimson-cut', 'quake-fissure', 'keen', 'heavy', 'sweep', 'fang-bite',
])

export function defeatSounds(style: DefeatStyle | undefined, duration: number, skipRise = false): BattleSound[] {
  switch (style) {
    case 'mordred': {
      if (!duration) return [{ tone: 'mordred-break', position: 0 }]
      const { cuts, shatter } = mordredTimeline(skipRise)
      const hits: BattleSound[] = cuts.map(beat => ({ tone: 'mordred-cut', position: beat * duration }))
      if (!skipRise) hits.unshift({ tone: 'fx-shift', position: 0 })
      return [...hits, { tone: 'mordred-break', position: shatter * duration }]
    }
    case 'virgo': return duration ? [
      { tone: 'virgo-charge', position: duration * .08, sustainedSeconds: duration * (virgoImpact - .08) / 1000 },
      { tone: 'virgo-beam', position: duration * virgoImpact, sustainedSeconds: duration * (virgoBeamEnd - virgoImpact) / 1000 },
    ] : [{ tone: 'virgo-beam', position: 0 }]
    case 'black-hole': return duration ? [
      { tone: 'black-hole-pull', position: duration * .04, sustainedSeconds: duration * (blackHoleClose - .04) / 1000 },
      { tone: 'black-hole-close', position: duration * blackHoleClose },
    ] : [{ tone: 'black-hole-close', position: 0 }]
    case 'slash': return [{ tone: 'blade-heavy', position: duration * slashContact }, { tone: 'glass-break', position: duration * slashBreak }]
    case 'scythe': return duration ? [
      { tone: 'fx-curse', position: 0, gain: .38 },
      // The sampled rush peaks 135 ms in, even during accelerated playback.
      { tone: 'scythe-rush', position: Math.max(0, duration * .54 - 147) },
      { tone: 'scythe-impact', position: duration * .54 },
    ] : [{ tone: 'scythe-impact', position: 0 }]
    case 'skill-beam': case 'card-beam': {
      if (!duration) return [{ tone: 'fx-laser', position: 0 }]
      const skill = style === 'skill-beam'
      return [
        { tone: skill ? 'fx-shift' : 'fx-gold', position: duration * .07, gain: .52 },
        { tone: 'fx-laser', position: duration * (beamContact - .07), gain: .74 },
        { tone: skill ? 'fx-lightning' : 'damage-heavy', position: duration * beamContact, gain: .78 },
        { tone: 'virgo-beam', position: duration * beamContact, sustainedSeconds: duration * (.68 - beamContact) / 1000, gain: skill ? .56 : .41 },
      ]
    }
    default: return [{ tone: 'blast-hit', position: duration * burstContact }]
  }
}

function basicSound(cue: Cue, hasVisual: boolean): BattleTone | undefined {
  if (cue.kind === 'skill') return cue.display && !cue.silentSkillSound ? 'fx-skill' : undefined
  if (cue.kind === 'dice') return 'fx-dice'
  if (cue.kind === 'surrender') return 'death'
  if (cue.kind === 'swap' || cue.kind === 'leave' || cue.kind === 'artwork') return 'fx-shift'
  if (cue.kind === 'attack-windup' || cue.kind === 'attack-cancel') return cue.kind
  if (hasVisual && ['guard', 'heal', 'wake', 'enter', 'status', 'energy', 'stats', 'image', 'sleep'].includes(cue.kind)) return undefined
  if (cue.kind === 'guard') return 'fx-guard'
  if (cue.kind === 'image' || cue.kind === 'stats' || cue.kind === 'status' || cue.kind === 'sleep' || cue.kind === 'energy') {
    return (cue.value ?? 0) < 0 ? 'fx-mute' : 'fx-mark'
  }
  return soundForCue(cue)
}

export function portalReplacementSounds(duration: number, reduced: boolean): BattleSound[] {
  return reduced ? [{ tone: 'portal-open', position: 0 }] : [
    { tone: 'portal-open', position: 0 }, { tone: 'portal-settle', position: duration * .7 },
  ]
}

export function ejectionSounds(duration: number, reduced: boolean): BattleSound[] {
  return reduced ? [{ tone: 'impact', position: 0 }] : [
    { tone: 'throw-pass', position: duration * .23 }, { tone: 'impact', position: duration * ejectionContactBeat },
  ]
}

export function earthReplacementSounds(duration: number, reduced: boolean): BattleSound[] {
  return reduced ? [{ tone: 'stone-hit', position: 0 }] : [
    { tone: 'fx-earth', position: 0 }, { tone: 'earth-rush', position: duration * earthDashBeat },
    { tone: 'stone-hit', position: duration * earthImpactBeat },
  ]
}

export function glowReplacementSounds(duration: number, reduced: boolean): BattleSound[] {
  return reduced ? [{ tone: 'fx-gold', position: 0 }] : [
    { tone: 'fx-gold', position: duration * .13 }, { tone: 'portal-settle', position: duration * .62 },
  ]
}
export const replacementSounds = {
  portal: portalReplacementSounds,
  eject: ejectionSounds,
  earth: earthReplacementSounds,
  glow: glowReplacementSounds,
  mist: () => [],
  rappel: (duration, reduced) => reduced ? [{ tone: 'stone-hit', position: 0 }] : [
    { tone: 'rappel-slide', position: duration * .25 }, { tone: 'stone-hit', position: duration * rappelImpactBeat },
  ],
  spotlight: (duration, reduced, flashBeats) => reduced ? [{ tone: 'camera-shutter', position: 0 }] :
    (flashBeats ?? createSpotlightFlashBeats()).map(beat => ({
      tone: 'camera-shutter', position: duration * beat, gain: .75 * spotlightIntensity(beat),
    })),
  window: (duration, reduced) => reduced ? [{ tone: 'stone-hit', position: 0 }] : [
    { tone: 'glass-window-break', position: duration * windowBreakBeat }, { tone: 'stone-hit', position: duration * windowImpactBeat },
  ],
} satisfies Record<ReplacementAnimation, (duration: number, reduced: boolean, flashBeats?: readonly number[]) => BattleSound[]>

export function battlefieldRewindSounds(phase: 'rewind-obscure' | 'rewind-clear', duration: number): BattleSound[] {
  if (!duration) return phase === 'rewind-obscure' ? [{ tone: 'rewind-seal', position: 0 }] : []
  if (phase === 'rewind-clear') {
    return [{ tone: 'rewind-release', position: duration * .08, sustainedSeconds: duration * .84 / 1000 }]
  }
  return [
    { tone: 'rewind-collapse', position: 0, sustainedSeconds: duration * .74 / 1000 },
    { tone: 'rewind-seal', position: duration * .73, sustainedSeconds: duration * .24 / 1000 },
  ]
}

export function soundsInStep(step: PresentationStep, duration: number, contactAt: number, reduced: boolean,
  exitAt?: (cue: Cue) => number | undefined, flashBeats?: readonly number[]): BattleSound[] {
  const sounds = new Map<string, BattleSound>()
  const add = (sound: BattleSound) => {
    const key = sound.tone + ':' + Math.round(sound.position)
    if ((sounds.get(key)?.weight ?? 0) <= (sound.weight ?? 0)) sounds.set(key, sound)
  }
  const areas = areasInStep(step)
  const damagedTargets = new Set(step.cues.filter(cue => cue.kind === 'damage' && (cue.value ?? 0) > 0).flatMap(cue => cue.targets))
  for (const area of areas) {
    if (isStreamSweep(area.style)) continue
    const impact = visualSound[areaImpact(area.style)]
    if (area.phase === 'start' && visualSound[area.style] !== impact) add({ tone: visualSound[area.style], position: 0 })
    if (area.phase === 'hit' && !damagedTargets.has(area.target ?? '')) {
      add({ tone: impact, position: 0 })
    }
  }
  for (const cue of step.cues) {
    if (cue.kind === 'rewind-obscure' || cue.kind === 'rewind-clear') {
      for (const sound of battlefieldRewindSounds(cue.kind, reduced ? 0 : duration)) add(sound)
      continue
    }
    if (cue.replacementAnimation) {
      for (const sound of replacementSounds[cue.replacementAnimation](duration, reduced, flashBeats)) add(sound)
      continue
    }
    if (cue.kind === 'defeat') {
      for (const sound of defeatSounds(cue.defeatStyle, reduced ? 0 : duration, !isDeployedDefeatSource(step.frame, cue.source))) add(sound)
      continue
    }
    const visuals = new Set(cue.visuals)
    if (cue.fallbackDamageVisual) visuals.delete(cue.fallbackDamageVisual)
    if (cue.targetSearch) visuals.add('sniper-scan')
    if (cue.cunningImpact) visuals.add('cunning')
    const position = exitAt?.(cue) ?? soundOffsetForCue(cue, duration, contactAt, reduced)
    if (visuals.delete('dagger-draw')) for (const sound of daggerDrawSounds(duration, reduced)) add(sound)
    const projectiles = [...visuals].filter(isProjectileEffect)
    for (const effect of projectiles) {
      visuals.delete(effect)
      for (const sound of projectileSounds(effect, duration, reduced)) add(sound)
    }
    if (cue.kind === 'attack' || cue.kind === 'damage') {
      const area = areas.findLast(area => area.phase === 'hit' && cue.targets.includes(area.target ?? ''))
      const material = area ? areaImpact(area.style) : [...visuals].findLast(visual => impactVisuals.has(visual))
      for (const visual of visuals) if (impactVisuals.has(visual)) visuals.delete(visual)
      if (material === 'rising-cross-cuts') {
        if (cue.kind === 'attack' || (cue.value ?? 0) > 0) {
          for (const beat of flourishBeats) add({ tone: visualSound[material], position: reduced ? position : duration * beat })
        }
      } else if (cue.kind === 'attack') add({ tone: material ? visualSound[material] : 'impact', position })
      else if ((cue.value ?? 0) > 0 && !projectiles.length && !(area && isStreamSweep(area.style))) {
        const hit = impactForDamage(cue.value!)
        add(material ? { tone: visualSound[material], weight: hit.weight, position } : { tone: hit.tone, position })
      }
    } else {
      const basic = basicSound(cue, visuals.size > 0)
      if (basic) add({ tone: basic, position })
    }
    for (const visual of visuals) {
      if (visual === 'rising-cross-cuts') {
        for (const beat of flourishBeats) add({ tone: visualSound[visual], position: reduced ? position : duration * beat })
      } else add({ tone: visualSound[visual], position })
    }
  }
  return [...sounds.values()].sort((a, b) => a.position - b.position)
}

// A click can seek past contact or finish the step outright. Keep the
// contact layer and synchronized damage together, consuming each timer once.
export function flushAttackContact(pending: Map<BattleSound, number>, contactAt: number, position: number,
  play: (sound: BattleSound) => void) {
  if (position < contactAt) return
  for (const [sound, timer] of pending) {
    if (sound.position !== contactAt) continue
    clearTimeout(timer)
    pending.delete(sound)
    play(sound)
  }
}
