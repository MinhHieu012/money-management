import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'
import dcds from './lib/__fixtures__/dcds-2026-08-09.json'
import { addDays } from './lib/date.util'

// POST /funds/:id/performance, /metrics and /portfolio: the fund insights, worked out from the
// NAV history, index closes and portfolio reports the app keeps on the device. They read only.

function apiOn() {
  let saved: Data | null = null
  let saves = 0
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void ((saved = data), saves++) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  const ask = async (method: LocalRequest['method'], path: string, body?: unknown) => {
    const answer = await api.request({ method, path, body })
    return { status: answer.status, body: answer.body as Record<string, any> }
  }
  return { ask, saves: () => saves }
}

async function oneFund() {
  const api = apiOn()
  const account = await api.ask('POST', '/accounts', { name: 'Mio', type: 'INVESTMENT' })
  const fund = await api.ask('POST', '/funds', { code: 'DCDS', name: 'DCDS', accountId: account.body.id })
  return { ...api, fundId: fund.body.id as number }
}

/** Two years of daily NAVs and closes up to 2026-10-23. */
const START = '2024-10-23'
const navs = Array.from({ length: 731 }, (_, i) => ({ date: addDays(START, i), nav: 100 + i }))
const closes = navs.map((p) => ({ date: p.date, close: 1000 + p.nav }))
const indexes = { VNINDEX: closes, VN30: closes }

describe('POST /funds/:id/performance', () => {
  it('draws the fund and both indexes over a year, from the real base day', async () => {
    const { ask, fundId, saves } = await oneFund()
    const before = saves()
    const { status, body } = await ask('POST', `/funds/${fundId}/performance`, {
      navs,
      indexes,
      range: '1Y',
      mode: 'PERCENT',
      compare: ['VNINDEX', 'VN30'],
    })
    expect(status).toBe(200)
    expect(body.hasHistory).toBe(true)
    expect(body.from).toBe('2025-10-23')
    expect(body.ranges).toEqual(['1M', '3M', 'YTD', '1Y', 'ALL'])
    expect(body.points[0]).toEqual({ date: '2025-10-23', fund: 0, VNINDEX: 0, VN30: 0 })
    expect(body.points.at(-1).VN30).not.toBeNull()
    expect(saves()).toBe(before)
  })

  it('draws only the fund in NAV mode (AE3)', async () => {
    const { ask, fundId } = await oneFund()
    const { body } = await ask('POST', `/funds/${fundId}/performance`, {
      navs,
      indexes,
      range: { from: '2026-10-20', to: '2026-10-23' },
      mode: 'NAV',
      compare: ['VNINDEX', 'VN30'],
    })
    expect(body.points).toEqual([
      { date: '2026-10-20', fund: 827, VNINDEX: null, VN30: null },
      { date: '2026-10-21', fund: 828, VNINDEX: null, VN30: null },
      { date: '2026-10-22', fund: 829, VNINDEX: null, VN30: null },
      { date: '2026-10-23', fund: 830, VNINDEX: null, VN30: null },
    ])
  })

  it('uses the NAVs saved in the app when the history sent is empty (R27)', async () => {
    const { ask, fundId } = await oneFund()
    await ask('POST', '/funds/navs', {
      navs: [
        { fundId, date: '2026-10-01', nav: 100, source: 'MANUAL' },
        { fundId, date: '2026-10-08', nav: 110, source: 'MANUAL' },
        { fundId, date: '2026-10-15', nav: 121, source: 'AUTO' },
      ],
    })
    const { body } = await ask('POST', `/funds/${fundId}/performance`, { navs: [], indexes: null, range: 'ALL', mode: 'PERCENT', compare: [] })
    expect(body.hasHistory).toBe(true)
    expect(body.points.map((p: { fund: number }) => p.fund)).toEqual([0, 10, 21])
  })

  it('says there is no NAV history when neither the request nor the app has two NAVs', async () => {
    const { ask, fundId } = await oneFund()
    const { status, body } = await ask('POST', `/funds/${fundId}/performance`, { navs: [], indexes: null, range: 'ALL', mode: 'PERCENT', compare: [] })
    expect(status).toBe(200)
    expect(body.hasHistory).toBe(false)
    expect(body.points).toEqual([])
  })

  it('is a 404 for a fund that does not exist, a 400 for a field it does not know or too many points', async () => {
    const { ask, fundId } = await oneFund()
    const base = { navs: [], indexes: null, range: 'ALL', mode: 'PERCENT', compare: [] }
    expect((await ask('POST', '/funds/999/performance', base)).status).toBe(404)
    expect((await ask('POST', `/funds/${fundId}/performance`, { ...base, extra: 1 })).status).toBe(400)
    const many = Array.from({ length: 10_001 }, (_, i) => ({ date: addDays('1990-01-01', i), nav: 1 }))
    expect((await ask('POST', `/funds/${fundId}/performance`, { ...base, navs: many })).status).toBe(400)
    expect((await ask('POST', `/funds/${fundId}/performance`, { ...base, range: { from: '2026-10-02', to: '2026-10-01' } })).status).toBe(400)
  })
})

describe('POST /funds/:id/metrics', () => {
  it('gives the fund and index figures of each window the history covers', async () => {
    const { ask, fundId } = await oneFund()
    const { status, body } = await ask('POST', `/funds/${fundId}/metrics`, { navs, indexes })
    expect(status).toBe(200)
    expect(body.asOf).toBe('2026-10-23')
    expect(body.windows['1Y'].fund.totalReturn).toBe(78.49)
    expect(body.windows['1Y'].VNINDEX).not.toBeNull()
    expect(body.windows['3Y'].fund).toBeNull()
  })

  it('has no index figure, beta or correlation without the indexes (AE6)', async () => {
    const { ask, fundId } = await oneFund()
    const { body } = await ask('POST', `/funds/${fundId}/metrics`, { navs, indexes: null })
    expect(body.windows['1Y'].fund).not.toBeNull()
    expect(body.windows['1Y']).toMatchObject({ VNINDEX: null, VN30: null, beta: null, correlation: null })
  })
})

describe('POST /funds/:id/portfolio', () => {
  it('gives the month tables, the sector columns and the newest table, or the month chosen', async () => {
    const { ask, fundId } = await oneFund()
    const latest = await ask('POST', `/funds/${fundId}/portfolio`, { reports: dcds.reports, period: null })
    expect(latest.status).toBe(200)
    expect(latest.body.periods).toEqual(['2026-09', '2026-08'])
    expect(latest.body.activity.buys[0]).toEqual({ ticker: 'VPB', assetClass: 'STOCK', units: 6023467, percent: expect.any(Number) })
    expect(latest.body.sectors).toHaveLength(2)
    expect(latest.body.holdings.period).toBe('2026-09')

    const august = await ask('POST', `/funds/${fundId}/portfolio`, { reports: dcds.reports, period: '2026-08' })
    expect(august.body.holdings.period).toBe('2026-08')
  })

  it('is empty when the source has no report for the fund', async () => {
    const { ask, fundId } = await oneFund()
    const { body } = await ask('POST', `/funds/${fundId}/portfolio`, { reports: [], period: null })
    expect(body).toEqual({ periods: [], activity: null, sectors: [], holdings: null })
  })

  it('is a 400 for more than 60 reports', async () => {
    const { ask, fundId } = await oneFund()
    const reports = Array.from({ length: 61 }, () => dcds.reports[0])
    expect((await ask('POST', `/funds/${fundId}/portfolio`, { reports, period: null })).status).toBe(400)
  })
})

describe('POST /funds/:id/performance, the default range', () => {
  it('draws the default range when none is sent', async () => {
    const { ask, fundId } = await oneFund()
    const { body } = await ask('POST', `/funds/${fundId}/performance`, { navs, indexes: null, range: null, mode: 'PERCENT', compare: [] })
    expect(body.defaultRange).toBe('1Y')
    expect(body.from).toBe('2025-10-23')
  })
})
