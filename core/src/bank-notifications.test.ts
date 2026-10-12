import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'

// Bank notifications become transactions in two requests: a preview that reads each one
// into a draft and flags what is already recorded, then one write for all the rows the
// person kept. The write saves every row or none.

function apiOn() {
  let saved: Data | null = null
  let failing = false
  const api = createLocalApi({
    persistence: {
      load: async () => saved,
      save: async (data) => {
        if (failing) throw new Error('disk full')
        saved = data
      },
    },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  const ask = async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
    const answer = await api.request({ method, path, ...extra })
    return { status: answer.status, body: answer.body as Record<string, any> }
  }
  const total = async () => (await ask('GET', '/transactions')).body.meta.total as number
  return { ask, total, failSaves: () => void (failing = true) }
}

const arrived = { app: 'com.example.bank', title: '', date: '2026-10-13', time: '09:30' }
const cafe = { ...arrived, id: 1, text: 'TK 1234 -50,000VND luc 12-10-2026 14:05. SD 1,200,000VND. ND: CAFE' }
const salary = { ...arrived, id: 2, text: 'TK 1234 +1.500.000 VND. ND: LUONG' }

const lunch = { type: 'EXPENSE', amount: 50000, categoryId: 1, paymentMethodId: 2, date: '2026-10-12', time: '14:05', note: 'CAFE' }
const pay = { type: 'INCOME', amount: 1500000, categoryId: 10, paymentMethodId: 2, date: '2026-10-13', time: '09:30', note: 'LUONG' }
const taxi = { type: 'EXPENSE', amount: 30000, categoryId: 2, paymentMethodId: 2, date: '2026-10-13', time: '10:00' }

describe('POST /bank-notifications/preview', () => {
  it('reads each notification into a draft and writes nothing', async () => {
    const { ask, total } = apiOn()
    const { status, body } = await ask('POST', '/bank-notifications/preview', { body: { items: [cafe, salary] } })
    expect(status).toBe(200)
    expect(body.items).toEqual([
      { id: 1, app: cafe.app, text: cafe.text, type: 'EXPENSE', amount: 50000, date: '2026-10-12', time: '14:05', note: 'CAFE', duplicate: false },
      { id: 2, app: salary.app, text: salary.text, type: 'INCOME', amount: 1500000, date: '2026-10-13', time: '09:30', note: 'LUONG', duplicate: false },
    ])
    expect(await total()).toBe(0)
  })

  it('flags a draft that matches a recorded transaction, unless that one was deleted', async () => {
    const { ask } = apiOn()
    // Another category and note: the type, amount, date and time are what is compared.
    const created = await ask('POST', '/transactions', { body: { ...lunch, categoryId: 3, note: null } })
    const flagged = await ask('POST', '/bank-notifications/preview', { body: { items: [cafe, salary] } })
    expect(flagged.body.items.map((x: { duplicate: boolean }) => x.duplicate)).toEqual([true, false])

    await ask('DELETE', `/transactions/${created.body.id}`)
    const after = await ask('POST', '/bank-notifications/preview', { body: { items: [cafe] } })
    expect(after.body.items[0].duplicate).toBe(false)
  })

  it('flags a notification the bank app posted twice', async () => {
    const { ask } = apiOn()
    const again = { ...cafe, id: 9, time: '09:31' }
    const { body } = await ask('POST', '/bank-notifications/preview', { body: { items: [cafe, salary, again] } })
    expect(body.items.map((x: { duplicate: boolean }) => x.duplicate)).toEqual([false, false, true])
  })

  it('refuses a request without notifications', async () => {
    const { ask } = apiOn()
    expect((await ask('POST', '/bank-notifications/preview', { body: { items: [cafe], other: 1 } })).status).toBe(400)
    expect((await ask('POST', '/bank-notifications/preview', { body: { items: [] } })).status).toBe(400)
    expect((await ask('POST', '/bank-notifications/preview', { body: {} })).status).toBe(400)
  })
})

describe('POST /transactions/bulk', () => {
  it('saves every row in one write', async () => {
    const { ask, total } = apiOn()
    const { status, body } = await ask('POST', '/transactions/bulk', { body: { items: [lunch, pay, taxi] } })
    expect(status).toBe(201)
    expect(body).toEqual({ created: 3 })
    expect(await total()).toBe(3)
    expect((await ask('GET', '/statistics/balance')).body).toMatchObject({ income: 1500000, expense: 80000, balance: 1420000 })
  })

  it('saves nothing when one row is not valid, and says which', async () => {
    const { ask, total } = apiOn()
    const { categoryId: _, ...noCategory } = pay
    const { status, body } = await ask('POST', '/transactions/bulk', { body: { items: [lunch, noCategory, taxi] } })
    expect(status).toBe(400)
    expect(body.rows).toEqual([{ row: 2, messages: ['categoryId is not valid'] }])
    expect(await total()).toBe(0)
  })

  it('holds each row to the rules of a single transaction', async () => {
    const { ask, total } = apiOn()
    await ask('POST', '/categories/2/archive')
    const rows = [
      { ...pay, categoryId: 1 }, // an expense category on an income
      taxi, // its category is archived
      { ...lunch, extra: true },
    ]
    const { status, body } = await ask('POST', '/transactions/bulk', { body: { items: rows }, language: 'en' })
    expect(status).toBe(400)
    expect(body.rows).toEqual([
      { row: 1, messages: ['The category and the transaction are of different types'] },
      { row: 2, messages: ['The category is archived'] },
      { row: 3, messages: ['property extra should not exist'] },
    ])
    expect(await total()).toBe(0)
  })

  it('refuses a request without rows', async () => {
    const { ask } = apiOn()
    expect((await ask('POST', '/transactions/bulk', { body: { items: [] } })).status).toBe(400)
  })

  it('leaves the data as it was when the save fails', async () => {
    const { ask, total, failSaves } = apiOn()
    await ask('POST', '/transactions', { body: taxi })
    failSaves()
    expect((await ask('POST', '/transactions/bulk', { body: { items: [lunch, pay] } })).status).toBe(500)
    expect(await total()).toBe(1)
  })
})
