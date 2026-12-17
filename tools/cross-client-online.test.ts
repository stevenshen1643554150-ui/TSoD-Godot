import { fork, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { build } from 'vite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createRemoteOnline } from '../native-client/remoteOnline'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { onlineTestNoticeVersion } from '../src/data/onlineTestNotice'
import { defaultHiddenLogTypes } from '../src/ui/battleLog'
import { createAccountStore } from './online-accounts.mjs'

const version = '20261213000000'
const release = 'aaaa0000-0000-4000-8000-000000000001'
const deckId = publishedExampleDecks[0].id
const password = 'Local-fixture-123456'
const chromePath = process.env.TSOD_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const cache = resolve('node_modules/.cache')
const processes: ChildProcess[] = []
let root: string | undefined
let origin: string
let debuggerSocket: WebSocket | undefined
let debuggerCall: (method: string, params?: object, sessionId?: string) => Promise<any>

async function eventually<T>(probe: () => T | Promise<T>, timeout = 12000): Promise<NonNullable<T>> {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    const result = await probe()
    if (result) return result
    await wait(100)
  }
  throw Error('Timed out waiting for a mixed-client match state')
}

beforeAll(async () => {
  if (!existsSync(chromePath)) throw Error('Set TSOD_BROWSER to a chromium executable for this integration test')
  await mkdir(cache, { recursive: true })
  root = await mkdtemp(join(cache, 'tsod-cross-client-'))
  const releases = join(root, 'releases')
  const image = join(releases, release)
  await mkdir(image, { recursive: true })
  await writeFile(join(image, 'content.json'), JSON.stringify({ id: release, version }))
  await Promise.all([
    build({ configFile: false, logLevel: 'error', build: { ssr: 'src/online/rooms.ts', copyPublicDir: false,
      outDir: join(image, 'server'), rollupOptions: { output: { entryFileNames: 'rooms.js' } } } }),
    build({ configFile: false, logLevel: 'error', build: { copyPublicDir: false, outDir: join(image, 'client'),
      lib: { entry: 'src/ui/onlineTransport.ts', formats: ['es'], fileName: () => 'transport.js' } } }),
  ])
  await writeFile(join(image, 'client', 'index.html'), '<!doctype html><meta charset="utf-8"><title>TSOD mixed clients</title>')
  const server = fork('tools/online-server.mjs', [], { windowsHide: true, silent: true, env: {
    ...process.env, TSOD_BIND: '127.0.0.1', PORT: '0', TSOD_RELEASES_DIR: releases, TSOD_SERVER_RELEASE: release,
    TSOD_ACCOUNT_DIR: join(root, 'accounts'), TSOD_DISABLE_R2_DOWNLOADS: '1', TSOD_PUBLIC_ORIGIN: '',
  } })
  processes.push(server)
  let diagnostics = ''
  server.stderr?.on('data', chunk => { diagnostics += String(chunk) })
  const ready = await Promise.race([once(server, 'message'), once(server, 'exit').then(() => { throw Error(diagnostics) })])
  origin = 'http://127.0.0.1:' + (ready[0] as { port: number }).port
  const profile = join(root, 'browser')
  const chromium = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--disable-gpu', '--disable-background-networking',
    '--disable-sync', '--no-proxy-server', '--no-first-run', '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' })
  processes.push(chromium)
  const [port, path] = (await eventually(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => ''))).trim().split(/\r?\n/)
  const socket = new WebSocket('ws://127.0.0.1:' + port + path)
  debuggerSocket = socket
  await once(socket, 'open')
  let sequence = 0
  const pending = new Map<number, (message: any) => void>()
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  })
  debuggerCall = (method, params, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, response => response.error ? reject(Error(response.error.message)) : resolve(response.result))
    socket.send(JSON.stringify({ id, method, params, sessionId }))
  })
}, 90000)

afterAll(async () => {
  debuggerSocket?.close()
  await Promise.all(processes.reverse().map(async child => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }))
  if (root && dirname(resolve(root)) === cache) await rm(root, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 })
})

type Command = Record<string, unknown> & { command: string }

async function webPlayer() {
  const { browserContextId } = await debuggerCall('Target.createBrowserContext')
  const { targetId } = await debuggerCall('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await debuggerCall('Target.attachToTarget', { targetId, flatten: true })
  await debuggerCall('Page.navigate', { url: origin }, sessionId)
  const evaluate = async (expression: string) => {
    const outcome = await debuggerCall('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
    if (outcome.exceptionDetails) throw Error(outcome.exceptionDetails.exception?.description ?? outcome.exceptionDetails.text)
    return outcome.result.value
  }
  await eventually(async () => await evaluate('location.origin') === origin)
  await debuggerCall('Network.enable', {}, sessionId)
  const call = (api: string, data: Command) => evaluate(`import('/transport.js').then(({rpc}) => rpc(${JSON.stringify(api)},${JSON.stringify(data)}))`)
  const setOffline = (offline: boolean) => debuggerCall('Network.emulateNetworkConditions', {
    offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  }, sessionId)
  return {
    account: (data: Command) => call('account', data), room: (data: Command) => call('online', data),
    disconnect: () => setOffline(true), resume: () => setOffline(false),
  }
}

async function nativePlayer(transport: typeof fetch = fetch) {
  let disconnected = false
  const bridge = createRemoteOnline({ version, request: (input, config) => disconnected
    ? Promise.reject(new TypeError('Offline fixture')) : transport(input, config) })
  const send = async (command: Command): Promise<any> => bridge.handle(command, defaultHiddenLogTypes)
  await send({ command: 'connect', address: origin })
  return { send, disconnect: () => { disconnected = true }, resume: () => { disconnected = false } }
}

async function createWeb(username: string) {
  const web = await webPlayer()
  await web.account({ command: 'register', username, password })
  await web.account({ command: 'accept-test-notice', version: onlineTestNoticeVersion, adult: true, agreed: true })
  await web.account({ command: 'onboarding-nickname', nickname: username })
  await web.account({ command: 'finish-onboarding' })
  return web
}

async function createNative(username: string) {
  const native = await nativePlayer()
  await native.send({ command: 'register', username, password })
  await native.send({ command: 'accept-test-notice', adult: true, agreed: true })
  await native.send({ command: 'onboarding-nickname', nickname: username })
  await native.send({ command: 'finish-onboarding' })
  return native
}

it('shares account data in both directions between Chromium and the native client', async () => {
  const username = 'qashared'
  const web = await createWeb(username)
  // Give only this disposable account enough balance for a real purchase and sale.
  createAccountStore(join(root!, 'accounts')).update(username, (data: { economy: object }) => ({
    ...data, economy: { ...data.economy, coins: 2000 },
  }))
  const native = await nativePlayer()
  await native.send({ command: 'login', username, password })
  expect(await native.send({ command: 'info' })).toMatchObject({ account: { username, nickname: username }, clientVersion: version })
  await web.account({ command: 'animation-speed', value: 'quick' })
  expect(await native.send({ command: 'status' })).toMatchObject({ animationSpeed: 'quick' })
  await native.send({ command: 'log-settings', hidden: ['DRAW'] })
  expect(await web.account({ command: 'status' })).toMatchObject({ username, hiddenLogTypes: ['DRAW'] })
  const saved = { ...publishedExampleDecks[0], id: 'fixture-deck', name: '浏览器的构筑' }
  await web.account({ command: 'save-deck', deck: saved })
  const builder = await native.send({ command: 'deck-editor', operation: 'open' })
  const cardList = builder.decks.find((deck: { id: string }) => deck.id === saved.id)
  expect(cardList).toMatchObject({ id: saved.id, name: saved.name })
  await native.send({ command: 'deck-editor', operation: 'save', id: cardList.id, version: cardList.version,
    draft: { ...saved, name: '原生端的构筑' } })
  expect((await web.account({ command: 'status' })).decks).toContainEqual(expect.objectContaining({ id: saved.id, name: '原生端的构筑' }))
  await web.account({ command: 'trade', action: 'buy', id: 'classic-01' })
  expect(await native.send({ command: 'deck-editor', operation: 'open' })).toMatchObject({ catalogue: { coins: 1500,
    cards: expect.arrayContaining([expect.objectContaining({ id: 'classic-01', owned: 1 })]) } })
  await native.send({ command: 'deck-editor', operation: 'trade', action: 'trade', transaction: 'sell', id: 'classic-01' })
  expect(await web.account({ command: 'status' })).toMatchObject({ economy: { coins: 1625 } })
  expect(await native.send({ command: 'account-page', page: 'lottery' })).toMatchObject({
    coins: (await web.account({ command: 'status' })).economy.coins,
  })
}, 20000)

it('puts a browser and a native client in the same 1v1, restores both after interruption and lets a native friend watch', async () => {
  const [web, native, watch] = await Promise.all([createWeb('qaduelweb'), createNative('qaduelnative'), createNative('qaduelwatch')])
  await watch.send({ command: 'friend-request', friend: 'qaduelweb' })
  await web.room({ command: 'friend-accept', friend: 'qaduelwatch' })
  await web.room({ command: 'enqueue', mode: 'casual', deckId })
  const queued = await native.send({ command: 'enqueue', mode: 'casual', deckId })
  const { ticket } = await web.room({ command: 'match-status' })
  expect(ticket.room).toBe(queued.queue.room)
  const present = async () => web.room({ command: 'present', ticket, revision: -1 })
  const start = () => native.send({ command: 'battle', operation: 'open' })
  await present()
  await start()
  const webView = await eventually(async () => { const view = await present(); return view.frame && view })
  const nativeView = await eventually(async () => { const view = await start(); return view.snapshot && view })
  expect(nativeView.snapshot.remoteRoom).toBe(ticket.room)
  expect(webView.frame).toBeDefined()
  const observer = await watch.send({ command: 'battle', operation: 'watch', room: ticket.room, friend: 'qaduelweb' })
  expect(observer.snapshot).toMatchObject({ remoteRoom: ticket.room, following: true, actions: [] })
  const browserObserver = await webPlayer()
  await browserObserver.account({ command: 'login', username: 'qaduelwatch', password })
  expect(await browserObserver.room({ command: 'friend-follow', room: ticket.room, friend: 'qaduelweb', follow: 'b'.repeat(32),
    includeTeam: true, revision: -1 })).toMatchObject({ room: ticket.room })
  native.disconnect()
  await expect(native.send({ command: 'battle', operation: 'poll' })).rejects.toThrow('Offline fixture')
  await expect(native.send({ command: 'connect', address: origin })).rejects.toThrow('Offline fixture')
  native.resume()
  expect(await native.send({ command: 'battle', operation: 'poll' })).toMatchObject({ snapshot: { remoteRoom: ticket.room } })
  const resumedNative = await nativePlayer()
  await resumedNative.send({ command: 'login', username: 'qaduelnative', password })
  expect(await resumedNative.send({ command: 'battle', operation: 'open' })).toMatchObject({ snapshot: { remoteRoom: ticket.room } })
  const choice = nativeView.snapshot.actions.find((action: { type: string }) => action.type === 'KEEP_OPENING')
  expect(choice).toBeDefined()
  await native.send({ command: 'battle', operation: 'action', index: choice.index, revision: nativeView.snapshot.revision })
  await web.disconnect()
  await expect(present()).rejects.toThrow('连接中断')
  await web.resume()
  expect((await web.room({ command: 'match-status' })).ticket).toEqual(ticket)
  const live = await web.room({ command: 'poll', ticket, revision: -1 })
  const finalView = await web.room({ command: 'act', ticket, revision: live.revision, action: { type: 'SURRENDER', playerId: ticket.seat } })
  expect(finalView.frame.game.phase).toBe('ended')
  expect(await native.send({ command: 'battle', operation: 'poll' })).toMatchObject({ snapshot: { phase: 'ended', remoteRoom: ticket.room } })
  await watch.send({ command: 'battle', operation: 'close' })
}, 24000)

it('plays a mixed four-human 2v2 and resumes a native player and browser spectator in the same room', async () => {
  const [web1, web2, native1, native2, watcher] = await Promise.all([
    createWeb('qateamweb'), createWeb('qateamwebtwo'), createNative('qateamnative'), createNative('qateamnativetwo'), createWeb('qateamwatch'),
  ])
  await watcher.room({ command: 'friend-request', friend: 'qateamnative' })
  await native1.send({ command: 'friend-accept', friend: 'qateamwatch' })
  const players = [web1.room, native1.send, web2.room, native2.send]
  for (const send of players) {
    await send({ command: 'team-create', mode: 'casual' })
    await send({ command: 'team-ready', deckId })
    await send({ command: 'team-start', deckId, allowComputer: false })
  }
  const { room } = await web1.room({ command: 'team-status' })
  expect(room).toEqual(expect.any(String))
  expect(await web2.room({ command: 'team-status' })).toMatchObject({ room })
  expect(await native1.send({ command: 'team-status' })).toMatchObject({ team: { room } })
  expect(await native2.send({ command: 'team-status' })).toMatchObject({ team: { room } })
  const webPoll = () => web1.room({ command: 'team-poll', room, revision: -1 })
  const webView = await eventually(async () => { const view = await webPoll(); return view.actions?.length && view })
  expect(webView.game.teamBattle).toBe(true)
  const open = await native1.send({ command: 'battle', operation: 'open', room, team: true })
  expect(open.snapshot).toMatchObject({ remoteRoom: room, team: true })
  const spectator = () => watcher.room({ command: 'friend-follow', room, friend: 'qateamnative', follow: 'a'.repeat(32), includeTeam: true, revision: -1 })
  expect(await spectator()).toMatchObject({ room, team: true, view: { actions: [] } })
  const nativeObserver = await nativePlayer()
  await nativeObserver.send({ command: 'login', username: 'qateamwatch', password })
  expect(await nativeObserver.send({ command: 'battle', operation: 'watch', room, team: true, friend: 'qateamnative' }))
    .toMatchObject({ snapshot: { remoteRoom: room, following: true, team: true, actions: [] } })
  await watcher.disconnect()
  await expect(spectator()).rejects.toThrow()
  await watcher.resume()
  expect(await spectator()).toMatchObject({ room, team: true })
  native1.disconnect()
  await expect(native1.send({ command: 'battle', operation: 'poll' })).rejects.toThrow()
  native1.resume()
  expect(await native1.send({ command: 'battle', operation: 'poll' })).toMatchObject({ snapshot: { remoteRoom: room, team: true } })
  await web1.room({ command: 'team-act', room, revision: webView.revision, action: { type: 'KEEP_OPENING', group: 0 } })
  const nativeOpening = await native1.send({ command: 'battle', operation: 'poll' })
  const keep = nativeOpening.snapshot.actions.find((action: { type: string }) => action.type === 'KEEP_OPENING')
  expect(keep).toBeDefined()
  await native1.send({ command: 'battle', operation: 'action', index: keep.index, revision: nativeOpening.snapshot.revision })
  const reopened = await webPoll()
  expect(reopened.actions.every((action: { type: string }) => action.type !== 'KEEP_OPENING')).toBe(true)
  const secondBrowser = await web2.room({ command: 'team-poll', room, revision: -1 })
  await web2.room({ command: 'team-act', room, revision: secondBrowser.revision, action: { type: 'KEEP_OPENING', group: 0 } })
  const secondNative = await native2.send({ command: 'battle', operation: 'open', room, team: true })
  const secondKeep = secondNative.snapshot.actions.find((action: { type: string }) => action.type === 'KEEP_OPENING')
  await native2.send({ command: 'battle', operation: 'action', index: secondKeep.index, revision: secondNative.snapshot.revision })
  expect((await webPoll()).game.opening).toBeUndefined()
  await nativeObserver.send({ command: 'battle', operation: 'close' })
}, 25000)
