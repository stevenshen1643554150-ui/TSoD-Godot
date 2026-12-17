const arenaTrainingKey = 'tsod.arena-training'

export function readArenaAi() {
  try { return localStorage.getItem(arenaTrainingKey) !== 'false' }
  catch { return true }
}

export function writeArenaAi(open: boolean) {
  localStorage.setItem(arenaTrainingKey, String(open))
}
