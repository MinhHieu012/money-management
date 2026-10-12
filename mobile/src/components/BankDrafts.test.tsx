import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import { api } from '../api/client'
import { useSummary } from '../api/hooks'
import type { BankNotificationInput, Page, Transaction } from '../api/types'
import { setPref } from '../lib/storage'
import { ThemeProvider } from '../lib/ThemeProvider'
import { BankDrafts } from './BankDrafts'
import { OverlayHost } from './overlay'
import { T } from './ui'

// The list runs against the real API on a store kept in memory. The phone's inbox of bank
// notifications is the one thing replaced: it lives in native code.
const mockDisk: { saved: string | null; api?: LocalApi; failing: boolean } = { saved: null, failing: false }
jest.mock('../api/local', () => ({
  get localApi() {
    const { createLocalApi } = jest.requireActual<typeof import('../../../core/src')>('../../../core/src')
    return (mockDisk.api ??= createLocalApi({
      persistence: {
        load: async () => (mockDisk.saved === null ? null : (JSON.parse(mockDisk.saved) as Data)),
        save: async (data: Data) => {
          if (mockDisk.failing) throw new Error('disk full')
          mockDisk.saved = JSON.stringify(data)
        },
      },
      loadExcel: () => Promise.reject(new Error('Excel is not used here')),
    }))
  },
}))

const mockInbox: { items: BankNotificationInput[]; removed: number[] } = { items: [], removed: [] }
jest.mock('../lib/bankNotifications', () => ({
  bankName: (app: string) => app,
  capturedBetween: async () => mockInbox.items.filter((item) => !mockInbox.removed.includes(item.id)),
  removeCaptured: async (ids: number[]) => void mockInbox.removed.push(...ids),
}))

const arrived = { app: 'com.VCB', title: '', date: '2003-05-06', time: '09:30' }
const cafe = { ...arrived, id: 1, text: 'TK 1234 -50,000VND luc 06-05-2003 14:05. ND: CAFE' }
const taxi = { ...arrived, id: 2, text: 'TK 1234 -30,000VND. ND: TAXI' }
const salary = { ...arrived, id: 3, text: 'TK 1234 +1,500,000VND. ND: LUONG' }
const promo = { ...arrived, id: 4, text: 'Uu dai moi danh cho ban' }

const range = { from: '2003-05-01', to: '2003-05-31' }
const savedTransactions = async () => (await api<Page<Transaction>>('/transactions', { params: { sort: 'amount_asc' } })).data
const checked = (title: string) => screen.getByLabelText(`Select: ${title}`).props.accessibilityState.checked as boolean

/** Something else on screen that depends on transactions, to see it refresh after a save. */
function Spent() {
  const summary = useSummary({ from: '2000-01-01', to: '2004-12-31' })
  return <T>{summary.data ? `spent ${summary.data.expense}` : 'loading'}</T>
}

async function renderDrafts(...items: BankNotificationInput[]) {
  mockInbox.items = items
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <OverlayHost>
          <Spent />
          <BankDrafts range={range} />
        </OverlayHost>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await screen.findByText(/^spent \d/)
}

/** Gives the selected rows a category through the sheet. */
async function assign(category: string) {
  await fireEvent.press(screen.getByText('Set category or method'))
  await fireEvent.press(await screen.findByLabelText(category))
  await fireEvent.press(screen.getByText('Done'))
}

beforeEach(() => {
  setPref('lastPaymentMethodId', null)
  mockDisk.saved = null
  mockDisk.api = undefined
  mockDisk.failing = false
  mockInbox.removed = []
})

describe('BankDrafts', () => {
  it('shows what the API read from each notification', async () => {
    await renderDrafts(cafe, salary)
    expect(await screen.findByText('CAFE')).toBeTruthy()
    expect(screen.getByText(/50,000/)).toBeTruthy()
    expect(screen.getByText(/1,500,000/)).toBeTruthy()
    expect(checked('CAFE')).toBe(true)
    expect(checked('LUONG')).toBe(true)
  })

  it('leaves out of the selection what is already recorded and what has no amount', async () => {
    await api('/transactions', {
      method: 'POST',
      body: { type: 'EXPENSE', amount: 50000, categoryId: 1, paymentMethodId: 1, date: '2003-05-06', time: '14:05' },
    })
    await renderDrafts(cafe, promo)
    expect(await screen.findByText('Already recorded')).toBeTruthy()
    expect(checked('CAFE')).toBe(false)
    expect(screen.getByText('No amount')).toBeTruthy()
    expect(checked(promo.text)).toBe(false)
  })

  it('lets a row the API could not read be completed by hand', async () => {
    await renderDrafts(promo)
    await fireEvent.press(await screen.findByLabelText(`Edit: ${promo.text}`))
    await fireEvent.press(await screen.findByText('Expense'))
    await fireEvent.changeText(screen.getByLabelText('Amount'), '12000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.changeText(screen.getByLabelText('Note'), 'Banh mi')
    await fireEvent.press(screen.getByText('Done'))

    // Complete now, so it joins the selection and can be saved.
    expect(checked('Banh mi')).toBe(true)
    await fireEvent.press(screen.getByText('Save (1)'))
    expect(await screen.findByText('Saved: 1')).toBeTruthy()
    expect(await savedTransactions()).toMatchObject([
      { type: 'EXPENSE', amount: 12000, date: '2003-05-06', time: '09:30', note: 'Banh mi', category: { name: 'Ăn uống' } },
    ])
  })

  it('gives a category to the selected rows of its type only', async () => {
    await renderDrafts(cafe, taxi, salary)
    await screen.findByText('CAFE')
    await assign('Ăn uống')
    expect(screen.getAllByText(/Ăn uống/)).toHaveLength(2)
    expect(screen.getAllByText(/No category/)).toHaveLength(1)
  })

  it('saves nothing while a selected row has no category, and says which', async () => {
    await renderDrafts(cafe, taxi)
    await screen.findByText('CAFE')
    // Only the first row gets a category.
    await fireEvent.press(screen.getByLabelText('Select: TAXI'))
    await assign('Ăn uống')
    await fireEvent.press(screen.getByLabelText('Select: TAXI'))
    await fireEvent.press(screen.getByText('Save (2)'))

    expect(await screen.findByText('Choose a category')).toBeTruthy()
    expect(await savedTransactions()).toHaveLength(0)
    expect(mockInbox.removed).toEqual([])
    // What was set is still there.
    expect(screen.getAllByText(/Ăn uống/)).toHaveLength(1)
  })

  it('saves the selected rows in one write, takes them out of the inbox and refreshes the rest', async () => {
    await renderDrafts(cafe, taxi, promo)
    await screen.findByText('CAFE')
    await assign('Ăn uống')
    await fireEvent.press(screen.getByText('Save (2)'))

    expect(await screen.findByText('Saved: 2')).toBeTruthy()
    expect(await savedTransactions()).toMatchObject([
      { type: 'EXPENSE', amount: 30000, date: '2003-05-06', time: '09:30', note: 'TAXI', category: { name: 'Ăn uống' } },
      { type: 'EXPENSE', amount: 50000, date: '2003-05-06', time: '14:05', note: 'CAFE', category: { name: 'Ăn uống' } },
    ])
    expect(mockInbox.removed).toEqual([1, 2])
    expect(await screen.findByText('spent 80000')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('CAFE')).toBeNull())
    // The one that was not selected is still waiting.
    expect(screen.getByText(promo.text)).toBeTruthy()
  })

  it('keeps the inbox as it is when the save fails', async () => {
    await renderDrafts(cafe)
    await screen.findByText('CAFE')
    await assign('Ăn uống')
    mockDisk.failing = true
    await fireEvent.press(screen.getByText('Save (1)'))

    await waitFor(() => expect(screen.getByText('Save (1)').props).toBeTruthy())
    expect(mockInbox.removed).toEqual([])
    expect(screen.getByText('CAFE')).toBeTruthy()
  })

  it('discards the selected rows once confirmed', async () => {
    await renderDrafts(cafe, taxi)
    await screen.findByText('CAFE')
    await fireEvent.press(screen.getByLabelText('Select: TAXI'))
    await fireEvent.press(screen.getByText('Discard (1)'))
    await fireEvent.press(await screen.findByText('Discard'))

    await waitFor(() => expect(mockInbox.removed).toEqual([1]))
    await waitFor(() => expect(screen.queryByText('CAFE')).toBeNull())
    expect(screen.getByText('TAXI')).toBeTruthy()
    expect(await savedTransactions()).toHaveLength(0)
  })

  it('says so when nothing arrived in the range', async () => {
    await renderDrafts()
    expect(await screen.findByText('No bank notifications in this range')).toBeTruthy()
  })
})
