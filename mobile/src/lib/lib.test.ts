import { SchedulableTriggerInputTypes } from 'expo-notifications'
import type { Reminder } from '../api/types'
import i18n, { detectLanguage } from '../i18n'
import { BANK_APPS } from './bankApps'
import { accessEnabled, BANK_NOTIFICATIONS_SUPPORTED, capturedBetween, dayBounds, toInput } from './bankNotifications'
import { addMonths, formatDate, formatDayHeading, formatMonth, monthRange, nowTime, presetRange, today, toLocalDate } from './date'
import { BACKUP_FILE, EXCEL_FILE, fileProblem } from './files'
import { formatCompact, formatMoney, formatPercent, formatSigned, formatUnits, parseDecimalInput, parseMoneyInput } from './money'
import { reminderTrigger } from './notifications'
import { plain } from './text'
import { isThemeId, THEMES } from './theme'

afterEach(() => i18n.changeLanguage('en'))

describe('money', () => {
  it('groups digits by the interface language and keeps the currency', async () => {
    expect(formatMoney(1500000)).toBe('1,500,000đ')
    expect(formatSigned('EXPENSE', 50000)).toBe('− 50,000đ')
    expect(formatSigned('INCOME', 50000)).toBe('+ 50,000đ')
    expect(formatPercent(106.7)).toBe('106.7%')
    expect(formatCompact(8500000)).toBe('8.5M')
    await i18n.changeLanguage('vi')
    expect(formatMoney(1500000)).toBe('1.500.000đ')
    expect(formatCompact(8500000)).toBe('8,5tr')
  })

  it('reads typed text as an integer, whatever the grouping', () => {
    expect(parseMoneyInput('1.500.000')).toBe(1500000)
    expect(parseMoneyInput('1,500,000đ')).toBe(1500000)
    expect(parseMoneyInput('  ')).toBeUndefined()
    expect(parseMoneyInput('abc')).toBeUndefined()
  })

  it('reads a decimal with a comma or a dot, up to the places allowed', () => {
    expect(parseDecimalInput('100,25', 4)).toBe(100.25)
    expect(parseDecimalInput(' 100.25 ', 4)).toBe(100.25)
    expect(parseDecimalInput('100', 4)).toBe(100)
    expect(parseDecimalInput('', 4)).toBeUndefined()
    expect(parseDecimalInput('100,', 4)).toBe(100)
    expect(parseDecimalInput('1,23456', 4)).toBeNaN()
    expect(parseDecimalInput('1.000,5', 4)).toBeNaN()
    expect(parseDecimalInput('abc', 2)).toBeNaN()
    expect(formatUnits(100.2525)).toBe('100.2525')
  })
})

describe('dates', () => {
  it('keeps calendar strings stable through the picker round trip', () => {
    const picked = toLocalDate('2026-03-01', '07:05')
    expect(today(picked)).toBe('2026-03-01')
    expect(nowTime(picked)).toBe('07:05')
  })

  it('computes month ranges, including leap years and year ends', () => {
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(presetRange('3m', '2026-10-11')).toEqual({ from: '2026-08-01', to: '2026-10-31' })
    expect(presetRange('7d', '2026-10-03')).toEqual({ from: '2026-09-27', to: '2026-10-03' })
  })

  it('formats in each language without shifting the day', async () => {
    expect(formatDate('2026-10-08')).toBe('Oct 8, 2026')
    expect(formatDayHeading('2026-10-08', '2026-10-08')).toBe('Today, Oct 8, 2026')
    await i18n.changeLanguage('vi')
    expect(formatDate('2026-10-08')).toBe('08/10/2026')
    expect(formatMonth('2026-10')).toBe('Tháng 10/2026')
    expect(formatDayHeading('2026-10-07', '2026-10-08')).toBe('Hôm qua, 07/10/2026')
  })
})

describe('language', () => {
  it('prefers the saved choice, then the device, then English', () => {
    expect(detectLanguage('vi', ['en-US'])).toBe('vi')
    expect(detectLanguage(undefined, ['fr-FR', 'vi-VN'])).toBe('vi')
    expect(detectLanguage('xx', ['de-DE'])).toBe('en')
  })

  it('picks the plural form in both languages', async () => {
    expect(i18n.t('transactions.count', { count: 1 })).toBe('1 transaction')
    expect(i18n.t('transactions.count', { count: 2 })).toBe('2 transactions')
    await i18n.changeLanguage('vi')
    expect(i18n.t('transactions.count', { count: 1 })).toBe('1 giao dịch')
  })

  it('drops the web markup from shared sentences', () => {
    expect(plain(i18n.t('categories.deleteMessage', { name: 'Food' }))).toBe('You are about to delete the category Food.')
  })
})

describe('files', () => {
  it('explains why a picked file cannot be sent', () => {
    expect(fileProblem({ name: 'data.XLSX', size: 10 }, EXCEL_FILE, i18n.t)).toBeNull()
    expect(fileProblem({ name: 'data.csv', size: 10 }, EXCEL_FILE, i18n.t)).toBe('Choose a .xlsx file')
    expect(fileProblem({ name: 'backup.json', size: 0 }, BACKUP_FILE, i18n.t)).toBe('The file is empty')
    expect(fileProblem({ name: 'backup.json', size: 21 * 1024 * 1024 }, BACKUP_FILE, i18n.t)).toBe('The file is larger than 20 MB')
  })
})

describe('reminder notifications', () => {
  const reminder: Reminder = { id: 1, type: 'DAILY', title: 'Record', time: '21:30', amount: null, dayOfMonth: null, category: null, enabled: true }

  it('schedules a daily reminder at its time and a recurring payment on its day', () => {
    expect(reminderTrigger(reminder)).toMatchObject({ type: SchedulableTriggerInputTypes.DAILY, hour: 21, minute: 30 })
    expect(reminderTrigger({ ...reminder, type: 'RECURRING_PAYMENT', time: null, amount: 200000, dayOfMonth: 5 })).toMatchObject({
      type: SchedulableTriggerInputTypes.MONTHLY,
      day: 5,
      hour: 9,
    })
  })

  it('schedules nothing for a reminder that is switched off', () => {
    expect(reminderTrigger({ ...reminder, enabled: false })).toBeNull()
  })
})

describe('bank notifications', () => {
  it('is switched off where there is no native inbox, without calling one', async () => {
    // Jest runs as iOS, where the module does not exist.
    expect(BANK_NOTIFICATIONS_SUPPORTED).toBe(false)
    expect(accessEnabled()).toBe(false)
    expect(await capturedBetween('2026-10-01', '2026-10-12')).toEqual([])
  })

  it('reads a range of days as the first moment of the first to the last of the last, on the device clock', () => {
    const [from, to] = dayBounds('2026-10-01', '2026-10-12')
    expect(new Date(from)).toEqual(new Date(2026, 9, 1, 0, 0, 0, 0))
    expect(new Date(to)).toEqual(new Date(2026, 9, 12, 23, 59, 59, 999))
  })

  it('hands a captured notification to the API with its arrival as a local date and time', () => {
    const postedAt = new Date(2026, 9, 12, 14, 5, 30).getTime()
    expect(toInput({ id: 7, app: 'com.VCB', title: 'VCB', text: '-50,000VND', postedAt })).toEqual({
      id: 7,
      app: 'com.VCB',
      title: 'VCB',
      text: '-50,000VND',
      date: '2026-10-12',
      time: '14:05',
    })
    // Longer than the API takes: cut, so one notification cannot refuse the whole range.
    const long = toInput({ id: 8, app: 'com.VCB', title: 'x'.repeat(1024), text: 'y'.repeat(6000), postedAt })
    expect([long.title.length, long.text.length]).toEqual([1000, 5000])
  })
})

describe('themes', () => {
  it('knows the same five themes as the web app', () => {
    expect(Object.keys(THEMES)).toEqual(['default', 'terminal', 'minimal', 'glass', 'soft'])
    expect(isThemeId('glass')).toBe(true)
    expect(isThemeId('neon')).toBe(false)
  })
})

describe('bank apps', () => {
  it('lists each app once, each with a link that opens the app itself', () => {
    expect(new Set(BANK_APPS.map((app) => app.id)).size).toBe(BANK_APPS.length)
    for (const app of BANK_APPS) {
      // A custom scheme, never a web page: nothing about the payment leaves the phone.
      expect(app.url).toMatch(/^[A-Za-z][A-Za-z0-9.+-]*:\/\//)
      expect(app.url).not.toMatch(/^https?:/)
    }
  })
})
