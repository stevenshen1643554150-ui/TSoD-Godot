import type { AiExperienceSnapshot } from '../engine/aiExperience'

export type TeamTrainingSave = { games: number; experience: AiExperienceSnapshot; revision?: number }
const store = 'modes'
const classicModeKey = 'casual'

async function openTeamTraining() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('tsod.team-training', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function readTeamTraining(): Promise<TeamTrainingSave | undefined> {
  const db = await openTeamTraining()
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(classicModeKey)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}

export async function saveTeamTraining(data: TeamTrainingSave, expected?: TeamTrainingSave): Promise<TeamTrainingSave> {
  const db = await openTeamTraining()
  const updated = { ...data, revision: (expected?.revision ?? 0) + 1 }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite')
      const storage = tx.objectStore(store)
      const previous = storage.get(classicModeKey)
      previous.onsuccess = () => {
        const saved: TeamTrainingSave | undefined = previous.result
        if (saved?.games !== expected?.games || saved?.revision !== expected?.revision) tx.abort()
        else storage.put(updated, classicModeKey)
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('该模式的 2v2 经验已在别处更新，请重新开始。'))
    })
    return updated
  } finally { db.close() }
}
