import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import type { HoldingsCache } from '../../../core/src/lib/digiwealth'
import { api } from '../api/client'
import type { Account, AppNotification, FundDetail as FundDetailData, FundList as FundListData, Reminder } from '../api/types'
import FundsScreen from '../app/funds'
import RemindersScreen from '../app/reminders'
import { today } from '../lib/date'
import { ThemeProvider } from '../lib/ThemeProvider'
import { FundAssets, FundDetail, FundList } from './Funds'
import { OverlayHost } from './overlay'

// The fund screens' content against the real API on a store kept in memory. Only the network is
// replaced: `fetch` answers like Fmarket and the portfolio source, or fails.
const mockDisk: { saved: string | null; api?: LocalApi; holdings: HoldingsCache | null; holdingsFull?: boolean } = { saved: null, holdings: null }
jest.mock('../api/local', () => ({
  holdingsStore: {
    load: async () => mockDisk.holdings,
    save: async (cache: HoldingsCache) => {
      if (mockDisk.holdingsFull) throw new Error('database or disk is full')
      mockDisk.holdings = cache
    },
  },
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
}))
// The Reminders screen asks the phone whether notifications are allowed.
jest.mock('../lib/notifications', () => ({
  ...jest.requireActual('../lib/notifications'),
  permissionState: async () => 'undetermined',
}))
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: jest.fn() }) }))

const fmarket = jest.fn<Promise<Response>, [string, RequestInit]>()
const answer = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => ({ data }) } as Response)
/** Fmarket lists VESAF only, at `nav` today. */
function fmarketKnowsVesaf(nav: number) {
  fmarket.mockImplementation((url) =>
    url.endsWith('/filter') ? answer({ rows: [{ id: 7, code: 'VESAF', shortName: 'VESAF' }] }) : answer([{ nav, navDate: today() }]),
  )
}

const DIGIWEALTH = 'https://congcu.digiwealth.vn'
const holding = (...cells: unknown[]) => JSON.stringify(cells)
/** VESAF's August and September reports, September with twelve stocks so the list has more rows than it shows at first. */
const REPORTS = [
  // An older month, listed first: the allocation still reads September.
  { id: 'VESAF_2026-08', data: { kyBaoCao: '2026-08', quyName: 'VESAF', danhSachCoPhieu: [holding('Cổ phiếu', 'FPT', 1, 1, 1, 100)] } },
  {
    id: 'VESAF_2026-09',
    data: {
      kyBaoCao: '2026-09',
      quyName: 'VESAF',
      danhSachCoPhieu: [
        holding('Cổ phiếu', 'ACB', 1, 1, 1, 20),
        ...Array.from({ length: 11 }, (_, i) => holding('Cổ phiếu', `M${String(i).padStart(2, '0')}`, 1, 1, 1, 5)),
        holding('Tiền và tương đương tiền', 'CASH', 1, 1, 1, 25),
      ],
    },
  },
]
/** The company names, in the record digiinvest's page reads. */
const NAMES = [{ id: 'loc_vua_tay', data: { danhSachCoPhieu: [holding('ACB', 'Ngân hàng TMCP Á Châu', 'Ngân hàng')] } }]
const digiwealth = jest.fn<Promise<Response>, [string]>()
const digiwealthAnswers = () =>
  digiwealth.mockImplementation((url) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: async () =>
        url.endsWith('/manifest.json') ? { revision: 'r1', base: '/data/snapshots/s1/' } : url.endsWith('/metadata.json') ? NAMES : REPORTS,
    } as Response),
  )

const onOpen = jest.fn()
const onGone = jest.fn()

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

const post = <T,>(path: string, body: object) => api<T>(path, { method: 'POST', body })
/** Bank with 5,000,000 (the default) and Mio, an investment account, holding VESAF. */
async function setUp() {
  const bank = await post<Account>('/accounts', { name: 'Bank', type: 'BANK', openingBalance: 5_000_000 })
  const mio = await post<Account>('/accounts', { name: 'Mio', type: 'INVESTMENT', openingBalance: 0 })
  const fund = await post<{ id: number }>('/funds', { code: 'VESAF', name: 'VinaCapital Equity', accountId: mio.id })
  return { bank, mio, fundId: fund.id }
}
const balances = async () => Object.fromEntries((await api<Account[]>('/accounts')).map((a) => [a.name, a.balance]))

beforeEach(() => {
  mockDisk.saved = null
  mockDisk.api = undefined
  mockDisk.holdings = null
  mockDisk.holdingsFull = false
  onOpen.mockClear()
  onGone.mockClear()
  fmarket.mockReset()
  digiwealth.mockReset()
  digiwealthAnswers()
  globalThis.fetch = ((url: string, init: RequestInit) => (String(url).startsWith(DIGIWEALTH) ? digiwealth(String(url)) : fmarket(url, init))) as typeof fetch
})

describe('FundList', () => {
  it('sends to Accounts while there is no investment account', async () => {
    await show(<FundList onOpen={onOpen} />)
    expect(await screen.findByText('No investment account yet')).toBeTruthy()
    expect(screen.getByText('Open accounts')).toBeTruthy()
    expect(fmarket).not.toHaveBeenCalled()
  })

  it('adds a first fund from the empty list', async () => {
    await post('/accounts', { name: 'Mio', type: 'INVESTMENT', openingBalance: 0 })
    await show(<FundList onOpen={onOpen} />)
    await fireEvent.press(await screen.findByText('Add your first fund'))
    await fireEvent.changeText(screen.getByLabelText('Fund code'), 'vesaf')
    await fireEvent.changeText(screen.getByLabelText('Name'), 'VinaCapital Equity')
    await fireEvent.press(screen.getAllByText('Add fund').at(-1)!)

    expect(await screen.findByText('VESAF')).toBeTruthy()
    expect((await api<FundListData>('/funds')).funds).toMatchObject([{ code: 'VESAF', name: 'VinaCapital Equity' }])
  })

  // AE6
  it('keeps the last NAV and its date when Fmarket cannot be reached', async () => {
    const { fundId } = await setUp()
    await post('/funds/navs', { navs: [{ fundId, date: '2026-01-02', nav: 21000, source: 'MANUAL' }] })
    fmarket.mockRejectedValue(new TypeError('Network request failed'))
    await show(<FundList onOpen={onOpen} />)

    expect(await screen.findByText(/^Could not get the latest NAVs/)).toBeTruthy()
    expect(screen.getByText('NAV 21,000đ on Jan 2, 2026')).toBeTruthy()
  })

  it('records the NAVs Fmarket has and marks a fund it does not list', async () => {
    const { mio } = await setUp()
    await post('/funds', { code: 'VMMF', name: 'Money market', accountId: mio.id })
    fmarketKnowsVesaf(22_000)
    await show(<FundList onOpen={onOpen} />)

    expect(await screen.findByText(/^NAV 22,000đ on /)).toBeTruthy()
    expect(screen.getByText('Not on Fmarket: enter its NAV by hand')).toBeTruthy()
    expect(screen.queryByText(/^Could not get/)).toBeNull()
    const { funds } = await api<FundListData>('/funds')
    expect(funds.find((f) => f.code === 'VESAF')!.nav).toEqual({ date: today(), nav: 22_000, source: 'AUTO' })
  })
})

describe('FundDetail', () => {
  // AE1
  it('records a buy from an account and shows the units and cost', async () => {
    const { fundId } = await setUp()
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    expect(await screen.findByText('No buys or sells yet.')).toBeTruthy()

    await fireEvent.press(screen.getByText('Record a buy'))
    await fireEvent.changeText(screen.getByLabelText('Amount paid (fee included)'), '2000000')
    await fireEvent.changeText(screen.getByLabelText('Units received'), '100')
    await fireEvent.press(screen.getByText('Save buy'))

    expect(await screen.findByText('100 units · cost 2,000,000đ')).toBeTruthy()
    expect(screen.getByText('100 units · NAV 20,000đ · from Bank')).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 3_000_000, Mio: 2_000_000 })
  })

  it('takes units with a decimal comma and refuses a fifth decimal', async () => {
    const { fundId } = await setUp()
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    await fireEvent.press(await screen.findByText('Record a buy'))
    await fireEvent.changeText(screen.getByLabelText('Amount paid (fee included)'), '1000000')
    await fireEvent.changeText(screen.getByLabelText('Units received'), '1,23456')
    await fireEvent.press(screen.getByText('Save buy'))
    expect(screen.getByText('Enter the units, with up to 4 decimals')).toBeTruthy()

    await fireEvent.changeText(screen.getByLabelText('Units received'), '100,25')
    await fireEvent.press(screen.getByText('Save buy'))
    expect(await screen.findByText('100.25 units · cost 1,000,000đ')).toBeTruthy()
  })

  it('records a buy from before the app without touching another account', async () => {
    const { fundId } = await setUp()
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    await fireEvent.press(await screen.findByText('Record a buy'))
    await fireEvent.changeText(screen.getByLabelText('Amount paid (fee included)'), '10000000')
    await fireEvent.changeText(screen.getByLabelText('Units received'), '600')
    await fireEvent.press(screen.getByLabelText('Before using the app'))
    await fireEvent.press(screen.getByText('Save buy'))

    expect(await screen.findByText(/· from before the app$/)).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 5_000_000, Mio: 10_000_000 })
  })

  // AE3
  it('records a sell into an account and shows the realized gain', async () => {
    const { bank, fundId } = await setUp()
    await post(`/funds/${fundId}/trades`, { kind: 'BUY', date: '2026-01-02', units: 100, amount: 2_000_000, accountId: bank.id })
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    await fireEvent.press(await screen.findByText('Record a sell'))
    await fireEvent.changeText(screen.getByLabelText('Units sold'), '50')
    await fireEvent.changeText(screen.getByLabelText('Amount received (after fee)'), '1100000')
    await fireEvent.press(screen.getByText('Save sell'))

    expect(await screen.findByText('Realized + 100,000đ')).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 4_100_000, Mio: 1_000_000 })
  })

  // AE5
  it('shows why selling more units than held was refused', async () => {
    const { bank, fundId } = await setUp()
    await post(`/funds/${fundId}/trades`, { kind: 'BUY', date: '2026-01-02', units: 100, amount: 2_000_000, accountId: bank.id })
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    await fireEvent.press(await screen.findByText('Record a sell'))
    await fireEvent.changeText(screen.getByLabelText('Units sold'), '150')
    await fireEvent.changeText(screen.getByLabelText('Amount received (after fee)'), '3000000')
    await fireEvent.press(screen.getByText('Save sell'))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect((await api<FundDetailData>(`/funds/${fundId}`)).trades).toHaveLength(1)
  })

  // AE6
  it('takes a NAV entered by hand', async () => {
    const { fundId } = await setUp()
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    expect(await screen.findByText('No NAV yet: valued at cost')).toBeTruthy()
    await fireEvent.press(screen.getByText('Enter NAV'))
    await fireEvent.changeText(screen.getByLabelText('NAV per unit'), '21500,55')
    await fireEvent.press(screen.getByText('Save NAV'))

    expect(await screen.findByText(/^NAV 21,500\.55đ on /)).toBeTruthy()
    expect((await api<FundDetailData>(`/funds/${fundId}`)).navs).toMatchObject([{ date: today(), nav: 21_500.55, source: 'MANUAL' }])
  })

  // AE7
  it('opens the buy filled in from a reminder and settles the reminder once saved', async () => {
    const { bank, fundId } = await setUp()
    const reminder = await post<Reminder>('/reminders', { type: 'FUND_PURCHASE', title: 'Buy VESAF', amount: 2_000_000, dayOfMonth: Number(today().slice(8)), fundId, accountId: bank.id })
    const due = () => api<AppNotification[]>('/notifications', { params: { date: today(), time: '10:00' } })
    const key = (await due()).find((n) => n.type === 'FUND_PURCHASE')!.key
    await show(<FundDetail fundId={fundId} onGone={onGone} buy={{ amount: 2_000_000, accountId: bank.id, dismissKey: key }} />)

    expect(await screen.findByLabelText('Amount paid (fee included)')).toBeTruthy()
    expect(screen.getByLabelText('Amount paid (fee included)').props.value).toBe('2,000,000')
    expect(screen.getByLabelText(/^Matched on: /).props.accessibilityLabel).toContain(today().slice(0, 4))
    expect((await screen.findByLabelText('Bank (5,000,000đ)')).props.accessibilityState.selected).toBe(true)
    await fireEvent.changeText(screen.getByLabelText('Units received'), '100')
    await fireEvent.press(screen.getByText('Save buy'))

    await waitFor(async () => expect((await api<FundDetailData>(`/funds/${fundId}`)).trades).toMatchObject([{ date: today(), amount: 2_000_000, units: 100 }]))
    await waitFor(async () => expect((await due()).some((n) => n.key === key)).toBe(false))
    expect(reminder.fundId).toBe(fundId)
  })

  it('sets a monthly buy reminder', async () => {
    const { fundId } = await setUp()
    await show(<FundDetail fundId={fundId} onGone={onGone} />)
    await fireEvent.press(await screen.findByText('Set a reminder'))
    await fireEvent.changeText(screen.getByLabelText('Day of the month'), '5')
    await fireEvent.changeText(screen.getByLabelText('Amount'), '2000000')
    await fireEvent.press(screen.getByText('Save reminder'))

    expect(await screen.findByText('2,000,000đ on day 5 of each month')).toBeTruthy()
    expect((await api<Reminder[]>('/reminders')).filter((r) => r.fundId === fundId)).toMatchObject([{ type: 'FUND_PURCHASE', title: 'Buy VESAF', amount: 2_000_000, dayOfMonth: 5, fundId }])
  })
})

describe('the NAV fetch', () => {
  it('runs again on pull-to-refresh, and not after a buy', async () => {
    const { fundId } = await setUp()
    fmarketKnowsVesaf(22_000)
    await show(
      <>
        <FundsScreen />
        <FundDetail fundId={fundId} onGone={onGone} />
      </>,
    )
    expect(await screen.findAllByText(/^NAV 22,000đ on /)).toHaveLength(2)
    const calls = fmarket.mock.calls.length
    expect(calls).toBe(2)

    await fireEvent.press(screen.getByText('Record a buy'))
    await fireEvent.changeText(screen.getByLabelText('Amount paid (fee included)'), '2000000')
    await fireEvent.changeText(screen.getByLabelText('Units received'), '100')
    await fireEvent.press(screen.getByText('Save buy'))
    expect(await screen.findAllByText('100 units · cost 2,000,000đ')).toHaveLength(2)
    expect(fmarket).toHaveBeenCalledTimes(calls)

    const pull = screen.container.queryAll((node) => node.props.refreshControl !== undefined)[0]
    await act(() => pull.props.refreshControl.props.onRefresh())
    await waitFor(() => expect(fmarket).toHaveBeenCalledTimes(calls * 2))
  })
})

describe('the portfolio allocation', () => {
  const buyOutside = (fundId: number) => post(`/funds/${fundId}/trades`, { kind: 'BUY', date: today(), units: 100, amount: 2_000_000, accountId: null })
  const digiwealthCalls = () => digiwealth.mock.calls.length

  it('lists what the money in funds is invested in, at the value after the new NAV', async () => {
    const { fundId } = await setUp()
    await buyOutside(fundId)
    fmarketKnowsVesaf(22_000)
    await show(<FundList onOpen={onOpen} />)

    // 100 units at today's NAV of 22,000: ACB is 20% of 2,200,000.
    expect(await screen.findByText('440,000đ')).toBeTruthy()
    expect(screen.getByText('ACB')).toBeTruthy()
    expect(screen.getByText('Ngân hàng TMCP Á Châu')).toBeTruthy()
    expect(screen.getByText('Reports of September 2026')).toBeTruthy()
    expect(screen.getAllByText('Cash and equivalents').length).toBeGreaterThan(0)

    // Thirteen rows: ten until asked for all.
    expect(screen.queryByText('M10')).toBeNull()
    await fireEvent.press(screen.getByText('Show all'))
    expect(screen.getByText('M10')).toBeTruthy()
    await fireEvent.press(screen.getByText('Show less'))
    expect(screen.queryByText('M10')).toBeNull()
  })

  it('shows a fund its own portfolio, or says it has none', async () => {
    const { mio, fundId } = await setUp()
    await buyOutside(fundId)
    const vmmf = await post<{ id: number }>('/funds', { code: 'VMMF', name: 'Money market', accountId: mio.id })
    fmarketKnowsVesaf(22_000)
    await show(
      <>
        <FundDetail fundId={fundId} onGone={onGone} />
        <FundDetail fundId={vmmf.id} onGone={onGone} />
      </>,
    )
    expect(await screen.findByText('Report of September 2026')).toBeTruthy()
    expect(screen.getByText('ACB')).toBeTruthy()
    expect(screen.getByText('No portfolio data for this fund.')).toBeTruthy()
  })

  it('shows the copy kept on the phone when the source cannot be reached (AE4)', async () => {
    mockDisk.holdings = {
      revision: 'r0',
      checkedOn: '2000-01-01',
      reports: [
        {
          code: 'VESAF',
          period: '2026-08',
          holdings: [{ assetClass: 'STOCK', ticker: 'FPT', name: null, sector: null, units: 1, value: 1, percent: 100 }],
        },
      ],
    }
    digiwealth.mockRejectedValue(new TypeError('Network request failed'))
    const { fundId } = await setUp()
    await buyOutside(fundId)
    fmarketKnowsVesaf(22_000)
    await show(<FundList onOpen={onOpen} />)

    expect(await screen.findByText('FPT')).toBeTruthy()
    expect(screen.getByText('Reports of August 2026')).toBeTruthy()
    expect(screen.queryByText('Could not load the data')).toBeNull()
  })

  it('offers a retry when there is no copy yet and the source cannot be reached (AE4)', async () => {
    digiwealth.mockRejectedValue(new TypeError('Network request failed'))
    const { fundId } = await setUp()
    await buyOutside(fundId)
    fmarketKnowsVesaf(22_000)
    await show(<FundList onOpen={onOpen} />)

    expect(await screen.findByText('Could not load the data')).toBeTruthy()
    expect(screen.getByText('Try again')).toBeTruthy()
    expect(screen.getByText('VESAF')).toBeTruthy()
  })

  it('asks the source once a day, again on pull-to-refresh, and never after a buy', async () => {
    const { fundId } = await setUp()
    await buyOutside(fundId)
    fmarketKnowsVesaf(22_000)
    await show(
      <>
        <FundsScreen />
        <FundDetail fundId={fundId} onGone={onGone} />
      </>,
    )
    expect((await screen.findAllByText('ACB')).length).toBeGreaterThan(0)
    expect(digiwealthCalls()).toBe(3)
    expect(mockDisk.holdings?.checkedOn).toBe(today())

    await fireEvent.press(screen.getByText('Record a buy'))
    await fireEvent.changeText(screen.getByLabelText('Amount paid (fee included)'), '220000')
    await fireEvent.changeText(screen.getByLabelText('Units received'), '10')
    await fireEvent.press(screen.getByText('Save buy'))
    expect(await screen.findAllByText('110 units · cost 2,220,000đ')).toHaveLength(2)
    expect(digiwealthCalls()).toBe(3)

    // The day is already checked, yet pulling to refresh reads the manifest again.
    const pull = screen.container.queryAll((node) => node.props.refreshControl !== undefined)[0]
    await act(() => pull.props.refreshControl.props.onRefresh())
    await waitFor(() => expect(digiwealthCalls()).toBe(4))
  })

  it('asks nothing while no fund holds units, not even on pull-to-refresh', async () => {
    await setUp()
    fmarketKnowsVesaf(22_000)
    await show(<FundsScreen />)
    expect(await screen.findByText(/^NAV 22,000đ on /)).toBeTruthy()
    const pull = screen.container.queryAll((node) => node.props.refreshControl !== undefined)[0]
    await act(() => pull.props.refreshControl.props.onRefresh())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText('Portfolio allocation')).toBeNull()
    expect(digiwealthCalls()).toBe(0)
  })

  it('still shows a download it could not keep on the phone', async () => {
    mockDisk.holdingsFull = true
    const { fundId } = await setUp()
    await buyOutside(fundId)
    fmarketKnowsVesaf(22_000)
    await show(<FundList onOpen={onOpen} />)

    expect(await screen.findByText('440,000đ')).toBeTruthy()
    expect(screen.queryByText('Could not load the data')).toBeNull()
  })
})

describe('around the app', () => {
  it('shows no total assets on the dashboard without a fund', async () => {
    // The list beside it shows once the same funds query has answered.
    await show(
      <>
        <FundAssets />
        <FundList onOpen={onOpen} />
      </>,
    )
    expect(await screen.findByText('No investment account yet')).toBeTruthy()
    expect(screen.queryByText('Total assets')).toBeNull()
  })

  it('shows total assets and the unrealized gain on the dashboard once there is a fund', async () => {
    const { fundId } = await setUp()
    await post(`/funds/${fundId}/trades`, { kind: 'BUY', date: '2026-01-02', units: 100, amount: 2_000_000, accountId: null })
    await post('/funds/navs', { navs: [{ fundId, date: '2026-01-03', nav: 22_000 }] })
    await show(<FundAssets />)
    expect(await screen.findByText('Total assets')).toBeTruthy()
    expect(screen.getByText('7,200,000đ')).toBeTruthy()
    expect(screen.getByText('Unrealized gain + 200,000đ')).toBeTruthy()
  })

  it('lets a fund buy reminder be switched off or deleted, not edited', async () => {
    const { fundId } = await setUp()
    await post('/reminders', { type: 'FUND_PURCHASE', title: 'Buy VESAF', amount: 2_000_000, dayOfMonth: 5, fundId })
    await show(<RemindersScreen />)
    await fireEvent.press(await screen.findByLabelText('Edit reminder Buy VESAF'))

    expect(await screen.findByText(/^Change the amount, day and account on the fund's page/)).toBeTruthy()
    expect(screen.queryByLabelText('Amount')).toBeNull()
    expect(screen.queryByText('Category')).toBeNull()
    expect(screen.queryByText('Save changes')).toBeNull()
    expect(screen.getByText('Delete')).toBeTruthy()
  })
})
