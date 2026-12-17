// Run from the project root with Playwright and a Chromium browser installed.
// An empty table produces transparent mouldings without loading any card art.
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  configFile: false,
  cacheDir: '.launcher/rim-tools',
  optimizeDeps: { noDiscovery: true, include: ['three', 'react', 'react-dom', 'react/jsx-dev-runtime'] },
  server: { host: '127.0.0.1', port: 5297, open: false, hmr: false, watch: null },
  plugins: [{
    name: 'empty-table',
    configureServer(vite) {
      vite.middlewares.use('/rim-studio', (_, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end('<!doctype html><link rel="icon" href="data:,"><main class="game"><section><div style="width:640px;height:360px"><canvas style="width:640px;height:360px"></canvas></div></section></main>')
      })
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage()
  page.on('console', message => console.log(message.text().slice(0, 280)))
  await page.goto(server.resolvedUrls.local[0] + 'rim-studio')
  const rims = await page.evaluate(async () => {
    const { attach, loadFinish } = await import('/src/ui/starTable/render.js')
    const { uiThemes } = await import('/src/ui/themes/uiTheme.ts')
    const game = document.querySelector('.game')
    const canvas = game.querySelector('canvas')
    const view = { angle: 22, light: 0, antialias: true }
    let failed = false
    const table = attach(canvas, 'standard', view, () => { failed = true }, null)
    if (!table || !canvas.getContext('webgl2').getContextAttributes().antialias) throw Error('WebGL2 MSAA required')
    const result = {}
    for (const { id } of uiThemes) {
      if (id !== 'sci-fi' || Object.keys(result).length) table.show(await loadFinish(id), view)
      const values = ['--stock-rim', '--piece-rim-home', '--piece-rim-away'].map(k => game.style.getPropertyValue(k))
      if (failed || values.some(v => !v.startsWith('url("data:image/png;base64,'))) throw Error('Missing rim for ' + id + ' ' + failed + ' ' + values.map(v => v.slice(0, 34)))
      result[id] = values
    }
    table.dispose()
    return result
  })
  await writeFile('src/ui/starTable/defaultRims.json', JSON.stringify(rims) + '\n')
  console.log(Object.keys(rims).length, 'sets of three transparent frames')
} finally {
  await browser?.close()
  await server.close()
}

