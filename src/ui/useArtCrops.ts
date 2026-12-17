import { useCallback, useEffect, useState } from 'react'
import { pendingArtCropKey } from '../data/artCropStorage'

type Crops<Surface extends string, Crop> = Partial<Record<string, Partial<Record<Surface, Crop>>>>
type Edits<Surface extends string, Crop> = Crops<Surface, Crop | null>

export type ArtCropSave = {
  pending: boolean; busy: boolean; diskError: boolean; draftError: boolean; save: () => Promise<boolean>
}
export const emptyArtCropSave: ArtCropSave = { pending: false, busy: false, diskError: false, draftError: false, save: async () => true }

function applyCrops<Surface extends string, Crop>(base: Crops<Surface, Crop>, edits: Edits<Surface, Crop>) {
  const result: Crops<Surface, Crop> = Object.assign(Object.create(null), base)
  for (const [id, surfaces] of Object.entries(edits)) {
    if (!surfaces || typeof surfaces !== 'object') continue
    const next: Partial<Record<Surface, Crop>> = { ...result[id] }
    for (const surface of Object.keys(surfaces) as Surface[]) {
      const value = surfaces[surface]
      if (value == null) delete next[surface]
      else next[surface] = value
    }
    if (Object.keys(next).length) result[id] = next
    else delete result[id]
  }
  return result
}

function matchingCrop(saved: unknown, edit: unknown) {
  if (saved === edit) return true
  return !!saved && typeof saved === 'object' && !!edit && typeof edit === 'object' &&
    Object.entries(edit).every(([field, value]) => Object.is(Reflect.get(saved, field), value))
}

function readDraft<Surface extends string, Crop>(key: string): Edits<Surface, Crop> {
  const draft = JSON.parse(localStorage.getItem(pendingArtCropKey(key)) ?? '{}')
  return draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {}
}

export function useArtCrops<Surface extends string, Crop extends object>(scope: 'units' | 'skins' | 'cards', key: string,
  read: () => Crops<Surface, Crop>) {
  const [journal] = useState(() => {
    let edits: Edits<Surface, Crop> = {}
    try { edits = readDraft(key) }
    catch { /* The crop cache can still be loaded. */ }
    // Older versions cached the live preview alongside the draft. Seed only unrelated values.
    const draftKeys = Object.fromEntries(Object.entries(edits).flatMap(([id, surfaces]) => surfaces && typeof surfaces === 'object'
      ? [[id, Object.fromEntries(Object.keys(surfaces).map(surface => [surface, null]))]] : [])) as Edits<Surface, Crop>
    return { edits, saved: applyCrops(read(), draftKeys), inFlight: undefined as Promise<boolean> | undefined, draftCached: true }
  })
  const [crops, setCrops] = useState(() => applyCrops(journal.saved, journal.edits))
  const [busy, setBusy] = useState(true)
  const [diskError, setDiskError] = useState(false)
  const [draftError, setDraftError] = useState(false)

  const cacheDraft = useCallback(() => {
    try {
      const draftKey = pendingArtCropKey(key)
      if (Object.keys(journal.edits).length) localStorage.setItem(draftKey, JSON.stringify(journal.edits))
      else localStorage.removeItem(draftKey)
      journal.draftCached = true
      setDraftError(false)
    } catch {
      journal.draftCached = false
      setDraftError(true)
    }
  }, [journal, key])

  const currentDraft = useCallback(() => {
    try {
      const stored = readDraft<Surface, Crop>(key)
      if (journal.draftCached) return stored
      for (const [id, surfaces] of Object.entries(journal.edits)) stored[id] = { ...stored[id], ...surfaces }
      return stored
    } catch { return journal.edits }
  }, [journal, key])

  const sync = useCallback(function syncFromDisk(commit: boolean): Promise<boolean> {
    if (journal.inFlight) return journal.inFlight
    setBusy(true)
    const sent: Edits<Surface, Crop> = commit ? currentDraft() : {}
    journal.inFlight = (async () => {
      try {
        const response = await fetch('/__local-art-crops', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, seed: journal.saved, edits: sent }),
          signal: AbortSignal.timeout(10_000) })
        if (!response.ok) throw new Error('取景保存失败。')
        const saved = await response.json() as Edits<Surface, Crop>
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('取景保存回执无效。')
        for (const [id, surfaces] of Object.entries(sent)) {
          for (const [surface, crop] of Object.entries(surfaces ?? {})) {
            if (!matchingCrop(saved[id]?.[surface as Surface], crop)) throw new Error('部分取景未写入。')
          }
        }
        const unsent: Edits<Surface, Crop> = Object.create(null)
        for (const [id, surfaces] of Object.entries(currentDraft())) {
          if (!surfaces || typeof surfaces !== 'object') continue
          const remaining = (Object.keys(surfaces) as Surface[]).filter(surface =>
            !matchingCrop(surfaces[surface], sent[id]?.[surface]))
          if (remaining.length) {
            const windows: Partial<Record<Surface, Crop | null>> = {}
            for (const surface of remaining) windows[surface] = surfaces[surface]
            unsent[id] = windows
          }
        }
        journal.edits = unsent
        journal.saved = applyCrops({}, saved)
        setCrops(applyCrops(journal.saved, unsent))
        try { localStorage.setItem(key, JSON.stringify(journal.saved)) }
        catch { /* The installation copy is already saved. */ }
        if (commit) cacheDraft()
        setDiskError(false)
        return true
      } catch {
        setDiskError(true)
        return false
      } finally {
        journal.inFlight = undefined
        setBusy(false)
      }
    })()
    return journal.inFlight
  }, [cacheDraft, currentDraft, journal, key, scope])

  useEffect(() => {
    void sync(false)
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || (event.key !== key && event.key !== pendingArtCropKey(key))) return
      if (event.key === key) journal.saved = read()
      journal.edits = currentDraft()
      setCrops(applyCrops(journal.saved, journal.edits))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [currentDraft, journal, key, read, sync])

  const persistence: ArtCropSave = { pending: Object.keys(journal.edits).length > 0, busy, diskError, draftError, save: () => sync(true) }
  return { crops, persistence, update(id: string, surface: Surface, value?: Crop) {
    const edit = { [id]: { [surface]: value ?? null } } as Edits<Surface, Crop>
    const latest = currentDraft()
    const previous = Object.hasOwn(latest, id) ? latest[id] : undefined
    journal.edits = { ...latest, [id]: { ...previous, ...edit[id] } }
    setCrops(applyCrops(journal.saved, journal.edits))
    cacheDraft()
  } }
}
