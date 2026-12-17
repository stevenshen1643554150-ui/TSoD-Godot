import type { BatchTrainingCheckpoint } from '../engine/deckTactics.worker'

const database = 'tsod.batch-training'
const storeName = 'checkpoints'
const key = 'current'

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(mode: IDBTransactionMode,
  update: (checkpoint: BatchTrainingCheckpoint | undefined, store: IDBObjectStore) => T): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = mode === 'readwrite' ? db.transaction(storeName, mode, { durability: 'strict' }) : db.transaction(storeName)
      const store = tx.objectStore(storeName)
      const request = store.get(key)
      let result: T
      let failure: unknown
      request.onsuccess = () => {
        try {
          const current = request.result as BatchTrainingCheckpoint | undefined
          if (current && (current.version !== 1 || !current.request?.batchId ||
              current.training?.length !== current.request.decks?.length)) throw Error('整批训练存档无法读取。')
          result = update(current, store)
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure ?? tx.error ?? Error('整批训练进度保存失败。'))
    })
  } finally { db.close() }
}

export const readBatchTraining = () => transaction('readonly', current => current)

export function writeBatchTraining(next: BatchTrainingCheckpoint) {
  return transaction('readwrite', (current, store) => {
    const previous = current?.request.batchId === next.request.batchId && current.revision === next.revision - 1
    if (next.revision === 0 ? !!current : !previous) throw Error('该批次已经在其他窗口保存，请刷新后继续。')
    store.put(next, key)
  })
}

export function clearBatchTraining<T = void>(checkpoint: BatchTrainingCheckpoint, commit?: () => T) {
  return transaction('readwrite', (current, store) => {
    if (!current && !commit) return
    if (!current || current.request.batchId !== checkpoint.request.batchId || current.revision !== checkpoint.revision) {
      throw Error('该批次已经在其他窗口保存，请刷新后继续。')
    }
    const result = commit?.()
    store.delete(key)
    return result
  })
}
