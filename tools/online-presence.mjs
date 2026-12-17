const presenceWindow = 90_000
const lobbyPresenceWindow = 12_000

function tunnelHost(request) {
  const { host, 'cf-ray': ray } = request.headers
  const address = request.socket.remoteAddress
  if (address !== '127.0.0.1' && address !== '::ffff:127.0.0.1') return
  if (typeof host !== 'string' || !/^[a-z0-9-]+\.trycloudflare\.com$/i.test(host) ||
      typeof ray !== 'string' || !/^[a-f0-9]+-[a-z]{3}$/i.test(ray)) return
  return host.toLowerCase()
}

export function createOnlinePresence(now = Date.now) {
  const hosts = new Map()
  const online = new Map()
  function pruneOnline() {
    const cutoff = now() - lobbyPresenceWindow
    for (const [name, lastSeen] of online) if (lastSeen <= cutoff) online.delete(name)
  }
  return {
    seen(request, username) {
      online.set(username, now())
      const host = tunnelHost(request)
      if (!host) return
      let players = hosts.get(host)
      if (!players) hosts.set(host, players = new Map())
      players.set(username, now())
    },
    leave(request, username) {
      online.delete(username)
      const host = tunnelHost(request)
      if (host) hosts.get(host)?.delete(username)
    },
    forget(username) {
      online.delete(username)
      for (const players of hosts.values()) players.delete(username)
    },
    isOnline(username) {
      const lastSeen = online.get(username)
      return lastSeen !== undefined && lastSeen > now() - lobbyPresenceWindow
    },
    counts() {
      const cutoff = now() - presenceWindow
      const result = {}
      for (const [host, players] of hosts) {
        for (const [name, lastSeen] of players) if (lastSeen <= cutoff) players.delete(name)
        if (players.size) result[host] = players.size
        else hosts.delete(host)
      }
      return result
    },
    onlineCount() {
      pruneOnline()
      return online.size
    },
    onlinePlayers() {
      pruneOnline()
      return [...online.keys()]
    },
  }
}
