import { describe, expect, it } from 'vitest'
import type { LocalRequest } from './index'
import { createLocalApi } from './index'

// What the screens show beyond the plain lists: the categories used most, the totals of a
// filtered list and of each of its days, how a month's spending is paced against its budget.
// All opt-in, so the answers the reference suite recorded stay as they were.

function apiOn() {
  let saved: Parameters<Parameters<typeof createLocalApi>[0]['persistence']['save']>[0] | null = null
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void (saved = data) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  return async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
    const answer = await api.request({ method, path, ...extra })
    return { status: answer.status, body: answer.body as never }
  }
}

// Seeded ids: 1 Ăn uống, 2 Đi lại, 3 Nhà ở, … 9 Khác; 10 Lương.
const spend = (categoryId: number, amount: number, date: string) => ({ type: 'EXPENSE', amount, categoryId, paymentMethodId: 1, date })
const earn = (amount: number, date: string) => ({ type: 'INCOME', amount, categoryId: 10, paymentMethodId: 1, date })

describe('categories by usage', () => {
  it('lists the most used first and keeps the usual order between equals', async () => {
    const ask = apiOn()
    for (const body of [spend(3, 100, '2026-10-01'), spend(2, 100, '2026-10-02'), spend(2, 100, '2026-10-03'), spend(9, 100, '2026-10-03')]) {
      await ask('POST', '/transactions', { body })
    }
    // A deleted transaction does not count.
    const { body: gone } = await ask('POST', '/transactions', { body: spend(9, 100, '2026-10-04') })
    await ask('DELETE', `/transactions/${(gone as { id: number }).id}`)

    const { body } = await ask('GET', '/categories', { params: { type: 'EXPENSE', sort: 'usage' } })
    expect((body as { id: number }[]).map((c) => c.id)).toEqual([2, 3, 9, 1, 4, 5, 6, 7, 8])
    expect((await ask('GET', '/categories', { params: { sort: 'name' } })).status).toBe(400)
  })
})

describe('transaction list totals', () => {
  it('adds the totals of every match and of each day on the page', async () => {
    const ask = apiOn()
    for (const body of [spend(1, 50_000, '2026-10-14'), spend(2, 47_000, '2026-10-14'), earn(200_000, '2026-10-14'), spend(1, 30_000, '2026-10-13'), spend(1, 999, '2026-09-30')]) {
      await ask('POST', '/transactions', { body })
    }
    const params = { from: '2026-10-01', to: '2026-10-31', pageSize: 2, withTotals: true }
    const { body } = await ask('GET', '/transactions', { params })
    expect(body).toMatchObject({
      meta: { total: 4 },
      totals: { income: 200_000, expense: 127_000, balance: 73_000 },
      // The page holds two rows of the 14th, but the day's total counts all three.
      days: [{ date: '2026-10-14', income: 200_000, expense: 97_000, balance: 103_000 }],
    })
    const second = await ask('GET', '/transactions', { params: { ...params, page: 2 } })
    expect((second.body as { days: unknown }).days).toEqual([
      { date: '2026-10-14', income: 200_000, expense: 97_000, balance: 103_000 },
      { date: '2026-10-13', income: 0, expense: 30_000, balance: -30_000 },
    ])
    // Without the flag the answer is the plain page.
    expect(Object.keys((await ask('GET', '/transactions', { params: { pageSize: 2 } })).body)).toEqual(['data', 'meta'])
  })
})

describe('budget pace', () => {
  it('is added to each budget when the day is given', async () => {
    const ask = apiOn()
    await ask('POST', '/budgets', { body: { month: '2026-10', amount: 5_000_000 } })
    await ask('POST', '/transactions', { body: spend(1, 2_714_000, '2026-10-05') })
    const { body } = await ask('GET', '/budgets', { params: { month: '2026-10', date: '2026-10-14' } })
    expect((body as { overall: unknown }).overall).toMatchObject({
      spent: 2_714_000,
      pace: { daysLeft: 18, dailyAllowance: 127_000, expectedPercent: 45.2 },
    })
    // Another month has no pace; no day keeps the answer as it was.
    expect((await ask('GET', '/budgets', { params: { month: '2026-10', date: '2026-11-01' } })).body).toMatchObject({ overall: { pace: null } })
    expect((await ask('GET', '/budgets', { params: { month: '2026-10' } })).body).not.toHaveProperty('overall.pace')
  })
})

describe('spending pace', () => {
  it('runs the spending up to the day, the budget line and the rest of the month at the allowance', async () => {
    const ask = apiOn()
    await ask('POST', '/budgets', { body: { month: '2026-02', amount: 2_800 } })
    for (const body of [spend(1, 300, '2026-02-01'), spend(2, 200, '2026-02-02'), earn(9_000, '2026-02-02'), spend(1, 100, '2026-02-27')]) {
      await ask('POST', '/transactions', { body })
    }
    const { body } = await ask('GET', '/statistics/pace', { params: { month: '2026-02', date: '2026-02-03' } })
    const pace = body as { budget: number; dailyAllowance: number; points: { date: string; spent: number | null; budget: number | null; projected: number | null }[] }
    expect(pace.budget).toBe(2_800)
    // (2.800 − 600) over the 26 days from the 3rd.
    expect(pace.dailyAllowance).toBe(84)
    expect(pace.points).toHaveLength(28)
    expect(pace.points.slice(0, 4)).toEqual([
      { date: '2026-02-01', spent: 300, budget: 100, projected: null },
      { date: '2026-02-02', spent: 500, budget: 200, projected: null },
      { date: '2026-02-03', spent: 500, budget: 300, projected: 500 },
      { date: '2026-02-04', spent: null, budget: 400, projected: 584 },
    ])
    // The expense booked for the 27th counts against the allowance but is not drawn before its day.
    expect(pace.points.at(-1)).toEqual({ date: '2026-02-28', spent: null, budget: 2_800, projected: 2_600 })
  })

  it('has no budget lines without an overall budget and draws a past month in full', async () => {
    const ask = apiOn()
    await ask('POST', '/transactions', { body: spend(1, 300, '2026-02-10') })
    const { body } = await ask('GET', '/statistics/pace', { params: { month: '2026-02', date: '2026-03-15' } })
    const pace = body as { budget: null; dailyAllowance: null; points: { spent: number; budget: null; projected: null }[] }
    expect(pace).toMatchObject({ budget: null, dailyAllowance: null })
    expect(pace.points.at(-1)).toEqual({ date: '2026-02-28', spent: 300, budget: null, projected: null })
    expect((await ask('GET', '/statistics/pace', { params: { month: '2026-13', date: '2026-03-15' } })).status).toBe(400)
  })
})

describe('categories compared with the period before', () => {
  it('pairs each category with the previous period and puts the largest change first', async () => {
    const ask = apiOn()
    for (const body of [
      spend(1, 100_000, '2026-09-10'), // food: 100k → 150k
      spend(1, 150_000, '2026-10-10'),
      spend(3, 900_000, '2026-09-01'), // housing only before: 900k → 0
      spend(2, 300_000, '2026-10-02'), // transport only now: 0 → 300k
      earn(5_000_000, '2026-10-05'), // income is not an expense
    ]) {
      await ask('POST', '/transactions', { body })
    }
    const { status, body } = await ask('GET', '/statistics/categories/compare', { params: { from: '2026-10-01', to: '2026-10-31' } })
    expect(status).toBe(200)
    expect(body).toMatchObject({ type: 'EXPENSE', previous: { from: '2026-09-01', to: '2026-09-30' } })
    expect((body as { items: { category: { id: number }; current: number; previous: number; change: number; percent: number | null }[] }).items.map(
      ({ category, current, previous, change, percent }) => [category.id, current, previous, change, percent],
    )).toEqual([
      [3, 0, 900_000, -900_000, -100],
      [2, 300_000, 0, 300_000, null],
      [1, 150_000, 100_000, 50_000, 50],
    ])
    expect((await ask('GET', '/statistics/categories/compare', { params: { from: '2026-10-31', to: '2026-10-01' } })).status).toBe(400)
  })
})

describe('the share of the income kept', () => {
  it('is the balance over the income, negative when spending passed it, null without income', async () => {
    const ask = apiOn()
    for (const body of [earn(1_000_000, '2026-09-05'), spend(1, 1_200_000, '2026-09-10'), spend(1, 50_000, '2026-10-10')]) {
      await ask('POST', '/transactions', { body })
    }
    const october = await ask('GET', '/statistics/summary', { params: { from: '2026-10-01', to: '2026-10-31' } })
    expect(october.body).toMatchObject({ savingsRate: null, previous: { savingsRate: -20 } })
  })
})

describe('spending habits', () => {
  it('splits the expenses by weekday, keeps the five largest and ranks how they were paid', async () => {
    const ask = apiOn()
    // 2026-10-05 is a Monday, 2026-10-10 a Saturday.
    for (const body of [
      spend(1, 100_000, '2026-10-05'),
      { ...spend(2, 300_000, '2026-10-10'), paymentMethodId: 2 },
      spend(1, 50_000, '2026-10-10'),
      spend(1, 10_000, '2026-10-06'),
      spend(1, 20_000, '2026-10-07'),
      spend(1, 30_000, '2026-10-08'),
      earn(9_000_000, '2026-10-10'), // income is not spending
      spend(1, 999_000, '2026-11-01'), // outside the range
    ]) {
      await ask('POST', '/transactions', { body })
    }
    const { status, body } = await ask('GET', '/statistics/habits', { params: { from: '2026-10-01', to: '2026-10-10' } })
    expect(status).toBe(200)
    const habits = body as {
      days: number
      total: number
      dailyAverage: number
      busiestWeekday: number | null
      weekdays: { weekday: number; amount: number; count: number; percent: number }[]
      largest: { amount: number }[]
      paymentMethods: { paymentMethod: { id: number }; count: number; amount: number }[]
    }
    expect(habits).toMatchObject({ days: 10, total: 510_000, dailyAverage: 51_000, busiestWeekday: 6 })
    expect(habits.weekdays[0]).toEqual({ weekday: 1, amount: 100_000, count: 1, percent: 19.6 })
    expect(habits.weekdays[5]).toEqual({ weekday: 6, amount: 350_000, count: 2, percent: 68.6 })
    expect(habits.largest.map((x) => x.amount)).toEqual([300_000, 100_000, 50_000, 30_000, 20_000])
    expect(habits.paymentMethods.map((m) => [m.paymentMethod.id, m.count, m.amount])).toEqual([
      [1, 5, 210_000],
      [2, 1, 300_000],
    ])
  })

  it('has no busiest day without expenses', async () => {
    const { body } = await apiOn()('GET', '/statistics/habits', { params: { from: '2026-10-01', to: '2026-10-07' } })
    expect(body).toMatchObject({ total: 0, dailyAverage: 0, busiestWeekday: null, largest: [], paymentMethods: [] })
  })
})

describe('where the money is', () => {
  it('is one part without accounts', async () => {
    const ask = apiOn()
    await ask('POST', '/transactions', { body: earn(1_000_000, '2026-10-01') })
    const { body } = await ask('GET', '/statistics/assets')
    expect(body).toEqual({ total: 1_000_000, types: [{ type: null, amount: 1_000_000, percent: 100 }], funds: null, goals: null })
  })

  it('splits the total assets by account type, the investments at what their funds are worth', async () => {
    const ask = apiOn()
    const id = async (path: string, body: object) => ((await ask('POST', path, { body })).body as { id: number }).id
    const bank = await id('/accounts', { name: 'Bank', type: 'BANK' })
    const save = await id('/accounts', { name: 'Save', type: 'SAVINGS' })
    const mio = await id('/accounts', { name: 'Mio', type: 'INVESTMENT' })
    await ask('POST', '/transactions', { body: { ...earn(10_000_000, '2026-10-01'), accountId: bank } })
    await ask('POST', '/transfers', { body: { fromAccountId: bank, toAccountId: save, amount: 4_000_000, date: '2026-10-02' } })
    const fund = await id('/funds', { code: 'VESAF', name: 'VESAF', accountId: mio })
    await ask('POST', `/funds/${fund}/trades`, { body: { kind: 'BUY', date: '2026-10-03', units: 100, amount: 2_000_000, accountId: null } })
    await ask('POST', '/funds/navs', { body: { navs: [{ fundId: fund, date: '2026-10-19', nav: 22_000 }] } })
    await ask('POST', '/goals', { body: { name: 'Xe', targetAmount: 10_000_000, deadline: '2027-10-01', accountId: save } })
    await ask('POST', '/goals/1/contributions', { body: { amount: 1_000_000, date: '2026-10-04', fromAccountId: bank } })

    const { status, body } = await ask('GET', '/statistics/assets', { params: { date: '2026-10-20' } })
    expect(status).toBe(200)
    expect(body).toEqual({
      total: 12_200_000,
      types: [
        // The goal's contribution moved 1,000,000 from the bank into savings.
        { type: 'BANK', amount: 5_000_000, percent: 41 },
        { type: 'SAVINGS', amount: 5_000_000, percent: 41 },
        { type: 'INVESTMENT', amount: 2_200_000, percent: 18 },
      ],
      funds: { capital: 2_000_000, value: 2_200_000, unrealized: 200_000, realized: 0, percent: 10 },
      goals: { count: 1, completed: 0, saved: 1_000_000, target: 10_000_000, percent: 10 },
    })
  })
})
