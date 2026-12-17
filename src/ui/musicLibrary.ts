const files = import.meta.glob<string>([
  '../../音乐音效/音乐/**/*.{mp3,wav,m4a,aac,ogg,oga,opus,flac,weba,MP3,WAV,M4A,AAC,OGG,OGA,OPUS,FLAC,WEBA}',
], { eager: true, query: '?url', import: 'default' })

export const audioAccept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba'
const extension = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba)$/i
const trackTitle = (name: string) => name.replace(extension, '') || name
export type StoredTrack = { id: string; name: string; file: File }
export type MusicTrack = { id: string; name: string; url: string } | StoredTrack

export function shuffledMusic<T extends { id: string }>(tracks: readonly T[], previous?: string, random = Math.random): T[] {
  const order = [...tracks]
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    const selected = order[index]
    order[index] = order[swap]
    order[swap] = selected
  }
  if (order.length > 1 && order[0].id === previous) {
    const swap = 1 + Math.floor(random() * (order.length - 1))
    const first = order[0]
    order[0] = order[swap]
    order[swap] = first
  }
  return order
}

export const bundledMusic: MusicTrack[] = Object.entries(files).sort(([left], [right]) => left.localeCompare(right, 'zh-CN', { numeric: true }))
  .map(([path, url]) => ({ id: 'bundled:' + path, name: trackTitle(path.split('/').at(-1)!), url }))

export function importedTrack(file: File): StoredTrack | undefined {
  if (!file.size || !(file.type.startsWith('audio/') || extension.test(file.name))) return
  return { id: 'device:' + JSON.stringify([file.name, file.size, file.lastModified]), name: trackTitle(file.name), file }
}

async function withMusicStore<T>(mode: IDBTransactionMode, task: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('tsod.music-library', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('tracks', mode)
      const result = task(tx.objectStore('tracks'))
      tx.oncomplete = () => resolve(result.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export const readMusic = () => withMusicStore<StoredTrack[]>('readonly', store => store.getAll())
export const saveMusic = (track: StoredTrack) => withMusicStore('readwrite', store => store.put(track))
export const removeMusic = (id: string) => withMusicStore('readwrite', store => store.delete(id))

const excludedKey = 'tsod.music-excluded'
export function readExcludedMusic(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(excludedKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  } catch { return [] }
}

export function saveExcludedMusic(ids: readonly string[]) {
  try { localStorage.setItem(excludedKey, JSON.stringify(ids)); return true }
  catch { return false }
}
