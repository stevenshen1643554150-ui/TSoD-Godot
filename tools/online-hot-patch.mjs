import { clearReleaseState, readReleaseState, writeReleaseState } from './online-release-state.mjs'

const stateName = 'force-release'
export const hotPatchMessage = '服务器正在发布热补丁，请稍候。'
export const hotPatchNoticeMs = 8000

export function readForcedRelease(id) {
  const request = readReleaseState(stateName)
  return id && request?.id === id ? request : undefined
}

export function requestForcedRelease(id, instance) {
  writeReleaseState(stateName, { id, instance })
}

export function clearForcedRelease(id) {
  if (readForcedRelease(id)) clearReleaseState(stateName)
}

export function sendHotPatchPage(req, res) {
  res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '2' })
  if (req.method === 'HEAD') return res.end()
  res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>次元召唤</title>
<style>body{display:grid;place-items:center;min-height:100dvh;margin:0;padding:16px;box-sizing:border-box;background:#0d1828;color:#f2f7ff;font:500 1rem system-ui}main{text-align:center}h1{font-size:clamp(1.25rem,4vw,2rem)}p{color:#c6d9ee}</style>
<main><h1>次元召唤</h1><p role="status">${hotPatchMessage}</p></main>
<script>
try {
  if (localStorage.getItem('dimension-summon.language') === 'en') {
    document.documentElement.lang = 'en'
    document.title = document.querySelector('h1').textContent = 'The Spark of Dimensions'
    document.querySelector('p').textContent = 'The server is applying a hotfix. Please wait.'
  }
} catch {}
async function check() {
  try {
    const response = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (response.ok) {
      const version = await response.json()
      if (version.game === 'dimension-summon' && !version.maintenance) { location.reload(); return }
    }
  } catch {}
  setTimeout(check, 1500)
}
setTimeout(check, 1500)
</script></html>`)
}
