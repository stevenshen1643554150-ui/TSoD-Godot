import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { projectRoot } from './online-release-state.mjs'
import { buildNativeDelta, nativeExecutableName, nativeUpdatePair, nativeUpdateVersion } from './native-client-delta.mjs'

export const nativeImageArchive = join(projectRoot, 'dist-native', 'native-client-versions')
export const nativeDeltaOutput = join(projectRoot, 'dist-native', 'native-client-updates')

export async function nativeUpdateKeys({ create = false } = {}) {
  const file = process.env.TSOD_NATIVE_UPDATE_KEY
    ? resolve(process.env.TSOD_NATIVE_UPDATE_KEY) : join(projectRoot, '.launcher', 'native-client-update-signing.pem')
  let pem
  try { pem = await readFile(file, 'utf8') }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    if (!create || process.env.TSOD_NATIVE_UPDATE_KEY || (await nativeImageVersions()).length)
      throw Error('找不到原生更新签名私钥。请使用首次发行时保留的私钥。')
    await mkdir(dirname(file), { recursive: true })
    const newKey = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' })
    const temporary = file + '.' + randomUUID() + '.tmp'
    try {
      await writeFile(temporary, newKey, { flag: 'wx', mode: 0o600 })
      try { await copyFile(temporary, file, constants.COPYFILE_EXCL) }
      catch (writeError) { if (writeError.code !== 'EEXIST') throw writeError }
    } finally { await rm(temporary, { force: true }) }
    pem = await readFile(file, 'utf8')
  }
  const privateKey = createPrivateKey(pem)
  if (privateKey.asymmetricKeyType !== 'ed25519') throw Error('原生更新签名私钥必须使用 Ed25519。')
  return { privateKey, publicKey: createPublicKey(privateKey).export({ format: 'pem', type: 'spki' }) }
}

export async function findNativeImage(version) {
  if (!nativeUpdateVersion(version)) throw Error('原生客户端版本号无效。')
  const directory = join(nativeImageArchive, version)
  let metadata
  try { metadata = JSON.parse(await readFile(join(directory, 'release.json'), 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  const image = join(directory, 'image')
  if (metadata.version !== version || !(await stat(join(image, nativeExecutableName))).isFile())
    throw Error('原生客户端发行归档无效：' + version)
  return { ...metadata, image }
}

export async function nativeImageVersions() {
  const names = await readdir(nativeImageArchive, { withFileTypes: true })
    .catch(error => { if (error.code === 'ENOENT') return []; throw error })
  return names.filter(entry => entry.isDirectory() && nativeUpdateVersion(entry.name)).map(entry => entry.name).sort().reverse()
}

export async function retainNativeImage(image, { version, serverUrl, publicKey }) {
  if (await findNativeImage(version)) throw Error('此原生版本已归档。请使用已归档的发行文件。')
  await mkdir(nativeImageArchive, { recursive: true })
  const stage = join(nativeImageArchive, '.image-' + randomUUID())
  try {
    await mkdir(stage)
    await cp(image, join(stage, 'image'), { recursive: true, errorOnExist: true, force: false })
    await writeFile(join(stage, 'release.json'), JSON.stringify({ version, serverUrl, publicKey }), { flag: 'wx' })
    await rename(stage, join(nativeImageArchive, version))
  } finally { await rm(stage, { recursive: true, force: true }) }
}

export async function buildArchivedNativeDelta({ from, to }) {
  const old = await findNativeImage(from)
  const next = await findNativeImage(to)
  if (!old || !next) throw Error('请先归档增量包的旧版本和新版本。')
  const { privateKey, publicKey } = await nativeUpdateKeys()
  if (old.publicKey !== publicKey || next.publicKey !== publicKey)
    throw Error('旧版、新版使用的原生更新公钥必须与发行私钥匹配。')
  return buildNativeDelta({ oldDir: old.image, newDir: next.image, from, to, destination: nativeDeltaOutput, privateKey })
}

export function createNativeDeltaPublisher({ list = nativeImageVersions, build = buildArchivedNativeDelta, jobStore } = {}) {
  let job
  const currentJob = () => jobStore ? jobStore.read() : job
  const status = async () => ({ versions: await list(), job: currentJob() })
  return {
    status,
    async start({ from, to }) {
      nativeUpdatePair(from, to)
      if (currentJob()?.phase === 'building') throw Error('原生客户端增量包正在制作。')
      const started = { phase: 'building', from, to }
      const persist = jobStore?.begin(started)
      job = started
      const update = next => { job = next; persist?.(next) }
      void Promise.resolve().then(() => build({ from, to }))
        .then(result => update({ phase: 'ready', from, to, result }),
          error => update({ phase: 'error', from, to, error: error.message }))
        .catch(error => console.error('Save native delta job:', error.message))
      return status()
    },
  }
}
