import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const [client, output, manifest] = process.argv.slice(2)
const sealed = new Set(readFileSync(manifest, 'utf8').trim().split(/\r?\n/).map(file => path.resolve(file)))
const content = path.resolve(client, '../content.json')
const version = existsSync(content) ? JSON.parse(readFileSync(content, 'utf8')).version : undefined
if (version != null && !/^\d{14}$/.test(version)) throw new Error('Invalid release version')
const html = readFileSync(path.join(client, 'index.html'), 'utf8')
const entries = [...html.matchAll(/<script\b[^>]*type="module"[^>]*src="(\/assets\/[\w.-]+\.js)"/g)]
if (entries.length !== 1) throw new Error('Expected one online module entry')
const entry = entries[0][1]
mkdirSync(output)
function stage(dir) {
  for (const item of readdirSync(path.join(client, dir), { withFileTypes: true })) {
    const name = path.join(dir, item.name)
    const source = path.join(client, name)
    const target = path.join(output, name)
    if (item.isDirectory()) {
      mkdirSync(target)
      stage(name)
    } else if (item.isFile() && sealed.delete(source)) {
      continue
    } else if (item.isFile() && /\.(js|css|woff2?|ttf|otf|png|jpg|jpeg|webp|svg|ico|txt|json|wasm)$/i.test(name)) {
      copyFileSync(source, target)
    } else throw new Error('Unexpected online file: ' + name)
  }
}
for (const dir of ['assets', 'fonts', 'legacy-cards']) {
  mkdirSync(path.join(output, dir))
  if (existsSync(path.join(client, dir))) stage(dir)
}
if (sealed.size || !existsSync(path.join(output, entry))) throw new Error('Incomplete online client')
writeFileSync(path.join(output, 'index.html'), html.replace(entry, '/steam.js'))
writeFileSync(path.join(output, 'steam.js'), '(' + start.toString() + ')(' + JSON.stringify(entry) + ',' + JSON.stringify(version ?? null) + ')')

// Run before the release module reads its destination-specific restrictions.
async function start(entry, version) {
  const shell = document.getElementById('startup-shell')
  const status = shell.querySelector('[role=status]')
  function fail(message) {
    shell.dataset.failed = ''
    status.textContent = message
    shell.querySelector('a').textContent = '重试'
  }
  status.textContent = '正在连接服务器…'
  try {
    const response = await fetch('/api/version?steam=1', {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000)
    })
    if (!response.ok) throw new Error()
    const info = await response.json()
    if (info.game !== 'dimension-summon') return fail('服务器地址有误，请检查 --server 启动选项。')
    if (info.maintenance) return fail('服务器正在维护，请稍后重试。')
    if (version && info.version && version !== info.version)
      return fail('客户端与服务器版本不一致，请检查 Steam 更新或选择匹配的服务器。当前版本 ' + version + '，服务器版本 ' + info.version)
    if (info.restrictions) globalThis.__tsodDestinationRestrictions = info.restrictions
  } catch {
    return fail('暂时无法连接服务器，请检查网络和服务器地址后重试。')
  }
  status.textContent = '正在启动游戏…'
  try { await import(entry) }
  catch { fail('游戏文件加载失败，请在 Steam 中验证游戏文件完整性。') }
}
