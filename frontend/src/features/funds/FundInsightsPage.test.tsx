import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import dcds from '../../../../core/src/lib/__fixtures__/dcds-2026-08-09.json'
import { api } from '../../api/client'
import type { Account } from '../../api/types'
import { ConfirmProvider } from '../../components/Modal'
import { addDays, today } from '../../lib/date'
import { ThemeProvider } from '../../lib/ThemeProvider'
import { TransactionDialogProvider } from '../transactions/TransactionDialogProvider'
import { FundInsightsPage } from './FundInsightsPage'
import { FundsPage } from './FundsPage'

// The insights page on the real API and storage, on an in-memory IndexedDB. Only `fetch` is faked:
// Fmarket (NAV history), DigiWealth (portfolio reports, two real DCDS months) and KBS (indexes).

beforeAll(() => {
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

const LABEL = { STOCK: 'Cổ phiếu', CASH: 'Tiền và tương đương tiền', BOND: 'Trái phiếu', OTHER: 'Tài sản khác' } as const
type Holding = (typeof dcds.reports)[number]['holdings'][number]

/** The DCDS months as the source lists them. */
const REPORTS = dcds.reports.map((report) => ({
  id: `DCDS_${report.period}`,
  data: {
    kyBaoCao: report.period,
    quyName: 'DCDS',
    danhSachCoPhieu: report.holdings.map((h: Holding) =>
      JSON.stringify([LABEL[h.assetClass as keyof typeof LABEL], h.ticker, h.units, 1, h.value, h.percent]),
    ),
  },
}))
const NAMES = [
  {
    id: 'loc_vua_tay',
    data: {
      danhSachCoPhieu: dcds.reports[1].holdings.filter((h: Holding) => h.sector).map((h: Holding) => JSON.stringify([h.ticker, h.name ?? h.ticker, h.sector])),
    },
  },
]

interface Network {
  /** Days of NAV history Fmarket has, up to today; 0 when it does not list the fund */
  navDays?: number
  kbs?: 'answers' | 'down'
  portfolios?: 'answers' | 'none' | 'down'
  all?: 'down'
}

function fakeNetwork({ navDays = 800, kbs = 'answers', portfolios = 'answers', all }: Network = {}) {
  const day = today()
  const fetch = vi.fn(async (url: string) => {
    if (all === 'down') throw new TypeError('Failed to fetch')
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response
    if (url.startsWith('https://congcu.digiwealth.vn')) {
      if (portfolios === 'down') throw new TypeError('Failed to fetch')
      if (url.endsWith('/manifest.json')) return ok({ revision: 'r1', base: '/data/snapshots/s1/' })
      return ok(url.endsWith('/metadata.json') ? NAMES : portfolios === 'none' ? [] : REPORTS)
    }
    if (url.startsWith('https://kbbuddywts.kbsec.com.vn')) {
      if (kbs === 'down') return { ok: false, status: 500, json: async () => ({}) } as Response
      const days = Array.from({ length: 800 }, (_, i) => ({ t: `${addDays(day, -i)} 07:00`, c: String(1000 + i) }))
      return ok({ symbol: 'VNINDEX', data_day: days })
    }
    if (url.endsWith('/filter')) return ok({ data: { rows: navDays > 0 ? [{ id: 28, code: 'DCDS', shortName: 'DCDS' }] : [] } })
    return ok({ data: Array.from({ length: navDays }, (_, i) => ({ nav: 20_000 + i, navDate: addDays(day, -i) })) })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

async function seed() {
  const mio = await api<Account>('/accounts', { method: 'POST', body: { name: 'Mio', type: 'INVESTMENT', openingBalance: 0 } })
  const fund = await api<{ id: number }>('/funds', { method: 'POST', body: { code: 'DCDS', name: 'Dragon Capital DCDS', accountId: mio.id } })
  return fund.id
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <ConfirmProvider>
            <TransactionDialogProvider>
              <Routes>
                <Route path="/funds" element={<FundsPage />} />
                <Route path="/funds/:id/insights" element={<FundInsightsPage />} />
              </Routes>
            </TransactionDialogProvider>
          </ConfirmProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return { user: userEvent.setup() }
}

const tableNamed = (name: string) => screen.findByRole('heading', { name }).then((heading) => heading.closest('section')!)

describe('FundInsightsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    globalThis.indexedDB = new IDBFactory()
    vi.resetModules()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows the month activity of DCDS: September against August (AE1)', async () => {
    fakeNetwork()
    const fundId = await seed()
    renderAt(`/funds/${fundId}/insights`)

    const activity = await screen.findByRole('region', { name: 'Hoạt động trong tháng' })
    expect(within(activity).getByText('Tháng 9/2026')).toBeInTheDocument()
    const buys = await tableNamed('Top 5 mua ròng')
    const first = within(buys).getAllByRole('row')[1]
    expect(within(first).getByRole('rowheader')).toHaveTextContent('VPB')
    expect(first).toHaveTextContent('6.023.467')
    const sells = await tableNamed('Top 5 bán ròng')
    expect(within(sells).getByRole('rowheader', { name: 'PDR' }).closest('tr')).toHaveTextContent('0%')
  })

  it('turns the index comparison off in NAV mode, and back on in % mode (AE3)', async () => {
    fakeNetwork()
    const fundId = await seed()
    const { user } = renderAt(`/funds/${fundId}/insights`)

    const vn30 = await screen.findByRole('checkbox', { name: 'VN30' })
    expect(vn30).toBeEnabled()
    await user.click(screen.getByRole('radio', { name: 'NAV' }))
    await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'VN30' })).toBeDisabled())
    expect(screen.getByText('Chỉ so sánh được ở chế độ %')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '%' }))
    await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'VN30' })).toBeEnabled())
    expect(screen.getByRole('checkbox', { name: 'VN30' })).toBeChecked()
  })

  it('says why there is no comparison, and shows no index figure, when KBS fails (AE6)', async () => {
    fakeNetwork({ kbs: 'down' })
    const fundId = await seed()
    const { user } = renderAt(`/funds/${fundId}/insights`)

    expect(await screen.findByText(/Chưa có dữ liệu chỉ số/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'VN-Index' })).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: 'Chỉ số nâng cao' }))
    const total = await screen.findByRole('rowheader', { name: /Lợi nhuận cả khung/ })
    const cells = within(total.closest('tr')!).getAllByRole('cell')
    expect(cells[0]).not.toHaveTextContent('—')
    expect(cells[1]).toHaveTextContent('—')
    expect(cells[2]).toHaveTextContent('—')
  })

  it('says there is no portfolio data when the source does not have the fund', async () => {
    fakeNetwork({ portfolios: 'none' })
    const fundId = await seed()
    const { user } = renderAt(`/funds/${fundId}/insights`)

    expect(await screen.findByText('Chưa có dữ liệu danh mục')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Danh mục nắm giữ' }))
    expect(await screen.findByText('Chưa có dữ liệu danh mục')).toBeInTheDocument()
  })

  it('says there is no NAV history when Fmarket does not list the fund and none was saved', async () => {
    fakeNetwork({ navDays: 0 })
    const fundId = await seed()
    renderAt(`/funds/${fundId}/insights`)
    expect(await screen.findByText('Chưa có lịch sử NAV')).toBeInTheDocument()
  })

  it('opens about six months of history on All, with no year range', async () => {
    fakeNetwork({ navDays: 183 })
    const fundId = await seed()
    renderAt(`/funds/${fundId}/insights`)

    expect(await screen.findByRole('radio', { name: 'Tất cả' })).toBeChecked()
    for (const name of ['1Y', '3Y', '5Y']) expect(screen.getByRole('radio', { name })).toBeDisabled()
  })

  it('opens two years of history on 1Y, with 5Y off', async () => {
    fakeNetwork({ navDays: 800 })
    const fundId = await seed()
    renderAt(`/funds/${fundId}/insights`)

    expect(await screen.findByRole('radio', { name: '1Y' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '5Y' })).toBeDisabled()
  })

  it('shows the holdings of the month chosen', async () => {
    fakeNetwork()
    const fundId = await seed()
    const { user } = renderAt(`/funds/${fundId}/insights`)

    await user.click(await screen.findByRole('radio', { name: 'Danh mục nắm giữ' }))
    const select = await screen.findByLabelText('Kỳ báo cáo')
    expect(select).toHaveValue('2026-09')
    expect(screen.getAllByRole('row')).toHaveLength(60)
    await user.selectOptions(select, '2026-08')
    await vi.waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(66))
  })

  it('still shows every tab from the copies kept when the network is gone, with their day (R23)', async () => {
    fakeNetwork()
    const fundId = await seed()
    renderAt(`/funds/${fundId}/insights`)
    // The first open keeps the copies.
    await tableNamed('Top 5 mua ròng')
    document.body.innerHTML = ''

    fakeNetwork({ all: 'down' })
    const { user } = renderAt(`/funds/${fundId}/insights`)
    expect(await screen.findByText(`Cập nhật ngày ${formatToday()}`)).toBeInTheDocument()
    await tableNamed('Top 5 mua ròng')
    await user.click(screen.getByRole('radio', { name: 'Chỉ số nâng cao' }))
    expect(await screen.findByRole('rowheader', { name: /Lợi nhuận cả khung/ })).toBeInTheDocument()
  })

  it('opens from the fund detail, which keeps its trades, NAVs and reminders', async () => {
    fakeNetwork()
    await seed()
    const { user } = renderAt('/funds')

    await user.click(await screen.findByRole('button', { name: /Chi tiết và mua bán/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: /Lịch sử mua bán|Các lần mua bán/ })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('link', { name: 'Phân tích quỹ' }))
    expect(await screen.findByRole('heading', { name: 'Phân tích DCDS' })).toBeInTheDocument()
  })
})

function formatToday() {
  const [y, m, d] = today().split('-')
  return `${d}/${m}/${y}`
}
