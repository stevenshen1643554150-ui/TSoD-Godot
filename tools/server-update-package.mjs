import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, lstat, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { validRelease } from './online-release-state.mjs'

const signature = Buffer.from('TSODUPDATE1\n')
export const maxUpdateBytes = 32 * 1024 ** 3
const maxManifestBytes = 16 * 1024 ** 2
const digestPattern = /^[a-f0-9]{64}$/
const sourceFolders = ['src', 'tools', 'public', '美术', '音乐音效']
// Older servers validate root filenames before they can install a new updater.
const localLauncher = '启动本地测试端.vbs'
const serverFiles = ['index.html', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.mjs', 'art-crops.local.json',
  'start.bat', 'start-online.bat', 'start-cloudflare.bat', 'build-player-client.bat', '启动次元召唤.vbs', '一键清理垃圾.bat']
const sourceFiles = [...serverFiles, localLauncher]
export const updateDraftFiles = ['challenge-drafts.json', 'plaza-draft.json', 'card-text-draft.json', 'skin-registration-draft.json']
const requiredFiles = ['source/package.json', 'source/package-lock.json', 'source/index.html', 'source/vite.config.mjs',
  'source/src/main.tsx', 'source/tools/localOnlinePublisher.mjs', 'release/content.json', 'release/client/index.html', 'release/server/rooms.js']

function safePath(file) {
  const [scope, root, ...rest] = file.split('/')
  const nested = rest.length > 0
  const allowed = scope === 'source' ? (nested ? sourceFolders : sourceFiles).includes(root)
    : scope === 'release' ? (nested ? ['client', 'server'].includes(root) : root === 'content.json')
    : scope === 'drafts' && updateDraftFiles.includes(root) && !nested
  return allowed && file.split('/').every(part => part && !part.startsWith('.') && !/[<>:"\\|?*\p{Cc}]/u.test(part) &&
    !/[. ]$/.test(part) && !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part))
}

function validateManifest(manifest) {
  if (!validRelease(manifest?.id) || typeof manifest.version !== 'string' || !/^\d{14}$/.test(manifest.version) ||
      !Array.isArray(manifest.files) || manifest.files.length > 100_000) throw Error('更新包格式无效。')
  const incremental = manifest.baseVersion !== undefined
  const reuse = manifest.reuse ?? []
  const removed = manifest.removed ?? []
  if (incremental ? typeof manifest.baseVersion !== 'string' || !/^\d{14}$/.test(manifest.baseVersion) || !Array.isArray(manifest.reuse) || !Array.isArray(manifest.removed)
    : manifest.reuse !== undefined || manifest.removed !== undefined) throw Error('增量更新包的基准版本无效。')
  if (manifest.files.length + reuse.length + removed.length > 100_000 ||
      reuse.some(file => typeof file?.sha256 !== 'string' || !digestPattern.test(file.sha256))) throw Error('增量更新包的文件清单无效。')
  const finalFiles = [...manifest.files, ...reuse]
  const names = new Set()
  const paths = new Set()
  let total = 0
  for (const file of finalFiles) {
    if (typeof file?.name !== 'string' || !safePath(file.name) || !Number.isSafeInteger(file.size) || file.size < 0 ||
        names.has(file.name.normalize('NFC').toLowerCase())) throw Error('更新包包含无效或重复的文件路径。' +
          (typeof file?.name === 'string' ? file.name.slice(0, 256) : ''))
    names.add(file.name.normalize('NFC').toLowerCase())
    paths.add(file.name)
    total += file.size
    if (total > maxUpdateBytes) throw Error('更新包解压后超过大小上限。')
  }
  const removedNames = new Set()
  for (const name of removed) {
    if (typeof name !== 'string' || !safePath(name)) throw Error('增量更新包的删除路径无效。')
    const key = name.normalize('NFC').toLowerCase()
    if (names.has(key) || removedNames.has(key)) throw Error('增量更新包的删除路径冲突。')
    removedNames.add(key)
  }
  for (const name of names) {
    for (let parent = path.posix.dirname(name); parent !== '.'; parent = path.posix.dirname(parent)) {
      if (names.has(parent)) throw Error('更新包包含冲突的文件路径。')
    }
  }
  if (!requiredFiles.every(file => paths.has(file)) ||
      !sourceFolders.every(dir => finalFiles.some(file => file.name.startsWith('source/' + dir + '/'))))
    throw Error('更新包缺少游戏或测试端文件。')
  return manifest
}

async function collect(root, name, files, optional = false, include) {
  if (include && !include(name)) return
  const info = await lstat(root).catch(error => {
    if (optional && error.code === 'ENOENT') return undefined
    throw error
  })
  if (!info) return
  if (info.isDirectory()) {
    for (const entry of (await readdir(root)).sort()) {
      if (!entry.startsWith('.') && entry !== 'node_modules') await collect(path.join(root, entry), name + '/' + entry, files, false, include)
    }
  } else if (info.isFile()) files.push({ name, size: info.size, source: root })
  else throw Error('更新包素材必须是普通文件：' + name)
}

export async function snapshotUpdateInputs(root, drafts, dir, include) {
  const entries = []
  for (const name of [...sourceFolders, ...sourceFiles]) await collect(path.join(root, name), 'source/' + name, entries, true, include)
  if (drafts) for (const name of updateDraftFiles) await collect(path.join(drafts, name), 'drafts/' + name, entries, true)
  for (const entry of entries) {
    if (!safePath(entry.name)) throw Error('更新包文件路径无法使用：' + entry.name)
    const target = path.join(dir, entry.name)
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(entry.source, target)
  }
}

async function updateEntries(root, release, drafts) {
  const entries = []
  for (const name of [...sourceFolders, ...serverFiles]) await collect(path.join(root, name), 'source/' + name, entries, true)
  for (const name of ['client', 'server', 'content.json']) await collect(path.join(release, name), 'release/' + name, entries)
  for (const name of updateDraftFiles) await collect(path.join(drafts, name), 'drafts/' + name, entries, true)
  return entries
}

async function fileHash(file) {
  const checksum = createHash('sha256')
  for await (const chunk of createReadStream(file)) checksum.update(chunk)
  return checksum.digest('hex')
}

export async function makeUpdateBaseline({ root, release, drafts, content }) {
  const entries = await updateEntries(root, release, drafts)
  const files = []
  for (const { name, size, source } of entries) files.push({ name, size, sha256: await fileHash(source) })
  return { version: content.version, files }
}

export async function verifyUpdateSource(root, baseline) {
  const expected = new Map(normalizeUpdateBaseline(baseline).files
    .filter(file => file.name.startsWith('source/')).map(file => [file.name, file]))
  const actual = []
  for (const name of [...sourceFolders, ...serverFiles]) await collect(path.join(root, name), 'source/' + name, actual, true)
  if (actual.length !== expected.size) throw Error('本地源码或素材清单已变化，请重新制作更新包。')
  for (const file of actual) {
    const recorded = expected.get(file.name)
    if (recorded?.size !== file.size || recorded.sha256 !== await fileHash(file.source))
      throw Error('本地源码或素材已变化，请重新制作更新包：' + file.name)
  }
}

export function normalizeUpdateBaseline(baseline) {
  if (typeof baseline?.version !== 'string' || !/^\d{14}$/.test(baseline.version) ||
      !Array.isArray(baseline.files) || baseline.files.length > 100_000)
    throw Error('请选择从 VPS 导出的更新基准清单。')
  const names = new Set()
  const files = baseline.files.map(file => {
    if (typeof file?.name !== 'string' || !safePath(file.name) || !Number.isSafeInteger(file.size) || file.size < 0 ||
        typeof file.sha256 !== 'string' || !digestPattern.test(file.sha256))
      throw Error('请选择从 VPS 导出的更新基准清单。')
    const key = file.name.normalize('NFC').toLowerCase()
    if (names.has(key)) throw Error('更新基准清单含重复文件。')
    names.add(key)
    return { name: file.name, size: file.size, sha256: file.sha256 }
  })
  // Never emit a deletion for the local launcher from an older baseline.
  return { version: baseline.version, files: files.filter(file => file.name !== 'source/' + localLauncher) }
}

export async function makeUpdatePackage({ root, release, drafts, content, output, baseline, captureBaseline }) {
  let entries = await updateEntries(root, release, drafts)
  let delta = {}
  if (baseline !== undefined) {
    const { version, files } = normalizeUpdateBaseline(baseline)
    const byName = new Map(files.map(file => [file.name, file]))
    const names = new Set(entries.map(file => file.name.normalize('NFC').toLowerCase()))
    const reuse = []
    const changed = []
    for (const entry of entries) {
      const previous = byName.get(entry.name)
      if (previous?.size === entry.size && await fileHash(entry.source) === previous.sha256) {
        reuse.push({ name: entry.name, size: entry.size, sha256: previous.sha256 })
      }
      else changed.push(entry)
    }
    entries = changed
    delta = { baseVersion: version, reuse,
      removed: files.filter(file => !names.has(file.name.normalize('NFC').toLowerCase())).map(file => file.name) }
  }
  const manifest = validateManifest({ id: content.id, version: content.version, files: entries.map(({ name, size }) => ({ name, size })), ...delta })
  const header = Buffer.from(JSON.stringify(manifest))
  if (header.length > maxManifestBytes) throw Error('更新包文件清单过大。')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  const targetFiles = captureBaseline ? [...(manifest.reuse ?? [])] : undefined
  async function* emit() {
    yield signature
    yield length
    yield header
    for (const { source, size, name } of entries) {
      const checksum = createHash('sha256')
      let written = 0
      for await (const chunk of createReadStream(source)) {
        written += chunk.length
        if (written > size) throw Error('打包期间文件发生变化：' + name)
        checksum.update(chunk)
        yield chunk
      }
      if (written !== size) throw Error('打包期间文件发生变化：' + name)
      const digest = checksum.digest()
      targetFiles?.push({ name, size, sha256: digest.toString('hex') })
      yield digest
    }
  }
  await mkdir(path.dirname(output), { recursive: true })
  const partial = output + '.' + randomUUID() + '.partial'
  try {
    await pipeline(Readable.from(emit()), createGzip({ level: 1 }), createWriteStream(partial, { flags: 'wx' }))
    await rename(partial, output)
    if (targetFiles) captureBaseline({ version: manifest.version, files: targetFiles })
    return (await stat(output)).size
  } finally { await rm(partial, { force: true }) }
}

export async function unpackUpdatePackage(input, dir) {
  const stream = createGunzip()
  const decompress = pipeline(input, stream)
  // The iterator also receives pipeline errors. Attach a handler immediately.
  void decompress.catch(() => {})
  const chunks = stream[Symbol.asyncIterator]()
  let buffer = Buffer.alloc(0)
  async function read(size) {
    while (!buffer.length) {
      const next = await chunks.next()
      if (next.done) throw Error('更新包意外结束。')
      buffer = next.value
    }
    const bytes = buffer.subarray(0, size)
    buffer = buffer.subarray(bytes.length)
    return bytes
  }
  async function fixed(size) {
    const value = Buffer.alloc(size)
    for (let offset = 0; offset < size;) {
      const chunk = await read(size - offset)
      chunk.copy(value, offset)
      offset += chunk.length
    }
    return value
  }
  try {
    if (!(await fixed(signature.length)).equals(signature)) throw Error('请选择次元召唤服务器更新包。')
    const size = (await fixed(4)).readUInt32BE()
    if (!size || size > maxManifestBytes) throw Error('更新包文件清单无效。')
    const manifest = validateManifest(JSON.parse((await fixed(size)).toString()))
    for (const file of manifest.files) {
      const target = path.join(dir, file.name)
      const checksum = createHash('sha256')
      await mkdir(path.dirname(target), { recursive: true })
      const handle = await open(target, 'wx')
      try {
        for (let remaining = file.size; remaining > 0;) {
          const bytes = await read(remaining)
          for (let offset = 0; offset < bytes.length;) {
            const { bytesWritten } = await handle.write(bytes, offset, bytes.length - offset)
            if (!bytesWritten) throw Error('无法写入更新包文件。')
            offset += bytesWritten
          }
          checksum.update(bytes)
          remaining -= bytes.length
        }
      } finally { await handle.close() }
      if (!checksum.digest().equals(await fixed(32))) throw Error('更新包文件校验失败：' + file.name)
    }
    if (buffer.length || !(await chunks.next()).done) throw Error('更新包末尾包含额外数据。')
    await decompress
    return manifest
  } finally {
    stream.destroy()
    await decompress.catch(() => {})
  }
}

async function exists(file) {
  return lstat(file).then(() => true, error => {
    if (error.code === 'ENOENT') return false
    throw error
  })
}

export async function hydrateUpdateFiles({ manifest, root, release, drafts, dir, version }) {
  if (!manifest.baseVersion) return
  if (version !== manifest.baseVersion) throw Error('增量更新包需要联机版本 ' + manifest.baseVersion + '，请重新导出基准清单。')
  const normalize = name => name.normalize('NFC').toLowerCase()
  const known = new Set([...manifest.files.map(file => file.name), ...manifest.reuse.map(file => file.name), ...manifest.removed].map(normalize))
  for (const { name } of await updateEntries(root, release, drafts)) {
    if (!known.has(normalize(name))) throw Error('VPS 上新增了文件，请重新导出基准：' + name)
  }
  // installUpdateFiles replaces entire source directories. Verify unchanged
  // trees in place so open media files never have to be moved on Windows.
  const changedRoots = new Set([...manifest.files.map(file => file.name), ...manifest.removed]
    .filter(name => name.startsWith('source/')).map(name => name.split('/')[1]))
  const bases = { source: root, release, drafts }
  for (const { name, size, sha256 } of manifest.reuse) {
    const split = name.indexOf('/')
    const old = path.join(bases[name.slice(0, split)], name.slice(split + 1))
    const previous = await lstat(old).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (!previous?.isFile() || previous.size !== size) throw Error('VPS 缺少增量包需要的基准文件：' + name)
    const [scope, folder] = name.split('/')
    if (scope === 'source' && sourceFolders.includes(folder) && !changedRoots.has(folder)) {
      if (await fileHash(old) !== sha256) throw Error('VPS 上的基准文件已变化，请重新导出基准：' + name)
      continue
    }
    const target = path.join(dir, name)
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(old, target)
    if (await fileHash(target) !== sha256) throw Error('VPS 上的基准文件已变化，请重新导出基准：' + name)
  }
}

export async function installUpdateFiles({ root, drafts, dir, backup, dependencyUpdate, removed = [], commit }) {
  const moves = []
  const replace = async (target, staged, previous, remove) => {
    const hasStaged = await exists(staged)
    if (!hasStaged && !remove) return
    await mkdir(path.dirname(target), { recursive: true })
    const hadPrevious = await exists(target)
    if (hadPrevious) {
      await mkdir(path.dirname(previous), { recursive: true })
      await rename(target, previous)
    }
    const move = { target, previous: hadPrevious && previous, installed: false }
    moves.push(move)
    if (hasStaged) {
      await rename(staged, target)
      move.installed = true
    }
  }
  try {
    for (const name of [...sourceFolders, ...sourceFiles, ...(dependencyUpdate ? ['node_modules'] : [])])
      await replace(path.join(root, name), path.join(dir, 'source', name), path.join(backup, 'source', name), removed.includes('source/' + name))
    for (const name of updateDraftFiles)
      await replace(path.join(drafts, name), path.join(dir, 'drafts', name), path.join(backup, 'drafts', name), removed.includes('drafts/' + name))
    await commit()
  } catch (error) {
    const failures = []
    for (const move of moves.reverse()) {
      try {
        if (move.installed) await rename(move.target, path.join(dir, randomUUID()))
        if (move.previous) await rename(move.previous, move.target)
      } catch (failure) { failures.push(failure.message) }
    }
    if (failures.length) throw Error(error.message + '\n无法恢复部分文件，备份目录：' + backup + '\n' + failures.join('\n'))
    throw error
  }
}
