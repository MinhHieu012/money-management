import type { Data } from '../../../core/src'
import { api, apiDownload, ApiError, errorMessage } from './client'
import type { Category, Page, Summary, Transaction } from './types'

// `api()` on top of the real API (core). Only where the data is kept is replaced by memory.
const mockDisk: { saved: string | null; failing: boolean } = { saved: null, failing: false }
jest.mock('../lib/persistence', () => ({
  persistence: {
    load: async () => {
      if (mockDisk.failing) throw new Error('disk error')
      return mockDisk.saved === null ? null : (JSON.parse(mockDisk.saved) as Data)
    },
    save: async (data: Data) => {
      if (mockDisk.failing) throw new Error('disk full')
      mockDisk.saved = JSON.stringify(data)
    },
  },
}))

const fetchMock = jest.fn()

beforeAll(() => {
  globalThis.fetch = fetchMock
  jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterAll(() => jest.restoreAllMocks())

describe('api', () => {
  it('starts from the default categories and never calls the network', async () => {
    const categories = await api<Category[]>('/categories')
    expect(categories).toHaveLength(13)
    expect(categories[0]).toMatchObject({ name: 'Ăn uống', type: 'EXPENSE', archived: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('saves a transaction on the device and computes the totals from it', async () => {
    const body = { type: 'EXPENSE', amount: 85000, categoryId: 1, paymentMethodId: 1, date: '2026-10-11', note: 'Bún chả' }
    const created = await api<Transaction>('/transactions', { method: 'POST', body })
    expect(created).toMatchObject({ id: 1, amount: 85000, category: { name: 'Ăn uống' }, paymentMethod: { name: 'Tiền mặt' } })
    await api('/transactions', { method: 'POST', body: { ...body, type: 'INCOME', amount: 15000000, categoryId: 10, note: null } })

    // What is on "disk" is what was saved.
    expect((JSON.parse(mockDisk.saved ?? '{}') as Data).transactions).toHaveLength(2)
    const summary = await api<Summary>('/statistics/summary', { params: { from: '2026-10-01', to: '2026-10-31' } })
    expect(summary).toMatchObject({ income: 15000000, expense: 85000, balance: 14915000 })
    await expect(api('/statistics/balance')).resolves.toMatchObject({ balance: 14915000 })
    const list = await api<Page<Transaction>>('/transactions', { params: { q: 'bun cha' } })
    expect(list.meta.total).toBe(1)
  })

  it('turns a refused request into an error with the reason', async () => {
    const error = await api('/transactions/999').catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'http', status: 404 })
    expect(errorMessage(error)).toBe('Transaction not found')
    await expect(api('/transactions', { method: 'POST', body: { type: 'EXPENSE', amount: 0 } })).rejects.toMatchObject({ status: 400 })
    await expect(api('/transactions/1', { method: 'DELETE' })).resolves.toBeUndefined()
    // The total balance needs no date range and skips what was deleted.
    await expect(api('/statistics/balance')).resolves.toEqual({ income: 15000000, expense: 0, balance: 15000000 })
  })

  it('exports a backup file under the usual name', async () => {
    const file = await apiDownload('/data/backup')
    expect(file.filename).toMatch(/^money-management-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/)
    expect(file.mimeType).toBe('application/json')
    const backup = JSON.parse(new TextDecoder().decode(file.bytes)) as { format: string; data: { transactions: unknown[] } }
    expect(backup.format).toBe('money-management-backup')
    // The deleted transaction is not part of a backup.
    expect(backup.data.transactions).toHaveLength(1)
  })

  it('reports a storage failure and keeps what was saved', async () => {
    const before = mockDisk.saved
    mockDisk.failing = true
    const error = await api('/transactions', {
      method: 'POST',
      body: { type: 'EXPENSE', amount: 1000, categoryId: 1, paymentMethodId: 1, date: '2026-10-12' },
    }).catch((reason: unknown) => reason)
    mockDisk.failing = false
    expect(error).toMatchObject({ kind: 'storage' })
    expect(errorMessage(error)).toMatch(/could not be read or saved/)
    expect(mockDisk.saved).toBe(before)
    // The write that failed is not shown as done.
    const list = await api<Page<Transaction>>('/transactions')
    expect(list.meta.total).toBe(1)
  })
})
