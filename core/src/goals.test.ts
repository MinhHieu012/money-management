import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'
import { seed } from './store'

// Savings goals: a goal, the contributions made to it, and the progress worked out from both.
// Contributions are records of their own, never transactions.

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
const goal = (id: number, name: string, targetAmount = 10_000_000, deadline = '2027-03-31') => ({ id, name, targetAmount, deadline, accountId: null, ...stamps })
const gift = (id: number, goalId: number, amount: number, date: string, note: string | null = null) => ({ id, goalId, amount, date, note, transferId: null, ...stamps })

/** What a backup made now holds. */
async function exported({ ask }: Api) {
  return JSON.parse(new TextDecoder().decode((await ask('GET', '/data/backup')).file!.bytes))
}

/** A backup file of a first start that also holds these goals and contributions. */
async function fileWith(goals: object[], goalContributions: object[], change: (backup: any) => void = () => {}) {
  const backup = await exported(apiOn())
  Object.assign(backup.data, { goals, goalContributions })
  change(backup)
  return new TextEncoder().encode(JSON.stringify(backup))
}

const restore = ({ ask }: Api, file: Uint8Array, mode: 'replace' | 'merge', step: 'restore' | 'preview' = 'restore') =>
  ask('POST', `/data/backup/${step}`, { file, params: { mode } })

const withoutIds = (records: { id: number; goalId?: number }[]) => records.map(({ id: _id, goalId: _goalId, ...rest }) => rest)

describe('goals in the stored data and the backup file', () => {
  it('reads a save from before goals existed as having none', async () => {
    const old = seed() as unknown as Record<string, any>
    old.schema = 2
    delete old.goals
    delete old.goalContributions
    delete old.nextId.goals
    delete old.nextId.goalContributions
    const api = apiOn(old as unknown as Data)
    expect((await exported(api)).data).toMatchObject({ goals: [], goalContributions: [] })
    await api.ask('PATCH', '/settings', { body: { openingBalance: 7 } })
    expect(api.saved()).toMatchObject({ schema: 5, goals: [], goalContributions: [], nextId: { goals: 1, goalContributions: 1 } })
  })

  it('replace brings the goals of the file with their ids', async () => {
    const api = apiOn()
    const file = await fileWith([goal(4, 'Du lịch'), goal(9, 'Điện thoại', 20_000_000)], [gift(12, 9, 500_000, '2026-10-02', 'Lương tháng 10')])
    expect((await restore(api, file, 'replace')).status).toBe(200)

    const backup = await exported(api)
    expect(backup.version).toBe(5)
    expect(backup.data.goals).toEqual([goal(4, 'Du lịch'), goal(9, 'Điện thoại', 20_000_000)])
    expect(backup.data.goalContributions).toEqual([gift(12, 9, 500_000, '2026-10-02', 'Lương tháng 10')])
    // The next ids continue past every id the file brought.
    expect(api.saved()?.nextId).toMatchObject({ goals: 10, goalContributions: 13 })
  })

  it('replace removes the goals that are not in the file, with their contributions', async () => {
    const api = apiOn()
    await restore(api, await fileWith([goal(1, 'Du lịch'), goal(2, 'Điện thoại')], [gift(1, 1, 100, '2026-10-01'), gift(2, 2, 200, '2026-10-01')]), 'replace')
    const report = await restore(api, await fileWith([goal(2, 'Điện thoại')], [gift(2, 2, 200, '2026-10-01')]), 'replace')

    expect(report.body.counts.goals).toEqual({ inFile: 1, add: 1, skip: 0, conflicts: 0, remove: 2 })
    expect(report.body.counts.goalContributions).toEqual({ inFile: 1, add: 1, skip: 0, conflicts: 0, remove: 2 })
    const { data } = await exported(api)
    expect(data.goals.map((g: { name: string }) => g.name)).toEqual(['Điện thoại'])
    expect(data.goalContributions).toEqual([gift(2, 2, 200, '2026-10-01')])
  })

  it('merging the same file twice adds nothing the second time', async () => {
    const api = apiOn()
    const file = await fileWith([goal(1, 'Du lịch')], [gift(1, 1, 100, '2026-10-01')])
    expect((await restore(api, file, 'merge')).body.counts).toMatchObject({ goals: { add: 1, skip: 0 }, goalContributions: { add: 1, skip: 0 } })
    expect((await restore(api, file, 'merge')).body.counts).toMatchObject({ goals: { add: 0, skip: 1, conflicts: 0 }, goalContributions: { add: 0, skip: 1 } })
    const { data } = await exported(api)
    expect(data.goals).toHaveLength(1)
    expect(data.goalContributions).toHaveLength(1)
  })

  it('merge keeps the goal that is here when the names match, and gives it the new contributions', async () => {
    const api = apiOn()
    await restore(api, await fileWith([goal(1, 'Du lịch', 10_000_000)], [gift(1, 1, 1_000_000, '2026-09-01')]), 'replace')

    const file = await fileWith([goal(7, 'Du lịch', 8_000_000)], [gift(3, 7, 1_000_000, '2026-09-01'), gift(4, 7, 2_000_000, '2026-10-01')])
    const report = await restore(api, file, 'merge')
    expect(report.body.counts.goals).toEqual({ inFile: 1, add: 0, skip: 1, conflicts: 1, remove: 0 })
    expect(report.body.counts.goalContributions).toEqual({ inFile: 2, add: 1, skip: 1, conflicts: 0, remove: 0 })

    const { data } = await exported(api)
    expect(data.goals).toEqual([goal(1, 'Du lịch', 10_000_000)])
    expect(data.goalContributions.map((c: { goalId: number; amount: number; date: string }) => [c.goalId, c.amount, c.date])).toEqual([
      [1, 1_000_000, '2026-09-01'],
      [1, 2_000_000, '2026-10-01'],
    ])
  })

  it('merge pairs equal contributions one to one with the ones that are here', async () => {
    const api = apiOn()
    await restore(api, await fileWith([goal(1, 'Du lịch')], [gift(1, 1, 300_000, '2026-10-05')]), 'replace')
    const file = await fileWith([goal(1, 'Du lịch')], [gift(1, 1, 300_000, '2026-10-05'), gift(2, 1, 300_000, '2026-10-05')])

    expect((await restore(api, file, 'merge')).body.counts.goalContributions).toMatchObject({ add: 1, skip: 1 })
    expect((await restore(api, file, 'merge')).body.counts.goalContributions).toMatchObject({ add: 0, skip: 2 })
    expect((await exported(api)).data.goalContributions).toHaveLength(2)
  })

  it('merge keeps two contributions that look the same as two', async () => {
    const api = apiOn()
    const twice = [gift(1, 5, 300_000, '2026-10-05'), gift(2, 5, 300_000, '2026-10-05')]
    await restore(api, await fileWith([goal(5, 'Quỹ dự phòng')], twice), 'merge')
    const { data } = await exported(api)
    expect(withoutIds(data.goalContributions)).toEqual(withoutIds(twice))
    expect(new Set(data.goalContributions.map((c: { goalId: number }) => c.goalId))).toEqual(new Set([data.goals[0].id]))
  })

  it('still reads a backup written before goals existed', async () => {
    const api = apiOn()
    await restore(api, await fileWith([goal(1, 'Du lịch')], [gift(1, 1, 100, '2026-10-01')]), 'replace')
    const version2 = await fileWith([], [], (backup) => {
      backup.version = 2
      delete backup.data.goals
      delete backup.data.goalContributions
    })

    expect((await restore(api, version2, 'merge', 'preview')).status).toBe(200)
    expect((await restore(api, version2, 'merge')).status).toBe(200)
    expect((await exported(api)).data.goals).toHaveLength(1)

    expect((await restore(api, version2, 'replace')).status).toBe(200)
    expect((await exported(api)).data).toMatchObject({ goals: [], goalContributions: [] })
  })

  it('refuses a file whose goals do not hold together', async () => {
    const api = apiOn()
    const refused = [
      await fileWith([goal(1, 'Du lịch')], [gift(1, 2, 100, '2026-10-01')]),
      await fileWith([goal(1, 'Du lịch'), goal(2, 'Du lịch')], []),
      await fileWith([{ ...goal(1, 'Du lịch'), icon: '✈️' }], []),
      await fileWith([goal(1, 'Du lịch', 0)], []),
      await fileWith([goal(1, 'Du lịch', 100, '2026-02-30')], []),
      await fileWith([], [], (backup) => (backup.version = 6)),
    ]
    for (const file of refused) {
      const answer = await restore(api, file, 'replace')
      expect(answer.status).toBe(400)
      expect(answer.body.errors.length).toBeGreaterThan(0)
    }
    expect((await exported(api)).data.goals).toEqual([])
  })

  it('previews what a restore would do to the goals without writing', async () => {
    const api = apiOn()
    const report = await restore(api, await fileWith([goal(1, 'Du lịch')], [gift(1, 1, 100, '2026-10-01')]), 'replace', 'preview')
    expect(report.body.counts).toMatchObject({
      goals: { inFile: 1, add: 1, skip: 0, conflicts: 0, remove: 0 },
      goalContributions: { inFile: 1, add: 1, skip: 0, conflicts: 0, remove: 0 },
    })
    expect((await exported(api)).data.goals).toEqual([])
  })
})

const TODAY = '2026-10-13'
const trip = { name: 'Du lịch', targetAmount: 12_000_000, deadline: '2027-02-28' }
const on = (date: string) => ({ params: { date } })

describe('goals and their contributions', () => {
  it('creates a goal and lists it with its progress', async () => {
    const { ask } = apiOn()
    const created = await ask('POST', '/goals', { body: trip })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ id: 1, ...trip })

    expect((await ask('GET', '/goals', on(TODAY))).body).toEqual([
      { id: 1, ...trip, saved: 0, remaining: 12_000_000, percent: 0, status: 'active', monthsLeft: 5, monthlyAmount: 2_400_000, contributionCount: 0 },
    ])
  })

  it('refuses two goals with the same name', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    await ask('POST', '/goals', { body: { ...trip, name: 'Điện thoại' } })

    expect((await ask('POST', '/goals', { body: trip })).status).toBe(409)
    expect((await ask('POST', '/goals', { body: { ...trip, name: '  Du lịch ' } })).status).toBe(409)
    expect((await ask('PATCH', '/goals/2', { body: { name: 'Du lịch' } })).status).toBe(409)
    // Keeping its own name while changing something else is not a clash.
    const changed = await ask('PATCH', '/goals/1', { body: { name: 'Du lịch', targetAmount: 9_000_000 } })
    expect(changed.status).toBe(200)
    expect(changed.body).toMatchObject({ id: 1, name: 'Du lịch', targetAmount: 9_000_000, deadline: trip.deadline })
  })

  it('refuses what is not a goal or a contribution', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    for (const change of [{ targetAmount: 0 }, { targetAmount: 1.5 }, { targetAmount: 1e12 }, { deadline: '2026-02-30' }, { name: ' ' }, { icon: '✈️' }]) {
      expect((await ask('POST', '/goals', { body: { ...trip, name: 'Khác', ...change } })).status).toBe(400)
    }
    for (const change of [{ amount: 0 }, { amount: 1.5 }, { date: '2026-02-30' }, { goalId: 2 }]) {
      expect((await ask('POST', '/goals/1/contributions', { body: { amount: 100, date: TODAY, ...change } })).status).toBe(400)
    }
    expect((await ask('GET', '/goals', on(TODAY))).body).toHaveLength(1)
    expect((await ask('GET', '/goals/1', on(TODAY))).body.contributions).toEqual([])
  })

  it('adds up the contributions and lists the newest first', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    const first = await ask('POST', '/goals/1/contributions', { body: { amount: 1_000_000, date: '2026-09-05', note: ' Lương tháng 9 ' } })
    expect(first.status).toBe(201)
    expect(first.body).toEqual({ id: 1, amount: 1_000_000, date: '2026-09-05', note: 'Lương tháng 9' })
    await ask('POST', '/goals/1/contributions', { body: { amount: 500_000, date: '2026-10-05' } })
    await ask('POST', '/goals/1/contributions', { body: { amount: 500_000, date: '2026-10-05', note: '' } })

    const goal = (await ask('GET', '/goals/1', on(TODAY))).body
    expect(goal).toMatchObject({ saved: 2_000_000, remaining: 10_000_000, monthsLeft: 5, monthlyAmount: 2_000_000, contributionCount: 3 })
    expect(goal.contributions).toEqual([
      { id: 3, amount: 500_000, date: '2026-10-05', note: null },
      { id: 2, amount: 500_000, date: '2026-10-05', note: null },
      { id: 1, amount: 1_000_000, date: '2026-09-05', note: 'Lương tháng 9' },
    ])
  })

  it('follows a contribution that is changed or deleted', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    await ask('POST', '/goals/1/contributions', { body: { amount: 1_000_000, date: '2026-09-05', note: 'Lương' } })
    const saved = async () => (await ask('GET', '/goals/1', on(TODAY))).body.saved

    const changed = await ask('PATCH', '/goals/1/contributions/1', { body: { amount: 3_000_000 } })
    expect(changed.body).toEqual({ id: 1, amount: 3_000_000, date: '2026-09-05', note: 'Lương' })
    expect(await saved()).toBe(3_000_000)
    expect((await ask('PATCH', '/goals/1/contributions/1', { body: { note: null } })).body.note).toBeNull()

    expect((await ask('DELETE', '/goals/1/contributions/1')).status).toBe(204)
    expect(await saved()).toBe(0)
  })

  it('finds a contribution only through its own goal', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    await ask('POST', '/goals', { body: { ...trip, name: 'Điện thoại' } })
    await ask('POST', '/goals/1/contributions', { body: { amount: 100, date: TODAY } })

    expect((await ask('POST', '/goals/9/contributions', { body: { amount: 100, date: TODAY } })).status).toBe(404)
    expect((await ask('PATCH', '/goals/2/contributions/1', { body: { amount: 5 } })).status).toBe(404)
    expect((await ask('DELETE', '/goals/2/contributions/1')).status).toBe(404)
    expect((await ask('GET', '/goals/9', on(TODAY))).status).toBe(404)
    expect((await ask('GET', '/goals/1', on(TODAY))).body.saved).toBe(100)
  })

  it('deletes a goal with its contributions and never reuses the id', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: trip })
    await ask('POST', '/goals/1/contributions', { body: { amount: 100, date: TODAY } })

    expect((await ask('DELETE', '/goals/1')).status).toBe(204)
    expect((await ask('DELETE', '/goals/1')).status).toBe(404)
    expect((await ask('GET', '/goals', on(TODAY))).body).toEqual([])
    expect((await ask('POST', '/goals', { body: trip })).body.id).toBe(2)
    expect((await ask('GET', '/goals/2', on(TODAY))).body.contributions).toEqual([])
  })

  it('leaves the balance and the statistics alone', async () => {
    const { ask } = apiOn()
    await ask('POST', '/transactions', { body: { type: 'INCOME', amount: 500, categoryId: 10, paymentMethodId: 1, date: '2026-10-01' } })
    const october = { params: { from: '2026-10-01', to: '2026-10-31' } }
    const before = [(await ask('GET', '/statistics/balance')).body, (await ask('GET', '/statistics/summary', october)).body]

    await ask('POST', '/goals', { body: trip })
    await ask('POST', '/goals/1/contributions', { body: { amount: 200, date: '2026-10-02' } })
    expect([(await ask('GET', '/statistics/balance')).body, (await ask('GET', '/statistics/summary', october)).body]).toEqual(before)
    expect((await ask('GET', '/transactions')).body.meta.total).toBe(1)
  })

  it('takes today from the request, and lists the goals still open first', async () => {
    const { ask } = apiOn()
    await ask('POST', '/goals', { body: { name: 'Xa', targetAmount: 100, deadline: '2027-06-30' } })
    await ask('POST', '/goals', { body: { name: 'Xong', targetAmount: 100, deadline: '2026-11-30' } })
    await ask('POST', '/goals', { body: { name: 'Gần', targetAmount: 100, deadline: '2026-12-31' } })
    await ask('POST', '/goals/2/contributions', { body: { amount: 100, date: TODAY } })

    const statuses = async (date: string) => ((await ask('GET', '/goals', on(date))).body as unknown as { name: string; status: string }[]).map((g) => `${g.name} ${g.status}`)
    expect(await statuses(TODAY)).toEqual(['Gần active', 'Xa active', 'Xong completed'])
    expect(await statuses('2027-01-01')).toEqual(['Gần overdue', 'Xa active', 'Xong completed'])
    expect((await ask('GET', '/goals', on('13/10/2026'))).status).toBe(400)
  })

  it('travels in a backup with its progress', async () => {
    const source = apiOn()
    await source.ask('POST', '/goals', { body: trip })
    await source.ask('POST', '/goals/1/contributions', { body: { amount: 2_000_000, date: '2026-10-05', note: 'Lương' } })
    const file = (await source.ask('GET', '/data/backup')).file!.bytes

    const target = apiOn()
    expect((await restore(target, file, 'replace')).status).toBe(200)
    expect((await target.ask('GET', '/goals/1', on(TODAY))).body).toEqual((await source.ask('GET', '/goals/1', on(TODAY))).body)
  })
})

describe('goals that keep their money in an account', () => {
  const balances = async ({ ask }: Api): Promise<Record<string, number>> =>
    Object.fromEntries(((await ask('GET', '/accounts')).body as unknown as { name: string; balance: number }[]).map((a) => [a.name, a.balance]))

  /** A bank account (default, id 1) with 3,000,000, an empty savings account (id 2) and the goal "Du lịch" kept in it. */
  async function goalInSavings() {
    const api = apiOn()
    await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 3_000_000 } })
    await api.ask('POST', '/accounts', { body: { name: 'Tiết kiệm', type: 'SAVINGS' } })
    const created = await api.ask('POST', '/goals', { body: { ...trip, accountId: 2 } })
    expect(created.body).toMatchObject({ id: 1, account: { id: 2, name: 'Tiết kiệm', type: 'SAVINGS' } })
    return api
  }
  const give = ({ ask }: Api, body: object, goalId = 1) => ask('POST', `/goals/${goalId}/contributions`, { body: { amount: 2_000_000, date: '2026-10-05', fromAccountId: 1, ...body } })

  it('moves the money of a contribution, and follows it when it changes or goes', async () => {
    const api = await goalInSavings()
    const given = await give(api, { note: 'Lương' })
    expect(given.status).toBe(201)
    expect(given.body).toEqual({ id: 1, amount: 2_000_000, date: '2026-10-05', note: 'Lương', fromAccount: { id: 1, name: 'Ngân hàng', type: 'BANK' } })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_000_000, 'Tiết kiệm': 2_000_000 })
    expect((await api.ask('GET', '/goals/1', on(TODAY))).body).toMatchObject({ saved: 2_000_000, account: { name: 'Tiết kiệm' }, contributions: [{ fromAccount: { name: 'Ngân hàng' } }] })
    expect((await api.ask('GET', '/transfers')).body).toMatchObject([{ from: { name: 'Ngân hàng' }, to: { name: 'Tiết kiệm' }, amount: 2_000_000, date: '2026-10-05', goal: { id: 1, name: 'Du lịch' } }])

    await api.ask('PATCH', '/goals/1/contributions/1', { body: { amount: 2_500_000, date: '2026-10-06' } })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 500_000, 'Tiết kiệm': 2_500_000 })
    expect((await api.ask('GET', '/transfers')).body).toMatchObject([{ amount: 2_500_000, date: '2026-10-06' }])

    expect((await api.ask('DELETE', '/goals/1/contributions/1')).status).toBe(204)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000, 'Tiết kiệm': 0 })
    expect((await api.ask('GET', '/transfers')).body).toEqual([])
  })

  it('refuses a contribution the account cannot pay, and saves nothing of it', async () => {
    const api = await goalInSavings()
    const short = await give(api, { amount: 3_000_001 })
    expect(short.status).toBe(409)
    expect(short.body.message).toContain('Ngân hàng')
    expect((await api.ask('GET', '/goals/1', on(TODAY))).body).toMatchObject({ saved: 0, contributions: [] })
    expect((await api.ask('GET', '/transfers')).body).toEqual([])

    await give(api, {})
    expect((await api.ask('PATCH', '/goals/1/contributions/1', { body: { amount: 3_000_001 } })).status).toBe(409)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_000_000, 'Tiết kiệm': 2_000_000 })
  })

  it('needs a source that is another account', async () => {
    const api = await goalInSavings()
    expect((await give(api, { fromAccountId: 2 })).status).toBe(400)
    expect((await give(api, { fromAccountId: 9 })).status).toBe(400)
    expect((await give(api, { fromAccountId: undefined })).status).toBe(400)
    await give(api, {})
    expect((await api.ask('PATCH', '/goals/1/contributions/1', { body: { fromAccountId: 2 } })).status).toBe(400)
    await api.ask('POST', '/accounts', { body: { name: 'Ví', type: 'E_WALLET', openingBalance: 2_000_000 } })
    expect((await api.ask('PATCH', '/goals/1/contributions/1', { body: { fromAccountId: 3 } })).body.fromAccount).toMatchObject({ name: 'Ví' })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000, 'Tiết kiệm': 2_000_000, Ví: 0 })
  })

  it('asks a new goal for its account once there are accounts', async () => {
    const api = await goalInSavings()
    expect((await api.ask('POST', '/goals', { body: { ...trip, name: 'Khác' } })).status).toBe(400)
    expect((await api.ask('POST', '/goals', { body: { ...trip, name: 'Khác', accountId: 9 } })).status).toBe(400)
    expect((await apiOn().ask('POST', '/goals', { body: { ...trip, accountId: 1 } })).status).toBe(400)
  })

  it('leaves a goal from before accounts as it was until it is given one', async () => {
    const api = apiOn()
    await api.ask('POST', '/goals', { body: trip })
    await api.ask('POST', '/goals/1/contributions', { body: { amount: 100, date: TODAY } })
    await api.ask('POST', '/accounts', { body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 1_000 } })
    await api.ask('POST', '/accounts', { body: { name: 'Tiết kiệm', type: 'SAVINGS' } })

    // Still no account: a contribution moves nothing and cannot name a source.
    expect((await api.ask('GET', '/goals', on(TODAY))).body[0]).not.toHaveProperty('account')
    expect((await api.ask('POST', '/goals/1/contributions', { body: { amount: 50, date: TODAY, fromAccountId: 1 } })).status).toBe(400)
    expect((await api.ask('POST', '/goals/1/contributions', { body: { amount: 50, date: TODAY } })).body).toEqual({ id: 2, amount: 50, date: TODAY, note: null })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_000, 'Tiết kiệm': 0 })

    expect((await api.ask('PATCH', '/goals/1', { body: { accountId: 2 } })).body.account).toMatchObject({ name: 'Tiết kiệm' })
    await api.ask('POST', '/goals/1/contributions', { body: { amount: 300, date: TODAY, fromAccountId: 1 } })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 700, 'Tiết kiệm': 300 })
    const goal = (await api.ask('GET', '/goals/1', on(TODAY))).body
    expect(goal.saved).toBe(450)
    expect(goal.contributions.map((c: { fromAccount?: object }) => 'fromAccount' in c)).toEqual([true, false, false])
    // The old contributions have no transfer to follow.
    expect((await api.ask('PATCH', '/goals/1/contributions/1', { body: { fromAccountId: 1 } })).status).toBe(400)
    expect((await api.ask('PATCH', '/goals/1/contributions/1', { body: { amount: 120 } })).status).toBe(200)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 700, 'Tiết kiệm': 300 })
  })

  it('sends what is contributed after a move to the new account, and leaves the rest', async () => {
    const api = await goalInSavings()
    await api.ask('POST', '/accounts', { body: { name: 'Đầu tư', type: 'INVESTMENT' } })
    await give(api, { amount: 1_000_000 })
    await api.ask('PATCH', '/goals/1', { body: { accountId: 3 } })
    await give(api, { amount: 500_000 })
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_500_000, 'Tiết kiệm': 1_000_000, 'Đầu tư': 500_000 })
  })

  it('changes a contribution transfer only through the contribution', async () => {
    const api = await goalInSavings()
    await give(api, {})
    expect((await api.ask('PATCH', '/transfers/1', { body: { amount: 1 } })).status).toBe(409)
    expect((await api.ask('DELETE', '/transfers/1')).status).toBe(409)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_000_000, 'Tiết kiệm': 2_000_000 })
  })

  it('keeps the money where it is when the goal is deleted', async () => {
    const api = await goalInSavings()
    await give(api, {})
    expect((await api.ask('DELETE', '/goals/1')).status).toBe(204)
    expect(await balances(api)).toEqual({ 'Ngân hàng': 1_000_000, 'Tiết kiệm': 2_000_000 })
    // The transfer is an ordinary one now.
    expect((await api.ask('GET', '/transfers')).body).toMatchObject([{ id: 1, goal: null }])
    expect((await api.ask('PATCH', '/transfers/1', { body: { amount: 1_500_000 } })).status).toBe(200)
    expect((await api.ask('DELETE', '/transfers/1')).status).toBe(204)
  })

  it('moves a goal to the default account when its account is deleted', async () => {
    const api = await goalInSavings()
    await give(api, {})
    expect((await api.ask('DELETE', '/accounts/2')).status).toBe(204)
    const goal = (await api.ask('GET', '/goals/1', on(TODAY))).body
    // The transfer went from the default to the deleted account, so it is gone; the contribution still counts.
    expect(goal).toMatchObject({ account: { name: 'Ngân hàng' }, saved: 2_000_000 })
    expect(goal.contributions[0]).not.toHaveProperty('fromAccount')
    expect(await balances(api)).toEqual({ 'Ngân hàng': 3_000_000 })
  })

  it('keeps the link between a contribution and its transfer through a backup', async () => {
    const source = await goalInSavings()
    await give(source, {})
    const file = (await source.ask('GET', '/data/backup')).file!.bytes
    const target = apiOn()
    expect((await restore(target, file, 'replace')).status).toBe(200)
    expect((await target.ask('GET', '/goals/1', on(TODAY))).body).toEqual((await source.ask('GET', '/goals/1', on(TODAY))).body)
    expect((await target.ask('DELETE', '/transfers/1')).status).toBe(409)
  })
})
