import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'
import { seed } from './store'

// Open-ended funds: units held in an investment account, bought and sold once an order
// matched, valued at the latest NAV. A buy or a sell with another account owns its transfer.

function apiOn(saved: Data | null = null) {
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void (saved = data) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  const ask = async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
    const answer = await api.request({ method, path, ...extra })
    return { status: answer.status, body: answer.body as Record<string, any>, file: answer.file }
  }
  return { ask, saved: () => saved }
}

type Api = ReturnType<typeof apiOn>

const at = '2026-10-01T00:00:00.000Z'
const stamps = { createdAt: at, updatedAt: at }
const account = (id: number, name: string, isDefault = false, openingBalance = 0, type = 'BANK') => ({ id, name, type, openingBalance, isDefault, categoryId: null, ...stamps })
const transfer = (id: number, fromAccountId: number, toAccountId: number, amount: number, date = '2026-10-02') => ({
  id,
  fromAccountId,
  toAccountId,
  amount,
  date,
  note: null,
  ...stamps,
})
const fund = (id: number, code: string, accountId = 7) => ({ id, code, name: `Quỹ ${code}`, accountId, ...stamps })
const trade = (id: number, kind: 'BUY' | 'SELL', amount: number, units: number, via: string, transferId: number | null = null, date = '2026-10-02') => ({
  id,
  fundId: 1,
  kind,
  date,
  units,
  amount,
  fee: 0,
  via,
  transferId,
  note: null,
  ...stamps,
})
const nav = (id: number, date: string, value: number, source = 'MANUAL') => ({ id, fundId: 1, date, nav: value, source, ...stamps })
const buyReminder = { id: 2, type: 'FUND_PURCHASE', title: 'Mua VESAF', time: null, amount: 2_000_000, dayOfMonth: 5, categoryId: null, enabled: true, fundId: 1, accountId: 3, ...stamps }

/** What a backup made now holds. */
async function exported({ ask }: Api) {
  return JSON.parse(new TextDecoder().decode((await ask('GET', '/data/backup')).file!.bytes))
}

/** A backup file of a first start with these records put in. */
async function fileWith(records: Record<string, object[]>, change: (backup: any) => void = () => {}) {
  const backup = await exported(apiOn())
  Object.assign(backup.data, records)
  change(backup)
  return new TextEncoder().encode(JSON.stringify(backup))
}

const restore = ({ ask }: Api, file: Uint8Array, mode: 'replace' | 'merge' = 'replace') => ask('POST', '/data/backup/restore', { file, params: { mode } })

/** Ngân hàng (3, default) and Mio (7, investment) holding VESAF with each way a trade can move money. */
const holding = () => ({
  accounts: [account(3, 'Ngân hàng', true, 5_000_000), account(7, 'Mio', false, 0, 'INVESTMENT')],
  transfers: [transfer(5, 3, 7, 2_000_000), transfer(6, 7, 3, 1_100_000, '2026-10-10')],
  funds: [fund(1, 'VESAF')],
  fundTrades: [
    trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT', 5),
    trade(2, 'BUY', 10_000_000, 600.25, 'OUTSIDE', null, '2025-06-01'),
    trade(3, 'SELL', 1_100_000, 50, 'ACCOUNT', 6, '2026-10-10'),
    trade(4, 'BUY', 500_000, 22.5, 'SELF', null, '2026-10-11'),
  ],
  fundNavs: [nav(1, '2026-10-19', 22_000.5, 'AUTO')],
})

describe('funds in the stored data and the backup file', () => {
  it('reads a save from before funds existed as having none', async () => {
    const old = seed() as unknown as Record<string, any>
    old.schema = 5
    for (const collection of ['funds', 'fundTrades', 'fundNavs']) {
      delete old[collection]
      delete old.nextId[collection]
    }
    for (const reminder of old.reminders) {
      delete reminder.fundId
      delete reminder.accountId
    }
    const api = apiOn(old as unknown as Data)
    const backup = await exported(api)
    expect(backup.data).toMatchObject({ funds: [], fundTrades: [], fundNavs: [] })
    expect(backup.data.reminders[0]).toMatchObject({ fundId: null, accountId: null })
    await api.ask('PATCH', '/settings', { body: { budgetThresholds: [80, 100] } })
    expect(api.saved()).toMatchObject({ schema: 6, nextId: { funds: 1, fundTrades: 1, fundNavs: 1 } })
  })

  it('restores a version 5 file as one without funds', async () => {
    const api = apiOn()
    const file = await fileWith({}, (backup) => {
      backup.version = 5
      delete backup.data.funds
      delete backup.data.fundTrades
      delete backup.data.fundNavs
      for (const reminder of backup.data.reminders) {
        delete reminder.fundId
        delete reminder.accountId
      }
    })
    expect((await restore(api, file)).status).toBe(200)
    expect((await exported(api)).data).toMatchObject({ funds: [], fundTrades: [], fundNavs: [] })
  })

  it('replace brings funds, their trades, NAVs and buy reminder with their ids', async () => {
    const api = apiOn()
    const records = holding()
    const file = await fileWith(records, (backup) => backup.data.reminders.push(buyReminder))
    expect((await restore(api, file)).status).toBe(200)

    const backup = await exported(api)
    expect(backup.version).toBe(6)
    expect(backup.data).toMatchObject(records)
    expect(backup.data.reminders).toContainEqual(buyReminder)
    expect(api.saved()?.nextId).toMatchObject({ funds: 2, fundTrades: 5, fundNavs: 2 })
  })

  it('refuses a merge of a file with funds', async () => {
    const api = apiOn()
    const answer = await restore(api, await fileWith(holding()), 'merge')
    expect(answer.status).toBe(400)
    expect((await exported(api)).data.funds).toEqual([])
  })

  it('refuses a file whose funds do not hold together', async () => {
    const api = apiOn()
    const base = holding()
    const withTrades = (...fundTrades: object[]) => fileWith({ ...base, fundTrades })
    const refused = [
      // in an account that is not an investment
      await fileWith({ ...base, funds: [fund(1, 'VESAF', 3)] }),
      await fileWith({ ...base, funds: [fund(1, 'VESAF', 99)] }),
      await fileWith({ ...base, funds: [fund(1, 'VESAF'), fund(2, 'VESAF')] }),
      await fileWith({ ...base, funds: [fund(1, 'vesaf')] }),
      // money moved through another account without a transfer, or from outside with one
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT')),
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'OUTSIDE', 5)),
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT', 99)),
      // a sell never comes from outside the app
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT', 5), trade(3, 'SELL', 1_100_000, 50, 'OUTSIDE', null, '2026-10-10')),
      // the transfer of a buy goes into the fund's account, for the same amount
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT', 6)),
      await withTrades(trade(1, 'BUY', 1_500_000, 100, 'ACCOUNT', 5)),
      // a transfer has one owner
      await withTrades(trade(1, 'BUY', 2_000_000, 100, 'ACCOUNT', 5), trade(2, 'BUY', 2_000_000, 100, 'ACCOUNT', 5)),
      // more units sold than held
      await withTrades(trade(1, 'BUY', 2_000_000, 40, 'ACCOUNT', 5), trade(3, 'SELL', 1_100_000, 50, 'ACCOUNT', 6, '2026-10-10')),
      await withTrades(trade(1, 'BUY', 2_000_000, 100.12345, 'ACCOUNT', 5)),
      await fileWith({ ...base, fundNavs: [nav(1, '2026-10-19', 22_000), nav(2, '2026-10-19', 22_100)] }),
      await fileWith({ ...base, fundNavs: [nav(1, '2026-10-19', 22_000.123)] }),
      await fileWith(base, (backup) => backup.data.reminders.push({ ...buyReminder, fundId: 9 })),
      await fileWith(base, (backup) => backup.data.reminders.push({ ...buyReminder, categoryId: 1 })),
      await fileWith(base, (backup) => (backup.data.reminders[0].fundId = 1)),
    ]
    for (const [index, file] of refused.entries()) {
      const answer = await restore(api, file)
      expect(answer.status, `file ${index}`).toBe(400)
      expect(answer.body.errors.length).toBeGreaterThan(0)
    }
    expect((await exported(api)).data.funds).toEqual([])
  })
})
