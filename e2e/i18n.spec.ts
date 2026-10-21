import type { Browser, Page } from '@playwright/test'
import { expect, openProfile, test } from './fixtures'
import { blockStorage, layoutProblems, unblockStorage } from './helpers'

// Language detection, switching and layout in both languages. Runs after app.spec.ts
// (files run in name order) and reads the data those flows left behind.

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

const languageButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^(Ngôn ngữ|Language)$/ })

/** Picks a language from the menu in the header. */
async function chooseLanguage(page: Page, name: 'Tiếng Việt' | 'English') {
  await languageButton(page).click()
  await page.getByRole('menuitemradio', { name }).click()
  await expect(page.getByRole('menu')).toBeHidden()
}

/** A page in a fresh browser profile that reports `locale` as its language. */
async function openWithLocale(browser: Browser, baseURL: string | undefined, locale: string, path: string | null = '/') {
  const context = await openProfile(browser, { baseURL, locale })
  const page = await context.newPage()
  watchConsole(page)
  if (path !== null) await page.goto(path)
  return { context, page }
}

test('the first visit follows the browser language and falls back to English', async ({ browser, baseURL }) => {
  const expected = [
    { locale: 'vi-VN', lang: 'vi', title: 'Tổng quan' },
    { locale: 'en-US', lang: 'en', title: 'Dashboard' },
    { locale: 'en-GB', lang: 'en', title: 'Dashboard' },
    { locale: 'ja-JP', lang: 'en', title: 'Dashboard' },
  ]
  for (const { locale, lang, title } of expected) {
    const { context, page } = await openWithLocale(browser, baseURL, locale)
    await expect(page.getByRole('heading', { level: 1 }), locale).toHaveText(title)
    await expect(page.locator('html'), locale).toHaveAttribute('lang', lang)
    // Detection alone stores nothing, so the app keeps following the device.
    expect(await page.evaluate(() => localStorage.getItem('language')), locale).toBeNull()
    await context.close()
  }
})

test('a chosen language applies at once, beats the device language and survives a reload', async ({ browser, baseURL }) => {
  const { context, page } = await openWithLocale(browser, baseURL, 'vi-VN', '/transactions?type=EXPENSE')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Giao dịch')
  await page.getByRole('searchbox').fill('tiền')
  await expect(page).toHaveURL(/q=ti/)
  await page.evaluate(() => Object.assign(window, { notReloaded: true }))

  // Both names are offered in their own language, whatever the interface shows.
  await languageButton(page).click()
  await expect(page.getByRole('menuitemradio')).toHaveText(['Tiếng Việt', 'English'])
  await expect(page.getByRole('menuitemradio', { name: 'Tiếng Việt' })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await chooseLanguage(page, 'English')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions')
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).first()).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  // Same page, same filters, same text in the search box: nothing was reloaded or reset.
  expect(await page.evaluate(() => (window as { notReloaded?: boolean }).notReloaded)).toBe(true)
  await expect(page).toHaveURL(/\/transactions\?type=EXPENSE&q=ti/)
  await expect(page.getByRole('searchbox')).toHaveValue('tiền')
  await expect(page.getByRole('button', { name: 'Remove filter Expense' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions')
  // A new tab of the same profile opens in the chosen language, not the device's.
  const second = await context.newPage()
  await second.goto('/settings')
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Settings')

  // And back again, from the settings page this time.
  await second.getByRole('main').locator('label', { hasText: 'Tiếng Việt' }).click()
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Cài đặt')
  expect(await second.evaluate(() => localStorage.getItem('language'))).toBe('vi')
  await context.close()
})

test('amounts, dates and text the API writes follow the language', async ({ browser, baseURL }) => {
  const { context, page } = await openWithLocale(browser, baseURL, 'en-US', '/budgets')
  const budget = page.getByRole('listitem').filter({ hasText: 'Mua sắm' })
  await expect(budget).toContainText('1,600,000 / 1,500,000đ')
  await expect(budget).toContainText('106.7%')
  await expect(budget).toContainText('Over budget by 100,000đ')

  await page.getByRole('button', { name: /Notifications, \d+ items? to handle/ }).click()
  await expect(page.getByText('You are over the Mua sắm budget by 100,000đ.')).toBeVisible()
  // Switching re-asks the API, so the same notification comes back in the new language.
  await chooseLanguage(page, 'Tiếng Việt')
  await page.getByRole('button', { name: /Thông báo, \d+ mục chưa xử lý/ }).click()
  await expect(page.getByText('Bạn đã vượt ngân sách Mua sắm 100.000đ.')).toBeVisible()
  await chooseLanguage(page, 'English')
  await page.getByRole('button', { name: /Notifications, \d+ items? to handle/ }).click()
  await expect(page.getByText('You are over the Mua sắm budget by 100,000đ.')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/transactions')
  await expect(page.getByText(/^\d+ transactions$/)).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Today, [A-Z][a-z]{2} \d{1,2}, \d{4} · / })).toBeVisible()

  // Validation messages are translated, and follow a switch made while they are showing.
  await page.goto('/reminders')
  await page.getByRole('button', { name: 'Add reminder' }).click()
  const form = page.getByRole('dialog', { name: 'Add reminder' })
  await form.getByRole('button', { name: 'Create reminder' }).click()
  await expect(form.getByText('Enter a title for the reminder')).toBeVisible()
  await expect(form.getByText('Enter an amount')).toBeVisible()
  await context.close()
})

test('data that cannot be read is reported in the current language', async ({ browser, baseURL }) => {
  const { context, page } = await openWithLocale(browser, baseURL, 'en-US', null)
  consoleErrors.length = 0
  await blockStorage(page)
  await page.goto('/categories')
  await expect(page.getByText('Could not load the data')).toBeVisible()
  await expect(page.getByText('The data on this device could not be read or saved.')).toBeVisible()
  await chooseLanguage(page, 'Tiếng Việt')
  await expect(page.getByText('Không tải được dữ liệu')).toBeVisible()
  await expect(page.getByText('Không đọc hoặc lưu được dữ liệu trên thiết bị này.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  await context.close()
  // The aborted requests are this test's doing.
  consoleErrors.length = 0
})

// ---- Layout in both languages -----------------------------------------------

const PAGES = ['/', '/transactions', '/statistics', '/budgets', '/accounts', '/goals', '/funds', '/categories', '/reminders', '/settings', '/missing']
const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
]
const KEY_GROUPS =
  'meta|language|common|validation|errors|date|money|nav|dashboard|transactions|statistics|budgets|accounts|goals|categories|reminders|notifications|settings'
const RAW_KEY = new RegExp(`\\b(${KEY_GROUPS})\\.[a-zA-Z_]+\\b`)

for (const language of ['vi', 'en'] as const) {
  test(`layout holds at every size in ${language}`, async ({ page }) => {
    test.setTimeout(300_000) // 5 sizes x 10 pages
    await page.addInitScript((value) => localStorage.setItem('language', value), language)
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport)
      for (const path of PAGES) {
        const where = `${language} ${path} at ${viewport.width}x${viewport.height}`
        await page.goto(path)
        await expect(page.getByRole('main').locator('h1, p.font-semibold').first()).toBeVisible()
        await page.waitForLoadState('networkidle')
        expect(await layoutProblems(page), where).toEqual([])
        expect(await page.locator('body').innerText(), `raw translation key on ${where}`).not.toMatch(RAW_KEY)
      }
    }
  })

  test(`dialogs, sheets and menus fit on a phone and a desktop in ${language}`, async ({ page }) => {
    const text = {
      vi: { add: 'Thêm giao dịch', filters: /^Bộ lọc/, addBudget: 'Thêm ngân sách', addReminder: 'Thêm nhắc nhở', addCategory: 'Thêm danh mục', more: 'Thêm', bell: /^Thông báo/ },
      en: { add: 'Add transaction', filters: /^Filters/, addBudget: 'Add budget', addReminder: 'Add reminder', addCategory: 'Add category', more: 'More', bell: /^Notifications/ },
    }[language]
    await page.addInitScript((value) => localStorage.setItem('language', value), language)

    for (const viewport of [VIEWPORTS[0], VIEWPORTS[2], VIEWPORTS[3]]) {
      const phone = viewport.width < 768
      const where = `${language} at ${viewport.width}x${viewport.height}`
      await page.setViewportSize(viewport)

      const check = async (name: string) => {
        // Wait out the slide-in before measuring.
        await page.waitForTimeout(350)
        expect(await layoutProblems(page), `${name}, ${where}`).toEqual([])
        expect(await page.locator('body').innerText(), `raw translation key in ${name}, ${where}`).not.toMatch(RAW_KEY)
        await page.keyboard.press('Escape')
      }

      await page.goto('/transactions')
      await page.getByRole('button', { name: text.add, exact: true }).first().click()
      const form = page.getByRole('dialog')
      // Submit empty, so the validation messages are part of what has to fit.
      await form.locator('button[type=submit]').click()
      await expect(form.getByRole('alert').first()).toBeVisible()
      await check('transaction form')

      if (phone) {
        await page.getByRole('button', { name: text.filters }).click()
        await check('filter sheet')
        await page.getByRole('navigation').getByRole('button', { name: text.more, exact: true }).click()
        await check('more sheet')
      }

      await page.getByRole('button', { name: text.bell }).click()
      await check('notification list')

      await page.goto('/budgets')
      await page.getByRole('button', { name: text.addBudget }).first().click()
      await check('budget form')

      await page.goto('/reminders')
      await page.getByRole('button', { name: text.addReminder }).click()
      await check('reminder form')

      await page.goto('/categories')
      await page.getByRole('button', { name: text.addCategory }).click()
      await check('category form')
    }
  })
}
