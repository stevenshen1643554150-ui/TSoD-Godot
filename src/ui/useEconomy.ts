import { useCallback, useEffect, useState } from 'react'
import { economyStorageKey, readEconomy, writeEconomy, type Economy } from '../data/economy'
import type { PlayerSkinRegistry } from '../data/playerSkins'

export type UpdateEconomy = <T>(update: (current: Economy) => { next: Economy; result: T }) => Promise<T>
export type TransactEconomy = <T>(run: (current: Economy, save: (next: Economy) => void) => T) => Promise<T>

export function useEconomy(registry: PlayerSkinRegistry) {
  const [economy, setEconomy] = useState(() => readEconomy(registry))
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === economyStorageKey || event.key === null) setEconomy(readEconomy(registry))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [registry])

  const transactEconomy: TransactEconomy = useCallback(async function transactEconomy<T>(
    run: (current: Economy, save: (next: Economy) => void) => T,
  ) {
    const commit = () => {
      const current = readEconomy(registry)
      return run(current, next => {
        if (next !== current) {
          try { writeEconomy(localStorage, next) }
          catch { throw new Error('无法保存金币与广场进度。') }
        }
        setEconomy(next)
      })
    }
    // The timer and purchases in other tabs share the same local balance.
    return navigator.locks ? navigator.locks.request(economyStorageKey, commit) : commit()
  }, [registry])

  const updateEconomy: UpdateEconomy = useCallback(update => transactEconomy((current, save) => {
    const { next, result } = update(current)
    save(next)
    return result
  }), [transactEconomy])
  return { economy, updateEconomy, transactEconomy }
}
