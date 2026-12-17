import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { inspectNativeImage, nativeExecutableName, nativeUpdateManifestLimit, nativeUpdatePair, nativeUpdateVersion, readNativePointer,
  readNativeUpdateManifest, restoreNativeImage } from '../tools/native-client-delta.mjs'

async function smallResponse(response, limit) {
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > limit) throw Error('原生更新清单超过大小上限。')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function updateOrigin(address) {
  if (typeof address !== 'string' || address.length > 2048) throw Error('请先填写联机服务器地址。')
  let url
  try { url = new URL(address.trim()) }
  catch { throw Error('请先填写联机服务器地址。') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw Error('请输入联机服的根地址。')
  return url.origin
}

async function stageDownload(request, url, file, manifest, progress) {
  const response = await request(url, { signal: AbortSignal.timeout(45 * 60 * 1000), redirect: 'error' })
  if (!response.ok || !response.body) throw Error('无法下载原生增量包（HTTP ' + response.status + '）。')
  const length = response.headers.get('content-length')
  if (length !== null && Number(length) !== manifest.payloadBytes) throw Error('原生增量包大小与已签名清单不符。')
  let received = 0
  const digest = createHash('sha256')
  await pipeline(Readable.fromWeb(response.body), new Transform({
    transform(chunk, _encoding, done) {
      received += chunk.length
      if (received > manifest.payloadBytes) return done(Error('原生增量包数据超出已签名大小。'))
      digest.update(chunk)
      progress(received)
      done(null, chunk)
    },
  }), createWriteStream(file, { flags: 'wx' }))
  if (received !== manifest.payloadBytes || digest.digest('hex') !== manifest.payloadHash)
    throw Error('原生增量包下载不完整或校验失败。')
}

async function changePointer(root, version) {
  const markers = join(root, 'activated')
  await mkdir(markers, { recursive: true })
  if ((await lstat(markers)).isSymbolicLink()) throw Error('原生激活记录目录无效。')
  const temporary = join(markers, '.current-' + randomUUID())
  try {
    const handle = await open(temporary, 'wx')
    try { await handle.writeFile(version + '\n'); await handle.sync() }
    finally { await handle.close() }
    await rename(temporary, join(markers, version + '.txt'))
  } finally { await rm(temporary, { force: true }) }
}

async function ensureSameInstallation(root, version) {
  const running = join(root, 'versions', version)
  if (await readNativePointer(root) !== version) throw Error('磁盘上的原生版本已切换，请重新启动客户端。')
  if (await realpath(running) !== running || (await lstat(join(root, 'versions'))).isSymbolicLink())
    throw Error('原生安装路径无效。')
  return running
}

export async function installedNativeUpdater(runtimeDirectory, options = {}) {
  try {
    const rules = await realpath(runtimeDirectory)
    const image = dirname(rules)
    const version = basename(image)
    if (basename(rules) !== 'tsod-rules' || basename(dirname(image)) !== 'versions' || !nativeUpdateVersion(version)) return
    const config = JSON.parse(await readFile(join(rules, 'native-update.json'), 'utf8'))
    if (config.target !== 'native-online-windows-x64' || config.version !== version || typeof config.publicKey !== 'string') return
    const root = dirname(dirname(image))
    await stat(join(root, 'current-version.txt'))
    return createNativeUpdater({ ...options, root, version, publicKey: config.publicKey })
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
}

export function createNativeUpdater({ root, version, publicKey, request = fetch, restart }) {
  let job = { phase: 'idle', version }
  let candidate
  function status() { return { ...job } }

  async function check(address) {
    if (['checking', 'downloading', 'verifying', 'switching', 'ready'].includes(job.phase)) return status()
    job = { phase: 'checking', version }
    candidate = undefined
    try {
      if (await readNativePointer(root) !== version) {
        job = { phase: 'ready', version, target: await readNativePointer(root) }
        return status()
      }
      const origin = updateOrigin(address)
      const response = await request(origin + '/api/native-client-update?from=' + version,
        { signal: AbortSignal.timeout(8500), redirect: 'error' })
      if (response.status === 404 || response.status === 204) {
        job = { phase: 'current', version }
        return status()
      }
      if (!response.ok || !response.body) throw Error('无法读取原生更新（HTTP ' + response.status + '）。')
      const manifest = readNativeUpdateManifest(await smallResponse(response, nativeUpdateManifestLimit), publicKey)
      if (manifest.base !== version) throw Error('此原生增量包不适用于当前版本。')
      candidate = { manifest, origin }
      job = { phase: 'available', version, target: manifest.version, origin, bytes: manifest.payloadBytes }
    } catch (error) { job = { phase: 'error', version, error: error.message } }
    return status()
  }

  async function apply({ manifest, origin }) {
    const base = await ensureSameInstallation(root, version)
    const versions = join(root, 'versions')
    const stage = await mkdtemp(join(versions, '.native-update-'))
    const payload = join(stage, 'payload.bin')
    const image = join(stage, 'next')
    try {
      const url = origin + '/native-client-updates/' + nativeUpdatePair(version, manifest.version) + '/payload.bin'
      await stageDownload(request, url, payload, manifest, received => { job.received = received })
      job.phase = 'verifying'
      job.files = manifest.files.length
      job.verified = 0
      await mkdir(image)
      await restoreNativeImage({ baseDir: base, stageDir: image, payloadFile: payload, manifest,
        onFile: () => { job.verified++ } })
      job.phase = 'switching'
      await ensureSameInstallation(root, version)
      const destination = join(versions, manifest.version)
      // Reuse a fully verified slot left behind by a crash before the pointer switched.
      try { await rename(image, destination) }
      catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error
        if (await realpath(destination) !== destination) throw error
        const previous = new Set(await inspectNativeImage(destination))
        if (previous.size !== manifest.files.length || manifest.files.some(entry => !previous.has(entry.name))) throw error
        for (const entry of manifest.files) {
          const file = join(destination, entry.name)
          if (await realpath(file) !== file || (await stat(file)).size !== entry.size) throw error
          const digest = createHash('sha256')
          const reader = await open(file, 'r')
          try { for await (const bytes of reader.createReadStream({ autoClose: false })) digest.update(bytes) }
          finally { await reader.close() }
          if (digest.digest('hex') !== entry.sha256) throw error
        }
      }
      await changePointer(root, manifest.version)
      job = { phase: 'ready', version, target: await readNativePointer(root) }
    } finally {
      await rm(stage, { recursive: true, force: true })
    }
  }

  function start() {
    if (!candidate || !['available', 'error'].includes(job.phase)) return status()
    const { manifest } = candidate
    job = { phase: 'downloading', version, target: manifest.version, bytes: manifest.payloadBytes, received: 0 }
    void apply(candidate).catch(async error => {
      const selected = await readNativePointer(root).catch(() => undefined)
      if (selected && selected >= manifest.version) job = { phase: 'ready', version, target: selected }
      else job = { phase: 'error', version, target: manifest.version, error: error.message, retry: true }
    })
    return status()
  }

  async function relaunch() {
    if (job.phase !== 'ready' || !restart) throw Error('新版还未准备好。')
    const target = await readNativePointer(root)
    if (target <= version) throw Error('新版还未准备好。')
    const destination = await ensureSameInstallation(root, target)
    await restart(resolve(destination, nativeExecutableName))
    job.target = target
    return { ...status(), restart: true }
  }
  return { status, check, start, relaunch }
}
