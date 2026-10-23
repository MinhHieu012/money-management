import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import { today } from '../../lib/date'
import { ThemeProvider } from '../../lib/ThemeProvider'
import { StatisticsPage } from './StatisticsPage'

// The Statistics page against the real API and storage code on an in-memory IndexedDB.

beforeAll(() => {
  // jsdom has no ResizeObserver, which the charts use.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

// Seeded ids: category 1 is an expense, 10 income; payment method 1.
const record = (type: 'EXPENSE' | 'INCOME', amount: number) =>
  api('/transactions', { method: 'POST', body: { type, amount, categoryId: type === 'EXPENSE' ? 1 : 10, paymentMethodId: 1, date: today() } })

function renderStatistics() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/statistics']}>
          <Routes>
            <Route path="/statistics" element={<StatisticsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return userEvent.setup()
}

describe('StatisticsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    globalThis.indexedDB = new IDBFactory()
    vi.resetModules()
  })

  it('shows the savings rate, opens a category in the transactions, and switches to habits and assets', async () => {
    await record('INCOME', 1_000_000)
    await record('EXPENSE', 250_000)
    const user = renderStatistics()

    // Kept 750,000 of 1,000,000.
    expect(await screen.findByText('75%')).toBeInTheDocument()
    expect(screen.getByText('Tỉ lệ tiết kiệm')).toBeInTheDocument()
    const category = (await screen.findAllByRole('link')).find((link) => link.getAttribute('href')?.includes('categoryId=1'))
    expect(category?.getAttribute('href')).toContain(`from=${today().slice(0, 8)}01`)

    await user.click(screen.getByRole('radio', { name: 'Thói quen' }))
    expect(await screen.findByText(/^Trung bình .* mỗi ngày trong \d+ ngày\./)).toBeInTheDocument()
    expect(screen.getByText('5 khoản chi lớn nhất')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Tài sản' }))
    expect(await screen.findByText('Tổng tài sản')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'Tiền' })).toBeInTheDocument()
  })
})
