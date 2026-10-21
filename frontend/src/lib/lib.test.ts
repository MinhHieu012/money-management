import { describe, expect, it } from 'vitest'
import { addMonths, diffDays, formatDate, formatDayHeading, formatMonth, monthRange, presetRange } from './date'
import { formatCompact, formatMoney, formatNav, formatPercent, formatSigned, formatUnits, parseDecimalInput, parseMoneyInput } from './money'

describe('money', () => {
  it('formats amounts the Vietnamese way', () => {
    expect(formatMoney(1_500_000)).toBe('1.500.000đ')
    expect(formatMoney(0)).toBe('0đ')
  })

  it('marks income and expense with a sign', () => {
    expect(formatSigned('INCOME', 15_000_000)).toBe('+ 15.000.000đ')
    expect(formatSigned('EXPENSE', 50_000)).toBe('− 50.000đ')
  })

  it('shortens large amounts for chart axes', () => {
    expect(formatCompact(8_500_000)).toBe('8,5tr')
    expect(formatCompact(15_000_000)).toBe('15tr')
    expect(formatCompact(1_200_000_000)).toBe('1,2 tỷ')
    expect(formatCompact(50_000)).toBe('50k')
    expect(formatCompact(500)).toBe('500')
  })

  it('uses a decimal comma for percentages', () => {
    expect(formatPercent(106.7)).toBe('106,7%')
    expect(formatPercent(85)).toBe('85%')
  })

  it('reads typed amounts as integers', () => {
    expect(parseMoneyInput('1.500.000')).toBe(1_500_000)
    expect(parseMoneyInput('50000đ')).toBe(50_000)
    expect(parseMoneyInput('')).toBeUndefined()
    expect(parseMoneyInput('abc')).toBeUndefined()
  })

  it('reads decimals written with a comma or a dot, up to the places allowed', () => {
    expect(parseDecimalInput('100,25', 4)).toBe(100.25)
    expect(parseDecimalInput('100.25', 4)).toBe(100.25)
    expect(parseDecimalInput(' 100 ', 4)).toBe(100)
    expect(parseDecimalInput('100,', 4)).toBe(100)
    expect(parseDecimalInput('', 4)).toBeUndefined()
    expect(parseDecimalInput('1,23456', 4)).toBeNaN()
    expect(parseDecimalInput('22.345,67', 2)).toBeNaN()
    expect(parseDecimalInput('abc', 2)).toBeNaN()
  })

  it('shows units with up to four decimals and a NAV with up to two', () => {
    expect(formatUnits(100.2567)).toBe('100,2567')
    expect(formatUnits(1234)).toBe('1.234')
    expect(formatNav(22345.678)).toBe('22.345,68đ')
  })
})

describe('date', () => {
  it('builds month ranges, including leap years', () => {
    expect(monthRange('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })

  it('resolves the statistics presets relative to today', () => {
    const now = '2026-10-08'
    expect(presetRange('7d', now)).toEqual({ from: '2026-10-02', to: '2026-10-08' })
    expect(presetRange('30d', now)).toEqual({ from: '2026-09-09', to: '2026-10-08' })
    expect(presetRange('month', now)).toEqual({ from: '2026-10-01', to: '2026-10-31' })
    expect(presetRange('3m', now)).toEqual({ from: '2026-08-01', to: '2026-10-31' })
    expect(presetRange('1y', now)).toEqual({ from: '2025-11-01', to: '2026-10-31' })
    expect(diffDays(presetRange('7d', now).from, now)).toBe(6)
  })

  it('formats dates for display', () => {
    expect(formatDate('2026-10-08')).toBe('08/10/2026')
    expect(formatMonth('2026-10')).toBe('Tháng 10/2026')
    expect(formatDayHeading('2026-10-08', '2026-10-08')).toBe('Hôm nay, 08/10/2026')
    expect(formatDayHeading('2026-10-07', '2026-10-08')).toBe('Hôm qua, 07/10/2026')
    expect(formatDayHeading('2026-10-06', '2026-10-08')).toBe('Thứ Ba, 06/10/2026')
  })
})
