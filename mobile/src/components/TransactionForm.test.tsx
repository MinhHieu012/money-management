import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import { api } from '../api/client'
import { useSummary } from '../api/hooks'
import type { Page, Transaction } from '../api/types'
import { setPref } from '../lib/storage'
import { ThemeProvider } from '../lib/ThemeProvider'
import { OverlayHost } from './overlay'
import type { TransactionFormProps } from './TransactionForm'
import { TransactionForm, transactionSchema, toTransactionInput } from './TransactionForm'
import { T } from './ui'

// The form runs against the real API; only where it keeps the data is replaced by memory,
// and each test gets a new copy of the API on an empty store.
const mockDisk: { saved: string | null; api?: LocalApi } = { saved: null }
jest.mock('../api/local', () => ({
  get localApi() {
    const { createLocalApi } = jest.requireActual<typeof import('../../../core/src')>('../../../core/src')
    return (mockDisk.api ??= createLocalApi({
      persistence: {
        load: async () => (mockDisk.saved === null ? null : (JSON.parse(mockDisk.saved) as Data)),
        save: async (data: Data) => {
          mockDisk.saved = JSON.stringify(data)
        },
      },
      loadExcel: () => Promise.reject(new Error('Excel is not used here')),
    }))
  },
}))

const savedTransactions = async () => (await api<Page<Transaction>>('/transactions')).data

/** Something else on screen that depends on transactions, to see it refresh after a save. */
function Spent() {
  const summary = useSummary({ from: '2000-01-01', to: '2004-12-31' })
  return <T>{summary.data ? `spent ${summary.data.expense}` : 'loading'}</T>
}

async function renderForm(onSaved = jest.fn(), props: Partial<TransactionFormProps> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <OverlayHost>
          <Spent />
          <TransactionForm
            // A fixed date inside the range `Spent` reads, whatever day the test runs.
            defaults={{ date: '2003-05-06' }}
            onSaved={onSaved}
            {...props}
          />
        </OverlayHost>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await screen.findByLabelText('Amount')
  await screen.findByText('spent 0')
  return onSaved
}

beforeEach(() => {
  setPref('lastPaymentMethodId', null)
  // An empty phone and a fresh copy of the API on top of it: the defaults of a first start.
  mockDisk.saved = null
  mockDisk.api = undefined
})

describe('transaction schema', () => {
  const valid = { type: 'EXPENSE', amount: 50000, categoryId: 1, paymentMethodId: 1, date: '2026-10-11', time: null, note: '' }

  it('accepts what the API accepts', () => {
    expect(transactionSchema.safeParse(valid).success).toBe(true)
  })

  it.each([
    [{ amount: undefined }, 'validation.amountRequired'],
    [{ amount: 0 }, 'validation.amountPositive'],
    [{ amount: 1_000_000_000_000 }, 'validation.amountTooLarge'],
    [{ categoryId: undefined }, 'transactions.errorCategory'],
    [{ date: '11/10/2026' }, 'transactions.errorDate'],
    [{ note: 'x'.repeat(256) }, 'transactions.errorNote'],
  ])('refuses %j', (patch, message) => {
    const result = transactionSchema.safeParse({ ...valid, ...patch })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toBe(message)
  })

  it('sends null instead of a blank note', () => {
    expect(toTransactionInput({ ...valid, type: 'EXPENSE', note: '   ' }).note).toBeNull()
    expect(toTransactionInput({ ...valid, type: 'EXPENSE', note: ' Lunch ' }).note).toBe('Lunch')
  })
})

describe('TransactionForm', () => {
  it('shows what is missing and saves nothing', async () => {
    const onSaved = await renderForm()
    await fireEvent.press(screen.getByText('Save transaction'))
    expect(await screen.findByText('Enter an amount')).toBeTruthy()
    expect(screen.getByText('Choose a category')).toBeTruthy()
    expect(await savedTransactions()).toHaveLength(0)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('saves the amount as an integer and refreshes what depends on it', async () => {
    const onSaved = await renderForm()

    await fireEvent.changeText(screen.getByLabelText('Amount'), '150,000')
    // The field shows grouped digits, the form holds the number.
    expect(screen.getByLabelText('Amount').props.value).toBe('150,000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    // The method is chosen in a sheet opened from its line.
    await fireEvent.press(screen.getByLabelText(/^Payment method: /))
    await fireEvent.press(await screen.findByLabelText('Ngân hàng'))
    await fireEvent.changeText(screen.getByLabelText('Note'), ' Lunch ')
    await fireEvent.press(screen.getByText('Save transaction'))

    const expected = {
      type: 'EXPENSE',
      amount: 150000,
      date: '2003-05-06',
      category: { name: 'Ăn uống' },
      paymentMethod: { name: 'Ngân hàng' },
      note: 'Lunch',
    }
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved.mock.calls[0][0]).toMatchObject(expected)
    expect(await screen.findByText('Transaction added')).toBeTruthy()
    // What the form reported as saved is what the API now holds, on "disk" too.
    expect(await savedTransactions()).toMatchObject([expected])
    expect((JSON.parse(mockDisk.saved ?? '{}') as Data).transactions).toHaveLength(1)
    // The save invalidated the cache, so the total on screen was read again.
    expect(await screen.findByText('spent 150000')).toBeTruthy()
  })

  it('keeps the form open and reports the reason when the save is refused', async () => {
    const onSaved = await renderForm()
    await fireEvent.changeText(screen.getByLabelText('Amount'), '20000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    // The category is archived elsewhere while the form is open.
    await api('/categories/1/archive', { method: 'POST' })
    await fireEvent.press(screen.getByText('Save transaction'))

    expect(await screen.findByText('The category is archived')).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.queryByText('Transaction added')).toBeNull()
    expect(await savedTransactions()).toHaveLength(0)
    // What was typed is still there to correct.
    expect(screen.getByLabelText('Amount').props.value).toBe('20,000')
  })

  it('offers the seven most used categories first and the rest on request', async () => {
    await api('/transactions', { method: 'POST', body: { type: 'EXPENSE', amount: 1000, categoryId: 6, paymentMethodId: 1, date: '2026-10-01' } })
    await renderForm()
    await screen.findByLabelText('Giải trí')
    expect(screen.queryByLabelText('Tiết kiệm / đầu tư')).toBeNull()
    await fireEvent.press(screen.getByText('2 more'))
    expect(screen.getByLabelText('Tiết kiệm / đầu tư')).toBeTruthy()
  })

  it('adds the quick amounts to what is typed', async () => {
    await renderForm()
    await fireEvent.changeText(screen.getByLabelText('Amount'), '5000')
    await fireEvent.press(screen.getByLabelText('+50,000'))
    await fireEvent.press(screen.getByLabelText('+10,000'))
    expect(screen.getByLabelText('Amount').props.value).toBe('65,000')
  })

  it('saves and starts the next one in the same form', async () => {
    const onSaved = await renderForm()
    await fireEvent.changeText(screen.getByLabelText('Amount'), '30000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByText('Save and add another'))

    await waitFor(async () => expect(await savedTransactions()).toHaveLength(1))
    expect(onSaved).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByLabelText('Amount').props.value).toBe(''))
    expect(screen.getByLabelText('Ăn uống').props.accessibilityState.checked).toBe(false)
  })

  describe('with a step before saving', () => {
    const fillIn = async () => {
      await fireEvent.changeText(screen.getByLabelText('Amount'), '30000')
      await fireEvent.press(screen.getByLabelText('Ăn uống'))
    }

    it('saves nothing and keeps the values when the step says no', async () => {
      const beforeSave = jest.fn(async () => false)
      const onSaved = await renderForm(jest.fn(), { beforeSave })
      await fillIn()
      await fireEvent.press(screen.getByText('Save transaction'))

      await waitFor(() => expect(beforeSave).toHaveBeenCalledWith(expect.objectContaining({ amount: 30000 })))
      expect(onSaved).not.toHaveBeenCalled()
      expect(await savedTransactions()).toHaveLength(0)
      expect(screen.getByLabelText('Amount').props.value).toBe('30,000')
    })

    it('saves as usual when the step says yes, under the label it was given', async () => {
      const onSaved = await renderForm(jest.fn(), { beforeSave: async () => true, submitLabel: 'Transfer' })
      await fillIn()
      await fireEvent.press(screen.getByText('Transfer'))

      await waitFor(() => expect(onSaved).toHaveBeenCalled())
      expect(await savedTransactions()).toEqual([expect.objectContaining({ amount: 30000 })])
    })

    it('does not run the step while the form is not valid', async () => {
      const beforeSave = jest.fn(async () => true)
      await renderForm(jest.fn(), { beforeSave })
      await fireEvent.press(screen.getByText('Save transaction'))

      expect(await screen.findByText('Choose a category')).toBeTruthy()
      expect(beforeSave).not.toHaveBeenCalled()
    })

    it('cannot be pressed while the screen locks it', async () => {
      const beforeSave = jest.fn(async () => true)
      await renderForm(jest.fn(), { beforeSave, submitDisabled: true })
      await fillIn()
      await fireEvent.press(screen.getByText('Save transaction'))

      expect(beforeSave).not.toHaveBeenCalled()
      expect(await savedTransactions()).toHaveLength(0)
    })
  })
})
