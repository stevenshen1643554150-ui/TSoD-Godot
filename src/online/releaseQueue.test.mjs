import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'

it('替换期间保留原待发布版本，构建成功或失败后只排队一个版本', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'tsod-release-queue-'))
  vi.stubEnv('TSOD_RELEASES_DIR', directory)
  vi.resetModules()
  try {
    const { finishQueuedRelease, holdQueuedRelease, readQueuedRelease, readReleaseState, writeReleaseState } =
      await import('../../tools/online-release-state.mjs')
    writeReleaseState('pending', { id: 'first' })
    holdQueuedRelease('first', 'currently-live', 'second')
    expect(readReleaseState('pending').id).toBe('currently-live')
    expect(readQueuedRelease()).toEqual({ id: 'first', holding: true })
    finishQueuedRelease('stale-build', 'first', true)
    expect(readQueuedRelease()).toEqual({ id: 'first', holding: true })
    finishQueuedRelease('second', 'first', false)
    expect(readQueuedRelease()).toEqual({ id: 'first' })

    holdQueuedRelease('first', 'currently-live', 'third')
    finishQueuedRelease('third', 'first', true)
    expect(readQueuedRelease()).toEqual({ id: 'third' })

    writeReleaseState('pending', { id: 'currently-live', replacement: { id: 'third', building: 'fourth', pid: 0 } })
    expect(readQueuedRelease()).toEqual({ id: 'third', holding: false })
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    await rm(directory, { recursive: true, force: true })
  }
})
