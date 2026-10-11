// Dates travel as "YYYY-MM-DD" strings and months as "YYYY-MM", exactly as the API
// stores them. These helpers pick which range to ask for and how to show it.

import i18n from '../i18n'

const pad = (n: number) => String(n).padStart(2, '0')
const DAY_MS = 86_400_000

export interface DateRange {
  from: string
  to: string
}

export function today(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function nowTime(now = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
}

export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + count, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

export function monthRange(month: string): DateRange {
  const [y, m] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${pad(lastDay)}` }
}

export const RANGE_PRESETS = ['7d', '30d', 'month', '3m', '6m', '1y'] as const

export type RangePreset = (typeof RANGE_PRESETS)[number]

/** Day presets end today; month presets cover whole calendar months up to the current one. */
export function presetRange(preset: RangePreset, now = today()): DateRange {
  const month = monthOf(now)
  const months = (count: number) => ({
    from: monthRange(addMonths(month, -(count - 1))).from,
    to: monthRange(month).to,
  })
  switch (preset) {
    case '7d':
      return { from: addDays(now, -6), to: now }
    case '30d':
      return { from: addDays(now, -29), to: now }
    case 'month':
      return months(1)
    case '3m':
      return months(3)
    case '6m':
      return months(6)
    case '1y':
      return months(12)
  }
}

// Display. The patterns live in the translation files (`date.*`), so each language
// reads naturally: "08/10/2026" and "Tháng 10/2026" in Vietnamese, "Oct 8, 2026" and
// "October 2026" in English. Dates are parsed and printed in UTC, so the day never shifts.

/** What a pattern can use: the date itself for `datetime(...)`, and its parts for a hand-written pattern. */
function dateValues(date: string) {
  const [yyyy, mm, dd] = date.split('-')
  return { date: new Date(`${date}T00:00:00Z`), dd, mm, m: Number(mm), yyyy }
}

/** "2026-10-08" -> "08/10/2026" */
export function formatDate(date: string): string {
  return i18n.t('date.full', dateValues(date))
}

/** "2026-10-08" -> "08/10" */
export function formatDayShort(date: string): string {
  return i18n.t('date.short', dateValues(date))
}

/** Heading for a day in a list: "Hôm nay, 08/10/2026", "Hôm qua, …", "Thứ Ba, …" */
export function formatDayHeading(date: string, now = today()): string {
  const label =
    date === now
      ? i18n.t('date.today')
      : date === addDays(now, -1)
        ? i18n.t('date.yesterday')
        : i18n.t('date.weekday', dateValues(date))
  return i18n.t('date.dayHeading', { label, date: formatDate(date) })
}

const monthValues = (month: string) => dateValues(`${month}-01`)

/** "2026-10" -> "Tháng 10/2026" */
export function formatMonth(month: string): string {
  return i18n.t('date.month', monthValues(month))
}

/** The month as it reads inside a sentence: "2026-10" -> "tháng 10/2026" */
export function formatMonthInline(month: string): string {
  return i18n.t('date.monthInline', monthValues(month))
}

/** "2026-10" -> "T10" */
export function formatMonthShort(month: string): string {
  return i18n.t('date.monthShort', monthValues(month))
}

/** A moment in time (an ISO timestamp, not a calendar date) in the timezone and language of the viewer. */
export function formatDateTime(timestamp: string): string {
  return new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))
}

/** The local moment a calendar date (and time) stands for, for native pickers; `today(d)` / `nowTime(d)` turn it back. */
export function toLocalDate(date: string, time = '00:00'): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm)
}
