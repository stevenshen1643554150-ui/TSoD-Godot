import { expect, it } from 'vitest'
import { artworkStillNeeded, rememberArtwork } from './onlineArtworkCache'

it('skips unchanged artwork while loading new content at the same legacy path', () => {
  const records = new Map<string, string>()
  const storage = { getItem: (key: string) => records.get(key) ?? null, setItem: (key: string, value: string) => { records.set(key, value) } }
  const untouched = 'https://game.tsod.app/assets/knight-A_2bt4C9.png'
  const old = 'https://game.tsod.app/legacy-cards/knights/cards/5.png?v=0123456789abcdef0123'
  const changed = old.replace('0123456789abcdef0123', 'bbbbbbbbbbbbbbbbbbbb')
  const unversioned = 'https://game.tsod.app/legacy-cards/knights/cards/9.png'
  expect(artworkStillNeeded([untouched, old], storage)).toEqual([untouched, old])
  rememberArtwork([untouched, old, unversioned], storage)
  expect(artworkStillNeeded([untouched, changed, unversioned], storage)).toEqual([changed, unversioned])
  rememberArtwork([changed], storage)
  expect(artworkStillNeeded([untouched, changed], storage)).toEqual([])
})
