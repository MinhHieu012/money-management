import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// The flows a first-time user goes through, in order, against a freshly seeded database.
// Flow tests run at the default desktop size; the responsive tests at the end resize the page.

const consoleErrors: string[] = []

test.beforeEach(({ page }) => {
  page.on('console', (message) => {
    // Two tests provoke a failed request on purpose: the 409 for a category in use and the aborted calls.
    const expected = /status of 409|net::ERR_FAILED/.test(message.text())
    if (message.type() === 'error' && !expected) consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))
})

test.afterAll(() => {
  expect(consoleErrors, 'no errors in the browser console').toEqual([])
})

interface NewTransaction {
  type?: 'Khoản chi' | 'Khoản thu'
  amount: string
  category: string
  note: string
}

async function addTransaction(page: Page, { type = 'Khoản chi', amount, category, note }: NewTransaction) {
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await dialog.locator('label', { hasText: type }).click()
  await dialog.getByLabel('Số tiền').fill(amount)
  await dialog.locator('label', { hasText: category }).click()
  await dialog.getByLabel('Ghi chú').fill(note)
  await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(dialog).toBeHidden()
}

test('a new user sees guidance instead of an empty screen', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chào mừng bạn 👋' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Thu nhập' })).toContainText('+ 0đ')
  await expect(page.getByText('Chưa đặt ngân sách')).toBeVisible()
})

test('the transaction form explains what is missing', async ({ page }) => {
  await page.goto('/transactions')
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click()
  await expect(dialog.getByText('Nhập số tiền')).toBeVisible()
  await expect(dialog.getByText('Chọn một danh mục')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
})

test('create, search, edit, delete and restore an expense', async ({ page }) => {
  await page.goto('/transactions')
  await addTransaction(page, { amount: '50000', category: 'Ăn uống', note: 'Ăn trưa' })

  const list = page.getByRole('main')
  await expect(list.getByText('Ăn trưa')).toBeVisible()
  await expect(list.getByText('− 50.000đ')).toBeVisible()
  await expect(list.getByRole('heading', { name: /^Hôm nay/ })).toBeVisible()

  // Search ignores diacritics and reports when nothing matches.
  const search = page.getByRole('searchbox')
  await search.fill('an trua')
  await expect(list.getByText('Ăn trưa')).toBeVisible()
  await search.fill('không có gì')
  await expect(page.getByText('Không có giao dịch phù hợp')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).first().click()

  // Details, then edit.
  await page.getByRole('button', { name: 'Xem chi tiết: Ăn trưa' }).click()
  const detail = page.getByRole('dialog', { name: 'Chi tiết giao dịch' })
  await expect(detail).toContainText('Tiền mặt')
  await detail.getByRole('button', { name: 'Sửa' }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa giao dịch' })
  await expect(edit.getByLabel('Số tiền')).toHaveValue('50.000')
  await edit.getByLabel('Số tiền').fill('75000')
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(list.getByText('− 75.000đ')).toBeVisible()

  // Delete asks first, and can be undone.
  await page.getByRole('button', { name: 'Xóa: Ăn trưa' }).click()
  const confirm = page.getByRole('dialog', { name: 'Xóa giao dịch?' })
  await confirm.getByRole('button', { name: 'Hủy' }).click()
  await expect(list.getByText('Ăn trưa')).toBeVisible()

  await page.getByRole('button', { name: 'Xóa: Ăn trưa' }).click()
  await confirm.getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(list.getByText('− 75.000đ')).toBeVisible()

  await page.getByRole('button', { name: 'Xóa: Ăn trưa' }).click()
  await confirm.getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByText('Chưa có giao dịch nào')).toBeVisible()
})

test('income and expenses update the dashboard', async ({ page }) => {
  await page.goto('/')
  await addTransaction(page, { type: 'Khoản thu', amount: '15000000', category: 'Lương', note: 'Lương tháng này' })
  await expect(page.getByRole('region', { name: 'Thu nhập' })).toContainText('+ 15.000.000đ')
  await expect(page.getByRole('region', { name: 'Số dư' })).toContainText('15.000.000đ')

  await addTransaction(page, { amount: '8500000', category: 'Nhà ở', note: 'Tiền nhà' })
  await expect(page.getByRole('region', { name: 'Chi tiêu' })).toContainText('− 8.500.000đ')
  await expect(page.getByRole('region', { name: 'Số dư' })).toContainText('6.500.000đ')
  await expect(page.getByText('Chi nhiều nhất:')).toContainText('Nhà ở')
  await expect(page.getByText('Chi nhiều nhất:')).toContainText('100%')
  await expect(page.getByRole('heading', { name: 'Chào mừng bạn 👋' })).toBeHidden()

  // Recent transactions link through to the full history.
  await expect(page.getByText('Lương tháng này')).toBeVisible()
  await page.getByRole('link', { name: 'Xem tất cả' }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await expect(page.getByText('2 giao dịch')).toBeVisible()
})

test('a budget warns as spending approaches and passes it', async ({ page }) => {
  await page.goto('/budgets')
  await page.getByRole('button', { name: 'Thêm ngân sách' }).first().click()
  const dialog = page.getByRole('dialog')
  const scope = dialog.getByLabel('Áp dụng cho')
  const shopping = await scope.locator('option', { hasText: 'Mua sắm' }).getAttribute('value')
  await scope.selectOption(shopping)
  await dialog.getByLabel('Ngân sách').fill('1500000')
  await dialog.getByRole('button', { name: 'Tạo ngân sách' }).click()

  const budget = page.getByRole('listitem').filter({ hasText: 'Mua sắm' })
  await expect(budget).toContainText('0 / 1.500.000đ')
  await expect(budget).toContainText('Còn lại 1.500.000đ')

  await addTransaction(page, { amount: '1200000', category: 'Mua sắm', note: 'Quần áo' })
  await expect(budget).toContainText('1.200.000 / 1.500.000đ')
  await expect(budget).toContainText('Đã dùng 80%')

  await addTransaction(page, { amount: '400000', category: 'Mua sắm', note: 'Giày' })
  await expect(budget).toContainText('106,7%')
  await expect(budget).toContainText('Vượt ngân sách 100.000đ')

  // The same warning reaches the notification bell and the dashboard.
  await page.getByRole('button', { name: /Thông báo, \d+ mục chưa xử lý/ }).click()
  await expect(page.getByText('Bạn đã vượt ngân sách Mua sắm 100.000đ.')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Vượt ngân sách 100.000đ' })).toBeVisible()
})

test('a category in use is archived rather than deleted', async ({ page }) => {
  await page.goto('/categories')
  await page.getByRole('button', { name: 'Thêm danh mục' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm danh mục chi tiêu' })
  await form.getByLabel('Tên danh mục').fill('Cà phê')
  await form.locator('label', { hasText: '☕' }).click()
  await form.getByRole('button', { name: 'Tạo danh mục' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cà phê' })).toBeVisible()

  // An unused category goes away after confirmation.
  await page.getByRole('button', { name: 'Xóa danh mục Cà phê' }).click()
  await page.getByRole('dialog', { name: 'Xóa danh mục?' }).getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Cà phê' })).toBeHidden()

  // One with transactions offers to archive or move them.
  await page.getByRole('button', { name: 'Xóa danh mục Nhà ở' }).click()
  await page.getByRole('dialog', { name: 'Xóa danh mục?' }).getByRole('button', { name: 'Xóa' }).click()
  const inUse = page.getByRole('dialog', { name: 'Danh mục đang được sử dụng' })
  await expect(inUse).toContainText('đang có 1 giao dịch')
  await inUse.getByRole('button', { name: 'Lưu trữ' }).click()
  await expect(page.getByRole('heading', { name: 'Đã lưu trữ' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Khôi phục' })).toBeVisible()

  // Its transaction is still in the history.
  await page.getByRole('link', { name: 'Giao dịch' }).click()
  await expect(page.getByText('Tiền nhà')).toBeVisible()
})

test('statistics, reminders and settings render with data', async ({ page }) => {
  await page.goto('/statistics')
  await expect(page.getByRole('heading', { name: 'Danh mục chi nhiều nhất' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Nhà ở' })).toContainText('84,2%')
  await page.locator('label', { hasText: '1 năm' }).click()
  await expect(page.getByRole('heading', { name: 'Chi tiêu theo tháng' })).toBeVisible()

  await page.goto('/reminders')
  await expect(page.getByText('Nhắc bạn nhập chi tiêu hôm nay', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Thêm nhắc nhở' }).click()
  const form = page.getByRole('dialog', { name: 'Thêm nhắc nhở' })
  await form.getByLabel('Nội dung').fill('Internet')
  await form.getByLabel('Số tiền').fill('500000')
  await form.getByLabel('Ngày hằng tháng').fill('10')
  await form.getByRole('button', { name: 'Tạo nhắc nhở' }).click()
  await expect(page.getByText('500.000đ · ngày 10 hằng tháng')).toBeVisible()

  await page.goto('/settings')
  await page.locator('label', { hasText: '90%' }).click()
  await expect(page.getByText('Đã lưu ngưỡng cảnh báo')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /90%/ })).toBeChecked()
})

test('the theme switches and is remembered', async ({ page }) => {
  await page.goto('/')
  const html = page.locator('html')
  const wasDark = await html.evaluate((el) => el.classList.contains('dark'))
  await page.getByRole('button', { name: /Chuyển sang giao diện/ }).click()
  await expect(html).toHaveClass(wasDark ? /^(?!.*dark)/ : /dark/)
  await page.reload()
  await expect(html).toHaveClass(wasDark ? /^(?!.*dark)/ : /dark/)
})

test('an unreachable API shows an error with a retry, not a blank page', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.abort())
  await page.goto('/transactions')
  await expect(page.getByText('Không tải được dữ liệu')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  await page.unroute('**/api/v1/**')
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Tiền nhà')).toBeVisible()
})

// ---- Responsive layout ------------------------------------------------------

const PAGES = ['/', '/transactions', '/statistics', '/budgets', '/categories', '/reminders', '/settings']
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]

test('no page scrolls sideways at any supported size', async ({ page }) => {
  test.setTimeout(180_000) // 7 sizes x 7 pages
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    for (const path of PAGES) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${path} at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(0)
    }
  }
})

test('each screen size gets its own navigation', async ({ page }) => {
  const sidebar = page.getByRole('complementary')
  const mainNav = page.getByRole('navigation', { name: 'Điều hướng chính' })

  // Desktop: full sidebar with group headings and the month balance.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(sidebar.getByText('Theo dõi')).toBeVisible()
  await expect(sidebar.getByText(/Số dư tháng/)).toBeVisible()
  expect((await sidebar.boundingBox())?.width).toBe(240)

  // Tablet: the same links as a narrow rail; the content gets the room.
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(sidebar.getByText('Theo dõi')).toBeHidden()
  expect((await sidebar.boundingBox())?.width).toBe(96)
  await mainNav.getByRole('link', { name: 'Ngân sách' }).click()
  await expect(page).toHaveURL(/\/budgets$/)
  await expect(page.getByRole('button', { name: 'Thêm giao dịch', exact: true })).toBeVisible()

  // Phone: no sidebar; a bottom bar with a sheet for the less used pages.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(sidebar).toBeHidden()
  const bar = await mainNav.boundingBox()
  expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(844)
  await mainNav.getByRole('link', { name: 'Giao dịch' }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await mainNav.getByRole('button', { name: 'Thêm', exact: true }).click()
  await page.getByRole('dialog', { name: 'Thêm' }).getByRole('link', { name: 'Danh mục' }).click()
  await expect(page).toHaveURL(/\/categories$/)
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('phones get bottom sheets, a filter sheet and thumb-sized targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/transactions')

  // The add button floats above the bottom bar and opens the form as a sheet pinned to the bottom edge.
  await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Thêm giao dịch' })
  await expect(form.getByLabel('Số tiền')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Lưu giao dịch' })).toBeInViewport()
  // Wait out the slide-in before measuring.
  await page.waitForTimeout(400)
  const sheet = await form.boundingBox()
  expect(sheet?.width).toBe(390)
  expect(Math.round((sheet?.y ?? 0) + (sheet?.height ?? 0))).toBe(844)
  await page.keyboard.press('Escape')

  // Filters live behind one button instead of a row of fields.
  await expect(page.getByLabel('Từ ngày')).toHaveCount(0)
  await page.getByRole('button', { name: /^Bộ lọc/ }).click()
  const filters = page.getByRole('dialog', { name: 'Bộ lọc' })
  await filters.locator('label', { hasText: /^Thu$/ }).click()
  await filters.getByRole('button', { name: 'Xem kết quả' }).click()
  await expect(page.getByRole('button', { name: /^Bộ lọc\s*1/ })).toBeVisible()
  await expect(page.getByText('Lương tháng này')).toBeVisible()
  await expect(page.getByText('Tiền nhà')).toBeHidden()

  // Rows open a detail sheet that holds edit and delete; there are no small inline icons.
  await expect(page.getByRole('button', { name: /^Sửa:/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Xem chi tiết: Lương tháng này' }).click()
  const detail = page.getByRole('dialog', { name: 'Chi tiết giao dịch' })
  await expect(detail.getByRole('button', { name: 'Sửa' })).toBeInViewport()
  await page.keyboard.press('Escape')

  // Everything tappable is at least 40px tall and 44px in one direction.
  for (const path of PAGES) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const small = await page.evaluate(() =>
      // Checkboxes and radios are tapped through their label, which is what gets measured elsewhere.
      [...document.querySelectorAll<HTMLElement>('button, a[href], select, input:not([type=checkbox], [type=radio])')]
        .filter((el) => el.offsetParent !== null && !el.closest('.sr-only') && !el.classList.contains('sr-only'))
        .map((el) => ({ el, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.height < 40 || Math.max(box.width, box.height) < 44)
        .map(({ el, box }) => {
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)
          return `${el.tagName} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`
        }),
    )
    expect(small, `touch targets on ${path}`).toEqual([])
  }
})
