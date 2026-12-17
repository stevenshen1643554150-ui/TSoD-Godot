import { mkdtemp, readdir, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { sampleDeck } from '../src/data/collection'
import { createDeckLibrary } from './deckLibrary'
import { diskDeckStorage } from './host.mjs'
import { createTrainingSession } from './training'

test('native drafts persist across sessions and complete decks preserve lane order in training', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tsod-native-decks-'))
  const library = createDeckLibrary(diskDeckStorage(directory))
  const training = createTrainingSession(12)
  try {
    const draft = await library.save({ name: '练习', units: [sampleDeck.units[0]], cards: [] })
    expect(draft.playable).toBe(false)
    expect(training.deckOptions(await library.list()).some(deck => deck.id === draft.id)).toBe(false)
    expect(() => training.startMatch(0, draft.id, 'native-sample', 'p1', [draft])).toThrow('必须构筑')
    await expect(library.save({ ...draft, units: [draft.units[0], draft.units[0]] }, draft.id, draft.version))
      .rejects.toThrow('同名随从')
    await expect(library.save({ ...draft, cards: Array(3).fill(sampleDeck.cards[0]) }, draft.id, draft.version))
      .rejects.toThrow('同名游戏牌')

    const units = [...sampleDeck.units].reverse()
    const completed = await library.save({ ...sampleDeck, name: '练习二', units }, draft.id, draft.version)
    const reopened = createDeckLibrary(diskDeckStorage(directory))
    expect((await reopened.editor()).decks).toEqual([completed])
    expect(reopened.import(completed.code)).toEqual({ name: completed.name, units, cards: completed.cards })
    await expect(reopened.save(completed, draft.id, draft.version)).rejects.toThrow('已变更')
    const personal = await reopened.list()
    expect(training.deckOptions(personal)).toContainEqual(expect.objectContaining({ id: draft.id, personal: true }))
    training.startMatch(0, draft.id, draft.id, 'p1', personal)
    expect(training.snapshot().players.p1.units.map(unit => unit.art)).toEqual(units)

    await reopened.delete(completed.id, completed.version)
    expect(await library.list()).toEqual([])
    expect(training.snapshot().decks.p1.id).toBe(completed.id)
  } finally {
    await Promise.all((await readdir(directory)).map(name => rm(join(directory, name))))
    await rmdir(directory)
  }
})
