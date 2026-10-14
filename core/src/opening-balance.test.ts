import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'
import { seed } from './store'

// The opening balance: part of the total balance, never income, kept by a backup, and
// absent (so zero) in what older versions saved.

function apiOn(saved: Data | null = null) {
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void (saved = data) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  const ask = async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
    const answer = await api.request({ method, path, ...extra })
    return { status: answer.status, body: answer.body as Record<string, unknown>, file: answer.file }
  }
  return { ask, saved: () => saved }
}

const income = { type: 'INCOME', amount: 500, categoryId: 10, paymentMethodId: 1, date: '2026-10-01' }
const expense = { type: 'EXPENSE', amount: 200, categoryId: 1, paymentMethodId: 1, date: '2026-10-02' }
const october = { from: '2026-10-01', to: '2026-10-31' }

describe('opening balance', () => {
  it('is added to the total balance and to nothing else', async () => {
    const { ask } = apiOn()
    await ask('POST', '/transactions', { body: income })
    await ask('POST', '/transactions', { body: expense })
    expect((await ask('GET', '/statistics/balance')).body).toEqual({ income: 500, expense: 200, balance: 300 })

    expect((await ask('PATCH', '/settings', { body: { openingBalance: 1_419_766 } })).body.openingBalance).toBe(1_419_766)
    expect((await ask('GET', '/statistics/balance')).body).toEqual({ income: 500, expense: 200, balance: 1_420_066 })
    expect((await ask('GET', '/statistics/summary', { params: october })).body).toMatchObject({ income: 500, expense: 200, balance: 300 })

    // Changing another setting leaves it alone; zero removes it.
    await ask('PATCH', '/settings', { body: { budgetThresholds: [50] } })
    expect((await ask('GET', '/settings')).body).toMatchObject({ openingBalance: 1_419_766, budgetThresholds: [50] })
    await ask('PATCH', '/settings', { body: { openingBalance: 0 } })
    expect((await ask('GET', '/statistics/balance')).body.balance).toBe(300)
  })

  it('refuses what is not a whole amount from zero up', async () => {
    const { ask } = apiOn()
    for (const openingBalance of [-1, 1.5, 'abc', 1e12]) {
      expect((await ask('PATCH', '/settings', { body: { openingBalance } })).status).toBe(400)
    }
    expect((await ask('GET', '/settings')).body.openingBalance).toBe(0)
  })

  it('reads a save from before it existed as zero', async () => {
    const old = seed() as unknown as { schema: number; settings: Record<string, unknown> }
    old.schema = 1
    delete old.settings.openingBalance
    const { ask, saved } = apiOn(old as unknown as Data)
    expect((await ask('GET', '/statistics/balance')).body.balance).toBe(0)
    await ask('PATCH', '/settings', { body: { openingBalance: 7 } })
    expect(saved()).toMatchObject({ schema: 4, settings: { openingBalance: 7 } })
  })

  it('travels in a backup: replace brings it, merge keeps the one here, version 1 has none', async () => {
    const source = apiOn()
    await source.ask('PATCH', '/settings', { body: { openingBalance: 900 } })
    const file = (await source.ask('GET', '/data/backup')).file!.bytes
    const backup = JSON.parse(new TextDecoder().decode(file))
    expect(backup).toMatchObject({ version: 4, data: { settings: { openingBalance: 900 } } })

    const target = apiOn()
    await target.ask('PATCH', '/settings', { body: { openingBalance: 5 } })
    expect((await target.ask('POST', '/data/backup/restore', { file, params: { mode: 'merge' } })).status).toBe(200)
    expect((await target.ask('GET', '/settings')).body.openingBalance).toBe(5)
    expect((await target.ask('POST', '/data/backup/restore', { file, params: { mode: 'replace' } })).status).toBe(200)
    expect((await target.ask('GET', '/statistics/balance')).body.balance).toBe(900)

    // A file written before the field existed.
    delete backup.data.settings.openingBalance
    const v1 = new TextEncoder().encode(JSON.stringify({ ...backup, version: 1 }))
    expect((await target.ask('POST', '/data/backup/restore', { file: v1, params: { mode: 'replace' } })).status).toBe(200)
    expect((await target.ask('GET', '/settings')).body.openingBalance).toBe(0)
    // The current version must say what the opening balance is.
    const v2 = new TextEncoder().encode(JSON.stringify(backup))
    expect((await target.ask('POST', '/data/backup/preview', { file: v2, params: { mode: 'replace' } })).status).toBe(400)
  })
})
