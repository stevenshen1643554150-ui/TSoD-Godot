import { afterEach, expect, it, vi } from 'vitest'

vi.mock('./audioMixer', () => ({ audioInput: () => ({ context: { currentTime: 0 } }) }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('preloads each pending impact variation once without consuming the next hit', async () => {
  vi.stubEnv('MODE', 'development')
  try {
    const { localSound, preloadLocalSound } = await import('./localSound')
    const request = vi.fn((_url: string) => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', request)
    localSound('impact')
    preloadLocalSound('impact', 2)
    preloadLocalSound('impact', 5)
    expect(request.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['impact0.wav', 'impact1.wav', 'impact2.wav'])
    preloadLocalSound('attack-windup', 3)
    expect(request).toHaveBeenCalledTimes(4)
    preloadLocalSound('damage-heavy', 2)
    localSound('damage-heavy')
    localSound('damage-heavy')
    expect(request).toHaveBeenCalledTimes(6)
    localSound('damage-heavy')
    expect(request).toHaveBeenLastCalledWith('/local-sfx/preview-01/damage-heavy2.wav')
    expect(request).toHaveBeenCalledTimes(7)
  } finally {
    vi.unstubAllEnvs()
  }
})

