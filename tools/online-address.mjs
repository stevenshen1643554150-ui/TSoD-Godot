import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'

export function onlineAddress(host, port) {
  const address = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host
  return new URL('http://' + (address.includes(':') ? '[' + address + ']' : address) + ':' + port + '/')
}

export function localNetworkAddresses() {
  const interfaces = Object.entries(networkInterfaces())
  const wiredOrWireless = (name) => /^(wi-?fi|wlan|ethernet|以太网)$/i.test(name)
  interfaces.sort(([left], [right]) => Number(wiredOrWireless(right)) - Number(wiredOrWireless(left)))
  return [...new Set(interfaces.flatMap(([, entries]) => (entries ?? [])
    .filter(item => !item.internal && item.family === 'IPv4' && !item.address.startsWith('169.254.'))
    .map(item => item.address)))]
}

export function openOnlinePage(host, port) {
  const addresses = host === '0.0.0.0' || host === '::' ? localNetworkAddresses() : []
  const url = onlineAddress(addresses[0] ?? host, port).href
  console.log('Open the online game: ' + url)
  for (const address of addresses) {
    console.log('Open from another device on your network: ' + onlineAddress(address, port).href)
  }
  if (process.platform !== 'win32' || process.env.BROWSER === 'none') return
  const launcher = fileURLToPath(new URL('./game-launcher.ps1', import.meta.url))
  const desktop = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launcher, '-Action', 'Open',
    '-Target', 'Online', '-ServerUrl', url], { stdio: 'inherit', windowsHide: true })
  desktop.on('error', () => console.error('Could not start the desktop game client.'))
  desktop.unref()
}
