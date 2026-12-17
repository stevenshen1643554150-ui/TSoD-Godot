import { audioInput } from './audioMixer'
import { localSound, localSoundEnabled, preloadLocalSound } from './localSound'
import { arenaReelLatchSample, battleSamples, clickSamples, fourSymbolSamples, handBrushSample, lotteryRevealSamples, matchFormatSwitchSamples, roundTableSamples, soundBuffer } from './soundMaterials'
import type { FourSymbolSound } from '../data/fourSymbols'

export type ClickTone = keyof typeof clickSamples
export const clickSoundLabels: Record<ClickTone, string> = {
  tap: '点击空白处', button: '普通按钮', menu: '打开菜单', confirm: '确认', back: '返回或取消', field: '表单控件',
  unit: '选择随从', audio: '选择音轨', image: '选择影像', cipher: '选择密文', plugin: '选择插件',
  add: '加入套牌', remove: '移出套牌', blocked: '操作受限', attack: '点击攻击', enter: '点击入场',
  swap: '点击换位', skill: '点击技能',
}
function playSound(start: number, end: number, duration: number, volume: number, wave: OscillatorType, delay = 0, sustained = false, attack = .008) {
  try {
    const output = audioInput('effects')
    if (!output) return
    const { context: audio, input } = output
    const at = audio.currentTime + delay
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.type = wave
    oscillator.frequency.setValueAtTime(start, at)
    oscillator.frequency.exponentialRampToValueAtTime(end, at + duration)
    gain.gain.setValueAtTime(.0001, at)
    gain.gain.exponentialRampToValueAtTime(volume, at + attack)
    if (sustained) gain.gain.setValueAtTime(volume * .78, at + duration * .72)
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    oscillator.connect(gain)
    gain.connect(input)
    oscillator.onended = () => {
      oscillator.disconnect()
      gain.disconnect()
    }
    oscillator.start(at)
    oscillator.stop(at + duration)
    return () => oscillator.stop()
  } catch {
    // A browser without usable audio can still run every action.
  }
}

const hitPlayback = {
  1: { rate: 1.08, gain: .72 },
  2: { rate: 1, gain: 1 },
  3: { rate: .89, gain: 1.20 },
} as const
export type HitWeight = keyof typeof hitPlayback

function playSample(sample: Parameters<typeof soundBuffer>[0], delay = 0, weight?: HitWeight, seconds?: number, gain = 1) {
  try {
    const output = audioInput('effects')
    if (!output) return
    const { context, input } = output
    const source = context.createBufferSource()
    source.buffer = soundBuffer(sample, context)
    if (seconds && seconds > 0) source.playbackRate.value = source.buffer.duration / seconds
    const dynamics = weight === undefined ? undefined : hitPlayback[weight]
    const level = (dynamics || gain !== 1) ? context.createGain() : undefined
    if (dynamics) source.playbackRate.value *= dynamics.rate
    if (level) {
      level.gain.value = gain * (dynamics?.gain ?? 1)
      source.connect(level).connect(input)
    } else source.connect(input)
    source.onended = () => { source.disconnect(); level?.disconnect() }
    source.start(context.currentTime + delay)
    if (seconds || delay > 0) return () => source.stop()
  } catch {
    // A browser without usable audio can still run every action.
  }
}

export function playClickSound(tone: ClickTone) {
  if (localSoundEnabled) { localSound(tone === 'enter' ? 'click-enter' : tone); return }
  playSample(clickSamples[tone])
}

export function playArenaReelSound(locked: boolean) {
  if (localSoundEnabled) { localSound(locked ? 'latch' : 'tick'); return }
  playSample(locked ? arenaReelLatchSample : clickSamples.field, 0, undefined, undefined, locked ? .4 : .07)
}

export function playMatchFormatSwitch(pitch: 'low' | 'high') {
  if (localSoundEnabled) { localSound(pitch); return }
  playSample(matchFormatSwitchSamples[pitch], 0, undefined, undefined, .1)
}

export function playFourSymbolSound(tone: FourSymbolSound, delay = 0) {
  if (localSoundEnabled) { localSound('f-' + tone, delay); return }
  playSample(fourSymbolSamples[tone], delay)
}

export function playRoundTableSound(tone: keyof typeof roundTableSamples) {
  if (localSoundEnabled) { localSound('r-' + tone); return }
  playSample(roundTableSamples[tone], 0, undefined, undefined, .3)
}

export const synthesizedBattleSounds = {
  'virgo-charge': [90, 235, .48, .009, 'sine'],
  'virgo-beam': [62, 44, .45, .0165, 'sine'],
} as const

export const rewindVoices = {
  'rewind-collapse': { notes: [[102, 47, .038], [169, 86, .024]], noise: [295, .030], length: 1.17, attack: .64 },
  'rewind-seal': { notes: [[86, 38, .068], [138, 56, .023]], noise: [144, .037], length: .35, attack: .025 },
  'rewind-release': { notes: [[119, 158, .031], [178, 237, .021]], noise: [335, .024], length: 1.03, attack: .25 },
} as const
type RewindTone = keyof typeof rewindVoices
function isRewindTone(tone: BattleTone): tone is RewindTone {
  return Object.hasOwn(rewindVoices, tone)
}

export type BattleTone = keyof typeof battleSamples | keyof typeof synthesizedBattleSounds | RewindTone
export const battleSoundLabels: Record<BattleTone, string> = {
  'rewind-collapse': '回溯坍缩', 'rewind-seal': '回溯闭合', 'rewind-release': '回溯复现',
  draw: '抽牌', insert: '置入', view: '查看', discard: '弃置', destroy: '销毁', card: '用牌',
  impact: '攻击接触', damage: '受到伤害', heal: '获得治疗', enter: '随从入场', death: '随从阵亡', wake: '随从唤醒',
  'attack-windup': '攻击蓄力', 'attack-cancel': '攻击中断',
  replace: '随从替换', 'skin-takeover': '牌手顶替',
  'your-turn': '你的回合', 'turn-tick': '回合最后十秒',
  'match-thunder': '对局入场雷击',
  'damage-light': '轻伤害', 'damage-medium': '中伤害', 'damage-heavy': '重伤害',
  'metal-cut': '金属切割', 'blade-heavy': '重刃', 'arrow-hit': '箭矢命中', 'glass-break': '破碎',
  'claw-hit': '利爪撕击', 'hammer-hit': '锤击命中', 'blast-hit': '爆炸命中',
  'large-blast-hit': '大型爆炸', 'mushroom-blast-hit': '蘑菇云爆炸',
  'stone-hit': '坠落重击', 'fx-laser': '激光', 'fx-scan': '瞄准', 'fx-fire': '火焰', 'fx-water': '水流', 'fx-ice': '冰晶',
  'fx-poison': '毒雾', 'fx-lightning': '电弧', 'fx-earth': '地震', 'fx-gold': '金光', 'fx-mark': '印记',
  'fx-curse': '诅咒', 'fx-chain': '锁链', 'fx-mute': '沉默', 'fx-cunning': '狡诈', 'fx-skill': '技能发动',
  'fx-shift': '位移与变化', 'fx-dice': '投骰', 'fx-guard': '防御',
  'fx-handoff-sword': '授剑', 'fx-handoff-shield': '授盾',
  'dagger-unsheathe': '小刀脱鞘', 'dagger-glint': '刀刃闪光',
  'portal-open': '传送门开启', 'portal-settle': '穿门落位',
  'earth-rush': '破土冲刺',
  'rappel-slide': '绳索滑降',
  'camera-shutter': '相机快门',
  'glass-window-break': '玻璃碎裂', 'scythe-rush': '死神挥镰', 'scythe-impact': '死神斩断',
  'unit-turn-down': '随从扣牌',
  'beast-growl': '野兽低吼',
  'card-burn': '卡牌焚烧',
  'throw-pass': '道具破空', 'throw-bomb-hit': '土质炸弹爆炸', 'throw-egg-hit': '鸡蛋碎裂', 'throw-cake-hit': '蛋糕砸落',
  'throw-beer-hit': '啤酒瓶碎裂', 'throw-hammer-hit': '投掷锤子命中', 'throw-slipper-hit': '投掷拖鞋命中',
  'rapid-burst': '快速三连发',
  'drift-heart': '飘动爱心', 'drift-soul': '飘动灵魂',
  'mordred-cut': '连斩挥刃', 'mordred-break': '重击碎裂',
  'virgo-charge': '光柱蓄能', 'virgo-beam': '白金光柱',
  'black-hole-pull': '黑洞引力', 'black-hole-close': '黑洞闭合',
}
let noise: AudioBuffer | undefined

function battleNoise(context: AudioContext) {
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
  }
  return noise
}

function playNoise(frequency: number, volume: number, duration: number, delay: number, sustained: boolean, attack = .008) {
  try {
    const output = audioInput('effects')
    if (!output) return
    const { context, input } = output
    const source = context.createBufferSource()
    source.buffer = battleNoise(context)
    source.loop = sustained
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    const level = context.createGain()
    const at = context.currentTime + delay
    level.gain.setValueAtTime(.0001, at)
    level.gain.exponentialRampToValueAtTime(volume, at + attack)
    if (sustained) level.gain.setValueAtTime(volume * .72, at + duration * .72)
    level.gain.exponentialRampToValueAtTime(.0001, at + duration)
    source.connect(filter).connect(level).connect(input)
    source.onended = () => { source.disconnect(); filter.disconnect(); level.disconnect() }
    source.start(at)
    source.stop(at + duration)
    return () => source.stop()
  } catch { return undefined }
}

export const sweepVoices = {
  fire: { cutoff: 470, level: .40, churn: 2.8, depth: .065, bands: [[115, .65, .48], [225, .62, .32], [395, .59, .11]], notes: [] },
  water: { cutoff: 780, level: .34, churn: 5.2, depth: .032, bands: [[235, .62, .31], [435, .61, .34], [690, .55, .13]], notes: [] },
  laser: { cutoff: 355, level: .34, churn: 3.8, depth: .035, bands: [[90, .61, .25], [175, .61, .17], [290, .58, .055]], notes: [[76, .07], [152, .032]] },
  holy: { cutoff: 385, level: .32, churn: 1.4, depth: .025, bands: [[102, .61, .19], [202, .58, .13], [325, .55, .045]], notes: [[98, .058], [146.83, .044], [196, .022]] },
  dark: { cutoff: 395, level: .36, churn: 2.1, depth: .05, bands: [[88, .68, .39], [160, .64, .25], [310, .60, .12]], notes: [[72, .07], [76, .032], [142, .025]] },
}

export function startSweepSound(style: keyof typeof sweepVoices) {
  if (localSoundEnabled) return localSound('s-' + style, 0, 1, 1, undefined, true)
  try {
    const output = audioInput('effects')
    if (!output) return
    const { context, input } = output
    const voice = sweepVoices[style]
    const source = context.createBufferSource()
    source.buffer = battleNoise(context)
    source.loop = true
    const volume = context.createGain()
    volume.gain.value = 0
    const lowPass = context.createBiquadFilter()
    lowPass.type = 'lowpass'
    lowPass.frequency.value = voice.cutoff
    lowPass.Q.value = .6
    volume.connect(lowPass).connect(input)
    const layers = voice.bands.map(([frequency, resonance, gain]) => {
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = frequency
      filter.Q.value = resonance
      const level = context.createGain()
      level.gain.value = gain
      source.connect(filter).connect(level).connect(volume)
      return { filter, level }
    })
    const churn = context.createOscillator()
    churn.frequency.value = voice.churn
    const modulation = context.createGain()
    modulation.gain.value = voice.depth
    churn.connect(modulation).connect(layers[1].level.gain)
    const notes = voice.notes.map(([frequency, gain]) => {
      const tone = context.createOscillator()
      tone.frequency.value = frequency
      const level = context.createGain()
      level.gain.value = gain
      tone.connect(level).connect(volume)
      tone.start()
      return { tone, level }
    })
    source.start()
    churn.start()
    source.onended = () => {
      churn.stop()
      churn.disconnect()
      modulation.disconnect()
      source.disconnect()
      volume.disconnect()
      lowPass.disconnect()
      for (const { filter, level } of layers) { filter.disconnect(); level.disconnect() }
      for (const { tone, level } of notes) { tone.stop(); tone.disconnect(); level.disconnect() }
    }
    const fade = (target: number, time: number) => {
      const at = context.currentTime
      volume.gain.cancelScheduledValues(at)
      volume.gain.setTargetAtTime(target, at, time)
    }
    return {
      update(phase: 'running' | 'paused' | 'finish') {
        fade(phase === 'running' ? voice.level : 0, phase === 'finish' ? .085 : .038)
      },
      stop() {
        fade(0, .025)
        source.stop(context.currentTime + .13)
      },
    }
  } catch { return undefined }
}

function usesLocalSample(tone: BattleTone) {
  return localSoundEnabled && tone !== 'glass-window-break' && tone !== 'scythe-rush' && tone !== 'scythe-impact'
}

export function prepareBattleSounds(sounds: readonly { tone: BattleTone }[]) {
  if (!localSoundEnabled) return
  const counts = new Map<BattleTone, number>()
  for (const { tone } of sounds) {
    if (usesLocalSample(tone)) counts.set(tone, (counts.get(tone) ?? 0) + 1)
  }
  for (const [tone, count] of counts) preloadLocalSound(tone, count)
}

export function playBattleSound(tone: BattleTone, delay = 0, sustainedSeconds?: number, weight?: HitWeight, gain = 1) {
  if (usesLocalSample(tone)) {
    const dynamics = weight && hitPlayback[weight]
    const sound = localSound(tone, delay, gain * (dynamics?.gain ?? 1), dynamics?.rate, sustainedSeconds)
    return sustainedSeconds || delay > 0 ? sound?.stop : undefined
  }
  if (isRewindTone(tone)) {
    const voice = rewindVoices[tone]
    const duration = sustainedSeconds ?? voice.length
    const attack = Math.min(voice.attack, duration * .60)
    const stops = voice.notes.map(([start, end, volume]) =>
      playSound(start, end, duration, volume * gain, 'sine', delay, false, attack))
    stops.push(playNoise(voice.noise[0], voice.noise[1] * gain, duration, delay, true, attack))
    return () => stops.forEach(stop => stop?.())
  }
  if (tone !== 'virgo-charge' && tone !== 'virgo-beam') {
    return playSample(battleSamples[tone], delay, weight, tone === 'black-hole-pull' ? sustainedSeconds : undefined, gain)
  }
  const [start, end, duration, volume, wave] = synthesizedBattleSounds[tone]
  const length = sustainedSeconds ?? duration
  const sustained = tone === 'virgo-beam'
  const stopTone = playSound(start, end, length, volume * gain, wave, delay, sustained)
  const stopNoise = sustained ? playNoise(175, .0055 * gain, length, delay, true) : undefined
  const stopOvertone = playSound(start * 2, end * 2, length, (sustained ? .005 : .0025) * gain, 'sine', delay, sustained)
  return () => { stopTone?.(); stopNoise?.(); stopOvertone?.() }
}

export function playLotteryRevealSound(kind: 'card' | 'box', delay = 0, gain = 1) {
  if (localSoundEnabled) { localSound('lot-' + kind, delay, gain); return }
  playSample(lotteryRevealSamples[kind], delay, undefined, undefined, gain)
}

export function playSkinRevealSound() {
  if (localSoundEnabled) { localSound('lot-skin'); return }
  playSample(lotteryRevealSamples.skin)
}

export function installClickSound(root: HTMLElement) {
  const mouseHover = window.matchMedia('(hover: hover) and (pointer: fine)')
  // Preparing the first audio output in pointermove can stall the entire
  // fan. Decode without playing, advancing variants or resuming audio.
  if (mouseHover.matches && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => {
      if (document.hidden || !mouseHover.matches) return
      if (localSoundEnabled) return preloadLocalSound('brush')
      try {
        const output = audioInput('effects', 'prepare')
        if (output) soundBuffer(handBrushSample, output.context)
      } catch { /* Retry on the first real interaction. */ }
    })
  }
  let hoveredCard: Element | null = null
  let lastPosition: { x: number; y: number } | undefined
  const clearHandHover = () => {
    hoveredCard?.removeAttribute('data-hand-hovered')
    hoveredCard = null
    lastPosition = undefined
  }
  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0 || !mouseHover.matches) return
    const { clientX: x, clientY: y } = event
    // The card moves under the pointer on hover. Only actual mouse movement may change the hovered card.
    if (lastPosition?.x === x && lastPosition.y === y) return
    lastPosition = { x, y }
    const card = event.target instanceof Element ? event.target.closest('[data-hand-hover-card]') : null
    const next = root.contains(card) ? card : null
    if (next === hoveredCard) return
    hoveredCard?.removeAttribute('data-hand-hovered')
    hoveredCard = next
    hoveredCard?.setAttribute('data-hand-hovered', '')
    if (hoveredCard?.hasAttribute('data-hand-brush-sound')) {
      if (localSoundEnabled) localSound('brush')
      else playSample(handBrushSample)
    }
  })
  document.documentElement.addEventListener('pointerleave', clearHandHover)
  window.addEventListener('blur', clearHandHover)
  mouseHover.addEventListener('change', clearHandHover)
  root.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return
    const control = event.target.closest<HTMLElement>('button, input, select, textarea, a, summary, [data-click-sound]')
    if (control?.matches(':disabled, [aria-disabled="true"]')) return
    if (!control && event.target.closest('label')) return
    if (event.detail === 2 && control?.hasAttribute('data-quick-add')) return
    const tone = control?.dataset.clickSound
    if (tone === 'none') return
    if (tone && Object.hasOwn(clickSamples, tone)) playClickSound(tone as ClickTone)
    else if (control?.matches('input, select, textarea, summary')) playClickSound('field')
    else if (control?.matches('.primary, .accent')) playClickSound('confirm')
    else playClickSound(control ? 'button' : 'tap')
  }, { capture: true })
}
