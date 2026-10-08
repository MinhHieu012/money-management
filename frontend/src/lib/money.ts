import type { TransactionType } from '../api/types'

// The API sends amounts as integers in VND and does all the arithmetic.
// This file only turns those integers into text and back.

const numberFormat = new Intl.NumberFormat('vi-VN')

/** Largest amount the API accepts. */
export const MAX_AMOUNT = 999_999_999_999

export function formatNumber(amount: number): string {
  return numberFormat.format(amount)
}

/** 1500000 -> "1.500.000đ" */
export function formatMoney(amount: number): string {
  return `${numberFormat.format(amount)}đ`
}

/** "+ 15.000.000đ" for income, "− 50.000đ" for expense: the sign carries the meaning, not the colour. */
export function formatSigned(type: TransactionType, amount: number): string {
  return `${type === 'INCOME' ? '+' : '−'} ${formatMoney(amount)}`
}

const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

/** 106.7 -> "106,7%" */
export function formatPercent(percent: number): string {
  return `${percentFormat.format(percent)}%`
}

/** Short form for chart axes: 8500000 -> "8,5tr", 1200000000 -> "1,2 tỷ" */
export function formatCompact(amount: number): string {
  const abs = Math.abs(amount)
  const short = (value: number) => numberFormat.format(Math.round(value * 10) / 10)
  if (abs >= 1e9) return `${short(amount / 1e9)} tỷ`
  if (abs >= 1e6) return `${short(amount / 1e6)}tr`
  if (abs >= 1e3) return `${short(amount / 1e3)}k`
  return numberFormat.format(amount)
}

/** Reads what the user typed ("1.500.000", "1500000đ") as an integer, or undefined when empty. */
export function parseMoneyInput(text: string): number | undefined {
  const digits = text.replace(/\D/g, '')
  return digits ? Number(digits) : undefined
}
