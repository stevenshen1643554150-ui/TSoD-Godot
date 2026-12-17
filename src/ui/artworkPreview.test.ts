import { afterEach, expect, it, vi } from 'vitest'
import { portraitWidth, previewArtworkUrl } from './artworkPreview'
import { startupArtwork } from './startupAssets'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('requests previews for project artwork while keeping small legacy cards and external URLs as-is', () => {
  expect(previewArtworkUrl('/美术/卡绘/次元召唤/随从/芙提雅.png', 512))
    .toBe('/美术/卡绘/次元召唤/随从/芙提雅.png?art-preview=512')
  expect(previewArtworkUrl('/legacy-cards/example.png?v=123', 256)).toBe('/legacy-cards/example.png?v=123')
  expect(previewArtworkUrl('https://example.com/art.png', 512)).toBe('https://example.com/art.png')
})

it('uses the size variant adjacent to the versioned artwork in a release', () => {
  vi.stubEnv('DEV', false)
  expect(previewArtworkUrl('/assets/芙提雅-ZYX123456.png', 768)).toBe('/assets/芙提雅-ZYX123456.png.preview-768.webp')
})

it('only preloads the current theme wallpaper during startup', () => {
  vi.stubGlobal('document', { documentElement: {}, baseURI: 'https://example.com/' })
  const getPropertyValue = vi.fn((property: string): string => property === '--theme-hall-art' ? 'url("/assets/hall.jpg")' : '')
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue }))
  expect(startupArtwork()).toEqual(['https://example.com/assets/hall.jpg'])
  getPropertyValue.mockReturnValue('none')
  expect(startupArtwork()).toEqual([])
})

it('sizes portraits for cropped device pixels without loading full artwork for tiny icons', () => {
  expect(portraitWidth(36 * 2.5 * 2, 'standard')).toBe(256)
  expect(portraitWidth(80 * 2.5 * 2, 'standard')).toBe(512)
  expect(portraitWidth(120 * 2.5 * 2, 'standard')).toBe(768)
  expect(portraitWidth(180 * 2.5 * 2, 'high')).toBe('original')
  expect(portraitWidth(180 * 2.5 * 2, 'smooth')).toBe(512)
})

it('bounds the thumbnail lookup and uses the same surface size for warming and display', async () => {
  const { artworkForSurface, rememberPreview, readyPreview } = await import('./artworkPreview')
  const url = '/美术/卡绘/次元召唤/随从/芙提雅.png'
  expect(artworkForSurface(url, 'board', 'high')).toBe(url + '?art-preview=768')
  expect(artworkForSurface(url, 'card', 'smooth')).toBe(url + '?art-preview=256')
  expect(artworkForSurface(url, 'original', 'standard')).toBe(url)
  for (let i = 0; i <= 96; i++) rememberPreview(url + i, 'thumb' + i)
  expect(readyPreview(url + 0)).toBeUndefined()
  expect(readyPreview(url + 96)).toBe('thumb96')
})
