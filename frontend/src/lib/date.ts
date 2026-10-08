// Dates travel as "YYYY-MM-DD" strings and months as "YYYY-MM", exactly as the API
// stores them. These helpers pick which range to ask for and how to show it.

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

export const RANGE_PRESETS = [
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'month', label: 'Tháng này' },
  { id: '3m', label: '3 tháng' },
  { id: '6m', label: '6 tháng' },
  { id: '1y', label: '1 năm' },
] as const

export type RangePreset = (typeof RANGE_PRESETS)[number]['id']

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

/** "2026-10-08" -> "08/10/2026" */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y}`
}

/** "2026-10-08" -> "08/10" */
export function formatDayShort(date: string): string {
  const [, m, d] = date.split('-')
  return `${d}/${m}`
}

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

/** Heading for a day in a list: "Hôm nay, 08/10/2026", "Hôm qua, …", "Thứ Ba, …" */
export function formatDayHeading(date: string, now = today()): string {
  const day =
    date === now
      ? 'Hôm nay'
      : date === addDays(now, -1)
        ? 'Hôm qua'
        : WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]
  return `${day}, ${formatDate(date)}`
}

/** "2026-10" -> "Tháng 10/2026" */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-')
  return `Tháng ${Number(m)}/${y}`
}

/** "2026-10" -> "T10" */
export function formatMonthShort(month: string): string {
  return `T${Number(month.split('-')[1])}`
}
