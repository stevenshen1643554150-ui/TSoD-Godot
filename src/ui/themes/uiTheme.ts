export const uiThemes = [
  { id: 'sci-fi', label: '次元召唤科幻风', ready: true },
  { id: 'armored', label: '武装风', ready: true },
  { id: 'paper', label: '简约风', ready: true },
  { id: 'pixel', label: '像素风', ready: true },
  { id: 'cute', label: '粉嫩可爱风', ready: true },
  { id: 'dark-magic', label: '暗黑魔法风', ready: true },
  { id: 'chinese-classical', label: '中式古典风', ready: true },
  { id: 'european-classical', label: '欧式古典风', ready: true },
  { id: 'summer-beach', label: '夏日海滩风', ready: true },
  { id: 'winter-snow', label: '冬日雪季风', ready: true },
  { id: 'christmas', label: '圣诞主题', ready: true },
  { id: 'halloween', label: '万圣主题', ready: true },
  { id: 'valentines', label: '情人节主题', ready: true },
  { id: 'rainy-courtyard', label: '梅雨庭院', ready: true },
  { id: 'modern-city', label: '现代都市风', ready: true },
  { id: 'cyberpunk', label: '赛博朋克风', ready: true },
] as const

export type UiThemeId = (typeof uiThemes)[number]['id']

const themeStorageKey = 'tsod.ui-theme'
const randomThemeStorageKey = 'tsod.ui-theme.random-on-load'
const defaultTheme = uiThemes[0].id
const availableThemes = uiThemes.filter(theme => theme.ready)
const themeWithId = (id?: string | null) => availableThemes.find(theme => theme.id === id)?.id

function savedUiTheme() {
  try { return themeWithId(localStorage.getItem(themeStorageKey)) ?? defaultTheme }
  catch { return defaultTheme }
}

export function readUiTheme() {
  const active = typeof document === 'undefined' ? undefined : document.documentElement.dataset.uiTheme
  return themeWithId(active) ?? savedUiTheme()
}

export function randomUiThemeOnLoad() {
  try { return localStorage.getItem(randomThemeStorageKey) === 'true' }
  catch { return false }
}

function setRandomUiThemeOnLoad(enabled: boolean) {
  try { localStorage.setItem(randomThemeStorageKey, String(enabled)) }
  catch { /* Keep the displayed theme available without storage. */ }
}

function randomTheme(exclude?: UiThemeId) {
  const choices = exclude ? availableThemes.filter(theme => theme.id !== exclude) : availableThemes
  return choices[Math.floor(Math.random() * choices.length)].id
}

// An impact owns the current table until its last draw. Keep the selection
// responsive, but avoid rebuilding the whole scene in the middle of a hit.
const impacts = new Set<object>()
const listeners = new Set<() => void>()
let pending: UiThemeId | undefined
let selectionFrame: number | undefined
let deadline: ReturnType<typeof setTimeout> | undefined

export function pendingUiTheme() { return pending }
export function subscribePendingTheme(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function commitTheme() {
  if (selectionFrame !== undefined) cancelAnimationFrame(selectionFrame)
  selectionFrame = undefined
  clearTimeout(deadline)
  deadline = undefined
  if (pending && pending !== document.documentElement.dataset.uiTheme) document.documentElement.dataset.uiTheme = pending
  pending = undefined
  listeners.forEach(listener => listener())
}

function requestTheme(id: UiThemeId, previewSelection: boolean) {
  pending = id
  if (id === readUiTheme()) return commitTheme()
  // Let the battle picker paint the check mark before changing inherited
  // styles for all four seats. Rapid choices share a single pending frame.
  if (previewSelection && !impacts.size && typeof requestAnimationFrame === 'function') {
    selectionFrame ??= requestAnimationFrame(() => {
      selectionFrame = requestAnimationFrame(() => {
        selectionFrame = undefined
        if (!impacts.size) commitTheme()
      })
    })
  } else if (!impacts.size) return commitTheme()
  // Sustained hits must not leave the setting queued indefinitely.
  deadline ??= setTimeout(commitTheme, 800)
  listeners.forEach(listener => listener())
}

export function holdImpactTheme(owner: object) {
  impacts.add(owner)
}

export function releaseImpactTheme(owner: object) {
  if (impacts.delete(owner) && !impacts.size && pending && selectionFrame === undefined) commitTheme()
}

export function applyUiTheme() {
  const id = randomUiThemeOnLoad() ? randomTheme() : savedUiTheme()
  document.documentElement.dataset.uiTheme = id
}

export function selectRandomUiTheme(previewSelection = false) {
  const theme = randomTheme(pending ?? readUiTheme())
  setRandomUiThemeOnLoad(true)
  requestTheme(theme, previewSelection)
  return theme
}

export function saveUiTheme(id: UiThemeId, previewSelection = false) {
  const theme = themeWithId(id)
  if (!theme) return false
  setRandomUiThemeOnLoad(false)
  requestTheme(theme, previewSelection)
  try { localStorage.setItem(themeStorageKey, theme) } catch { /* The selected theme still applies to this page. */ }
  return true
}
