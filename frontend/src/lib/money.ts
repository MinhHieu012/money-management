import type { TransactionType } from '../api/types'
import i18n, { intlLocale } from '../i18n'

// The API sends amounts as integers in VND and does all the arithmetic.
// This file only turns those integers into text and back. Digit grouping follows
// the interface language; the currency stays VND.

const formatters = new Map<string, Intl.NumberFormat>()

function numberFormat(maximumFractionDigits?: number): Intl.NumberFormat {
  const key = `${intlLocale()}:${maximumFractionDigits}`
  let format = formatters.get(key)
  if (!format) formatters.set(key, (format = new Intl.NumberFormat(intlLocale(), { maximumFractionDigits })))
  return format
}

/** Largest amount the API accepts. */
export const MAX_AMOUNT = 999_999_999_999

export function formatNumber(amount: number): string {
  return numberFormat().format(amount)
}

/** 1500000 -> "1.500.000đ" (vi), "1,500,000đ" (en) */
export function formatMoney(amount: number): string {
  return `${formatNumber(amount)}đ`
}

/** "+ 15.000.000đ" for income, "− 50.000đ" for expense: the sign carries the meaning, not the colour. */
export function formatSigned(type: TransactionType, amount: number): string {
  return `${type === 'INCOME' ? '+' : '−'} ${formatMoney(amount)}`
}

/** "+ 15.000.000đ" or "− 50.000đ" for a difference that can go either way, such as a month's balance. */
export function formatSignedBalance(balance: number): string {
  return formatSigned(balance < 0 ? 'EXPENSE' : 'INCOME', Math.abs(balance))
}

/** 106.7 -> "106,7%" (vi), "106.7%" (en) */
export function formatPercent(percent: number, places = 1): string {
  return `${numberFormat(places).format(percent)}%`
}

/** Short form for chart axes: 8500000 -> "8,5tr" (vi), "8.5M" (en) */
export function formatCompact(amount: number): string {
  const abs = Math.abs(amount)
  const short = (value: number) => numberFormat(1).format(Math.round(value * 10) / 10)
  if (abs >= 1e9) return i18n.t('money.billion', { value: short(amount / 1e9) })
  if (abs >= 1e6) return i18n.t('money.million', { value: short(amount / 1e6) })
  if (abs >= 1e3) return i18n.t('money.thousand', { value: short(amount / 1e3) })
  return formatNumber(amount)
}

/** Reads what the user typed ("1.500.000", "1500000đ") as an integer, or undefined when empty. */
export function parseMoneyInput(text: string): number | undefined {
  const digits = text.replace(/\D/g, '')
  return digits ? Number(digits) : undefined
}

/** Fund units, up to four decimals: 100.2567 -> "100,2567" (vi) */
export function formatUnits(units: number): string {
  return numberFormat(4).format(units)
}

/** A fund's price per unit, up to two decimals: 22345.67 -> "22.345,67đ" (vi) */
export function formatNav(nav: number): string {
  return `${numberFormat(2).format(nav)}đ`
}

/**
 * Reads a typed decimal ("100,25" or "100.25") with at most `places` decimals.
 * Undefined when empty, NaN when it is not such a number. Thousands separators are not read:
 * "22.345" is 22.345, not 22345.
 */
export function parseDecimalInput(text: string, places: number): number | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(trimmed)
  if (!match || (match[2] ?? '').length > places) return NaN
  return Number(`${match[1]}.${match[2] || '0'}`)
}
