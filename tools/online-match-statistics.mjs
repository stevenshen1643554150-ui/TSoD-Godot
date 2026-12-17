import { randomUUID } from 'node:crypto'
import { clearReleaseState, readReleaseState, validRelease, writeReleaseState } from './online-release-state.mjs'

const stateName = id => id ? 'online-match-statistics-' + id : 'online-match-statistics'
const resetName = 'online-match-statistics-reset'
const modeResetName = 'online-match-statistics-mode-resets'
const modes = new Set(['ranked', 'casual', 'arena', 'activity', 'ai', 'plaza-classic', 'plaza-arena', 'plaza-activity'])
const revision = () => {
  const id = readReleaseState(resetName)?.id
  return validRelease(id) ? id : ''
}
const empty = () => ({ version: 1, modes: {} })
const emptyBucket = () => ({ matches: 0, humanWins: 0, rounds: {}, healthGaps: {}, winnerHealth: {} })

function readSnapshot(id) {
  const snapshot = readReleaseState(stateName(id))
  return snapshot?.version === 1 ? snapshot : empty()
}

function readModeResets(id) {
  const reset = readReleaseState(modeResetName)
  return reset?.generation === id ? reset.modes ?? {} : {}
}

function applyModeResets(snapshot, resets) {
  let changed = false
  for (const [mode, token] of Object.entries(resets)) {
    if (snapshot.modeResets?.[mode] === token) continue
    delete snapshot.modes[mode]
    snapshot.modeResets ??= {}
    snapshot.modeResets[mode] = token
    changed = true
  }
  return changed
}

export function readOnlineMatchStatistics() {
  const id = revision()
  const snapshot = readSnapshot(id)
  applyModeResets(snapshot, readModeResets(id))
  const { modeResets, ...report } = snapshot
  return report
}

export function resetOnlineMatchStatistics(mode) {
  const previous = revision()
  if (mode !== undefined) {
    if (!modes.has(mode)) throw new Error('对局统计模式无效。')
    writeReleaseState(modeResetName, { generation: previous, modes: { ...readModeResets(previous), [mode]: randomUUID() } })
    return
  }
  writeReleaseState(resetName, { id: randomUUID() })
  clearReleaseState(stateName(previous))
}

export function createOnlineMatchStatistics() {
  let id
  let snapshot
  let dirty = false
  function trackReset() {
    const current = revision()
    if (current !== id) {
      snapshot = readSnapshot(current)
      id = current
      dirty = false
    }
    if (applyModeResets(snapshot, readModeResets(id))) dirty = true
  }
  const increment = (histogram, value) => { histogram[value] = (histogram[value] ?? 0) + 1 }
  return {
    record(sample, now = Date.now()) {
      trackReset()
      const modes = snapshot.modes[sample.mode] ??= {}
      const types = modes[sample.type] ??= {}
      const row = types[sample.surrendered ? sample.round : 'played'] ??= emptyBucket()
      row.matches++
      row.humanWins += Number(sample.humanWon === true)
      increment(row.rounds, sample.round)
      increment(row.healthGaps, sample.healthGap)
      if (sample.winnerHealth !== undefined) increment(row.winnerHealth, sample.winnerHealth)
      if (sample.combat) {
        row.combat ??= {}
        for (const [metric, value] of Object.entries(sample.combat)) increment(row.combat[metric] ??= {}, value)
        const draws = row.limitDraws ??= { rounds: 0, turns: 0 }
        if (sample.limitDraw) draws[sample.limitDraw]++
      }
      snapshot.since ??= now
      snapshot.updatedAt = now
      dirty = true
    },
    flush() {
      trackReset()
      if (!dirty) return
      const file = stateName(id)
      writeReleaseState(file, snapshot)
      // The local tester can reset the counters while the live server writes.
      if (revision() !== id) clearReleaseState(file)
      dirty = false
    },
  }
}
