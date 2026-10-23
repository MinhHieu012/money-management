import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'

// POST /funds/allocation: what the money in funds is invested in, from the portfolio reports the
// app keeps on the device. It reads the funds, never writes.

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

/** An investment account with VESAF bought for 2,000,000 and VEOF for 3,000,000, both before the app. */
async function twoFunds() {
  const api = apiOn()
  const account = await api.ask('POST', '/accounts', { name: 'Mio', type: 'INVESTMENT' })
  const ids: number[] = []
  for (const [code, amount] of [['VESAF', 2_000_000], ['VEOF', 3_000_000]] as const) {
    const fund = await api.ask('POST', '/funds', { code, name: code, accountId: account.body.id })
    await api.ask('POST', `/funds/${fund.body.id}/trades`, { kind: 'BUY', date: '2026-10-01', units: 100, amount, accountId: null })
    ids.push(fund.body.id)
  }
  return { ...api, ids }
}

const VESAF = {
  code: 'VESAF',
  period: '2026-09',
  holdings: [
    { assetClass: 'STOCK', ticker: 'ACB', percent: 4.22 },
    { assetClass: 'CASH', ticker: 'CASH', percent: 95.78 },
  ],
}
const VEOF = { code: 'VEOF', period: '2026-08', holdings: [{ assetClass: 'STOCK', ticker: 'MBB', percent: 100 }] }

describe('POST /funds/allocation', () => {
  it('weighs each report by the value of the fund it belongs to', async () => {
    const { ask } = await twoFunds()
    const { status, body } = await ask('POST', '/funds/allocation', { reports: [VESAF, VEOF] })
    expect(status).toBe(200)
    expect(body.total).toBe(5_000_000)
    expect(body.rows).toContainEqual({ kind: 'STOCK', ticker: 'ACB', name: null, amount: 84_400, percent: 1.69 })
    expect(body.periods).toEqual([
      { code: 'VESAF', period: '2026-09' },
      { code: 'VEOF', period: '2026-08' },
    ])
  })

  it('values a fund at its latest NAV once there is one', async () => {
    const { ask, ids } = await twoFunds()
    await ask('POST', '/funds/navs', { navs: [{ fundId: ids[1], date: '2026-10-20', nav: 40_000, source: 'MANUAL' }] })
    const { body } = await ask('POST', '/funds/allocation', { reports: [VESAF, VEOF] })
    expect(body.rows).toContainEqual({ kind: 'STOCK', ticker: 'MBB', name: null, amount: 4_000_000, percent: 66.67 })
  })

  it('counts a fund the reports do not have as missing data', async () => {
    const { ask, ids } = await twoFunds()
    const { body } = await ask('POST', '/funds/allocation', { reports: [VESAF] })
    expect(body.rows).toContainEqual({ kind: 'MISSING', ticker: null, name: null, amount: 3_000_000, percent: 60 })
    expect(body.funds).toContainEqual({ fundId: ids[1], code: 'VEOF', period: null, holdings: [] })
  })

  it('writes nothing', async () => {
    const { ask, saves } = await twoFunds()
    const before = saves()
    await ask('POST', '/funds/allocation', { reports: [VESAF] })
    expect(saves()).toBe(before)
  })

  it.each([
    ['an unknown field', { reports: [], extra: 1 }],
    ['a percent that is text', { reports: [{ ...VESAF, holdings: [{ assetClass: 'STOCK', ticker: 'ACB', percent: '4' }] }] }],
    ['an unknown asset class', { reports: [{ ...VESAF, holdings: [{ assetClass: 'GOLD', ticker: 'X', percent: 1 }] }] }],
    ['a month that is not one', { reports: [{ ...VESAF, period: '2026-13' }] }],
    ['too many reports', { reports: Array.from({ length: 201 }, (_, i) => ({ ...VEOF, code: `F${i}` })) }],
  ])('refuses %s', async (_, body) => {
    const { ask } = apiOn()
    expect((await ask('POST', '/funds/allocation', body)).status).toBe(400)
  })

  it('passes the company names through', async () => {
    const { ask } = await twoFunds()
    const report = { ...VESAF, holdings: [{ assetClass: 'STOCK', ticker: 'ACB', name: 'Ngân hàng TMCP Á Châu', percent: 100 }] }
    const { body } = await ask('POST', '/funds/allocation', { reports: [report] })
    expect(body.rows).toContainEqual({ kind: 'STOCK', ticker: 'ACB', name: 'Ngân hàng TMCP Á Châu', amount: 2_000_000, percent: 40 })
  })

  it('accepts the long decimals and tickers the reports really have', async () => {
    const { ask } = await twoFunds()
    const report = { ...VESAF, holdings: [{ assetClass: 'BOND', ticker: 'A'.repeat(60), percent: 0.10581988865427348 }] }
    expect((await ask('POST', '/funds/allocation', { reports: [report] })).status).toBe(200)
  })
})
