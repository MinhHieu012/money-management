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
const goal = (id: number, name: string, targetAmount = 10_000_000, deadline = '2027-03-31') => ({ id, name, targetAmount, deadline, ...stamps })
const gift = (id: number, goalId: number, amount: number, date: string, note: string | null = null) => ({ id, goalId, amount, date, note, ...stamps })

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
    expect(api.saved()).toMatchObject({ schema: 3, goals: [], goalContributions: [], nextId: { goals: 1, goalContributions: 1 } })
  })

  it('replace brings the goals of the file with their ids', async () => {
    const api = apiOn()
    const file = await fileWith([goal(4, 'Du lịch'), goal(9, 'Điện thoại', 20_000_000)], [gift(12, 9, 500_000, '2026-10-02', 'Lương tháng 10')])
    expect((await restore(api, file, 'replace')).status).toBe(200)

    const backup = await exported(api)
    expect(backup.version).toBe(3)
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
      await fileWith([], [], (backup) => (backup.version = 4)),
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
