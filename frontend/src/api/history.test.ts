import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { refreshFundNavHistory, refreshMarketIndexes } from './client'

// The NAV history and the index closes kept in this browser, next to the data: checked at most once
// a day, kept when a read fails. Only `fetch` is faked.

const FMARKET = 'https://api.fmarket.vn'
const KBS = 'https://kbbuddywts.kbsec.com.vn'

function fakeNetwork({ kbs = 'answers', fmarket = 'answers' }: { kbs?: 'answers' | 'down'; fmarket?: 'answers' | 'down' } = {}) {
  const fetch = vi.fn(async (url: string) => {
    if (url.startsWith(KBS)) {
      if (kbs === 'down') return { ok: false, status: 500, json: async () => ({}) } as Response
      return { ok: true, status: 200, json: async () => ({ symbol: 'X', data_day: [{ t: '2026-10-23 07:00', c: '1700.5' }] }) } as Response
    }
    if (fmarket === 'down') throw new TypeError('Failed to fetch')
    const data = url.endsWith('/filter')
      ? { rows: [{ id: 28, code: 'DCDS', shortName: 'DCDS' }] }
      : [
          { nav: 101, navDate: '2026-10-22' },
          { nav: 100, navDate: '2026-10-21' },
        ]
    return { ok: true, status: 200, json: async () => ({ data }) } as Response
  })
  vi.stubGlobal('fetch', fetch)
  return { fetch, calls: (host: string) => fetch.mock.calls.filter(([url]) => url.startsWith(host)).length }
}

describe('NAV and index histories kept in the browser', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reads both sources on the first open, and not again the same day', async () => {
    const first = fakeNetwork()
    const navs = await refreshFundNavHistory('DCDS', '2026-10-23', false)
    const indexes = await refreshMarketIndexes('2026-10-23', false)
    expect(navs.cache?.points).toEqual([
      { date: '2026-10-21', nav: 100 },
      { date: '2026-10-22', nav: 101 },
    ])
    expect(indexes.cache?.series.VN30).toEqual([{ date: '2026-10-23', close: 1700.5 }])
    expect(first.calls(FMARKET)).toBe(2)
    expect(first.calls(KBS)).toBe(2)

    const again = fakeNetwork()
    await refreshFundNavHistory('DCDS', '2026-10-23', false)
    await refreshMarketIndexes('2026-10-23', false)
    expect(again.fetch).not.toHaveBeenCalled()
  })

  it('reads both again the same day when refreshed by hand', async () => {
    fakeNetwork()
    await refreshFundNavHistory('DCDS', '2026-10-23', false)
    await refreshMarketIndexes('2026-10-23', false)
    const forced = fakeNetwork()
    await refreshFundNavHistory('DCDS', '2026-10-23', true)
    await refreshMarketIndexes('2026-10-23', true)
    expect(forced.calls(FMARKET)).toBe(2)
    expect(forced.calls(KBS)).toBe(2)
  })

  it('keeps yesterday’s copies and their day when the network is gone (R23)', async () => {
    fakeNetwork()
    await refreshFundNavHistory('DCDS', '2026-10-22', false)
    await refreshMarketIndexes('2026-10-22', false)
    fakeNetwork({ kbs: 'down', fmarket: 'down' })
    const navs = await refreshFundNavHistory('DCDS', '2026-10-23', false)
    const indexes = await refreshMarketIndexes('2026-10-23', false)
    expect(navs.cache?.checkedOn).toBe('2026-10-22')
    expect(navs.error).toEqual(expect.any(String))
    expect(indexes.cache?.checkedOn).toBe('2026-10-22')
    expect(indexes.error).toEqual(expect.any(String))
  })

  it('has no index copy, but still the NAVs, when KBS fails on the first open (AE6)', async () => {
    fakeNetwork({ kbs: 'down' })
    const indexes = await refreshMarketIndexes('2026-10-23', false)
    const navs = await refreshFundNavHistory('DCDS', '2026-10-23', false)
    expect(indexes.cache).toBeNull()
    expect(indexes.error).toEqual(expect.any(String))
    expect(navs.cache?.points).toHaveLength(2)
  })
})
