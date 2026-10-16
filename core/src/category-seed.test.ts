import { describe, expect, it } from 'vitest'
import type { LocalRequest } from './index'
import { createLocalApi } from './index'
import { seed } from './store'

// The first-start categories changed from emoji to icon names and to a new palette. A
// backup made before that change must come back as it was: both apps restore by replacing
// everything, so the old icons and colours are restored, not reported as conflicts.

function apiOn() {
  let saved: Parameters<Parameters<typeof createLocalApi>[0]['persistence']['save']>[0] | null = null
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void (saved = data) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  return async (method: LocalRequest['method'], path: string, extra: Partial<LocalRequest> = {}) => {
    const answer = await api.request({ method, path, ...extra })
    return { status: answer.status, body: answer.body as never, file: answer.file }
  }
}

describe('a backup from before the new category icons and colours', () => {
  it('restores its own icons and colours, with nothing reported as a conflict', async () => {
    // A backup of a first start under the old seed: emoji and the old palette.
    const before = apiOn()
    const exported = await before('GET', '/data/backup')
    const backup = JSON.parse(new TextDecoder().decode(exported.file!.bytes)) as { data: { categories: { name: string; icon: string; color: string }[] } }
    for (const category of backup.data.categories) Object.assign(category, { icon: '🍜', color: '#F97316' })
    const file = new TextEncoder().encode(JSON.stringify(backup))

    // A fresh install has the new seed; the restore is the one both apps run.
    const after = apiOn()
    const preview = await after('POST', '/data/backup/preview', { params: { mode: 'replace' }, file })
    expect(preview.status).toBe(200)
    const counts = (preview.body as { counts: Record<string, { conflicts: number }> }).counts
    expect(Object.values(counts).map((count) => count.conflicts)).toEqual(Object.values(counts).map(() => 0))

    expect((await after('POST', '/data/backup/restore', { params: { mode: 'replace' }, file })).status).toBe(200)
    const categories = (await after('GET', '/categories', { params: { includeArchived: true } })).body as { icon: string; color: string }[]
    expect(categories).toHaveLength(seed().categories.length)
    expect(categories.every((category) => category.icon === '🍜' && category.color === '#F97316')).toBe(true)
  })
})
