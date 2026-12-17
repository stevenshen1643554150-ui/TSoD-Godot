import { spawn } from 'node:child_process'
import { readFile, readdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { snapshotUpdateInputs } from './server-update-package.mjs'

const publicFields = [
  'version', 'decks', 'skins', 'removedSkinIds', 'skinOrder', 'times', 'crops', 'restrictions',
  'challenges', 'challengePages', 'deckTools', 'activity', 'arenaTrainingOpen', 'matchRewards',
  'missionRewards', 'effectAssignments', 'cardText', 'plaza',
]
const officialAddress = /tsod\.app|[a-f0-9]{32}\.r2\.cloudflarestorage\.com/i
const textFile = /\.(?:json|js|mjs|html|tsx?|md|cs|ps1|txt|css|bat|vbs|iss)$/i
const excludeSource = /(?:^|\/)(?:player-accounts|credentials?|secrets?)(?:\/|\.|$)|\.(?:test\.[^/]+|pem|pfx|key|log|tmp)$/i

export function privateServerContent(published, id) {
  if (!/^\d{14}$/.test(published?.version ?? '')) throw new Error('请先发布并启用一个联机版本，再生成私服开服包。')
  return { id, ...Object.fromEntries(publicFields.filter(key => Object.hasOwn(published, key)).map(key => [key, published[key]])) }
}

const instructions = `# 次元召唤私服开服包

1. 在 Windows 主机安装 Node.js 24 LTS x64，完整解压 TSoD 目录，双击「启动次元召唤.vbs」。
2. 在服务控制台启动「联机服务器」。首次启动需要联网安装 npm 依赖。点「打开客户端」测试本机联机端，默认地址为 http://127.0.0.1:5180/。
3. 要让外网玩家加入，安装 cloudflared 后可启动控制台的「Cloudflare 临时隧道」。也可以用自己的域名和反向代理或固定隧道，转发到上一步的本机地址。联机端默认只监听本机。
4. 公网入口可用后，把自己的网址（例如 https://game.example.com/）填进控制台的「自定义联机地址」，点「保存并复制」。玩家可以用浏览器打开网址，也可以在 Steam 启动选项或客户端快捷方式的「目标」末尾添加 --server=https://game.example.com/。填写地址不会自动配置 DNS、开放端口或创建隧道。
5. 只在局域网玩时，在命令提示符中运行 start-online.bat --lan，让同网玩家访问服务器的局域网 IP 和联机端口。

首次开服会建立空的 player-accounts。这个服的账号和进度独立保存，服主可以备份这个目录。

本地测试端只供服主本机管理。需要改端口时，在「开发测试 → 联机发布 → 私服端口」停服后保存。游戏素材默认由你的私服提供。

双击「一键清理垃圾.bat」可查看并清理旧发布和测试缓存，保留当前版、上一版、待发布版、玩家存档和本地备份。
`

async function assertNoOfficialAddresses(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) await assertNoOfficialAddresses(file)
    else if (textFile.test(entry.name) && officialAddress.test(await readFile(file, 'utf8'))) {
      throw new Error('发现官方域名或 R2 地址，已停止生成私服包。文件：' + path.relative(directory, file))
    }
  }
}

export async function stagePrivateServer(project, job) {
  await snapshotUpdateInputs(project, undefined, job, name => !excludeSource.test(name))
  const root = path.join(job, 'TSoD')
  await rename(path.join(job, 'source'), root)
  const player = path.join(root, 'tools', 'player-client', 'PlayerClient.cs')
  const source = (await readFile(player, 'utf8'))
    .replace(/^        private static readonly Uri OfficialServer = .+;\r?\n/m, '')
    .replace('ShowAddress(!connected || !SameServer(server, OfficialServer));', 'ShowAddress(!connected);')
  if (/\bOfficialServer\b/.test(source)) throw new Error('无法移除微端的官方服务器地址。')
  await writeFile(player, source)
  const builder = path.join(root, 'tools', 'build-player-client.ps1')
  const builderSource = (await readFile(builder, 'utf8')).replace(/^\$defaultServerUrl = .*$/m, "$defaultServerUrl = ''")
  await writeFile(builder, builderSource)
  await writeFile(path.join(root, 'README.md'), instructions)
  return root
}

export async function makePrivateServerZip({ job, root, content, output }) {
  await writeFile(path.join(root, 'online-releases', 'active.json'), JSON.stringify({ id: content.id, activation: 'manual' }))
  await assertNoOfficialAddresses(root)
  const stagedZip = path.join(job, 'private-server.zip')
  await new Promise((resolve, reject) => {
    const archive = spawn('tar.exe', ['-a', '-cf', stagedZip, '-C', job, 'TSoD'], { windowsHide: true })
    let detail = ''
    archive.stderr.on('data', chunk => { detail = (detail + chunk).slice(-2000) })
    archive.once('error', () => reject(new Error('无法启动 Windows 自带的 tar.exe。')))
    archive.once('close', code => code === 0 ? resolve() : reject(new Error(detail || '生成私服 ZIP 失败。')))
  })
  await rename(stagedZip, output)
}
