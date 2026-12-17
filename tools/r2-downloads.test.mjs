import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { R2PublisherSettings } from '../src/ui/R2PublisherSettings'
import { carryR2Downloads, deleteR2Installer, downloadsManifestName, inspectR2Installer, installerName, listR2Installers, normalizeR2Settings,
  publishR2Downloads, publishR2Installer, r2AssetRedirect, signedHeaders } from './r2-downloads.mjs'

const config = {
  enabled: true, gameOrigin: 'https://play.example.com', downloadOrigin: 'https://downloads.example.com',
  endpoint: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com', bucket: 'tsod-downloads',
  accessKey: 'exampleAccessKey', secretKey: 'only-a-test-key-never-used-outside-tests',
}
const directOrigin = 'https://cn-game.example.com:45180'
const hash = data => createHash('sha256').update(data).digest('hex')

it('carries only previously published content into a local release, then syncs new media explicitly', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-release-r2-'))
  try {
    const first = path.join(root, 'first')
    const next = path.join(root, 'next')
    for (const [dir, files] of [[first, { 'keep.webp': 'same', 'edit.webp': 'old', 'remove.webp': 'removed' }],
      [next, { 'keep.webp': 'same', 'edit.webp': 'new', 'add.webp': 'added' }]]) {
      await mkdir(path.join(dir, 'client', 'assets'), { recursive: true })
      for (const [name, data] of Object.entries(files)) await writeFile(path.join(dir, 'client', 'assets', name), data)
    }
    const { network, uploads } = fakeR2()
    const previous = await publishR2Downloads({ config, releaseDir: first, network })
    await carryR2Downloads(next, previous)
    const localPath = path.join(next, downloadsManifestName)
    const carried = JSON.parse(await readFile(localPath, 'utf8'))
    expect(carried.assets).toEqual({ 'assets/keep.webp': previous.assets['assets/keep.webp'] })
    expect(uploads).toHaveLength(3)
    await expect(publishR2Downloads({ config, releaseDir: next, previousManifest: carried, replace: true,
      network: () => { throw Error('offline') } })).rejects.toThrow()
    expect(JSON.parse(await readFile(localPath, 'utf8'))).toEqual(carried)
    const synced = await publishR2Downloads({ config, releaseDir: next, previousManifest: carried, replace: true, network })
    expect(synced).toMatchObject({ uploaded: 2, unchanged: 1 })
    expect(Object.keys(JSON.parse(await readFile(localPath, 'utf8')).assets).sort()).toEqual(['assets/add.webp', 'assets/edit.webp', 'assets/keep.webp'])
  } finally { await rm(root, { force: true, recursive: true }) }
})

it('shows the upload destination and credentials on first setup', () => {
  const page = renderToStaticMarkup(createElement(R2PublisherSettings, { busy: false }))
  for (const label of ['R2 上传地址（S3 API 端点）', 'R2 桶名', 'Access Key ID', 'Secret Access Key', '保存并启用 R2 上传']) {
    expect(page).toContain(label)
  }
})

function fakeR2() {
  const objects = new Map()
  const uploads = []
  async function network(url, options) {
    const uploadsEndpoint = url.origin === config.endpoint
    const key = uploadsEndpoint ? url.pathname.slice(config.bucket.length + 2) : url.pathname.slice(1)
    if (uploadsEndpoint) expect(options.headers.authorization).toContain('Credential=' + config.accessKey + '/')
    else expect(options.headers.authorization).toBeUndefined()
    if (options.method === 'GET' && url.searchParams.get('list-type') === '2') {
      const entries = [...objects.entries()].filter(([name]) => name.startsWith(url.searchParams.get('prefix')))
      return new Response('<ListBucketResult>' + entries.map(([name, object]) => '<Contents><Key>' + name +
        '</Key><Size>' + object.data.length + '</Size><LastModified>2026-12-01T04:05:06Z</LastModified></Contents>').join('') + '</ListBucketResult>')
    }
    if (options.method === 'DELETE') {
      objects.delete(key)
      return new Response(null, { status: 204 })
    }
    if (options.method === 'PUT') {
      if (options.headers['x-amz-copy-source']) {
        expect(options.headers['x-amz-copy-source']).toBe('/' + config.bucket + '/' + installerName)
        const source = objects.get(installerName)
        expect(options.headers['x-amz-copy-source-if-match']).toBe('"' + hash(source.data) + '"')
        objects.set(key, source)
        return new Response('<CopyObjectResult></CopyObjectResult>')
      }
      const chunks = []
      for await (const chunk of options.body) chunks.push(chunk)
      const data = Buffer.concat(chunks)
      expect(options.headers['x-amz-content-sha256']).toBe(hash(data))
      expect(options.headers['content-length']).toBe(String(data.length))
      objects.set(key, { data, headers: options.headers })
      uploads.push(key)
      return new Response()
    }
    const object = objects.get(key)
    if (!object) return new Response(null, { status: 404 })
    return new Response(null, { headers: {
      'content-length': String(object.data.length),
      etag: '"' + hash(object.data) + '"',
      ...(uploadsEndpoint ? { 'x-amz-meta-sha256': object.headers['x-amz-meta-sha256'],
        ...(object.headers['x-amz-meta-tsod-version'] && { 'x-amz-meta-tsod-version': object.headers['x-amz-meta-tsod-version'] }) }
        : { 'access-control-allow-origin': [config.gameOrigin, directOrigin].includes(options.headers.origin) ? options.headers.origin : config.gameOrigin }),
    } })
  }
  return { network, uploads, objects }
}

it('allows private-server origins and restricts credentials to a Cloudflare R2 endpoint', () => {
  const saved = normalizeR2Settings(config)
  expect(saved).toMatchObject({ gameOrigin: config.gameOrigin, downloadOrigin: config.downloadOrigin, bucket: config.bucket })
  expect(saved.accessKey).toBeUndefined()
  expect(normalizeR2Settings({ ...config, gameOrigin: directOrigin + '/', additionalGameOrigins: [config.gameOrigin, directOrigin, config.gameOrigin] }))
    .toMatchObject({ gameOrigin: directOrigin, additionalGameOrigins: [config.gameOrigin] })
  expect(() => normalizeR2Settings({ ...config, additionalGameOrigins: ['http://cn-game.example.com:45180'] })).toThrow()
  expect(() => normalizeR2Settings({ ...config, endpoint: 'https://another.example.com' })).toThrow()
  expect(() => normalizeR2Settings({ ...config, downloadOrigin: config.gameOrigin })).toThrow()
  expect(normalizeR2Settings({ enabled: false })).toEqual({ enabled: false })
})

it('publishes the installer alone, skips matching binaries, and only allows deletion of archives', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-installer-r2-'))
  try {
    const installer = path.join(root, installerName)
    const { network, uploads, objects } = fakeR2()
    const packageData = version => Buffer.concat([Buffer.from('MZ'), Buffer.from('ProductVersion\0' + version + '\0', 'utf16le')])
    await writeFile(installer, packageData('20261201040506'))
    expect(await inspectR2Installer(config, installer, network)).toMatchObject({ changed: true, local: { version: '20261201040506' } })
    expect(await publishR2Installer(config, installer, { network })).toMatchObject({ uploaded: true, current: { version: '20261201040506' } })
    expect(await publishR2Installer(config, installer, { network })).toMatchObject({ uploaded: false })
    expect(uploads).toEqual([installerName])
    await writeFile(installer, packageData('20261201040507'))
    const steps = []
    await publishR2Installer(config, installer, { network, progress: step => steps.push(step) })
    expect(steps).toEqual(['archiving', 'uploading'])
    expect(uploads).toEqual([installerName, installerName])
    const [archive] = await listR2Installers(config, network)
    expect(archive.version).toBe('20261201040506')
    expect(objects.get(archive.key).data).toEqual(packageData('20261201040506'))
    await expect(deleteR2Installer(config, installerName, network)).rejects.toThrow('只能删除')
    await expect(deleteR2Installer(config, 'media/' + hash('example') + '.webp', network)).rejects.toThrow('只能删除')
    await deleteR2Installer(config, archive.key, network)
    expect(await listR2Installers(config, network)).toEqual([])
    expect(objects.get(installerName).data).toEqual(packageData('20261201040507'))
  } finally { await rm(root, { force: true, recursive: true }) }
})

it('prunes old archives only after a changed installer passes public verification', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-installer-prune-'))
  try {
    const installer = path.join(root, installerName)
    const { network, objects } = fakeR2()
    const versionedInstaller = suffix => Buffer.from('ProductVersion\0' + '202612010405' + suffix + '\0', 'utf16le')
    for (const suffix of ['01', '02', '03', '04']) {
      await writeFile(installer, versionedInstaller(suffix))
      await publishR2Installer(config, installer, { network })
    }
    const original = await listR2Installers(config, network)
    expect(original).toHaveLength(3)
    await publishR2Installer(config, installer, { network, pruneArchives: true })
    expect(await listR2Installers(config, network)).toEqual(original)

    await writeFile(installer, versionedInstaller('05'))
    const unavailable = (url, options) => url.origin === config.downloadOrigin
      ? new Response(null, { status: 503 }) : network(url, options)
    await expect(publishR2Installer(config, installer, { network: unavailable, pruneArchives: true })).rejects.toThrow('下载域名')
    expect(await listR2Installers(config, network)).toHaveLength(4)

    await writeFile(installer, versionedInstaller('06'))
    const result = await publishR2Installer(config, installer, { network, pruneArchives: true })
    expect(result).toMatchObject({ uploaded: true, removedArchives: 3, failedArchives: 0 })
    expect(result.archives.map(item => item.version)).toEqual(['20261201040505', '20261201040504'])
    expect(await listR2Installers(config, network)).toEqual(result.archives)
    expect(objects.get(installerName).data).toEqual(versionedInstaller('06'))
  } finally { await rm(root, { force: true, recursive: true }) }
})

it('signs the method, destination and payload without forwarding credentials to the public endpoint', () => {
  const url = new URL('/tsod-downloads/media/example.png', config.endpoint)
  const time = new Date('2026-12-01T04:05:06Z')
  const head = signedHeaders('HEAD', url, config, hash(''), {}, time)
  expect(head['x-amz-date']).toBe('20261201T040506Z')
  expect(head.authorization).toMatch(/Credential=exampleAccessKey\/20261201\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[a-f\d]{64}$/)
  expect(signedHeaders('PUT', url, config, hash('abc'), {}, time).authorization).not.toBe(head.authorization)
})

it('publishes only changed files, preserves old media, and keeps game code and loopback requests local', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-r2-'))
  try {
    const first = path.join(root, 'first')
    const second = path.join(root, 'second')
    const installer = path.join(root, installerName)
    await writeFile(installer, 'existing installer')
    const setup = async (dir, art) => {
      await mkdir(path.join(dir, 'client', 'assets'), { recursive: true })
      await mkdir(path.join(dir, 'client', 'legacy-cards', '中文'), { recursive: true })
      await writeFile(path.join(dir, 'client', 'assets', 'bg.webp'), art)
      await writeFile(path.join(dir, 'client', 'assets', 'theme.mp3'), 'theme')
      await writeFile(path.join(dir, 'client', 'assets', 'app.js'), 'client code')
      await writeFile(path.join(dir, 'client', 'legacy-cards', '中文', '卡.png'), 'card')
    }
    await setup(first, 'old art')
    await setup(second, 'new art')
    const { network, uploads, objects } = fakeR2()
    const firstResult = await publishR2Downloads({ config, releaseDir: first, installer, network })
    const progress = []
    const checkedObjects = []
    const secondResult = await publishR2Downloads({ config: { ...config, additionalGameOrigins: [directOrigin] },
      releaseDir: second, installer, previousManifest: firstResult, progress: value => progress.push(value),
      network: (url, opts) => {
        if (url.origin === config.endpoint && opts.method === 'HEAD') checkedObjects.push(url.pathname)
        return network(url, opts)
      } })
    expect(firstResult).toMatchObject({ uploaded: 4, unchanged: 0, installer: true })
    expect(secondResult).toMatchObject({ uploaded: 1, unchanged: 3, installer: true })
    expect(progress.at(-1)).toMatchObject({ total: 4, uploaded: 1, unchanged: 3 })
    expect(uploads.at(-1)).toBe('media/' + hash('new art') + '.webp')
    expect(checkedObjects).toEqual(['/' + config.bucket + '/media/' + hash('new art') + '.webp'])
    expect(uploads.filter(key => key === installerName)).toHaveLength(1)
    expect(objects.get(installerName).headers['cache-control']).toBe('no-store')
    expect(objects.has('media/' + hash('old art') + '.webp')).toBe(true)
    const serialized = await readFile(path.join(second, downloadsManifestName), 'utf8')
    expect(serialized).not.toContain(config.accessKey)
    expect(serialized).not.toContain(config.secretKey)
    const manifest = JSON.parse(serialized)
    expect(r2AssetRedirect(manifest, 'play.example.com', 'legacy-cards/中文/卡.png')).toBe(
      config.downloadOrigin + '/media/' + hash('card') + '.png')
    expect(r2AssetRedirect(manifest, 'cn-game.example.com:45180', 'assets/bg.webp')).toBe(
      config.downloadOrigin + '/media/' + hash('new art') + '.webp')
    expect(r2AssetRedirect(manifest, 'cn-game.example.com', 'assets/bg.webp')).toBeUndefined()
    expect(r2AssetRedirect(manifest, '127.0.0.1:5180', 'assets/bg.webp')).toBeUndefined()
    expect(r2AssetRedirect(manifest, 'play.example.com', 'assets/app.js')).toBeUndefined()
    const wallpapers = ['assets/大厅背景-XDJmL5U2.jpg', 'assets/大厅质感-Sq2kQ8mP.jpg', 'assets/大厅背景-YPs1fUI8.svg']
    const withWallpapers = {
      ...manifest,
      assets: { ...manifest.assets, ...Object.fromEntries(wallpapers.map(file => [file, 'media/' + hash(file) + path.extname(file)])) },
    }
    for (const file of wallpapers) {
      expect(r2AssetRedirect(withWallpapers, 'play.example.com', file)).toBeUndefined()
      expect(r2AssetRedirect(withWallpapers, 'cn-game.example.com:45180', file)).toBeUndefined()
    }
    const codeOnly = path.join(root, 'code-only')
    await setup(codeOnly, 'new art')
    await writeFile(path.join(codeOnly, 'client', 'assets', 'app.js'), 'updated client code')
    const offline = await publishR2Downloads({ config: { ...config, additionalGameOrigins: [directOrigin] },
      releaseDir: codeOnly, installer, previousManifest: secondResult, network: () => { throw Error('R2 offline') } })
    expect(offline).toMatchObject({ uploaded: 0, unchanged: 4, installer: true })
    expect(r2AssetRedirect(offline, 'cn-game.example.com:45180', 'assets/bg.webp')).toBe(
      config.downloadOrigin + '/media/' + hash('new art') + '.webp')
  } finally { await rm(root, { force: true, recursive: true }) }
})

it('does not prepare a release manifest when the public domain cannot serve uploads', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsod-r2-failure-'))
  try {
    await mkdir(path.join(root, 'client', 'assets'), { recursive: true })
    await writeFile(path.join(root, 'client', 'assets', 'bg.webp'), 'art')
    const { network } = fakeR2()
    await expect(publishR2Downloads({ config, releaseDir: root, installer: path.join(root, installerName),
      network: (url, opts) => url.origin === config.downloadOrigin ? new Response(null, { status: 404 }) : network(url, opts),
    })).rejects.toThrow('下载域名未返回正确文件')
    await expect(readFile(path.join(root, downloadsManifestName))).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(root, { force: true, recursive: true }) }
})
