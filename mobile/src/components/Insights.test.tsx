import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import { useAssetMix, useSpendingHabits } from '../api/hooks'
import { api } from '../api/client'
import { ThemeProvider } from '../lib/ThemeProvider'
import { AssetsView, HabitsView } from './Insights'
import { OverlayHost } from './overlay'

// The Habits and Assets groups of Statistics against the real API on a store kept in memory.
const mockDisk: { saved: string | null; api?: LocalApi } = { saved: null }
jest.mock('../api/local', () => ({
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

// Seeded ids: category 1 is an expense, 10 income; payment method 1.
const record = (type: 'EXPENSE' | 'INCOME', amount: number, date: string) =>
  api('/transactions', { method: 'POST', body: { type, amount, categoryId: type === 'EXPENSE' ? 1 : 10, paymentMethodId: 1, date } })

const range = { from: '2026-10-01', to: '2026-10-10' }

function Habits() {
  return <HabitsView habits={useSpendingHabits(range)} />
}

function Assets() {
  return <AssetsView mix={useAssetMix()} />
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

beforeEach(() => {
  mockDisk.saved = null
  mockDisk.api = undefined
})

describe('HabitsView', () => {
  it('says the daily average and the busiest day, then lists the largest expenses', async () => {
    // 2026-10-10 is a Saturday.
    await record('EXPENSE', 100_000, '2026-10-05')
    await record('EXPENSE', 400_000, '2026-10-10')
    await show(<Habits />)
    expect(await screen.findByText(/50,000đ a day on average over 10 days\. You spend the most on Saturdays\./)).toBeTruthy()
    expect(screen.getByLabelText('Saturday: 400,000đ, 1 transaction')).toBeTruthy()
    expect(screen.getByText('The 5 largest expenses')).toBeTruthy()
  })

  it('says there is nothing to show without expenses', async () => {
    await record('INCOME', 1_000_000, '2026-10-05')
    await show(<Habits />)
    expect(await screen.findByText('No transactions in this range')).toBeTruthy()
  })
})

describe('AssetsView', () => {
  it('shows the total as one part without accounts, and no funds or goals', async () => {
    await record('INCOME', 1_000_000, '2026-10-05')
    await show(<Assets />)
    expect(await screen.findByLabelText('Money: 1,000,000đ, 100%')).toBeTruthy()
    expect(screen.queryByText('Savings goals')).toBeNull()
  })
})
