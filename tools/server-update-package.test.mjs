import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, it } from 'vitest'
import { hydrateUpdateFiles, installUpdateFiles, makeUpdateBaseline, makeUpdatePackage, unpackUpdatePackage, verifyUpdateSource } from './server-update-package.mjs'

const temporary = []
const createRoot = async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-update-'))
  temporary.push(root)
  return root
}
afterEach(async () => {
  for (const root of temporary.splice(0)) await rm(root, { recursive: true, force: true })
})

async function put(root, files) {
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(root, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, text)
  }
}

it('round trips a source and release package without including accounts or host settings', async () => {
  const root = await createRoot()
  const content = { id: randomUUID(), version: '20261203123456' }
  const source = {
    'package.json': '{}', 'package-lock.json': '{}', 'index.html': '<html>', 'vite.config.mjs': '',
    'src/main.tsx': 'new game', 'tools/localOnlinePublisher.mjs': '', 'public/game.ico': 'icon',
    '美术/随从.txt': 'art', '音乐音效/音轨.txt': 'sound',
  }
  await put(root, {
    ...source, 'player-accounts/alice.json': 'private player data', '启动本地测试端.vbs': 'local',
    'online-releases/server-port.json': 'host settings', 'online-releases/plaza-draft.json': '{"layout":{}}',
    'built/content.json': JSON.stringify(content), 'built/client/index.html': 'online', 'built/server/rooms.js': 'server',
  })
  const output = path.join(root, 'test.tsod-update')
  const bytes = await makeUpdatePackage({ root, content, output, release: path.join(root, 'built'), drafts: path.join(root, 'online-releases') })
  expect(bytes).toBeGreaterThan(0)
  const dir = path.join(root, 'stage')
  const manifest = await unpackUpdatePackage(createReadStream(output), dir)
  expect(manifest).toMatchObject(content)
  expect(manifest.files.map(file => file.name)).toContain('drafts/plaza-draft.json')
  expect(manifest.files.map(file => file.name).join(' ')).not.toMatch(/player-accounts|server-port|启动本地测试端/)
  expect(await readFile(path.join(dir, 'source', '美术', '随从.txt'), 'utf8')).toBe('art')
  expect(await readFile(path.join(dir, 'release', 'client', 'index.html'), 'utf8')).toBe('online')
  const target = path.join(root, 'new-vps')
  const drafts = path.join(target, 'online-releases')
  await installUpdateFiles({ root: target, drafts, dir, backup: path.join(root, 'backup'), commit() {} })
  expect(await readFile(path.join(drafts, 'plaza-draft.json'), 'utf8')).toBe('{"layout":{}}')
})

it('carries edited plaza tables and rules in both the incremental draft and release', async () => {
  const root = await createRoot()
  const dev = path.join(root, 'dev')
  const vps = path.join(root, 'vps')
  const paths = directory => ({ root: directory, release: path.join(directory, 'release'), drafts: path.join(directory, 'drafts') })
  const plaza = { walkers: 8, tables: [{ id: 1, x: .45, y: .52, ai: true, team: true, mode: 'arena' }],
    dwell: { min: 5, max: 30 }, queueOrder: ['pack-example'] }
  const previous = { id: randomUUID(), version: '20261203123456', plaza: { walkers: 4, tables: [] } }
  const next = { id: randomUUID(), version: '20261204123456', plaza }
  for (const [directory, content] of [[dev, next], [vps, previous]]) {
    await put(directory, { 'package.json': '{}', 'package-lock.json': '{}', 'index.html': '<html>', 'vite.config.mjs': '',
      'src/main.tsx': 'local', 'tools/localOnlinePublisher.mjs': '', 'release/client/index.html': 'online',
      'public/game.ico': 'icon', '美术/随从.txt': 'art', '音乐音效/音轨.txt': 'sound',
      'release/server/rooms.js': 'server', 'release/content.json': JSON.stringify(content),
      'drafts/plaza-draft.json': JSON.stringify({ layout: content.plaza }) })
  }
  const baseline = await makeUpdateBaseline({ ...paths(vps), content: previous })
  const output = path.join(root, 'plaza.tsod-update')
  await makeUpdatePackage({ ...paths(dev), content: next, baseline, output })
  const dir = path.join(root, 'stage')
  const manifest = await unpackUpdatePackage(createReadStream(output), dir)
  expect(manifest.files.map(item => item.name)).toEqual(expect.arrayContaining(['drafts/plaza-draft.json', 'release/content.json']))
  await hydrateUpdateFiles({ ...paths(vps), manifest, dir, version: previous.version })
  await installUpdateFiles({ ...paths(vps), dir, backup: path.join(root, 'backup'), removed: manifest.removed, commit() {} })
  expect(JSON.parse(await readFile(path.join(vps, 'drafts/plaza-draft.json'), 'utf8')).layout).toEqual(plaza)
  expect(JSON.parse(await readFile(path.join(dir, 'release/content.json'), 'utf8')).plaza).toEqual(plaza)
})

it('rejects invalid manifest paths before writing any package files', async () => {
  const root = await createRoot()
  const manifest = Buffer.from(JSON.stringify({ id: randomUUID(), version: '20261203123456',
    files: [{ name: 'source/src/../package.json', size: 0 }] }))
  const length = Buffer.alloc(4)
  length.writeUInt32BE(manifest.length)
  await put(root, { input: gzipSync(Buffer.concat([Buffer.from('TSODUPDATE1\n'), length, manifest])) })
  const dir = path.join(root, 'stage')
  await expect(unpackUpdatePackage(createReadStream(path.join(root, 'input')), dir)).rejects.toThrow('无效或重复')
  await expect(readFile(path.join(dir, 'source', 'package.json'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('ships new and changed files, removes deleted assets and drafts, and validates the VPS baseline', async () => {
  const parent = await createRoot()
  const root = path.join(parent, 'vps')
  const dev = path.join(parent, 'dev')
  const hostPaths = root => ({ root, release: path.join(root, 'built'), drafts: path.join(root, 'online-releases') })
  const previous = { id: randomUUID(), version: '20261203123456' }
  const content = { id: randomUUID(), version: '20261204123456' }
  const source = {
    'package.json': '{}', 'package-lock.json': '{}', 'index.html': '<html>', 'vite.config.mjs': '',
    'src/main.tsx': 'rule v1', 'tools/localOnlinePublisher.mjs': '', 'public/game.ico': 'icon',
    '美术/随从.txt': 'keep', '音乐音效/音轨.txt': 'sound',
    'built/client/index.html': 'online', 'built/server/rooms.js': 'server v1',
  }
  await put(root, { ...source, 'public/deleted.webp': 'old', 'online-releases/plaza-draft.json': '{}',
    'built/content.json': JSON.stringify(previous), 'player-accounts/alice.json': 'live' })
  await put(dev, { ...source, 'src/main.tsx': 'rule v2', 'public/added.webp': 'new', '启动本地测试端.vbs': 'local',
    'built/content.json': JSON.stringify(content), 'built/server/rooms.js': 'server v2' })
  const baseline = await makeUpdateBaseline({ ...hostPaths(root), content: previous })
  baseline.files.push({ name: 'source/启动本地测试端.vbs', size: 5, sha256: '0'.repeat(64) })
  const output = path.join(parent, 'delta.tsod-update')
  let nextBaseline
  await makeUpdatePackage({ ...hostPaths(dev), content, output, baseline, captureBaseline: value => { nextBaseline = value } })
  await expect(verifyUpdateSource(dev, nextBaseline)).resolves.toBeUndefined()
  await put(dev, { 'src/main.tsx': 'rule v3' })
  await expect(verifyUpdateSource(dev, nextBaseline)).rejects.toThrow('本地源码或素材已变化')
  await put(dev, { 'src/main.tsx': 'rule v2' })
  const dir = path.join(parent, 'stage')
  const manifest = await unpackUpdatePackage(createReadStream(output), dir)
  expect(manifest.baseVersion).toBe(previous.version)
  expect(JSON.stringify(manifest)).not.toContain('启动本地测试端.vbs')
  expect(manifest.files.map(file => file.name)).toEqual(expect.arrayContaining(['source/src/main.tsx', 'source/public/added.webp', 'release/server/rooms.js']))
  expect(manifest.files.map(file => file.name)).not.toContain('source/美术/随从.txt')
  expect(manifest.removed).toEqual(expect.arrayContaining(['source/public/deleted.webp', 'drafts/plaza-draft.json']))
  const hydrate = { ...hostPaths(root), manifest, dir, version: previous.version }
  await expect(hydrateUpdateFiles({ ...hydrate, version: content.version })).rejects.toThrow('需要联机版本')
  await put(root, { 'public/untracked.webp': 'unexpected' })
  await expect(hydrateUpdateFiles(hydrate)).rejects.toThrow('新增了文件')
  await rm(path.join(root, 'public', 'untracked.webp'))
  await put(root, { '美术/随从.txt': 'oops' })
  await expect(hydrateUpdateFiles({ ...hydrate, dir: path.join(parent, 'bad-base') })).rejects.toThrow('基准文件已变化')
  await put(root, { '美术/随从.txt': 'keep' })
  await hydrateUpdateFiles(hydrate)
  await expect(readFile(path.join(dir, 'source/音乐音效/音轨.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(path.join(dir, 'source/public/game.ico'), 'utf8')).toBe('icon')
  expect(await readFile(path.join(dir, 'release/server/rooms.js'), 'utf8')).toBe('server v2')
  await installUpdateFiles({ ...hostPaths(root), dir, backup: path.join(parent, 'backup'), removed: manifest.removed, commit() {} })
  expect(await readFile(path.join(root, 'src/main.tsx'), 'utf8')).toBe('rule v2')
  expect(await readFile(path.join(root, '美术/随从.txt'), 'utf8')).toBe('keep')
  expect(await readFile(path.join(root, '音乐音效/音轨.txt'), 'utf8')).toBe('sound')
  await expect(readFile(path.join(parent, 'backup/source/音乐音效/音轨.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(path.join(root, 'public/added.webp'), 'utf8')).toBe('new')
  await expect(readFile(path.join(root, 'public/deleted.webp'))).rejects.toMatchObject({ code: 'ENOENT' })
  await expect(readFile(path.join(root, 'online-releases/plaza-draft.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await readFile(path.join(root, 'player-accounts/alice.json'), 'utf8')).toBe('live')
  const installedBaseline = await makeUpdateBaseline({ ...hostPaths(root), release: path.join(dir, 'release'), content })
  expect(nextBaseline).toMatchObject({ version: content.version })
  const byName = (left, right) => left.name.localeCompare(right.name)
  expect(nextBaseline.files.sort(byName)).toEqual(installedBaseline.files.sort(byName))

  const third = { id: randomUUID(), version: '20261205123456' }
  await put(dev, { 'built/content.json': JSON.stringify(third), 'src/main.tsx': 'rule v3' })
  const subsequent = path.join(parent, 'next-delta.tsod-update')
  await makeUpdatePackage({ ...hostPaths(dev), content: third, output: subsequent, baseline: nextBaseline })
  const nextDir = path.join(parent, 'next-stage')
  const nextManifest = await unpackUpdatePackage(createReadStream(subsequent), nextDir)
  expect(nextManifest.baseVersion).toBe(content.version)
  const nextInstall = { ...hostPaths(root), release: path.join(dir, 'release'), manifest: nextManifest, dir: nextDir }
  await expect(hydrateUpdateFiles({ ...nextInstall, version: previous.version })).rejects.toThrow('需要联机版本')
  await hydrateUpdateFiles({ ...nextInstall, version: content.version })
  expect(await readFile(path.join(nextDir, 'source/src/main.tsx'), 'utf8')).toBe('rule v3')
})

it('restores previous source and drafts if publishing the installed release fails', async () => {
  const parent = await createRoot()
  const root = path.join(parent, 'target')
  const dir = path.join(parent, 'stage')
  await put(root, { 'src/main.tsx': 'old', 'online-releases/plaza-draft.json': 'old draft', 'player-accounts/alice.json': 'live' })
  await put(dir, { 'source/src/main.tsx': 'new', 'drafts/plaza-draft.json': 'new draft' })
  const request = { root, dir, drafts: path.join(root, 'online-releases'), backup: path.join(parent, 'backup') }
  await expect(installUpdateFiles({ ...request, commit: () => { throw Error('cannot queue release') } })).rejects.toThrow('cannot queue release')
  expect(await readFile(path.join(root, 'src', 'main.tsx'), 'utf8')).toBe('old')
  expect(await readFile(path.join(root, 'online-releases', 'plaza-draft.json'), 'utf8')).toBe('old draft')
  expect(await readFile(path.join(root, 'player-accounts', 'alice.json'), 'utf8')).toBe('live')
})
