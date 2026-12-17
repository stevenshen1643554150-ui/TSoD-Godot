import { onRelease, policy } from '../performancePolicy'
import { uiThemes, type UiThemeId } from '../themes/uiTheme'

// Prepare only the materials used on the 3D felt. Two city themes use a
// photograph in place of a repeating tile. No hall or player art is loaded.
const tiles = import.meta.glob<string>(
  [
    '../../../美术/界面/*/{战场纹理,战场波点,战场钢板,纸张纹理}.svg',
    '../../../美术/界面/{现代都市风,赛博朋克风}/战场质感.jpg',
  ],
  { eager: true, query: '?url', import: 'default' },
)
type Tile = { image: HTMLImageElement; cover: boolean }
const sources = new Map<UiThemeId, { url: string; cover: boolean }>()
for (const [file, url] of Object.entries(tiles)) {
  const id = uiThemes.find(theme => theme.label === file.split('/').at(-2))?.id
  if (id) sources.set(id, { url, cover: file.endsWith('.jpg') })
}
const ready = new Map<UiThemeId, Tile>()
const pending = new Map<UiThemeId, Promise<Tile | undefined>>()

let epoch = 0
onRelease(() => { epoch++; ready.clear() })
function trim() {
  const active = globalThis.document?.documentElement?.dataset?.uiTheme
  if (active && policy().cleanup) {
    for (const id of ready.keys()) if (id !== active) ready.delete(id)
  }
}
if (typeof MutationObserver !== 'undefined' && globalThis.document?.documentElement) {
  new MutationObserver(trim).observe(document.documentElement, { attributes:true, attributeFilter:['data-ui-theme'] })
}

export function loadTile(id: UiThemeId, preload = false) {
  const source = sources.get(id)
  if (!source || ready.has(id)) return Promise.resolve(ready.get(id))
  const request = pending.get(id)
  if (request) return request
  const generation = epoch
  const image = new Image()
  if (preload) image.fetchPriority = 'low'
  image.src = source.url
  const work = image.decode().then(() => {
    const tile = { image, cover: source.cover }
    if (generation === epoch) {
      ready.set(id, tile)
      trim()
    }
    return tile
  }, () => undefined).finally(() => pending.delete(id))
  pending.set(id, work)
  return work
}

export function warmTiles(only?: UiThemeId) {
  const connection = (globalThis.navigator as Navigator & { connection?: { saveData?: boolean } })?.connection
  if (!policy().cards || connection?.saveData) return
  if (only) void loadTile(only, true)
  else for (const id of sources.keys()) void loadTile(id, true)
}

export function readyTile(id: UiThemeId) {
  return ready.get(id)
}
