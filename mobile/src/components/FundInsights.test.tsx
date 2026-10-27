import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import dcds from '../../../core/src/lib/__fixtures__/dcds-2026-08-09.json'
import { api } from '../api/client'
import type { Account } from '../api/types'
import FundInsightsScreen from '../app/fund-insights'
import { addDays, today } from '../lib/date'
import { ThemeProvider } from '../lib/ThemeProvider'
import { FundDetail } from './Funds'
import { OverlayHost } from './overlay'

// The fund insights screen on the real API, with the phone's stores kept in memory. Only the
// network is replaced: Fmarket (NAV history), DigiWealth (two real DCDS months) and KBS (indexes).
const mockDisk: { saved: string | null; api?: LocalApi; kept: Map<string, unknown> } = { saved: null, kept: new Map() }
jest.mock('../api/local', () => {
  const kept = (key: string) => ({
    load: async () => mockDisk.kept.get(key) ?? null,
    save: async (value: unknown) => void mockDisk.kept.set(key, value),
  })
  return {
    holdingsStore: kept('holdings'),
    indexHistoryStore: kept('indexes'),
    navHistoryStore: (code: string) => kept(`navs:${code}`),
    get localApi() {
      const { createLocalApi } = jest.requireActual<typeof import('../../../core/src')>('../../../core/src')
      return (mockDisk.api ??= createLocalApi({
        persistence: {
          load: async () => (mockDisk.saved === null ? null : (JSON.parse(mockDisk.saved) as Data)),
          save: async (data: Data) => void (mockDisk.saved = JSON.stringify(data)),
        },
        loadExcel: () => Promise.reject(new Error('Excel is not used here')),
      }))
    },
  }
})
const mockParams = { fundId: '1' }
const mockPush = jest.fn()
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) }, useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => mockParams }))

const LABEL = { STOCK: 'Cổ phiếu', CASH: 'Tiền và tương đương tiền', BOND: 'Trái phiếu', OTHER: 'Tài sản khác' } as const
type Holding = (typeof dcds.reports)[number]['holdings'][number]
const REPORTS = dcds.reports.map((report) => ({
  id: `DCDS_${report.period}`,
  data: {
    kyBaoCao: report.period,
    quyName: 'DCDS',
    danhSachCoPhieu: report.holdings.map((h: Holding) => JSON.stringify([LABEL[h.assetClass as keyof typeof LABEL], h.ticker, h.units, 1, h.value, h.percent])),
  },
}))

const network = { kbs: 'answers' as 'answers' | 'down', portfolios: 'answers' as 'answers' | 'none' }
const calls: string[] = []
const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)

beforeEach(() => {
  mockDisk.saved = null
  mockDisk.api = undefined
  mockDisk.kept = new Map()
  mockPush.mockClear()
  network.kbs = 'answers'
  network.portfolios = 'answers'
  calls.length = 0
  const day = today()
  globalThis.fetch = (async (input: string) => {
    const url = String(input)
    calls.push(url)
    if (url.startsWith('https://congcu.digiwealth.vn')) {
      if (url.endsWith('/manifest.json')) return ok({ revision: 'r1', base: '/data/snapshots/s1/' })
      return ok(url.endsWith('/metadata.json') ? [] : network.portfolios === 'none' ? [] : REPORTS)
    }
    if (url.startsWith('https://kbbuddywts.kbsec.com.vn')) {
      if (network.kbs === 'down') return { ok: false, status: 500, json: async () => ({}) } as Response
      return ok({ symbol: 'X', data_day: Array.from({ length: 800 }, (_, i) => ({ t: `${addDays(day, -i)} 07:00`, c: String(1000 + (i % 9)) })) })
    }
    if (url.endsWith('/filter')) return ok({ data: { rows: [{ id: 28, code: 'DCDS', shortName: 'DCDS' }] } })
    return ok({ data: Array.from({ length: 800 }, (_, i) => ({ nav: 20_000 + (i % 13), navDate: addDays(day, -i) })) })
  }) as typeof fetch
})

async function seed() {
  const mio = await api<Account>('/accounts', { method: 'POST', body: { name: 'Mio', type: 'INVESTMENT', openingBalance: 0 } })
  const fund = await api<{ id: number }>('/funds', { method: 'POST', body: { code: 'DCDS', name: 'Dragon Capital DCDS', accountId: mio.id } })
  mockParams.fundId = String(fund.id)
  return fund.id
}

async function show(content: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <OverlayHost>{content}</OverlayHost>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

describe('FundInsights', () => {
  it('shows the month activity of DCDS: VPB leads the net buys (AE1)', async () => {
    await seed()
    await show(<FundInsightsScreen />)
    expect((await screen.findAllByText('September 2026')).length).toBeGreaterThan(0)
    // The net buys come first on the screen, largest first.
    const tickers = screen.getAllByText(/^(VPB|NVL|TCB|PVT|PLX)$/).map((node) => node.props.children)
    expect(tickers.slice(0, 5)).toEqual(['VPB', 'NVL', 'TCB', 'PVT', 'PLX'])
    expect(screen.getByText('6,023,467')).toBeTruthy()
  })

  it('says why there is no comparison and shows no index figure when KBS fails (AE6)', async () => {
    network.kbs = 'down'
    await seed()
    await show(<FundInsightsScreen />)
    expect(await screen.findByText(/No index data yet/)).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'VN-Index' }).props.accessibilityState).toMatchObject({ disabled: true })

    await fireEvent.press(screen.getByRole('radio', { name: 'Advanced metrics' }))
    expect(await screen.findByText('Total return')).toBeTruthy()
    // The fund's figures, and a dash for each index column of each row.
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(12)
  })

  it('asks the three sources again on a pull, even on a day already checked (R24)', async () => {
    await seed()
    await show(<FundInsightsScreen />)
    await screen.findByText('Top 5 net buys')
    calls.length = 0
    const pull = screen.container.queryAll((node) => node.props.refreshControl !== undefined)[0]
    await act(() => pull.props.refreshControl.props.onRefresh())
    await waitFor(() => {
      expect(calls.some((url) => url.includes('fmarket'))).toBe(true)
      expect(calls.some((url) => url.includes('digiwealth'))).toBe(true)
      expect(calls.some((url) => url.includes('kbsec'))).toBe(true)
    })
  })

  it('says there is no portfolio data when the source does not have the fund', async () => {
    network.portfolios = 'none'
    await seed()
    await show(<FundInsightsScreen />)
    expect(await screen.findByText('No portfolio data yet')).toBeTruthy()
  })

  it('opens from the fund detail with its fundId', async () => {
    const fundId = await seed()
    await show(<FundDetail fundId={fundId} onGone={jest.fn()} />)
    await fireEvent.press(await screen.findByText('Fund insights'))
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/fund-insights', params: { fundId: String(fundId) } })
  })
})
