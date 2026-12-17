export const volumeChannels = { master: '总音量', music: '音乐', effects: '音效', voice: '语音' } as const
export type VolumeChannel = keyof typeof volumeChannels
export const transitionSettings = {
  gapSeconds: { label: '曲间静音', max: 120, default: 10 },
  fadeInSeconds: { label: '音乐淡入', max: 10, default: 2 },
  fadeOutSeconds: { label: '音乐淡出', max: 10, default: 2 },
} as const
export type TransitionKey = keyof typeof transitionSettings
export type AudioPreferenceKey = VolumeChannel | 'autoplay' | 'shuffle' | TransitionKey
export type Volumes = Record<VolumeChannel, number>
export type AudioPreferences = { volumes: Volumes; autoplay: boolean; shuffle: boolean } & Record<TransitionKey, number>
export const audioDefaults: AudioPreferences = { volumes: { master: 80, music: 10, effects: 100, voice: 100 }, autoplay: true, shuffle: true,
  gapSeconds: transitionSettings.gapSeconds.default, fadeInSeconds: transitionSettings.fadeInSeconds.default, fadeOutSeconds: transitionSettings.fadeOutSeconds.default }
export const volumeKeys = Object.keys(volumeChannels) as VolumeChannel[]
const validVolume = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
const validSeconds = (value: unknown, key: TransitionKey): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= transitionSettings[key].max

export function readAudioPreferences(value: unknown): AudioPreferences {
  if (!value || typeof value !== 'object') return audioDefaults
  const saved = value as Partial<AudioPreferences>
  const volumes = { ...audioDefaults.volumes }
  for (const channel of volumeKeys) {
    const level = saved.volumes?.[channel]
    if (validVolume(level)) volumes[channel] = level
  }
  return { volumes, autoplay: typeof saved.autoplay === 'boolean' ? saved.autoplay : true,
    shuffle: typeof saved.shuffle === 'boolean' ? saved.shuffle : true,
    gapSeconds: validSeconds(saved.gapSeconds, 'gapSeconds') ? saved.gapSeconds : audioDefaults.gapSeconds,
    fadeInSeconds: validSeconds(saved.fadeInSeconds, 'fadeInSeconds') ? saved.fadeInSeconds : audioDefaults.fadeInSeconds,
    fadeOutSeconds: validSeconds(saved.fadeOutSeconds, 'fadeOutSeconds') ? saved.fadeOutSeconds : audioDefaults.fadeOutSeconds }
}

export function updateAudioPreference(current: unknown, key: unknown, value: unknown): AudioPreferences {
  const preferences = readAudioPreferences(current)
  if ((key === 'autoplay' || key === 'shuffle') && typeof value === 'boolean') return { ...preferences, [key]: value }
  if (typeof key === 'string' && Object.hasOwn(transitionSettings, key) && validSeconds(value, key as TransitionKey)) {
    return { ...preferences, [key]: value }
  }
  if (typeof key === 'string' && Object.hasOwn(volumeChannels, key) && validVolume(value)) {
    return { ...preferences, volumes: { ...preferences.volumes, [key]: value } }
  }
  throw new Error('音频设置无效。')
}
