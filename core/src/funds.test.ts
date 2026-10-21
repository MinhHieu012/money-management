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

// ---- The API --------------------------------------------------------------------

const total = async ({ ask }: Api) => (await ask('GET', '/statistics/balance')).body.balance as number
const october = { params: { from: '2026-10-01', to: '2026-10-31' } }

/** What each account holds, by name. */
async function balances({ ask }: Api) {
  const accounts = (await ask('GET', '/accounts')).body as unknown as { name: string; balance: number }[]
  return Object.fromEntries(accounts.map((a) => [a.name, a.balance]))
}

/** Ngân hàng (default, 5,000,000) and Mio (investment, empty), with VESAF in Mio. */
async function mioWithVesaf() {
  const api = apiOn()
  const bank = (await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 5_000_000 } })).body.id as number
  const mio = (await api.ask('POST', '/accounts', { body: { name: 'Mio', type: 'INVESTMENT' } })).body.id as number
  const fund = (await api.ask('POST', '/funds', { body: { code: 'VESAF', name: 'VinaCapital VESAF', accountId: mio } })).body.id as number
  return { api, bank, mio, fund }
}

const buy = (amount: number, units: number | string, accountId: number | null, date = '2026-10-02', fee?: number) => ({
  kind: 'BUY',
  amount,
  units,
  accountId,
  date,
  ...(fee === undefined ? {} : { fee }),
})
const sell = (amount: number, units: number, accountId: number | null, date = '2026-10-10') => ({ kind: 'SELL', amount, units, accountId, date })

describe('buying and selling fund units', () => {
  it('moves the money of a buy from the source account without spending it', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 10_000_000 } })
    const before = { total: await total(api), summary: (await api.ask('GET', '/statistics/summary', october)).body }

    const answer = await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    expect(answer.status).toBe(201)
    expect(answer.body).toMatchObject({ kind: 'BUY', via: 'ACCOUNT', account: { name: 'Ngân hàng' }, matchedNav: 20_000 })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000, Mio: 2_000_000 })
    expect(await total(api)).toBe(before.total)
    expect((await api.ask('GET', '/statistics/summary', october)).body).toEqual(before.summary)
    expect((await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.overall).toMatchObject({ spent: 2_000_000 })
    expect((await api.ask('GET', `/funds/${fund}`)).body).toMatchObject({ units: 100, capital: 2_000_000, value: 2_000_000, priced: false })
  })

  it('values the units at the latest NAV and adds the gain to the total assets', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    const navs = [
      { fundId: fund, date: '2026-10-18', nav: 21_000 },
      { fundId: fund, date: '2026-10-19', nav: 22_000 },
    ]
    await api.ask('POST', '/funds/navs', { body: { navs } })

    const { funds, totals } = (await api.ask('GET', '/funds')).body
    expect(funds[0]).toMatchObject({ units: 100, capital: 2_000_000, value: 2_200_000, unrealized: 200_000, percent: 10, nav: { date: '2026-10-19', nav: 22_000 } })
    expect(totals).toEqual({ capital: 2_000_000, value: 2_200_000, unrealized: 200_000, realized: 0, totalAssets: (await total(api)) + 200_000 })
  })

  it('takes a sale back to the receiving account and keeps its gain in the fund account', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 10_000_000 } })
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    const before = await total(api)

    const answer = await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, bank) })
    expect(answer.body).toMatchObject({ kind: 'SELL', realized: 100_000 })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 4_100_000, Mio: 1_000_000 })
    expect(await total(api)).toBe(before + 100_000)
    expect((await api.ask('GET', '/statistics/summary', october)).body).toMatchObject({ income: 0, expense: 0 })
    expect((await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.overall).toMatchObject({ spent: 1_000_000 })
    expect((await api.ask('GET', `/funds/${fund}`)).body).toMatchObject({ units: 50, capital: 1_000_000, realized: 100_000 })
  })

  it('adds a buy from before the app to the fund account only', async () => {
    const { api, fund } = await mioWithVesaf()
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 10_000_000 } })
    const before = await total(api)
    const answer = await api.ask('POST', `/funds/${fund}/trades`, { body: buy(10_000_000, 600, null, '2025-06-01') })
    expect(answer.body).toMatchObject({ via: 'OUTSIDE', account: null })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 5_000_000, Mio: 10_000_000 })
    expect(await total(api)).toBe(before + 10_000_000)
    expect((await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.overall).toMatchObject({ spent: 0 })
  })

  it('pays a buy with money already in the fund account without moving any', async () => {
    const { api, bank, mio, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, mio) })
    const veof = (await api.ask('POST', '/funds', { body: { code: 'veof', name: 'VEOF', accountId: mio } })).body.id
    const before = await balances(api)
    const answer = await api.ask('POST', `/funds/${veof}/trades`, { body: buy(1_000_000, 40, mio, '2026-10-11') })
    expect(answer.body).toMatchObject({ via: 'SELF', account: { name: 'Mio' } })
    expect(await balances(api)).toEqual(before)
    expect((await api.ask('GET', '/transfers')).body).toHaveLength(1)
  })

  it('refuses a change after which fewer than zero units are held', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    const first = (await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })).body.id
    expect((await api.ask('POST', `/funds/${fund}/trades`, { body: sell(3_000_000, 150, bank) })).status).toBe(409)
    expect((await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, bank) })).status).toBe(201)
    expect((await api.ask('DELETE', `/funds/${fund}/trades/${first}`)).status).toBe(409)
    expect((await api.ask('PATCH', `/funds/${fund}/trades/${first}`, { body: { date: '2026-10-20' } })).status).toBe(409)
    expect((await api.ask('GET', `/funds/${fund}`)).body).toMatchObject({ units: 50 })
  })

  it('keeps the transfer of a trade in step with it', async () => {
    const { api, bank, mio, fund } = await mioWithVesaf()
    const trade = (await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })).body.id
    const transfer = (await api.ask('GET', '/transfers')).body[0]
    expect((await api.ask('PATCH', `/funds/${fund}/trades/${trade}`, { body: { amount: 1_500_000, units: 75 } })).status).toBe(200)
    expect((await api.ask('GET', '/transfers')).body).toMatchObject([{ id: transfer.id, amount: 1_500_000 }])
    expect((await api.ask('PATCH', `/funds/${fund}/trades/${trade}`, { body: { accountId: mio } })).body.via).toBe('SELF')
    expect((await api.ask('GET', '/transfers')).body).toEqual([])
    expect((await api.ask('PATCH', `/funds/${fund}/trades/${trade}`, { body: { accountId: bank } })).body.via).toBe('ACCOUNT')
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_500_000, Mio: 1_500_000 })
    expect((await api.ask('DELETE', `/funds/${fund}/trades/${trade}`)).status).toBe(204)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 5_000_000, Mio: 0 })
  })

  it('refuses trades that do not add up', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    const add = async (body: object) => (await api.ask('POST', `/funds/${fund}/trades`, { body })).status
    expect(await add(buy(10_000, 1, bank, '2026-10-02', 20_000))).toBe(400)
    expect(await add(buy(10_000, 0, bank))).toBe(400)
    expect(await add(buy(10_000, 1.12345, bank))).toBe(400)
    expect(await add(buy(10_000, '1,5', bank))).toBe(400)
    expect(await add(buy(0, 1, bank))).toBe(400)
    await add(buy(2_000_000, 100, null))
    expect(await add(sell(1_000, 1, null))).toBe(400)
    expect(await add(buy(10_000, 1.5, bank))).toBe(201)
  })
})

describe('funds and their accounts', () => {
  it('keeps codes unique and funds in investment accounts', async () => {
    const { api, bank, mio } = await mioWithVesaf()
    const create = async (code: string, accountId: number) => (await api.ask('POST', '/funds', { body: { code, name: 'Quỹ', accountId } })).status
    expect(await create(' vesaf ', mio)).toBe(409)
    expect(await create('VEOF', bank)).toBe(400)
    expect(await create('VE OF', mio)).toBe(400)
  })

  it('moves a fund with its history to another investment account', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, bank) })
    const other = (await api.ask('POST', '/accounts', { body: { name: 'Fmarket', type: 'INVESTMENT' } })).body.id

    expect((await api.ask('PATCH', `/funds/${fund}`, { body: { accountId: other } })).status).toBe(200)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 4_100_000, Mio: 0, Fmarket: 1_000_000 })
    const transfers = (await api.ask('GET', '/transfers')).body as unknown as { from: { name: string }; to: { name: string } }[]
    expect(transfers.map((x) => [x.from.name, x.to.name])).toEqual([
      ['Fmarket', 'Ngân hàng'],
      ['Ngân hàng', 'Fmarket'],
    ])
  })

  it('moving a fund to the account a buy came from leaves that buy paid from money already there', async () => {
    const { api, fund } = await mioWithVesaf()
    const other = (await api.ask('POST', '/accounts', { body: { name: 'Fmarket', type: 'INVESTMENT', openingBalance: 3_000_000 } })).body.id
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, other) })
    await api.ask('PATCH', `/funds/${fund}`, { body: { accountId: other } })
    expect((await api.ask('GET', `/funds/${fund}`)).body.trades[0]).toMatchObject({ via: 'SELF' })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 5_000_000, Mio: 0, Fmarket: 3_000_000 })
  })

  it('moving a fund takes money paid from the old account out of it', async () => {
    const { api, bank, mio, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, mio) })
    const veof = (await api.ask('POST', '/funds', { body: { code: 'VEOF', name: 'VEOF', accountId: mio } })).body.id
    await api.ask('POST', `/funds/${veof}/trades`, { body: buy(1_000_000, 40, mio, '2026-10-11') })
    const other = (await api.ask('POST', '/accounts', { body: { name: 'Fmarket', type: 'INVESTMENT' } })).body.id

    await api.ask('PATCH', `/funds/${veof}`, { body: { accountId: other } })
    expect((await api.ask('GET', `/funds/${veof}`)).body.trades[0]).toMatchObject({ via: 'ACCOUNT', account: { name: 'Mio' } })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000, Mio: 1_100_000, Fmarket: 1_000_000 })
  })

  it('refuses to move a fund when the old account would go below zero', async () => {
    const { api, bank, mio, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, mio) })
    await api.ask('POST', '/transfers', { body: { fromAccountId: mio, toAccountId: bank, amount: 2_000_000, date: '2026-10-12' } })
    const other = (await api.ask('POST', '/accounts', { body: { name: 'Fmarket', type: 'INVESTMENT' } })).body.id
    expect((await api.ask('PATCH', `/funds/${fund}`, { body: { accountId: other } })).status).toBe(409)
    expect((await api.ask('GET', `/funds/${fund}`)).body.account).toMatchObject({ name: 'Mio' })
  })

  it('deleting a fund undoes everything it moved', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    const before = { balances: await balances(api), total: await total(api) }
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(10_000_000, 600, null, '2025-06-01') })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(1_100_000, 50, bank) })
    await api.ask('POST', '/funds/navs', { body: { navs: [{ fundId: fund, date: '2026-10-19', nav: 22_000 }] } })

    expect((await api.ask('DELETE', `/funds/${fund}`)).status).toBe(204)
    expect(await balances(api)).toEqual(before.balances)
    expect(await total(api)).toBe(before.total)
    expect((await api.ask('GET', '/transfers')).body).toEqual([])
    expect(api.saved()).toMatchObject({ funds: [], fundTrades: [], fundNavs: [] })
  })

  it('refuses to delete a fund whose sale was already spent', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(5_000_000, 100, bank) })
    await api.ask('POST', `/funds/${fund}/trades`, { body: sell(6_000_000, 100, bank) })
    const expense = { type: 'EXPENSE', amount: 5_500_000, categoryId: 1, paymentMethodId: 1, date: '2026-10-12' }
    expect((await api.ask('POST', '/transactions', { body: expense })).status).toBe(201)
    const answer = await api.ask('DELETE', `/funds/${fund}`)
    expect(answer.status).toBe(409)
    expect(answer.body.message).toContain('Ngân hàng')
  })
})

describe('accounts that hold funds', () => {
  it('a buy from a deleted account comes from the default instead', async () => {
    const { api, fund } = await mioWithVesaf()
    const wallet = (await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET', openingBalance: 3_000_000 } })).body.id
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, wallet) })
    const before = await total(api)
    expect((await api.ask('DELETE', `/accounts/${wallet}`)).status).toBe(204)
    expect((await api.ask('GET', `/funds/${fund}`)).body.trades[0]).toMatchObject({ via: 'ACCOUNT', account: { name: 'Ngân hàng' } })
    expect(await total(api)).toBe(before)
  })

  it('a buy from a deleted account, when the fund account is the default, was paid from money already there', async () => {
    const { api, bank, mio, fund } = await mioWithVesaf()
    await api.ask('PATCH', `/accounts/${mio}`, { body: { isDefault: true } })
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    const before = await total(api)
    expect((await api.ask('DELETE', `/accounts/${bank}`)).status).toBe(204)
    expect((await api.ask('GET', `/funds/${fund}`)).body.trades[0]).toMatchObject({ via: 'SELF' })
    expect(await total(api)).toBe(before)
    expect(await balances(api)).toEqual({ Mio: before })
  })

  it('refuses to delete an account that holds funds, or to make it anything but an investment', async () => {
    const { api, mio } = await mioWithVesaf()
    expect((await api.ask('DELETE', `/accounts/${mio}`)).status).toBe(409)
    expect((await api.ask('PATCH', `/accounts/${mio}`, { body: { type: 'SAVINGS' } })).status).toBe(409)
    expect((await api.ask('PATCH', `/accounts/${mio}`, { body: { name: 'VinaCapital Mio' } })).status).toBe(200)
  })

  it('names the fund trade a transfer belongs to and changes it only through the trade', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank) })
    await api.ask('POST', '/transfers', { body: { fromAccountId: bank, toAccountId: (await mioId(api)), amount: 1_000, date: '2026-10-03' } })
    const [own, owned] = (await api.ask('GET', '/transfers')).body as unknown as { id: number; fund: unknown }[]
    expect(own.fund).toBeNull()
    expect(owned.fund).toEqual({ id: fund, code: 'VESAF', kind: 'BUY' })
    expect((await api.ask('PATCH', `/transfers/${owned.id}`, { body: { amount: 5 } })).status).toBe(409)
    expect((await api.ask('DELETE', `/transfers/${owned.id}`)).status).toBe(409)
  })
})

describe('fund buy reminders', () => {
  const reminder = (fundId: number, accountId: number | null, extra: object = {}) => ({
    type: 'FUND_PURCHASE',
    title: 'Mua VESAF',
    fundId,
    accountId,
    amount: 2_000_000,
    dayOfMonth: 5,
    ...extra,
  })
  const notifications = async ({ ask }: Api, date: string) =>
    ((await ask('GET', '/notifications', { params: { date, time: '12:00' } })).body as unknown as { type: string; data: object }[]).filter(
      (n) => n.type === 'FUND_PURCHASE',
    )

  it('shows a monthly buy with what the buy form needs, until the buy is recorded', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    const created = await api.ask('POST', '/reminders', { body: reminder(fund, bank) })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ type: 'FUND_PURCHASE', fundId: fund, accountId: bank, amount: 2_000_000, dayOfMonth: 5 })

    expect(await notifications(api, '2026-10-03')).toEqual([
      expect.objectContaining({ data: { reminderId: created.body.id, fundId: fund, amount: 2_000_000, accountId: bank, dueDate: '2026-10-05' } }),
    ])
    await api.ask('POST', `/funds/${fund}/trades`, { body: buy(2_000_000, 100, bank, '2026-10-03') })
    expect(await notifications(api, '2026-10-03')).toEqual([])
  })

  it('keeps the other reminders as they were', async () => {
    const { api } = await mioWithVesaf()
    const [daily] = (await api.ask('GET', '/reminders')).body as unknown as object[]
    expect(daily).not.toHaveProperty('fundId')
    expect(daily).not.toHaveProperty('accountId')
  })

  it('refuses a buy reminder without its fund, with a category, or a second one for the same fund', async () => {
    const { api, bank, fund } = await mioWithVesaf()
    const create = async (body: object) => (await api.ask('POST', '/reminders', { body })).status
    expect(await create(reminder(99, bank))).toBe(404)
    expect(await create({ ...reminder(fund, bank), fundId: undefined })).toBe(400)
    expect(await create(reminder(fund, bank, { categoryId: 1 }))).toBe(400)
    expect(await create(reminder(fund, 99))).toBe(400)
    expect(await create({ type: 'RECURRING_PAYMENT', title: 'Tiền nhà', amount: 1, dayOfMonth: 1, fundId: fund })).toBe(400)
    expect(await create(reminder(fund, bank))).toBe(201)
    expect(await create(reminder(fund, null))).toBe(409)
  })

  it('goes with its fund, and pays from the default once its account is gone', async () => {
    const { api, fund } = await mioWithVesaf()
    const wallet = (await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET' } })).body.id
    await api.ask('POST', '/reminders', { body: reminder(fund, wallet) })
    await api.ask('DELETE', `/accounts/${wallet}`)
    const bank = (await api.ask('GET', '/accounts')).body[0].id
    expect(((await api.ask('GET', '/reminders')).body as unknown as object[])[1]).toMatchObject({ accountId: bank })
    await api.ask('DELETE', `/funds/${fund}`)
    expect((await api.ask('GET', '/reminders')).body).toHaveLength(1)
  })
})

async function mioId({ ask }: Api) {
  const accounts = (await ask('GET', '/accounts')).body as unknown as { id: number; name: string }[]
  return accounts.find((a) => a.name === 'Mio')!.id
}

describe('fund NAVs', () => {
  it('keeps one NAV a day, a hand-entered one over a fetched one', async () => {
    const { api, fund } = await mioWithVesaf()
    const save = async (nav: number, source?: string) =>
      (await api.ask('POST', '/funds/navs', { body: { navs: [{ fundId: fund, date: '2026-10-19', nav, ...(source ? { source } : {}) }] } })).body.changed
    expect(await save(22_000.5, 'AUTO')).toBe(1)
    expect(await save(22_000.5, 'AUTO')).toBe(0)
    expect(await save(22_100, 'AUTO')).toBe(1)
    expect(await save(22_200)).toBe(1)
    expect(await save(22_300, 'AUTO')).toBe(0)
    const { navs } = (await api.ask('GET', `/funds/${fund}`)).body
    expect(navs).toEqual([{ id: navs[0].id, date: '2026-10-19', nav: 22_200, source: 'MANUAL' }])
    expect((await api.ask('POST', '/funds/navs', { body: { navs: [{ fundId: fund, date: '2026-10-19', nav: 1.234 }] } })).status).toBe(400)
    expect((await api.ask('POST', '/funds/navs', { body: { navs: [{ fundId: 99, date: '2026-10-19', nav: 1 }] } })).status).toBe(404)
    expect((await api.ask('DELETE', `/funds/${fund}/navs/${navs[0].id}`)).status).toBe(204)
    expect((await api.ask('GET', `/funds/${fund}`)).body).toMatchObject({ navs: [], nav: null })
  })
})
