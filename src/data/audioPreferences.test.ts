import { expect, it } from 'vitest'
import { audioDefaults, readAudioPreferences, updateAudioPreference } from './audioPreferences'
import { readPlayerProfile } from './playerProfile'
import { shuffledMusic } from '../ui/musicLibrary'

it('默认自动随机播放，音乐 10%，曲间静音 10 秒，淡入与淡出可独立关闭', () => {
  expect(readAudioPreferences(undefined)).toMatchObject({ autoplay: true, shuffle: true, volumes: { music: 10 }, gapSeconds: 10 })
  const audio = updateAudioPreference(updateAudioPreference(audioDefaults, 'fadeInSeconds', 0), 'fadeOutSeconds', 4)
  expect(audio).toMatchObject({ fadeInSeconds: 0, fadeOutSeconds: 4 })
  expect(readPlayerProfile({ nickname: '试听', audio: { ...audio, volumes: { music: 7 } } }).audio).toMatchObject({
    autoplay: true, volumes: { music: 7 }, fadeInSeconds: 0, fadeOutSeconds: 4,
  })
  expect(() => updateAudioPreference(audio, 'gapSeconds', -1)).toThrow('音频设置无效')
  expect(() => updateAudioPreference(audio, 'music', 101)).toThrow('音频设置无效')
  expect(() => updateAudioPreference(audio, 'shuffle', 0)).toThrow('音频设置无效')
})

it('随机队列每轮含所有曲目且换轮避免连续播同一首', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const order = shuffledMusic(tracks, undefined, () => 0)
  expect(order.map(track => track.id)).toEqual(['b', 'c', 'd', 'a'])
  expect(shuffledMusic(tracks, 'b', () => 0).map(track => track.id)).toEqual(['c', 'b', 'd', 'a'])
  expect(tracks.map(track => track.id)).toEqual(['a', 'b', 'c', 'd'])
})
