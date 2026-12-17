import { useSyncExternalStore } from 'react'
import { englishUi } from './translations/englishUi'
import { battleEnglish } from './translations/battleEnglish'
import { secondaryEnglish } from './translations/secondaryEnglish'
import { supplementalEnglish } from './translations/supplementalEnglish'
import { hintEnglish } from './translations/hintEnglish'
import { playerUiEnglish } from './translations/playerUiEnglish'
import { challengeEnglish } from './translations/challengeEnglish'
import { developmentEnglish } from './translations/developmentEnglish'

export const englishMessages = { ...englishUi, ...battleEnglish, ...secondaryEnglish, ...supplementalEnglish, ...hintEnglish,
  ...playerUiEnglish, ...challengeEnglish, ...developmentEnglish }

export type GameLanguage = 'zh-CN' | 'en'

const storageKey = 'dimension-summon.language'
const listeners = new Set<() => void>()

function readLanguage(): GameLanguage {
  try { return localStorage.getItem(storageKey) === 'en' ? 'en' : 'zh-CN' }
  catch { return 'zh-CN' }
}

let language = readLanguage()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const currentLanguage = () => language
export const useLanguage = () => useSyncExternalStore(subscribe, currentLanguage)

export function applyLanguage(online: boolean) {
  document.documentElement.lang = language
  document.title = (online ? '' : language === 'en' ? '[Local and Tester] ' : '【本地和测试员】') +
    (language === 'en' ? 'The Spark of Dimensions' : '次元召唤')
}

export function setLanguage(next: GameLanguage) {
  if (next === language) return
  language = next
  try { localStorage.setItem(storageKey, next) } catch { /* Keep the choice for this session. */ }
  for (const listener of listeners) listener()
}

export function t(source: string, values?: Record<string, string | number | undefined>) {
  const message = language === 'en' && Object.hasOwn(englishMessages, source) ? englishMessages[source] : source
  return values ? message.replace(/\{([\w]+)\}/g, (part, key: string) => String(values[key] ?? part)) : message
}
