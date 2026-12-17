import { t } from './language'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { orderPlayerSkins, parsePlayerSkinRegistration, playerSkinRegistrationRecord, playerSkinRegistryStorageKey,
  publishedPlayerSkins, publishedSkinOrder, registerPlayerSkin, unregisterPlayerSkin, writePlayerSkinRegistry,
  type PlayerSkinRegistry } from '../data/playerSkins'
import { requestOnlinePublisher } from './requestOnlinePublisher'

type RegistrationStatus = 'checking' | 'ready' | 'unavailable'
type Registration = ReturnType<typeof parsePlayerSkinRegistration>
type Snapshot = { revision: string | null; registration: unknown }
const emptyRegistration = parsePlayerSkinRegistration(null)

function savedRegistration() {
  try {
    const raw = localStorage.getItem(playerSkinRegistryStorageKey)
    if (raw === null) return
    const record = JSON.parse(raw)
    const hasEntries = Array.isArray(record) ? record.length > 0 : [record?.skins, record?.removedIds, record?.order]
      .some(entries => Array.isArray(entries) && entries.length > 0)
    if (hasEntries) return parsePlayerSkinRegistration(record)
  } catch { return undefined }
}

const RegistryContext = createContext({
  registry: publishedPlayerSkins,
  removedIds: [] as readonly string[],
  skinOrder: publishedSkinOrder as readonly string[],
  registrationStatus: 'ready' as RegistrationStatus,
  register: async (_file: string, _name: string) => {},
  unregister: async (_id: string) => {},
  reorder: async (_order: readonly string[]) => {},
  sync: async () => {},
})

export function usePlayerSkinRegistry() { return useContext(RegistryContext) }

export function PlayerSkinRegistryProvider({ children }: { children: ReactNode }) {
  const [saved, setRegistration] = useState(savedRegistration)
  const [registrationStatus, setStatus] = useState<RegistrationStatus>('checking')
  const revision = useRef<string | null>(null)
  const syncVersion = useRef(0)
  const saving = useRef(false)

  const apply = useCallback((next: Registration, nextRevision: string | null) => {
    revision.current = nextRevision
    setRegistration(current => JSON.stringify(current) === JSON.stringify(next) ? current : next)
    if (nextRevision !== null) {
      try { writePlayerSkinRegistry(localStorage, next.registry, next.removedIds, next.skinOrder) }
      catch { /* The project snapshot remains available even when browser storage is blocked. */ }
    }
    setStatus('ready')
  }, [])

  const sync = useCallback(async () => {
    if (saving.current) return
    const version = ++syncVersion.current
    const local = savedRegistration()
    const seed = local && playerSkinRegistrationRecord(local.registry, local.removedIds, local.skinOrder)
    try {
      const snapshot = await requestOnlinePublisher<Snapshot>({ command: 'skin-registration-backup', seed })
      if (version !== syncVersion.current) return
      apply(snapshot.registration ? parsePlayerSkinRegistration(snapshot.registration) : local ?? emptyRegistration, snapshot.revision)
    } catch {
      if (version === syncVersion.current) setStatus('unavailable')
    }
  }, [apply])

  useEffect(() => {
    const refresh = () => void sync()
    function storageChanged(event: StorageEvent) {
      if (event.key === playerSkinRegistryStorageKey || event.key === null) refresh()
    }
    refresh()
    window.addEventListener('storage', storageChanged)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      syncVersion.current++
      window.removeEventListener('storage', storageChanged)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [sync])

  async function save(next: PlayerSkinRegistry, deleted: string[], order: readonly string[]) {
    if (registrationStatus !== 'ready' || saving.current) throw new Error('正在处理皮肤登记，请稍后重试。')
    saving.current = true
    syncVersion.current++
    try {
      const record = playerSkinRegistrationRecord(next, deleted, orderPlayerSkins(next, order).map(skin => skin.id))
      const snapshot = await requestOnlinePublisher<Snapshot>({ command: 'save-skin-registration', revision: revision.current, registration: record })
      apply(parsePlayerSkinRegistration(snapshot.registration), snapshot.revision)
    } catch (error) {
      saving.current = false
      await sync()
      throw error
    } finally {
      saving.current = false
    }
  }

  async function register(file: string, name: string) {
    if (!saved) return
    const next = registerPlayerSkin(saved.registry, file, name)
    await save(next, saved.removedIds.filter(id => id !== next.at(-1)?.id), saved.skinOrder)
  }

  async function unregister(id: string) {
    if (!saved) return
    await save(unregisterPlayerSkin(saved.registry, id), [...new Set([...saved.removedIds, id])], saved.skinOrder)
  }

  async function reorder(order: readonly string[]) {
    if (!saved) return
    await save(saved.registry, saved.removedIds, order)
  }

  return <RegistryContext.Provider value={{ ...(saved ?? emptyRegistration), registrationStatus, register, unregister, reorder, sync }}>
    {registrationStatus === 'checking' ? <main className="lobby"><p role="status">{t("正在读取皮肤登记…")}</p></main>
      : saved ? children : <main className="lobby">
        <p role="alert">{t("无法读取皮肤登记。")}</p>
        <button type="button" className="lobby-button quiet" onClick={() => { setStatus('checking'); void sync() }}>{t("重试读取")}</button>
      </main>}
  </RegistryContext.Provider>
}
