import { createHash, randomUUID, sign, verify } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const nativeUpdateVersion = value => typeof value === 'string' && /^\d{14}$/.test(value)
export const nativeExecutableName = '次元召唤.exe'
export const nativeUpdateManifestLimit = 24 * 1024 ** 2
const maxPayload = 8 * 1024 ** 3
const hashPattern = /^[a-f0-9]{64}$/
const chunkMin = 32 * 1024
const chunkMax = 256 * 1024
const gear = Uint32Array.from({ length: 256 }, (_, index) => {
  let state = Math.imul(index + 1, 0x9e3779b1)
  state = Math.imul(state ^ state >>> 16, 0x85ebca6b)
  state = Math.imul(state ^ state >>> 13, 0xc2b2ae35)
  return state ^ state >>> 16
})
const hash = data => createHash('sha256').update(data).digest('hex')
const fail = message => { throw Error(message) }

export function nativeUpdatePair(from, to) {
  if (!nativeUpdateVersion(from) || !nativeUpdateVersion(to) || to <= from) fail('原生增量包的目标版本必须晚于旧版本。')
  return from + '-' + to
}

function safeName(name) {
  return typeof name === 'string' && name.length <= 512 && name.split('/').every(part =>
    !!part && !part.startsWith('.') && !/[<>:"\\|?*\p{Cc}]/u.test(part) && !/[. ]$/.test(part) &&
    !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part))
}

async function* chunks(file) {
  let rolling = 0
  let length = 0
  let offset = 0
  let pending = []
  for await (const input of createReadStream(file, { highWaterMark: 1024 * 1024 })) {
    let start = 0
    for (let index = 0; index < input.length; index++) {
      rolling = (rolling << 1) + gear[input[index]] | 0
      length++
      if (length < chunkMin || length < chunkMax && (rolling & 0x1ffff) !== 0) continue
      const tail = input.subarray(start, index + 1)
      const data = pending.length ? Buffer.concat([...pending, tail], length) : tail
      yield { data, offset }
      offset += length
      start = index + 1
      rolling = 0
      length = 0
      pending = []
    }
    if (start < input.length) pending.push(input.subarray(start))
  }
  if (length > 0) yield { data: Buffer.concat(pending, length), offset }
}

export async function inspectNativeImage(root, prefix = '') {
  const dir = prefix ? path.join(root, prefix) : root
  const info = await lstat(dir)
  if (!info.isDirectory() || info.isSymbolicLink()) fail('原生发行目录无效。')
  const entries = []
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const name = prefix ? prefix + '/' + entry.name : entry.name
    if (!safeName(name)) fail('原生发行文件路径无效。')
    if (entry.isDirectory()) entries.push(...await inspectNativeImage(root, name))
    else if (entry.isFile() && !entry.isSymbolicLink()) entries.push(name)
    else fail('原生发行目录只能包含普通文件。')
  }
  return entries
}

function diagnostic(manifest) {
  nativeUpdatePair(manifest?.base, manifest?.version)
  if (manifest.schema !== 1 || manifest.target !== 'native-online-windows-x64' ||
      typeof manifest.payloadHash !== 'string' || !hashPattern.test(manifest.payloadHash) ||
      !Number.isSafeInteger(manifest.payloadBytes) || manifest.payloadBytes < 0 || manifest.payloadBytes > maxPayload ||
      !Array.isArray(manifest.files) || manifest.files.length > 20000)
    fail('原生增量包清单无效。')
  const paths = new Set()
  let nextPayload = 0
  let total = 0
  for (const file of manifest.files) {
    if (!safeName(file?.name) || !Number.isSafeInteger(file.size) || file.size < 0 ||
        typeof file.sha256 !== 'string' || !hashPattern.test(file.sha256) || !Array.isArray(file.parts))
      fail('原生增量包文件记录无效。')
    const key = file.name.normalize('NFC').toLowerCase()
    if (paths.has(key)) fail('原生增量包文件路径重复。')
    paths.add(key)
    let size = 0
    for (const part of file.parts) {
      if (!Number.isSafeInteger(part?.offset) || part.offset < 0 || !Number.isSafeInteger(part.size) || part.size <= 0 ||
          part.size > chunkMax || !['old', 'patch'].includes(part.source))
        fail('原生增量包数据块无效。')
      if (part.source === 'patch') {
        if (part.offset !== nextPayload) fail('原生增量包数据块位置无效。')
        nextPayload += part.size
      }
      size += part.size
    }
    if (size !== file.size) fail('原生增量包文件大小无效。')
    total += size
  }
  for (const name of paths) {
    for (let parent = path.posix.dirname(name); parent !== '.'; parent = path.posix.dirname(parent)) {
      if (paths.has(parent)) fail('原生增量包文件路径冲突。')
    }
  }
  if (total > maxPayload || nextPayload !== manifest.payloadBytes || !paths.has(nativeExecutableName) ||
      !paths.has('tsod-rules/training.mjs') || !paths.has('tsod-rules/node.exe'))
    fail('原生增量包缺少游戏文件，或数据大小不符。')
  return manifest
}

export function readNativeUpdateManifest(envelope, publicKey) {
  if (typeof envelope?.data !== 'string' || typeof envelope.signature !== 'string' ||
      envelope.data.length > nativeUpdateManifestLimit || envelope.signature.length > 96)
    fail('原生增量包签名格式无效。')
  const data = Buffer.from(envelope.data, 'base64')
  if (!verify(null, data, publicKey, Buffer.from(envelope.signature, 'base64'))) fail('原生增量包签名验证失败。')
  return diagnostic(JSON.parse(data.toString('utf8')))
}

export async function buildNativeDelta({ oldDir, newDir, from, to, destination, privateKey }) {
  const pair = nativeUpdatePair(from, to)
  const current = new Set(await inspectNativeImage(oldDir))
  const target = await inspectNativeImage(newDir)
  await mkdir(destination, { recursive: true })
  const stage = path.join(destination, '.build-' + randomUUID())
  await mkdir(stage)
  try {
    const file = await open(path.join(stage, 'payload.bin'), 'wx')
    const payloadHash = createHash('sha256')
    let payloadBytes = 0
    const files = []
    try {
      for (const name of target) {
        const oldChunks = new Map()
        if (current.has(name)) {
          for await (const { data, offset } of chunks(path.join(oldDir, name))) oldChunks.set(hash(data), offset)
        }
        const parts = []
        const digest = createHash('sha256')
        let size = 0
        for await (const { data } of chunks(path.join(newDir, name))) {
          const offset = oldChunks.get(hash(data))
          digest.update(data)
          size += data.length
          if (offset !== undefined) parts.push({ source: 'old', offset, size: data.length })
          else {
            parts.push({ source: 'patch', offset: payloadBytes, size: data.length })
            payloadBytes += data.length
            if (payloadBytes > maxPayload) fail('原生增量包超过大小上限。')
            payloadHash.update(data)
            await file.writeFile(data)
          }
        }
        files.push({ name, size, parts, sha256: digest.digest('hex') })
      }
      await file.sync()
    } finally { await file.close() }
    const manifest = diagnostic({ schema: 1, target: 'native-online-windows-x64', base: from, version: to,
      files, payloadHash: payloadHash.digest('hex'), payloadBytes })
    const content = Buffer.from(JSON.stringify(manifest))
    const envelope = JSON.stringify({ data: content.toString('base64'), signature: sign(null, content, privateKey).toString('base64') })
    if (Buffer.byteLength(envelope) > nativeUpdateManifestLimit) fail('原生增量包清单超过大小上限。')
    await writeFile(path.join(stage, 'manifest.json'), envelope, { flag: 'wx' })
    const directory = path.join(destination, pair)
    try { await rename(stage, directory) }
    catch (error) {
      if (['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code) &&
          (await stat(directory).catch(() => undefined))?.isDirectory())
        fail('这个旧版到新版的原生增量包已存在：' + directory)
      throw error
    }
    return { directory, from, to, bytes: payloadBytes + Buffer.byteLength(envelope), imageBytes: files.reduce((total, entry) => total + entry.size, 0) }
  } finally { await rm(stage, { recursive: true, force: true }) }
}

export async function verifyNativePayload(file, manifest) {
  const digest = createHash('sha256')
  let bytes = 0
  for await (const buffer of createReadStream(file)) {
    bytes += buffer.length
    if (bytes > manifest.payloadBytes) fail('原生增量包数据超出已签名大小。')
    digest.update(buffer)
  }
  if (bytes !== manifest.payloadBytes || digest.digest('hex') !== manifest.payloadHash) fail('原生增量包数据校验失败。')
}

async function readExactly(file, buffer, offset) {
  let cursor = 0
  while (cursor < buffer.length) {
    const { bytesRead } = await file.read(buffer, cursor, buffer.length - cursor, offset + cursor)
    if (bytesRead === 0) fail('已安装的旧版本文件缺失或不完整。')
    cursor += bytesRead
  }
}

async function openNativeSource(root, name) {
  let entry = root
  for (const component of name.split('/')) {
    entry = path.join(entry, component)
    if ((await lstat(entry)).isSymbolicLink()) fail('原生版本目录中存在外部链接。')
  }
  return open(entry, 'r')
}

export async function restoreNativeImage({ baseDir, stageDir, payloadFile, manifest, onFile = () => {} }) {
  diagnostic(manifest)
  await verifyNativePayload(payloadFile, manifest)
  const patch = await open(payloadFile, 'r')
  try {
    for (const record of manifest.files) {
      const destination = path.join(stageDir, record.name)
      await mkdir(path.dirname(destination), { recursive: true })
      const output = await open(destination, 'wx')
      let base
      try {
        const digest = createHash('sha256')
        for (const part of record.parts) {
          if (part.source === 'old' && !base) base = await openNativeSource(baseDir, record.name)
          const buffer = Buffer.allocUnsafe(part.size)
          await readExactly(part.source === 'old' ? base : patch, buffer, part.offset)
          await output.writeFile(buffer)
          digest.update(buffer)
        }
        if (digest.digest('hex') !== record.sha256) fail('原生文件校验失败，请检查已安装版本：' + record.name)
        await output.sync()
      } finally {
        await Promise.all([output.close(), base?.close()])
      }
      onFile(record)
    }
  } finally { await patch.close() }
}

export async function readNativePointer(root) {
  let value = (await readFile(path.join(root, 'current-version.txt'), 'utf8')).trim()
  if (!nativeUpdateVersion(value)) fail('找不到有效的已安装原生版本。')
  const activationPath = path.join(root, 'activated')
  const info = await lstat(activationPath).catch(error => { if (error.code !== 'ENOENT') throw error })
  if (!info) return value
  if (!info.isDirectory() || info.isSymbolicLink()) fail('原生激活记录目录无效。')
  for (const entry of await readdir(activationPath, { withFileTypes: true })) {
    const version = entry.name.endsWith('.txt') ? entry.name.slice(0, -4) : ''
    if (entry.isFile() && nativeUpdateVersion(version) && version > value) {
      const executable = await lstat(path.join(root, 'versions', version, nativeExecutableName)).catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
      if (executable?.isFile()) value = version
    }
  }
  return value
}
