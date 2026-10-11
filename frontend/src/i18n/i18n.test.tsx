import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { errorMessage, ApiError } from '../api/client'
import { Rich } from '../components/ui'
import { formatDate, formatDayHeading, formatDayShort, formatMonth, formatMonthInline, formatMonthShort } from '../lib/date'
import { formatCompact, formatMoney, formatPercent } from '../lib/money'
import i18n, { detectLanguage, LANGUAGES, setLanguage } from './index'
import en from './locales/en'
import vi from './locales/vi'

type Tree = { [key: string]: string | Tree }

/** Dotted paths of every text; plural forms (`_one`, `_other`) count as one key. */
function keysOf(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`.replace(/_(one|other)$/, '')] : keysOf(value, `${prefix}${key}.`),
  )
}

const texts = (tree: Tree): string[] => Object.values(tree).flatMap((value) => (typeof value === 'string' ? [value] : texts(value)))

afterEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('vi')
})

describe('translations', () => {
  it('has the same keys in every language, none of them empty', () => {
    const sorted = (tree: Tree) => [...new Set(keysOf(tree))].sort()
    expect(sorted(vi)).toEqual(sorted(en))
    for (const language of [vi, en]) expect(texts(language).filter((text) => text.trim() === '')).toEqual([])
  })

  it('has the plural forms English needs', () => {
    const plural = Object.keys(en.transactions).filter((key) => key.endsWith('_other'))
    for (const key of plural) expect(en.transactions).toHaveProperty(key.replace('_other', '_one'))
    expect(i18n.t('transactions.count', { count: 1, lng: 'en' })).toBe('1 transaction')
    expect(i18n.t('transactions.count', { count: 2, lng: 'en' })).toBe('2 transactions')
    expect(i18n.t('transactions.count', { count: 2, lng: 'vi' })).toBe('2 giao dịch')
  })
})

describe('language detection', () => {
  it('follows the browser language and falls back to English', () => {
    expect(detectLanguage(null, ['vi-VN'])).toBe('vi')
    expect(detectLanguage(null, ['vi'])).toBe('vi')
    expect(detectLanguage(null, ['en-US'])).toBe('en')
    expect(detectLanguage(null, ['en-GB', 'vi'])).toBe('en')
    expect(detectLanguage(null, ['ja-JP'])).toBe('en')
    expect(detectLanguage(null, ['ko-KR', 'ja'])).toBe('en')
    expect(detectLanguage(null, [])).toBe('en')
  })

  it('prefers the language the user picked', () => {
    expect(detectLanguage('en', ['vi-VN'])).toBe('en')
    expect(detectLanguage('vi', ['en-US'])).toBe('vi')
    // A stored value that is no longer supported is ignored.
    expect(detectLanguage('fr', ['vi-VN'])).toBe('vi')
  })

  it('switches at once, remembers the choice and labels the document', () => {
    setLanguage('en')
    expect(i18n.language).toBe('en')
    expect(localStorage.getItem('language')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(Object.keys(LANGUAGES)).toEqual(['vi', 'en'])
  })
})

describe('formatting follows the language', () => {
  it('keeps the Vietnamese formats', () => {
    expect(formatDayShort('2026-10-08')).toBe('08/10')
    expect(formatMonthInline('2026-10')).toBe('tháng 10/2026')
    expect(formatMonthShort('2026-10')).toBe('T10')
  })

  it('formats dates, numbers and amounts the English way', async () => {
    await i18n.changeLanguage('en')
    expect(formatDate('2026-10-08')).toBe('Oct 8, 2026')
    expect(formatDayShort('2026-10-08')).toBe('Oct 8')
    expect(formatMonth('2026-10')).toBe('October 2026')
    expect(formatMonthShort('2026-10')).toBe('Oct')
    expect(formatDayHeading('2026-10-08', '2026-10-08')).toBe('Today, Oct 8, 2026')
    expect(formatDayHeading('2026-10-06', '2026-10-08')).toBe('Tuesday, Oct 6, 2026')
    expect(formatMoney(1_500_000)).toBe('1,500,000đ')
    expect(formatPercent(106.7)).toBe('106.7%')
    expect(formatCompact(8_500_000)).toBe('8.5M')
    expect(formatCompact(1_200_000_000)).toBe('1.2B')
  })

  it('translates its own error messages when they are shown', async () => {
    const unsaved = new ApiError(500, '')
    expect(errorMessage(unsaved)).toMatch(/^Không đọc hoặc lưu được dữ liệu/)
    await i18n.changeLanguage('en')
    expect(errorMessage(unsaved)).toMatch(/^The data on this device could not be read or saved/)
    expect(errorMessage(new ApiError(400, 'From the API'))).toBe('From the API')
    expect(errorMessage(new ApiError(404, ''))).toBe('Something went wrong')
  })
})

describe('Rich', () => {
  it('emphasises the marked part and leaves user text alone', () => {
    render(
      <p>
        <Rich i18nKey="categories.deleteMessage" values={{ name: '<3 Cà phê & trà' }} />
      </p>,
    )
    expect(screen.getByText('<3 Cà phê & trà').tagName).toBe('STRONG')
    expect(screen.getByRole('paragraph')).toHaveTextContent('Bạn sắp xóa danh mục <3 Cà phê & trà.')
  })
})
