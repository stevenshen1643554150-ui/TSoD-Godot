import { recordedScenario, effectScenario, type EffectScenario } from './effectScenario'
import { DiePreview } from './DiePreview'
import { t } from "../language"
import { requestOnlinePublisher } from '../requestOnlinePublisher'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import type { Catalog } from '../../engine/model'
import { AreaEffectVisual, areaDockOrigin, areaHasTargetEffect, areaImpact, effectTargetPoint, RoamingSight, TargetEffect } from './VfxVisual'
import { BattlefieldRewindOverlay, battlefieldRewindTiming, DefeatVisual, ReplacementVisual, SkinTakeoverVisual } from './playback'
import { battleCueTimes, continuousHitMs } from './presentationTiming'
import { portraitAnchor } from './records'
import { defeatDuration, type DefeatStyle } from './defeat'
import { battlefieldRewindSounds, daggerDrawSounds, defeatSounds, projectileSounds, replacementSounds, visualSound, type BattleSound } from './battleAudio'
import { flourishBeats } from './CrossingCuts'
import { playBattleSound, prepareBattleSounds } from '../clickSound'
import { useGameConfirm } from '../GameConfirm'
import { defaultPlayerSkin } from '../../data/playerSkins'
import { sampleDeck } from '../../data/collection'
import { EjectReplacement } from './EjectReplacement'
import { EarthReplacement, earthImpactBeat } from './EarthReplacement'
import { GlowReplacement } from './GlowReplacement'
import { CoveredReplacement } from './CoveredReplacement'
import { attackShake } from './impactMotion'
import { PlayerSkinAvatar } from '../PlayerSkin'
import { UnitArt } from '../unitArt'
import { futiyaBattleSkin } from '../../engine/model'
import { alternatingArrowsMs, daggerDrawMs, driftEffectMs, effectRows, equipmentHandoffMs, fixedEffectAssignments, isAreaEffect, isDriftEffect, isEquipmentHandoff, isProjectileEffect, isReplacementOnly, isStreamSweep, isSweep, mushroomBlastMs,
  createSpotlightFlashBeats, fangBiteMs, portalMs, projectileDuration, rappelImpactBeat, readEffectAssignments, replacementAnimationDuration, saveEffectAssignments, standardReplacementMs, streamSweepTiming, sweepFadeMs, unitDepartureMs, visualEffects, windowImpactBeat,
  type AssignedValue, type EffectAssignments, type EffectRow, type ReplacementAnimation, type VisualEffect } from './visualEffects'
import './combat-vfx.css'
import { displayCardDescription, displayCardName } from '../cardLanguage'
import './battle-effects.css'

const groupLabels: Record<string, string> = {
  play: '释放', release: '释放', active: '主动', draw: '抽到后释放', view: '查看后释放', marks: '印记达标', aura: '光环启动', 'correct-guess': '猜中后',
  discard: '弃置后释放', equip: '装备插件',
  masterOffer: '替换动画', entry: '正常入场', 'entry-effect': '效果令随从入场',
}
const stageLabels: Record<string, string> = { numeric: '数值处理', when: '时', resolve: '结算', after: '后', post: '事后处理' }
export function assignmentGroup(group: string) {
  const [, event, stage] = group.split(':')
  return groupLabels[group] ? t(groupLabels[group]) : `${event} · ${t(stageLabels[stage] ?? stage)}`
}

const pinyin = new Intl.Collator('zh-Hans-u-co-pinyin', { numeric: true, sensitivity: 'base' })
const byEffectName = ([, left]: readonly [string, string], [, right]: readonly [string, string]) => pinyin.compare(left, right)
const options = (Object.entries(visualEffects) as [VisualEffect, string][]).sort(byEffectName)
const defeatOptions = { slash: '攻击斩杀', scythe: '牌库耗尽 · 死神镰刀', 'skill-beam': '随从技能斩杀',
  'card-beam': '卡牌效果斩杀', burst: '爆炸斩杀', mordred: '七连斩', virgo: '白金光柱',
  'black-hole': '黑洞吞噬' } satisfies Record<DefeatStyle, string>
const replacementNames = { flip: '标准翻转', portal: '传送门替换', eject: '飞入挤飞', earth: '破土而出', glow: '明光笼罩', mist: '迷雾替换', rappel: '绳降',
  spotlight: '聚光登场',
  window: '破窗而入',
  departure: '退场扣牌',
  'flip-player': '原版头像替换', 'eject-player': '飞入挤飞 · 随从换牌手', 'eject-portrait': '飞入挤飞 · 牌手换牌手',
  'earth-player': '破土而出 · 牌手', 'glow-player': '明光笼罩 · 牌手', 'mist-player': '迷雾替换 · 牌手', 'rappel-player': '绳降 · 牌手' } as const
type ReplacementPreview = keyof typeof replacementNames
type PreviewEffect = VisualEffect | 'battlefield-rewind' | `defeat:${DefeatStyle}` | `replacement:${ReplacementPreview}`
const rewindPreview = ['battlefield-rewind', '回溯战场'] as const
const departureOptions = [['departure', replacementNames.departure]] as const
type EffectFilter = `animation:${string}` | AssignedValue | 'all' | 'default-entry' | 'player-flip' | typeof departureOptions[number][0]
const replacementOptions = Object.entries(replacementNames).filter(([id]) => id !== 'departure').sort(byEffectName)
const defeatPreviewOptions = Object.entries(defeatOptions).sort(byEffectName)
const fixedPreviews: { id: PreviewEffect; category: string; name: string }[] = [
  { id: 'replacement:departure', category: '随从退场', name: replacementNames.departure },
  ...defeatPreviewOptions.map(([id, name]) => ({ id: ('defeat:' + id) as PreviewEffect, category: '牌手死亡', name })),
  { id: rewindPreview[0], category: '回溯战场', name: rewindPreview[1] },
]
const areaPreviewOptions = [...options.filter(([id]) => isAreaEffect(id)), rewindPreview].sort(byEffectName)

function replacementChoices(player: boolean) {
  return ([
    ['none', player ? replacementNames['flip-player'] : replacementNames.flip],
    ['portal', replacementNames.portal], ['eject', replacementNames.eject], ['earth', replacementNames.earth], ['glow', replacementNames.glow],
    ['mist', replacementNames.mist], ['rappel', replacementNames.rappel], ['spotlight', replacementNames.spotlight], ['window', replacementNames.window],
  ] as const).filter(([id]) => !player || (id !== 'portal' && id !== 'spotlight' && id !== 'window')).sort(byEffectName)
}

function assignmentName(row: EffectRow, value: AssignedValue) {
  if (row.replacement) {
    if (value === 'portal' || isReplacementOnly(value)) return replacementNames[value]
    if (row.entryOf) return '使用随从默认入场'
    return row.replacement === 'player' ? '原版头像替换' : replacementNames.flip
  }
  return value === 'none' || isReplacementOnly(value) ? t('仅基础反馈') : visualEffects[value]
}
const pageSize = 24
const sampleDuration = 900
type Battlefield = ComponentType<{ catalog: Catalog; scenario?: EffectScenario; stage?: import('react').RefObject<HTMLDivElement | null> }>

function DefeatSample({ effect, viewport, from, to, onFinished }: {
  effect: DefeatStyle; viewport: { width: number; height: number }; from: DOMRect; to: DOMRect; onFinished: () => void;
}) {
  const duration = defeatDuration(effect, true)
  useEffect(() => {
    const stops: (() => void)[] = []
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sounds = defeatSounds(effect, reduced ? 0 : duration, true)
    if (!reduced) prepareBattleSounds(sounds)
    const timers = sounds.map(sound => window.setTimeout(() => {
      const stop = playBattleSound(sound.tone, 0, sound.sustainedSeconds, sound.weight, sound.gain)
      if (stop) stops.push(stop)
    }, sound.position))
    timers.push(window.setTimeout(onFinished, duration))
    return () => { timers.forEach(timer => window.clearTimeout(timer)); stops.forEach(stop => stop()) }
  }, [effect, duration, onFinished])
  return <div className="effect-sample-layer" aria-label={t(defeatOptions[effect])}>
    <DefeatVisual viewport={viewport} skin={defaultPlayerSkin} duration={duration} item={{ from, to, skipRise: true, cue: {
      defeatStyle: effect, eventId: 0,
    } }} />
  </div>
}

function ReplacementSample({ effect, geometry, onFinished, entryUnit }: {
  effect: ReplacementPreview; geometry: { viewport: { width: number; height: number }; cards: DOMRect[]; portrait: DOMRect }
  onFinished: () => void
  entryUnit?: string
}) {
  const layer = useRef<HTMLDivElement>(null)
  const player = effect.includes('-')
  const animation = effect.split('-')[0] as ReplacementAnimation | 'flip' | 'departure'
  const [spotlightFlashes] = useState(() => animation === 'spotlight' ? createSpotlightFlashBeats() : undefined)
  const departure = animation === 'departure'
  const duration = departure ? unitDepartureMs
    : animation === 'flip' ? player ? 1540 : standardReplacementMs : replacementAnimationDuration[animation]
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sounds: BattleSound[] = departure ? [{ tone: 'unit-turn-down', position: reduced ? 0 : duration * .72 }]
      : animation !== 'flip' ? replacementSounds[animation](duration, reduced, spotlightFlashes)
        : [{ tone: player ? 'skin-takeover' as const : 'replace' as const,
          position: reduced ? 0 : duration * (player ? .51 : .68) }]
    const stop = sounds.map(sound => playBattleSound(sound.tone, sound.position / 1000, sound.sustainedSeconds, sound.weight, sound.gain))
    const landing = animation === 'earth' ? { beat: earthImpactBeat, weight: 8 } : animation === 'rappel' ? { beat: rappelImpactBeat, weight: 5 }
      : animation === 'window' ? { beat: windowImpactBeat, weight: 4 } : undefined
    const beat = landing?.beat ?? 0
    const shake = !reduced && landing ? attackShake(landing.weight, 1, duration * (1 - beat), Math.PI / 2) : undefined
    const movements = shake && layer.current ? [layer.current, layer.current.parentElement?.querySelector('.game .arena')].map(element =>
      element?.animate(shake.frames, { duration: shake.duration, delay: duration * beat })) : []
    const timer = window.setTimeout(onFinished, duration)
    return () => { window.clearTimeout(timer); stop.forEach(end => end?.()); movements.forEach(motion => motion?.cancel()) }
  }, [animation, departure, duration, onFinished, player, spotlightFlashes])
  const target = player ? geometry.portrait : geometry.cards[1]
  const point = effectTargetPoint(target)
  const source = geometry.cards[4]
  const heroProps = { at: { ...point, width: target.width, height: target.height }, duration, player: true,
    outgoing: <PlayerSkinAvatar skin={defaultPlayerSkin} />, incoming: <PlayerSkinAvatar skin={futiyaBattleSkin} />,
    entry: effect !== 'eject-portrait' && <UnitArt unitId="classic-futiya" surface="board" fallback={<span>◇</span>} /> }
  return <div ref={layer} className="effect-sample-layer" aria-label={t(replacementNames[effect])}>
    {effect === 'flip-player' ? <SkinTakeoverVisual skins={{ p1: defaultPlayerSkin, p2: defaultPlayerSkin }} takeover={{
      from: source, to: target, duration, skin: futiyaBattleSkin, cue: { kind: 'skin-takeover', order: 0, owner: 'p2',
        source: 'preview-source', targets: [portraitAnchor('p2')], eventType: 'PLAYER_SKIN_CHANGE', eventId: 17, parentId: null },
    }} /> : player ? animation === 'earth' ? <EarthReplacement {...heroProps} from={effectTargetPoint(source)} />
      : animation === 'mist' || animation === 'rappel' ? <CoveredReplacement {...heroProps} animation={animation} viewport={geometry.viewport} />
      : animation === 'glow' ? <GlowReplacement {...heroProps} /> : <EjectReplacement {...heroProps} seed={17} viewport={geometry.viewport} />
      : <ReplacementVisual duration={duration} viewer="p1" reveal={!entryUnit && !departure} viewport={geometry.viewport}
        flight={{ from: target, to: target, origin: source, home: geometry.portrait, spotlightFlashes,
          cue: { kind: departure ? 'leave' : entryUnit ? 'enter' : 'replace',
            replacementAnimation: animation === 'flip' || departure ? undefined : animation, order: 0, owner: 'p2',
            source: 'preview-source', targets: ['preview-new'], eventType: departure ? 'LEAVE' : entryUnit ? 'ENTER' : 'REPLACE_UNIT', eventId: 17, parentId: null,
            replacement: { owner: 'p2', previousUnitId: 'preview-old', before: { artId: entryUnit ?? sampleDeck.units[1], concealed: !!entryUnit },
              after: { artId: entryUnit ?? 'classic-futiya', concealed: departure } } },
        }} />}
  </div>
}

function Sample({ effect, playing, animation, catalog, Battlefield, onFinished, entryUnit }: {
  effect: PreviewEffect; playing: boolean; animation: number; catalog: Catalog; Battlefield: Battlefield; onFinished: () => void;
  entryUnit?: string
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [finishedDefeat, setFinishedDefeat] = useState<number>()
  const finishDefeat = useCallback(() => {
    setFinishedDefeat(animation)
    onFinished()
  }, [animation, onFinished])
  useLayoutEffect(() => { setFinishedDefeat(undefined) }, [effect, animation])
  const [geometry, setGeometry] = useState<{ box: DOMRect; dock?: DOMRect; viewport: { width: number; height: number }; cards: DOMRect[]; portrait: DOMRect; caster?: DOMRect }>()
  useLayoutEffect(() => {
    const node = boxRef.current!
    const frame = frameRef.current!
    const game = frame.querySelector<HTMLElement>('.game')!
    const arena = game.querySelector('.arena')!
    const cards = [...game.querySelectorAll('.battle-row .unit-card')]
    const portrait = game.querySelector(`[data-battle-anchor="${portraitAnchor('p2')}"]`)!
    const caster = game.querySelector(`[data-battle-anchor="${portraitAnchor('p1')}"]`)
    const dock = frame.querySelector('.battle-showcase-dock')
    const measure = () => {
      if (!node.clientWidth || !node.clientHeight) return
      // Lay out the real battle at viewport size, then scale the entire scene uniformly.
      const width = document.documentElement.clientWidth
      frame.style.width = width + 'px'
      const height = Math.max(window.innerHeight, game.offsetHeight)
      const scale = Math.min(1, node.clientWidth / width, node.clientHeight / height)
      frame.style.height = height + 'px'
      frame.style.transform = `translate(${(node.clientWidth - width * scale) / 2}px, ${(node.clientHeight - height * scale) / 2}px) scale(${scale})`
      const origin = frame.getBoundingClientRect()
      const localBox = (element: Element) => {
        const rect = element.getBoundingClientRect()
        return new DOMRect((rect.left - origin.left) / scale, (rect.top - origin.top) / scale, rect.width / scale, rect.height / scale)
      }
      setGeometry({ box: localBox(arena), dock: dock ? localBox(dock) : undefined, viewport: { width, height }, cards: cards.map(localBox), portrait: localBox(portrait),
        caster: caster ? localBox(caster) : undefined })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    observer.observe(game)
    observer.observe(arena)
    if (dock) observer.observe(dock)
    observer.observe(portrait)
    if (caster) observer.observe(caster)
    cards.forEach(card => observer.observe(card))
    measure()
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  const active = playing && geometry?.cards.length === 6
  const unitInUse = active && effect.startsWith('replacement:') && (!!entryUnit || effect === 'replacement:departure')
  const portraitInUse = active &&
    (effect.startsWith('defeat:') || /^replacement:.*-(player|portrait)$/.test(effect))
  return <div className="effect-sample" ref={boxRef} onClick={playing ? onFinished : undefined}>
    <div className="effect-sample-frame" ref={frameRef} data-portrait-in-use={portraitInUse || undefined}
      data-unit-in-use={unitInUse || undefined} data-glow-slot={active && effect === 'replacement:glow' || undefined}
      data-after-defeat={!playing && finishedDefeat === animation || undefined} inert>
      <Battlefield catalog={catalog} />
      {playing && geometry && geometry.cards.length === 6 && (effect === rewindPreview[0]
        ? <RewindSample key={animation} scene={frameRef.current?.querySelector<HTMLElement>('.game') ?? null} onFinished={onFinished} />
        : effect.startsWith('defeat:')
        ? <DefeatSample key={animation} effect={effect.slice(7) as DefeatStyle} viewport={geometry.viewport}
          from={effect === 'defeat:card-beam' && geometry.caster ? geometry.caster : geometry.cards[4]} to={geometry.portrait} onFinished={finishDefeat} />
        : effect.startsWith('replacement:') ? <ReplacementSample key={animation} effect={effect.slice(12) as ReplacementPreview}
          geometry={geometry} onFinished={onFinished} entryUnit={entryUnit} />
        : <SampleAnimation key={animation} effect={effect as VisualEffect} box={geometry.box}
          geometry={geometry} onFinished={onFinished} />)}
    </div>
  </div>
}

function RewindSample({ onFinished, scene }: { onFinished: () => void; scene: HTMLElement | null }) {
  const [clear, setClear] = useState(false)
  const duration = clear ? battlefieldRewindTiming.clear : battlefieldRewindTiming.obscure
  useEffect(() => {
    const sounds = battlefieldRewindSounds(clear ? 'rewind-clear' : 'rewind-obscure', duration)
      .map(sound => playBattleSound(sound.tone, sound.position / 1000, sound.sustainedSeconds))
    const timer = window.setTimeout(clear ? onFinished : () => setClear(true), duration)
    return () => {
      window.clearTimeout(timer)
      sounds.forEach(stop => stop?.())
    }
  }, [clear, duration, onFinished])
  return <BattlefieldRewindOverlay key={String(clear)} clear={clear} duration={duration} scene={scene} />
}

function SampleAnimation({ effect, box, geometry, onFinished }: {
  effect: VisualEffect; box: DOMRect;
  geometry: { cards: DOMRect[]; portrait: DOMRect; caster?: DOMRect; dock?: DOMRect }; onFinished: () => void;
}) {
  const points = geometry.cards.map(effectTargetPoint)
  const portrait = effectTargetPoint(geometry.portrait)
  const area = isAreaEffect(effect) ? effect : undefined
  // 战场扫荡按路交替命中，最后依次命中两名牌手。
  const laser = area === 'laser-sweep'
  const route = laser ? [points[0], points[3], points[1], points[4], points[2], points[5], portrait,
    ...(geometry.caster ? [effectTargetPoint(geometry.caster)] : [])] : points
  const lightning = effect === 'judgement-lightning' || effect === 'execution-lightning'
  const stagedImpact = lightning || effect === 'rising-cross-cuts' || effect === 'fist-stamp' || effect === 'crimson-cut' || effect === 'alternating-arrows'
  const [tick, setTick] = useState(0)
  const targets = area?.startsWith('half-') ? 3 : route.length
  const streamTiming = area && isStreamSweep(area) ? streamSweepTiming[area] : undefined
  const lastHit = streamTiming ? targets * 2 : targets
  const fading = !!area && isSweep(area) && tick === lastHit + 1
  const traveling = !!streamTiming && tick <= lastHit && tick % 2 === 1
  const areaTime = fading ? sweepFadeMs : laser ? (tick ? continuousHitMs : battleCueTimes.area)
    : !tick ? 165 : streamTiming ? (traveling ? streamTiming.travel : streamTiming.hit) : 290
  const handoff = isEquipmentHandoff(effect)
  const duration = isProjectileEffect(effect) ? projectileDuration(effect) : handoff ? equipmentHandoffMs : effect === 'alternating-arrows' ? alternatingArrowsMs
    : isDriftEffect(effect) ? driftEffectMs : effect === 'mushroom-blast' ? mushroomBlastMs
    : effect === 'dagger-draw' ? daggerDrawMs : effect === 'portal' ? portalMs : effect === 'fang-bite' ? fangBiteMs : effect === 'sniper-scan' ? 2110 : sampleDuration
  useEffect(() => {
    if (tick > lastHit || traveling || (area && isStreamSweep(area))) return
    if (isProjectileEffect(effect) || effect === 'dagger-draw') {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const beats = effect === 'dagger-draw' ? daggerDrawSounds(duration, reduced) : projectileSounds(effect, duration, reduced)
      const sounds = beats.map(sound => playBattleSound(sound.tone, sound.position / 1000))
      return () => { for (const stop of sounds) stop?.() }
    }
    if (effect === 'rising-cross-cuts') {
      const stops = flourishBeats.map(beat => playBattleSound(visualSound[effect], duration * beat / 1000, undefined, 2))
      return () => stops.forEach(stop => stop?.())
    }
    playBattleSound(visualSound[area && tick > 0 ? areaImpact(area) : effect], 0, undefined,
      effect === 'execution-lightning' ? 3 : stagedImpact ? 2 : undefined)
  }, [area, duration, effect, lastHit, stagedImpact, tick, traveling])
  useEffect(() => {
    if (area && tick > lastHit && !fading) { onFinished(); return }
    const timer = area ? window.setTimeout(() => setTick(tick + 1), areaTime)
      : window.setTimeout(onFinished, duration)
    return () => window.clearTimeout(timer)
  }, [area, areaTime, duration, fading, lastHit, onFinished, tick])
  const from = points[handoff ? 3 : 4]
  const sweepTargets = [points[0], points[3], points[1], points[2], points[5], portrait]
  const at = streamTiming ? sweepTargets[Math.min(targets - 1, Math.max(0, Math.ceil(tick / 2) - 1))]
    : route[Math.min(targets - 1, Math.max(0, tick - 1))]
  const hero = laser && !fading && tick > points.length ? (tick === points.length + 1 ? 'p2' : 'p1') : undefined
  const origin = laser ? areaDockOrigin(box, geometry.dock) : from
  return <div className="effect-sample-layer" aria-label={t(visualEffects[effect])}>
    {area ? (tick <= lastHit || fading) && <>
      <AreaEffectVisual area={{ id: 'preview', style: area, owner: 'p1', source: 'preview', target: hero, phase: fading ? 'finish' : traveling ? 'travel' : tick ? 'hit' : 'start' }}
        box={box} origin={origin} heroImpact={hero === 'p2' ? geometry.portrait : hero === 'p1' ? geometry.caster : undefined}
        viewer="p1" impact={tick ? at : undefined} duration={areaTime} />
      {tick > 0 && !fading && !traveling && areaHasTargetEffect(area) &&
        <TargetEffect key={tick} effect={areaImpact(area)} at={at} from={origin} duration={areaTime} area={area} />}
    </> : effect === 'sniper-scan' ? <RoamingSight duration={duration} points={[3, 1, 0, 4, 2].map(index => points[index])} />
      : <TargetEffect effect={effect} at={points[handoff || lightning ? 5 : 1]} from={from} character
        duration={duration} />}
  </div>
}

export function EffectAssignmentsPanel({ catalog, Battlefield }: { catalog: Catalog; Battlefield: Battlefield }) {
  const stage = useRef<HTMLDivElement>(null)
  const replayFile = useRef<HTMLInputElement>(null)
  const replayRow = useRef<EffectRow | null>(null)
  const [reading, setReading] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const { confirm } = useGameConfirm()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [live, setLive] = useState<{ row: EffectRow; scenario: EffectScenario; form: string }>()
  const [fullBattlefield, setFullBattlefield] = useState(false)
  const returnToAssignments = useCallback(() => {
    setLive(undefined)
    setPreviewOpen(false)
    setFullBattlefield(false)
  }, [])
  const [savedAssignments, setSavedAssignments] = useState(readEffectAssignments)
  const [draft, setDraft] = useState<EffectAssignments>({})
  const [saveStatus, setSaveStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [effectFilter, setEffectFilter] = useState<EffectFilter>('all')
  const [page, setPage] = useState(0)
  const [sample, setSample] = useState<PreviewEffect>('laser-sweep')
  const [sampleEntryUnit, setSampleEntryUnit] = useState<string>()
  const [animation, setAnimation] = useState(0)
  const rows = useMemo(() => effectRows(catalog), [catalog])
  const assignments = useMemo(() => fixedEffectAssignments(rows, savedAssignments), [rows, savedAssignments])
  const replacementRows = useMemo(() => new Map(rows.flatMap(row => {
    const linked = row.replacementOf ?? row.entryOf
    return linked ? [[linked, row] as const] : []
  })), [rows])
  const dirtyCount = Object.keys(draft).length
  const filterAnimations = filter === 'replacement' || filter === 'entry' || filter === 'departure'
  const animationOptions = filter === 'departure' ? departureOptions : [...replacementChoices(false),
    filter === 'entry' ? ['default-entry', '使用随从默认入场'] as const
      : ['player-flip', replacementNames['flip-player']] as const].sort(byEffectName)
  const search = query.trim().toLowerCase()
  const mixed = filter === 'all' || filter === 'modified'
  const listed = rows.filter(row => {
    if (filter === 'departure') return false
    const entry = row.group === 'entry' || !!row.entryOf
    if (filter === 'entry' ? !entry : filter === 'replacement' ? !row.replacement || entry
      : row.replacement && !mixed) return false
    const effect = draft[row.key] ?? assignments[row.key]
    const filterValue = row.replacement && effect === 'none'
      ? row.entryOf ? 'default-entry' : row.replacement === 'player' ? 'player-flip' : 'none'
      : effect
    const matchValue = mixed && row.replacement ? 'animation:' + filterValue : filterValue
    if (effectFilter !== 'all' && matchValue !== effectFilter) return false
    const effectName = assignmentName(row, effect)
    const linked = mixed ? undefined : replacementRows.get(row.key)
    const linkedAnimation = linked && (draft[linked.key] ?? assignments[linked.key])
    const animationName = linked && linkedAnimation ? assignmentName(linked, linkedAnimation) : ''
    if (search && ![row.name, displayCardName(row.name, row.definitionId), row.description, displayCardDescription(row.description, row.definitionId), row.tag, row.definitionId, assignmentGroup(row.group), row.replacement && t(entry ? '入场动画' : '替换动画'), effectName, t(effectName), effect, animationName, t(animationName)]
      .join(' ').toLowerCase().includes(search)) return false
    if (filter === 'entry' || filter === 'replacement') return true
    const assigned = effect !== 'none' || !!linkedAnimation && linkedAnimation !== 'none'
    if (filter === 'assigned') return assigned
    if (filter === 'unassigned') return !assigned
    if (filter === 'modified') return Object.hasOwn(draft, row.key) || !!linked && Object.hasOwn(draft, linked.key)
    return filter === 'all' || row.kind === filter
  })
  const fixed = fixedPreviews.filter(({id, name, category}) => {
    const departure = id === 'replacement:departure'
    if (filter !== 'all' && !(filter === 'departure' && departure)) return false
    const option = departure ? 'departure' : id
    if (effectFilter !== 'all' && effectFilter !== option && effectFilter !== 'animation:' + option) return false
    return !search || [category, t(category), id, name, t(name), departure ? t('退场动画') : '']
      .some(value => value.toLowerCase().includes(search))
  })
  const visibleCount = listed.length + fixed.length
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visibleCount / pageSize) - 1))
  const offset = currentPage * pageSize
  const firstRow = offset - fixed.length
  const assigned = rows.filter(row => !row.replacement && assignments[row.key] !== 'none').length
  const entries = rows.filter(row => row.group === 'entry' || row.entryOf).length
  const replacements = rows.filter(row => row.replacement).length - entries
  function update(key: string, value: AssignedValue) {
    setSaveStatus('')
    setDraft(current => {
      const next = { ...current }
      if (value === assignments[key]) delete next[key]
      else next[key] = value
      return next
    })
  }
  async function save() {
    if (!dirtyCount || saving) return
    setSaving(true)
    let next: EffectAssignments
    try {
      const { assignments } = await requestOnlinePublisher<{ assignments: EffectAssignments }>({
        command: 'save-shared-effect-assignments', changes: draft, initial: readEffectAssignments(),
      })
      next = assignments
      try { saveEffectAssignments(next) } catch { /* The host draft is already saved. */ }
    } catch {
      setSaveStatus(t('保存失败，修改仍保留在窗口中。'))
      return
    } finally { setSaving(false) }
    setSavedAssignments(next)
    setDraft({})
    if (filter === 'modified') { setFilter('all'); setPage(0) }
    setSaveStatus(t('已保存 {count} 项修改。', { count: dirtyCount }))
  }
  async function closeEditor() {
    if (dirtyCount && !await confirm({
      title: t('放弃战斗特效修改？'),
      description: t('有 {count} 项修改尚未保存。', { count: dirtyCount }),
      confirmLabel: t('放弃修改'),
      cancelLabel: t('继续编辑'),
    })) return
    dialog.current?.close()
  }
  function onEditorClosed() {
    setLive(undefined)
    setEditorOpen(false)
    setFullBattlefield(false)
    setPreviewOpen(false)
    setDraft({})
    setSaveStatus('')
    if (filter === 'modified') { setFilter('all'); setPage(0) }
  }
  function preview(value: PreviewEffect, entryUnit?: string) {
    setSample(value)
    setSampleEntryUnit(entryUnit)
    setAnimation(number => number + 1)
    setFullBattlefield(true)
    setPreviewOpen(true)
  }
  async function loadRecording(file: File) {
    const row = replayRow.current
    if (!row) return
    const signal = new AbortController()
    const editor = dialog.current
    editor?.addEventListener('close', () => signal.abort(), { once:true, signal:signal.signal })
    setReading(true)
    setSaveStatus(t('正在查找录像中的效果…'))
    try {
      const { parseReplayFile } = await import('../../data/matchReplay')
      const replay = parseReplayFile(await file.text(), catalog)
      if (replay.audience !== undefined) {
        setSaveStatus(t('请选择完整的 1v1 或 2v2 本地录像。'))
        return
      }
      const scene = await recordedScenario(replay, catalog, row, { ...assignments, ...draft }, signal.signal)
      if (signal.signal.aborted) return
      if (scene) playScenario(row, 'recording', scene)
      else setSaveStatus(t('录像中未找到可按当前规则还原的对应特效。'))
    } catch {
      if (!signal.signal.aborted) setSaveStatus(t('录像文件损坏或版本不受支持。'))
    } finally {
      signal.abort()
      setReading(false)
    }
  }
  function playScenario(row: EffectRow, form = '10.1', recorded?: EffectScenario) {
    try {
      const scenario = recorded ?? effectScenario(catalog, row, { ...assignments, ...draft }, form)
      if (scenario) {
        setSaveStatus('')
        setPreviewOpen(false)
        setFullBattlefield(true)
        setAnimation(value => value + 1)
        setLive({ row, scenario, form })
        return
      }
    } catch (error) { console.warn('Effect preview', row.key, error) }
    setSaveStatus(t('示例对局未触发此效果。可用「录像试播」查找实战片段，或用「素材预览」查看动画。'))
  }
  function openEditor() {
    setSavedAssignments(readEffectAssignments())
    void requestOnlinePublisher<{ assignments: EffectAssignments | null }>({ command: 'shared-effect-assignments' })
      .then(({ assignments }) => { if (assignments) setSavedAssignments(assignments) }).catch(() => undefined)
    setEditorOpen(true)
    dialog.current?.showModal()
  }
  function exportTable() {
    const fields = [['牌名', '类型', '触发时机', '效果', '特效或替换动画'],
      ...rows.map(row => {
        const effect = assignments[row.key]
        return [row.name, row.kind, assignmentGroup(row.group), row.tag, assignmentName(row, effect)]
      })]
    const url = URL.createObjectURL(new Blob(['\uFEFF' + fields.map(row => row.join('\t')).join('\r\n')], { type: 'text/tab-separated-values;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '次元召唤-特效分配.tsv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const optionGroups = <>
    <optgroup label={t("单体与指向")}>{options.filter(([id]) => !isAreaEffect(id)).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</optgroup>
    <optgroup label={t("范围")}>{options.filter(([id]) => isAreaEffect(id)).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</optgroup>
  </>
  return <section className="lobby-panel effect-assignment-panel">
    <div>
      <h2>{t("战斗特效分配")}</h2>
      <p>{t('{assigned} 项已分配 · {basic} 项仅基础反馈 · {replacements} 项替换动画 · {entries} 项入场动画',
        { assigned, basic: rows.length - assigned - replacements - entries, replacements, entries })}</p>
    </div>
    <button type="button" className="lobby-button" onClick={openEditor}>{t("打开特效编辑窗口")}</button>
    <button type="button" className="lobby-button" onClick={() => { openEditor(); preview('defeat:slash') }}>{t("预览斩杀动画")}</button>
    <DiePreview />
    <dialog ref={dialog} className="effect-assignment-dialog" data-live-preview={!!live || undefined} data-full-battlefield={fullBattlefield || undefined} onClose={onEditorClosed}
      onCancel={event => {
        event.preventDefault()
        if (fullBattlefield) returnToAssignments()
        else void closeEditor()
      }}>
      <input hidden ref={replayFile} type="file" onChange={event => {
        const file = event.target.files?.[0]
        if (file) void loadRecording(file)
        event.target.value = ''
      }} />
      <header><h2>{t("战斗特效分配")}</h2><button type="button" className="lobby-button" onClick={() => void closeEditor()}>{t("关闭")}</button></header>
      <div className="effect-assignment-tools effect-assignment-filters">
        <input type="search" aria-label={t('搜索效果')} placeholder={t('搜索牌名、描述或特效名')} value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} />
        <select aria-label={t("筛选效果")} value={filter} onChange={event => {
          const next = event.target.value
          setFilter(next)
          if (next === 'all' || effectFilter.startsWith('animation:') || filterAnimations || next === 'replacement' || next === 'entry' || next === 'departure') setEffectFilter('all')
          setPage(0)
        }}>
          <option value="all">{t("全部")}</option><option value="随从">{t("随从")}</option><option value="游戏牌">{t("游戏牌")}</option><option value="assigned">{t("已分配")}</option>
          <option value="unassigned">{t('仅基础反馈')}</option><option value="replacement">{t("替换动画")}</option>
          <option value="entry">{t("入场动画")}</option><option value="departure">{t("退场动画")}</option><option value="modified">{t("未保存的修改")}</option>
        </select>
        <select aria-label={filterAnimations ? t('按当前动画筛选') : t('按当前特效筛选')} value={effectFilter} onChange={event => {
          setEffectFilter(event.target.value as EffectFilter)
          setPage(0)
        }}>
          <option value="all">{filterAnimations ? t("全部动画") : t('全部特效')}</option>
          {filterAnimations ? animationOptions.map(([id, name]) => <option value={id} key={id}>{t(name)}</option>) : <>
            <option value="none">{t('仅基础反馈')}</option>
            {optionGroups}
            {mixed && <optgroup label={t('全部动画')}>
              {[...replacementChoices(false), ['default-entry', '使用随从默认入场'], ['player-flip', replacementNames['flip-player']],
                ...departureOptions, ...(filter === 'all' ? fixedPreviews.slice(1).map(item => [item.id, item.name]) : [])].map(([id,name]) => <option value={'animation:' + id} key={id}>{t(name)}</option>)}
            </optgroup>}
          </>}
        </select>
        <button type="button" className="lobby-button" onClick={exportTable}>{t("导出分配表")}</button>
      </div>
      <div className="effect-assignment-tools">
        <select aria-label={t("预览特效")} value={sample} onChange={event => {
          setSample(event.target.value as PreviewEffect)
          setSampleEntryUnit(undefined)
          setPreviewOpen(false)
        }}>
          <optgroup label={t("单体与指向")}>{options.filter(([id]) => !isAreaEffect(id)).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</optgroup>
          <optgroup label={t("范围")}>{areaPreviewOptions.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</optgroup>
          <optgroup label={t("替换动画")}>{replacementOptions.map(([id, name]) => <option value={'replacement:' + id} key={id}>{t(name)}</option>)}</optgroup>
          <optgroup label={t("退场动画")}>{departureOptions.map(([id, name]) => <option value={'replacement:' + id} key={id}>{t(name)}</option>)}</optgroup>
          <optgroup label={t("牌手死亡")}>{defeatPreviewOptions.map(([id, name]) => <option value={'defeat:' + id} key={id}>{t(name)}</option>)}</optgroup>
        </select>
        <button type="button" className="lobby-button" onClick={() => preview(sample, sampleEntryUnit)}>{t("播放预览")}</button>
        <button type="button" className="lobby-button" onClick={() => {
          setPreviewOpen(false)
          setFullBattlefield(value => !value)
        }}>{fullBattlefield ? t("返回分配表") : t("全屏实战预览")}</button>
      </div>
      {live ? <div className="assignment-live-stage">
        <div inert ref={stage}><Battlefield stage={stage} key={animation} catalog={catalog} scenario={live.scenario} /></div>
        <div className="assignment-live-actions">
          <strong>{live.scenario.base.teamBattle && '2v2 · '}{live.scenario.transfer
            ? live.scenario.transfer.map(id => displayCardName(catalog.units[id].name, id)).join(' → ')
            : displayCardName(live.row.name, live.row.definitionId)}</strong>
          {live.scenario.sameAsBasic && <span className="assignment-basic-note">{t('本次画面与仅基础反馈一致')}</span>}
          {live.form !== 'recording' && live.row.tag === 'capital:gordon' && ['10.1','10.2'].map(form =>
            <button type="button" className="lobby-button" key={form} aria-pressed={live.form === form}
              onClick={() => playScenario(live.row, form)}>{displayCardName(catalog.units['capital-' + form].name,'capital-' + form)}</button>)}
          <button type="button" className="lobby-button" onClick={() => setAnimation(value => value + 1)}>{t('重播')}</button>
          <button type="button" className="lobby-button" onClick={returnToAssignments}>{t('返回分配表')}</button>
        </div>
      </div> : editorOpen && <Sample effect={sample} playing={previewOpen} animation={animation} catalog={catalog} Battlefield={Battlefield}
        onFinished={returnToAssignments} entryUnit={sampleEntryUnit} />}
      <div className="effect-assignment-scroll">
        <table><thead><tr><th>{t("牌与触发时机")}</th><th>{t("效果")}</th><th>{t("特效或替换动画")}</th><th>{t("预览")}</th></tr></thead>
          <tbody>{!visibleCount && <tr><td colSpan={4}>{t('没有符合筛选条件的效果。')}</td></tr>}
          {fixed.slice(offset, offset + pageSize).map(({ id, category, name }) => <tr key={id}>
            <td><strong>{t(category)}</strong></td><td>{t(id === 'replacement:departure' ? '退场动画' : '仅供预览')}</td><td>{t(name)}</td>
            <td><button type="button" className="lobby-button" onClick={() => preview(id)}>{t('素材预览')}</button></td>
          </tr>)}
          {listed.slice(Math.max(0, firstRow), Math.max(0, firstRow + pageSize)).map(row => {
            const saved = assignments[row.key]
            const modified = Object.hasOwn(draft, row.key)
            const fx = draft[row.key] ?? saved
            const replacement = row.replacement ? row : mixed ? undefined : replacementRows.get(row.key)
            const animationSaved = replacement ? assignments[replacement.key] : undefined
            const animationDraft = replacement ? draft[replacement.key] : undefined
            const animation = animationDraft ?? animationSaved
            const playerReplacement = replacement?.replacement === 'player'
            const previewAnimation: PreviewEffect = animation === 'spotlight' || animation === 'window'
              ? `replacement:${animation}` : isReplacementOnly(animation)
              ? `replacement:${animation}${playerReplacement ? '-player' : ''}`
              : animation === 'portal' && !playerReplacement ? 'replacement:portal' : playerReplacement ? 'replacement:flip-player' : 'replacement:flip'
            const previewFx = !row.replacement && fx !== 'none' && !isReplacementOnly(fx) ? fx : undefined
            const entry = replacement?.group === 'entry' || !!replacement?.entryOf
            const animationLabel = t(entry ? '入场动画' : '替换动画')
            const name = displayCardName(row.name, row.definitionId)
            const previewRow = animationDraft !== undefined && replacement ? replacement : row
            return <tr key={row.key} data-assignment-key={row.key} data-modified={modified || animationDraft !== undefined || undefined}>
              <td title={displayCardDescription(row.description, row.definitionId)}><strong>{name}</strong><small>{t(row.kind)} · {assignmentGroup(row.group)}</small></td>
              <td>{row.replacement ? animationLabel : <code>{row.tag}</code>}</td>
              <td><div className="effect-assignment-choice">
                {!row.replacement && <label>{t("特效")}<select aria-label={t('{name} {tag} 当前特效', { name, tag: row.tag })} value={fx}
                  onChange={event => update(row.key, event.target.value as AssignedValue)}>
                  <option value="none">{t('仅基础反馈')}</option>{optionGroups}
                </select>{modified && <small>{t('未保存 · 原为{effect}', { effect: t(assignmentName(row, saved)) })}</small>}</label>}
                {replacement && <label>{animationLabel}<select aria-label={name + ' ' + row.tag + ' ' + animationLabel} value={animation}
                  onChange={event => update(replacement.key, event.target.value as AssignedValue)}>
                  {replacementChoices(playerReplacement).map(([id, name]) =>
                    <option value={id} key={id}>{replacement.entryOf && id === 'none' ? t("使用随从默认入场") : t(name)}</option>)}
                </select>{animationDraft !== undefined && animationSaved !== undefined && <small>{t('未保存 · 原为{effect}', { effect: t(assignmentName(replacement, animationSaved)) })}</small>}</label>}
              </div></td>
              <td><div className="effect-assignment-choice">
                <button type="button" className="lobby-button" disabled={reading} onClick={() => playScenario(previewRow)}>{t('实战预览')}</button>
                <button type="button" className="lobby-button" disabled={reading} onClick={() => {
                  replayRow.current = previewRow
                  replayFile.current?.click()
                }}>{t('录像试播')}</button>
                {!row.replacement && <button type="button" className="lobby-button" disabled={!previewFx}
                  onClick={() => { if (previewFx) preview(previewFx) }}>{t("素材预览")}</button>}
                {replacement && <button type="button" className="lobby-button" disabled={!!replacement.entryOf && animation === 'none'}
                  onClick={() => preview(previewAnimation, entry ? replacement.entryOf ? 'classic-futiya' : replacement.definitionId : undefined)}>{t('播放{animation}', { animation: animationLabel })}</button>}
              </div></td>
            </tr>
          })}</tbody>
        </table>
      </div>
      <footer><div className="effect-assignment-summary">
        <span>{t('{count} 项 · 第 {page} 页', { count: visibleCount, page: currentPage + 1 })}</span>
        <strong role="status">{saveStatus || (dirtyCount ? t('{count} 项未保存', { count: dirtyCount }) : '')}</strong>
      </div>
        <button type="button" className="lobby-button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t("上一页")}</button>
        <button type="button" className="lobby-button" disabled={(currentPage + 1) * pageSize >= visibleCount} onClick={() => setPage(currentPage + 1)}>{t("下一页")}</button>
        <button type="button" className="lobby-button primary" disabled={!dirtyCount || saving} onClick={save}>{t("保存")}</button>
      </footer>
    </dialog>
  </section>
}
