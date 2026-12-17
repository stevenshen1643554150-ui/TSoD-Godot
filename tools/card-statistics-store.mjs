import { randomUUID } from 'node:crypto'
import { readReleaseState, writeReleaseState } from './online-release-state.mjs'

const trainingSources = ['training-heavy', 'training-medium', 'training-light']
const sourcesByMode = {
  training: trainingSources,
  ranked: ['ranked-human'],
  casual: ['casual-human', 'casual-ai'],
  arena: ['arena-human', 'arena-ai'],
  activity: ['activity-human', 'activity-ai'],
  'plaza-classic': ['plaza-human', 'plaza-ai', 'plaza-bots'],
  'plaza-arena': ['plaza-arena-human', 'plaza-arena-ai', 'plaza-arena-bots'],
  'plaza-activity': ['plaza-activity-human', 'plaza-activity-ai', 'plaza-activity-bots'],
}
const onlineSources = Object.entries(sourcesByMode).filter(([mode]) => mode !== 'training').flatMap(([, sources]) => sources)
const resetName = 'card-statistics-resets'
const sourceResetName = 'card-statistics-source-resets'
const file = group => 'card-statistics-' + group
const readResets = () => readReleaseState(resetName) ?? {}
const readSourceResets = () => readReleaseState(sourceResetName) ?? {}
const appliedResetRevisions = new Map()
const empty = () => ({ seats: 0, cards: {}, resets: {} })
const emptyCard = () => ({ included: 0, includedWins: 0, played: 0, playedWins: 0, firstRoundSum: 0 })
export const validStatisticCard = id => typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,99}$/.test(id)
const owned = (value, key) => Object.hasOwn(value, key) ? value[key] : undefined

function validSample(sample) {
  return Array.isArray(sample?.seats) && sample.seats.length === 2 && sample.seats.filter(seat => seat?.won === true).length <= 1 &&
    sample.seats.every(seat => typeof seat?.won === 'boolean' &&
      Array.isArray(seat.included) && seat.included.length <= 23 && seat.included.every(validStatisticCard) &&
      Array.isArray(seat.played) && seat.played.length <= 1000 && seat.played.every(item =>
        Array.isArray(item) && item.length === 2 && validStatisticCard(item[0]) && Number.isSafeInteger(item[1]) && item[1] > 0))
}

function applyResets(state, resets, sourceResets, allowed) {
  let changed = false
  for (const source of allowed) {
    const reset = sourceResets[source]
    if (!reset || state.sourceResets?.[source] === reset.token) continue
    delete state.sources[source]
    state.sourceResets ??= {}
    state.sourceResets[source] = reset.token
    changed = true
  }
  for (const source of Object.values(state.sources)) for (const [id, reset] of Object.entries(resets)) {
    if (owned(source.resets, id)?.token === reset.token) continue
    delete source.cards[id]
    source.resets[id] = { token: reset.token, seats: source.seats }
    changed = true
  }
  return changed
}

export function writeCardStatistics(group, entries = []) {
  const allowed = group === 'training' ? trainingSources : onlineSources
  if (entries.some(({ source, sample, at, id }) => !allowed.includes(source) || !validSample(sample) ||
      !Number.isSafeInteger(at) || typeof id !== 'string' || id.length < 1 || id.length > 100)) throw new Error('卡牌统计样本格式无效。')
  const resets = readResets()
  const sourceResets = readSourceResets()
  const resetRevision = JSON.stringify([resets, sourceResets])
  if (!entries.length && appliedResetRevisions.get(group) === resetRevision) return
  const state = readReleaseState(file(group)) ?? { sources: {}, recent: [] }
  let changed = applyResets(state, resets, sourceResets, allowed)
  const recent = new Set(state.recent)
  for (const { source, sample, at, id } of entries) {
    if (recent.has(id) || at <= (sourceResets[source]?.at ?? -1)) continue
    recent.add(id)
    const bucket = state.sources[source] ??= empty()
    // Older queued settlements cannot repopulate a card just cleared in the test panel.
    for (const [card, reset] of Object.entries(resets)) {
      const applied = owned(bucket.resets, card) ?? (bucket.resets[card] = { token: reset.token, seats: bucket.seats })
      if (at <= reset.at) applied.seats += sample.seats.length
    }
    bucket.seats += sample.seats.length
    for (const seat of sample.seats) {
      for (const card of new Set(seat.included)) {
        if (at <= (owned(resets, card)?.at ?? 0)) continue
        const row = owned(bucket.cards, card) ?? (bucket.cards[card] = emptyCard())
        row.included++
        row.includedWins += Number(seat.won)
      }
      const first = new Map()
      for (const [card, round] of seat.played) first.set(card, Math.min(first.get(card) ?? round, round))
      for (const [card, round] of first) {
        if (at <= (owned(resets, card)?.at ?? 0)) continue
        const row = owned(bucket.cards, card) ?? (bucket.cards[card] = emptyCard())
        row.played++
        row.playedWins += Number(seat.won)
        row.firstRoundSum += round
      }
    }
    changed = true
  }
  if (changed) writeReleaseState(file(group), { ...state, recent: [...recent].slice(-512) })
  appliedResetRevisions.set(group, resetRevision)
}

export function readCardStatistics() {
  const resets = readResets()
  const sourceResets = readSourceResets()
  const sources = {}
  for (const group of ['training', 'online']) {
    const state = readReleaseState(file(group))
    if (!state) continue
    applyResets(state, resets, sourceResets, group === 'training' ? trainingSources : onlineSources)
    for (const [source, bucket] of Object.entries(state.sources)) {
      const ids = new Set([...Object.keys(bucket.cards), ...Object.keys(bucket.resets)])
      const cards = Object.fromEntries([...ids].map(id => [id, {
        ...(owned(bucket.cards, id) ?? emptyCard()),
        seats: bucket.seats - (owned(bucket.resets, id)?.seats ?? 0),
      }]))
      sources[source] = { seats: bucket.seats, cards }
    }
  }
  return sources
}

export function resetCardStatistics(id) {
  if (!validStatisticCard(id)) throw new Error('卡牌编号无效。')
  writeReleaseState(resetName, { ...readResets(), [id]: { token: randomUUID(), at: Date.now() } })
  writeCardStatistics('training')
}

export function resetCardStatisticsMode(mode) {
  if (typeof mode !== 'string' || !Object.hasOwn(sourcesByMode, mode)) throw new Error('卡牌统计模式无效。')
  const reset = { token: randomUUID(), at: Date.now() }
  const resets = readSourceResets()
  for (const source of sourcesByMode[mode]) resets[source] = reset
  writeReleaseState(sourceResetName, resets)
  if (mode === 'training') writeCardStatistics('training')
}
