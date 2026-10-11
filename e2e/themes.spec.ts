import type { Browser, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { addTransaction, layoutProblems } from './helpers'

// Design themes: choosing one, remembering it, and the whole app working and fitting in each.
// Runs after app.spec.ts and i18n.spec.ts (files run in name order) and builds on their data:
// this month has 15.000.000đ of income, 10.100.000đ of spending and a Mua sắm budget that is 100.000đ over.

const THEMES = [
  { id: 'default', name: 'Mặc định' },
  { id: 'terminal', name: 'Terminal' },
  { id: 'minimal', name: 'Tối giản' },
  { id: 'glass', name: 'Kính mờ' },
  { id: 'soft', name: 'Nhẹ nhàng' },
]
// The default theme is what app.spec.ts and i18n.spec.ts already run in.
const NEW_THEMES = THEMES.slice(1).map((theme) => theme.id)

const consoleErrors: string[] = []

function watchConsole(page: Page) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))
}

test.beforeEach(({ page }) => watchConsole(page))

test.afterAll(() => {
  expect(consoleErrors, 'no errors in the browser console').toEqual([])
})

const savedTheme = (page: Page) => page.evaluate(() => localStorage.getItem('uiTheme'))
const picker = (page: Page) => page.getByRole('group', { name: 'Phong cách' })
const chooseTheme = (page: Page, name: string) => picker(page).locator('label', { hasText: name }).click()

/** A page in a fresh browser profile that already holds the given saved preferences. */
async function openWith(browser: Browser, baseURL: string | undefined, saved: Record<string, string>) {
  const localStorage = Object.entries(saved).map(([name, value]) => ({ name, value }))
  const context = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: baseURL!, localStorage }] } })
  const page = await context.newPage()
  watchConsole(page)
  return { context, page }
}

/** Waits until the data is in and the theme's fonts are loaded, so measurements see the final layout. */
async function settle(page: Page) {
  await expect(page.getByRole('main').locator('h1, p.font-semibold').first()).toBeVisible()
  // Every pending query shows a skeleton, so none left means every answer has been drawn.
  await expect(page.locator('.animate-pulse')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
}

/**
 * Sets what the page is told about the "reduce transparency" system setting. The Glass theme
 * turns solid under it, and a test machine may have it on, so tests that look at glass say which they want.
 */
async function reduceTransparency(page: Page, reduce: boolean) {
  const devtools = await page.context().newCDPSession(page)
  const value = reduce ? 'reduce' : 'no-preference'
  await devtools.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value }] })
}

// ---- Choosing and remembering ------------------------------------------------

test('Settings lists every theme and applies a choice at once, without a reload', async ({ page }) => {
  await page.goto('/settings')
  const html = page.locator('html')
  await expect(picker(page).getByRole('radio')).toHaveCount(THEMES.length)
  await expect(picker(page).getByRole('radio', { name: /^Mặc định/ })).toBeChecked()
  await expect(html).toHaveAttribute('data-theme', 'default')
  // Showing the default stores nothing; only a choice does.
  expect(await savedTheme(page)).toBeNull()

  await page.evaluate(() => Object.assign(window, { notReloaded: true, heading: document.querySelector('h1') }))
  const look = () => page.evaluate(() => `${getComputedStyle(document.body).backgroundColor} ${getComputedStyle(document.body).fontFamily}`)
  const looks = new Set<string>()

  // Default -> Terminal -> Minimal -> Glass -> Soft -> Default.
  for (const { id, name } of [...THEMES.slice(1), THEMES[0]]) {
    await chooseTheme(page, name)
    await expect(html).toHaveAttribute('data-theme', id)
    await expect(picker(page).getByRole('radio', { name: new RegExp(`^${name}`) })).toBeChecked()
    await expect(picker(page).getByRole('radio', { checked: true })).toHaveCount(1)
    expect(await savedTheme(page)).toBe(id)
    looks.add(await look())
  }
  expect(looks.size, 'each theme changes the page background or type').toBe(THEMES.length)

  // The same page, not a new one: nothing was reloaded or remounted.
  await expect(page).toHaveURL(/\/settings$/)
  expect(await page.evaluate(() => (window as { notReloaded?: boolean }).notReloaded)).toBe(true)
  expect(await page.evaluate(() => document.querySelector('h1') === (window as { heading?: Element }).heading)).toBe(true)

  // The picker is a radio group: arrow keys move the choice.
  await picker(page).getByRole('radio', { name: /^Mặc định/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(html).toHaveAttribute('data-theme', 'terminal')
  await expect(picker(page).getByRole('radio', { name: /^Terminal/ })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(html).toHaveAttribute('data-theme', 'minimal')
  await page.keyboard.press('ArrowLeft')
  await expect(html).toHaveAttribute('data-theme', 'terminal')
})

test('a chosen theme survives a reload and a new tab, and is applied before the app starts', async ({ page, context }) => {
  await page.goto('/settings')
  await chooseTheme(page, 'Kính mờ')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'glass')

  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'glass')
  await expect(picker(page).getByRole('radio', { name: /^Kính mờ/ })).toBeChecked()

  const second = await context.newPage()
  watchConsole(second)
  await second.goto('/')
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'glass')
  await expect(second.getByRole('heading', { level: 1 })).toBeVisible()

  // With the app's script held back, the page is already in the saved theme: no flash of the default.
  const third = await context.newPage()
  await third.route('**/src/main.tsx', (route) => route.abort())
  await third.goto('/')
  await expect(third.locator('html')).toHaveAttribute('data-theme', 'glass')
})

test('an unknown saved theme shows the default and is left alone', async ({ browser, baseURL }) => {
  const { context, page } = await openWith(browser, baseURL, { uiTheme: 'neon' })
  await page.goto('/settings')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'default')
  await expect(picker(page).getByRole('radio', { name: /^Mặc định/ })).toBeChecked()
  expect(await savedTheme(page)).toBe('neon')
  await chooseTheme(page, 'Nhẹ nhàng')
  expect(await savedTheme(page)).toBe('soft')
  await context.close()
})

test('themes work for the session when storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    Storage.prototype.getItem = blocked
    Storage.prototype.setItem = blocked
  })
  await page.goto('/settings')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'default')
  await chooseTheme(page, 'Terminal')
  await expect(html).toHaveAttribute('data-theme', 'terminal')
  // Moving to another page keeps it; only a reload would lose it.
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tổng quan')
  await expect(html).toHaveAttribute('data-theme', 'terminal')
})

test('the colour mode and the theme are chosen separately', async ({ page }) => {
  await page.goto('/settings')
  const html = page.locator('html')
  const mode = page.getByRole('group', { name: 'Chế độ màu' })
  await mode.locator('label', { hasText: 'Sáng' }).click()
  await chooseTheme(page, 'Nhẹ nhàng')
  await expect(html).not.toHaveClass(/dark/)
  const lightBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)

  // The header button changes the mode and leaves the theme.
  await page.getByRole('button', { name: 'Chuyển sang giao diện tối' }).click()
  await expect(html).toHaveClass(/dark/)
  await expect(html).toHaveAttribute('data-theme', 'soft')
  await expect(mode.getByRole('radio', { name: 'Tối' })).toBeChecked()
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(lightBackground)

  // Changing the theme leaves the mode, for every theme, and both are remembered.
  for (const { id, name } of THEMES) {
    await chooseTheme(page, name)
    await expect(html).toHaveAttribute('data-theme', id)
    await expect(html).toHaveClass(/dark/)
  }
  await chooseTheme(page, 'Terminal')
  await page.reload()
  await expect(html).toHaveClass(/dark/)
  await expect(html).toHaveAttribute('data-theme', 'terminal')
})

test('theme effects are scoped to their theme and respect the reduce settings', async ({ page }) => {
  const card = () => page.getByRole('region', { name: 'Số dư' })
  const cardStyle = () =>
    card().evaluate((el) => ({ blur: getComputedStyle(el).backdropFilter, background: getComputedStyle(el).backgroundColor }))
  const title = (pseudo: string, property: 'content' | 'animationName') =>
    page.getByRole('heading', { level: 1 }).evaluate((el, [p, name]) => getComputedStyle(el, p)[name as 'content'], [pseudo, property])

  await page.goto('/')
  await expect(card()).toBeVisible()
  expect((await cardStyle()).blur).toBe('none')
  expect(await title('::before', 'content')).toBe('none')

  // Glass: blurred translucent cards, which turn solid when the user asks for less transparency.
  await page.evaluate(() => localStorage.setItem('uiTheme', 'glass'))
  await reduceTransparency(page, false)
  await page.reload()
  await expect(card()).toBeVisible()
  expect((await cardStyle()).blur).toContain('blur')
  expect((await cardStyle()).background).toMatch(/rgba\(/)
  await reduceTransparency(page, true)
  expect(await cardStyle()).toEqual({ blur: 'none', background: expect.stringMatching(/^rgb\(/) })

  // Terminal: a prompt and a blinking cursor around the page title, which stay out of its text
  // and stop blinking under reduced motion.
  await page.evaluate(() => localStorage.setItem('uiTheme', 'terminal'))
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tổng quan')
  expect(await title('::before', 'content')).toContain('$')
  expect(await title('::after', 'animationName')).toBe('blink')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await title('::after', 'animationName')).toBe('none')
})

// ---- Nothing but the look changes --------------------------------------------

for (const theme of NEW_THEMES) {
  test(`recording, budgets, categories and statistics work unchanged in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.addInitScript((id) => localStorage.setItem('uiTheme', id), theme)
    const html = page.locator('html')
    const income = page.getByRole('region', { name: 'Thu nhập' })
    const balance = page.getByRole('region', { name: 'Số dư' })
    const list = page.getByRole('main')
    const removeTransaction = async (note: string) => {
      await page.goto('/transactions')
      await page.getByRole('button', { name: `Xóa: ${note}` }).click()
      await page.getByRole('dialog', { name: 'Xóa giao dịch?' }).getByRole('button', { name: 'Xóa' }).click()
      await expect(list.getByText(note)).toBeHidden()
    }

    // The dashboard adds up the same numbers, and a new income moves them by exactly its amount.
    await page.goto('/')
    await expect(html).toHaveAttribute('data-theme', theme)
    await expect(income).toContainText('+ 15.000.000đ')
    await expect(page.getByRole('region', { name: 'Chi tiêu' })).toContainText('− 10.100.000đ')
    await expect(balance).toContainText('4.900.000đ')
    await addTransaction(page, { type: 'Khoản thu', amount: '1000000', category: 'Lương', note: `Thưởng ${theme}` })
    await expect(income).toContainText('+ 16.000.000đ')
    await expect(balance).toContainText('5.900.000đ')
    await expect(page).toHaveURL(/\/$/)

    // The form still says what is missing.
    await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
    const form = page.getByRole('dialog', { name: 'Thêm giao dịch' })
    await form.getByRole('button', { name: 'Lưu giao dịch' }).click()
    await expect(form.getByText('Nhập số tiền')).toBeVisible()
    await expect(form.getByText('Chọn một danh mục')).toBeVisible()
    await page.keyboard.press('Escape')

    // Search, edit and delete a transaction.
    await page.goto('/transactions')
    await page.getByRole('searchbox').fill(`thuong ${theme}`)
    await expect(list.getByText(`Thưởng ${theme}`)).toBeVisible()
    await expect(list.getByText('Tiền nhà')).toBeHidden()
    await page.getByRole('button', { name: `Sửa: Thưởng ${theme}` }).click()
    const edit = page.getByRole('dialog', { name: 'Sửa giao dịch' })
    await expect(edit.getByLabel('Số tiền')).toHaveValue('1.000.000')
    await edit.getByLabel('Số tiền').fill('2000000')
    await edit.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(list.getByText('+ 2.000.000đ')).toBeVisible()
    await removeTransaction(`Thưởng ${theme}`)

    // A budget counts new spending and the warning reaches the bell.
    await page.goto('/budgets')
    const budget = page.getByRole('listitem').filter({ hasText: 'Mua sắm' })
    await expect(budget).toContainText('1.600.000 / 1.500.000đ')
    await expect(budget).toContainText('Vượt ngân sách 100.000đ')
    await addTransaction(page, { amount: '100000', category: 'Mua sắm', note: `Thử ${theme}` })
    await expect(budget).toContainText('1.700.000 / 1.500.000đ')
    await expect(budget).toContainText('113,3%')
    await expect(budget).toContainText('Vượt ngân sách 200.000đ')
    await page.getByRole('button', { name: /Thông báo, \d+ mục chưa xử lý/ }).click()
    await expect(page.getByText('Bạn đã vượt ngân sách Mua sắm 200.000đ.')).toBeVisible()
    await page.keyboard.press('Escape')
    await removeTransaction(`Thử ${theme}`)

    // Create and delete a category.
    await page.goto('/categories')
    await page.getByRole('button', { name: 'Thêm danh mục' }).click()
    const category = page.getByRole('dialog', { name: 'Thêm danh mục chi tiêu' })
    await category.getByLabel('Tên danh mục').fill(`Mục ${theme}`)
    await category.getByRole('button', { name: 'Tạo danh mục' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: `Mục ${theme}` })).toBeVisible()
    await page.getByRole('button', { name: `Xóa danh mục Mục ${theme}` }).click()
    await page.getByRole('dialog', { name: 'Xóa danh mục?' }).getByRole('button', { name: 'Xóa' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: `Mục ${theme}` })).toBeHidden()

    // Statistics show the same shares, and the chart is drawn in the theme's colours.
    await page.goto('/statistics')
    await expect(page.getByRole('listitem').filter({ hasText: 'Nhà ở' })).toContainText('84,2%')
    const bar = page.locator('.recharts-bar-rectangle path').first()
    await expect(bar).toBeVisible()
    const colours = await bar.evaluate((el) => {
      const probe = document.body.appendChild(document.createElement('i'))
      const resolve = (token: string) => {
        probe.style.color = `var(--${token})`
        return getComputedStyle(probe).color
      }
      const tokens = [resolve('income'), resolve('expense')]
      probe.remove()
      return { fill: getComputedStyle(el).fill, tokens }
    })
    expect(colours.tokens).toContain(colours.fill)

    // Still the same theme, and the numbers are back where they started.
    await page.goto('/')
    await expect(html).toHaveAttribute('data-theme', theme)
    expect(await savedTheme(page)).toBe(theme)
    await expect(income).toContainText('+ 15.000.000đ')
    await expect(balance).toContainText('4.900.000đ')
  })
}

// ---- Layout in every theme ---------------------------------------------------

const PAGES = ['/', '/transactions', '/statistics', '/budgets', '/categories', '/reminders', '/settings', '/missing']
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]

for (const theme of NEW_THEMES) {
  for (const language of ['vi', 'en'] as const) {
    test(`layout holds at every size in the ${theme} theme in ${language}`, async ({ browser, baseURL }) => {
      test.setTimeout(300_000) // 7 sizes x 8 pages
      const { context, page } = await openWith(browser, baseURL, { uiTheme: theme, language })
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport)
        for (const path of PAGES) {
          await page.goto(path)
          await settle(page)
          expect(await layoutProblems(page), `${theme} ${language} ${path} at ${viewport.width}x${viewport.height}`).toEqual([])
        }
      }
      await context.close()
    })
  }

  test(`dialogs, menus and fixed bars fit on a phone and a desktop in the ${theme} theme`, async ({ browser, baseURL }) => {
    const { context, page } = await openWith(browser, baseURL, { uiTheme: theme })

    for (const viewport of [VIEWPORTS[0], VIEWPORTS[4]]) {
      const phone = viewport.width < 768
      const where = `${theme} at ${viewport.width}x${viewport.height}`
      await page.setViewportSize(viewport)

      /** Checks the open dialog or menu, including that it stays inside the screen, then closes it. */
      const check = async (name: string, selector = 'dialog[open]') => {
        // Wait out the slide-in before measuring.
        await page.waitForTimeout(350)
        expect(await layoutProblems(page), `${name}, ${where}`).toEqual([])
        const box = (await page.locator(selector).boundingBox())!
        expect(box.x, `${name} left edge, ${where}`).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, `${name} right edge, ${where}`).toBeLessThanOrEqual(viewport.width)
        expect(box.y, `${name} top edge, ${where}`).toBeGreaterThanOrEqual(0)
        expect(box.y + box.height, `${name} bottom edge, ${where}`).toBeLessThanOrEqual(viewport.height)
        await page.keyboard.press('Escape')
      }

      await page.goto('/transactions')
      await settle(page)
      await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
      const form = page.getByRole('dialog')
      // Submit empty, so the validation messages are part of what has to fit.
      await form.locator('button[type=submit]').click()
      await expect(form.getByRole('alert').first()).toBeVisible()
      await check('transaction form')

      if (phone) {
        await page.getByRole('button', { name: /^Bộ lọc/ }).click()
        await check('filter sheet')
        await page.getByRole('navigation').getByRole('button', { name: 'Thêm', exact: true }).click()
        await check('more sheet')

        // Scrolled to the end, the last row is above the bottom bar and the add button, not under them.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        const lastRow = (await page.getByRole('main').getByRole('listitem').last().boundingBox())!
        const bar = (await page.getByRole('navigation', { name: 'Điều hướng chính' }).boundingBox())!
        expect(lastRow.y + lastRow.height, `last row clears the bottom bar, ${where}`).toBeLessThanOrEqual(bar.y)
      }

      await page.getByRole('button', { name: /^Thông báo/ }).click()
      await check('notification list', 'section[aria-label="Thông báo"]')
      await page.getByRole('banner').getByRole('button', { name: 'Ngôn ngữ' }).click()
      await check('language menu', '[role=menu]')

      await page.goto('/budgets')
      await page.getByRole('button', { name: 'Thêm ngân sách' }).first().click()
      await check('budget form')
      await page.goto('/categories')
      await page.getByRole('button', { name: 'Thêm danh mục' }).click()
      await check('category form')
    }
    await context.close()
  })
}

// ---- Pictures to look at -----------------------------------------------------

// Not compared against stored images: the pages show today's dates, so they change every day.
// They land in test-results/themes/ for a person to review after a styling change.
test('screenshots of every theme in both colour modes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const shots = [
    { name: 'dashboard-desktop', path: '/', viewport: { width: 1440, height: 900 } },
    { name: 'statistics-phone', path: '/statistics', viewport: { width: 390, height: 844 } },
    { name: 'settings-tablet', path: '/settings', viewport: { width: 768, height: 1024 } },
    { name: 'transactions-phone', path: '/transactions', viewport: { width: 430, height: 932 } },
  ]
  for (const { id } of THEMES) {
    for (const mode of ['light', 'dark']) {
      const { context, page } = await openWith(browser, baseURL, { uiTheme: id, theme: mode })
      await reduceTransparency(page, false)
      for (const { name, path, viewport } of shots) {
        await page.setViewportSize(viewport)
        await page.goto(path)
        await settle(page)
        await page.screenshot({ path: `test-results/themes/${id}-${mode}-${name}.png`, fullPage: true })
      }
      // A dialog over the page, with validation messages showing.
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto('/budgets')
      await settle(page)
      await page.getByRole('button', { name: 'Thêm giao dịch', exact: true }).first().click()
      await page.getByRole('dialog').locator('button[type=submit]').click()
      await page.waitForTimeout(350)
      await page.screenshot({ path: `test-results/themes/${id}-${mode}-dialog-desktop.png` })
      await context.close()
    }
  }
})
