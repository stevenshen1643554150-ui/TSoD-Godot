import { afterEach, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { battleCatalog, sampleDeck, viewTestSetup } from '../../data/collection'
import type { GameEvent } from '../../engine/events'
import { act, createMatch, createTeamMatch, event, resolve } from '../../engine/game'
import type { Action, GameState } from '../../engine/model'
import { teammateOf } from '../../engine/teamBattle'
import { createUnit } from '../../engine/setup'
import { projectOnlineGame, projectOnlineSteps, projectSpectatorSteps } from '../../online/projection'
import { areasInStep, cueKey, cardProcessTiming, cardShowcaseDisplay, createPresentationRecorder, soundForCue, soundOffsetForCue, withSweepFinishes } from './records'
import { animationSpeedFactors } from '../../data/animationSpeed'
import { presentationDuration, withAttackCosts } from './presentationTiming'
import { laserTurn, sniperWaypoints } from './VfxVisual'
import { defeatSounds, earthReplacementSounds, soundsInStep, visualSound } from './battleAudio'
import { defeatDuration, isDeployedDefeatSource, mordredCutLead, mordredCutSpan, mordredCuts, mordredShatter, mordredTimeline,
  virgoBeamEnd, virgoHold, virgoImpact } from './defeat'
import { attackApproach, attackBackstep, attackLanding, attackRecoil, attackRecoilDuration, attackShake, impactForDamage, impactMotion } from './impactMotion'
import { createSpotlightFlashBeats, earthReplacementMs, effectRows, fixedEffectAssignments, isAreaEffect, rappelImpactBeat,
  mistSwapBeat, replacementAnimationDuration, visualEffects, windowBreakBeat, windowImpactBeat, type EffectAssignments } from './visualEffects'
import { windowJumpPath } from './WindowReplacement'
import { defaultEntryAnimations } from './unitEntryAnimations'
import { flameSurface, jetRuns, jetSample } from './StreamSweep'
import { setLanguage } from '../language'
import { effectScenario } from './effectScenario'
import { effectFlight, isSweepTravel, actionAnchors, CardShowcase, canWithdrawOnDeath, contactExchange, isBareAttackPose, isStandaloneSkill, projectileFlight, displayCueLabel, rapidHitStepShares, ReplacementVisual } from './playback'
import type { PresentationStep } from './records'

afterEach(() => setLanguage('zh-CN'))

const catalog = battleCatalog
const match = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 32)
const withoutLogDetails = (state: GameState) => ({ ...state,
  history: state.history.map(({ logChanges: _logChanges, ...event }) => event),
})

it('keeps copied skill results stable after later log changes', () => {
  const state = match()
  const event = state.history[0]
  const source = { id: 'p1', owner: 'p1' as const }
  const changes = [{ subject: source, changes: [{ field: 'health', before: 40, after: 39 }] }]
  event.logChanges = changes
  event.skillLog = { source, targets: [source], changes, eventTypes: ['RECEIVE_DAMAGE'] }
  const frame = createPresentationRecorder(state, catalog).base
  const snapshot = frame.history.find(row => row.id === event.id)!
  source.id = 'changed'
  changes[0].changes[0].after = 0
  event.skillLog.eventTypes.length = 0
  expect(snapshot.skillLog?.targets[0].id).toBe('p1')
  expect(snapshot.skillLog?.eventTypes).toEqual(['RECEIVE_DAMAGE'])
  expect(snapshot.skillLog?.changes[0].changes[0].after).toBe(39)
  expect(snapshot.logChanges?.[0].changes[0].after).toBe(39)
})

it('records entry, energy and player damage for the two right seats in 2v2', () => {
  const state = createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 32)
  const unit = state.players.p3.units[0]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [
    event('TURN_START', 'p4'),
    event('ENTER', 'p3', unit.id, [unit.id]),
    event('RECEIVE_DAMAGE', 'p3', unit.id, ['p4'], { amount: 3, damageSource: 'SKILL_DAMAGE' }),
  ], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.find(cue => cue.kind === 'enter')).toMatchObject({ owner: 'p3', targets: [unit.id] })
  expect(cues.some(cue => cue.kind === 'energy' && cue.targets[0] === 'p4:energy')).toBe(true)
  expect(cues.find(cue => cue.kind === 'damage')).toMatchObject({ targets: ['p4'], value: 3 })
  expect(recorder.steps.at(-1)?.frame.players.p4.health).toBe(37)
})

it('已登记的战斗特效均有音色，伤害反馈按实际数值分档', () => {
  expect(Object.keys(visualSound).sort()).toEqual(Object.keys(visualEffects).sort())
  expect([1, 3, 4, 7, 8, 20].map(value => impactForDamage(value).tone))
    .toEqual(['damage-light', 'damage-light', 'damage-medium', 'damage-medium', 'damage-heavy', 'damage-heavy'])
  expect(impactMotion(850, 1, { damage: 0 })).toEqual([])
  expect([1, 4, 8].map(value => impactMotion(850, 1, { damage: value })[2].translate))
    .toEqual(['1.71px -0.56px', '4.28px -1.39px', '8.08px -2.63px'])
  const state = match()
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 6, damageSource: 'CARD_DAMAGE' })], undefined, null, recorder.observe)
  const step = recorder.steps.find(({ cues }) => cues.some(cue => cue.kind === 'damage'))!
  expect(soundsInStep(step, 850, 0, false)).toEqual([{ tone: 'damage-medium', position: 0 }])
  const cue = step.cues.find(item => item.kind === 'damage')!
  const hit = { ...cue, visuals: ['hammer'] as const }
  expect(soundsInStep({ ...step, cues: [hit, { ...hit, value: 9 }] }, 850, 0, false))
    .toEqual([{ tone: 'hammer-hit', position: 0, weight: 3 }])
  expect(soundsInStep({ ...step, cues: [{ ...cue, visuals: ['fang-bite'] }] }, 850, 0, false))
    .toEqual([{ tone: 'beast-growl', position: 0, weight: 2 }])
  const area = { id: 'rain', style: 'half-arrows', owner: cue.owner, source: cue.source, phase: 'hit', target: 'p1' } as const
  expect(soundsInStep({ ...step, cues: [{ ...cue, areas: [area] }] }, 850, 0, false))
    .toEqual([{ tone: 'arrow-hit', position: 0, weight: 2 }])
  const attack = { ...cue, kind: 'attack', visuals: ['sword'] } as const
  expect(soundsInStep({ ...step, cues: [attack] }, 530, 210, false))
    .toEqual([{ tone: 'blade-heavy', position: 210 }])
  const bomb = { ...cue, visuals: ['throw-dirt-bomb'] } as const
  expect(soundsInStep({ ...step, cues: [bomb] }, 1200, 0, false))
    .toEqual([{ tone: 'throw-pass', position: 0 }, { tone: 'throw-bomb-hit', position: 420 }])
  expect(soundsInStep({ ...step, cues: [bomb] }, 1200, 0, true))
    .toEqual([{ tone: 'throw-bomb-hit', position: 0 }])
  expect([visualSound.blast, visualSound['large-blast'], visualSound['mushroom-blast']])
    .toEqual(['blast-hit', 'large-blast-hit', 'mushroom-blast-hit'])
})

it.each([
  { style: 'crimson-cut', guard: false },
  { style: 'crimson-cut', guard: true },
  { style: 'sword', guard: false },
] as const)('上泉信纲的技能特效 $style 只在攻击目标播放（格挡 $guard）', ({ style, guard }) => {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['wulin-kamiizumi', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 32)
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  attacker.status = defender.status = 'ALIVE'
  attacker.marks!.count = 3
  if (guard) defender.block = true
  const row = effectRows(catalog).find(effect => effect.tag === 'wulin:kamiizumiAttack')!
  const recorder = createPresentationRecorder(state, catalog, { [row.key]: style })
  expect(act(state, catalog, { type: 'ACTIVE_SKILL', unitId: attacker.id }, undefined, recorder.observe).ok).toBe(true)
  const cues = recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes(style) &&
    (cue.kind !== 'damage' || cue.attackHit?.strike || cue.source === attacker.id))
  expect(cues).toMatchObject([{ kind: guard ? 'guard' : 'damage', source: attacker.id, targets: [defender.id] }])
})

it.each([
  ['slash', .24, 'blade-heavy'], ['slash', .63, 'glass-break'], ['burst', .34, 'blast-hit'],
  ['card-beam', .29, 'damage-heavy'], ['skill-beam', .29, 'fx-lightning'], ['black-hole', .76, 'black-hole-close'],
] as const)('%s 斩杀在 %s 同步接触音和震动', (style, beat, tone) => {
  for (const ms of [2000, defeatDuration(style)]) {
    const sounds = defeatSounds(style, ms)
    expect(sounds.find(s => s.tone === tone)?.position).toBeCloseTo(ms * beat)
    const offsets = impactMotion(ms, 1, { style }).map(frame => frame.offset)
    expect(offsets).toContain(beat)
    expect(offsets).toEqual([...offsets].sort((a,b) => Number(a) - Number(b)))
    if (style === 'card-beam' || style === 'skill-beam') {
      const sustain = sounds.find(s => s.sustainedSeconds)!
      expect(sustain.position + sustain.sustainedSeconds! * 1000).toBeCloseTo(ms * .68)
      expect(defeatSounds(style, 0)).toEqual([{ tone: 'fx-laser', position: 0 }])
    }
  }
})

it('莫德雷德七刀各有声音和顺向后挫，处女座的震动与声音覆盖光柱', () => {
  const mordredDuration = defeatDuration('mordred')
  const mordredSounds = defeatSounds('mordred', mordredDuration)
  expect(mordredSounds.filter(sound => sound.tone === 'mordred-cut').map(sound => sound.position))
    .toEqual(mordredCuts.map(beat => beat * mordredDuration))
  const lastCutEnd = mordredCuts[6] - mordredCutLead + mordredCutSpan
  expect((mordredShatter - lastCutEnd) * mordredDuration).toBeCloseTo(1500)
  expect(mordredSounds.at(-1)).toEqual({ tone: 'mordred-break', position: mordredShatter * mordredDuration })
  const recoil = impactMotion(mordredDuration, 1, { style: 'mordred', recoil: true })
  expect(parseFloat(String(recoil[2].translate))).toBeGreaterThan(0)
  expect(parseFloat(String(recoil[7].translate))).toBeLessThan(0)
  expect((virgoHold - virgoImpact) * defeatDuration('virgo')).toBeCloseTo(1000)
  for (const factor of [1, .69, .38]) {
    const duration = defeatDuration('virgo') * factor
    const beam = defeatSounds('virgo', duration).find(sound => sound.tone === 'virgo-beam')!
    expect(beam.position / duration).toBeCloseTo(virgoImpact)
    expect((beam.position + beam.sustainedSeconds! * 1000) / duration).toBeCloseTo(virgoBeamEnd)
    const shake = impactMotion(duration, factor, { style: 'virgo' })
    const offsets = shake.map(frame => frame.offset)
    expect(offsets[1]).toBeCloseTo(virgoImpact, 7)
    expect(offsets.at(-2)).toBeCloseTo(virgoBeamEnd, 7)
    expect(offsets).toEqual([...offsets].sort((a, b) => Number(a) - Number(b)))
  }
})

function expectOverlappingHits(steps: readonly PresentationStep[], count: number) {
  const hits = steps.flatMap((step, index) => step.cues.some(cue => cue.rapidHit !== undefined) ? [index] : [])
  expect(hits).toHaveLength(count)
  const shares = rapidHitStepShares(steps)
  for (const [index, hit] of hits.slice(0, -1).entries()) {
    const interval = steps.slice(hit, hits[index + 1]).reduce((total, step) => total + (shares.get(step) ?? 0), 0)
    expect(interval).toBeCloseTo(.4)
  }
  expect(shares.has(steps[hits.at(-1)!])).toBe(false)
}

it('加雷斯只展示一次技能发动，之后五次伤害各自播放命中特效', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['knights-jialeisi', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const gareth = state.players.p1.units[0]
  gareth.status = 'ALIVE'
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('DEATH', 'p1', gareth.id, [gareth.id], { destroy: true })], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'skill' && cue.source === gareth.id)).toHaveLength(1)
  expect(cues.filter(cue => cue.kind === 'damage' && cue.source === gareth.id)).toHaveLength(5)
  expect(recorder.steps.flatMap(step => soundsInStep(step, 1000, 0, false)).filter(sound => sound.tone === 'arrow-hit')).toHaveLength(5)
  expectOverlappingHits(recorder.steps, 5)
  expect(state.players.p2.health).toBe(35)
})

it('巴亚尔的三笔伤害以重叠拳印播放，格挡和阵亡画面保留结算顺序', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['wulin-bayard', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const bayard = state.players.p1.units[0]
  bayard.status = 'ALIVE'
  bayard.marks!.count = 3
  state.players.p2.block = true
  const result = recordAct(state, { type: 'ACTIVE_SKILL', unitId: bayard.id })
  expect(result.cues.filter(cue => cue.rapidHit !== undefined).map(cue => [cue.kind, cue.visuals]))
    .toEqual([['guard', ['fist-stamp']], ['damage', ['fist-stamp']], ['damage', ['fist-stamp']]])
  expectOverlappingHits(result.steps, 3)
  expect(result.cues.some(cue => cue.targets.includes(bayard.id) && cue.visuals?.includes('fist-stamp'))).toBe(false)
  expect(result.steps.flatMap(step => soundsInStep(step, 1000, 0, false)).filter(sound => sound.tone === 'stone-hit')).toHaveLength(3)
})

it('巨蟹座一次投骰只展示一次伤害技能，四段伤害各自保留命中', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['constellations-jvxiezuo', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const crab = state.players.p1.units[0]
  crab.status = 'ALIVE'
  state.players.p1.diceWeights = [0, 0, 0, 1, 0, 0]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('ROLL_DICE', 'p1')], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'skill' && cue.source === crab.id)).toHaveLength(1)
  expect(cues.filter(cue => cue.kind === 'damage' && cue.source === crab.id).map(cue => cue.value)).toEqual([1, 1, 1, 1])
  expect(cues.flatMap(cue => cue.areas ?? []).filter(area => area.phase === 'start' && area.source === crab.id)).toHaveLength(1)
  expect(recorder.steps.flatMap(step => soundsInStep(step, 1000, 0, false)).filter(sound => sound.tone === 'arrow-hit')).toHaveLength(4)
  expect(state.players.p2.health).toBe(36)
})

it('keeps a custom impact on the hit and leaves the caster’s mark change unaccented', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['wulin-bayard', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const bayard = state.players.p1.units[0]
  bayard.status = 'ALIVE'
  bayard.marks!.count = 3
  const row = effectRows(catalog).find(effect => effect.definitionId === 'wulin-bayard' && effect.tag === 'wulin:bayardVolley')!
  const result = recordAct(state, { type: 'ACTIVE_SKILL', unitId: bayard.id }, { [row.key]: 'hammer' })
  expect(result.cues.filter(cue => cue.visuals?.includes('hammer'))).toHaveLength(3)
  expect(result.cues.filter(cue => cue.visuals?.includes('hammer')).every(cue => cue.kind === 'damage' && !cue.targets.includes(bayard.id))).toBe(true)
})

function recordAct(state: GameState, action: Action, assignments?: EffectAssignments) {
  const recorder = createPresentationRecorder(state, catalog, assignments)
  const result = act(state, catalog, action, undefined, recorder.observe)
  if (!result.ok) throw new Error(result.error)
  return { state: result.state, steps: recorder.steps, cues: recorder.steps.flatMap(step => step.cues) }
}

function activeBattle(definitionId: string) {
  const state = match()
  state.players.p1.hand = [{ id: 'test-effect', definitionId }]
  for (const player of Object.values(state.players)) {
    for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', currentHealth: 24 })
  }
  return state
}

it('暗箭击杀随从时只在实际命中播放一次箭矢', () => {
  const state = activeBattle('wulin-20')
  const target = state.players.p2.units[0]
  target.currentHealth = 1
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  expect(result.cues.filter(cue => cue.visuals?.includes('arrow') && cue.targets.includes(target.id)))
    .toMatchObject([{ kind: 'damage', value: 1 }])
  expect(result.cues.some(cue => cue.kind === 'death' && cue.targets.includes(target.id))).toBe(true)
})

it.each([1, 2])('暗箭抽到后对 %i 生命的目标只播放一次箭矢插入和箭矢音效', health => {
  const state = activeBattle('classic-01')
  const [target] = state.players.p2.units
  target.currentHealth = health
  state.players.p1.deck = [{ id: 'hidden-dart', definitionId: 'wulin-20' }, { id: 'next', definitionId: 'classic-01' }]
  const recorder = createPresentationRecorder(state, catalog, {})
  resolve(state, catalog, [event('DRAW', 'p1')], undefined, null, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'card')).toMatchObject([
    { cardRelease: 'draw', display: { name: '暗箭' } },
  ])
  const impacts = recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('arrow'))
  expect(impacts.map(cue => [cue.kind, cue.targets])).toEqual([['damage', [target.id]]])
  const hit = recorder.steps.find(step => step.cues.includes(impacts[0]))!
  expect(soundsInStep(hit, 850, 0, false).map(sound => sound.tone)).toContain('arrow-hit')
})

it('武林插件在装备者身上播放装备反馈，缴械在同一目标上播放眩晕与碎裂', () => {
  const state = activeBattle('wulin-14')
  state.players.p1.energy = 7
  const [unit] = state.players.p1.units
  const equip = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: unit.id })
  expect(equip.cues.filter(cue => cue.eventType === 'PLACE_PLUGIN' && cue.visuals?.includes('tough')).map(cue => cue.targets))
    .toEqual([[unit.id]])
  equip.state.players.p1.hand.push({ id: 'disarm', definitionId: 'wulin-2' })
  const disarm = recordAct(equip.state, { type: 'PLAY_CARD', cardId: 'disarm', targetId: unit.id })
  expect(disarm.cues.filter(cue => cue.eventType === 'ADD_STUN' && cue.visuals?.includes('heavy')).map(cue => cue.targets))
    .toEqual([[unit.id]])
  expect(disarm.cues.filter(cue => cue.eventType === 'PLUGIN_DESTROY').flatMap(cue => cue.visuals ?? [])).toContain('block-break')
  expect(disarm.cues.filter(cue => cue.kind === 'destroy')).toMatchObject([{
    eventType: 'PLUGIN_DESTROY', cardOrigin: 'test-effect', targets: ['test-effect'], display: { cardId: 'wulin-14' },
  }])
  expect(disarm.cues.filter(cue => cue.kind === 'discard')).toMatchObject([{
    eventType: 'DISCARD_INSERT', cardOrigin: 'table', targets: ['p1:discard'], display: { cardId: 'wulin-14' },
  }])
})

it('武林大会每种插件及强化版在释放时向实际目标播放一次小刀出鞘', () => {
  const plugins = Object.values(catalog.cards).filter(card => card.pack === 'wulin' && card.type === 'plugin')
  expect(plugins.some(card => card.pluginUpgrade)).toBe(true)
  expect(effectRows(catalog).filter(row => row.group === 'release' && row.defaultFx === 'dagger-draw').map(row => row.definitionId))
    .toEqual(plugins.map(card => card.id))
  for (const plugin of plugins) {
    const state = activeBattle(plugin.id)
    state.players.p1.energy = 7
    const target = state.players.p1.units[0].id
    const played = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: target })
    const cue = played.cues.find(cue => cue.visuals?.includes('dagger-draw'))!
    expect(played.cues.filter(cue => cue.visuals?.includes('dagger-draw'))).toEqual([
      expect.objectContaining({ eventType: 'PLAY_CARD', source: 'test-effect', targets: [target] }),
    ])
    const release = played.steps.find(step => step.cues.includes(cue))!
    expect(soundsInStep(release, 1760, 0, false).filter(sound => sound.tone.startsWith('dagger-')).map(sound => Math.round(sound.position)))
      .toEqual([851, 1517])
  }

  const state = activeBattle('classic-01')
  const target = state.players.p1.units[0].id
  const recorder = createPresentationRecorder(state, catalog, {})
  resolve(state, catalog, [event('CARD_EFFECT', 'p1', 'auto-plugin', [], {
    releasedCard: { id: 'auto-plugin', definitionId: 'wulin-14.1' }, fixedTarget: target,
  })], undefined, null, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('dagger-draw')))
    .toMatchObject([{ eventType: 'CARD_EFFECT', source: 'auto-plugin', targets: [target] }])
})

it('巫毒之咒公开展示插件，对装备者一方的牌手播放一次伤害特效', () => {
  const state = activeBattle('potato-18')
  state.players.p1.energy = 7
  const [enemy] = state.players.p2.units
  const equip = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: enemy.id })
  expect(equip.cues.filter(cue => cue.eventType === 'PLACE_PLUGIN' && cue.visuals?.includes('curse')).map(cue => cue.targets))
    .toEqual([[enemy.id]])
  const recorder = createPresentationRecorder(equip.state, catalog, {})
  resolve(equip.state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', [enemy.id], { amount: 2, damageSource: 'CARD_DAMAGE' })],
    undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'card' && cue.source === 'test-effect').map(cue => cue.cardReveal)).toEqual(['everyone'])
  expect(cues.filter(cue => cue.kind === 'damage' && cue.visuals?.includes('poison')).map(cue => [cue.targets, cue.value]))
    .toEqual([[['p2'], 2]])
})

it('摩根成功交接插件时只向实际接收的队友播放一次授剑', () => {
  const state = activeBattle('wulin-14')
  state.players.p1.energy = 7
  const [morgan, recipient, third] = state.players.p1.units
  morgan.definitionId = 'wulin-morgan'
  third.status = 'DORMANT'
  const equip = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: morgan.id })
  const row = effectRows(catalog).find(row => row.tag === 'wulin:morganTransfer')!
  for (const assignments of [{}, { [row.key]: 'none' as const }]) {
    const position = structuredClone(equip.state)
    const recorder = createPresentationRecorder(position, catalog, assignments)
    resolve(position, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [morgan.id], { amount: 30, damageSource: 'CARD_DAMAGE' })],
      undefined, null, recorder.observe)
    const cues = recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('sword-handoff'))
    expect(cues.map(cue => [cue.source, cue.targets, cue.eventType])).toEqual(Object.keys(assignments).length
      ? [] : [[morgan.id, [recipient.id], 'PLUGIN_TRANSFER']])
  }
})

it('新卡包的分配表包含插件装备、双节棍攻击触发和暗箭抽到后释放', () => {
  const rows = effectRows(catalog).filter(row => /^(avalon|wulin)-/.test(row.definitionId))
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ definitionId: 'wulin-14', group: 'equip', defaultFx: 'tough' }),
    expect.objectContaining({ definitionId: 'wulin-6.1', group: 'trigger:ATTACK:when', defaultFx: 'hammer' }),
    expect.objectContaining({ definitionId: 'wulin-20', group: 'draw', defaultFx: 'arrow' }),
    expect.objectContaining({ definitionId: 'avalon-13', group: 'play', defaultFx: 'sword' }),
  ]))
  expect(rows.filter(row => !row.defaultFx)).toEqual([])
})

it.each(['sniper-shot', 'arrow'] as const)('射手座先在自己身上获得印记，再对位播放 %s', shot => {
  const definitionId = 'constellations-sheshouzuo'
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const archer = state.players.p1.units[0]
  const target = state.players.p2.units[1]
  archer.status = target.status = 'ALIVE'
  const assignment = effectRows(catalog).find(row => row.definitionId === definitionId && row.tag === 'star:sagittarius')!
  const recorder = createPresentationRecorder(state, catalog, { [assignment.key]: shot })
  const result = act(state, catalog, { type: 'SWAP', lane: 'left' }, undefined, recorder.observe)
  expect(result.ok).toBe(true)
  for (const steps of [recorder.steps, projectOnlineSteps(recorder.steps, 'p2')]) {
    const cues = steps.flatMap(step => step.cues)
    const mark = cues.find(cue => cue.kind === 'status' && cue.targets[0] === archer.id && cue.visuals?.includes('mark'))
    const hit = cues.find(cue => cue.kind === 'damage' && cue.targets[0] === target.id)
    expect(mark?.visuals).toEqual(['mark'])
    expect(hit?.visuals).toEqual([shot])
    expect(mark!.order).toBeLessThan(hit!.order)
    expect(cues.filter(cue => cue.visuals?.includes(shot))).toEqual([hit])
  }
})

it('永恒封印展示影像，并在实际增加休眠的敌方随从上播放配置的动画', () => {
  const seal = effectRows(catalog).find(row => row.definitionId === 'gods-3' && row.tag === 'gods:seal')!
  for (const [saved, expected] of [[{}, ['curse']], [{ [seal.key]: 'ice' }, ['ice']], [{ [seal.key]: 'none' }, undefined]] as const) {
    const state = match()
    const target = state.players.p2.units[0]
    Object.assign(target, { status: 'DORMANT', currentHealth: 0, sleep: 3 })
    state.players.p1.image = { card: { id: 'seal', definitionId: 'gods-3' }, durability: 3 }
    const recorder = createPresentationRecorder(state, catalog, saved)
    resolve(state, catalog, [event('TURN_END', 'p1')], undefined, null, recorder.observe)
    const cues = recorder.steps.flatMap(step => step.cues)
    const activation = cues.find(cue => cue.kind === 'card' && cue.display?.name === '永恒封印')!
    const hit = cues.find(cue => cue.kind === 'sleep')!
    expect(hit).toMatchObject({ eventType: 'ADD_SLEEP', targets: [target.id], label: '休眠 4' })
    expect(hit.visuals).toEqual(expected)
    expect(activation.order).toBeLessThan(hit.order)
    expect(cues.some(cue => cue.kind === 'fx' && cue.source === 'seal')).toBe(false)
    const remote = projectOnlineSteps(recorder.steps, 'p2').flatMap(step => step.cues)
    expect(remote.find(cue => cue.kind === 'sleep')?.visuals).toEqual(expected)
  }
})

it('休眠、卡牌伤害增益和牌堆变形的反馈落在实际变更的位置', () => {
  const state = match()
  const target = state.players.p2.units[0]
  Object.assign(target, { status: 'DORMANT', currentHealth: 0, sleep: 2 })
  const card = state.players.p1.deck[0]
  const recorder = createPresentationRecorder(state, catalog, {})
  resolve(state, catalog, [
    event('ADD_SLEEP', 'p2', target.id, [target.id]),
    event('CARD_EFFECT', 'p1', 'ember', [], { effects: [{ handler: 'star', star: 'emberReward' }] }),
    event('TRANSFORM_CARD', 'p1', card.id, [card.id], { fromDeck: true,
      definitionId: card.definitionId === 'classic-02' ? 'classic-01' : 'classic-02' }),
  ], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues).toEqual(expect.arrayContaining([
    expect.objectContaining({ eventType: 'ADD_SLEEP', targets: [target.id], visuals: ['curse'] }),
    expect.objectContaining({ label: '+1 卡牌伤害', targets: ['p1:portrait'], visuals: ['buff-gold'] }),
    expect.objectContaining({ eventType: 'TRANSFORM_CARD', targets: ['p1:deck'], visuals: ['buff-gold'] }),
  ]))
  expect(cues.find(cue => cue.eventType === 'TRANSFORM_CARD')?.display).toBeUndefined()
})

it('交换阵营时双方随从都有位移动画，延时增益登记时命中被标记的随从', () => {
  const state = activeBattle('classic-01')
  const first = state.players.p1.units[0]
  const second = state.players.p2.units[0]
  const recorder = createPresentationRecorder(state, catalog, {})
  resolve(state, catalog, [
    event('CARD_EFFECT', 'p1', 'investment', [first.id], { effects: [{ handler: 'capital', capital: 'risk', target: 'selected' }] }),
    event('SWAP', 'p1', first.id, [first.id, second.id], { effectSwap: true, exchangeAllies: true }),
  ], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.find(cue => cue.source === 'investment')).toMatchObject({ kind: 'fx', targets: [first.id], visuals: ['buff-up'] })
  expect(cues.find(cue => cue.kind === 'swap')).toMatchObject({ targets: [first.id, second.id], move: [
    { id: first.id, from: 'p1', to: 'p2' }, { id: second.id, from: 'p2', to: 'p1' },
  ] })
})

it('莫德雷德内线在每次回合末伤害和有效阵亡效果前各展示一次卡牌', () => {
  const state = activeBattle('knights-14')
  const target = state.players.p2.units[1]
  state.players.p2.discard = ['classic-01', 'classic-02', 'classic-03'].map(definitionId => ({ id: definitionId, definitionId }))
  const played = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  const marked = recordAct(played.state, { type: 'CHOOSE_OPTION', optionId: target.id })
  expect(marked.cues.some(cue => cue.kind === 'card')).toBe(false)

  const recorder = createPresentationRecorder(marked.state, catalog)
  resolve(marked.state, catalog, [event('TURN_END', 'p2'), event('TURN_END', 'p2'),
    event('DEATH', 'p2', target.id, [target.id], { destroy: true })], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  const activations = cues.filter(cue => cue.kind === 'card' && cue.display?.name === '莫德雷德内线')
  expect(activations.map(cue => cue.eventType)).toEqual(['DEAL_DAMAGE', 'DEAL_DAMAGE', 'CARD_EFFECT'])
  expect(activations.every(cue => cue.owner === 'p1' && cue.targets.length === 0 && !cue.handMotion)).toBe(true)
  const hits = cues.filter(cue => cue.kind === 'damage')
  expect(hits.map(cue => cue.value)).toEqual([3, 3])
  expect(activations[0].order).toBeLessThan(hits[0].order)
  expect(activations[1].order).toBeLessThan(hits[1].order)
  expect(marked.state.players.p2.discard).toHaveLength(0)
  const opponentSteps = projectOnlineSteps(recorder.steps, 'p2')
  expect(opponentSteps.flatMap(step => step.cues).filter(cue => cue.kind === 'card' && cue.display?.name === '莫德雷德内线')).toHaveLength(3)
  expect(opponentSteps.every(step => step.frame.players.p2.units.every(unit => !unit.infiltration))).toBe(true)
})

it('加百列发动技能时播放敌方半场圣剑雨，并在每个实际消灭的目标上落剑', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['gods-jiabailie', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const gabriel = state.players.p1.units[0]
  gabriel.status = 'ALIVE'
  state.round = 7
  const [left, middle, right] = state.players.p2.units
  left.status = right.status = 'ALIVE'
  const result = recordAct(state, { type: 'ACTIVE_SKILL', unitId: gabriel.id })
  const frames = result.steps.flatMap(step => areasInStep(step)).filter(frame => frame.style === 'half-swords')
  expect(frames.filter(frame => frame.phase === 'start')).toEqual([expect.objectContaining({ source: gabriel.id, owner: 'p1' })])
  expect(frames.filter(frame => frame.phase === 'hit').map(frame => frame.target)).toEqual([left.id, right.id])
  expect(result.cues.some(cue => cue.kind === 'death' && cue.targets.includes(middle.id))).toBe(false)
  expect(projectOnlineSteps(result.steps, 'p2').flatMap(step => areasInStep(step)).filter(frame => frame.style === 'half-swords')).toEqual(frames)
})

it.each([[5, false, true], [1, false, false], [5, true, false]] as const)
('狡诈收缩特效由实际减伤触发，攻击 %i，格挡 %s', (attack, block, compresses) => {
  const state = activeBattle('classic-03')
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  Object.assign(attacker, { baseAttack: attack, baseMaxHealth: 24, cunning: true })
  Object.assign(defender, { baseAttack: 3, baseMaxHealth: 24, cunning: true, block })
  const result = recordAct(state, { type: 'ATTACK', unitId: attacker.id })
  expect(result.cues.some(cue => cue.kind === 'attack' && cue.targets.includes(defender.id))).toBe(true)
  expect(result.cues.filter(cue => cue.cunningImpact).map(cue => ({ target: cue.targets[0], kind: cue.kind, value: cue.value })))
    .toEqual([...(compresses ? [{ target: defender.id, kind: 'damage', value: 1 }] : []),
      { target: attacker.id, kind: 'damage', value: 1 }])
  expect(result.cues.some(cue => cue.kind === 'fx' && cue.visuals?.includes('cunning'))).toBe(false)
  const reflected = result.cues.find(cue => cue.kind === 'damage' && cue.targets.includes(attacker.id))
  expect(reflected).toMatchObject({ value: 1, cunningImpact: true })
  if (compresses) {
    const online = projectOnlineSteps(result.steps, 'p2').flatMap(step => step.cues)
    expect(online.find(cue => cue.cunningImpact && cue.targets.includes(defender.id)))
      .toMatchObject({ kind: 'damage', label: '−1', targets: [defender.id] })
  }
})

it('战场扫荡用实际的八次伤害推进激光，并保留原判顺序', () => {
  const state = activeBattle('classic-03')
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  const frames = result.cues.flatMap(cue => cue.areas ?? []).filter(frame => frame.style === 'laser-sweep')
  const [left, middle, right] = state.players.p1.units
  const [oppositeLeft, oppositeMiddle, oppositeRight] = state.players.p2.units
  expect(frames[0]).toMatchObject({ phase: 'start', source: 'test-effect' })
  expect(frames.filter(frame => frame.phase === 'hit').map(frame => frame.target))
    .toEqual([oppositeLeft.id, left.id, oppositeMiddle.id, middle.id, oppositeRight.id, right.id, 'p2', 'p1'])
})

it('替身从密文区起飞，准星的候选和结束目标来自真正的伤害转移', () => {
  const state = activeBattle('classic-03')
  state.active = 'p2'
  state.players.p1.ciphers = [{ id: 'substitute', definitionId: 'yuepunk-11' }]
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4, damageSource: 'SKILL_DAMAGE' })])
  const declined = recordAct(state, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline' })
  expect(declined.cues.some(cue => cue.targetSearch)).toBe(false)
  const accepted = recordAct(state, { type: 'CHOOSE_OPTION', optionId: 'substitute' })
  const [scan] = accepted.cues.filter(cue => cue.targetSearch)
  expect(accepted.cues.filter(cue => cue.targetSearch)).toHaveLength(1)
  const hit = accepted.state.history.findLast(event => event.type === 'RECEIVE_DAMAGE' && event.payload.replacesDamageId)!
  expect(hit).toMatchObject({ playerId: 'p2', sourceId: 'p2', payload: { damageSource: 'SKILL_DAMAGE' } })
  expect(scan.targetSearch).toEqual({ origin: 'p1:cipher', target: hit.targets[0],
    candidates: [state.players.p1, state.players.p2].flatMap(player => [...player.units.map(unit => unit.id), player.id]) })
  expect(scan.order).toBeLessThan(accepted.cues.find(cue => cue.kind === 'damage' && cue.eventId === hit.id)!.order)
  expect(projectOnlineSteps(accepted.steps, 'p2').flatMap(step => step.cues).find(cue => cue.targetSearch)?.targetSearch).toEqual(scan.targetSearch)
})

it('斩草除根只有一个合法目标时记录直飞，随后才开火', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'sniper', definitionId: 'classic-16' }]
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'sniper', targetId: 'p2' })
  expect(result.cues.find(cue => cue.targetSearch)?.targetSearch).toEqual({ origin: 'showcase', candidates: ['p2'], target: 'p2' })
  expect(result.cues.find(cue => cue.kind === 'damage')?.visuals).toContain('sniper-shot')
})

it('游荡准星只到达真实目标的中心，其余候选从附近掠过', () => {
  const start = { x: 100, y: 100 }, decoy = { x: 200, y: 110 }, target = { x: 400, y: 360 }
  expect(sniperWaypoints([start, target])).toEqual([start, target])
  const [first, near, last] = sniperWaypoints([start, decoy, target])
  expect(first).toEqual(start)
  expect(last).toEqual(target)
  expect(Math.hypot(near.x - decoy.x, near.y - decoy.y)).toBeCloseTo(46.17, 1)
})

it('贝德维尔插入扫荡时暂停演出，已被替代的伤害不会被激光标为实际命中', () => {
  const state = activeBattle('classic-03')
  const bedivere = state.players.p2.units[2]
  bedivere.definitionId = 'knights-beideweier'
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  const frames = result.cues.flatMap(cue => cue.areas ?? [])
  expect(result.cues.some(cue => cue.kind === 'skill' && cue.source === bedivere.id)).toBe(true)
  expect(frames.some(frame => frame.phase === 'paused')).toBe(true)
  expect(frames.findLastIndex(frame => frame.phase === 'hit')).toBeGreaterThan(frames.findIndex(frame => frame.phase === 'paused'))
  expect(frames.filter(frame => frame.phase === 'hit').map(frame => frame.target))
    .toEqual(result.cues.filter(cue => cue.kind === 'damage').map(cue => cue.targets[0]))
  const playback = withSweepFinishes(result.steps)
  const finish = playback.findIndex(step => areasInStep(step).some(frame => frame.phase === 'finish'))
  expect(finish).toBeGreaterThan(playback.findLastIndex(step => areasInStep(step).some(frame => frame.phase === 'hit')))
  expect(playback.slice(finish).flatMap(step => areasInStep(step)).filter(frame => frame.phase === 'finish')).toMatchObject([
    { id: frames[0].id, style: 'laser-sweep', target: undefined },
  ])
  expect(playback[finish].frame).toBe(playback[finish - 1].frame)
})

it('销毁的到场、翻面、停留和碎裂都使用四档的同一时长系数', () => {
  const state = match()
  const card = { id: 'face-down', definitionId: 'classic-10' }
  state.players.p2.deck = [card]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('CARD_DESTROY', 'p2', card.id, [card.id], { card, fromDeck: true })], undefined, undefined, recorder.observe)
  const cue = recorder.steps.flatMap(step => step.cues).find(cue => cue.kind === 'destroy')!
  const normal = cardProcessTiming(cue, 'p1', 1)!
  for (const [factor, total] of [[animationSpeedFactors.quick, .69], [animationSpeedFactors.fast, .38], [animationSpeedFactors.off, 0]]) {
    const timing = cardProcessTiming(cue, 'p1', factor)!
    for (const field of ['arrival', 'turn', 'hold', 'ending', 'duration'] as const) expect(timing[field]).toBeCloseTo(normal[field] * total)
  }
})

it.each([['constellations-9', 'meteor-shower', 'damage'], ['gods-6', 'armageddon', 'death']] as const)(
  '%s 的 %s 只在结算真实目标时命中', (definition, style, kind) => {
    const result = recordAct(activeBattle(definition), { type: 'PLAY_CARD', cardId: 'test-effect' })
    const areas = result.cues.flatMap(cue => cue.areas ?? []).filter(frame => frame.style === style)
    expect(areas.find(frame => frame.phase === 'start')).toBeDefined()
    expect(areas.filter(frame => frame.phase === 'hit').map(frame => frame.target))
      .toEqual(result.cues.filter(cue => cue.kind === kind && (kind !== 'damage' || cue.targets[0].startsWith('p2-unit-'))).map(cue => cue.targets[0]))
    expect(areas.some(frame => frame.phase === 'hit')).toBe(true)
    if (style === 'meteor-shower') expectOverlappingHits(result.steps, areas.filter(frame => frame.phase === 'hit').length)
  })

it('手动分配范围特效、恢复基础反馈都不会修改对局结果', () => {
  const state = activeBattle('classic-03')
  const row = effectRows(catalog).find(row => row.definitionId === 'classic-03')!
  const action = { type: 'PLAY_CARD', cardId: 'test-effect' } as const
  const original = act(state, catalog, action)
  expect(isAreaEffect(row.defaultFx)).toBe(true)
  expect(visualEffects).toHaveProperty('quake-fissure')
  for (const override of ['full-ice', 'none'] as const) {
    const recorder = createPresentationRecorder(state, catalog, { [row.key]: override })
    const results = act(state, catalog, action, undefined, recorder.observe)
    expect(withoutLogDetails(results.state)).toEqual(original.state)
    const cues = recorder.steps.flatMap(step => step.cues)
    const areas = cues.flatMap(cue => cue.areas ?? []).filter(area => area.source === 'test-effect')
    expect(new Set(areas.map(area => area.style))).toEqual(new Set(override === 'none' ? [] : [override]))
  }
})

it('发布表包含全部实际选项，原有预设和明确选择在重新读入后保持一致', () => {
  const rows = effectRows(catalog)
  const row = rows.find(row => row.definitionId === 'classic-03')!
  const basic = rows.find(row => !row.defaultFx)!
  const state = activeBattle('classic-03')
  const action = { type: 'PLAY_CARD', cardId: 'test-effect' } as const
  const capture = (assignments: Parameters<typeof createPresentationRecorder>[2]) => {
    const recorder = createPresentationRecorder(state, catalog, assignments)
    act(state, catalog, action, undefined, recorder.observe)
    return recorder.steps
  }
  expect(capture(fixedEffectAssignments(rows, {}))).toEqual(capture({}))
  const changed = { [row.key]: 'full-ice' } as const
  const released = JSON.parse(JSON.stringify(fixedEffectAssignments(rows, changed)))
  expect(Object.keys(released)).toHaveLength(rows.length)
  expect(released[basic.key]).toBe('none')
  expect(released[row.key]).toBe('full-ice')
  expect(capture(released)).toEqual(capture(changed))
})

it('占星只在猜中时触发半场星雨，敌方牌手和三路随从均有命中记录', () => {
  const state = activeBattle('constellations-11')
  state.players.p2.deck = [{ id: 'answer', definitionId: 'knights-5' }]
  const opened = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  const view = opened.state.pendingChoice!
  const answer = view.continuation.kind === 'starChoice' ? view.continuation.answerId! : ''
  const areas = (cues: typeof opened.cues) => cues.flatMap(cue => cue.areas ?? []).filter(area => area.style === 'half-meteor')
  expect(areas(opened.cues)).toEqual([])
  const missed = recordAct(opened.state, { type: 'CHOOSE_OPTION', optionId: view.options.find(option => option.id !== answer)!.id })
  expect(areas(missed.cues)).toEqual([])
  const correct = recordAct(opened.state, { type: 'CHOOSE_OPTION', optionId: answer })
  expect(areas(correct.cues).filter(area => area.phase === 'hit').map(area => area.target)).toEqual([
    ...state.players.p2.units.map(unit => unit.id), 'p2',
  ])
  expect(correct.state.players.p2.health).toBe(state.players.p2.health - 3)
})

it('火焰行者逐一移动到实际目标再显示伤害，扫荡完才散去', () => {
  const state = activeBattle('classic-03')
  const walker = state.players.p1.units[0]
  walker.definitionId = 'potato-huoyanxingzhe'
  const rows = effectRows(catalog).filter(row => row.definitionId === walker.definitionId && row.group !== 'entry')
  expect(rows.map(row => row.defaultFx)).toEqual(['fire-sweep', 'fire-sweep', 'fire-sweep'])
  expect(Object.values(fixedEffectAssignments(rows, Object.fromEntries(rows.map(row => [row.key, 'full-fire'])))))
    .toEqual(['fire-sweep', 'fire-sweep', 'fire-sweep'])
  expect(fixedEffectAssignments(rows, { [rows[0].key]: 'field-fire' })[rows[0].key]).toBe('field-fire')
  const result = recordAct(state, { type: 'END_TURN' })
  const frames = result.cues.flatMap(cue => cue.areas ?? []).filter(area => area.style === 'fire-sweep' && area.source === walker.id)
  expect(result.cues.filter(cue => cue.source === walker.id && cue.targets.includes(walker.id))
    .flatMap(cue => cue.visuals ?? [])).not.toContain('fire-sweep')
  const castCues = result.cues.filter(cue => cue.source === walker.id && cue.kind === 'skill')
  expect(castCues).not.toHaveLength(0)
  const intro = { frame: result.steps[0].frame, cues: [castCues[0]] }
  expect(isStandaloneSkill(intro, false)).toBe(true)
  expect(isStandaloneSkill(intro, true)).toBe(false)
  expect(isStandaloneSkill({ ...intro, cues: [{ ...castCues[0], areas: frames }] }, false)).toBe(false)
  expect(isStandaloneSkill({ ...intro, cues: [castCues[0], castCues[0]] }, false)).toBe(false)
  expect(soundsInStep({ frame: result.steps[0].frame, cues: castCues }, 850, 0, false)).toEqual([])
  const [left, middle, right] = state.players.p2.units
  expect(frames.filter(frame => frame.phase === 'hit').map(frame => frame.target))
    .toEqual([left.id, middle.id, state.players.p1.units[1].id, right.id, state.players.p1.units[2].id, 'p2', 'p1'])
  expect(frames.filter(frame => frame.phase === 'travel' || frame.phase === 'hit').map(frame => [frame.phase, frame.target]))
    .toEqual([left.id, middle.id, state.players.p1.units[1].id, right.id, state.players.p1.units[2].id, 'p2', 'p1']
      .flatMap(target => [['travel', target], ['hit', target]]))
  const opening = result.steps.find(step => areasInStep(step).some(area => area.phase === 'travel'))
  expect(opening?.frame.players.p2.units[0].currentHealth).toBe(left.currentHealth)
  const travel = result.steps.filter(step => areasInStep(step).some(area => area.phase === 'travel'))
  expect(travel).toHaveLength(7)
  for (const step of travel) {
    expect(isSweepTravel(step, false)).toBe(true)
    expect(isSweepTravel(step, true)).toBe(false)
    expect(isSweepTravel({ ...step, cues: [...step.cues, ...step.cues] }, false)).toBe(false)
    const anchors = actionAnchors(step)
    const target = areasInStep(step).find(area => area.phase === 'travel')!.target!
    expect(anchors?.has(walker.id)).toBe(true)
    expect(anchors?.has(target)).toBe(true)
    if (target === 'p1' || target === 'p2') expect(anchors?.has(target + ':portrait')).toBe(true)
  }
  expect(actionAnchors({ ...travel[0], cues: [...travel[0].cues, ...travel[1].cues] })).toBeUndefined()
  expect(withSweepFinishes(result.steps).flatMap(step => areasInStep(step)).findLast(area => area.style === 'fire-sweep'))
    .toMatchObject({ phase: 'finish', id: frames[0].id })
  expect(projectOnlineSteps(result.steps, undefined).flatMap(step => step.cues).flatMap(cue => cue.areas ?? []))
    .toContainEqual(frames[0])
})

it.each(['fire-sweep', 'water-sweep', 'laser-column-red', 'laser-column-blue', 'laser-column-green', 'holy-column', 'dark-column'] as const)
('%s 到达后停在密文选择处，选择后继续同一次扫荡', style => {
  const state = activeBattle('classic-03')
  const walker = state.players.p1.units[0]
  walker.definitionId = 'potato-huoyanxingzhe'
  const assignments = Object.fromEntries(effectRows(catalog).filter(row => row.definitionId === walker.definitionId)
    .map(row => [row.key, style]))
  state.players.p2.ciphers = [{ id: 'substitute', definitionId: 'yuepunk-11' }]
  const opened = recordAct(state, { type: 'END_TURN' }, assignments)
  expect(opened.state.pendingChoice?.mode).toBe('cipher')
  const hold = areasInStep(opened.steps.at(-1)).find(area => area.style === style)
  expect(hold).toMatchObject({ phase: 'paused', holdForChoice: true })
  expect(opened.steps.flatMap(step => areasInStep(step)).find(area => area.style === style && area.phase === 'travel'))
    .toMatchObject({ target: state.players.p2.units[0].id })
  expect(withSweepFinishes(opened.steps).flatMap(step => areasInStep(step)).some(area => area.phase === 'finish')).toBe(false)
  const resumed = recordAct(opened.state, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline', muteCipherWave: true }, assignments)
  expect(resumed.steps.flatMap(step => areasInStep(step))).toContainEqual(expect.objectContaining({ id: hold!.id, phase: 'hit' }))
  expect(withSweepFinishes(resumed.steps).flatMap(step => areasInStep(step))).toContainEqual(
    expect.objectContaining({ id: hold!.id, phase: 'finish' }))
})

it('斜向火柱节省透明像素，转向时保留火焰和落点光晕', () => {
  const origin = { x: 720, y: 601 }, first = { x: 320, y: 231 }
  const straight = flameSurface(origin, origin, first, true)
  expect(straight.width * straight.height).toBeLessThan(400 * 600)
  for (const to of [first, { x: 1110, y: 231 }, { x: 2000, y: 900 }, { x: 95, y: 695 }]) {
    const box = flameSurface(origin, first, to, true)
    const cos = Math.cos(box.angle), sin = Math.sin(box.angle)
    let clearance = Infinity
    for (let time = 0; time <= 680; time += 11) {
      for (const run of jetRuns(origin, first, to, time, 315, 1500, 5, false, 62)) {
        for (const p of run) {
          const x = (p.x - box.left) * cos + (p.y - box.top) * sin
          const y = (p.y - box.top) * cos - (p.x - box.left) * sin
          clearance = Math.min(clearance, x, y, box.width - x, box.height - y)
        }
      }
    }
    expect(clearance).toBeGreaterThan(50)
  }
})

it('喷流前缘和收尾连续移动，转向近处后正好到达落点', () => {
  const origin = {x:0,y:0}, far = {x:900,y:0}, near = {x:0,y:479}
  for (let t=37;t<=44;t++) {
    expect(jetRuns(origin,origin,far,t,60,900,1,false,30)[0].at(-1)?.x).toBeCloseTo(t)
    expect(jetRuns(origin,far,far,t,60,900,1,true,30)[0][0].x).toBeCloseTo(t)
  }
  expect(jetRuns(origin,far,far,900,60,900,1,true,30)).toEqual([])
  expect(jetRuns(origin,far,near,1000,60,900,1,false,30)[0].at(-1)).toMatchObject({y:479,fraction:1})
})

it('喷流各段沿喷出时的角度飞行，停止转向后回到直线', () => {
  const origin = { x: 0, y: 0 }, from = { x: 100, y: 0 }, to = { x: 0, y: 100 }
  const sample = (elapsed: number, radius: number, closing = false) => jetSample(origin, from, to, elapsed, 60, radius, 1, closing)
  expect(sample(60, 10)?.y).toBeGreaterThan(9)
  expect(sample(60, 70)).toMatchObject({ x: 70, y: 0 })
  expect(sample(160, 100)?.x).toBeCloseTo(0)
  expect(sample(160, 100)?.y).toBeCloseTo(100)
  expect(sample(160, 50)?.x).toBeCloseTo(0)
  expect(sample(160, 50)?.y).toBeCloseTo(50)
  expect(sample(45, 10, true)).toBeUndefined()
  expect(sample(45, 55, true)).toMatchObject({ x: 55, y: 0 })
})

it('银花替队友承担伤害时，火柱从原目标扫向银花再命中', () => {
  const state = activeBattle('classic-03')
  state.players.p1.units[0].definitionId = 'potato-huoyanxingzhe'
  const [original, protector] = state.players.p2.units
  protector.definitionId = 'yuepunk-yinhua'
  const result = recordAct(state, { type: 'END_TURN' })
  const frames = result.steps.flatMap(step => areasInStep(step)).filter(area => area.style === 'fire-sweep')
  expect(frames.filter(area => area.phase === 'travel' || area.phase === 'hit').slice(0, 3).map(area => [area.phase, area.target]))
    .toEqual([['travel', original.id], ['travel', protector.id], ['hit', protector.id]])
})

it('用牌记录真实的手牌位置和选中目标，抽牌记录到手位置并隐藏私有牌面', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  const played = recordAct(state, { type: 'PLAY_CARD', cardId: 'drone', targetId: 'p2' })
  expect(played.cues.find(cue => cue.kind === 'card')).toMatchObject({
    source: 'drone', targets: ['p2'], handMotion: { direction: 'out', index: 0 },
  })
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('DRAW', 'p1')], undefined, null, recorder.observe)
  const drawn = recorder.steps.flatMap(step => step.cues).find(cue => cue.kind === 'draw')
  expect(drawn).toMatchObject({ source: 'p1:deck', handMotion: { direction: 'in', index: 1 } })
  expect(drawn?.display).toBeDefined()
  expect(projectOnlineSteps(recorder.steps, 'p2').flatMap(step => step.cues).find(cue => cue.kind === 'draw')?.display)
    .toBeUndefined()
})

it.each(['throw-dirt-bomb', 'throw-egg', 'throw-cake', 'throw-beer', 'throw-hammer', 'throw-slipper',
  'rapid-burst', 'drift-heart', 'drift-soul'] as const)('%s 只在敌方牌手实际受到伤害时从来源播放一次', style => {
  const state = activeBattle('classic-02')
  const row = effectRows(catalog).find(row => row.definitionId === 'classic-02' && row.group === 'play')!
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: 'p2' }, { [row.key]: style })
  expect(result.cues.filter(cue => cue.visuals?.includes(style)))
    .toMatchObject([{ kind: 'damage', source: 'p1', targets: ['p2'] }])
  const index = result.steps.findIndex(step => step.cues.some(cue => cue.visuals?.includes(style)))
  const hit = result.steps[index]
  const before = result.steps[index - 1].frame
  const flight = projectileFlight(hit, before)
  if (style.startsWith('throw-') || style === 'rapid-burst') {
    expect(flight?.frame).toBe(before)
    expect(flight?.cues).toEqual([])
    expect(before.players.p2.health).toBeGreaterThan(hit.frame.players.p2.health)
    expect(projectileFlight(hit)).toBeUndefined()
    expect(projectileFlight({ ...hit, cues: [...hit.cues, result.steps[0].cues[0]] }, before)).toBeUndefined()
  } else expect(flight).toBeUndefined()
})

it.each([
  ['ATTACK_DAMAGE', 'p2', 'slash'],
  ['SKILL_DAMAGE', 'p2', 'skill-beam'],
  ['SKILL_DAMAGE', undefined, 'burst'],
  ['CARD_DAMAGE', 'p2', 'card-beam'],
  ['CARD_DAMAGE', 'p1', 'burst'],
] as const)('确认最终败北后按 %s 和来源 %s 选择 %s', (damageSource, owner, defeatStyle) => {
  const state = match()
  const unit = state.players.p2.units[0]
  unit.status = 'ALIVE'
  state.players.p1.health = 2
  const recorder = createPresentationRecorder(state, catalog)
  const source = damageSource === 'CARD_DAMAGE' ? owner! : owner ? unit.id : 'departed'
  resolve(state, catalog, [event('RECEIVE_DAMAGE', owner ?? 'p2', source, ['p1'], { amount: 4, damageSource })],
    undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'defeat')).toMatchObject([
    { eventType: 'MATCH_RESULT', owner: 'p1', targets: ['p1:portrait'], defeatStyle },
  ])
})

it('牌库耗尽播放镰刀，投降只播放白旗', () => {
  const state = match()
  state.players.p1.deck = []
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('DRAW', 'p1')], undefined, null, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'defeat'))
    .toMatchObject([{ defeatStyle: 'scythe', owner: 'p1' }])
  const finish = recorder.steps.find(step=>step.cues.some(cue=>cue.kind==='defeat'))!
  expect(presentationDuration(finish,{rapidShare:.01})).toBe(3600)
  expect(recordAct(match(), { type: 'SURRENDER', playerId: 'p1' }).cues.map(cue => cue.kind)
    .filter(kind => kind === 'surrender' || kind === 'defeat')).toEqual(['surrender'])
})

it.each([
  ['knights-modeleide', 'mordred', 'p1'],
  ['constellations-chunvzuo', 'virgo', 'p2'],
] as const)('%s 通过专属技能确认斩杀，两边与观战都保留专属动画', (definitionId, defeatStyle, owner) => {
  const opponent = owner === 'p1' ? 'p2' : 'p1'
  const deck = { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(1)] }
  const state = createMatch(catalog, { p1: sampleDeck, p2: sampleDeck, [owner]: deck }, 32)
  const player = state.players[owner]
  const unit = player.units[0]
  unit.status = 'ALIVE'
  player.discard = Object.values(catalog.cards).filter(card => card.type === 'audio' && !card.derivedOnly)
    .slice(0, 20).map(card => ({ id: 'discard-' + card.id, definitionId: card.id }))
  player.diceSize = 6
  player.diceWeights = [0, 0, 0, 0, 0, 1]
  if (unit.marks) unit.marks.count = 30
  const recorder = createPresentationRecorder(state, catalog)
  const trigger = defeatStyle === 'mordred' ? event('DEATH', owner, unit.id, [unit.id], { destroy: true }) : event('ROLL_DICE', owner)
  resolve(state, catalog, [trigger], undefined, null, recorder.observe)
  expect(state.winner).toBe(owner)
  for (const steps of [recorder.steps, projectOnlineSteps(recorder.steps, owner), projectOnlineSteps(recorder.steps, opponent),
    projectSpectatorSteps(recorder.steps, 'public')]) {
    expect(steps.flatMap(step => step.cues).filter(cue => cue.kind === 'defeat'))
      .toMatchObject([{ source: unit.id, owner: opponent, targets: [opponent + ':portrait'], defeatStyle }])
    if (defeatStyle === 'mordred') {
      const step = steps.find(step => step.cues.some(cue => cue.kind === 'defeat'))!
      expect(isDeployedDefeatSource(step.frame, unit.id)).toBe(true)
    }
  }
})

it('七连斩只移动已有战场卡框，没有随从来源时从第一刀起播', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  expect(isDeployedDefeatSource(state, unit.id)).toBe(true)
  unit.status = 'NOT_DEPLOYED'
  expect(isDeployedDefeatSource(state, unit.id)).toBe(false)
  expect(isDeployedDefeatSource(state, 'p1')).toBe(false)
  const { cuts, cutSpan, lead, shatter } = mordredTimeline(true)
  const duration = defeatDuration('mordred', true)
  expect((cuts[0] - lead) * duration).toBeCloseTo(340)
  expect((shatter - (cuts[6] - lead + cutSpan)) * duration).toBeCloseTo(1500)
  const sounds = defeatSounds('mordred', duration, true)
  expect(sounds.map(sound => sound.tone)).toEqual([...Array(7).fill('mordred-cut'), 'mordred-break'])
  expect(sounds[0].position).toBeCloseTo(cuts[0] * duration)
})

it.each([3, 2])('乌列阵亡画面和技能发动时显示实例的 %s 层基础休眠，减层画面才更新', baseSleep => {
  const state = match()
  const uriel = state.players.p1.units[0]
  Object.assign(uriel, { definitionId: 'gods-wulie', status: 'ALIVE', baseSleep })
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('DEATH', 'p1', uriel.id, [uriel.id], { destroy: true })], undefined, undefined, recorder.observe)
  const frames = recorder.steps.flatMap(({ frame, cues }) => cues
    .filter(cue => ['death', 'skill', 'sleep'].includes(cue.kind))
    .map(cue => [cue.kind, frame.players.p1.units[0].sleep]))
  expect(frames).toEqual([['death', baseSleep], ['skill', baseSleep], ['sleep', baseSleep - 1]])
})

it.each([
  [1, 1, '+1/+1'], [-2, -3, '-2/-3'], [3, 0, '+3攻击力'], [0, 2, '+2生命值'], [0, -2, '-2生命值'],
] as const)('将攻击与生命属性变化 %s/%s 显示为 %s', (attack, health, label) => {
  const state = match()
  const target = state.players.p1.units[0]
  target.status = 'ALIVE'
  const recorder = createPresentationRecorder(state, catalog)
  const buff = event('CARD_EFFECT', 'p1', 'stat-test', [target.id], {
    effects: [{ handler: 'modifyStats', target: 'selected', stats: { attack, health } }],
  })
  resolve(state, catalog, [buff], undefined, undefined, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'stats')).toMatchObject([{ label }])
})

it('只改生命上限时明确标明生命上限', () => {
  const state = match()
  const target = state.players.p1.units[0]
  const recorder = createPresentationRecorder(state, catalog)
  target.baseMaxHealth += 2
  recorder.observe(state, state.history.at(-1)!)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'stats'))
    .toMatchObject([{ label: '+2生命上限' }])
})

it('可把授剑分配给属性增益，只在目标得到增益时播放', () => {
  const state = activeBattle('avalon-2')
  const [target] = state.players.p1.units
  target.definitionId = 'avalon-merlin'
  state.players.p1.energy = 7
  const row = effectRows(catalog).find(row => row.definitionId === 'avalon-2' && row.group === 'play')!
  const recorder = createPresentationRecorder(state, catalog, { [row.key]: 'sword-handoff' })
  expect(act(state, catalog, { type: 'PLAY_CARD', cardId: 'test-effect', targetId: target.id }, undefined, recorder.observe).ok).toBe(true)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('sword-handoff')))
    .toMatchObject([{ kind: 'stats', targets: [target.id] }])
})

it('入场和唤醒只播放特效与音效，联机影像耐久跳字按客户端语言显示', () => {
  const state = match()
  const [entering, waking] = state.players.p1.units
  Object.assign(waking, { status: 'DORMANT', sleep: 0, currentHealth: 0 })
  state.players.p1.image = { card: { id: 'last-durability', definitionId: 'yuepunk-10' }, durability: 1 }
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [
    event('ENTER', 'p1', entering.id, [entering.id]),
    event('WAKE', 'p1', waking.id, [waking.id]),
    event('IMAGE_DECAY', 'p1', 'last-durability', ['last-durability']),
  ], undefined, undefined, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  const transitions = cues.filter(cue => cue.kind === 'enter' || cue.kind === 'wake')
  expect(transitions).toMatchObject([
    { kind: 'enter', replacementAnimation: defaultEntryAnimations[entering.definitionId],
      replacement: { before: { artId: entering.definitionId, concealed: true }, after: { artId: entering.definitionId, concealed: false } } },
    { kind: 'wake', visuals: ['wake'] },
  ])
  expect(transitions[1].replacement).toBeUndefined()
  const onlineCue = projectOnlineSteps(recorder.steps, 'p1').flatMap(step => step.cues).find(cue => cue.kind === 'image')!
  expect(onlineCue).toMatchObject({ label: '-1 耐久', targets: ['p1:image'] })
  expect(displayCueLabel(onlineCue)).toBe('-1 耐久')
  setLanguage('en')
  expect(displayCueLabel(onlineCue)).toBe('-1 Durability')
  expect(displayCueLabel({ ...onlineCue, label: '+1攻击力 · +2生命上限 · +格挡' }))
    .toBe('+1 Attack · +2 Maximum Health · +Block')
  expect(cues.find(cue => cue.kind === 'image')!.order).toBeLessThan(cues.find(cue => cue.kind === 'destroy')!.order)
})

it('满手销毁与影像被摧毁都有具体牌名、牌面和正确来源牌区', () => {
  const state = match()
  const player = state.players.p1
  player.hand = Array.from({ length: 7 }, (_, i) => ({ id: 'held-' + i, definitionId: 'classic-01' }))
  player.deck = [{ id: 'overflow', definitionId: 'yuepunk-11', phantom: true }]
  player.image = { card: { id: 'lake', definitionId: 'yuepunk-10' }, durability: 1 }
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('DRAW', 'p1'), event('IMAGE_DECAY', 'p1', 'decay', ['lake'])], undefined, undefined, recorder.observe)
  const destroyed = recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'destroy')
  expect(destroyed).toMatchObject([
    { eventType: 'CARD_DESTROY', source: 'overflow', targets: ['p1:hand'], display: { name: '替身', marks: ['phantom'] } },
    { eventType: 'IMAGE_DESTROY', source: 'lake', cardOrigin: 'p1:image', targets: ['p1:image'], display: { name: '显灵' } },
  ])
  expect(destroyed.map(soundForCue)).toEqual(['card-burn', 'destroy'])
  expect(destroyed.map(cue => cardProcessTiming(cue, 'p1', 1)?.ending)).toEqual([1000, 480])
  const burn = cardProcessTiming(destroyed[0], 'p1', 1)!
  expect(burn.duration - burn.exitAt).toBe(1000)
  expect(state.history.filter(item => ['CARD_DESTROY', 'IMAGE_DESTROY'].includes(item.type)).map(item => item.message))
    .toEqual(['替身因手牌已满被销毁', '玩家一的影像「显灵」被摧毁'])
})

it('联机双方和观战者看到已销毁牌的牌面与日志，其他隐藏牌保持隐藏', () => {
  const state = match()
  const shown = { id: 'destroy-hand', definitionId: 'classic-02' }
  const secret = { id: 'private-hand', definitionId: 'classic-07' }
  const cipher = { id: 'destroy-cipher', definitionId: 'classic-13' }
  const deck = { id: 'destroy-deck', definitionId: 'classic-10' }
  Object.assign(state.players.p2, { hand: [shown, secret], ciphers: [cipher], deck: [deck],
    image: { card: { id: 'destroyed-image', definitionId: 'yuepunk-10' }, durability: 1 } })
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [
    event('CARD_DESTROY', 'p2', shown.id, [shown.id], { card: shown, fromHand: true }),
    event('CARD_DESTROY', 'p2', cipher.id, [cipher.id], { card: cipher, fromCipher: true }),
    event('CARD_DESTROY', 'p2', deck.id, [deck.id], { card: deck, fromDeck: true }),
    event('IMAGE_DESTROY', 'p2', 'destroyed-image', ['destroyed-image']),
  ], undefined, undefined, recorder.observe)
  for (const viewer of ['p1', 'p2', undefined] as const) {
    const cues = projectOnlineSteps(recorder.steps, viewer).flatMap(step => step.cues).filter(cue => cue.kind === 'destroy')
    expect(cues.map(cue => cue.display?.cardId)).toEqual(['classic-02', 'classic-13', 'classic-10', 'yuepunk-10'])
    expect(cues.map(cue => cardProcessTiming(cue, viewer ?? 'p1', 1)?.turn)).toEqual([
      viewer === 'p2' ? 0 : 320, viewer === 'p2' ? 0 : 320, 320, 0,
    ])
    const publicState = projectOnlineGame(state, viewer)
    expect(publicState.players.p2.destroyed.map(card => card.id)).toEqual([shown.id, cipher.id, deck.id])
    expect(publicState.players.p2.discard.map(card => card.id)).toEqual(['destroyed-image'])
    expect(publicState.history.some(entry => entry.type === 'CARD_DESTROY' && entry.message?.includes('军用无人机'))).toBe(true)
    if (viewer !== 'p2') expect(publicState.players.p2.hand[0].id).not.toBe(secret.id)
  }
})

it('同一张衍生牌先显示使用，归堆后显示带双标记的销毁', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'marked', definitionId: 'yuepunk-1', derived: true, phantom: true }]
  const result = recordAct(state, { type: 'PLAY_CARD', cardId: 'marked' })
  const sequence = result.cues.filter(cue => ['card', 'discard', 'destroy'].includes(cue.kind))
  expect(sequence).toMatchObject([
    { kind: 'card', display: { name: '晨钟' } },
    { kind: 'destroy', targets: ['p1:discard'], display: { name: '晨钟', marks: ['derived', 'phantom'] } },
  ])
})

it.each([false, true])('普通攻击命中时合并连续扣血帧，保留原始录像和归位步骤，互击 %s', duel => {
  const state = match()
  const a = state.players.p1.units[0]
  const b = state.players.p2.units[0]
  a.status = 'ALIVE'
  if (duel) b.status = 'ALIVE'
  for (const unit of [a, b]) Object.assign(unit, { baseAttack: 2, baseMaxHealth: 12, currentHealth: 12 })
  const { steps } = recordAct(state, { type: 'ATTACK', unitId: a.id })
  const index = steps.findIndex(step => step.cues[0].kind === 'attack')
  const attack = steps[index].cues[0]
  const pending = steps.slice(index + 1)
  const contact = { id: attack.eventId, source: a.id, target: attack.targets[0] }
  const impact = contactExchange(contact, pending)!
  expect(impact.cues.map(cue => cue.targets[0])).toEqual(duel ? [b.id, a.id] : ['p2'])
  expect(impact.frame).toBe(pending[duel ? 1 : 0].frame)
  expect(pending[impact.cues.length].cues[0].kind).toBe('attack-return')
  const windup = steps.find(step => step.cues[0].kind === 'attack-windup')!
  expect(isBareAttackPose(windup, false)).toBe(true)
  expect(isBareAttackPose(windup, true)).toBe(false)
  expect(isBareAttackPose(pending[impact.cues.length], false)).toBe(true)
  expect(isBareAttackPose(steps[index], false)).toBe(false)
  const payment = steps.find(step => step.cues[0].kind === 'energy')!
  const combined = withAttackCosts(steps)
  const opening = combined.find(step => step.cues.includes(windup.cues[0]))!
  expect(opening.frame).toBe(windup.frame)
  expect(opening.cues).toEqual([payment.cues[0], windup.cues[0]])
  expect(presentationDuration(opening)).toBe(presentationDuration(windup))
  expect(payment.cues).toHaveLength(1)
  expect(actionAnchors(opening)).toEqual(actionAnchors(payment))
  expect(withAttackCosts([payment, steps[index], windup])).toHaveLength(3)
  for (const change of [{ owner: 'p2' as const }, { value: 1 }, { source: 'other' }, { parentId: 7 },
    { eventId: -1 }, { visuals: ['steal' as const] }]) {
    expect(withAttackCosts([{ ...payment, cues: [{ ...payment.cues[0], ...change }] }, windup])).toHaveLength(2)
  }
  const origin = payment.cues[0].source
  expect(actionAnchors(payment)).toEqual(new Set([origin, 'p1:energy', ...(origin === 'p1' ? ['p1:portrait'] : [])]))
  const endpoints = actionAnchors(steps[index], undefined, impact)
  expect(endpoints).toEqual(new Set(duel ? [a.id, b.id] : [a.id, 'p2', 'p2:portrait']))
  expect(actionAnchors({ ...windup, cues: [attack, ...impact.cues] })).toBeUndefined()
  expect(actionAnchors({ ...windup, cues: [{ ...attack, visuals: ['sword'] }] })).toBeUndefined()
  expect(isBareAttackPose({ ...windup, cues: [...windup.cues, ...impact.cues] }, false)).toBe(false)
  expect(contactExchange({ ...contact, target: 'other' }, pending)).toBeUndefined()
  expect(contactExchange(contact, [steps[index], ...pending])).toBeUndefined()
  if (duel) expect(contactExchange(contact, [pending[0], steps[index], pending[1]])).toBe(pending[0])
})

it('击杀后可随目标退场收势，插件销毁与弃置仍逐步播放，遇到反伤或缺失归位则等待', () => {
  const state = match()
  const a = state.players.p1.units[0], b = state.players.p2.units[0]
  Object.assign(a, { status: 'ALIVE', baseAttack: 9, prudent: true })
  Object.assign(b, { status: 'ALIVE', currentHealth: 1 })
  b.plugin = { card: { id: 'gear', definitionId: 'wulin-7.1' }, durability: 3, maxDurability: 3 }
  const action = { type: 'ATTACK', unitId: a.id } as const
  const triggered = recordAct(state, action).steps
  const death = triggered.findIndex(step => step.cues[0].kind === 'death')
  const reaction = triggered.find(step => step.cues[0].kind === 'attack')!.cues[0]
  expect(triggered[death + 1].cues[0].kind).toBe('skill')
  expect(canWithdrawOnDeath({ id: reaction.eventId, source: a.id, target: b.id }, triggered.slice(death))).toBe(false)
  b.silencedThroughTurn = state.turn
  const { steps } = recordAct(state, action)
  const index = steps.findIndex(step => step.cues[0].kind === 'attack')
  const hit = { id: steps[index].cues[0].eventId, source: a.id, target: b.id }
  const pending = steps.slice(index + 1)
  const tail = pending.slice(contactExchange(hit, pending)!.cues.length)
  expect(tail.flatMap(step => step.cues.map(c => c.kind))).toEqual(expect.arrayContaining(['death', 'destroy', 'discard', 'attack-return']))
  expect(canWithdrawOnDeath(hit, tail)).toBe(true)
  expect(canWithdrawOnDeath(hit, tail.slice(0, -1))).toBe(false)
  expect(canWithdrawOnDeath({ ...hit, id: -1 }, tail)).toBe(false)
  expect(canWithdrawOnDeath({ ...hit, target: a.id }, tail)).toBe(false)
  expect(canWithdrawOnDeath(hit, [tail[0], pending[0], ...tail.slice(1)])).toBe(false)
})

it('按结算次序展示突进、命中、反伤和阵亡，生命快照只在对应步骤变化', () => {
  const state = createMatch(catalog, { p1: sampleDeck, p2: { ...sampleDeck, units: [...sampleDeck.units].reverse() } }, 32)
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  attacker.status = defender.status = 'ALIVE'
  const action = { type: 'ATTACK', unitId: attacker.id } as const
  const withPresentation = recordAct(state, action)
  expect(withoutLogDetails(withPresentation.state)).toEqual(act(state, catalog, action).state)
  const { steps, cues } = withPresentation
  expect(cues.filter(cue => ['attack', 'damage', 'death'].includes(cue.kind)).map(cue => [cue.kind, cue.targets[0]]))
    .toEqual([['damage', 'p1'], ['attack', defender.id], ['damage', defender.id], ['death', defender.id],
      ['damage', attacker.id], ['death', attacker.id]])
  const attack = cues.find(cue => cue.kind === 'attack')!
  expect(cues.map(soundForCue).filter(Boolean)).toEqual(['damage', 'impact', 'damage', 'death', 'damage', 'death'])
  expect(cues.filter(cue => cue.eventId === attack.eventId).map(cue => cue.kind))
    .toEqual(['attack-windup', 'attack', 'attack-return'])
  expect(cues.findLast(cue => cue.kind === 'death')!.order)
    .toBeLessThan(cues.find(cue => cue.kind === 'attack-return')!.order)
  const reaction = cues.find(cue => cue.kind === 'skill')!
  expect(reaction.display).toMatchObject({ name: '约翰·斯塔普', tone: 'ember', glyph: '◇' })
  expect(reaction.order).toBeLessThan(cues.find(cue => cue.kind === 'damage')!.order)
  const reflection = steps.find(({ cues }) => cues.some(cue => cue.kind === 'damage' && cue.targets[0] === attacker.id))!
  expect(reflection.cues[0]).toMatchObject({ parentId: attack.eventId, value: 6,
    result: { before: 6, after: 0 }, attackHit: { id: attack.eventId, strike: false } })
  expect(cues.find(cue => cue.kind === 'damage' && cue.targets[0] === defender.id)?.attackHit)
    .toEqual({ id: attack.eventId, strike: true })
  expect(reflection.frame.players.p1.units[0]).toMatchObject({ currentHealth: 0, status: 'ALIVE' })
  expect(reflection.frame.players.p2.units[0]).toMatchObject({ status: 'DORMANT' })
  expect(reflection.frame.players.p2.units[0].currentHealth).toBeLessThanOrEqual(0)
  expect(cues.map(cue => cue.order)).toEqual(cues.map((_, i) => i + 1))
})

it('攻击弱档没有画面晃动，中高档在同样的打击方向逐档增强，同时被击中对象各档都回弹', () => {
  expect(attackShake(3, 1, 320, 0)).toBeUndefined()
  const medium = attackShake(4, 1, 320, 0)!
  const heavy = attackShake(8, 1, 320, 0)!
  expect(heavy.frames.length).toBeGreaterThan(medium.frames.length)
  expect(parseFloat(heavy.frames[1].translate)).toBeGreaterThan(parseFloat(medium.frames[1].translate))
  expect(attackShake(8, .38, 100, 0)?.duration).toBeLessThanOrEqual(100)
  const lightRecoil = attackRecoil(1, 0)
  const mediumRecoil = attackRecoil(4, 0)
  const heavyRecoil = attackRecoil(8, Math.PI)
  expect(lightRecoil[1].transform).toContain('perspective(310px) translate3d(5.67px, 0.00px, 10.08px)')
  expect(mediumRecoil[1].transform).toContain('perspective(310px) translate3d(9.45px, 0.00px, 16.80px)')
  expect(heavyRecoil[1].transform).toContain('perspective(310px) translate3d(-13.50px, 0.00px, 24.00px)')
  const shade = attackRecoil(8, Math.PI, 'shadow')
  expect(shade.map(f => f.offset)).toEqual(heavyRecoil.map(f => f.offset))
  expect(shade.at(-1)).toMatchObject({ translate: '0px 0px', scale: '1' })
  expect(heavyRecoil.some(f => String(f.filter).includes('drop-shadow'))).toBe(false)
  expect(heavyRecoil[1].transformOrigin).toBe('25% 50%')
  expect([1, 4, 8].map(damage => Math.round(attackRecoilDuration(damage) * .70))).toEqual([276, 296, 316])
  expect(lightRecoil.slice(1, -1).map(frame => Math.sign(parseFloat(String(frame.transform).split('rotateX(')[1]))))
    .toEqual([1, -1, 1, -1, 1, -1])
  expect(lightRecoil.at(-1)?.transform).toContain('translate3d(0.00px, 0.00px, 0.00px)')
  const approach = Array.from({ length: 12 }, (_, id) => attackApproach({ x: 0, y: 0 }, { x: 0, y: -160 }, id, 210, 319, -Math.PI / 2))
  expect(approach.some(frames => parseFloat(frames[2].translate as string) !== 0)).toBe(true)
  expect(approach.some(frames => parseFloat(frames[2].translate as string) === 0)).toBe(true)
  expect(approach.every(frames => frames[3].translate === '0px -160px' && frames[3].offset === 210 / 319))
    .toBe(true)
})

it('直击牌手的弧线从原位经过对位槽，然后命中牌手', () => {
  const frames = attackApproach({ x: 0, y: 0 }, { x: -180, y: -140 }, 1, 265, 374, Math.PI, { x: 0, y: -155 })
  expect(frames[0].translate).toBe('0px 0px')
  expect(frames[3]).toMatchObject({ translate: '0px -155px', offset: 265 / 374 / 2 })
  expect(frames[6]).toMatchObject({ translate: '-180px -140px', offset: 265 / 374 })
})

it('目标上沿空间不足时从出发侧命中，空间足够时保留松手方向', () => {
  const attacker = { left: 300, top: 460, width: 180, height: 240 }
  const target = { left: 300, top: 160, width: 180, height: 240 }
  const viewport = { width: 1600, height: 900 }
  expect(attackLanding(attacker, target, { x: 390, y: 180 }, viewport)).toEqual(attackLanding(attacker, target))
  expect(attackLanding(attacker, target, { x: 310, y: 280 }, viewport).contact.x).toBe(300)
})

it('沿松手坐标与目标中心的直线命中卡边，攻击者卡框和命中点接触', () => {
  const attacker = { left: 80, top: 210, width: 40, height: 80 }
  const target = { left: 60, top: 40, width: 80, height: 120 }
  expect(attackLanding(attacker, target).contact).toEqual({ x: 100, y: 160 })
  expect(attackLanding(attacker, target, { x: 100, y: 100 }).contact).toEqual({ x: 100, y: 160 })
  const right = attackLanding(attacker, target, { x: 110, y: 100 })
  expect(right.contact).toEqual({ x: 140, y: 100 })
  expect(attacker.left + right.x).toBe(target.left + target.width)
  const diagonal = attackLanding(attacker, target, { x: 20, y: 0 })
  expect(diagonal.contact).toEqual({ x: 60, y: 50 })
  expect(attacker.left + diagonal.x + attacker.width).toBe(target.left)
  expect(50).toBeGreaterThan(attacker.top + diagonal.y)
  expect(50).toBeLessThan(attacker.top + diagonal.y + attacker.height)
  const above = attackLanding(attacker, target, { x: 100, y: 0 })
  expect(above.contact).toEqual({ x: 100, y: 40 })
  expect(attacker.top + above.y + attacker.height).toBe(target.top)
  expect(attackBackstep(attacker, target, { x: 180, y: 100 }, { x: 180, y: 100 }).x).toBe(32)
  expect(attackBackstep(attacker, target, { x: 120, y: 100 }, { x: 120, y: 100 }).x).toBe(72)
  expect(attackBackstep(attacker, target, { x: 20, y: 100 }, { x: 20, y: 100 }).x).toBe(-32)
  expect(attackBackstep(attacker, target, { x: 100, y: -30 }, { x: 100, y: -30 }).y).toBe(-32)
})

it('庇佑在蓄力后打开选择，确认时归位，拒绝时才接触并结算攻击', () => {
  const state = match()
  Object.assign(state.players.p1.units[0], { status: 'ALIVE' })
  Object.assign(state.players.p2.units[0], { status: 'ALIVE', silencedThroughTurn: state.turn })
  state.players.p2.health = 20
  state.players.p2.ciphers = [{ id: 'blessing', definitionId: 'gods-21' }]
  const initial = recordAct(state, { type: 'ATTACK', unitId: state.players.p1.units[0].id })
  const windup = initial.cues.find(cue => cue.kind === 'attack-windup')!
  expect(windup.targets).toEqual([state.players.p2.slots.left])
  const choice = initial.state.pendingChoice!
  expect(choice.mode).toBe('cipher')
  expect(initial.cues.some(cue => cue.kind === 'attack')).toBe(false)
  const accepted = recordAct(initial.state, { type: 'CHOOSE_OPTION', optionId: choice.options.find(option => option.kind === 'card')!.id })
  expect(accepted.cues.filter(cue => cue.eventId === windup.eventId).map(cue => cue.kind)).toEqual(['attack-cancel'])
  expect(accepted.cues.some(cue => soundForCue(cue) === 'impact')).toBe(false)
  expect(accepted.cues.find(cue => cue.kind === 'damage' && cue.targets[0] === 'p2')!.order)
    .toBeGreaterThan(accepted.cues.find(cue => cue.kind === 'attack-cancel')!.order)
  const declined = recordAct(initial.state, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline' })
  expect(declined.cues.filter(cue => cue.eventId === windup.eventId).map(cue => cue.kind)).toEqual(['attack', 'attack-return'])
  expect(declined.cues.find(cue => cue.kind === 'attack')?.targets).toEqual([state.players.p2.slots.left])
})

it('随从变身记录翻牌的前后卡绘，同一形态换图仍产生淡入线索', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  Object.assign(unit, { definitionId: 'gods-mijiale', status: 'ALIVE', currentHealth: 2, skillActivations: 2 })
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('HEAL', 'p1', 'p1', [unit.id], { amount: 1 }),
    event('REPLACE_UNIT', 'p1', unit.id, [unit.id], { definitionId: 'gods-1.1', expectedDefinitionId: 'gods-mijiale' })],
  undefined, undefined, recorder.observe)
  const changes = recorder.steps.flatMap(({ cues, frame }) => cues
    .filter(cue => cue.kind === 'artwork' || cue.kind === 'replace')
    .map(cue => [cue.kind, cue.targets[0], frame.players.p1.units[0].definitionId]))
  expect(changes).toEqual([['artwork', unit.id, 'gods-mijiale'], ['replace', unit.id, 'gods-1.1']])
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.find(cue => cue.kind === 'artwork')?.replacement).toBeUndefined()
  expect(soundForCue(cues.find(cue => cue.kind === 'artwork')!)).toBeUndefined()
  const replacement = cues.find(cue => cue.kind === 'replace')!
  expect(soundForCue(replacement)).toBe('replace')
  expect(soundOffsetForCue(replacement, 1920, 0, false)).toBeCloseTo(1305.6)
  expect(soundOffsetForCue(replacement, 730, 0, false)).toBeCloseTo(496.4)
  expect(soundOffsetForCue(replacement, 1920, 0, true)).toBe(0)
  expect(replacement.replacement).toMatchObject({
    previousUnitId: unit.id, before: { artId: 'gods-mijiale-art-2' }, after: { artId: 'gods-1.1' },
  })
})

it('路西法攻击击杀触发变身，翻牌发生在接触后和攻击归位前', () => {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['gods-luxifa', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 32)
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  Object.assign(attacker, { status: 'ALIVE', marks: { count: 3, limit: 4 } })
  Object.assign(defender, { status: 'ALIVE', currentHealth: 1, baseAttack: 1 })
  const attack: Action = { type: 'ATTACK', unitId: attacker.id }
  const plain = act(state, catalog, attack)
  const recorded = recordAct(state, attack)
  expect(plain.ok).toBe(true)
  expect(withoutLogDetails(recorded.state)).toEqual(plain.state)
  expect(recorded.cues.filter(cue => ['attack-windup', 'attack', 'replace', 'attack-return'].includes(cue.kind))
    .map(cue => [cue.kind, cue.kind === 'replace' ? cue.targets[0] : cue.source]))
    .toEqual(['attack-windup', 'attack', 'replace', 'attack-return'].map(kind => [kind, attacker.id]))
  expect(recorded.state.players.p1.slots.left).toBe(attacker.id)
  expect(recorded.state.players.p1.units[0].definitionId).toBe('gods-1.1')
})

it('利维坦的技能变身以原实例槽位记录翻牌，结算结果独立于动画', () => {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['gods-liweitan', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 32)
  const leviathan = state.players.p1.units[0]
  Object.assign(leviathan, { status: 'ALIVE', marks: { count: 4, limit: 5 } })
  state.players.p1.hand = [{ id: 'buff', definitionId: 'classic-07' }]
  const action: Action = { type: 'PLAY_CARD', cardId: 'buff', targetId: leviathan.id }
  const recorded = recordAct(state, action)
  expect(withoutLogDetails(recorded.state)).toEqual(act(state, catalog, action).state)
  const flip = recorded.cues.find(cue => cue.kind === 'replace')
  expect(flip?.targets).toEqual([leviathan.id])
  expect(flip?.replacement).toMatchObject({
    previousUnitId: leviathan.id, before: { artId: 'gods-liweitan' }, after: { artId: 'gods-2.1' },
  })
  expect(recorded.state.players.p1.slots.left).toBe(leviathan.id)
})

it('次元召唤的翻牌保留己方卡绘，敌方和公开投影只能看到问号', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  state.players.p1.hand = [{ id: 'summon', definitionId: 'classic-18' }]
  const viewed = recordAct(state, { type: 'PLAY_CARD', cardId: 'summon', targetId: unit.id })
  const choice = viewed.state.pendingChoice!.options.find(option => option.kind === 'unit' && option.definitionId !== unit.definitionId)!
  const settled = recordAct(viewed.state, { type: 'CHOOSE_OPTION', optionId: choice.id })
  const replacement = settled.cues.find(cue => cue.kind === 'replace')?.replacement
  expect(replacement).toMatchObject({ previousUnitId: unit.id, before: { concealed: true, artId: unit.definitionId },
    after: { concealed: true, artId: choice.kind === 'unit' ? choice.definitionId : undefined } })
  for (const viewer of ['p2', undefined] as const) {
    const projected = projectOnlineSteps(settled.steps, viewer).flatMap(step => step.cues).find(cue => cue.kind === 'replace')
    expect(projected?.replacement).toMatchObject({ before: { concealed: true }, after: { concealed: true } })
    expect(projected?.replacement?.before.artId).toBeUndefined()
    expect(projected?.replacement?.after.artId).toBeUndefined()
  }
  const ownerCue = projectOnlineSteps(settled.steps, 'p1').flatMap(step => step.cues).find(cue => cue.kind === 'replace')
  expect(ownerCue?.replacement).toEqual(replacement)
})

it('繁琐复制时翻牌以被替换随从的旧实例为起点，以复制品为终点', () => {
  const state = match()
  const [researcher, copied] = state.players.p1.units
  Object.assign(researcher, { definitionId: 'classic-fansuo', status: 'ALIVE', marks: { count: 40 } })
  copied.status = 'ALIVE'
  resolve(state, catalog, [event('TURN_START', 'p1', 'p1')])
  const settled = recordAct(state, { type: 'CHOOSE_OPTION', optionId: copied.id })
  const flip = settled.cues.find(cue => cue.kind === 'replace')
  expect(flip?.targets).toEqual([settled.state.players.p1.slots.left])
  expect(flip?.targets[0]).not.toBe(researcher.id)
  expect(flip?.replacement).toMatchObject({
    previousUnitId: researcher.id, before: { artId: 'classic-fansuo' }, after: { artId: copied.definitionId },
  })
})

it('次元召唤替换成同一随从定义时仍会播放一次默认传送门动画', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  state.players.p1.hand = [{ id: 'summon', definitionId: 'classic-18' }]
  const cast = recordAct(state, { type: 'PLAY_CARD', cardId: 'summon', targetId: unit.id })
  expect(cast.cues.some(cue => cue.replacementAnimation)).toBe(false)
  const viewed = cast.state
  const choice = viewed.pendingChoice!.options.find(option => option.kind === 'unit')
  if (!choice) throw new Error('Expected a replacement candidate.')
  viewed.players.p1.units[0].definitionId = choice.definitionId
  const settled = recordAct(viewed, { type: 'CHOOSE_OPTION', optionId: choice.id })
  const replacements = settled.cues.filter(cue => cue.kind === 'replace')
  expect(replacements).toHaveLength(1)
  expect(replacements[0].replacementAnimation).toBe('portal')
  expect(replacements[0].replacement).toMatchObject({
    previousUnitId: unit.id, before: { artId: choice.definitionId }, after: { artId: choice.definitionId },
  })
})

it('传送门在释放时于牌手处开门一次，额外回合结算时不再播放', () => {
  const state = activeBattle('potato-11')
  const release = recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' })
  const portals = release.cues.filter(cue => cue.visuals?.includes('portal'))
  expect(portals).toMatchObject([{ kind: 'fx', targets: ['p1:portrait'], eventType: 'CARD_EFFECT' }])
  expect(release.cues.some(cue => cue.replacementAnimation)).toBe(false)
  expect(release.state.players.p1.pendingExtraTurns).toBe(1)
  expect(release.state.players.p2.pendingExtraTurns).toBe(1)
  const recorder = createPresentationRecorder(release.state, catalog, {})
  resolve(release.state, catalog, [event('TURN_START', 'p2')], undefined, null, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).some(cue => cue.visuals?.includes('portal'))).toBe(false)
  const row = effectRows(catalog).find(item => item.definitionId === 'potato-11' && item.group === 'play')!
  expect(recordAct(state, { type: 'PLAY_CARD', cardId: 'test-effect' }, { [row.key]: 'none' }).cues.some(cue => cue.visuals?.includes('portal'))).toBe(false)
})

it('替换动画有独立的分配项，次元召唤只在选定新随从后播放', () => {
  const rows = effectRows(catalog).filter(row => row.replacement && row.group !== 'entry' && !row.entryOf)
  expect(rows.map(row => row.tag).sort()).toEqual([
    'avalon:merlinTransform', 'capital:gordon', 'changePlayerSkin', 'deployReplacements', 'gods:leviathanBurst', 'gods:transformLucifer', 'offerCopy', 'offerReplacement',
    'replaceSourceUnit', 'replaceSourceUnit', 'replaceSourceUnit', 'wulin:masterOffer',
  ])
  const row = rows.find(row => row.definitionId === 'classic-18')!
  for (const style of ['none', 'portal', 'eject', 'earth', 'glow', 'mist', 'rappel', 'spotlight', 'window'] as const) {
    const assignments = { [row.key]: style }
    const state = match()
    const unit = state.players.p1.units[0]
    state.players.p1.hand = [{ id: 'summon', definitionId: 'classic-18' }]
    const announced = recordAct(state, { type: 'PLAY_CARD', cardId: 'summon', targetId: unit.id }, assignments)
    expect(announced.cues.some(cue => cue.replacementAnimation)).toBe(false)
    const choice = announced.state.pendingChoice!.options.find(option => option.kind === 'unit')!
    const settled = recordAct(announced.state, { type: 'CHOOSE_OPTION', optionId: choice.id }, assignments)
    const animation = settled.cues.find(cue => cue.kind === 'replace')!
    expect(animation.replacementAnimation).toBe(style === 'none' ? undefined : style)
    expect(animation.replacement?.after.artId).toBe(choice.definitionId)
    expect(projectOnlineSteps(settled.steps, 'p2').flatMap(step => step.cues).find(cue => cue.kind === 'replace'))
      .toMatchObject({ replacement: { after: { concealed: true } } })
    const step = settled.steps.find(step => step.cues.includes(animation))!
    const tones = soundsInStep(step, 1710, 0, false).map(sound => sound.tone)
    const tone = { none: 'replace', portal: 'portal-open', eject: 'impact', earth: 'stone-hit', glow: 'fx-gold',
      mist: undefined, rappel: 'stone-hit', spotlight: 'camera-shutter', window: 'glass-window-break' }[style]
    if (tone) expect(tones).toContain(tone)
    if (style === 'mist') {
      expect(tones).toEqual([])
      expect(soundsInStep(step, 1710, 0, true)).toEqual([])
    }
    if (style === 'rappel') {
      const duration = replacementAnimationDuration[style]
      expect(soundsInStep(step, duration, 0, false).at(-1)?.position)
        .toBeCloseTo(duration * rappelImpactBeat)
    }
    if (style === 'spotlight') {
      let index = 0
      const flashes = createSpotlightFlashBeats(() => [0, .999, .32, .72][index++ % 4])
      const duration = replacementAnimationDuration.spotlight
      const shutters = soundsInStep(step, duration, 0, false, undefined, flashes)
      const positions = shutters.map(sound => Math.round(sound.position))
      expect(positions).toEqual(flashes.map(beat => Math.round(beat * duration)))
      const gaps = positions.slice(1).map((position, index) => position - positions[index])
      expect(Math.min(...gaps)).toBe(80)
      expect(Math.max(...gaps)).toBe(170)
      expect(new Set(gaps).size).toBeGreaterThan(2)
      const tail = shutters.filter(sound => sound.position > 2995).map(sound => sound.gain!)
      expect(tail.length).toBeGreaterThan(3)
      expect(tail.every((gain, index) => !index || gain < tail[index - 1])).toBe(true)
      expect(tail.at(-1)).toBeLessThan(.3)
      expect(soundsInStep(step, 1000, 0, true)).toEqual([{ tone: 'camera-shutter', position: 0 }])
    }
    if (style === 'window') {
      expect(soundsInStep(step, 1000, 0, false)).toEqual([
        { tone: 'glass-window-break', position: 1000 * windowBreakBeat },
        { tone: 'stone-hit', position: 1000 * windowImpactBeat },
      ])
    }
    if (style !== 'none') expect(tones).not.toContain('replace')
  }
})

it('破窗跳跃高速冲入，过最高点时减速并换倾斜方向，随后加速落地', () => {
  const at = { x: 510, y: 440, width: 108, height: 126 }
  const frames = windowJumpPath(at, { width: 1320, height: 820 })
  const path = frames.map(frame =>
    [...String(frame.transform).matchAll(/-?[\d.]+(?=px|deg)/g)].map(match => Number(match[0])))
  const apex = path.reduce((index, point, candidate) => point[1] < path[index][1] ? candidate : index, 0)
  const speed = (from: number, to: number) => Math.abs(path[from][0] - path[to][0]) /
    (frames[to].offset! - frames[from].offset!) / path[0][0]
  expect(path[0][0] + at.x).toBeGreaterThan(1320)
  expect(path[apex - 1][2]).toBeLessThan(0)
  expect(path[apex][2]).toBe(0)
  expect(path[apex + 1][2]).toBeGreaterThan(0)
  expect(path.at(-1)?.slice(0, 2).map(Math.abs)).toEqual([0, 0])
  expect(speed(0, 2)).toBeGreaterThan(2.5)
  expect(speed(apex - 1, apex + 1)).toBeLessThan(.3)
  expect(speed(apex + 1, apex + 3)).toBeLessThan(speed(path.length - 3, path.length - 1))
  expect(speed(path.length - 3, path.length - 1)).toBeCloseTo(1.15, 1)
})

it('芙提雅随从替换和牌手换皮肤分别采用所选动画', () => {
  const rows = effectRows(catalog).filter(row => row.definitionId === 'classic-futiya' && row.replacement)
  const assignments = Object.fromEntries(rows.map(row => [row.key, row.replacement === 'player' ? 'eject' : 'earth'] as const))
  const state = match()
  const unit = state.players.p1.units[0]
  Object.assign(unit, { definitionId: 'classic-futiya', status: 'ALIVE', marks: { count: 19, limit: 20 } })
  state.players.p1.energy = 1
  const recorder = createPresentationRecorder(state, catalog, assignments)
  resolve(state, catalog, [event('TURN_END', 'p1', 'p1')], undefined, undefined, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'replace').map(cue => cue.replacementAnimation)).toEqual(['earth', 'earth', 'earth'])
  expect(cues.find(cue => cue.kind === 'skin-takeover')).toMatchObject({ replacementAnimation: 'eject', takeoverUnitArt: 'classic-futiya' })
  expect(state.players.p1.battleSkin).toBe('芙提雅')
})

it('破土替换在冲刺起点播放破空声，命中时再播放撞击声', () => {
  const [, rush, hit] = earthReplacementSounds(earthReplacementMs, false)
  expect(rush.tone).toBe('earth-rush')
  expect(rush.position).toBeCloseTo(1185)
  expect(hit.tone).toBe('stone-hit')
  expect(hit.position - rush.position).toBeCloseTo(100)
  expect(earthReplacementSounds(earthReplacementMs * .5, false).at(-1)?.position).toBeCloseTo(642.5)
})

it('使用真实伤害与治疗量，免除显示抵消且重复事件各自独立', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  Object.assign(unit, { status: 'ALIVE', block: true })
  const input = [
    event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 3 }),
    event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 2 }),
    event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 1 }),
    event('HEAL', 'p1', 'p1', [unit.id], { amount: 1 }),
    event('HEAL', 'p1', 'p1', [unit.id], { amount: 8 }),
    event('HEAL', 'p1', 'p1', [unit.id], { amount: 8 }),
  ]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, input, undefined, undefined, recorder.observe)
  const health = recorder.steps.flatMap(step => step.cues)
    .filter(cue => ['guard', 'damage', 'heal'].includes(cue.kind))
  expect(health.map(cue => [cue.kind, cue.value])).toEqual([
    ['guard', 0], ['damage', 2], ['damage', 1], ['heal', 1], ['heal', 2], ['heal', 0],
  ])
  expect(new Set(health.map(cue => cue.eventId)).size).toBe(health.length)
  expect(health.map(soundForCue)).toEqual([undefined, 'damage', 'damage', 'heal', 'heal', undefined])
  expect(unit.currentHealth).toBe(6)
})

it('分开呈现普通入场、换位、自然唤醒及卡牌唤醒，并跟随已记录的换位路径', () => {
  const state = match()
  const [left, middle] = state.players.p1.units
  const enter = recordAct(state, { type: 'ENTER', unitId: left.id, lane: 'left' })
  expect(enter.cues.find(cue => cue.kind === 'enter')?.targets).toEqual([left.id])
  expect(enter.cues.map(soundForCue).filter(Boolean)).toEqual(['enter'])
  const swap = recordAct(enter.state, { type: 'SWAP', lane: 'left' })
  const movement = swap.steps.find(step => step.cues[0]?.kind === 'swap')!
  const endpoints = actionAnchors(movement)!
  expect(endpoints.has(left.id) && endpoints.has(middle.id)).toBe(true)
  expect(endpoints.size).toBeLessThanOrEqual(4)
  expect(actionAnchors(movement, { action: 'SWAP', unitId: left.id, x: 100, y: 120 })).toBeUndefined()
  expect(actionAnchors({ ...movement, cues: [{ ...movement.cues[0], visuals: ['sword'] }] })).toBeUndefined()
  expect(swap.cues.find(cue => cue.kind === 'swap')?.move).toEqual([
    { id: left.id, from: 'left', to: 'middle' }, { id: middle.id, from: 'middle', to: 'left' },
  ])
  const dormant = swap.state.players.p1.units[0]
  Object.assign(dormant, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  const recorder = createPresentationRecorder(swap.state, catalog)
  resolve(swap.state, catalog, [event('TURN_START', 'p1')], undefined, undefined, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'sleep' || cue.kind === 'wake').map(cue => cue.kind))
    .toEqual(['sleep', 'wake'])
  Object.assign(dormant, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  swap.state.players.p1.hand.push({ id: 'wake-card', definitionId: 'classic-15' })
  const card = recordAct(swap.state, { type: 'PLAY_CARD', cardId: 'wake-card', targetId: dormant.id })
  expect(card.cues.find(cue => cue.kind === 'wake')?.targets).toEqual([dormant.id])
  expect(card.cues.map(soundForCue).filter(Boolean)).toEqual(['card', 'wake'])
})

it('布置密文时己方、同侧半公开和上帝视角可见，发动时向所有人公开', () => {
  const state = match()
  state.players.p1.hand.push({ id: 'cipher', definitionId: 'classic-13' })
  const planted = recordAct(state, { type: 'PLAY_CARD', cardId: 'cipher' })
  const [placement] = planted.cues.filter(cue => cue.kind === 'card')
  expect(planted.cues.filter(cue => cue.kind === 'card')).toHaveLength(1)
  expect(placement).toMatchObject({ label: '布置密文', cardReveal: 'owner' })
  expect(cardShowcaseDisplay(placement, 'p1')).toMatchObject({ name: '预谋', description: catalog.cards['classic-13'].description })
  expect(cardShowcaseDisplay(placement, 'p2')).toBeUndefined()
  expect(cardShowcaseDisplay(placement, 'p2', true)?.name).toBe('预谋')
  expect(placement.result).toBeUndefined()
  const onlinePlacement = (viewer?: 'p1' | 'p2') => projectOnlineSteps(planted.steps, viewer)
    .flatMap(step => step.cues).find(cue => cue.kind === 'card')
  expect(onlinePlacement('p1')?.display?.name).toBe('预谋')
  expect(onlinePlacement('p2')).toMatchObject({ label: '布置密文', display: undefined })
  expect(JSON.stringify(onlinePlacement('p2'))).not.toContain('classic-13')
  expect(onlinePlacement()).toBeUndefined()
  planted.state.active = 'p2'
  resolve(planted.state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4 })])
  const declined = recordAct(planted.state, { type: 'CHOOSE_OPTION', optionId: 'cipher:decline' })
  expect(declined.cues.some(cue => cue.kind === 'card')).toBe(false)
  const disclosed = recordAct(planted.state, { type: 'CHOOSE_OPTION', optionId: 'cipher' })
  expect(disclosed.cues.filter(cue => cue.kind === 'card').map(cue => cue.display?.name)).toEqual(['预谋'])
  for (const audience of ['public', 'p1', 'p2', 'full'] as const) {
    const visible = (result: typeof planted) => projectSpectatorSteps(result.steps, audience).flatMap(step => step.cues)
    expect(visible(planted).filter(cue => cue.kind === 'card' && cue.display).map(cue => cue.display?.name))
      .toEqual(audience === 'p1' || audience === 'full' ? ['预谋'] : [])
    expect(visible(declined).some(cue => cue.kind === 'card' && cue.display)).toBe(false)
    expect(visible(disclosed).filter(cue => cue.kind === 'card')).toEqual([expect.objectContaining({
      eventType: 'CIPHER_TRIGGER',
      display: expect.objectContaining({ name: '预谋', description: catalog.cards['classic-13'].description }),
    })])
  }
})

it('效果直接布置的密文也向同侧视角展示，牌名和效果留在己方侧', () => {
  const state = match()
  const recorder = createPresentationRecorder(state, catalog)
  const card = { id: 'secret-placement', definitionId: 'classic-13' }
  resolve(state, catalog, [event('PLACE_CIPHER', 'p2', 'p2', [card.id], { card })], undefined, null, recorder.observe)
  const ownCues = projectSpectatorSteps(recorder.steps, 'p2').flatMap(step => step.cues)
  expect(ownCues.filter(cue => cue.kind === 'card')).toMatchObject([
    { eventType: 'PLACE_CIPHER', owner: 'p2', display: { name: '预谋', description: catalog.cards[card.definitionId].description } },
  ])
  expect(projectOnlineSteps(recorder.steps, 'p1').flatMap(step => step.cues).find(cue => cue.kind === 'card'))
    .toMatchObject({ label: '布置密文', display: undefined })
})

it('死猫反弹的第二段公开展示原牌牌面后才播放牌手死亡', () => {
  const state = match()
  state.players.p1.ciphers = [{ id: 'dead-cat', definitionId: 'capital-18' }]
  state.active = 'p2'
  state.players.p1.health = 0
  resolve(state, catalog, [event('PLAYER_DEATH', 'p1', 'p1', ['p1'])])
  const revived = recordAct(state, { type: 'CHOOSE_OPTION', optionId: 'dead-cat' }).state
  const next = recordAct(revived, { type: 'END_TURN' }).state
  const result = recordAct(next, { type: 'END_TURN' })
  expect(result.state.winner).toBe('p2')

  const views = [result.steps, projectOnlineSteps(result.steps, 'p1'), projectOnlineSteps(result.steps, 'p2'),
    projectOnlineSteps(result.steps, undefined), projectSpectatorSteps(result.steps, 'public')]
  for (const steps of views) {
    const cues = steps.flatMap(step => step.cues)
    const cards = cues.filter(cue => cue.kind === 'card')
    expect(cards).toEqual([expect.objectContaining({ eventType: 'CARD_EFFECT', cardReveal: 'everyone',
      display: expect.objectContaining({ name: '死猫反弹', tone: 'cipher' }) })])
    expect(cards[0].order).toBeLessThan(cues.find(cue => cue.kind === 'defeat')!.order)
  }
})

it('主动游戏牌与查看后释放各自展示，子事件数字、抽牌、弃牌记录互相独立', () => {
  const state = createMatch(catalog, { p1: viewTestSetup.deck, p2: viewTestSetup.deck }, viewTestSetup.seed)
  const scope = state.players.p1.hand.find(card => card.definitionId === 'classic-11')!
  const use = recordAct(state, { type: 'PLAY_CARD', cardId: scope.id })
  const war = use.state.pendingChoice!.options.find(option => option.kind === 'card' && option.card.definitionId === 'classic-17')!
  const choose = recordAct(use.state, { type: 'CHOOSE_OPTION', optionId: war.id })
  expect([...use.cues, ...choose.cues].filter(cue => cue.kind === 'card').map(cue => cue.display?.name))
    .toEqual(['军用望远镜', '战意'])
  expect(use.cues.map(soundForCue).filter(Boolean)).toContain('view')
  expect(use.cues.filter(cue => cue.visuals?.includes('crystal-ball'))).toHaveLength(1)
  expect(choose.cues.map(cue => cue.kind)).toEqual(['card', 'draw'])
  expect(choose.state.history.some(event => event.type === 'DISCARD_INSERT')).toBe(true)
  expect(choose.cues.map(soundForCue).filter(Boolean)).toEqual(['card', 'draw'])
})

it.each([false, true])('查看时逐张展示释放的卡，未选中的卡也会展示（2v2：%s）', team => {
  const state = team
    ? createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 32)
    : match()
  state.active = 'p1'
  state.players.p1.energy = 7
  state.players.p1.hand = [{ id: 'scope', definitionId: 'classic-11' }]
  state.players.p1.deck = [
    { id: 'opportunity', definitionId: 'capital-8', derived: true },
    { id: 'war', definitionId: 'classic-17' },
    { id: 'pick', definitionId: 'classic-01' },
  ]
  const use = recordAct(state, { type: 'PLAY_CARD', cardId: 'scope' })
  expect(use.cues.some(cue => cue.cardRelease === 'inspect')).toBe(false)
  const choose = recordAct(use.state, { type: 'CHOOSE_OPTION', optionId: 'pick' })
  for (const steps of [choose.steps, projectOnlineSteps(choose.steps, 'p2'), projectSpectatorSteps(choose.steps, 'public')]) {
    const releases = steps.flatMap(step => step.cues.filter(cue => cue.cardRelease === 'inspect'))
    expect(releases).toMatchObject([
      { kind: 'card', cardOrigin: 'p1:deck', display: { name: '战意' } },
      { kind: 'card', cardOrigin: 'p1:deck', display: { name: '机遇' } },
    ])
    expect(steps.filter(step => step.cues.some(cue => cue.cardRelease === 'inspect'))).toHaveLength(2)
    const panel = renderToStaticMarkup(createElement(CardShowcase, {
      dock: null, item: { cue: releases[0], duration: 1000, released: false },
    }))
    expect(panel).toContain('被查看后释放')
    expect(panel).toContain('战意')
  }
})

it('退场渲染仅发生于正式退场结果，预留的跳过事件没有动画', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('LEAVE', 'p1', unit.id)], undefined, undefined, recorder.observe)
  expect(recorder.steps).toEqual([])
  const origin = createPresentationRecorder(state, catalog)
  const destination = createPresentationRecorder(state, catalog)
  state.players.p1.units.shift()
  origin.observe(state, { ...state.history.at(-1)!, status: 'running' })
  expect(origin.steps[0].cues).toMatchObject([{ kind: 'leave', targets: [unit.id] }])
  destination.observe(state, { ...state.history.at(-1)!, status: 'running', result: { destination: 'deck' } })
  expect(destination.steps[0].cues).toMatchObject([{ kind: 'leave', targets: ['p1:deck'] }])
})

it('入场不额外播放随从光环，真实的入场触发仍展示技能', () => {
  for (const id of ['potato-bingfengleisai', 'knights-kai']) {
    const deck = { ...sampleDeck, units: [id, ...sampleDeck.units.slice(1)] }
    const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 32)
    const unit = state.players.p1.units[0]
    const recorder = createPresentationRecorder(state, catalog)
    resolve(state, catalog, [event('ENTER', 'p1', unit.id, [unit.id])], undefined, null, recorder.observe)
    const cues = recorder.steps.flatMap(step => step.cues)
    expect(cues.some(cue => cue.kind === 'enter')).toBe(true)
    expect(cues.some(cue => cue.kind === 'skill' && cue.source === unit.id)).toBe(id === 'knights-kai')
    expect(cues.filter(cue => cue.kind === 'fx' && cue.eventType === 'ENTER')).toEqual([])
  }
})

it('所有随从有独立的入场分配，提前唤醒仍走唤醒动画', () => {
  expect(Object.keys(defaultEntryAnimations).sort()).toEqual(Object.keys(catalog.units).sort())
  const state = match()
  const [entering, waking] = state.players.p1.units
  Object.assign(waking, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
  const row = effectRows(catalog).find(row => row.group === 'entry' && row.definitionId === entering.definitionId)!
  const recorder = createPresentationRecorder(state, catalog, { [row.key]: 'window' })
  resolve(state, catalog, [
    event('ENTER', 'p1', entering.id, [entering.id]),
    event('WAKE', 'p1', waking.id, [waking.id], { early: true, forced: true }),
    event('LEAVE', 'p1', entering.id, [entering.id]),
  ], undefined, null, recorder.observe)
  for (const [view, steps] of [
    ['owner', projectOnlineSteps(recorder.steps, 'p1')],
    ['opponent', projectOnlineSteps(recorder.steps, 'p2')],
    ['public', projectSpectatorSteps(recorder.steps, 'public')],
    ['full', projectSpectatorSteps(recorder.steps, 'full')],
  ] as const) {
    const cues = steps.flatMap(step => step.cues).filter(cue => cue.kind === 'enter' || cue.kind === 'wake' || cue.kind === 'leave')
    const knowsPlan = view === 'owner' || view === 'full'
    expect(cues).toMatchObject([
      { kind: 'enter', replacementAnimation: 'window', replacement: { before: { concealed: true }, after: { artId: entering.definitionId, concealed: false } } },
      { kind: 'wake', visuals: ['wake'] },
      { kind: 'leave', replacement: { before: { artId: entering.definitionId, concealed: false }, after: { concealed: true } } },
    ])
    expect(cues[0].replacement?.before.artId).toBe(knowsPlan ? entering.definitionId : undefined)
    expect(cues[1].replacementAnimation).toBeUndefined()
    expect(cues[2].replacement?.after.artId).toBe(knowsPlan ? entering.definitionId : undefined)
    expect(soundForCue(cues[2])).toBe('unit-turn-down')
  }
})

it('驭人之道优先播放牌的入场动画，留空时使用随从分配，退场独立扣牌', () => {
  const state = match()
  const target = state.players.p2.units[0]
  state.players.p1.hand = [{ id: 'command', definitionId: 'yuepunk-7' }]
  state.players.p1.energy = 7
  const effect = effectRows(catalog).find(row => row.definitionId === 'yuepunk-7' && row.entryOf)!
  const entry = effectRows(catalog).find(row => row.definitionId === target.definitionId && row.group === 'entry')!
  const play = { type: 'PLAY_CARD', cardId: 'command', targetId: target.id } as const
  const assigned = recordAct(state, play, { [entry.key]: 'glow', [effect.key]: 'window' })
  expect(assigned.cues.find(cue => cue.kind === 'enter')).toMatchObject({ replacementAnimation: 'window', owner: 'p2' })
  const fallback = recordAct(state, play, { [entry.key]: 'glow', [effect.key]: 'none' })
  expect(fallback.cues.find(cue => cue.kind === 'enter')).toMatchObject({ replacementAnimation: 'glow', owner: 'p2' })
  target.status = 'ALIVE'
  const departure = recordAct(state, play, { [effect.key]: 'window' }).cues.find(cue => cue.kind === 'leave')!
  expect(departure.replacementAnimation).toBeUndefined()
  expect(soundForCue(departure)).toBe('unit-turn-down')
})

it('敌方迷雾入场即使没有入场前锚点，也会在雾最浓时用已公开的牌面盖过问号', () => {
  const state = match()
  const unit = state.players.p2.units[0]
  const row = effectRows(catalog).find(item => item.definitionId === unit.definitionId && item.group === 'entry')!
  const recorder = createPresentationRecorder(state, catalog, { [row.key]: 'mist' })
  resolve(state, catalog, [event('ENTER', 'p2', unit.id, [unit.id])], undefined, null, recorder.observe)
  const step = projectOnlineSteps(recorder.steps, 'p1').find(item => item.cues.some(cue => cue.kind === 'enter'))!
  const cue = step.cues.find(item => item.kind === 'enter')!
  expect(cue.replacement?.before).toEqual({ concealed: true })
  expect(cue.replacement?.after).toEqual({ artId: unit.definitionId, concealed: false })
  expect(step.frame.players.p2.units.find(item => item.id === unit.id)).toMatchObject({
    definitionId: unit.definitionId, status: 'ALIVE',
  })
  const duration = replacementAnimationDuration.mist
  const html = renderToStaticMarkup(createElement(ReplacementVisual, {
    flight: { cue, to: { left: 140, top: 60, width: 100, height: 125 } as DOMRect },
    duration, viewer: 'p1', reveal: false, viewport: { width: 1200, height: 800 },
  }))
  expect(html).toContain('--cover-at:' + duration * mistSwapBeat + 'ms')
  expect(html).toContain('covered-outgoing"><span class="replacement-board-face battle-row enemy-row" style="inset:auto;left:0;top:0;width:100px;height:125px"><span class="unit-card concealed-unit" data-unit-concealed="true"><svg class="concealed-unit-icon"')
  expect(html).toContain('class="covered-card covered-incoming"')
})

it('所有入场动画分别保留己方和敌方的原卡框尺寸，尺寸不同也不会拉伸占位符', () => {
  const from = { x: 100, y: 80, left: 100, top: 80, width: 120, height: 92 } as DOMRect
  const to = { x: 118, y: 78, left: 118, top: 78, width: 84, height: 135 } as DOMRect
  const viewport = { width: 820, height: 1180 }
  const artId = 'classic-as'
  for (const animation of [undefined, 'portal', 'eject', 'earth', 'glow', 'mist', 'rappel', 'spotlight', 'window'] as const) {
    for (const owner of ['p1', 'p2'] as const) {
      const html = renderToStaticMarkup(createElement(ReplacementVisual, {
        flight: { from, to, cue: { kind: 'enter', eventType: 'ENTER', replacementAnimation: animation, owner,
          source: 'old', targets: ['new'], order: 0, eventId: 1, parentId: null,
          replacement: { owner, previousUnitId: 'old', before: { artId, concealed: true }, after: { artId, concealed: false } } } },
        duration: animation ? replacementAnimationDuration[animation] : 1000, viewer: 'p1', reveal: false, viewport,
      }))
      if (!animation) {
        expect(html).toContain('class="replacement-face replacement-back"><span class="card-back"')
        expect(html).toContain('class="stock-rim"')
        expect(html).toContain('class="replacement-art-face" data-side="' + (owner === 'p1' ? 'home' : 'away') + '"')
      }
      const bounds = animation ? 'left:-18px;top:2px' : 'left:-18px;top:21.5px'
      expect(html).toContain(`style="inset:auto;${bounds};width:120px;height:92px"`)
      expect(html).toContain(owner === 'p1' ? 'friendly-row' : 'enemy-row')
      if (owner === 'p2') expect(html).toContain('concealed-unit-icon')
      else expect(html).toContain('data-unit-status="NOT_DEPLOYED"')
    }
  }
})

it('2v2 的所有入场动画只给随从主人和队友展示原牌，观战双方都使用牌背', () => {
  const deck = { ...sampleDeck, units: ['knights-kai', ...sampleDeck.units.slice(1)] }
  const box = { left: 140, top: 60, width: 100, height: 125 } as DOMRect
  for (const animation of ['portal', 'eject', 'earth', 'glow', 'mist', 'rappel', 'spotlight', 'window'] as const) {
    const state = createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: deck, p4: sampleDeck }, 32)
    const incoming = state.players.p3.units[0]
    const row = effectRows(catalog).find(item => item.definitionId === incoming.definitionId && item.group === 'entry')!
    const recorder = createPresentationRecorder(state, catalog, { [row.key]: animation })
    resolve(state, catalog, [event('ENTER', 'p3', incoming.id, [incoming.id])], undefined, null, recorder.observe)

    for (const viewer of ['p1', 'p2', 'p3', 'p4', undefined] as const) {
      const cue = projectOnlineSteps(recorder.steps, viewer).flatMap(step => step.cues).find(item => item.kind === 'enter')!
      const ally = viewer === 'p1' || viewer === 'p3'
      expect(cue.replacementAnimation).toBe(animation)
      expect(cue.replacement?.before).toEqual(ally ? { artId: incoming.definitionId, concealed: true } : { concealed: true })
      expect(cue.replacement?.after).toEqual({ artId: incoming.definitionId, concealed: false })
      const html = renderToStaticMarkup(createElement(ReplacementVisual, {
        flight: { from: box, to: box, cue }, duration: replacementAnimationDuration[animation],
        viewer: viewer ?? 'p1', teammate: teammateOf(viewer ?? 'p1'), spectating: !viewer,
        reveal: false, viewport: { width: 1200, height: 800 },
      }))
      expect(html.includes('data-unit-status="NOT_DEPLOYED"')).toBe(ally)
      expect(html.includes('concealed-unit-icon')).toBe(!ally)
    }
  }
})

it('从正式事件记录读取单张随从向空槽位的位移路径', () => {
  const state = match()
  const [unit] = state.players.p1.units
  state.players.p1.units.splice(1, 1)
  const recorder = createPresentationRecorder(state, catalog)
  const moves = [{ id: unit.id, from: 'left', to: 'middle' }]
  unit.lane = 'middle'
  const action: GameEvent = { ...state.history.at(-1)!, type: 'SWAP', sourceId: unit.id, playerId: 'p1',
    id: 100, parentId: null, position: 0, status: 'running', result: { moves } }
  recorder.observe(state, action)
  expect(recorder.steps[0].cues.find(cue => cue.kind === 'swap')?.move).toEqual(moves)
})

it('正式弃置使用手牌或牌堆的实际牌面和专属音效，普通出牌清理不重播弃置音效', () => {
  const state = match()
  const hand = { id: 'in-hand', definitionId: 'classic-02' }
  const deck = { id: 'in-deck', definitionId: 'yuepunk-11', phantom: true } as const
  state.players.p1.hand = [{ id: 'other', definitionId: 'classic-01' }, hand]
  state.players.p2.deck = [deck]
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [
    event('DISCARD', 'p1', 'skill', [hand.id], { card: hand, fromHand: true }),
    event('DISCARD', 'p2', 'skill', [deck.id], { card: deck, fromDeck: true }),
  ], undefined, undefined, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues).toMatchObject([
    { kind: 'discard', source: hand.id, owner: 'p1', discardFrom: 'hand', discardHandIndex: 1 },
    { kind: 'discard', source: deck.id, owner: 'p2', discardFrom: 'deck', display: { name: '替身', marks: ['phantom'] } },
  ])
  expect(cues.map(soundForCue)).toEqual(['discard', 'discard'])
  const timings = cues.map(cue => cardProcessTiming(cue, 'p1', 1)!)
  expect(timings.map(timing => [timing.turn, timing.hold, timing.exitAt, timing.duration])).toEqual([
    [0, 1200, 1480, 1860], [320, 1200, 1800, 2180],
  ])
  expect(projectOnlineSteps(recorder.steps, undefined).flatMap(step => step.cues)
    .filter(cue => cue.kind === 'discard').map(cue => cue.display?.cardId)).toEqual(['classic-02', 'yuepunk-11'])
  const played = recordAct(state, { type: 'PLAY_CARD', cardId: 'other' })
  expect(played.cues.filter(cue => cue.kind === 'discard')).toEqual([])
})

it('置入牌堆、置入手牌和真正抽牌各自生成正确的处理音效', () => {
  const state = match()
  state.players.p1.deck = [{ id: 'top', definitionId: 'classic-01' }]
  const card = { id: 'new', definitionId: 'classic-02' }
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [
    event('DECK_INSERT', 'p1', 'skill', [card.id], { card, placement: 'bottom' }),
    event('CARD_EFFECT', 'p1', 'skill', [], { addToHand: { ...card, id: 'gift' } }),
    event('DRAW', 'p1'),
  ], undefined, undefined, recorder.observe)
  expect(recorder.steps.flatMap(step => step.cues).map(cue => [soundForCue(cue), cue.targets[0]])).toEqual([
    ['insert', 'p1:deck'], ['insert', 'p1:hand'], ['draw', 'p1:hand'],
  ])
})

it('restarts identical effects across batches and retains the same key during a rerender', () => {
  const cue = { eventId: 7, order: 1 }
  expect(cueKey({...cue})).toBe(cueKey(cue))
  expect(cueKey({ ...cue, eventId: 8 })).not.toBe(cueKey(cue))
  expect(cueKey({ ...cue, order: 2 })).not.toBe(cueKey(cue))
})

it('战场扫荡跨过角度边界时，残光沿短弧连接两次命中', () => {
  const rad = Math.PI / 180
  expect(laserTurn(179 * rad, -179 * rad)).toBeCloseTo(-2 * rad)
  expect(laserTurn(-179 * rad, 179 * rad)).toBeCloseTo(2 * rad)
  expect(laserTurn(1, 1)).toBe(0)
})

it('所有光环随从的入场和唤醒都不自动命中自身，联机投影也保持一致', () => {
  const rows = effectRows(catalog).filter(row => row.group === 'aura')
  expect(rows.map(row => row.definitionId)).toContain('wulin-pietro')
  for (const { definitionId, key } of rows) {
    const state = createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 32)
    for (const id of ['p1', 'p3'] as const) {
      // Include generated units which cannot be selected in a starting deck.
      const { units } = state.players[id]
      units[0] = createUnit(catalog.units[definitionId], units[0].id, 0, 'left')
      // Morgana needs a cipher for positive health on arrival.
      state.players[id].hand = [{ id: id + '-cipher', definitionId: 'classic-13' }]
    }
    const entering = state.players.p3.units[0]
    const waking = state.players.p1.units[0]
    Object.assign(waking, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
    // Give the aura a distinctive marker without changing true triggered skills.
    const recorder = createPresentationRecorder(state, catalog, { [key]: 'fang-bite' })
    resolve(state, catalog, [
      event('ENTER', 'p3', entering.id, [entering.id]),
      event('WAKE', 'p1', waking.id, [waking.id], { early: true, forced: true }),
    ], undefined, null, recorder.observe)
    for (const steps of [recorder.steps, projectOnlineSteps(recorder.steps, 'p2'), projectSpectatorSteps(recorder.steps, 'full')]) {
      const cues = steps.flatMap(step => step.cues)
      expect(cues.find(cue => cue.kind === 'enter')?.targets, definitionId).toEqual([entering.id])
      expect(cues.find(cue => cue.kind === 'wake')?.visuals, definitionId).toEqual(['wake'])
      expect(cues.flatMap(cue => cue.visuals ?? []), definitionId).not.toContain('fang-bite')
    }
  }
})

it('皮埃特罗未装插件时，直接入场、牌效果入场与提前唤醒均不播放穿心', () => {
  const deck = { ...sampleDeck, units: ['wulin-pietro', ...sampleDeck.units.slice(1)] }
  for (const team of [false, true]) for (const mode of ['enter', 'card', 'wake']) {
    const state = team ? createTeamMatch(catalog, { p1: deck, p2: sampleDeck, p3: deck, p4: sampleDeck }, 17)
      : createMatch(catalog, { p1: deck, p2: sampleDeck }, 32)
    const player = state.players.p1
    player.hand = [{ definitionId: 'yuepunk-7', id: 'toggle' }]
    const unit = player.units[0]
    if (mode === 'wake') Object.assign(unit, { status: 'DORMANT', sleep: 1, currentHealth: 0 })
    const { cues } = recordAct(state, mode === 'card' ? { type: 'PLAY_CARD', cardId: 'toggle', targetId: unit.id }
      : { type: 'ENTER', unitId: unit.id, lane: 'left' })
    expect(cues.some(cue => cue.kind === (mode === 'wake' ? 'wake' : 'enter'))).toBe(true)
    expect(cues.flatMap(cue => cue.visuals ?? [])).not.toContain('keen')
  }
})


it('替换入场时不把新随从的常驻光环作为命中特效', () => {
  const state = match()
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  const recorder = createPresentationRecorder(state, catalog)
  resolve(state, catalog, [event('REPLACE_UNIT', 'p1', unit.id, [unit.id], {
    definitionId: 'wulin-pietro', expectedDefinitionId: unit.definitionId, deployReplacement: true,
  })], undefined, null, recorder.observe)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.some(cue => cue.kind === 'replace')).toBe(true)
  expect(cues.flatMap(cue => cue.visuals ?? [])).not.toContain('keen')
})


it('戈登两个变身选项在选择后才播放已分配的替换动画', () => {
  const row = effectRows(catalog).find(row => row.definitionId === 'capital-gedeng' && row.replacementOf)!
  expect(row.tag).toBe('capital:gordon')
  for (const optionId of ['10.1','10.2']) {
    const state = activeBattle('classic-03')
    const p = state.players.p1
    Object.assign(p.units[0], { definitionId: 'capital-gedeng', enteredTurn: null })
    p.deck = [{ id: 'draw-test', definitionId: 'capital-20' }]
    p.energy = 0
    p.diceWeights = [0,0,0,0,0,1]
    const assignments = { [row.key]: 'mist' } as const
    const recorder = createPresentationRecorder(state, catalog, assignments)
    resolve(state, catalog, [event('DRAW', 'p1')], undefined, null, recorder.observe)
    expect(recorder.steps.flatMap(step => step.cues).some(cue => cue.replacementAnimation)).toBe(false)
    expect(state.pendingChoice?.options.map(x => x.id)).toContain(optionId)
    const settled = recordAct(state, { type: 'CHOOSE_OPTION', optionId }, assignments)
    expect(settled.state.players.p1.units[0].definitionId).toBe('capital-' + optionId)
    expect(settled.cues.filter(cue => cue.kind === 'replace')).toMatchObject([{ replacementAnimation: 'mist' }])
  }
})

it('邪云卷死亡后按实际随机受益者播放偷取数值，从死亡随从飞向获得属性的友方', () => {
  const row = effectRows(catalog).find(row => row.definitionId === 'potato-xieyunjuan' && row.tag === 'potato:cloudBuff')!
  const scene = effectScenario(catalog, row, { [row.key]: 'steal' })!
  const caster = scene.base.players.p1.units[1]
  const receiver = scene.game.players.p1.units.find((unit,i) => unit.currentHealth === scene.base.players.p1.units[i].currentHealth+4)!
  expect(scene.transfer).toEqual([caster.definitionId, receiver.definitionId])
  const hits = scene.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('steal'))
  expect(hits).toMatchObject([{ kind:'stats', source:caster.id, targets:[receiver.id], value:4 }])
  const delivery = scene.steps.find(step => step.cues.includes(hits[0]))!
  const before = scene.steps[scene.steps.indexOf(delivery)-1].frame
  expect(projectileFlight(delivery, before)?.frame).toBe(before)
  expect(presentationDuration(delivery)).toBe(880)
  const drain = { ...hits[0], value:-4 }
  for (const cues of [[drain], [hits[0], drain], [{ ...hits[0], targets:[caster.id] }]]) {
    expect(projectileFlight({ ...delivery, cues }, before)).toBeUndefined()
  }
  const box = (x:number) => ({ x, y:0, left:x, top:0, width:100,height:140 } as DOMRect)
  expect(effectFlight('steal',hits[0],box(400),box(100))).toMatchObject({at:{x:150},from:{x:450}})
  expect(effectFlight('steal',{kind:'stats',value:-4},box(400),box(100))).toMatchObject({at:{x:450},from:{x:150}})
})

it.each([0, 2])('邪云卷只剩第 %i 列可受益时，实战落点跟随受益者', index => {
  const row = effectRows(catalog).find(row => row.tag === 'potato:cloudBuff')!
  const assignments: EffectAssignments = { [row.key]: 'steal' }
  const state = effectScenario(catalog, row, assignments)!.base
  const units = state.players.p1.units
  units[2 - index].status = 'NOT_DEPLOYED'
  const caster = units[1], receiver = units[index]
  const before = receiver.currentHealth
  const recorder = createPresentationRecorder(state, catalog, assignments)
  resolve(state, catalog, [event('DEATH', 'p1', caster.id, [caster.id], { destroy:true })], undefined, null, recorder.observe)
  expect(state.players.p1.units[index].currentHealth).toBe(before + 4)
  const hits = recorder.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('steal'))
  expect(hits).toMatchObject([{ source:caster.id, targets:[receiver.id], value:4 }])
})

it('所有单独分配的变身和替换都可在示例战场上看到迷雾替换', () => {
  const rows = effectRows(catalog).filter(row => row.replacement && row.group !== 'entry' && !row.entryOf)
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) {
    const scene = effectScenario(catalog, row, { [row.key]: 'mist' })
    expect(scene?.steps.flatMap(step => step.cues).some(cue => cue.replacementAnimation === 'mist'), row.key).toBe(true)
  }
})


it('实战预览从实际区域触发密文、影像和插件，不以手牌替代', () => {
  for (const [id, tag, zone] of [
    ['yuepunk-2', 'copyPlayedCard', 'cipher'],
    ['yuepunk-17', 'decayImage', 'image'],
    ['wulin-6', 'pluginImpact', 'plugin'],
  ] as const) {
    const row = effectRows(catalog).find(r => r.definitionId === id && r.tag === tag)!
    const scene = effectScenario(catalog, row, { [row.key]: 'lightning' })!
    const player = scene.base.players.p1
    expect(player.hand.some(c => c.id === 'preview-card')).toBe(false)
    if (zone === 'cipher') {
      expect(scene.base.active).toBe('p2')
      expect(player.ciphers[0].definitionId).toBe(id)
      expect(scene.game.players.p1.ciphers).toHaveLength(0)
    } else if (zone === 'image') {
      expect(player.image?.card.definitionId).toBe(id)
      expect(scene.game.players.p1.image?.durability).toBe(player.image!.durability - 1)
    } else {
      expect(player.units[1].plugin?.card.definitionId).toBe(id)
      expect(scene.base.players.p2.units[1].block).toBe(true)
    }
    expect(scene.steps.some(step => step.cues.some(cue => cue.visuals?.includes('lightning'))), tag).toBe(true)
  }
})


it('光环分配只在实际战斗效果发生时生效，改动画不改变战果', () => {
  const rows = effectRows(catalog).filter(row => row.group === 'aura')
  expect(rows.length).toBeGreaterThanOrEqual(26)
  for (const row of rows) {
    const tag = row.tag
    const scene = effectScenario(catalog, row, { [row.key]: 'lightning' })
    const plain = effectScenario(catalog, row, { [row.key]: 'none' })
    expect(scene, tag).toBeDefined()
    expect(plain?.game, tag).toEqual(scene!.game)
    const area = effectScenario(catalog, row, { [row.key]: 'field-fire' })
    expect(area?.steps.flatMap(areasInStep).filter(a => a.phase === 'start' && a.style === 'field-fire'), tag).toHaveLength(1)
    const hits = scene!.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('lightning'))
    expect(hits, tag).toHaveLength(1)
    expect(hits[0].eventType).not.toBe('ENTER')
    if (tag === 'pietroPlugins' || tag === 'attackTough') {
      expect(hits[0].source).toBe(scene!.base.players.p1.units[1].id)
      const recipient = tag === 'pietroPlugins' ? scene!.base.players.p2.units[1] : scene!.base.players.p1.units[0]
      expect(hits[0].targets).toEqual([recipient.id])
    }
    if (tag === 'attackTough') expect(scene!.game.players.p1.units[0].currentHealth).toBe(1)
    if (tag === 'guardLowHealth') expect(scene!.game.players.p1.health).toBe(15)
  }
})


it('延迟特效在实际回合和换位结算时命中，不提前播放', () => {
  for (const [id, tag, eventType] of [
    ['classic-15','destroyUnit','DEATH'],
    ['yuepunk-8','heal','HEAL'],
    ['yuepunk-18','modifyStats','SWAP'],
  ] as const) {
    const row = effectRows(catalog).find(r => r.definitionId === id && r.tag === tag)!
    const scene = effectScenario(catalog, row, { [row.key]: 'lightning' })!
    const index = scene.steps.findIndex(step => step.cues.some(cue => cue.visuals?.includes('lightning')))
    expect(index, tag).toBeGreaterThan(0)
    expect(scene.steps.flatMap(step => step.cues).some(cue => cue.kind === 'damage'), tag).toBe(false)
    expect(scene.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('lightning')), tag).toHaveLength(1)
    expect(scene.steps.slice(0,index+1).some(step => step.cues.some(cue => cue.eventType === eventType)), tag).toBe(true)
    if (tag === 'destroyUnit') {
      expect(scene.steps[index].frame.active).toBe('p2')
      expect(scene.game.players.p1.units[1].status).toBe('DORMANT')
    } else if (tag === 'heal') {
      expect(scene.steps[index].frame.turn).toBeGreaterThan(scene.base.turn)
      expect(scene.game.players.p1.health - scene.base.players.p1.health).toBe(12)
    }
  }
})

it('预览画面与基础反馈相同时，内部对照特效不出现在返回的场景中', () => {
  const row = effectRows(catalog).find(r => r.tag === 'knight:cityBuild')!
  const scene = effectScenario(catalog, row, { [row.key]:'repair' })!
  expect(scene.sameAsBasic).toBe(true)
  expect(scene.game.players.p1.image?.card.definitionId).toBe('classic-09')
  expect(scene.steps.flatMap(step => step.cues).some(cue => cue.visuals?.includes('lightning'))).toBe(false)
  const missing = { ...row, key: row.key + '|unrelated' }
  expect(effectScenario(catalog, missing, { [missing.key]:'repair' })).toBeUndefined()
})


it('条件预览通过结算触发永恒封印、治疗反击和穆桂英击杀追击', () => {
  const preview = (tag:string) => {
    const row = effectRows(catalog).find(r => r.tag === tag)!
    const scene = effectScenario(catalog, row, { [row.key]: 'lightning' })!
    expect(scene.steps.flatMap(step => step.cues).some(cue => cue.visuals?.includes('lightning')), tag).toBe(true)
    return scene
  }
  const seal = preview('gods:seal')
  expect(seal.base.players.p2.units[0].status).toBe('DORMANT')
  expect(seal.game.players.p2.units[0].sleep).toBeGreaterThan(0)
  const heal = preview('avalon:blindLove')
  expect(heal.game.players.p1.ciphers).toHaveLength(0)
  expect(heal.game.players.p2.units[1].currentHealth).toBeLessThan(heal.base.players.p2.units[1].currentHealth)
  const kill = preview('wulin:muguiying')
  expect(kill.base.players.p2.units[1].currentHealth).toBe(1)
  expect(kill.game.players.p2.health).toBeLessThan(kill.base.players.p2.health)
})


it('直接变更手牌、牌堆和攻击次数的技能只播放一次，命中正确区域', () => {
  for (const [tag, target] of [
    ['wulin:smith','p1:hand'], ['avalon:agravain','p1:hand'], ['potato:soulAfterAttack','p1:hand'],
    ['avalon:pellinore','p1:deck'], ['knight:arthurSkipDraw','p1:deck'],
    ['recordSkill','p1-unit-1'], ['knight:comboAttack','p1-unit-1'], ['avalon:morganaTurn','p1:portrait'],
  ]) {
    const row = effectRows(catalog).find(r => r.tag === tag)!
    const scene = effectScenario(catalog, row, { [row.key]: 'lightning' })!
    expect(scene?.steps.flatMap(s => s.cues.filter(c => c.visuals?.includes('lightning')).map(c => c.targets)), tag).toEqual([[target]])
    if (tag === 'avalon:morganaTurn') expect(scene.game.players.p1.avalonPendingExtraTurns).toBe(1)
    if (tag === 'knight:comboAttack') expect(scene.game.players.p1.units[1].extraAttacks?.count).toBe(1)
  }
})


it('印记变身中随从、牌手和两次密文各自使用对应分配，回合末沿用变身前的来源', () => {
  const rows = effectRows(catalog).filter(r => r.definitionId === 'classic-futiya' && !r.replacement && r.group === 'marks')
  const ciphers = rows.filter(r => r.tag === 'placeDerivedCipher')
  expect(ciphers).toHaveLength(2)
  for (const row of [...ciphers, rows.find(r => r.tag === 'changePlayerSkin')!]) {
    const scene = effectScenario(catalog, row, { [row.key]:'lightning' })!
    const delayed = row.key.includes('classic-13')
    const portrait = row.tag === 'changePlayerSkin'
    expect(scene.game.players.p1.ciphers).toHaveLength(delayed ? 4 : 3)
    const hits = scene.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('lightning'))
    expect(hits.map(c => c.targets)).toEqual([[portrait ? 'p1:portrait' : 'p1:cipher']])
    expect(scene.game.turn - scene.base.turn).toBe(delayed ? 1 : 0)
  }
})


it('特殊预览实际完成阵营交换、强制唤醒、退场及反弹，分配不改变结算', () => {
  for (const id of ['capital-jini','potato-songzangzhe','yuepunk-akai','avalon-balin']) {
    const row = effectRows(catalog).find(r => r.definitionId === id &&
      ['capital:gini','potato:undertakerWake','leave','avalon:balin'].includes(r.tag))!
    const scene = effectScenario(catalog, row, { [row.key]:'lightning' })!
    const initial = scene.base.players.p1.units[1]
    const after = scene.game.players.p1
    const hits = scene.steps.flatMap(step => step.cues).filter(cue => cue.visuals?.includes('lightning'))
    expect(hits, id).toHaveLength(1)
    expect(effectScenario(catalog, row, { [row.key]:'none' })?.game, id).toEqual(scene.game)
    if (id === 'capital-jini') {
      expect(scene.game.players.p2.units.some(u => u.id === initial.id)).toBe(true)
      expect(scene.game.players.p2.deck.some(c => c.definitionId === 'capital-21')).toBe(true)
    } else if (id === 'potato-songzangzhe') {
      expect(initial.status).toBe('DORMANT')
      expect(after.units[1].status).toBe('ALIVE')
      expect(hits[0].kind).toBe('stats')
    } else if (id === 'avalon-balin') {
      expect(initial.currentHealth - after.units[1].currentHealth).toBe(4)
    } else expect(after.units[1].status).toBe('NOT_DEPLOYED')
  }
})

it('卫兵替换时，技能命中和卫兵的出场动画可以独立设置', () => {
  const row = effectRows(catalog).find(r => r.tag === 'deployReplacements' && !r.replacement)!
  const replacement = effectRows(catalog).find(r => r.replacementOf === row.key)!
  const scene = effectScenario(catalog, row, { [row.key]: 'lightning', [replacement.key]: 'mist' })!
  const cues = scene.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.visuals?.includes('lightning'))).toHaveLength(1)
  expect(cues.filter(cue => cue.kind === 'replace' && cue.replacementAnimation === 'mist')).toHaveLength(3)
})

it('每个可分配项都能在实际规则结算中定位到自己的演出', () => {
  const missing = effectRows(catalog).filter(row => {
    const chosen = row.replacement ? 'mist' : row.defaultFx && row.defaultFx !== 'none' ? row.defaultFx : 'steal'
    return !effectScenario(catalog, row, { [row.key]: chosen })
  })
  expect(missing.map(row => row.key)).toEqual([])
}, 60000)

it('已可见的原位入场保留光晕，不再重画两层平面牌', () => {
  const box = { left: 100, top: 80, width: 120, height: 160 } as DOMRect
  const artId = 'classic-as'
  const html = renderToStaticMarkup(createElement(ReplacementVisual, {
    flight: { from: box, to: box, inPlace: true, cue: {
      kind: 'enter', eventType: 'ENTER', replacementAnimation: 'glow', owner: 'p1',
      source: 'same', targets: ['same'], order: 0, eventId: 1, parentId: null,
      replacement: { owner: 'p1', previousUnitId: 'same', before: { artId, concealed: true }, after: { artId, concealed: false } },
    } },
    duration: replacementAnimationDuration.glow, viewer: 'p1', reveal: false, viewport: { width: 1440, height: 810 },
  }))
  expect(html).toContain('replacement-glow-light')
  expect(html).not.toContain('replacement-glow-card')
})
