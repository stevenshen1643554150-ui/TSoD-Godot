import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { createServer } from 'vite'
import sharp from 'sharp'
import { godot, prepareNativeGame, project, root } from '../native-build.mjs'

const output = join(root, 'outputs', 'native-desktop-parity')
const browser = process.env.TSOD_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const hiddenDesktop = join(root, 'tools', 'native-parity', 'hidden-desktop.ps1')
const nativeArguments = join(output, 'hidden-godot-args-' + process.pid + '.txt')
const apps = ['solo', 'team', 'lobby']
const requested = process.argv.slice(2).find(arg => apps.includes(arg))
const modes = requested ? [requested] : ['solo', 'team']
const opening = process.argv.find(arg => arg.startsWith('--opening='))?.split('=')[1]
if (opening && !['player', 'spectator', 'spectator-full'].includes(opening)) throw Error('Invalid opening view')
const compact = process.argv.includes('--compact')
const resolutions = compact ? ['820x640'] : process.argv.includes('--wide') ? ['2560x1368'] : ['1280x800', '1560x900']
const themes = process.argv.includes('--winter') ? ['winter-snow'] : process.argv.includes('--theme-samples')
  ? ['sci-fi', 'european-classical', 'valentines'] : ['sci-fi']
await mkdir(output, { recursive: true })
await stat(hiddenDesktop)
const styles = await readFile(join(root, 'src', 'main.tsx'), 'utf8')
const cssImports = [...styles.matchAll(/^import ['"]\.\/(.*\.css)['"]/gm)]
  .map(([, path]) => `import "/src/${path}"`).join('\n')
let fixture
const setupPreview = () => createServer({ configFile: false, root, logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: ['react', 'react/jsx-dev-runtime', 'react/jsx-runtime', 'react-dom', 'react-dom/client'] },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  plugins: [{
    name: 'desktop-parity-fixtures',
    resolveId(id) {
      if (id === 'virtual:desktop-parity-styles') return '\0desktop-parity-styles'
    },
    load(id) {
      if (id === '\0desktop-parity-styles') return cssImports
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/ui/LocalTeamBattle.tsx')) return
      return code.replace('remote?.view.game ?? createTeamMatch(', "remote?.view.game ?? window[Symbol.for('tsod.desktopParity.localTeamState')] ?? createTeamMatch(")
    },
    configureServer({ middlewares }) {
      middlewares.use('/__native_parity_fixture', (request, response) => {
        if (request.method !== 'POST') { response.writeHead(405).end(); return }
        let body = ''
        request.setEncoding('utf8')
        request.on('data', data => { if (body.length < 524288) body += data })
        request.on('end', () => {
          try { fixture = JSON.parse(body); response.writeHead(204).end() }
          catch { response.writeHead(400).end() }
        })
      })
    },
  }],
})

async function run(binary, args, timeout = 60000) {
  const child = spawn(binary, args, { stdio: 'inherit', windowsHide: true })
  const timer = setTimeout(() => child.kill(), timeout)
  try {
    const [code] = await once(child, 'exit')
    if (code !== 0) throw Error(`${binary} exited with ${code}`)
  } finally { clearTimeout(timer) }
}

async function until(read, timeout = 30000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = await read()
    if (result) return result
    await wait(100)
  }
  throw Error('Timed out waiting for the local browser fixture')
}

async function openBrowser() {
  const profile = await mkdtemp(join(output, 'chromium-'))
  const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', '--disable-gpu',
    '--disable-background-networking', '--disable-sync', '--disk-cache-size=1', '--no-first-run',
    '--no-proxy-server', '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' })
  async function closeBrowser() {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
    if (dirname(resolve(profile)) === resolve(output)) {
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
  try {
    const port = await until(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
      .catch(() => '')).split(/\r?\n/)[0])
    const [page] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const socket = new WebSocket(page.webSocketDebuggerUrl)
    await once(socket, 'open')
    let serial = 0
    const pending = new Map()
    let error
    let diagnostics = []
    socket.addEventListener('message', event => {
      const data = JSON.parse(event.data)
      if (data.method === 'Runtime.exceptionThrown') {
        const detail = data.params.exceptionDetails
        error = detail.exception?.description ?? detail.text
      }
      if (data.method === 'Log.entryAdded' && data.params.entry.level === 'error') {
        diagnostics.push(data.params.entry.text)
      }
      if (data.method === 'Network.responseReceived' && data.params.response.status >= 400) {
        diagnostics.push(`${data.params.response.status} ${data.params.response.url}`)
      }
      const job = pending.get(data.id)
      if (!job) return
      pending.delete(data.id)
      clearTimeout(job.timer)
      if (data.error) job.reject(Error(data.error.message))
      else job.resolve(data.result)
    })
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial
      const maxWait = method === 'Page.captureScreenshot' ? 45000 : 20000
      const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')) }, maxWait)
      pending.set(id, { resolve, reject, timer })
      socket.send(JSON.stringify({ id, method, params }))
    })
    await command('Runtime.enable')
    await command('Page.enable')
    await command('Log.enable')
    await command('Network.enable')
    return {
      async capture(url, resolution, destination) {
        error = undefined
        diagnostics = []
        const [width, height] = resolution.split('x').map(Number)
        await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: width > 1920 ? 0.5 : 1, mobile: false })
        const navigation = await command('Page.navigate', { url })
        if (navigation.errorText) {
          await wait(300)
          throw Error([navigation.errorText, ...diagnostics].join('\n'))
        }
        await until(() => {
          if (error) throw Error(error)
          return fixture
        }).catch(async failure => {
          const state = await command('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, ready: document.readyState, title: document.title, cards: document.querySelectorAll(".unit-card").length })' })
          throw Error([failure.message, state.result.value, ...diagnostics.slice(0, 12)].join('\n'))
        })
        const image = await command('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false })
        await writeFile(destination, Buffer.from(image.data, 'base64'))
      },
      close() { socket.close(); return closeBrowser() },
    }
  } catch (error) { await closeBrowser(); throw error }
}

let engine
let preview
let chromium
try {
  const engineDirectory = join(root, 'node_modules', '.vite', 'tsod-parity-engine')
  const cached = join(engineDirectory, 'training.mjs')
  console.log('Preparing isolated rules runtime')
  const { startTrainingServer } = process.argv.includes('--reuse-engine')
    ? await import(pathToFileURL(cached).href) : await prepareNativeGame(engineDirectory)
  engine = await startTrainingServer({ seed: 12 })
  console.log('Starting localhost browser reference')
  preview = await setupPreview()
  await preview.listen()
  const port = preview.httpServer.address().port
  chromium = await openBrowser()
  for (const mode of modes) for (const resolution of resolutions) for (const theme of themes) {
    const prefix = join(output, `${mode}-${resolution}-${theme}${opening ? '-opening-' + opening : ''}`)
    for (const suffix of ['-native.png', '-native.json', '-native-concealed-partner.png', '-comparison.png', '-geometry.json',
      '-native-typography.json', '-typography.json', '-native-header.json', '-header.json']) {
      await rm(prefix + suffix, { force: true })
    }
    fixture = undefined
    const url = `http://127.0.0.1:${port}/tools/native-parity/index.html?mode=${mode}&theme=${theme}${opening ? '&opening=' + opening : ''}`
    const html = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!html.ok || !html.headers.get('content-type')?.includes('text/html')) {
      throw Error(`Fixture HTML was unavailable: ${html.status} ${html.headers.get('content-type')}`)
    }
    await chromium.capture(url, resolution, prefix + '-web.png')
    const expectedOpeningSeats = opening?.startsWith('spectator') ? (mode === 'team' ? 4 : 2) : (mode === 'team' ? 2 : 1)
    if (!fixture || (opening ? fixture.openingSeats !== expectedOpeningSeats :
      mode === 'lobby' ? !fixture.boxes['start-game'] : fixture.matched !== (mode === 'team' ? 12 : 6))) throw Error('Browser fixture was incomplete: ' + JSON.stringify({
      anchors: Object.keys(fixture?.boxes ?? {}).length, cards: fixture?.matched, header: fixture?.header, text: fixture?.text,
    }))
    const fixturePath = prefix + '-web.json'
    await writeFile(fixturePath, JSON.stringify({ ...fixture, headerOnly: compact }))
    await writeFile(nativeArguments, `--path "${project}" --resolution ${resolution} --audio-driver Dummy --log-file "${prefix}-native.log" --script "${join(root, 'tools/native-parity/capture.gd')}" -- --test-session --engine-url=${engine.url} --engine-token=${engine.token} "--fixture=${fixturePath}" "--output=${prefix}"`)
    await run('pwsh', ['-NoProfile', '-File', hiddenDesktop, '-Game', godot.replace('_console.exe', '.exe'), '-Arguments', nativeArguments])
    const native = JSON.parse(await readFile(prefix + '-native.json', 'utf8'))
    const report = Object.entries(fixture.boxes).flatMap(([key, box]) => native[key] ? [{ key, web: box,
      native: native[key], largestDifference: Math.max(...box.map((value, index) => Math.abs(value - native[key][index]))) }] : [])
    await writeFile(prefix + '-geometry.json', JSON.stringify(report, null, 2))
    if (mode !== 'lobby' && !opening) {
      const nativeHeader = JSON.parse(await readFile(prefix + '-native-header.json', 'utf8'))
      const buttons = fixture.headerOrder.map((key, index) => {
        const previous = fixture.headerOrder[index - 1]
        const desired = fixture.header[key]
        const observed = nativeHeader.boxes[key]
        const gap = boxes => previous ? boxes[key][0] - boxes[previous][0] - boxes[previous][2] : null
        return { key, web: desired, native: observed,
          webGap: gap(fixture.header), nativeGap: observed && (!previous || nativeHeader.boxes[previous]) ? gap(nativeHeader.boxes) : null }
      })
      await writeFile(prefix + '-header.json', JSON.stringify({
        web: fixture.header, native: nativeHeader.boxes, webOrder: fixture.headerOrder, nativeOrder: nativeHeader.order,
        mode: 'local-training', viewer: nativeHeader.viewer, buttons,
      }, null, 2))
      if (!nativeHeader.local || nativeHeader.viewer !== fixture.board.handSeat ||
        JSON.stringify(nativeHeader.order) !== JSON.stringify(fixture.headerOrder)) {
        throw Error(`${mode} ${resolution} ${theme} header: expected ${fixture.headerOrder}; captured ${nativeHeader.order}`)
      }
      for (const { key, web, native: actual, webGap, nativeGap } of buttons) {
        const tolerances = [4, 2, 3, 3]
        if (web.some((value, dimension) => Math.abs(value - actual[dimension]) > tolerances[dimension])
          || (webGap !== null && Math.abs(webGap - nativeGap) > 2.5)) {
          throw Error(`${mode} ${resolution} ${theme} header ${key}: expected ${web} (gap ${webGap}); captured ${actual} (gap ${nativeGap})`)
        }
      }
      if (!compact && Math.abs(fixture.header.tabletop[1] - nativeHeader.boxes.tabletop[1]) > 2) {
        throw Error(`${mode} ${resolution} ${theme} tabletop starts at ${nativeHeader.boxes.tabletop[1]} vs ${fixture.header.tabletop[1]}`)
      }
      const nativeTypography = JSON.parse(await readFile(prefix + '-native-typography.json', 'utf8'))
      await writeFile(prefix + '-typography.json', JSON.stringify({ web: fixture.typography, native: nativeTypography }, null, 2))
      for (const [label, expected] of Object.entries(compact ? {} : fixture.typography)) {
        const actual = nativeTypography[label]
        if (!actual || Math.abs(actual.fontSize - expected.fontSize) > 1) {
          throw Error(`${mode} ${resolution} ${theme} ${label}: font size ${actual?.fontSize} vs ${expected.fontSize}`)
        }
        if (expected.lineHeight !== null && Math.abs(actual.lineHeight - expected.lineHeight) > 1.5) {
          throw Error(`${mode} ${resolution} ${theme} ${label}: line height ${actual.lineHeight} vs ${expected.lineHeight}`)
        }
      }
    }
    const { width, height } = await sharp(prefix + '-web.png').metadata()
    const nativeImage = await sharp(prefix + '-native.png').resize(width, height, { fit: 'fill' }).png().toBuffer()
    await sharp({ create: { width: width * 2 + 8, height, channels: 3, background: '#192536' } })
      .composite([{ input: prefix + '-web.png', left: 0, top: 0 },
        { input: nativeImage, left: width + 8, top: 0 }])
      .png().toFile(prefix + '-comparison.png')
    console.log(`${mode} ${resolution} ${theme}: ${report.length} shared anchors captured`)
  }
} finally {
  await rm(nativeArguments, { force: true })
  await chromium?.close()
  if (engine) {
    engine.server.closeAllConnections()
    engine.server.close()
  }
  preview?.httpServer.closeAllConnections()
  await preview?.close()
}
