import * as ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'
import { seed } from './store'

// Accounts: where the money is. Every transaction belongs to one once any exists, money moves
// between them with transfers, and no write may push a balance below zero.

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
const transfer = (id: number, fromAccountId: number, toAccountId: number, amount: number, date = '2026-10-02', note: string | null = null) => ({
  id,
  fromAccountId,
  toAccountId,
  amount,
  date,
  note,
  ...stamps,
})
const spent = (id: number, accountId: number | null, amount: number, note: string) => ({
  id,
  type: 'EXPENSE',
  amount,
  categoryId: 1,
  paymentMethodId: 1,
  date: '2026-10-03',
  time: null,
  note,
  accountId,
  ...stamps,
})
const earned = (id: number, accountId: number | null, amount: number, note: string) => ({ ...spent(id, accountId, amount, note), type: 'INCOME', categoryId: 10 })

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

const restore = ({ ask }: Api, file: Uint8Array, mode: 'replace' | 'merge', step: 'restore' | 'preview' = 'restore') =>
  ask('POST', `/data/backup/${step}`, { file, params: { mode } })

const twoAccounts = () => ({
  accounts: [account(3, 'Ngân hàng', true, 1_000_000), account(7, 'Ví', false, 0, 'E_WALLET')],
  transfers: [transfer(5, 3, 7, 200_000)],
  transactions: [earned(1, 3, 500_000, 'Lương'), spent(2, 7, 50_000, 'Cà phê')],
})

describe('accounts in the stored data and the backup file', () => {
  it('reads a save from before accounts existed as having none', async () => {
    const old = seed() as unknown as Record<string, any>
    old.schema = 3
    delete old.accounts
    delete old.transfers
    delete old.nextId.accounts
    delete old.nextId.transfers
    const { accountId: _a, ...transaction } = { ...spent(1, null, 100, 'Cũ'), deletedAt: null }
    old.transactions = [transaction]
    old.goals = [{ id: 1, name: 'Du lịch', targetAmount: 1000, deadline: '2027-01-01', ...stamps }]
    old.goalContributions = [{ id: 1, goalId: 1, amount: 100, date: '2026-10-01', note: null, ...stamps }]
    const api = apiOn(old as unknown as Data)

    const { data } = await exported(api)
    expect(data).toMatchObject({ accounts: [], transfers: [] })
    expect(data.transactions[0].accountId).toBeNull()
    expect(data.goals[0].accountId).toBeNull()
    expect(data.goalContributions[0].transferId).toBeNull()
    await api.ask('PATCH', '/settings', { body: { budgetThresholds: [50] } })
    expect(api.saved()).toMatchObject({ schema: 6, accounts: [], transfers: [], nextId: { accounts: 1, transfers: 1 } })
  })

  it('replace brings accounts, transfers and what points at them, with their ids', async () => {
    const api = apiOn()
    const records = {
      ...twoAccounts(),
      goals: [{ id: 2, name: 'Du lịch', targetAmount: 1_000_000, deadline: '2027-03-31', accountId: 7, ...stamps }],
      goalContributions: [{ id: 4, goalId: 2, amount: 200_000, date: '2026-10-02', note: null, transferId: 5, ...stamps }],
    }
    expect((await restore(api, await fileWith(records), 'replace')).status).toBe(200)

    const backup = await exported(api)
    expect(backup.version).toBe(6)
    expect(backup.data).toMatchObject(records)
    expect(api.saved()?.nextId).toMatchObject({ accounts: 8, transfers: 6 })
  })

  it('merging the same file twice adds nothing the second time', async () => {
    const api = apiOn()
    const file = await fileWith(twoAccounts())
    expect((await restore(api, file, 'merge')).body.counts).toMatchObject({ accounts: { add: 2 }, transfers: { add: 1 }, transactions: { add: 2 } })
    expect((await restore(api, file, 'merge')).body.counts).toMatchObject({
      accounts: { add: 0, skip: 2, conflicts: 0 },
      transfers: { add: 0, skip: 1 },
      transactions: { add: 0, skip: 2 },
    })
    const { data } = await exported(api)
    expect(data.accounts.map((a: { name: string; isDefault: boolean }) => [a.name, a.isDefault])).toEqual([
      ['Ngân hàng', true],
      ['Ví', false],
    ])
  })

  it('merge keeps the account that is here when the names match, and the default that is here', async () => {
    const api = apiOn()
    await restore(api, await fileWith({ accounts: [account(1, 'Ví', true)] }), 'replace')

    const file = await fileWith({
      accounts: [account(4, 'Ví', false, 0, 'CASH'), account(5, 'Đầu tư', true, 0, 'INVESTMENT')],
      transfers: [transfer(1, 5, 4, 100)],
      transactions: [spent(9, 4, 10, 'Trà đá')],
    })
    const report = await restore(api, file, 'merge')
    expect(report.body.counts.accounts).toEqual({ inFile: 2, add: 1, skip: 1, conflicts: 1, remove: 0 })

    const { data } = await exported(api)
    expect(data.accounts.map((a: any) => [a.id, a.name, a.type, a.isDefault])).toEqual([
      [1, 'Ví', 'BANK', true],
      [2, 'Đầu tư', 'INVESTMENT', false],
    ])
    expect(data.transactions[0]).toMatchObject({ note: 'Trà đá', accountId: 1 })
    expect(data.transfers[0]).toMatchObject({ fromAccountId: 2, toAccountId: 1 })
  })

  it('merge puts transactions that name no account into the default account', async () => {
    const api = apiOn()
    await restore(api, await fileWith({ accounts: [account(1, 'Ví'), account(2, 'Ngân hàng', true)] }), 'replace')
    const version3 = await fileWith({ transactions: [spent(1, null, 10, 'Cũ')] }, (backup) => {
      backup.version = 3
      delete backup.data.accounts
      delete backup.data.transfers
      for (const x of backup.data.transactions) delete x.accountId
    })
    expect((await restore(api, version3, 'merge')).status).toBe(200)
    expect((await exported(api)).data.transactions[0]).toMatchObject({ note: 'Cũ', accountId: 2 })
  })

  it('merge gives the transactions that are here to the default account a file brings', async () => {
    const api = apiOn()
    await api.ask('POST', '/transactions', { body: { type: 'EXPENSE', amount: 10, categoryId: 1, paymentMethodId: 1, date: '2026-10-01' } })
    await restore(api, await fileWith({ accounts: [account(6, 'Ví'), account(9, 'Ngân hàng', true)] }), 'merge')

    const { data } = await exported(api)
    const bank = data.accounts.find((a: { name: string }) => a.name === 'Ngân hàng')
    expect(bank.isDefault).toBe(true)
    expect(data.transactions[0].accountId).toBe(bank.id)
  })

  it('merge keeps two transfers that look the same as two', async () => {
    const api = apiOn()
    const records = { accounts: [account(1, 'Ví', true), account(2, 'Ngân hàng')], transfers: [transfer(1, 2, 1, 100), transfer(2, 2, 1, 100)] }
    await restore(api, await fileWith(records), 'merge')
    expect((await exported(api)).data.transfers).toHaveLength(2)
  })

  it('still reads the backups of every earlier version', async () => {
    const older = (version: number) =>
      fileWith({ transactions: [spent(1, null, 10, 'Cũ')] }, (backup) => {
        backup.version = version
        delete backup.data.accounts
        delete backup.data.transfers
        for (const x of backup.data.transactions) delete x.accountId
        if (version < 3) {
          delete backup.data.goals
          delete backup.data.goalContributions
        }
        if (version < 2) delete backup.data.settings.openingBalance
      })
    for (const version of [1, 2, 3]) {
      const api = apiOn()
      expect((await restore(api, await older(version), 'replace', 'preview')).status).toBe(200)
      expect((await restore(api, await older(version), 'replace')).status).toBe(200)
      expect((await exported(api)).data).toMatchObject({ accounts: [], transfers: [], transactions: [{ note: 'Cũ', accountId: null }] })
    }
  })

  it('refuses a file whose accounts do not hold together', async () => {
    const api = apiOn()
    const base = twoAccounts()
    const refused = [
      await fileWith({ ...base, accounts: [account(3, 'Ngân hàng', true), account(7, 'Ví', true)] }),
      await fileWith({ ...base, accounts: [account(3, 'Ngân hàng'), account(7, 'Ví')] }),
      await fileWith({ ...base, accounts: [account(3, 'Ví', true), account(7, 'Ví')] }),
      await fileWith({ ...base, transactions: [spent(1, null, 10, 'Thiếu tài khoản')] }),
      await fileWith({ ...base, transactions: [spent(1, 99, 10, 'Tài khoản lạ')] }),
      await fileWith({ transactions: [spent(1, 3, 10, 'Không có tài khoản nào')] }),
      await fileWith({ ...base, transfers: [transfer(5, 3, 3, 100)] }),
      await fileWith({ ...base, transfers: [transfer(5, 3, 99, 100)] }),
      await fileWith({ ...base, accounts: [account(3, 'Ngân hàng', true, -1), account(7, 'Ví')] }),
      await fileWith({ ...base, accounts: [account(3, 'Ngân hàng', true, 0, 'CRYPTO'), account(7, 'Ví')] }),
      await fileWith({
        ...base,
        goals: [{ id: 1, name: 'Du lịch', targetAmount: 1000, deadline: '2027-01-01', accountId: 99, ...stamps }],
      }),
      await fileWith({
        ...base,
        goals: [{ id: 1, name: 'Du lịch', targetAmount: 1000, deadline: '2027-01-01', accountId: 7, ...stamps }],
        goalContributions: [{ id: 1, goalId: 1, amount: 100, date: '2026-10-02', note: null, transferId: 99, ...stamps }],
      }),
      await fileWith({
        ...base,
        goals: [{ id: 1, name: 'Du lịch', targetAmount: 1000, deadline: '2027-01-01', accountId: 7, ...stamps }],
        goalContributions: [1, 2].map((id) => ({ id, goalId: 1, amount: 100, date: '2026-10-02', note: null, transferId: 5, ...stamps })),
      }),
      await fileWith({}, (backup) => (backup.version = 7)),
    ]
    for (const [index, file] of refused.entries()) {
      const answer = await restore(api, file, 'replace')
      expect(answer.status, `file ${index}`).toBe(400)
      expect(answer.body.errors.length).toBeGreaterThan(0)
    }
    expect((await exported(api)).data.accounts).toEqual([])
  })

  it('previews what a restore would do to the accounts without writing', async () => {
    const api = apiOn()
    const report = await restore(api, await fileWith(twoAccounts()), 'replace', 'preview')
    expect(report.body.counts).toMatchObject({
      accounts: { inFile: 2, add: 2, skip: 0, conflicts: 0, remove: 0 },
      transfers: { inFile: 1, add: 1, skip: 0, conflicts: 0, remove: 0 },
    })
    expect((await exported(api)).data.accounts).toEqual([])
  })
})

const income = (amount: number, accountId?: number, extra: object = {}) => ({
  type: 'INCOME',
  amount,
  categoryId: 10,
  paymentMethodId: 1,
  date: '2026-10-01',
  ...(accountId === undefined ? {} : { accountId }),
  ...extra,
})
const expense = (amount: number, accountId?: number, extra: object = {}) => ({ ...income(amount, accountId, extra), type: 'EXPENSE', categoryId: 1 })

const balances = async ({ ask }: Api): Promise<Record<string, number>> =>
  Object.fromEntries(((await ask('GET', '/accounts')).body as unknown as { name: string; balance: number }[]).map((a) => [a.name, a.balance]))
const total = async ({ ask }: Api) => (await ask('GET', '/statistics/balance')).body.balance as number
const october = { params: { from: '2026-10-01', to: '2026-10-31' } }

/** A bank account (default, id 1) holding 4,000,000 and a wallet (id 2) holding 300,000. */
async function bankAndWallet() {
  const api = apiOn()
  await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 4_000_000 } })
  await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET', openingBalance: 300_000 } })
  return api
}

describe('accounts and the default account', () => {
  it('gives everything there was to the first account, which becomes the default', async () => {
    const api = apiOn()
    await api.ask('PATCH', '/settings', { body: { openingBalance: 1_000_000 } })
    await api.ask('POST', '/transactions', { body: income(5_000_000) })
    await api.ask('POST', '/transactions', { body: expense(2_000_000) })
    expect(await total(api)).toBe(4_000_000)
    // Without accounts the answers are what they always were.
    expect((await api.ask('GET', '/transactions')).body.data[0]).not.toHaveProperty('account')
    expect((await api.ask('GET', '/accounts')).body).toEqual([])

    const created = await api.ask('POST', '/accounts', { body: { name: ' Ngân hàng ', type: 'BANK' } })
    expect(created.status).toBe(201)
    expect((await api.ask('GET', '/accounts')).body).toEqual([
      { id: 1, name: 'Ngân hàng', type: 'BANK', openingBalance: 1_000_000, isDefault: true, categoryId: null, balance: 4_000_000 },
    ])
    expect(await total(api)).toBe(4_000_000)
    expect((await api.ask('GET', '/settings')).body.openingBalance).toBe(0)
    const listed = (await api.ask('GET', '/transactions')).body.data as { account: object }[]
    expect(listed.map((x) => x.account)).toEqual([
      { id: 1, name: 'Ngân hàng', type: 'BANK' },
      { id: 1, name: 'Ngân hàng', type: 'BANK' },
    ])
  })

  it('moves the default to the account that asks for it, and moves no transaction', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/transactions', { body: expense(100) })
    expect((await api.ask('PATCH', '/accounts/2', { body: { isDefault: true } })).status).toBe(200)
    const accounts = (await api.ask('GET', '/accounts')).body as unknown as { name: string; isDefault: boolean }[]
    expect(accounts.map((a) => [a.name, a.isDefault])).toEqual([
      ['Ví', true],
      ['Ngân hàng', false],
    ])
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_999_900, Ví: 300_000 })
    // What comes without an account now goes to the new default.
    await api.ask('POST', '/transactions', { body: expense(100) })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_999_900, Ví: 299_900 })

    const third = await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT', isDefault: true } })
    expect(third.body).toMatchObject({ id: 3, isDefault: true })
    expect(((await api.ask('GET', '/accounts')).body as unknown as { isDefault: boolean }[]).filter((a) => a.isDefault)).toHaveLength(1)
  })

  it('refuses what is not an account', async () => {
    const api = await bankAndWallet()
    expect((await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'CASH' } })).status).toBe(409)
    expect((await api.ask('PATCH', '/accounts/1', { body: { name: 'Ví' } })).status).toBe(409)
    expect((await api.ask('PATCH', '/accounts/1', { body: { name: 'Ngân hàng', type: 'SAVINGS' } })).status).toBe(200)
    expect((await api.ask('PATCH', '/accounts/1', { body: { isDefault: false } })).status).toBe(400)
    expect((await api.ask('PATCH', '/accounts/9', { body: { name: 'Khác' } })).status).toBe(404)
    for (const change of [{ type: 'CRYPTO' }, { openingBalance: -1 }, { openingBalance: 1.5 }, { name: ' ' }, { color: 'red' }]) {
      expect((await api.ask('POST', '/accounts', { body: { name: 'Khác', type: 'CASH', ...change } })).status).toBe(400)
    }
    expect((await api.ask('GET', '/accounts')).body).toHaveLength(2)
  })

  it('puts a transaction in the account it names, or in the default', async () => {
    const api = await bankAndWallet()
    expect((await api.ask('POST', '/transactions', { body: expense(1_000) })).body.account).toMatchObject({ name: 'Ngân hàng' })
    expect((await api.ask('POST', '/transactions', { body: expense(2_000, 2) })).body.account).toMatchObject({ name: 'Ví' })
    expect((await api.ask('POST', '/transactions', { body: expense(1, 9) })).status).toBe(400)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_999_000, Ví: 298_000 })

    expect((await api.ask('PATCH', '/transactions/1', { body: { accountId: 2 } })).body.account).toMatchObject({ name: 'Ví' })
    expect((await api.ask('PATCH', '/transactions/1', { body: { note: 'Sửa ghi chú' } })).body.account).toMatchObject({ name: 'Ví' })
    expect((await api.ask('PATCH', '/transactions/1', { body: { accountId: 9 } })).status).toBe(400)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 4_000_000, Ví: 297_000 })

    const ofWallet = (await api.ask('GET', '/transactions', { params: { accountId: 2 } })).body
    expect(ofWallet.meta.total).toBe(2)
    expect((await api.ask('GET', '/transactions', { params: { accountId: 1 } })).body.meta.total).toBe(0)
  })

  it('takes no account while there is none', async () => {
    const api = apiOn()
    expect((await api.ask('POST', '/transactions', { body: expense(100, 1) })).status).toBe(400)
    expect((await api.ask('POST', '/transactions', { body: expense(100) })).status).toBe(201)
    expect((await api.ask('GET', '/transactions', { params: { accountId: 1 } })).body.meta.total).toBe(0)
  })

  it('keeps the opening balance on the accounts once there are any', async () => {
    const api = await bankAndWallet()
    expect((await api.ask('PATCH', '/settings', { body: { openingBalance: 5 } })).status).toBe(409)
    expect((await api.ask('PATCH', '/settings', { body: { budgetThresholds: [50] } })).status).toBe(200)
    expect((await api.ask('PATCH', '/accounts/2', { body: { openingBalance: 500_000 } })).body).toMatchObject({ openingBalance: 500_000, balance: 500_000 })
    expect(await total(api)).toBe(4_500_000)
  })
})

describe('no account goes below zero', () => {
  it('refuses spending more than the account holds, and names it', async () => {
    const api = await bankAndWallet()
    const refused = await api.ask('POST', '/transactions', { body: expense(500_000, 2) })
    expect(refused.status).toBe(409)
    expect(refused.body.message).toContain('Ví')
    expect((await api.ask('GET', '/transactions')).body.meta.total).toBe(0)
    expect((await api.ask('POST', '/transactions', { body: expense(300_000, 2) })).status).toBe(201)
    expect(await balances(api)).toMatchObject({ Ví: 0 })
  })

  it('refuses every other way of emptying an account', async () => {
    const api = apiOn()
    await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET' } })
    await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 50_000 } })
    await api.ask('POST', '/transactions', { body: income(300_000, 1) })
    await api.ask('POST', '/transactions', { body: expense(100_000, 1) })

    // Taking the income away, raising the expense, moving the income elsewhere, lowering what it opened with.
    expect((await api.ask('DELETE', '/transactions/1')).status).toBe(409)
    expect((await api.ask('PATCH', '/transactions/2', { body: { amount: 300_001 } })).status).toBe(409)
    expect((await api.ask('PATCH', '/transactions/1', { body: { accountId: 2 } })).status).toBe(409)
    expect((await api.ask('PATCH', '/transactions/1', { body: { amount: 99_999 } })).status).toBe(409)
    await api.ask('POST', '/transactions', { body: expense(50_000, 2) })
    expect((await api.ask('PATCH', '/accounts/2', { body: { openingBalance: 49_999 } })).status).toBe(409)

    // Bringing back a deleted expense the account can no longer pay.
    expect((await api.ask('DELETE', '/transactions/2')).status).toBe(204)
    expect((await api.ask('POST', '/transactions', { body: expense(250_000, 1) })).status).toBe(201)
    expect((await api.ask('POST', '/transactions/2/restore')).status).toBe(409)
    expect(await balances(api)).toEqual({ Ví: 50_000, 'Ngân hàng': 0 })
  })

  it('saves none of a batch when one row empties an account', async () => {
    const api = await bankAndWallet()
    const batch = await api.ask('POST', '/transactions/bulk', { body: { items: [expense(200_000, 2), expense(200_000, 2)] } })
    expect(batch.status).toBe(409)
    expect((await api.ask('GET', '/transactions')).body.meta.total).toBe(0)
  })

  it('lets an account that was already below zero recover, but not sink further', async () => {
    const api = apiOn()
    await api.ask('POST', '/transactions', { body: expense(200_000) })
    expect((await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'CASH' } })).status).toBe(201)
    expect(await balances(api)).toEqual({ Ví: -200_000 })

    expect((await api.ask('POST', '/transactions', { body: income(50_000) })).status).toBe(201)
    expect((await api.ask('POST', '/transactions', { body: expense(10_000) })).status).toBe(409)
    expect(await balances(api)).toEqual({ Ví: -150_000 })
  })
})

describe('transfers between accounts', () => {
  it('moves money without touching income, spending or budgets', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/transactions', { body: expense(100_000, 1) })
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 1_000_000 } })
    const before = [await total(api), (await api.ask('GET', '/statistics/summary', october)).body, (await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body]

    const moved = await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 1_000_000, date: '2026-10-05', note: ' Rút tiền ' } })
    expect(moved.status).toBe(201)
    expect(moved.body).toEqual({
      id: 1,
      from: { id: 1, name: 'Ngân hàng', type: 'BANK' },
      to: { id: 2, name: 'Ví', type: 'E_WALLET' },
      amount: 1_000_000,
      date: '2026-10-05',
      note: 'Rút tiền',
      goal: null,
      fund: null,
    })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 2_900_000, Ví: 1_300_000 })
    expect([await total(api), (await api.ask('GET', '/statistics/summary', october)).body, (await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body]).toEqual(before)
    expect((await api.ask('GET', '/transactions')).body.meta.total).toBe(1)
  })

  it('counts money put into savings or an investment against the overall budget', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/accounts', { body: { name: 'Tiết kiệm', type: 'SAVINGS' } })
    await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT' } })
    await api.ask('POST', '/transactions', { body: expense(100_000, 1) })
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 2_000_000 } })
    await api.ask('POST', '/budgets', { body: { month: '2026-10', categoryId: 1, amount: 500_000 } })
    const move = (fromAccountId: number, toAccountId: number, amount: number) =>
      api.ask('POST', '/transfers', { body: { fromAccountId, toAccountId, amount, date: '2026-10-05' } })
    await move(1, 3, 1_000_000)
    await move(2, 4, 200_000)
    await move(3, 4, 300_000) // between two set-aside accounts: not spent
    await move(4, 1, 100_000) // taken back out: no longer spent
    await move(1, 2, 50_000) // everyday to everyday: not spent

    const budgets = (await api.ask('GET', '/budgets', { params: { month: '2026-10', date: '2026-10-05' } })).body
    expect(budgets.overall).toMatchObject({ spent: 1_200_000, remaining: 800_000 })
    expect(budgets.categories[0]).toMatchObject({ spent: 100_000 })
    const pace = (await api.ask('GET', '/statistics/pace', { params: { month: '2026-10', date: '2026-10-05' } })).body
    expect(pace.points[4].spent).toBe(1_200_000)
    expect((await api.ask('GET', '/statistics/summary', october)).body).toMatchObject({ expense: 100_000 })

    // Taking out more than this month put aside never brings spending below zero.
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 3, amount: 500_000, date: '2026-09-30' } })
    await move(3, 1, 1_200_000)
    await move(4, 1, 400_000)
    expect((await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.overall).toMatchObject({ spent: 0, remaining: 2_000_000 })
  })

  it('counts money put into savings against the budget of the category the account is linked to', async () => {
    const api = await bankAndWallet()
    // Category 8 is the seeded expense "Tiết kiệm / đầu tư"; 10 is an income category.
    expect((await api.ask('POST', '/accounts', { body: { name: 'Tiết kiệm', type: 'SAVINGS', categoryId: 10 } })).status).toBe(400)
    expect((await api.ask('POST', '/accounts', { body: { name: 'Tiết kiệm', type: 'SAVINGS', categoryId: 8 } })).body).toMatchObject({ id: 3, categoryId: 8 })
    await api.ask('POST', '/budgets', { body: { month: '2026-10', categoryId: 8, amount: 2_000_000 } })
    const move = (fromAccountId: number, toAccountId: number, amount: number) =>
      api.ask('POST', '/transfers', { body: { fromAccountId, toAccountId, amount, date: '2026-10-05' } })
    const spentOf8 = async () => (await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.categories[0].spent

    await move(1, 3, 1_500_000)
    await move(3, 1, 500_000)
    expect(await spentOf8()).toBe(1_000_000)

    expect((await api.ask('PATCH', '/accounts/3', { body: { categoryId: null } })).body.categoryId).toBeNull()
    expect(await spentOf8()).toBe(0)
    await api.ask('PATCH', '/accounts/3', { body: { categoryId: 8 } })
    expect((await api.ask('PATCH', '/accounts/3', { body: { name: 'Tiết kiệm MB' } })).body.categoryId).toBe(8)

    // The account loses the category with it; a backup from before the link restores with none.
    await api.ask('DELETE', '/categories/8')
    expect((await api.ask('GET', '/accounts')).body[2]).toMatchObject({ name: 'Tiết kiệm MB', categoryId: null })
    const old = await fileWith({ accounts: [account(1, 'Ngân hàng', true)] }, (backup) => {
      backup.version = 4
      delete backup.data.accounts[0].categoryId
    })
    expect((await restore(api, old, 'replace')).status).toBe(200)
    expect((await api.ask('GET', '/accounts')).body[0]).toMatchObject({ name: 'Ngân hàng', categoryId: null })
  })

  it('refuses a transfer the account cannot pay, or that goes nowhere', async () => {
    const api = await bankAndWallet()
    const transferOf = (body: object) => api.ask('POST', '/transfers', { body: { fromAccountId: 2, toAccountId: 1, amount: 100, date: '2026-10-05', ...body } })
    const short = await transferOf({ amount: 5_000_000 })
    expect(short.status).toBe(409)
    expect(short.body.message).toContain('Ví')
    for (const change of [{ toAccountId: 2 }, { amount: 0 }, { amount: 1.5 }, { toAccountId: 9 }, { fromAccountId: 9 }, { date: '2026-02-30' }, { fee: 1 }]) {
      expect((await transferOf(change)).status).toBe(400)
    }
    expect((await api.ask('GET', '/transfers')).body).toEqual([])
  })

  it('follows a transfer that is changed or deleted', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT' } })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 1_000_000, date: '2026-10-05' } })

    expect((await api.ask('PATCH', '/transfers/1', { body: { toAccountId: 3, amount: 500_000 } })).body).toMatchObject({ to: { name: 'Đầu tư' }, amount: 500_000, note: null })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_500_000, Ví: 300_000, 'Đầu tư': 500_000 })
    expect((await api.ask('PATCH', '/transfers/1', { body: { amount: 4_000_001 } })).status).toBe(409)
    expect((await api.ask('PATCH', '/transfers/1', { body: { toAccountId: 1 } })).status).toBe(400)

    // The money was spent where it arrived: the transfer cannot be undone any more.
    await api.ask('POST', '/transactions', { body: expense(400_000, 3) })
    expect((await api.ask('DELETE', '/transfers/1')).status).toBe(409)
    expect((await api.ask('DELETE', '/transactions/1')).status).toBe(204)
    expect((await api.ask('DELETE', '/transfers/1')).status).toBe(204)
    expect((await api.ask('DELETE', '/transfers/1')).status).toBe(404)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 4_000_000, Ví: 300_000, 'Đầu tư': 0 })
  })

  it('lists the newest first, and those of one account', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT' } })
    const move = (fromAccountId: number, toAccountId: number, date: string) => api.ask('POST', '/transfers', { body: { fromAccountId, toAccountId, amount: 100, date } })
    await move(1, 2, '2026-10-01')
    await move(1, 3, '2026-10-03')
    await move(2, 1, '2026-10-03')

    const ids = async (params?: Record<string, number>) => ((await api.ask('GET', '/transfers', { params })).body as unknown as { id: number }[]).map((x) => x.id)
    expect(await ids()).toEqual([3, 2, 1])
    expect(await ids({ accountId: 2 })).toEqual([3, 1])
    expect(await ids({ accountId: 3 })).toEqual([2])
  })
})

describe('deleting an account', () => {
  it('gives what it held to the default account', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT' } })
    await api.ask('POST', '/transactions', { body: expense(100_000, 2, { note: 'Cà phê' }) })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 1_000_000, date: '2026-10-05' } })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 2, toAccountId: 3, amount: 200_000, date: '2026-10-06' } })
    const before = await total(api)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000, Ví: 1_000_000, 'Đầu tư': 200_000 })

    expect((await api.ask('DELETE', '/accounts/2')).status).toBe(204)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 4_000_000, 'Đầu tư': 200_000 })
    expect(await total(api)).toBe(before)
    expect((await api.ask('GET', '/transactions')).body.data[0]).toMatchObject({ note: 'Cà phê', account: { name: 'Ngân hàng' } })
    // The transfer to the default is gone; the one to a third account now leaves the default.
    expect((await api.ask('GET', '/transfers')).body).toMatchObject([{ id: 2, from: { name: 'Ngân hàng' }, to: { name: 'Đầu tư' }, amount: 200_000 }])
    expect((await api.ask('DELETE', '/accounts/2')).status).toBe(404)
  })

  it('keeps a default as long as there is another account', async () => {
    const api = await bankAndWallet()
    expect((await api.ask('DELETE', '/accounts/1')).status).toBe(409)
    expect((await api.ask('GET', '/accounts')).body).toHaveLength(2)
  })

  it('goes back to no account at all when the last one is deleted', async () => {
    const api = await bankAndWallet()
    await api.ask('POST', '/transactions', { body: expense(100_000, 2) })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 50_000, date: '2026-10-05' } })
    const before = await total(api)

    expect((await api.ask('DELETE', '/accounts/2')).status).toBe(204)
    expect((await api.ask('DELETE', '/accounts/1')).status).toBe(204)
    expect((await api.ask('GET', '/accounts')).body).toEqual([])
    expect((await api.ask('GET', '/transfers')).body).toEqual([])
    expect(await total(api)).toBe(before)
    expect((await api.ask('GET', '/settings')).body.openingBalance).toBe(4_300_000)
    expect((await api.ask('GET', '/transactions')).body.data[0]).not.toHaveProperty('account')
    expect((await exported(api)).data.transactions[0].accountId).toBeNull()
  })

  it('lets an account that is below zero be deleted', async () => {
    const api = apiOn()
    await api.ask('POST', '/transactions', { body: expense(200_000) })
    await api.ask('POST', '/accounts', { body: { name: 'Cũ', type: 'CASH' } })
    await api.ask('POST', '/accounts', { body: { name: 'Mới', type: 'BANK', openingBalance: 500_000, isDefault: true } })
    expect((await api.ask('DELETE', '/accounts/1')).status).toBe(204)
    expect(await balances(api)).toEqual({ Mới: 300_000 })
  })
})

describe('accounts in Excel files and in batches', () => {
  /** The same API with the Excel library the apps hand in. */
  function withExcel() {
    let saved: Data | null = null
    const api = createLocalApi({
      persistence: { load: async () => saved, save: async (data) => void (saved = data) },
      loadExcel: () => Promise.resolve(ExcelJS),
    })
    const ask = async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
      const answer = await api.request({ method, path, ...extra })
      return { status: answer.status, body: answer.body as Record<string, any>, file: answer.file }
    }
    return { ask, saved: () => saved }
  }

  async function sheets(file: Uint8Array) {
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(file as unknown as ArrayBuffer)
    return Object.fromEntries(book.worksheets.map((sheet) => [sheet.name, (sheet.getSheetValues() as unknown[][]).filter(Boolean).map((row) => row.slice(1))]))
  }

  async function workbook(rows: unknown[][]) {
    const book = new ExcelJS.Workbook()
    book.addWorksheet('Transactions').addRows(rows)
    return new Uint8Array(await book.xlsx.writeBuffer())
  }
  const HEADER = ['Type', 'Amount', 'Category', 'Date', 'Time', 'Payment Method', 'Note']
  const row = (amount: number, note: string, account?: string) => ['EXPENSE', amount, 'Ăn uống', '2026-10-03', null, 'Tiền mặt', note, ...(account === undefined ? [] : [account])]

  async function twoAccountsWithExcel() {
    const api = withExcel()
    await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 1_000_000 } })
    await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET', openingBalance: 100_000 } })
    return api
  }

  it('exports no account column while there is no account', async () => {
    const api = withExcel()
    await api.ask('POST', '/transactions', { body: expense(100) })
    const file = await sheets((await api.ask('GET', '/data/excel/export', { params: { scope: 'all' } })).file!.bytes)
    expect(file.Transactions[0]).toEqual(HEADER)
    expect(Object.keys(file)).toEqual(['Transactions', 'Categories', 'Payment Methods', 'Budgets', 'Reminders'])
    expect((await sheets((await api.ask('GET', '/data/excel/template')).file!.bytes)).Transactions[0]).toEqual(HEADER)
  })

  it('exports the account of each transaction, the accounts and the transfers', async () => {
    const api = await twoAccountsWithExcel()
    await api.ask('POST', '/transactions', { body: expense(5_000, 2, { note: 'Cà phê' }) })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 200_000, date: '2026-10-05', note: 'Nạp ví' } })
    const file = await sheets((await api.ask('GET', '/data/excel/export', { params: { scope: 'all' } })).file!.bytes)
    expect(file.Transactions).toEqual([[...HEADER, 'Account'], ['EXPENSE', 5_000, 'Ăn uống', '2026-10-01', undefined, 'Tiền mặt', 'Cà phê', 'Ví']])
    expect(file.Accounts.slice(1)).toEqual([
      ['Ngân hàng', 'BANK', 1_000_000, true],
      ['Ví', 'E_WALLET', 100_000, false],
    ])
    expect(file.Transfers.slice(1)).toEqual([['2026-10-05', 'Ngân hàng', 'Ví', 200_000, 'Nạp ví']])
    expect((await sheets((await api.ask('GET', '/data/excel/template')).file!.bytes)).Transactions[0]).toEqual([...HEADER, 'Account'])
  })

  it('imports each row into the account it names, or into the default', async () => {
    const api = await twoAccountsWithExcel()
    const file = await workbook([[...HEADER, 'Tài khoản'], row(1_000, 'Không ghi tài khoản', ''), row(2_000, 'Vào ví', 'ví'), row(3_000, 'Tên lạ', 'Két sắt')])

    const preview = await api.ask('POST', '/data/excel/preview', { file })
    expect(preview.body).toMatchObject({ total: 3, toImport: 2, errors: 1 })
    expect(preview.body.issues[0].messages).toEqual(['Không tìm thấy tài khoản "Két sắt"'])
    expect((await api.ask('POST', '/data/excel/import', { file })).body.imported).toBe(2)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 999_000, Ví: 98_000 })

    // A file without the column is complete: its rows go to the default account.
    await api.ask('POST', '/data/excel/import', { file: await workbook([HEADER, row(4_000, 'File cũ')]) })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 995_000, Ví: 98_000 })
  })

  it('takes the same row in another account for another transaction, and its own export for nothing new', async () => {
    const api = await twoAccountsWithExcel()
    await api.ask('POST', '/data/excel/import', { file: await workbook([[...HEADER, 'Account'], row(1_000, 'Cà phê', 'Ví')]) })
    const again = await api.ask('POST', '/data/excel/preview', { file: await workbook([[...HEADER, 'Account'], row(1_000, 'Cà phê', 'Ví'), row(1_000, 'Cà phê', 'Ngân hàng')]) })
    expect(again.body).toMatchObject({ duplicates: 1, toImport: 1 })

    const exportedFile = (await api.ask('GET', '/data/excel/export')).file!.bytes
    expect((await api.ask('POST', '/data/excel/preview', { file: exportedFile })).body).toMatchObject({ total: 1, duplicates: 1, toImport: 0 })
  })

  it('gives back the account of each refused row in the error file', async () => {
    const api = await twoAccountsWithExcel()
    const file = await workbook([[...HEADER, 'Account'], ['EXPENSE', 0, 'Ăn uống', '2026-10-03', null, 'Tiền mặt', 'Sai số tiền', 'Ví'], row(1_000, 'Tên lạ', 'Két sắt')])
    const errors = await sheets((await api.ask('POST', '/data/excel/errors', { file })).file!.bytes)
    expect(errors.Transactions[0]).toEqual([...HEADER, 'Account', 'Error'])
    expect(errors.Transactions.slice(1).map((r: unknown[]) => r[7])).toEqual(['Ví', 'Két sắt'])
  })

  it('refuses an account column while the app has no account', async () => {
    const api = withExcel()
    const preview = await api.ask('POST', '/data/excel/preview', { file: await workbook([[...HEADER, 'Account'], row(1_000, 'Cà phê', 'Ví'), row(2_000, 'Trà', '')]) })
    expect(preview.body).toMatchObject({ errors: 1, toImport: 1 })
  })

  it('imports nothing of a file that empties an account', async () => {
    const api = await twoAccountsWithExcel()
    const answer = await api.ask('POST', '/data/excel/import', { file: await workbook([[...HEADER, 'Account'], row(60_000, 'Một', 'Ví'), row(60_000, 'Hai', 'Ví')]) })
    expect(answer.status).toBe(409)
    expect(answer.body.message).toContain('Ví')
    expect((await api.ask('GET', '/transactions')).body.meta.total).toBe(0)
  })

  it('saves each row of a batch in the account it names', async () => {
    const api = await bankAndWallet()
    const batch = await api.ask('POST', '/transactions/bulk', { body: { items: [expense(1_000, 2), expense(2_000)] } })
    expect(batch.status).toBe(201)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_998_000, Ví: 299_000 })
  })

  it('does not double a transaction that is here when a merged file brings the first accounts', async () => {
    const api = apiOn()
    await api.ask('POST', '/transactions', { body: { ...expense(10), date: '2026-10-03', note: 'Trà đá' } })
    const file = await fileWith({ accounts: [account(6, 'Ví', true), account(9, 'Ngân hàng')], transactions: [spent(1, 6, 10, 'Trà đá'), spent(2, 9, 10, 'Trà đá')] })
    expect((await restore(api, file, 'merge')).body.counts.transactions).toMatchObject({ add: 1, skip: 1 })
    expect((await exported(api)).data.transactions).toHaveLength(2)
  })
})

describe('accounts and what the review found', () => {
  it('restores a file with an account below zero as it is, by replace and by merge', async () => {
    const file = await fileWith({ accounts: [account(3, 'Ngân hàng', true, 0)], transactions: [spent(1, 3, 500_000, 'Nợ')] })
    for (const mode of ['replace', 'merge'] as const) {
      const api = apiOn()
      expect((await restore(api, file, mode)).status).toBe(200)
      expect(await balances(api)).toEqual({ 'Ngân hàng': -500_000 })
    }
  })

  it('gives the opening balance kept in the settings to the default account a merge brings', async () => {
    const api = apiOn()
    await api.ask('PATCH', '/settings', { body: { openingBalance: 700_000 } })
    await api.ask('POST', '/transactions', { body: expense(100_000) })
    const before = await total(api)
    await restore(api, await fileWith({ accounts: [account(6, 'Ví', true, 50_000)] }), 'merge')

    expect(await balances(api)).toEqual({ Ví: 650_000 })
    expect(await total(api)).toBe(before + 50_000)
    expect((await api.ask('GET', '/settings')).body.openingBalance).toBe(0)
  })

  it('refuses a first account told to hold less than what there was, when that leaves it below zero', async () => {
    const api = apiOn()
    await api.ask('PATCH', '/settings', { body: { openingBalance: 1_000_000 } })
    await api.ask('POST', '/transactions', { body: expense(500_000) })
    expect((await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'CASH', openingBalance: 0 } })).status).toBe(409)
    expect((await api.ask('GET', '/accounts')).body).toEqual([])
    // Less than there was but still at or above zero is the user's call.
    expect((await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'CASH', openingBalance: 500_000 } })).body).toMatchObject({ balance: 0 })
  })

  it('refuses an account on a goal while there is none', async () => {
    const api = apiOn()
    await api.ask('POST', '/goals', { body: { name: 'Du lịch', targetAmount: 1000, deadline: '2027-01-01' } })
    expect((await api.ask('PATCH', '/goals/1', { body: { accountId: 1 } })).status).toBe(400)
  })
})

describe('an Excel file that replaces every transaction', () => {
  function withExcel() {
    let saved: Data | null = null
    const api = createLocalApi({
      persistence: { load: async () => saved, save: async (data) => void (saved = data) },
      loadExcel: () => Promise.resolve(ExcelJS),
    })
    const ask = async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
      const answer = await api.request({ method, path, ...extra })
      return { status: answer.status, body: answer.body as Record<string, any>, file: answer.file }
    }
    return { ask, saved: () => saved }
  }
  async function workbook(rows: unknown[][]) {
    const book = new ExcelJS.Workbook()
    book.addWorksheet('Transactions').addRows(rows)
    return new Uint8Array(await book.xlsx.writeBuffer())
  }
  const HEADER = ['Type', 'Amount', 'Category', 'Date', 'Time', 'Payment Method', 'Note']
  const row = (type: string, amount: number, note: string) => [type, amount, type === 'INCOME' ? 'Lương' : 'Ăn uống', '2026-10-03', null, 'Tiền mặt', note]
  const replace = { replace: true }
  const notes = async ({ ask }: { ask: ReturnType<typeof withExcel>['ask'] }) =>
    ((await ask('GET', '/transactions')).body.data as { note: string }[]).map((x) => x.note).sort()

  it('says how many transactions go, and that a row repeating one of them is not a duplicate', async () => {
    const api = withExcel()
    for (const note of ['Một', 'Hai', 'Ba', 'Bốn', 'Năm']) await api.ask('POST', '/transactions', { body: { ...income(100), date: '2026-10-03', note } })
    const file = await workbook([HEADER, row('INCOME', 100, 'Một'), row('INCOME', 200, 'Mới'), row('INCOME', 200, 'Mới')])

    const preview = await api.ask('POST', '/data/excel/preview', { file, params: replace })
    expect(preview.body).toMatchObject({ total: 3, duplicates: 1, toImport: 2, replaces: 5, overdraft: null })
    expect(await notes(api)).toHaveLength(5)
  })

  it('deletes every transaction there was and keeps only the rows of the file', async () => {
    const api = withExcel()
    await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 1_000_000 } })
    await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET' } })
    await api.ask('POST', '/transfers', { body: { fromAccountId: 1, toAccountId: 2, amount: 100_000, date: '2026-10-01' } })
    await api.ask('POST', '/budgets', { body: { month: '2026-10', amount: 500_000 } })
    for (const note of ['Một', 'Hai', 'Ba']) await api.ask('POST', '/transactions', { body: { ...expense(1_000), date: '2026-10-03', note } })
    await api.ask('DELETE', '/transactions/3')

    const imported = await api.ask('POST', '/data/excel/import', { file: await workbook([HEADER, row('EXPENSE', 5_000, 'Từ file')]), params: replace })
    expect(imported.body).toMatchObject({ imported: 1 })
    expect(await notes(api)).toEqual(['Từ file'])
    // A deleted transaction cannot be brought back either.
    expect((await api.ask('POST', '/transactions/3/restore')).status).toBe(404)
    // The rest of the data is untouched.
    expect((await api.ask('GET', '/transfers')).body).toHaveLength(1)
    expect((await api.ask('GET', '/budgets', { params: { month: '2026-10' } })).body.overall).toMatchObject({ amount: 500_000 })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 895_000, Ví: 100_000 })
  })

  it('warns before importing a file that would leave an account below zero, and then refuses it', async () => {
    const api = withExcel()
    await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'CASH', openingBalance: 100_000 } })
    await api.ask('POST', '/transactions', { body: { ...income(500_000), date: '2026-10-03', note: 'Lương' } })
    // Without that income, the wallet cannot pay what the file spends.
    const file = await workbook([HEADER, row('EXPENSE', 300_000, 'Tiền nhà')])

    const preview = await api.ask('POST', '/data/excel/preview', { file, params: replace })
    expect(preview.body.overdraft).toBe('Số dư tài khoản "Ví" không đủ, còn thiếu 200.000đ.')
    const refused = await api.ask('POST', '/data/excel/import', { file, params: replace })
    expect(refused.status).toBe(409)
    expect(await notes(api)).toEqual(['Lương'])
  })

  it('still adds the rows when the file does not ask to replace', async () => {
    const api = withExcel()
    await api.ask('POST', '/transactions', { body: { ...income(100), date: '2026-10-03', note: 'Có sẵn' } })
    const file = await workbook([HEADER, row('INCOME', 200, 'Thêm')])
    expect((await api.ask('POST', '/data/excel/preview', { file })).body).not.toHaveProperty('replaces')
    await api.ask('POST', '/data/excel/import', { file })
    expect(await notes(api)).toEqual(['Có sẵn', 'Thêm'])
  })
})
