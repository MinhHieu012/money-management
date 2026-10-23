import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import type { Account, AppNotification, FundDetail, FundList } from '../../api/types'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmProvider } from '../../components/Modal'
import { today } from '../../lib/date'
import { ThemeProvider } from '../../lib/ThemeProvider'
import { AccountsPage } from '../accounts/AccountsPage'
import { DashboardPage } from '../dashboard/DashboardPage'
import { NotificationBell } from '../reminders/NotificationBell'
import { RemindersPage } from '../reminders/RemindersPage'
import { TransactionDialogProvider } from '../transactions/TransactionDialogProvider'
import { FundsPage } from './FundsPage'

// The pages run against the real API and storage code on an in-memory IndexedDB. The only
// thing faked is the network: `fetch`, which only the NAV read from Fmarket uses.

beforeAll(() => {
  // jsdom has neither modal dialogs nor ResizeObserver (the dashboard charts).
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false
  }
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

type Fmarket = 'answers' | 'unlisted' | 'down'

/** Fmarket answering with VESAF at 22,000 today, not listing it, or not reachable. */
function fakeFmarket(mode: Fmarket = 'answers') {
  const fetch = vi.fn(async (url: string) => {
    if (mode === 'down') throw new TypeError('Failed to fetch')
    const data = url.endsWith('/filter')
      ? { rows: mode === 'answers' ? [{ id: 7, code: 'VESAF', shortName: 'VESAF' }] : [] }
      : [{ nav: 22_000, navDate: today() }]
    return { ok: true, status: 200, json: async () => ({ data }) } as Response
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

async function seed({ withFund = true } = {}) {
  const bank = await api<Account>('/accounts', { method: 'POST', body: { name: 'Ngân hàng', type: 'BANK', openingBalance: 5_000_000, isDefault: true } })
  const mio = await api<Account>('/accounts', { method: 'POST', body: { name: 'Mio', type: 'INVESTMENT', openingBalance: 0 } })
  const fund = withFund ? await api<{ id: number }>('/funds', { method: 'POST', body: { code: 'VESAF', name: 'VinaCapital VESAF', accountId: mio.id } }) : null
  return { bank, mio, fundId: fund?.id ?? 0 }
}

const buy = (fundId: number, accountId: number | null) =>
  api(`/funds/${fundId}/trades`, { method: 'POST', body: { kind: 'BUY', date: today(), units: 100, amount: 2_000_000, accountId } })

function renderApp(routes: ReactNode, path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <ConfirmProvider>
            <TransactionDialogProvider>
              <Routes>{routes}</Routes>
            </TransactionDialogProvider>
          </ConfirmProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return { client, user: userEvent.setup() }
}

const renderFunds = () => renderApp(<Route path="/funds" element={<FundsPage />} />, '/funds')

async function openFund(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Chi tiết và mua bán/ }))
  return screen.findByRole('dialog')
}

describe('FundsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    globalThis.indexedDB = new IDBFactory()
    vi.resetModules()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('records a buy from an account, and the write does not ask Fmarket again (AE1)', async () => {
    const fetch = fakeFmarket()
    const { bank } = await seed()
    const { user } = renderFunds()

    // Opening the page read today's NAV once: the list of funds, then VESAF's history.
    expect(await screen.findByText(/22\.000đ ngày/)).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(2)

    const dialog = await openFund(user)
    await user.type(within(dialog).getByLabelText('Số đơn vị'), '100')
    await user.type(within(dialog).getByLabelText('Số tiền đã trả (gồm phí)'), '2000000')
    expect(within(dialog).getByLabelText('Tiền lấy từ')).toHaveValue(String(bank.id))
    await user.click(within(dialog).getByRole('button', { name: 'Lưu lần mua' }))

    await vi.waitFor(() => expect(within(dialog).getByText(/Mua 100 đơn vị/)).toBeInTheDocument())
    expect(within(dialog).getByText(/NAV khớp 20\.000đ/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Đóng' }))

    const card = screen.getByRole('heading', { name: 'VESAF' }).closest('li')!
    await vi.waitFor(() => expect(within(card).getByText('100')).toBeInTheDocument())
    expect(within(card).getAllByText('2.000.000đ')).not.toHaveLength(0)
    const { funds } = await api<FundList>('/funds')
    expect(funds[0]).toMatchObject({ units: 100, capital: 2_000_000, value: 2_200_000, unrealized: 200_000 })
    expect((await api<Account[]>('/accounts')).find((a) => a.id === bank.id)?.balance).toBe(3_000_000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reads units with a comma or a dot and refuses a fifth decimal', async () => {
    fakeFmarket('unlisted')
    const { fundId } = await seed()
    const { user } = renderFunds()

    // A fund Fmarket does not list is marked for entering its NAV by hand, without an error.
    expect(await screen.findByText('Fmarket không có quỹ này, hãy nhập NAV tay')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    const dialog = await openFund(user)
    const units = within(dialog).getByLabelText('Số đơn vị')
    await user.type(units, '1,23456')
    await user.type(within(dialog).getByLabelText('Số tiền đã trả (gồm phí)'), '1000000')
    await user.click(within(dialog).getByRole('button', { name: 'Lưu lần mua' }))
    expect(await within(dialog).findByText('Số đơn vị có tối đa 4 chữ số thập phân')).toBeInTheDocument()
    expect(units).toHaveAttribute('aria-invalid', 'true')
    expect((await api<FundDetail>(`/funds/${fundId}`)).trades).toHaveLength(0)

    await user.clear(units)
    await user.type(units, '100,25')
    await user.click(within(dialog).getByRole('button', { name: 'Lưu lần mua' }))
    await vi.waitFor(async () => expect((await api<FundDetail>(`/funds/${fundId}`)).trades[0]?.units).toBe(100.25))
  })

  it('keeps the last NAV and takes one by hand when Fmarket cannot be reached (AE6)', async () => {
    fakeFmarket('down')
    const { fundId } = await seed()
    await api('/funds/navs', { method: 'POST', body: { navs: [{ fundId, date: '2026-10-10', nav: 21_000, source: 'MANUAL' }] } })
    const { user } = renderFunds()

    expect(await screen.findByRole('alert')).toHaveTextContent('Không lấy được NAV mới')
    expect(screen.getByText('21.000đ ngày 10/10/2026')).toBeInTheDocument()

    const dialog = await openFund(user)
    await user.type(within(dialog).getByLabelText('NAV một đơn vị'), '21500,5')
    await user.click(within(dialog).getByRole('button', { name: 'Lưu NAV' }))
    await vi.waitFor(async () => expect((await api<FundDetail>(`/funds/${fundId}`)).nav).toEqual({ date: today(), nav: 21_500.5, source: 'MANUAL' }))
  })

  it('opens the buy filled in from the reminder and settles it once saved (AE7)', async () => {
    fakeFmarket()
    const { bank, fundId } = await seed()
    await api('/reminders', {
      method: 'POST',
      body: { type: 'FUND_PURCHASE', title: 'Mua VESAF', fundId, accountId: bank.id, amount: 2_000_000, dayOfMonth: Number(today().slice(8)) },
    })
    const { user } = renderApp(
      <>
        <Route path="/" element={<NotificationBell />} />
        <Route path="/funds" element={<FundsPage />} />
      </>,
    )

    await user.click(await screen.findByRole('button', { name: /^Thông báo, \d+ mục chưa xử lý$/ }))
    await user.click(await screen.findByRole('button', { name: 'Ghi lần mua' }))

    const dialog = await screen.findByRole('dialog', { name: 'VESAF · VinaCapital VESAF' })
    expect(within(dialog).getByRole('radio', { name: 'Mua' })).toBeChecked()
    expect(within(dialog).getByLabelText('Số tiền đã trả (gồm phí)')).toHaveValue('2.000.000')
    expect(within(dialog).getByLabelText('Tiền lấy từ')).toHaveValue(String(bank.id))
    expect(within(dialog).getByLabelText('Ngày khớp lệnh')).toHaveValue(today())

    await user.type(within(dialog).getByLabelText('Số đơn vị'), '100')
    await user.click(within(dialog).getByRole('button', { name: 'Lưu lần mua' }))
    await vi.waitFor(async () =>
      expect(await api<AppNotification[]>('/notifications', { params: { date: today(), time: '12:00' } })).toEqual([]),
    )
  })

  it('sends the user to Accounts while there is no investment account', async () => {
    fakeFmarket()
    renderFunds()
    expect(await screen.findByRole('link', { name: 'Đến trang Tài khoản' })).toHaveAttribute('href', '/accounts')
  })
})

describe('Funds elsewhere in the app', () => {
  beforeEach(() => {
    localStorage.clear()
    globalThis.indexedDB = new IDBFactory()
    vi.resetModules()
  })

  it('shows total assets on the dashboard only once there is a fund', async () => {
    const { mio } = await seed({ withFund: false })
    const first = renderApp(<Route path="/" element={<DashboardPage />} />)
    await vi.waitFor(() => expect(first.client.getQueryState(['funds'])?.status).toBe('success'))
    expect(screen.queryByText(/Tổng tài sản/)).not.toBeInTheDocument()


    const fund = await api<{ id: number }>('/funds', { method: 'POST', body: { code: 'VESAF', name: 'VESAF', accountId: mio.id } })
    await buy(fund.id, null)
    await api('/funds/navs', { method: 'POST', body: { navs: [{ fundId: fund.id, date: today(), nav: 22_000 }] } })
    await first.client.invalidateQueries()
    // Balance 5,000,000 + the 2,000,000 bought before the app, plus 200,000 the market added.
    expect(await screen.findByText('Tổng tài sản 7.200.000đ · quỹ lãi/lỗ chưa chốt + 200.000đ')).toBeInTheDocument()
  })

  it('labels the transfer of a fund buy on Accounts and leaves it to the fund to change', async () => {
    const { bank, fundId } = await seed()
    await buy(fundId, bank.id)
    renderApp(<Route path="/" element={<AccountsPage />} />)

    expect(await screen.findByText(/Mua VESAF/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sửa lần chuyển/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Xóa lần chuyển/ })).not.toBeInTheDocument()
  })

  it('lists a fund buy reminder with only on/off and delete', async () => {
    const { fundId } = await seed()
    await api('/reminders', { method: 'POST', body: { type: 'FUND_PURCHASE', title: 'Mua VESAF', fundId, amount: 2_000_000, dayOfMonth: 5 } })
    renderApp(<Route path="/" element={<RemindersPage />} />)

    expect(await screen.findByText('Mua quỹ · 2.000.000đ · ngày 5 hằng tháng')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Xóa nhắc nhở Mua VESAF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sửa nhắc nhở Mua VESAF' })).not.toBeInTheDocument()
  })

  it('puts Funds in the plan group of the navigation', async () => {
    renderApp(
      <Route element={<AppLayout />}>
        <Route index element={null} />
      </Route>,
    )
    const links = (group: string) =>
      within(screen.getByText(group).parentElement!)
        .getAllByRole('link')
        .map((link) => link.textContent)
    await screen.findByText('Kế hoạch')
    expect(links('Kế hoạch')).toEqual(['Ngân sách', 'Tài khoản', 'Mục tiêu', 'Quỹ', 'Nhắc nhở'])
    expect(links('Thiết lập')).toEqual(['Danh mục', 'Cài đặt'])
    expect(links('Theo dõi')).toEqual(['Tổng quan', 'Giao dịch', 'Thống kê'])
  })
})
