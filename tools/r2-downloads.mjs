import { spawn } from 'node:child_process'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export const installerName = 'TSOD-Player-Setup-x64.exe'
const installerArchive = 'installers/archive/'
const archivePattern = /^installers\/archive\/(?:(\d{14})-)?[a-f0-9]{64}\.exe$/
export const downloadsManifestName = 'r2-downloads.json'
const settingsFile = path.join(process.env.LOCALAPPDATA || homedir(), 'TSOD', 'r2-publisher.json')
export const publishedMediaTypes = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.aac': 'audio/aac', '.weba': 'audio/webm',
  '.flac': 'audio/flac', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
}
const hash = value => createHash('sha256').update(value).digest('hex')
const hmac = (key, value) => createHmac('sha256', key).update(value).digest()
const emptyHash = hash('')
const digestPattern = /^[a-f0-9]{64}$/

function httpsOrigin(value, allowPort = false) {
  if (typeof value !== 'string' || value.length > 255) return
  const url = URL.canParse(value.trim()) && new URL(value.trim())
  if (url && url.protocol === 'https:' && !url.username && !url.password && (allowPort || !url.port) &&
    url.pathname === '/' && !url.search && !url.hash && url.hostname.includes('.')) return url.origin
}

export function normalizeR2Settings(input) {
  if (input?.enabled === false) return { enabled: false }
  const gameOrigin = httpsOrigin(input?.gameOrigin, true)
  const extraOrigins = input?.additionalGameOrigins ?? []
  const additionalGameOrigins = Array.isArray(extraOrigins) && extraOrigins.map(origin => httpsOrigin(origin, true))
  const downloadOrigin = httpsOrigin(input?.downloadOrigin)
  const endpoint = httpsOrigin(input?.endpoint)
  const bucket = typeof input?.bucket === 'string' ? input.bucket.trim() : ''
  if (input?.enabled !== true || !gameOrigin || !downloadOrigin || gameOrigin === downloadOrigin ||
    !additionalGameOrigins || additionalGameOrigins.some(origin => !origin || origin === downloadOrigin) ||
    !endpoint || !/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(endpoint) ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error('请填写不同的 HTTPS 游戏和下载域名，以及有效的 R2 S3 API 端点和桶名。')
  }
  return { enabled: true, gameOrigin, downloadOrigin, endpoint, bucket,
    additionalGameOrigins: [...new Set(additionalGameOrigins)].filter(origin => origin !== gameOrigin) }
}

function windowsSecret(input, decrypt = false) {
  if (process.platform !== 'win32') throw new Error('R2 凭据需要在 Windows 开服账户中保存。')
  const command = [
    '$ErrorActionPreference = "Stop"',
    '$null = [Reflection.Assembly]::Load("System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a")',
    '$value = [Console]::In.ReadToEnd()',
    '$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser',
    decrypt
      ? '$bytes = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($value), $null, $scope); [Console]::Write([Text.Encoding]::UTF8.GetString($bytes))'
      : '$bytes = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($value), $null, $scope); [Console]::Write([Convert]::ToBase64String($bytes))',
  ].join('; ')
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    })
    let result = ''
    const failure = () => reject(new Error('无法在当前 Windows 账户中读取或保存 R2 凭据。'))
    child.stdout.setEncoding('utf8').on('data', chunk => { result += chunk })
    child.once('error', failure)
    child.stdin.on('error', failure)
    child.once('close', code => code === 0 && result.trim() ? resolve(result.trim()) : failure())
    child.stdin.end(input)
  })
}

async function readSettings() {
  try { return JSON.parse(await readFile(settingsFile, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return { enabled: false }; throw error }
}

export async function inspectR2Settings() {
  const { credentials, ...publicSettings } = await readSettings()
  return { ...normalizeR2Settings(publicSettings), hasCredentials: !!credentials }
}

export async function saveR2Settings(input) {
  const next = normalizeR2Settings(input)
  if (!next.enabled) {
    await rm(settingsFile, { force: true })
    return { enabled: false, hasCredentials: false }
  }
  const previous = await readSettings()
  const accessKey = typeof input.accessKey === 'string' && input.accessKey.trim()
  const secretKey = typeof input.secretKey === 'string' && input.secretKey.trim()
  if ((accessKey || secretKey) && (!/^[a-z0-9]{16,128}$/i.test(accessKey) || !/^[a-z0-9+/=_-]{32,128}$/i.test(secretKey))) {
    throw new Error('请同时填写 R2 Access Key ID 和 Secret Access Key。')
  }
  if (!accessKey && (previous.endpoint !== next.endpoint || previous.bucket !== next.bucket || !previous.credentials)) {
    throw new Error('首次设置或切换 R2 桶时，请填写该桶的上传凭据。')
  }
  const credentials = accessKey ? await windowsSecret(JSON.stringify({ accessKey, secretKey })) : previous.credentials
  await mkdir(path.dirname(settingsFile), { recursive: true })
  const temp = settingsFile + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, JSON.stringify({ ...next, credentials }), { flag: 'wx', mode: 0o600 })
    await rename(temp, settingsFile)
  } finally { await rm(temp, { force: true }) }
  return { ...next, hasCredentials: true }
}

export async function readR2Credentials() {
  const { credentials, ...publicSettings } = await readSettings()
  if (!publicSettings.enabled) return
  const { accessKey, secretKey } = JSON.parse(await windowsSecret(credentials, true))
  return { ...normalizeR2Settings(publicSettings), accessKey, secretKey }
}

// R2 implements S3 Signature V4 with the `auto` region. Object keys below contain only URI-safe ASCII.
export function signedHeaders(method, url, credentials, bodyHash, headers = {}, time = new Date()) {
  const date = time.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const day = date.slice(0, 8)
  const scope = day + '/auto/s3/aws4_request'
  const all = { ...headers, host: url.host, 'x-amz-date': date, 'x-amz-content-sha256': bodyHash }
  const names = Object.keys(all).sort()
  const canonical = names.map(name => name + ':' + all[name] + '\n').join('')
  const encode = value => encodeURIComponent(value).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase())
  const query = [...url.searchParams].map(([key, value]) => encode(key) + '=' + encode(value)).sort().join('&')
  const request = [method, url.pathname, query, canonical, names.join(';'), bodyHash].join('\n')
  const key = hmac(hmac(hmac(hmac('AWS4' + credentials.secretKey, day), 'auto'), 's3'), 'aws4_request')
  const signature = hmac(key, ['AWS4-HMAC-SHA256', date, scope, hash(request)].join('\n')).toString('hex')
  const { host: _host, ...sent } = all
  return { ...sent, authorization: 'AWS4-HMAC-SHA256 Credential=' + credentials.accessKey + '/' + scope +
    ', SignedHeaders=' + names.join(';') + ', Signature=' + signature }
}

async function fileDigest(file) {
  const digest = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(file)) { digest.update(chunk); size += chunk.length }
  return { sha256: digest.digest('hex'), size }
}

const objectUrl = (config, key) => new URL('/' + config.bucket + (key ? '/' + key : ''), config.endpoint)

async function requestR2(config, network, method, url, headers, body, bodyHash = emptyHash) {
    try {
      return await network(url, {
        method, headers: signedHeaders(method, url, config, bodyHash, headers),
        redirect: 'error', signal: AbortSignal.timeout(body || headers?.['x-amz-copy-source'] ? 30 * 60_000 : 25_000),
        ...(body && { body, duplex: 'half' }),
      })
    } catch { throw new Error('R2 请求未完成。请检查网络连接及 S3 API 端点。') }
}

async function headObject(config, key, network) {
  const previous = await requestR2(config, network, 'HEAD', objectUrl(config, key))
  if (!previous.ok && previous.status !== 404) throw new Error('R2 无法查询文件（HTTP ' + previous.status + '）。请检查桶名和凭据。')
  if (!previous.ok) return
  return { sha256: previous.headers.get('x-amz-meta-sha256'), size: Number(previous.headers.get('content-length')),
    modifiedAt: previous.headers.get('last-modified'), etag: previous.headers.get('etag'),
    version: /^\d{14}$/.test(previous.headers.get('x-amz-meta-tsod-version') ?? '') ? previous.headers.get('x-amz-meta-tsod-version') : undefined }
}

const sameObject = (first, second) => !!first && !!second && first.sha256 === second.sha256 && first.size === second.size

async function uploadObject(config, object, network, condition = {}) {
  const stream = createReadStream(object.file)
  try {
    const result = await requestR2(config, network, 'PUT', objectUrl(config, object.key), {
      'content-type': object.type, 'content-length': String(object.size), 'cache-control': object.cache,
      'x-amz-meta-sha256': object.sha256,
      ...(object.version && { 'x-amz-meta-tsod-version': object.version }),
      ...condition,
      ...(object.installer && { 'content-disposition': 'attachment; filename="' + installerName + '"' }),
    }, stream, object.sha256)
    await result.body?.cancel()
    if (!result.ok) throw new Error('R2 上传失败（HTTP ' + result.status + '）。')
  } finally { stream.destroy() }
}

async function syncObject(config, object, network) {
  if (sameObject(await headObject(config, object.key, network), object)) return false
  await uploadObject(config, object, network)
  return true
}

async function verifyPublicObject(config, object, network, etag, origin = config.gameOrigin) {
  let response
  try {
    response = await network(new URL('/' + object.key, config.downloadOrigin), {
      method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(25_000),
      headers: { origin, 'cache-control': 'no-cache' },
    })
  } catch { throw new Error('无法访问 R2 的公开下载域名。请检查自定义域名是否已启用。') }
  if (!response.ok || response.headers.get('content-length') !== String(object.size) || etag && response.headers.get('etag') !== etag) {
    throw new Error('R2 下载域名未返回正确文件。请确认该域名绑定到了当前桶。')
  }
  const allowed = response.headers.get('access-control-allow-origin')
  if (!object.installer && allowed !== '*' && allowed !== origin) {
    throw new Error('R2 下载域名未允许来自 ' + origin + ' 的跨域读取。请检查桶的 CORS 设置。')
  }
}

async function localInstaller(file) {
  const info = await stat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!info?.isFile()) return
  const descriptor = await open(file, 'r')
  let version
  try {
    // Inno Setup's PE version information is in the executable stub.
    const stub = Buffer.alloc(Math.min(info.size, 2 * 1024 * 1024))
    await descriptor.read(stub, 0, stub.length, 0)
    const marker = Buffer.from('ProductVersion\0', 'utf16le')
    const offset = stub.indexOf(marker)
    if (offset >= 0) version = /^\0*(\d{14})(?!\d)/.exec(stub.subarray(offset + marker.length, offset + marker.length + 36).toString('utf16le'))?.[1]
  } finally { await descriptor.close() }
  return { ...await fileDigest(file), version, modifiedAt: info.mtime.toISOString(), key: installerName, file,
    type: 'application/octet-stream', cache: 'no-store', installer: true }
}

function publicInstallerDetails(installer) {
  return installer && { size: installer.size, modifiedAt: installer.modifiedAt, version: installer.version }
}

export async function inspectR2Installer(config, file, network = fetch) {
  const [local, current] = await Promise.all([localInstaller(file), headObject(config, installerName, network)])
  return { local: publicInstallerDetails(local), current: publicInstallerDetails(current), changed: !!local && !sameObject(local, current) }
}

async function archiveInstaller(config, current, network) {
  if (!current.etag) throw new Error('无法校验 R2 上的旧安装包，当前下载保持原样。')
  const id = /^[a-f0-9]{64}$/.test(current.sha256 ?? '') ? current.sha256 : hash(current.etag)
  const key = installerArchive + (current.version ? current.version + '-' : '') + id + '.exe'
  if (await headObject(config, key, network)) return
  const response = await requestR2(config, network, 'PUT', objectUrl(config, key), {
    'x-amz-copy-source': '/' + config.bucket + '/' + installerName, 'x-amz-copy-source-if-match': current.etag,
    'cf-copy-destination-if-none-match': '*',
  })
  const xml = await response.text()
  if (!response.ok || !/<CopyObjectResult[\s>]/.test(xml)) throw new Error('R2 无法归档旧安装包（HTTP ' + response.status + '）。')
}

async function syncInstaller(config, object, network, progress) {
  const current = await headObject(config, installerName, network)
  if (sameObject(current, object)) {
    await verifyPublicObject(config, object, network, current.etag)
    return { uploaded: false, current }
  }
  if (current) {
    progress?.('archiving')
    await archiveInstaller(config, current, network)
  }
  progress?.('uploading')
  await uploadObject(config, object, network, current ? { 'if-match': current.etag } : { 'if-none-match': '*' })
  const uploaded = await headObject(config, installerName, network)
  if (!sameObject(uploaded, object)) throw new Error('R2 上的安装包校验失败，请重新检测。')
  await verifyPublicObject(config, object, network, uploaded.etag)
  return { uploaded: true, current: uploaded }
}

export async function publishR2Installer(config, file, { progress, network = fetch, pruneArchives = false } = {}) {
  const object = await localInstaller(file)
  if (!object) throw new Error('找不到本地安装包，请先制作 Windows 安装包。')
  const { uploaded, current } = await syncInstaller(config, object, network, progress)
  const result = { uploaded, local: publicInstallerDetails(object), current: publicInstallerDetails(current), changed: false }
  if (uploaded && pruneArchives) progress?.('cleaning')
  try {
    result.archives = await listR2Installers(config, network)
  } catch (error) {
    return { ...result, archiveError: error.message }
  }
  if (uploaded && pruneArchives) {
    result.removedArchives = 0
    result.failedArchives = 0
    for (const archive of result.archives.slice(2)) {
      try {
        await deleteR2Installer(config, archive.key, network)
        result.archives = result.archives.filter(item => item.key !== archive.key)
        result.removedArchives++
      } catch {
        result.failedArchives++
      }
    }
  }
  return result
}

const xmlField = (xml, tag) => new RegExp('<' + tag + '>([^<]*)</' + tag + '>').exec(xml)?.[1]
const decodeXml = value => value.replace(/&(amp|quot|apos|lt|gt);/g, (_, name) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[name])

export async function listR2Installers(config, network = fetch) {
  const archives = []
  let token
  do {
    const url = objectUrl(config)
    url.searchParams.set('list-type', '2')
    url.searchParams.set('prefix', installerArchive)
    if (token) url.searchParams.set('continuation-token', token)
    const response = await requestR2(config, network, 'GET', url)
    if (!response.ok) throw new Error('无法读取 R2 历史安装包（HTTP ' + response.status + '）。')
    const xml = await response.text()
    for (const [, item] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = xmlField(item, 'Key')
      const archive = archivePattern.exec(key ?? '')
      if (archive) archives.push({ key, version: archive[1], size: Number(xmlField(item, 'Size')), modifiedAt: xmlField(item, 'LastModified') })
    }
    const next = xmlField(xml, 'NextContinuationToken')
    if (next && decodeXml(next) === token) throw new Error('R2 历史安装包分页响应无效。')
    token = next && decodeXml(next)
  } while (token)
  return archives.sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)) || b.key.localeCompare(a.key))
}

export async function deleteR2Installer(config, key, network = fetch) {
  if (typeof key !== 'string' || !archivePattern.test(key)) throw new Error('只能删除 R2 历史安装包。')
  const response = await requestR2(config, network, 'DELETE', objectUrl(config, key))
  if (!response.ok) throw new Error('无法删除 R2 历史安装包（HTTP ' + response.status + '）。')
}

async function mediaForRelease(releaseDir) {
  const client = path.join(releaseDir, 'client')
  const assets = Object.create(null)
  const objects = new Map()
  for (const folder of ['assets', 'legacy-cards']) {
    const base = path.join(client, folder)
    if (!existsSync(base)) continue
    for (const entry of await readdir(base, { recursive: true, withFileTypes: true })) {
      const suffix = path.extname(entry.name).toLowerCase()
      if (!entry.isFile() || !Object.hasOwn(publishedMediaTypes, suffix)) continue
      const file = path.join(entry.parentPath, entry.name)
      const digest = await fileDigest(file)
      const key = 'media/' + digest.sha256 + suffix
      assets[path.relative(client, file).split(path.sep).join('/')] = key
      if (!objects.has(key)) objects.set(key, { ...digest, key, file, type: publishedMediaTypes[suffix], cache: 'public, max-age=31536000, immutable' })
    }
  }
  return { assets, media: [...objects.values()] }
}

export async function carryR2Downloads(releaseDir, previous) {
  if (!previous) return
  const { assets } = await mediaForRelease(releaseDir)
  const published = new Set(Object.values(previous.assets ?? {}))
  const reusable = Object.fromEntries(Object.entries(assets).filter(([, key]) => published.has(key)))
  const unchanged = new Set(Object.values(reusable)).size
  if (!unchanged) return
  await writeFile(path.join(releaseDir, downloadsManifestName),
    JSON.stringify({ ...previous, assets: reusable, total: unchanged, uploaded: 0, unchanged }), { flag: 'wx' })
}

export async function publishR2Downloads({ config, releaseDir, installer, previousManifest, replace = false, progress, network = fetch }) {
  const { assets, media } = await mediaForRelease(releaseDir)
  if (!media.length) throw new Error('本次构建没有可分发的素材。')
  const sameDestination = previousManifest?.downloadOrigin === config.downloadOrigin &&
    (!previousManifest.storage || previousManifest.storage.endpoint === config.endpoint && previousManifest.storage.bucket === config.bucket)
  const previous = sameDestination ? previousManifest : undefined
  const publishedKeys = new Set(Object.values(previous?.assets ?? {}))
  const pendingMedia = media.filter(object => !publishedKeys.has(object.key))
  const origins = [config.gameOrigin, ...(config.additionalGameOrigins ?? [])]
  const verifiedOrigins = new Set([previous?.gameOrigin, ...(previous?.additionalGameOrigins ?? [])])
  const setup = installer ? await localInstaller(installer) : undefined
  const installerUnchanged = !!setup && setup.sha256 === previous?.installerSha256
  const result = { total: media.length + Number(!!setup), uploaded: 0,
    unchanged: media.length - pendingMedia.length + Number(installerUnchanged), installer: !!setup || !!previous?.installer }
  const sync = async object => {
    if (await syncObject(config, object, network)) result.uploaded++
    else result.unchanged++
    progress?.({ ...result })
  }
  progress?.({ ...result })
  if (pendingMedia.length) await sync(pendingMedia[0])
  await Promise.all(origins.filter(origin => pendingMedia.length || !verifiedOrigins.has(origin))
    .map(origin => verifyPublicObject(config, pendingMedia[0] ?? media[0], network, undefined, origin)))
  for (let index = 1; index < pendingMedia.length; index += 8) {
    const batch = await Promise.allSettled(pendingMedia.slice(index, index + 8).map(sync))
    const failed = batch.find(item => item.status === 'rejected')
    if (failed) throw failed.reason
  }
  if (setup && !installerUnchanged) {
    if ((await syncInstaller(config, setup, network)).uploaded) result.uploaded++
    else result.unchanged++
    progress?.({ ...result })
  }
  const manifest = { gameOrigin: config.gameOrigin, additionalGameOrigins: config.additionalGameOrigins ?? [],
    downloadOrigin: config.downloadOrigin, storage: { endpoint: config.endpoint, bucket: config.bucket },
    installerSha256: setup?.sha256 ?? previous?.installerSha256, assets, ...result }
  const file = path.join(releaseDir, downloadsManifestName)
  if (!replace) await writeFile(file, JSON.stringify(manifest), { flag: 'wx' })
  else {
    const temp = file + '.' + randomUUID() + '.tmp'
    try {
      await writeFile(temp, JSON.stringify(manifest), { flag: 'wx' })
      await rename(temp, file)
    } finally { await rm(temp, { force: true }) }
  }
  return manifest
}

export function r2AssetRedirect(manifest, host, filename) {
  // The startup screen preloads the lobby wallpaper before opening the game.
  // Serve it from the game origin so startup does not depend on R2 or its CORS policy.
  if (/^assets\/大厅(?:背景|质感)-[\w-]+\.(?:jpe?g|png|svg|webp|avif)$/i.test(filename)) return
  if (!manifest || !Object.hasOwn(manifest.assets, filename)) return
  const requestHost = host?.toLowerCase()
  if (![manifest.gameOrigin, ...(manifest.additionalGameOrigins ?? [])].some(origin => new URL(origin).host === requestHost)) return
  const key = manifest.assets[filename]
  if (/^media\/[a-f0-9]{64}\.[a-z0-9]+$/.test(key)) return new URL('/' + key, manifest.downloadOrigin).href
}
