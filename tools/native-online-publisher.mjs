import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { installerServerUrl } from './local-player-installer.mjs'
import { projectRoot, readJson, readQueuedRelease, readReleaseState, releaseDirectory, validRelease } from './online-release-state.mjs'

const builder = join(projectRoot, 'tools', 'native-package-online-windows.mjs')
const steps = new Set(['exporting', 'verifying', 'packaging'])

function nativeRelease(entry) {
  if (!validRelease(entry?.id)) return
  const directory = releaseDirectory(entry.id)
  const content = readJson(join(directory, 'content.json'))
  if (!/^\d{14}$/.test(content?.version ?? '')) return
  return { id: entry.id, version: content.version, directory }
}

const activeNativeRelease = () => nativeRelease(readReleaseState('active'))
const pendingNativeRelease = () => {
  const pending = readQueuedRelease()
  return pending?.holding ? undefined : nativeRelease(pending)
}
const updateNativeRelease = () => {
  const target = readReleaseState('native-update-target')
  const update = readReleaseState('server-update-package')
  if (validRelease(target?.id) && target.id === update?.id && /^\d{14}$/.test(target.version))
    return { id: target.id, version: target.version, source: 'update' }
}

function nativeTarget() {
  if (process.platform !== 'win32' || process.arch !== 'x64') return '请在 Windows x64 上制作原生联机安装包。'
  if (!existsSync(builder)) return '原生联机发行目标尚未接入。'
}

function buildNativeInstaller({ release, serverUrl, archiveOnly }, report) {
  const args = [builder, ...(release.source === 'update' ? ['--update-id', release.id] : ['--release-dir', release.directory]),
    '--release-version', release.version]
  if (serverUrl) args.push('--server-url', serverUrl)
  if (archiveOnly) args.push('--archive-native')
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: projectRoot, windowsHide: true })
    let tail = ''
    let result
    const append = line => { tail = (tail + line + '\n').slice(-4000) }
    createInterface({ input: child.stdout }).on('line', line => {
      const step = /^TSOD_NATIVE_ONLINE_INSTALLER_PHASE (\w+)$/.exec(line)?.[1]
      if (steps.has(step)) report(step)
      else if (line.startsWith('TSOD_NATIVE_ONLINE_INSTALLER_RESULT ')) {
        try { result = JSON.parse(line.slice('TSOD_NATIVE_ONLINE_INSTALLER_RESULT '.length)) }
        catch { append('无法读取原生联机安装包构建结果。') }
      } else append(line)
    })
    child.stderr.setEncoding('utf8').on('data', append)
    child.once('error', reject)
    child.once('close', code => {
      if (code === 0 && result?.target === 'native-online-windows-x64' &&
          (archiveOnly ? typeof result.image === 'string' : typeof result.installer === 'string')) resolve(result)
      else reject(Error(tail.trim() || '原生联机安装包构建未完成。'))
    })
  })
}

export function createNativeOnlinePublisher({ activeRelease = activeNativeRelease, targetUnavailable = nativeTarget,
  pendingRelease = pendingNativeRelease, updateRelease = updateNativeRelease, build = buildNativeInstaller, jobStore } = {}) {
  let job
  const currentJob = () => jobStore ? jobStore.read() : job
  function status() {
    const release = activeRelease()
    const pending = pendingRelease()
    const update = updateRelease()
    const blocked = targetUnavailable() ?? (!release && !pending && !update ? '请先准备一个联机版本。' : undefined)
    const job = currentJob()
    return { activeVersion: release?.version, pendingVersion: pending?.version, updateVersion: update?.version,
      canBuild: !blocked && job?.phase !== 'building', blocked, job }
  }
  return {
    status,
    start({ serverUrl = '', sourceVersion, archiveOnly = false }) {
      if (currentJob()?.phase === 'building') throw Error('原生联机安装包正在制作。')
      if (typeof archiveOnly !== 'boolean') throw Error('归档选项无效。')
      const release = [activeRelease(), pendingRelease(), updateRelease()].find(candidate => candidate?.version === sourceVersion)
      if (!release) throw Error('当前联机版本已变化，请刷新后重试。')
      const blocked = targetUnavailable()
      if (blocked) throw Error(blocked)
      const address = installerServerUrl(serverUrl)
      if (address && new URL(address).origin + '/' !== address) throw Error('默认联机地址只能填写服务器根地址。')
      const started = { phase: 'building', step: 'preparing', sourceVersion: release.version, archiveOnly }
      const persist = jobStore?.begin(started)
      job = started
      const update = next => { job = next; persist?.(next) }
      void Promise.resolve().then(() => build({ release, serverUrl: address, ...(archiveOnly && { archiveOnly: true }) }, step => {
        if (steps.has(step)) {
          try { update({ ...job, step }) }
          catch (error) { console.error('Save native installer progress:', error.message) }
        }
      })).then(result => update({ phase: 'ready', sourceVersion: release.version, result, archiveOnly }),
        error => update({ phase: 'error', sourceVersion: release.version, error: error.message, archiveOnly }))
        .catch(error => console.error('Save native installer job:', error.message))
      return status()
    },
  }
}
