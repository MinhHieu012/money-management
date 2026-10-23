import type { Download, Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { Workbook } from 'exceljs'
import { readFileSync } from 'node:fs'
import { addTransaction, api, backupNow, layoutProblems } from './helpers'

// Getting data out of the app and back in: JSON backup and restore, Excel import and export.
// Runs last (files run in name order, after themes.spec.ts), because it replaces the data the other files build.

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const HEADER = ['Type', 'Amount', 'Category', 'Date', 'Time', 'Payment Method', 'Note']
// The app has accounts by the time this file runs (app.spec.ts made them), so what it exports names them.
const EXPORTED_HEADER = [...HEADER, 'Account']

const consoleErrors: string[] = []

test.beforeEach(({ page }) => {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))
})

test.afterAll(() => {
  expect(consoleErrors, 'no errors in the browser console').toEqual([])
})

interface BackupData {
  transactions: { id: number; note: string | null }[]
  budgets: { id: number; categoryId: number | null }[]
  [entity: string]: unknown
}

/** Follows a link of the main navigation, as a user would, without reloading the app. */
const go = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name, exact: true }).click()

async function downloadFrom(page: Page, button: Locator, saveTo: (name: string) => string) {
  const [download]: [Download, void] = await Promise.all([page.waitForEvent('download'), button.click()])
  const name = download.suggestedFilename()
  const path = saveTo(name)
  await download.saveAs(path)
  return { name, path }
}

async function sheetRows(path: string, sheetName: string) {
  const workbook = new Workbook()
  await workbook.xlsx.readFile(path)
  const rows: unknown[][] = []
  workbook.getWorksheet(sheetName)?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)))
  return { rows, sheets: workbook.worksheets.map((sheet) => sheet.name) }
}

async function workbookFile(name: string, rows: unknown[][]) {
  const workbook = new Workbook()
  workbook.addWorksheet('Transactions').addRows(rows)
  return { name, mimeType: XLSX, buffer: Buffer.from(await workbook.xlsx.writeBuffer()) }
}

const jsonFile = (name: string, content: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
})

test('a backup brings everything back on every page, without a reload', async ({ page }, testInfo) => {
  // Income, expense, a category and a budget for it, and a savings goal with a contribution.
  await page.goto('/')
  await addTransaction(page, { type: 'Khoản thu', amount: '2500000', category: 'Thưởng', note: 'Thưởng dự án' })
  await addTransaction(page, { amount: '120000', category: 'Đi lại', note: 'Taxi sân bay' })
  const category = await api<{ id: number }>(page, '/categories', {
    method: 'POST',
    body: { name: 'Du lịch', type: 'EXPENSE', icon: '✈️', color: '#0EA5E9' },
  })
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  await api(page, '/budgets', { method: 'POST', body: { month, categoryId: category.id, amount: 3_000_000 } })
  // The goal keeps its money in the default account, and the contribution comes from the other one.
  const [main, wallet] = await api<{ id: number }[]>(page, '/accounts')
  const goal = await api<{ id: number }>(page, '/goals', {
    method: 'POST',
    body: { name: 'Xe máy', targetAmount: 40_000_000, deadline: `${now.getFullYear() + 1}-12-31`, accountId: main.id },
  })
  await api(page, `/goals/${goal.id}/contributions`, { method: 'POST', body: { amount: 1_000_000, date: `${month}-01`, fromAccountId: wallet.id } })
  // A fund in an investment account, bought before the app was used, with a NAV. The fund test
  // of app.spec.ts already made Mio and VESAF, so these take names of their own.
  const mio = await api<{ id: number }>(page, '/accounts', { method: 'POST', body: { name: 'Mio dự phòng', type: 'INVESTMENT' } })
  const fund = await api<{ id: number }>(page, '/funds', { method: 'POST', body: { code: 'VEOF', name: 'VinaCapital VEOF', accountId: mio.id } })
  await api(page, `/funds/${fund.id}/trades`, { method: 'POST', body: { kind: 'BUY', date: `${month}-01`, units: 100.25, amount: 2_000_000, accountId: null } })
  await api(page, '/funds/navs', { method: 'POST', body: { navs: [{ fundId: fund.id, date: `${month}-01`, nav: 21_500.5 }] } })
  await page.reload()

  const summary = () =>
    Promise.all(['Thu nhập', 'Chi tiêu', 'Chênh lệch tháng'].map((name) => page.getByRole('region', { name }).innerText()))
  await expect(page.getByRole('region', { name: 'Thu nhập' })).toContainText('đ')
  const before = await summary()
  const { data: snapshot } = await backupNow<{ data: BackupData }>(page)

  // Export the backup from Settings.
  await go(page, 'Cài đặt')
  const backup = await downloadFrom(page, page.getByRole('button', { name: 'Xuất bản sao lưu' }), (name) => testInfo.outputPath(name))
  expect(backup.name).toMatch(/^money-management-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/)
  await expect(page.getByText(`Đã lưu ${backup.name}`)).toBeVisible()
  const exported = JSON.parse(readFileSync(backup.path, 'utf8'))
  expect(exported).toMatchObject({ format: 'money-management-backup', version: 6 })
  expect(exported.data).toEqual(snapshot)

  // Delete, rename and add things.
  const taxi = snapshot.transactions.find((x) => x.note === 'Taxi sân bay')
  const budget = snapshot.budgets.find((b) => b.categoryId === category.id)
  await api(page, `/transactions/${taxi?.id}`, { method: 'DELETE' })
  await api(page, `/budgets/${budget?.id}`, { method: 'DELETE' })
  await api(page, `/categories/${category.id}`, { method: 'PATCH', body: { name: 'Công tác' } })
  await api(page, `/goals/${goal.id}`, { method: 'DELETE' })
  await go(page, 'Tổng quan')
  await addTransaction(page, { amount: '999000', category: 'Mua sắm', note: 'Mua nhầm' })
  await expect.poll(summary).not.toEqual(before)

  // Restore it. The marker proves the pages below were never reloaded.
  await page.evaluate(() => Object.assign(window, { stillHere: true }))
  await go(page, 'Cài đặt')
  await page.getByRole('button', { name: 'Khôi phục từ bản sao lưu' }).click()
  const dialog = page.getByRole('dialog', { name: 'Khôi phục từ bản sao lưu' })
  await dialog.locator('input[type=file]').setInputFiles(backup.path)

  await expect(dialog).toContainText('Bản sao lưu lúc')
  await expect(dialog).toContainText('phiên bản định dạng 6')
  const count = snapshot.transactions.length
  const transactions = dialog.getByRole('listitem').filter({ hasText: 'Giao dịch' })
  await expect(transactions).toContainText(`${count} trong bản sao lưu`)
  await expect(transactions).toContainText(`thêm ${count} · xóa ${count} hiện tại`)
  await expect(dialog.getByText('Thay thế sẽ xóa mọi thứ đang có trong ứng dụng.')).toBeVisible()

  // Replacing asks once more, and cancelling changes nothing.
  await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Thay thế toàn bộ dữ liệu?' })
  await confirm.getByRole('button', { name: 'Hủy' }).click()
  expect((await backupNow(page)).data).not.toEqual(snapshot)

  await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click()
  await confirm.getByRole('button', { name: 'Thay thế toàn bộ' }).click()
  await expect(dialog.getByText('Đã khôi phục dữ liệu')).toBeVisible()
  await expect(transactions).toContainText(`đã thêm ${count} · đã xóa ${count}`)
  await dialog.getByRole('button', { name: 'Xong' }).click()
  await expect(dialog).toBeHidden()

  // Dashboard, transactions, budgets and statistics all show the restored data.
  await go(page, 'Tổng quan')
  await expect.poll(summary).toEqual(before)
  await expect(page.getByText('Taxi sân bay')).toBeVisible()
  await expect(page.getByText('Mua nhầm')).toBeHidden()
  await go(page, 'Giao dịch')
  await expect(page.getByText('Taxi sân bay')).toBeVisible()
  await expect(page.getByText('Mua nhầm')).toBeHidden()
  await go(page, 'Ngân sách')
  await expect(page.getByRole('main').getByText('Du lịch').first()).toBeVisible()
  await go(page, 'Thống kê')
  await expect(page.getByRole('heading', { name: 'Danh mục chi nhiều nhất' })).toBeVisible()
  await go(page, 'Mục tiêu')
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Xe máy' })).toContainText('1.000.000 / 40.000.000đ')
  expect(await page.evaluate(() => 'stillHere' in window)).toBe(true)

  // And record for record, the database is what the backup held.
  expect((await backupNow(page)).data).toEqual(snapshot)
})

test('a file that is not a valid backup is refused with the reason; a valid one replaces everything', async ({ page }) => {
  await page.goto('/settings')
  const current = await backupNow(page)
  await page.getByRole('button', { name: 'Khôi phục từ bản sao lưu' }).click()
  const dialog = page.getByRole('dialog', { name: 'Khôi phục từ bản sao lưu' })
  const input = dialog.locator('input[type=file]')

  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(dialog.getByRole('alert')).toContainText('Hãy chọn file .json')

  await input.setInputFiles(jsonFile('broken.json', '{ "format": "money-management-backup", '))
  await expect(dialog.getByRole('alert')).toContainText('Bản sao lưu không hợp lệ. Dữ liệu hiện tại không bị thay đổi.')
  await expect(dialog.getByRole('alert')).toContainText('File không phải là JSON hợp lệ')

  await input.setInputFiles(jsonFile('newer.json', { ...current, version: 7 }))
  await expect(dialog.getByRole('alert')).toContainText('Bản sao lưu thuộc phiên bản 7')

  const orphan = structuredClone(current)
  orphan.data.transactions[0] = { ...orphan.data.transactions[0], categoryId: 424242 } as BackupData['transactions'][number]
  await input.setInputFiles(jsonFile('orphan.json', orphan))
  await expect(dialog.getByRole('alert')).toContainText('categoryId 424242 không tồn tại trong bản sao lưu')
  expect((await backupNow(page)).data).toEqual(current.data)

  // A valid file replaces everything there is, after asking once more. There is no other way to restore.
  await input.setInputFiles(jsonFile('backup.json', current))
  const count = current.data.transactions.length
  const transactions = dialog.getByRole('listitem').filter({ hasText: 'Giao dịch' })
  await expect(transactions).toContainText(`thêm ${count} · xóa ${count} hiện tại`)
  await expect(dialog.getByText('Thay thế sẽ xóa mọi thứ')).toBeVisible()
  await expect(dialog.getByText('Hợp nhất')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click()
  await page.getByRole('dialog', { name: 'Thay thế toàn bộ dữ liệu?' }).getByRole('button', { name: 'Thay thế toàn bộ' }).click()
  await expect(dialog.getByText('Đã khôi phục dữ liệu')).toBeVisible()
  await expect(transactions).toContainText(`đã thêm ${count} · đã xóa ${count}`)
  await dialog.getByRole('button', { name: 'Xong' }).click()
  expect((await backupNow(page)).data).toEqual(current.data)
})

test('Excel: template, previewed import, error file, no duplicates, export of every match', async ({ page }, testInfo) => {
  const saveTo = (name: string) => testInfo.outputPath(name)
  await page.goto('/settings')

  const template = await downloadFrom(page, page.getByRole('button', { name: 'Tải file mẫu' }), saveTo)
  expect(template.name).toBe('transactions-template.xlsx')
  const templateSheet = await sheetRows(template.path, 'Transactions')
  expect(templateSheet.sheets).toEqual(['Transactions', 'Categories', 'Payment Methods', 'Accounts', 'Instructions'])
  expect(templateSheet.rows).toEqual([EXPORTED_HEADER])

  // 25 good rows in one month, more than a page of the list, and two bad ones.
  const good = Array.from({ length: 25 }, (_, i) => [
    'EXPENSE',
    10_000 + i,
    'Đi lại',
    `2035-06-${String((i % 28) + 1).padStart(2, '0')}`,
    i % 2 ? '08:15' : null,
    'Tiền mặt',
    `Chuyến xe số ${i}`,
  ])
  const file = await workbookFile('import.xlsx', [
    HEADER,
    ...good,
    ['EXPENSE', 50_000, 'Không có', '2035-06-01', null, 'Tiền mặt', 'Sai danh mục'],
    ['EXPENSE', 'abc', 'Đi lại', '2035-06-01', null, 'Tiền mặt', 'Sai số tiền'],
  ])

  await page.getByRole('button', { name: 'Nhập Excel' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nhập từ Excel' })
  const stat = (label: string) => dialog.locator('dl > div').filter({ hasText: label }).locator('dd')
  // The template is also one press away at the moment a file has to be chosen.
  const offered = await downloadFrom(page, dialog.getByRole('button', { name: 'Tải file mẫu' }), saveTo)
  expect(offered.name).toBe('transactions-template.xlsx')
  expect((await sheetRows(offered.path, 'Transactions')).rows).toEqual([EXPORTED_HEADER])
  await dialog.locator('input[type=file]').setInputFiles(file)
  await expect(dialog.getByText('import.xlsx')).toBeVisible()
  // A category the app does not have is created by default; without the option its row is refused.
  const createMissing = dialog.getByRole('checkbox', { name: 'Tạo danh mục và phương thức thanh toán chưa có' })
  await expect(createMissing).toBeChecked()
  await expect(dialog.getByText('Danh mục sẽ được tạo: Không có')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Nhập 26 giao dịch' })).toBeEnabled()
  await createMissing.uncheck()
  await expect(stat('Số dòng')).toHaveText('27')
  await expect(stat('Hợp lệ')).toHaveText('25')
  await expect(stat('Lỗi')).toHaveText('2')
  await expect(stat('Trùng lặp')).toHaveText('0')
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Dòng 27' })).toContainText(
    'Không tìm thấy danh mục "Không có" thuộc loại EXPENSE',
  )
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Dòng 28' })).toContainText('Số tiền "abc" không hợp lệ')
  await expect(dialog.getByText('Chuyến xe số 0')).toBeVisible()
  // Nothing is written by the preview.
  const listed = async () =>
    (await api<{ meta: { total: number } }>(page, '/transactions', { params: { from: '2035-06-01', to: '2035-06-30' } })).meta.total
  expect(await listed()).toBe(0)

  // The file replaces every transaction there is, and asks once more with the numbers.
  const before = (await api<{ meta: { total: number } }>(page, '/transactions')).meta.total
  await expect(dialog.getByText(`Nhập file sẽ xóa ${before} giao dịch`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Nhập 25 giao dịch' }).click()
  const replaceConfirm = page.getByRole('dialog', { name: 'Thay thế toàn bộ giao dịch?' })
  await expect(replaceConfirm).toContainText(`${before} giao dịch đang có sẽ bị xóa và 25 giao dịch`)
  await replaceConfirm.getByRole('button', { name: 'Xóa và nhập' }).click()
  await expect(dialog.getByText('Đã nhập 25 giao dịch')).toBeVisible()
  expect((await api<{ meta: { total: number } }>(page, '/transactions')).meta.total).toBe(25)
  await expect(dialog.getByText('2 dòng không được nhập vì có lỗi')).toBeVisible()
  expect(await listed()).toBe(25)

  const errors = await downloadFrom(page, dialog.getByRole('button', { name: 'Tải các dòng bị lỗi' }), saveTo)
  expect(errors.name).toBe('transactions-errors.xlsx')
  const errorRows = (await sheetRows(errors.path, 'Transactions')).rows
  expect(errorRows[0]).toEqual([...EXPORTED_HEADER, 'Error'])
  expect(errorRows).toHaveLength(3)
  expect(errorRows[2].at(-1)).toContain('Số tiền "abc" không hợp lệ')
  await dialog.getByRole('button', { name: 'Xong' }).click()

  // The same file again would replace the 25 rows with themselves: none repeats what is about to go.
  // Cancelling at the last question keeps them.
  await page.getByRole('button', { name: 'Nhập Excel' }).click()
  await dialog.locator('input[type=file]').setInputFiles(file)
  await createMissing.uncheck()
  await expect(stat('Trùng lặp')).toHaveText('0')
  await expect(dialog.getByText('Nhập file sẽ xóa 25 giao dịch')).toBeVisible()
  await dialog.getByRole('button', { name: 'Nhập 25 giao dịch' }).click()
  await replaceConfirm.getByRole('button', { name: 'Hủy' }).click()
  await expect(replaceConfirm).toBeHidden()
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  expect(await listed()).toBe(25)

  // The list shows one page of the month; the export holds all of it.
  await page.goto('/transactions?from=2035-06-01&to=2035-06-30')
  await expect(page.getByText('25 giao dịch')).toBeVisible()
  await expect(page.getByText('Trang 1 / 2')).toBeVisible()
  const exported = await downloadFrom(page, page.getByRole('button', { name: 'Xuất Excel' }), saveTo)
  expect(exported.name).toBe('transactions-2035-06.xlsx')
  const exportedRows = (await sheetRows(exported.path, 'Transactions')).rows
  expect(exportedRows[0]).toEqual(EXPORTED_HEADER)
  expect(exportedRows.slice(1).map((r) => r[1])).toHaveLength(25)
  expect(exportedRows.slice(1).map((r) => r[6]).sort()).toEqual(good.map((r) => r[6]).sort())
  expect(exportedRows.slice(1).reduce((sum, r) => sum + (r[1] as number), 0)).toBe(25 * 10_000 + 300)

  // From Settings: all data, one sheet per kind.
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Xuất ra Excel' })
  await exportDialog.locator('label', { hasText: 'Toàn bộ dữ liệu' }).click()
  const all = await downloadFrom(page, exportDialog.getByRole('button', { name: 'Xuất file' }), saveTo)
  expect(all.name).toMatch(/^money-management-\d{4}-\d{2}-\d{2}\.xlsx$/)
  expect((await sheetRows(all.path, 'Transactions')).sheets).toEqual([
    'Transactions',
    'Categories',
    'Payment Methods',
    'Accounts',
    'Budgets',
    'Reminders',
    'Transfers',
  ])
  await expect(exportDialog).toBeHidden()

  // And filtered from the same dialog.
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  await exportDialog.getByLabel('Tháng').fill('2035-06')
  await exportDialog.locator('label', { hasText: /^Thu$/ }).click()
  const incomeOnly = await downloadFrom(page, exportDialog.getByRole('button', { name: 'Xuất file' }), saveTo)
  expect(incomeOnly.name).toBe('transactions-2035-06.xlsx')
  expect((await sheetRows(incomeOnly.path, 'Transactions')).rows).toEqual([EXPORTED_HEADER])
})

test('the data dialogs are bottom sheets that fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings')
  const current = await backupNow(page)

  const fits = async (dialog: Locator, label: string) => {
    // Wait out the slide-in before measuring.
    await page.waitForTimeout(400)
    const box = await dialog.boundingBox()
    expect(box?.width, label).toBe(390)
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0)), label).toBe(844)
    expect(await layoutProblems(page), label).toEqual([])
    // The file input is visually hidden; what is pressed is the label around it.
    for (const target of await dialog.locator('button, label:has(input[type=file])').all()) {
      expect((await target.boundingBox())?.height, `${label}: ${await target.innerText()}`).toBeGreaterThanOrEqual(44)
    }
  }

  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Xuất ra Excel' })
  await fits(exportDialog, 'export')
  await page.keyboard.press('Escape')
  await expect(exportDialog).toBeHidden()

  await page.getByRole('button', { name: 'Nhập Excel' }).click()
  const importDialog = page.getByRole('dialog', { name: 'Nhập từ Excel' })
  await fits(importDialog, 'import: choose a file')
  await importDialog.locator('input[type=file]').setInputFiles(
    await workbookFile('phone.xlsx', [
      HEADER,
      ['EXPENSE', 45_000, 'Đi lại', '2035-07-01', '07:30', 'Tiền mặt', 'Một ghi chú khá dài để xem dòng có bị tràn ra ngoài màn hình hay không'],
      ['EXPENSE', 'abc', 'Một danh mục không tồn tại có tên rất dài', '2035-07-01', null, 'Tiền mặt', null],
    ]),
  )
  await expect(importDialog.getByRole('button', { name: 'Nhập 1 giao dịch' })).toBeInViewport()
  await fits(importDialog, 'import: preview')
  await page.keyboard.press('Escape')
  await expect(importDialog).toBeHidden()

  await page.getByRole('button', { name: 'Khôi phục từ bản sao lưu' }).click()
  const restoreDialog = page.getByRole('dialog', { name: 'Khôi phục từ bản sao lưu' })
  await restoreDialog.locator('input[type=file]').setInputFiles(jsonFile('backup.json', current))
  await expect(restoreDialog.getByRole('button', { name: 'Khôi phục', exact: true })).toBeInViewport()
  await fits(restoreDialog, 'restore: preview')
  await page.keyboard.press('Escape')
  await expect(restoreDialog).toBeHidden()
  // Closing without confirming restored nothing.
  expect((await backupNow(page)).data).toEqual(current.data)
})
