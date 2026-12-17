import { basename, resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { installerServerUrl } from './local-player-installer.mjs'
import { projectRoot, readJson, readReleaseState, releaseDirectory, validRelease } from './online-release-state.mjs'
import { buildNativeWindows, verifyNativePackagingInputs } from './native-package-windows.mjs'
import { verifyUpdateSource } from './server-update-package.mjs'

const target = 'native-online-windows-x64'
const { values } = parseArgs({ options: {
  'release-dir': { type: 'string' },
  'release-version': { type: 'string' },
  'update-id': { type: 'string' },
  'server-url': { type: 'string', default: '' },
  check: { type: 'boolean', default: false },
  'verify-export': { type: 'boolean', default: false },
  'archive-native': { type: 'boolean', default: false },
} })

const updateId = values['update-id']
let directory, content
if (updateId) {
  const target = readReleaseState('native-update-target')
  const update = readReleaseState('server-update-package')
  if (!validRelease(updateId) || update?.id !== updateId || target?.id !== updateId ||
      target.content?.id !== updateId || target.version !== target.content.version || target.version !== update.version)
    throw Error('所选 VPS 更新包已变化，请刷新后重试。')
  await verifyUpdateSource(projectRoot, target.baseline)
  content = target.content
} else {
  directory = resolve(values['release-dir'] ?? '')
  const id = basename(directory)
  if (!validRelease(id) || resolve(releaseDirectory(id)) !== directory) throw Error('联机发行目录无效。')
  content = readJson(join(directory, 'content.json'))
}
const version = content?.version
if (!version || version !== values['release-version']) throw Error('联机发行版本已变化。')
if (!/^\d{14}$/.test(version)) throw Error('联机发行版本号格式无效。')
const serverUrl = installerServerUrl(values['server-url'])
if (serverUrl && new URL(serverUrl).origin + '/' !== serverUrl) throw Error('默认联机地址只能填写服务器根地址。')

if (values.check) {
  await verifyNativePackagingInputs({ online: true })
  console.log('TSOD_NATIVE_ONLINE_INSTALLER_CHECK ' + JSON.stringify({ target, version }))
} else {
  const result = await buildNativeWindows({
    verify: true,
    online: { directory, content: updateId ? content : undefined, version, serverUrl },
    exportOnly: values['verify-export'],
    archiveOnly: values['archive-native'],
    report: step => console.log('TSOD_NATIVE_ONLINE_INSTALLER_PHASE ' + step),
  })
  const marker = values['verify-export'] ? 'TSOD_NATIVE_ONLINE_EXPORT_VERIFIED ' : 'TSOD_NATIVE_ONLINE_INSTALLER_RESULT '
  console.log(marker + JSON.stringify({ target, ...result }))
}
