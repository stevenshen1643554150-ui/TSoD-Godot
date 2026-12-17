import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createNativeUpdater, installedNativeUpdater } from '../native-client/clientUpdater.mjs'
import { buildNativeDelta, nativeExecutableName, readNativePointer, readNativeUpdateManifest } from './native-client-delta.mjs'
import { serveNativeUpdate } from './native-update-downloads.mjs'

const from = '20261212010000'
const to = '20261213010000'
const newer = '20261214010000'
const pair = from + '-' + to
const keys = generateKeyPairSync('ed25519')
const temporary = []
const servers = []

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
  for (const directory of temporary.splice(0)) await rm(directory, { recursive: true, force: true })
})

async function put(root, files) {
  for (const [file, contents] of Object.entries(files)) {
    const target = join(root, file)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, contents)
  }
}

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'tsod-native-patch-')))
  temporary.push(root)
  const oldDir = join(root, 'installed', 'versions', from)
  const newDir = join(root, 'new-image')
  const served = join(root, 'downloads')
  const installed = join(root, 'installed')
  const oldExecutable = randomBytes(2 * 1024 * 1024)
  const newExecutable = Buffer.concat([Buffer.from('updated header'), oldExecutable])
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' })
  await put(oldDir, {
    [nativeExecutableName]: oldExecutable, 'tsod-rules/node.exe': Buffer.from('unchanged runtime'),
    'tsod-rules/training.mjs': 'old engine', 'deprecated.dat': 'old asset',
    'tsod-rules/native-update.json': JSON.stringify({ target: 'native-online-windows-x64', version: from, publicKey }),
  })
  await put(installed, { 'current-version.txt': from, 'player-settings.txt': 'preserve' })
  await put(newDir, {
    [nativeExecutableName]: newExecutable, 'tsod-rules/node.exe': Buffer.from('unchanged runtime'),
    'tsod-rules/training.mjs': 'new engine', 'new.dat': 'new asset',
    'tsod-rules/native-update.json': JSON.stringify({ target: 'native-online-windows-x64', version: to, publicKey }),
  })
  const result = await buildNativeDelta({ oldDir, newDir, from, to, destination: served, privateKey: keys.privateKey })
  const start = async (version = to) => {
    const server = createServer(async (req, res) => {
      if (!await serveNativeUpdate(req, res, new URL(req.url, 'http://localhost'), served, version)) res.writeHead(404).end()
    })
    servers.push(server)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return 'http://127.0.0.1:' + server.address().port
  }
  return { root, oldDir, newDir, served, installed, newExecutable, oldExecutable, result, publicKey, start }
}

it('serves a signed byte delta, rebuilds the installed game without replacing the running files, and restarts the matching version', async () => {
  const f = await fixture()
  expect(f.result.bytes).toBeLessThan(f.result.imageBytes * 0.60)
  const url = await f.start()
  const restart = vi.fn()
  const updater = await installedNativeUpdater(join(f.oldDir, 'tsod-rules'), { restart })
  expect(await updater.check(url)).toMatchObject({ phase: 'available', version: from, target: to })
  expect(updater.start().phase).toBe('downloading')
  await vi.waitFor(() => expect(updater.status()).toMatchObject({ phase: 'ready', target: to }), { timeout: 8000 })
  expect(await readNativePointer(f.installed)).toBe(to)
  const newSlot = join(f.installed, 'versions', to)
  expect(createHash('sha256').update(await readFile(join(newSlot, nativeExecutableName))).digest('hex'))
    .toBe(createHash('sha256').update(f.newExecutable).digest('hex'))
  expect(await readFile(join(newSlot, 'new.dat'), 'utf8')).toBe('new asset')
  expect(await readFile(join(f.oldDir, 'deprecated.dat'), 'utf8')).toBe('old asset')
  await expect(readFile(join(newSlot, 'deprecated.dat'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(join(f.installed, 'player-settings.txt'), 'utf8')).toBe('preserve')
  expect(await updater.relaunch()).toMatchObject({ restart: true })
  expect(restart).toHaveBeenCalledWith(join(newSlot, nativeExecutableName))
  await expect(installedNativeUpdater(join(newSlot, 'tsod-rules'))).resolves.toBeDefined()
  expect((await readdir(join(f.installed, 'versions'))).sort()).toEqual([from, to])
})

it('does not switch versions when the download is interrupted or corrupted and supports retry', async () => {
  const f = await fixture()
  const url = await f.start()
  let fault = 'offline'
  const updater = createNativeUpdater({ root: f.installed, version: from, publicKey: f.publicKey,
    request: async (target, options) => {
      const request = await fetch(target, options)
      if (!target.endsWith('/payload.bin') || !fault) return request
      const bytes = Buffer.from(await request.arrayBuffer())
      if (fault === 'offline') return new Response(bytes.subarray(0, -1))
      bytes[0] ^= 0xff
      return new Response(bytes)
    },
  })
  expect((await updater.check(url)).phase).toBe('available')
  updater.start()
  await vi.waitFor(() => expect(updater.status()).toMatchObject({ phase: 'error', retry: true }))
  expect(await readNativePointer(f.installed)).toBe(from)
  fault = 'corrupt'
  updater.start()
  await vi.waitFor(() => expect(updater.status()).toMatchObject({ phase: 'error', retry: true }))
  expect(await readNativePointer(f.installed)).toBe(from)
  fault = ''
  updater.start()
  await vi.waitFor(() => expect(updater.status().phase).toBe('ready'), { timeout: 8000 })
  expect(await readNativePointer(f.installed)).toBe(to)
})

it('rejects a damaged old installation without affecting the active version', async () => {
  const f = await fixture()
  const updater = createNativeUpdater({ root: f.installed, version: from, publicKey: f.publicKey })
  await writeFile(join(f.oldDir, 'tsod-rules/node.exe'), 'wrong old runtime')
  expect((await updater.check(await f.start())).phase).toBe('available')
  updater.start()
  await vi.waitFor(() => expect(updater.status()).toMatchObject({ phase: 'error' }), { timeout: 8000 })
  expect(await readNativePointer(f.installed)).toBe(from)
  expect((await readdir(join(f.installed, 'versions'))).sort()).toEqual([from])
})

it('rejects invalid signatures and signed paths outside the installation and only serves the active release', async () => {
  const f = await fixture()
  const url = await f.start()
  const envelope = JSON.parse(await readFile(join(f.result.directory, 'manifest.json'), 'utf8'))
  const unsigned = JSON.parse(Buffer.from(envelope.data, 'base64').toString('utf8'))
  unsigned.files[0].name = '../outside.exe'
  const data = Buffer.from(JSON.stringify(unsigned))
  expect(() => readNativeUpdateManifest({ ...envelope, data: data.toString('base64') }, keys.publicKey)).toThrow('签名验证失败')
  const signed = { data: data.toString('base64'), signature: sign(null, data, keys.privateKey).toString('base64') }
  expect(() => readNativeUpdateManifest(signed, keys.publicKey)).toThrow('文件记录无效')
  expect((await fetch(url + '/api/native-client-update?from=' + to)).status).toBe(204)
  expect((await fetch(url + '/api/native-client-update?from=' + newer)).status).toBe(404)
  expect((await fetch(url + '/native-client-updates/' + pair + '/manifest.json')).status).toBe(404)
  const other = await f.start(newer)
  expect((await fetch(other + '/native-client-updates/' + pair + '/payload.bin')).status).toBe(404)
})
