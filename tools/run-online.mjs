import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import path from 'node:path'
import { openOnlinePage } from './online-address.mjs'
import { serviceSlot } from './offline-release.mjs'
import { clearForcedRelease } from './online-hot-patch.mjs'
import { clearReleaseState, projectRoot, readQueuedRelease, readReleaseState, writeReleaseState } from './online-release-state.mjs'

if (process.argv.includes('--has-release')) {
  if (!readQueuedRelease() && !readReleaseState('active')) process.exitCode = 1
} else {
  if (process.argv.includes('--window-owned')) {
    const [token] = await once(process.stdin, 'data')
    process.stdin.destroy()
    if (String(token).trim() !== 'start') process.exit(1)
  }
  const unlock = serviceSlot.begin({ phase: 'building', kind: 'serve' })
  process.once('exit', () => unlock({ phase: 'ready' }))
  let active = readReleaseState('active')
  let activation = 'startup'
  let openBrowser = process.argv.includes('--open')
  for (;;) {
    let queued = readQueuedRelease()
    while (queued?.holding && !active) {
      await wait(250)
      queued = readQueuedRelease()
    }
    const pending = queued?.holding ? undefined : queued
    const version = pending?.id ?? active?.id ?? ''
    const verifyingOffline = active?.awaitingStartup && version === active.id
    const service = spawn(process.execPath, [path.join(projectRoot, 'tools', 'online-server.mjs')], {
      cwd: projectRoot, windowsHide: true, stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      env: { ...process.env, TSOD_SERVER_RELEASE: version },
    })
    let ready = false
    service.on('message', message => {
      if (message?.type !== 'ready') return
      if (verifyingOffline) {
        delete active.awaitingStartup
        writeReleaseState('active', active)
        if (pending && readQueuedRelease()?.id === version) clearReleaseState('pending')
      } else if (pending) {
        writeReleaseState('active', { id: version, previous: active?.id, activation, activatedAt: Date.now() })
        const latest = readQueuedRelease()
        if (!latest?.holding && latest?.id === version) clearReleaseState('pending')
        clearForcedRelease(version)
        active = { id: version }
      }
      ready = true
      if (openBrowser) {
        openBrowser = false
        openOnlinePage(message.address, message.port)
      }
    })
    const stop = () => service.kill()
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    const [code] = await once(service, 'exit')
    process.removeListener('SIGINT', stop)
    process.removeListener('SIGTERM', stop)

    if (code === 75 && (readQueuedRelease() || active)) {
      activation = 'automatic'
      continue
    }
    if (verifyingOffline && !ready && code !== null) {
      if (pending && readQueuedRelease()?.id === version) clearReleaseState('pending')
      if (!active.previous) {
        writeReleaseState('last-error', { message: '新版本启动失败，没有可回退的旧版本。' })
        process.exitCode = code || 1
        break
      }
      active = { id: active.previous, activation: 'rollback', activatedAt: Date.now() }
      writeReleaseState('active', active)
      writeReleaseState('last-error', { message: '停服安装的版本启动失败，已回退到上一版。' })
      continue
    }
    if (pending && !ready && code !== null) {
      writeReleaseState('last-error', { message: '新版本启动失败，已回退到上一版。请查看联机服务窗口。' })
      const latest = readQueuedRelease()
      if (!latest?.holding && latest?.id === version) clearReleaseState('pending')
      clearForcedRelease(version)
      continue
    }
    process.exitCode = code ?? 0
    break
  }
}
