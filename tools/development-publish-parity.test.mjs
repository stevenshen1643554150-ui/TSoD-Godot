import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'

const preview = `
import { createServer } from 'vite'
import { localOnlinePublisher } from './tools/localOnlinePublisher.mjs'
import { createNativeOnlinePublisher } from './tools/native-online-publisher.mjs'
import { createNativeDeltaPublisher } from './tools/native-client-releases.mjs'
import { nativePublisherJobStore } from './tools/native-publisher-jobs.mjs'
const old = '20261212000000', version = '20261213000000'
const nativeInstaller = createNativeOnlinePublisher({ activeRelease: () => ({ version }), pendingRelease: () => undefined,
  updateRelease: () => undefined, targetUnavailable: () => undefined, jobStore: nativePublisherJobStore('native-online-installer'),
  build: async ({ archiveOnly }) => archiveOnly ? { image: 'preview-image' } : { installer: 'preview-installer' } })
const nativeDelta = createNativeDeltaPublisher({ list: async () => [version, old],
  jobStore: nativePublisherJobStore('native-client-delta'), build: async () => ({ directory: 'preview-delta', bytes: 42 }) })
const dev = await createServer({ configFile: false, logLevel: 'error', plugins: [localOnlinePublisher({ nativeInstaller, nativeDelta })],
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, entries: [] } })
await dev.listen()
const { publishedExampleDecks } = await dev.ssrLoadModule('/src/data/exampleDecks.ts')
process.send({ port: dev.httpServer.address().port, deck: publishedExampleDecks[0] })
`

it('serves shared publishing drafts and mock native builds through the authenticated local web backend', async () => {
  const tmp = resolve(tmpdir())
  const root = await mkdtemp(join(tmp, 'tsod-dev-publish-'))
  const child = spawn(process.execPath, ['--input-type=module', '-e', preview], {
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true,
    env: { ...process.env, TSOD_RELEASES_DIR: root },
  })
  let diagnostics = ''
  child.stderr.on('data', data => { diagnostics += String(data) })
  try {
    const [{ port, deck }] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error(diagnostics) })])
    const origin = 'http://127.0.0.1:' + port
    async function call(command, fields, requestOrigin = origin, expected = 200) {
      const response = await fetch(origin + '/__local-publish-online', { method: 'POST',
        headers: { Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify({ command, ...fields }) })
      const body = await response.json()
      expect(response.status, JSON.stringify(body)).toBe(expected)
      return body
    }
    await call('native-installer-status', {}, 'https://other.invalid', 403)
    const failed = await fetch(origin + '/__local-server-update', { method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/octet-stream' }, body: 'invalid test package' })
    expect(failed.status).toBe(400)
    const { error } = await failed.json()
    expect(error).toBeTruthy()
    expect(JSON.parse(await readFile(join(root, 'last-install-error.json'), 'utf8')).message).toBe(error)
    expect(await call('status')).toMatchObject({ installError: { message: error } })
    await call('save-native-release-settings', { settings: { times: { first: 12, early: 24, later: 48 },
      activity: { open: true, title: '双端测试活动', rule: 'emptyHand' } } })
    await call('save-native-release-settings', { settings: { arenaTrainingOpen: false } })
    expect(await call('shared-release-settings')).toMatchObject({ saved: true, settings: {
      times: { first: 12, early: 24, later: 48 }, arenaTrainingOpen: false,
      activity: { open: true, title: '双端测试活动', rule: 'emptyHand' },
    } })
    await call('save-shared-restriction-policy', { policy: { cards: ['fixture-card'], skins: [], skinSexinessLimit: 5 } })
    expect(await call('shared-restriction-policy')).toMatchObject({ policy: { cards: ['fixture-card'], skinSexinessLimit: 5 } })
    await call('save-shared-skin-classifications', { classifications: { 'fixture.png': { sexiness: 3, englishName: 'Fixture' } } })
    expect(await call('shared-skin-classifications')).toMatchObject({ classifications: { 'fixture.png': { sexiness: 3 } } })
    const saved = await call('save-shared-example-decks', { revision: '', decks: [{ ...deck, name: '共享示例套牌' }] })
    expect(await call('shared-example-decks')).toMatchObject({ draft: { revision: saved.draft.revision,
      decks: [expect.objectContaining({ id: deck.id, name: '共享示例套牌' })] } })
    await call('save-shared-example-decks', { revision: '', decks: [deck] }, origin, 409)
    await call('save-shared-effect-assignments', { changes: { 'classic-01:fixture': 'none' } })
    expect(await call('shared-effect-assignments')).toEqual({ assignments: { 'classic-01:fixture': 'none' } })
    const sourceVersion = '20261213000000'
    await call('native-installer-start', { sourceVersion, archiveOnly: true }, origin, 202)
    await vi.waitFor(async () => expect(await call('native-installer-status')).toMatchObject({ job: { phase: 'ready', result: { image: 'preview-image' } } }))
    await call('native-installer-start', { sourceVersion }, origin, 202)
    await vi.waitFor(async () => expect(await call('native-installer-status')).toMatchObject({ job: { phase: 'ready', result: { installer: 'preview-installer' } } }))
    await call('native-delta-start', { from: '20261212000000', to: sourceVersion }, origin, 202)
    await vi.waitFor(async () => expect(await call('native-delta-status')).toMatchObject({ job: { phase: 'ready', result: { bytes: 42 } } }))
    // Stop at content validation so the test cannot build a real package.
    const queued = join(root, 'pending.json')
    const pending = { id: '550e8400-e29b-41d4-a716-446655440000' }
    await writeFile(queued, JSON.stringify(pending))
    for (const baseline of [undefined, { version: sourceVersion, files: [] }]) {
      expect(await call('build-server-update', { baseline }, origin, 400)).toMatchObject({ error: '请检查示例套牌和牌手皮肤登记。' })
    }
    expect(JSON.parse(await readFile(queued, 'utf8'))).toEqual(pending)
    await writeFile(queued, JSON.stringify({ ...pending, replacement: { ...pending, pid: child.pid } }))
    await call('build-server-update', {}, origin, 409)
    await call('activate-offline-release', pending, origin, 409)
    await writeFile(queued, JSON.stringify(pending))
    await call('activate-offline-release', { id: 'outdated' }, origin, 409)
    await call('activate-offline-release', pending, origin, 400)
    const release = join(root, pending.id)
    await mkdir(join(release, 'client'), { recursive: true })
    await mkdir(join(release, 'server'))
    await writeFile(join(release, 'content.json'), JSON.stringify({ ...pending, version: sourceVersion }))
    await writeFile(join(release, 'client', 'index.html'), 'test')
    await writeFile(join(release, 'server', 'rooms.js'), 'export {}')
    const running = join(root, 'running.json')
    await writeFile(running, JSON.stringify({ time: Date.now(), pid: child.pid }))
    expect(await call('status')).toMatchObject({ canActivateOffline: false })
    await call('activate-offline-release', pending, origin, 409)
    await rm(running)
    expect(await call('status')).toMatchObject({ canActivateOffline: true })
    expect(await call('activate-offline-release', pending)).toEqual(pending)
    expect(JSON.parse(await readFile(join(root, 'active.json'), 'utf8'))).toMatchObject({
      ...pending, activation: 'offline', awaitingStartup: true,
    })
    await expect(readFile(queued)).rejects.toMatchObject({ code: 'ENOENT' })
    await call('activate-offline-release', pending, origin, 409)
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
    if (dirname(resolve(root)) === tmp) await rm(root, { force: true, recursive: true })
  }
}, 25000)
