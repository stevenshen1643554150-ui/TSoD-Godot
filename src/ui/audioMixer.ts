import { useLayoutEffect, useSyncExternalStore } from 'react'
import { audioDefaults, readAudioPreferences, volumeKeys, type AudioPreferences, type VolumeChannel } from '../data/audioPreferences'
type PlaybackChannel = Exclude<VolumeChannel, 'master'>

export function readLegacyAudioPreferences() {
  try {
    const legacy = localStorage.getItem('dimension-summon.game-volume')
    const saved = JSON.parse(localStorage.getItem('dimension-summon.audio-volumes.v1') ?? 'null')
    if (!legacy?.trim() && !saved) return undefined
    const oldMaster = legacy?.trim() ? Number(legacy) : undefined
    return readAudioPreferences({ volumes: { master: oldMaster, ...saved } })
  } catch { return undefined }
}

let volumes = audioDefaults.volumes
let output: ({ context: AudioContext } & ReturnType<typeof createAudioMix>) | undefined
const volumeListeners = new Set<() => void>()
const musicListeners = new Set<() => void>()
type MusicPreferences = Omit<AudioPreferences, 'volumes'> & { scope?: string }
const { volumes: _volumes, ...musicDefaults } = audioDefaults
let musicPreferences: MusicPreferences = musicDefaults

const effectCeiling = .64
const mixCeiling = .98
const gainFor = (channel: VolumeChannel) => {
  const level = volumes[channel] / 100
  if (channel === 'music') return level * (1 - .25 * level)
  return channel === 'effects' ? level * 6 : level
}
const gainForEffectsMix = () => Math.min(1, (mixCeiling - gainFor('music')) / effectCeiling)

export function previewVolume(channel: VolumeChannel, value: number) {
  volumes = { ...volumes, [channel]: value }
  if (output) {
    const now = output.context.currentTime
    output.gains[channel].gain.setValueAtTime(gainFor(channel), now)
    if (channel === 'music') output.effectsMix.gain.setValueAtTime(gainForEffectsMix(), now)
  }
  for (const listener of volumeListeners) listener()
}

export function useApplyAudioProfile(scope: string | undefined, preferences: AudioPreferences = audioDefaults) {
  const { autoplay, shuffle, gapSeconds, fadeInSeconds, fadeOutSeconds, volumes: { master, music, effects, voice } } = preferences
  useLayoutEffect(() => {
    const next = { master, music, effects, voice }
    for (const channel of volumeKeys) previewVolume(channel, next[channel])
    if (scope !== musicPreferences.scope || autoplay !== musicPreferences.autoplay || shuffle !== musicPreferences.shuffle ||
        gapSeconds !== musicPreferences.gapSeconds || fadeInSeconds !== musicPreferences.fadeInSeconds || fadeOutSeconds !== musicPreferences.fadeOutSeconds) {
      musicPreferences = { scope, autoplay, shuffle, gapSeconds, fadeInSeconds, fadeOutSeconds }
      for (const listener of musicListeners) listener()
    }
  }, [scope, autoplay, shuffle, gapSeconds, fadeInSeconds, fadeOutSeconds, master, music, effects, voice])
}

const subscribeMusic = (listener: () => void) => { musicListeners.add(listener); return () => { musicListeners.delete(listener) } }
const readMusicPreferences = () => musicPreferences
export const useMusicPreferences = () => useSyncExternalStore(subscribeMusic, readMusicPreferences)

export function createAudioMix(context: BaseAudioContext) {
  const gains = {
    master: context.createGain(), music: context.createGain(), effects: context.createGain(), voice: context.createGain(),
  }
  for (const channel of volumeKeys) gains[channel].gain.value = gainFor(channel)
  gains.music.connect(gains.master)
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -8
  compressor.knee.value = 3
  compressor.ratio.value = 12
  compressor.attack.value = .002
  compressor.release.value = .12
  gains.effects.connect(compressor)
  gains.voice.connect(compressor)
  // Loud effects use their own limiter so they cannot reduce the music gain.
  const peakLimiter = context.createWaveShaper()
  const kneeStart = .44
  const kneeWidth = 2 * (effectCeiling - kneeStart)
  peakLimiter.curve = Float32Array.from({ length: 1025 }, (_, i) => {
    const sample = i / 512 - 1
    const level = Math.abs(sample)
    if (level <= kneeStart) return sample
    const knee = Math.min(1, (level - kneeStart) / kneeWidth)
    return Math.sign(sample) * (kneeStart + (effectCeiling - kneeStart) * knee * (2 - knee))
  })
  const effectsMix = context.createGain()
  effectsMix.gain.value = gainForEffectsMix()
  compressor.connect(peakLimiter).connect(effectsMix).connect(gains.master)
  gains.master.connect(context.destination)
  return { gains, effectsMix }
}

function createOutput() {
  const context = new AudioContext()
  return { context, ...createAudioMix(context) }
}

export function audioInput(channel: PlaybackChannel, mode: 'play' | 'prepare' = 'play') {
  if (!window.AudioContext || volumes.master === 0 || volumes[channel] === 0) return
  const { context, gains } = output ??= createOutput()
  if (mode === 'play' && context.state === 'suspended') void context.resume().catch(() => {})
  return { context, input: gains[channel] }
}

// Touch screens and direct spectator links may never take the hand-hover
// preload path. Prepare the shared graph once, without resuming or playing.
export function prepareBattleAudio() {
  if (output || !window.AudioContext) return
  const prepare = () => {
    if (document.hidden || output) return
    try { audioInput('effects', 'prepare') } catch { /* Retry on real playback. */ }
  }
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(prepare, { timeout: 500 })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(prepare, 250)
  return () => window.clearTimeout(id)
}

export function connectMusic(element: HTMLAudioElement) {
  try {
    const { context, gains } = output ??= createOutput()
    const input = context.createMediaElementSource(element)
    const fade = context.createGain()
    input.connect(fade).connect(gains.music)
    return {
      resume: () => { if (context.state !== 'running') void context.resume().catch(() => {}) },
      fade: (level: number, seconds = 0) => {
        const now = context.currentTime
        const gain = fade.gain
        const current = gain.value
        gain.cancelScheduledValues(now)
        gain.setValueAtTime(seconds ? current : level, now)
        if (seconds) gain.linearRampToValueAtTime(level, now + seconds)
      },
      dispose: () => { input.disconnect(); fade.disconnect() },
    }
  } catch {
    let level = 1
    let ramp: number | undefined
    const sync = () => {
      const target = level * gainFor('master') * gainFor('music')
      element.volume = target
      element.muted = target === 0
    }
    sync()
    volumeListeners.add(sync)
    return {
      resume: () => {},
      fade: (value: number, seconds = 0) => {
        window.clearInterval(ramp)
        if (!seconds) { level = value; sync(); return }
        const initial = level
        const start = performance.now()
        ramp = window.setInterval(() => {
          const fraction = Math.min(1, (performance.now() - start) / (seconds * 1000))
          level = initial + (value - initial) * fraction
          sync()
          if (fraction === 1) window.clearInterval(ramp)
        }, 40)
      },
      dispose: () => { window.clearInterval(ramp); volumeListeners.delete(sync) },
    }
  }
}
