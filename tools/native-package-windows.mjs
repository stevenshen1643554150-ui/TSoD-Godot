import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { godot, prepareNativeGame, project, root, sdk } from './native-build.mjs'
import { findNativeImage, nativeUpdateKeys, retainNativeImage } from './native-client-releases.mjs'
import { nativeExecutableName } from './native-client-delta.mjs'

const output = join(root, 'dist-native')
const inno = process.env.TSOD_INNO || join(root, '.launcher', 'player-client-build', 'inno', 'ISCC.exe')
const localTemplate = join(sdk, 'windows_release_x86_64.exe')
const template = process.env.TSOD_GODOT_WINDOWS_TEMPLATE || (existsSync(localTemplate) ? localTemplate : '')
const licenseDir = process.env.TSOD_NATIVE_LICENSES || sdk
const licenseFiles = ['Godot-LICENSE.txt', 'Godot-COPYRIGHT.txt', 'Node-LICENSE.txt']
const gameResources = async () => ['project.godot', 'app-icon.png', 'app-icon.ico',
  ...(await readdir(project, { withFileTypes: true }))
    .filter(file => file.isFile() && /\.(gd|gdshader|tscn)$/.test(file.name) && file.name !== 'smoke.gd')
    .map(file => file.name)]

export async function verifyNativePackagingInputs({ online = false, installer = true } = {}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 packaging requires x64 Node.js on Windows.')
  const files = [...(installer ? [inno, join(project, 'windows-installer.iss')] : []),
    ...licenseFiles.map(file => join(licenseDir, file)), ...(await gameResources()).map(file => join(project, file)),
    join(project, 'export_presets.cfg'), join(root, 'tools', 'player-client', 'DimensionSummon.ico')]
  if (online) files.push(join(project, 'launch-online.vbs'))
  if (template) files.push(template)
  if (online && !template) throw Error('未找到 Godot Windows x64 发行模板。')
  await Promise.all(files.map(async file => {
    const info = await stat(file)
    if (!info.isFile() || !info.size) throw Error('发行所需文件无效：' + file)
  }))
}

async function run(executable, args, timeout = 120000) {
  const child = spawn(executable, args, { stdio: 'inherit', windowsHide: true })
  const timer = setTimeout(() => child.kill(), timeout)
  try {
    const [code, signal] = await once(child, 'exit')
    if (code !== 0) throw Error('Packaging command failed: ' + executable + ' (' + (signal ?? code) + ')')
  } finally { clearTimeout(timer) }
}

async function exportNativeImage({ work, gameDir, online, publicKey, report, verify }) {
  const stage = join(work, 'godot-project')
  const rules = join(gameDir, 'tsod-rules')
  await mkdir(stage)
  await mkdir(rules, { recursive: true })
  report('exporting')
  const { outputArt, outputAudio, outputMusic } = await prepareNativeGame(rules, {
    onlineReleaseDirectory: online?.directory, onlineReleaseContent: online?.content,
  })
  await Promise.all([
    ...(await gameResources()).map(file => copyFile(join(project, file), join(stage, file))),
    ...licenseFiles.map(file => copyFile(join(licenseDir, file), join(gameDir, file))),
    cp(outputArt, join(stage, 'generated', 'art'), { recursive: true }),
    cp(outputAudio, join(stage, 'generated', 'audio'), { recursive: true }),
    cp(outputMusic, join(stage, 'generated', 'music'), { recursive: true }),
    copyFile(process.execPath, join(rules, 'node.exe')),
    copyFile(join(root, 'tools', 'player-client', 'DimensionSummon.ico'), join(gameDir, 'DimensionSummon.ico')),
  ])
  if (online) {
    await writeFile(join(rules, 'native-update.json'), JSON.stringify({
      target: 'native-online-windows-x64', version: online.version, publicKey,
    }))
    await writeFile(join(stage, 'generated', 'art', 'online-client.json'), JSON.stringify({
      target: 'native-online-windows-x64', serverUrl: online.serverUrl, version: online.version,
    }))
  }
  const preset = await readFile(join(project, 'export_presets.cfg'), 'utf8')
  await writeFile(join(stage, 'export_presets.cfg'), template
    ? preset.replace('custom_template/release=""', 'custom_template/release=' + JSON.stringify(template.replaceAll('\\', '/')))
    : preset)
  await run(godot, ['--headless', '--path', stage, '--import'])
  const executable = join(gameDir, nativeExecutableName)
  await run(godot, ['--headless', '--path', stage, '--export-release', 'Windows Desktop', executable])
  if (!(await stat(executable)).size) throw Error('Godot produced an empty executable.')
  if (verify) {
    report('verifying')
    await run(executable, ['--headless', '--', '--verify-startup', ...(online ? ['--verify-online-target'] : [])], 24000)
  }
  return executable
}

export async function buildNativeWindows({ verify = false, online, exportOnly = false, archiveOnly = false, report = () => {} } = {}) {
  await verifyNativePackagingInputs({ online: !!online, installer: !exportOnly && !archiveOnly })
  await mkdir(output, { recursive: true })
  const work = await mkdtemp(join(output, exportOnly ? 'online-export-check-' : online ? 'online-windows-x64-' : 'windows-x64-'))
  const gameDir = join(work, '次元召唤')
  let archived = online && !exportOnly ? await findNativeImage(online.version) : undefined
  const keys = online && !exportOnly ? await nativeUpdateKeys({ create: !archived }) : undefined
  if (archived && (archived.serverUrl !== online.serverUrl || keys.publicKey !== archived.publicKey))
    throw Error('此版本已归档，默认联机地址或更新公钥不同。请沿用原归档设置。')
  let executable = archived ? join(archived.image, nativeExecutableName)
    : await exportNativeImage({ work, gameDir, online, publicKey: keys?.publicKey, report, verify })
  if (exportOnly) return { executable }
  if (online && !archived) {
    await retainNativeImage(gameDir, { version: online.version, serverUrl: online.serverUrl, publicKey: keys.publicKey })
    archived = await findNativeImage(online.version)
    executable = join(archived.image, nativeExecutableName)
  }
  if (archiveOnly) return { executable, image: archived.image }
  const installerRoot = online ? join(work, 'install-root') : gameDir
  if (online) {
    await mkdir(join(installerRoot, 'versions'), { recursive: true })
    await Promise.all([
      cp(archived.image, join(installerRoot, 'versions', online.version), { recursive: true }),
      copyFile(join(project, 'launch-online.vbs'), join(installerRoot, 'launch-online.vbs')),
      copyFile(join(root, 'tools', 'player-client', 'DimensionSummon.ico'), join(installerRoot, 'DimensionSummon.ico')),
    ])
  }
  report('packaging')
  await run(inno, ['/Qp', '/DStageDir=' + installerRoot, '/DBuildOutput=' + work,
    ...(online ? ['/DOnlineClient=1', '/DReleaseVersion=' + online.version] : []), join(project, 'windows-installer.iss')])
  const installer = join(work, online ? 'TSOD-Native-Online-Setup-x64.exe' : 'TSOD-Native-Setup-x64.exe')
  if (!(await stat(installer)).size) throw Error('Inno Setup produced an empty installer.')
  return { executable, installer }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { executable, installer } = await buildNativeWindows({ verify: process.argv.includes('--verify') })
  console.log('Game: ' + executable)
  console.log('Installer: ' + installer)
}
