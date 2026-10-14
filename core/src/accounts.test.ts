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
const account = (id: number, name: string, isDefault = false, openingBalance = 0, type = 'BANK') => ({ id, name, type, openingBalance, isDefault, ...stamps })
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
    expect(api.saved()).toMatchObject({ schema: 4, accounts: [], transfers: [], nextId: { accounts: 1, transfers: 1 } })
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
    expect(backup.version).toBe(4)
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
      await fileWith({}, (backup) => (backup.version = 5)),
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
