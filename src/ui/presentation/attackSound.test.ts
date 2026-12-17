import { expect, it } from 'vitest'
import { flushAttackContact, type BattleSound } from './battleAudio'
import { attackContactDelay, attackLaneContactDelay } from './presentationTiming'

it.each([attackContactDelay, attackLaneContactDelay])('keeps pending attack sounds once when seeking across %d ms', contact => {
  const hit: BattleSound = { tone: 'impact', position: contact }
  const hurt: BattleSound = { tone: 'damage-heavy', position: contact }
  const after: BattleSound = { tone: 'death', position: contact + 100 }
  const pending = new Map([[hit, 1], [hurt, 2], [after, 3]])
  const heard: BattleSound[] = []
  const seek = (ms: number) => flushAttackContact(pending, contact, ms, sound => heard.push(sound))
  seek(contact - 1)
  expect(heard).toEqual([])
  seek(530)
  seek(530)
  expect(heard).toEqual([hit, hurt])
  expect([...pending.keys()]).toEqual([after])
  pending.clear()
  seek(530)
  expect(heard).toHaveLength(2)
})
