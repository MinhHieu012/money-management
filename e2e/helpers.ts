import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

// Steps and checks that more than one spec file uses.

interface ApiCall {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  params?: Record<string, string | number>
}

/**
 * Calls the app's API from inside the page, through the same client module the app uses,
 * for the steps a test sets up or checks without going through the screens.
 */
export function api<T = unknown>(page: Page, path: string, call: ApiCall = {}): Promise<T> {
  return page.evaluate(
    async ({ path, call }) => {
      // The dev server serves the module the running app already loaded.
      const specifier = '/src/api/client.ts'
      const client = (await import(/* @vite-ignore */ specifier)) as { api: (path: string, options: unknown) => Promise<unknown> }
      return client.api(path, call)
    },
    { path, call },
  ) as Promise<T>
}

/** The data as the app would back it up right now. */
export function backupNow<T = { data: Record<string, unknown> }>(page: Page): Promise<T> {
  return page.evaluate(async () => {
    const specifier = '/src/api/client.ts'
    const client = (await import(/* @vite-ignore */ specifier)) as { apiDownload: (path: string) => Promise<{ blob: Blob }> }
    return JSON.parse(await (await client.apiDownload('/data/backup')).blob.text())
  }) as Promise<T>
}

/**
 * Makes the browser refuse to open the app's storage, as a blocked or full disk would,
 * until `unblockStorage`. Call before the page loads.
 */
export function blockStorage(page: Page) {
  return page.addInitScript(() => {
    const open = IDBFactory.prototype.open
    Object.assign(window, { storageBlocked: true })
    IDBFactory.prototype.open = function (...args) {
      if ((window as unknown as { storageBlocked: boolean }).storageBlocked) throw new Error('storage is blocked')
      return open.apply(this, args)
    }
  })
}

export const unblockStorage = (page: Page) => page.evaluate(() => Object.assign(window, { storageBlocked: false }))

interface NewTransaction {
  type?: 'Khoản chi' | 'Khoản thu'
  amount: string
  category: string
  note: string
}

/** Records a transaction through the dialog, in the Vietnamese interface. */
export async function addTransaction(page: Page, { type = 'Khoản chi', amount, category, note }: NewTransaction) {
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await dialog.locator('label', { hasText: type }).click()
  await dialog.getByLabel('Số tiền').fill(amount)
  await dialog.locator('label', { hasText: category }).click()
  // The time and the note wait behind "Chi tiết".
  await dialog.getByText('Chi tiết', { exact: true }).click()
  await dialog.getByLabel('Ghi chú').fill(note)
  await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(dialog).toBeHidden()
}

/** What is wrong with the layout of the current page, as readable lines; empty when it is fine. */
export function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const problems: string[] = []
    const sideways = document.documentElement.scrollWidth - window.innerWidth
    if (sideways > 0) problems.push(`page scrolls sideways by ${sideways}px`)

    const describe = (el: HTMLElement) => `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
    const visible = (el: HTMLElement) => el.offsetParent !== null && !el.closest('.sr-only')

    // Text that does not fit its own box: a label running out of a button, a nav item or a heading.
    // Rows that shorten user text on purpose (truncate, line-clamp) are left out.
    for (const el of document.querySelectorAll<HTMLElement>('button, a, label, h1, h2, legend, dt, summary')) {
      if (!visible(el) || el.matches('.truncate, [class*=line-clamp]') || el.querySelector('.truncate, [class*=line-clamp]')) continue
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(`clipped: ${describe(el)}`)
    }

    // Anything that sticks out of the viewport, or out of the dialog that holds it.
    const dialog = document.querySelector<HTMLElement>('dialog[open]')
    for (const el of (dialog ?? document.body).querySelectorAll<HTMLElement>('button, a, label, input, select, h1, h2, p')) {
      if (!visible(el)) continue
      const box = el.getBoundingClientRect()
      const frame = dialog?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth }
      // A horizontally scrolling strip (the range presets on a phone) may hold more than fits.
      if (el.closest('.overflow-x-auto')) continue
      if (box.left < frame.left - 1 || box.right > frame.right + 1) problems.push(`outside its container: ${describe(el)}`)
    }
    return problems
  })
}
