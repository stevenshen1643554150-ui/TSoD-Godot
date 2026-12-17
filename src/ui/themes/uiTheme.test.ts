import { afterEach, expect, it, vi } from 'vitest'
import { holdImpactTheme, releaseImpactTheme, pendingUiTheme, subscribePendingTheme, applyUiTheme, randomUiThemeOnLoad, readUiTheme, saveUiTheme, selectRandomUiTheme, uiThemes } from './uiTheme'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('随机按钮立即切换风格，加载时重新抽取，选择固定风格后停止随机', () => {
  const values = new Map<string, string>()
  const dataset: { uiTheme?: string } = {}
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value) })
  vi.stubGlobal('document', { documentElement: { dataset } })
  const random = vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(.999)
  saveUiTheme('sci-fi')
  expect(selectRandomUiTheme()).toBe('armored')
  expect(readUiTheme()).toBe('armored')
  applyUiTheme()
  expect(readUiTheme()).toBe(uiThemes[0].id)
  expect(readUiTheme()).toBe(uiThemes[0].id)
  expect(random).toHaveBeenCalledTimes(2)
  applyUiTheme()
  expect(readUiTheme()).toBe(uiThemes.at(-1)?.id)
  saveUiTheme('cute')
  expect(randomUiThemeOnLoad()).toBe(false)
  applyUiTheme()
  expect(readUiTheme()).toBe('cute')
  expect(random).toHaveBeenCalledTimes(3)
})

it('keeps the active finish through overlapping hits and applies only the final selection', () => {
  vi.useFakeTimers()
  const dataset = { uiTheme: 'paper' }
  vi.stubGlobal('document', { documentElement: { dataset } })
  const a = {}, b = {}
  const seen: (string | undefined)[] = []
  const unsubscribe = subscribePendingTheme(() => seen.push(pendingUiTheme()))
  try {
    holdImpactTheme(a)
    holdImpactTheme(b)
    saveUiTheme('pixel')
    saveUiTheme('halloween')
    releaseImpactTheme(a)
    expect(readUiTheme()).toBe('paper')
    expect(pendingUiTheme()).toBe('halloween')
    releaseImpactTheme(b)
    expect(readUiTheme()).toBe('halloween')
    expect(seen).toEqual(['pixel', 'halloween', undefined])
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    releaseImpactTheme(a)
    releaseImpactTheme(b)
    unsubscribe()
  }
})

it('allows cancelling a pending switch and bounds waiting across rapid selections', () => {
  vi.useFakeTimers()
  vi.stubGlobal('document', { documentElement: { dataset: { uiTheme: 'cute' } } })
  const owner = {}
  holdImpactTheme(owner)
  try {
    selectRandomUiTheme()
    expect(pendingUiTheme()).not.toBe('cute')
    saveUiTheme('cute')
    expect(pendingUiTheme()).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
    saveUiTheme('paper')
    vi.advanceTimersByTime(750)
    saveUiTheme('pixel')
    expect(readUiTheme()).toBe('cute')
    vi.advanceTimersByTime(50)
    expect(readUiTheme()).toBe('pixel')
    expect(pendingUiTheme()).toBeUndefined()
  } finally {
    releaseImpactTheme(owner)
  }
})

function mockBattlePicker() {
  vi.useFakeTimers()
  vi.stubGlobal('document', { documentElement: { dataset: { uiTheme: 'paper' } } })
  let last = 0
  const frames = new Map<number, () => void>()
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
    frames.set(++last, fn)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  return () => {
    const next = Array.from(frames.values())
    frames.clear()
    next.forEach(fn => fn())
  }
}

it('paints battle picker feedback before applying only the latest theme', () => {
  const frame = mockBattlePicker()
  selectRandomUiTheme(true)
  saveUiTheme('cute', true)
  frame()
  expect(readUiTheme()).toBe('paper')
  expect(pendingUiTheme()).toBe('cute')
  saveUiTheme('pixel', true)
  frame()
  expect(readUiTheme()).toBe('pixel')
  expect(pendingUiTheme()).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
})

it('preserves a hit starting between the picker feedback and the new table', () => {
  const frame = mockBattlePicker()
  const owner = {}
  saveUiTheme('cute', true)
  frame()
  holdImpactTheme(owner)
  try {
    frame()
    expect(readUiTheme()).toBe('paper')
    expect(pendingUiTheme()).toBe('cute')
  } finally {
    releaseImpactTheme(owner)
  }
  expect(readUiTheme()).toBe('cute')
})

it('cancels a reverted selection and commits in a background tab without frames', () => {
  const frame = mockBattlePicker()
  saveUiTheme('cute', true)
  frame()
  saveUiTheme('paper', true)
  expect(pendingUiTheme()).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  saveUiTheme('pixel', true)
  vi.advanceTimersByTime(800)
  expect(readUiTheme()).toBe('pixel')
  saveUiTheme('cute')
  frame()
  frame()
  expect(readUiTheme()).toBe('cute')
})

