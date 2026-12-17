import { expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createNativeOnlinePublisher } from './native-online-publisher.mjs'
import { nativePublisherJobStore } from './native-publisher-jobs.mjs'
import { createNativeDeltaPublisher } from './native-client-releases.mjs'

const release = { id: 'release', version: '20261212000000', directory: 'released-content' }

it('blocks missing native targets, stale releases, malformed addresses and duplicate builds', async () => {
  let blocked = '原生联机发行目标尚未接入。'
  let finish
  const build = vi.fn((_options, report) => {
    report('exporting')
    return new Promise(resolve => { finish = resolve })
  })
  const publisher = createNativeOnlinePublisher({ activeRelease: () => release, pendingRelease: () => undefined, updateRelease: () => undefined,
    targetUnavailable: () => blocked, build })
  const request = { sourceVersion: release.version, serverUrl: 'https://example.test' }
  expect(publisher.status()).toMatchObject({ activeVersion: release.version, canBuild: false, blocked })
  expect(() => publisher.start(request)).toThrow(blocked)
  blocked = undefined
  expect(() => publisher.start({ ...request, sourceVersion: 'older' })).toThrow('已变化')
  expect(() => publisher.start({ ...request, serverUrl: 'file:///local' })).toThrow('HTTP')
  expect(build).not.toHaveBeenCalled()
  expect(publisher.start(request)).toMatchObject({ canBuild: false, job: { phase: 'building' } })
  expect(() => publisher.start(request)).toThrow('正在制作')
  await vi.waitFor(() => expect(publisher.status().job.step).toBe('exporting'))
  expect(build).toHaveBeenCalledWith({ release, serverUrl: 'https://example.test/' }, expect.any(Function))
  finish({ target: 'native-online-windows-x64', installer: 'simulated' })
  await vi.waitFor(() => expect(publisher.status()).toMatchObject({ canBuild: true, job: { phase: 'ready' } }))
})

it('reports a simulated builder failure and permits a retry', async () => {
  const build = vi.fn().mockRejectedValueOnce(Error('模拟失败')).mockResolvedValueOnce({ installer: '模拟成功' })
  const publisher = createNativeOnlinePublisher({ activeRelease: () => release, pendingRelease: () => undefined, updateRelease: () => undefined,
    targetUnavailable: () => undefined, build })
  const request = { sourceVersion: release.version, serverUrl: '' }
  publisher.start(request)
  await vi.waitFor(() => expect(publisher.status()).toMatchObject({ canBuild: true, job: { phase: 'error', error: '模拟失败' } }))
  publisher.start(request)
  await vi.waitFor(() => expect(publisher.status().job).toMatchObject({ phase: 'ready', result: { installer: '模拟成功' } }))
})

it('can build a native client for a pending VPS version before it becomes active locally', async () => {
  const pending = { id: 'pending', version: '20261213000000', directory: 'pending-content' }
  const build = vi.fn().mockResolvedValue({ installer: 'simulated' })
  const publisher = createNativeOnlinePublisher({ activeRelease: () => release, pendingRelease: () => pending, updateRelease: () => undefined,
    targetUnavailable: () => undefined, build })
  expect(publisher.status()).toMatchObject({ activeVersion: release.version, pendingVersion: pending.version, canBuild: true })
  publisher.start({ sourceVersion: pending.version, serverUrl: 'https://example.test' })
  await vi.waitFor(() => expect(publisher.status().job.phase).toBe('ready'))
  expect(build).toHaveBeenCalledWith({ release: pending, serverUrl: 'https://example.test/' }, expect.any(Function))
})

it('selects the exact update-package version even when it has not been installed on the test server', async () => {
  const update = { id: 'update', version: '20261213100000', source: 'update' }
  const build = vi.fn().mockResolvedValue({ installer: 'simulated' })
  const publisher = createNativeOnlinePublisher({ activeRelease: () => release, pendingRelease: () => undefined,
    updateRelease: () => update, targetUnavailable: () => undefined, build })
  expect(publisher.status()).toMatchObject({ updateVersion: update.version, canBuild: true })
  publisher.start({ sourceVersion: update.version })
  await vi.waitFor(() => expect(publisher.status().job.phase).toBe('ready'))
  expect(build).toHaveBeenCalledWith({ release: update, serverUrl: '' }, expect.any(Function))
})

it('shares installer and delta progress and prevents concurrent submissions from the other backend', async () => {
  const root = resolve(tmpdir())
  const directory = await mkdtemp(join(root, 'tsod-job-fixture-'))
  try {
    let finishInstaller, finishDelta
    const options = { activeRelease: () => release, pendingRelease: () => undefined, updateRelease: () => undefined,
      targetUnavailable: () => undefined, build: () => new Promise(resolve => { finishInstaller = resolve }) }
    const installer = () => createNativeOnlinePublisher({ ...options, jobStore: nativePublisherJobStore('installer', directory) })
    const web = installer(), native = installer()
    const request = { sourceVersion: release.version, archiveOnly: true }
    web.start(request)
    expect(native.status().job).toMatchObject({ phase: 'building', archiveOnly: true })
    expect(() => native.start(request)).toThrow('正在制作')
    await vi.waitFor(() => expect(finishInstaller).toBeTypeOf('function'))
    finishInstaller({ image: 'simulated' })
    await vi.waitFor(() => expect(native.status().job).toMatchObject({ phase: 'ready', result: { image: 'simulated' } }))

    const from = release.version
    const to = '20261213000000'
    const delta = () => createNativeDeltaPublisher({ list: async () => [to, from],
      build: () => new Promise(resolve => { finishDelta = resolve }), jobStore: nativePublisherJobStore('delta', directory) })
    const webDelta = delta(), nativeDelta = delta()
    await nativeDelta.start({ from, to })
    expect((await webDelta.status()).job).toMatchObject({ phase: 'building', from, to })
    await expect(webDelta.start({ from, to })).rejects.toThrow('正在制作')
    finishDelta({ bytes: 42, directory: 'simulated' })
    await vi.waitFor(async () => expect((await webDelta.status()).job).toMatchObject({ phase: 'ready', result: { bytes: 42 } }))
  } finally {
    if (dirname(resolve(directory)) === root) await rm(directory, { recursive: true, force: true })
  }
})
