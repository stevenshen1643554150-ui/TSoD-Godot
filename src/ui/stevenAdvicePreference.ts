import { useSyncExternalStore } from 'react'

const key = 'tsod.steven-advice'
const changed = 'tsod:steven-advice'

function read() {
  try { return localStorage.getItem(key) === 'true' }
  catch { return false }
}

function subscribe(update: () => void) {
  const storageChanged = (event: StorageEvent) => { if (event.key === key || event.key === null) update() }
  window.addEventListener('storage', storageChanged)
  window.addEventListener(changed, update)
  return () => {
    window.removeEventListener('storage', storageChanged)
    window.removeEventListener(changed, update)
  }
}

export function setStevenAdvice(enabled: boolean) {
  localStorage.setItem(key, String(enabled))
  window.dispatchEvent(new Event(changed))
}

export const useStevenAdvice = () => useSyncExternalStore(subscribe, read, () => false)
