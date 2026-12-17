import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('activates consecutive updates offline, verifies startup and rolls back only to a booted release', async () => {
  const temp = resolve(tmpdir())
  const root = await mkdtemp(join(temp, 'tsod-activation-'))
  const tools = join(root, 'tools')
  const env = { ...process.env, TSOD_RELEASES_DIR: root }
  const run = (args, extra = {}) => promisify(execFile)(process.execPath, args, {
    cwd: root, env: { ...env, ...extra }, windowsHide: true, timeout: 8000,
  })
  const read = async name => JSON.parse(await readFile(join(root, name + '.json'), 'utf8'))
  const start = ['tools/run-online.mjs']
  const old = randomUUID()
  async function install() {
    const id = randomUUID()
    await mkdir(join(root, id, 'client'), { recursive: true })
    await mkdir(join(root, id, 'server'))
    await writeFile(join(root, id, 'client/index.html'), 'test')
    await writeFile(join(root, id, 'server/rooms.js'), 'export {}')
    await writeFile(join(root, id, 'content.json'), JSON.stringify({ id, version: '20261215000000' }))
    await writeFile(join(root, 'pending.json'), JSON.stringify({ id }))
    await run(['--input-type=module', '-e', `
      import { activateIfStopped, serviceSlot } from './tools/offline-release.mjs'
      const unlock = serviceSlot.begin({ phase: 'building', kind: 'serve' })
      if (activateIfStopped('${id}')) throw Error('replaced running service')
      unlock({ phase: 'ready' })
      if (!activateIfStopped('${id}')) throw Error('did not activate')
    `])
    return id
  }
  try {
    await mkdir(tools)
    for (const name of ['run-online', 'online-address', 'online-hot-patch', 'online-release-state', 'native-publisher-jobs', 'offline-release'])
      await copyFile(new URL('./' + name + '.mjs', import.meta.url), join(tools, name + '.mjs'))
    await writeFile(join(tools, 'online-server.mjs'), `
      console.log(process.env.TSOD_SERVER_RELEASE)
      if (process.env.FAIL_ID === process.env.TSOD_SERVER_RELEASE) process.exit(1)
      process.send({ type: 'ready' }, () => process.disconnect())
    `)
    await writeFile(join(root, 'active.json'), JSON.stringify({ id: old }))
    await install()
    const bad = await install()
    expect(await read('active')).toMatchObject({ id: bad, previous: old, awaitingStartup: true })
    const failure = await run(start, { FAIL_ID: bad })
    expect(failure.stdout.trim().split(/\s+/)).toEqual([bad, old])
    expect(await read('active')).toMatchObject({ id: old, activation: 'rollback' })
    const good = await install()
    expect((await run(start)).stdout.trim()).toBe(good)
    expect(await read('active')).toMatchObject({ id: good, previous: old })
    expect((await read('active')).awaitingStartup).toBeUndefined()
  } finally {
    if (dirname(root) === temp) await rm(root, { force: true, recursive: true })
  }
}, 25000)

