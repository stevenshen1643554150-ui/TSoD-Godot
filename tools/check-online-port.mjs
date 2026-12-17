import { createServer } from 'node:net'
import { localNetworkAddresses, onlineAddress, openOnlinePage } from './online-address.mjs'
import { readOnlinePortSettings } from './online-port.mjs'

const { port } = readOnlinePortSettings()
const host = process.env.TSOD_BIND ?? '127.0.0.1'
const probe = createServer()

probe.once('error', async error => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open-existing')) {
    const wildcard = host === '0.0.0.0' || host === '::'
    const addresses = wildcard ? [...localNetworkAddresses().slice(0, 1), host] : [host]
    for (const address of addresses) {
      try {
        const url = onlineAddress(address, port)
        const options = { signal: AbortSignal.timeout(2500) }
        const response = await fetch(new URL('/api/version', url), options)
        if (!response.ok) continue
        const version = await response.json()
        if (version.game !== 'dimension-summon' &&
          !(typeof version.pending === 'boolean' && /<title>\s*次元召唤/.test(await (await fetch(url, options)).text()))) continue
        if (wildcard && address === host) console.log('The current server is reachable by loopback. Restart it to apply LAN mode.')
        openOnlinePage(url.hostname.replace(/^\[|\]$/g, ''), port)
        process.exitCode = 2
        return
      } catch { /* A different service may be using this address. */ }
    }
  }
  console.error(error.code === 'EADDRINUSE'
    ? 'Online port ' + port + ' is already in use. Close the existing online server before rebuilding.'
    : 'Unable to use online port ' + port + ': ' + error.message)
  process.exitCode = 1
})
probe.listen(port, host, () => probe.close())
