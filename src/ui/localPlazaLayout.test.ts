import { afterEach, expect, it, vi } from 'vitest'
import { defaultPlazaLayout } from '../data/plazaLayout'
import { loadLocalPlazaLayout } from './localPlazaLayout'

afterEach(() => { vi.unstubAllGlobals() })

it('recovers the stored tables after a timeout instead of starting four placeholder rooms', async () => {
  const layout = { ...defaultPlazaLayout, tables: [...defaultPlazaLayout.tables, { id: 5, x: .5, y: .5 }] }
  const fetch = vi.fn().mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    .mockResolvedValueOnce(Response.json({ layout }))
  vi.stubGlobal('fetch', fetch)
  expect(await loadLocalPlazaLayout(() => false)).toEqual(layout)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('rejects repeated failures and malformed layouts', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(Response.json({ layout: { tables: [] } }))
  vi.stubGlobal('fetch', fetch)
  await expect(loadLocalPlazaLayout(() => false)).rejects.toThrow()
})

it('uses defaults only for a successful empty draft response', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})))
  expect(await loadLocalPlazaLayout(() => false)).toEqual(defaultPlazaLayout)
})

it('does not retry after leaving the plaza', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error())
  vi.stubGlobal('fetch', fetch)
  await expect(loadLocalPlazaLayout(() => fetch.mock.calls.length > 0)).resolves.toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(1)
})
