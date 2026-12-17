import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import path from 'node:path'
import { projectRoot } from './online-release-state.mjs'

export function installerServerUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('默认联机地址格式无效。')
  if (!value.trim()) return ''
  let url
  try { url = new URL(value.trim()) } catch { throw new Error('请输入完整的 HTTP 或 HTTPS 联机地址。') }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
    throw new Error('默认联机地址必须使用 HTTP 或 HTTPS，且不能包含账号密码。')
  }
  return url.href
}

export function buildPlayerInstaller({ assetsDirectory, outputDirectory }, progress) {
  const script = path.join(projectRoot, 'tools', 'build-player-client.ps1')
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-ReportProgress',
    '-AssetsDirectory', assetsDirectory,
    ...(outputDirectory ? ['-OutputDirectory', outputDirectory] : [])]
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, { cwd: projectRoot, windowsHide: true })
    let detail = ''
    let result
    const append = line => { detail = (detail + line + '\n').slice(-4000) }
    createInterface({ input: child.stdout }).on('line', line => {
      const step = /^TSOD_INSTALLER_PHASE (sealing|compiling|packaging)$/.exec(line)?.[1]
      if (step) return progress(step)
      const prefix = 'TSOD_INSTALLER_RESULT '
      if (line.startsWith(prefix)) {
        try { result = JSON.parse(line.slice(prefix.length)) }
        catch { append('无法读取安装包构建结果。') }
      } else append(line)
    })
    child.stderr.setEncoding('utf8').on('data', append)
    child.once('error', reject)
    child.once('close', code => {
      if (code === 0 && result?.Installer && result.SteamDepot && /^[0-9]{14}$/.test(result.Version)) resolve(result)
      else reject(new Error(detail.trim() || '安装包构建未完成。'))
    })
  })
}
