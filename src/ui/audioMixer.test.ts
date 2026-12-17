import { expect, it, vi } from 'vitest'
import { audioInput, prepareBattleAudio, previewVolume } from './audioMixer'
import { audioDefaults } from '../data/audioPreferences'

it('准备划牌音效尊重静音，复用同一输出，在实际播放时才请求恢复音频', () => {
  const resume = vi.fn(async () => {})
  const created = vi.fn()
  const node = () => ({ connect: (destination: unknown) => destination })
  class TestAudio {
    constructor() { created() }
    state = 'suspended'
    resume = resume
    createGain = () => ({ ...node(), gain: { setValueAtTime: vi.fn() } })
    createDynamicsCompressor = () => ({
      ...node(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {},
    })
    createWaveShaper = node
  }
  vi.stubGlobal('AudioContext', TestAudio)
  let idle: () => void = () => {}
  const cancelIdleCallback = vi.fn()
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('window', { AudioContext: TestAudio, cancelIdleCallback,
    requestIdleCallback(callback: () => void) { idle = callback; return 73 },
  })
  try {
    const cancel = prepareBattleAudio()
    expect(created).not.toHaveBeenCalled()
    cancel?.()
    expect(cancelIdleCallback).toHaveBeenCalledWith(73)
    prepareBattleAudio()
    previewVolume('master', 0)
    idle()
    expect(audioInput('effects', 'prepare')).toBeUndefined()
    previewVolume('master', 80)
    previewVolume('effects', 0)
    expect(audioInput('effects', 'prepare')).toBeUndefined()
    expect(created).not.toHaveBeenCalled()
    previewVolume('effects', 60)
    prepareBattleAudio()
    idle()
    expect(created).toHaveBeenCalledOnce()
    expect(prepareBattleAudio()).toBeUndefined()
    const warm = audioInput('effects', 'prepare')
    expect(warm).toBeDefined()
    expect(resume).not.toHaveBeenCalled()
    expect(audioInput('effects')?.context).toBe(warm?.context)
    expect(resume).toHaveBeenCalledOnce()
    expect(created).toHaveBeenCalledOnce()
  } finally {
    previewVolume('master', audioDefaults.volumes.master)
    previewVolume('effects', audioDefaults.volumes.effects)
    vi.unstubAllGlobals()
  }
})

