import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import { api } from '../api/client'
import type { Account, GoalDetail as GoalDetailData, Page, Transaction } from '../api/types'
import { today } from '../lib/date'
import { setPref } from '../lib/storage'
import { ThemeProvider } from '../lib/ThemeProvider'
import { AccountsView } from './Accounts'
import { GoalDetail } from './Goals'
import { OverlayHost } from './overlay'
import { TransactionForm } from './TransactionForm'

// The accounts screen's content, and the forms that choose an account, against the real API
// on a store kept in memory.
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

// A confirmation is drawn over an open sheet, and two modal layers hide each other from the
// accessibility tree the queries read.
const hidden = { includeHiddenElements: true }

const balances = async () => Object.fromEntries((await api<Account[]>('/accounts')).map((account) => [account.name, account.balance]))

/** A bank account (default, id 1) holding 4,000,000 and a wallet (id 2) holding 300,000. */
async function bankAndWallet() {
  await api('/accounts', { method: 'POST', body: { name: 'Bank', type: 'BANK', openingBalance: 4_000_000 } })
  await api('/accounts', { method: 'POST', body: { name: 'Wallet', type: 'E_WALLET', openingBalance: 300_000 } })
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
  setPref('lastPaymentMethodId', null)
  mockDisk.saved = null
  mockDisk.api = undefined
})

describe('AccountsView', () => {
  it('gives the first account everything there was, and makes it the default', async () => {
    await api('/settings', { method: 'PATCH', body: { openingBalance: 1_000_000 } })
    await show(<AccountsView />)
    expect(await screen.findByText('No accounts yet')).toBeTruthy()

    await fireEvent.press(screen.getByText('Add account'))
    await fireEvent.press(await screen.findByText('Create account'))
    expect(screen.getByText('Enter a name for the account')).toBeTruthy()
    expect(await api<Account[]>('/accounts')).toEqual([])

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Bank')
    await fireEvent.press(screen.getByText('Create account'))
    expect(await screen.findByText('Bank account · Default')).toBeTruthy()
    expect(screen.getByText('1,000,000đ')).toBeTruthy()
    expect(await api<Account[]>('/accounts')).toMatchObject([{ name: 'Bank', isDefault: true, balance: 1_000_000 }])
  })

  it('moves money between two accounts, and shows why a transfer is refused', async () => {
    await bankAndWallet()
    await show(<AccountsView />)
    await fireEvent.press(await screen.findByText('Transfer money'))

    // From the default account to the other one, as the form opens.
    await fireEvent.changeText(await screen.findByLabelText('Amount'), '5000000')
    await fireEvent.press(screen.getByText('Transfer'))
    expect(await screen.findByText(/"Bank" does not hold enough/)).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 4_000_000, Wallet: 300_000 })

    await fireEvent.changeText(screen.getByLabelText('Amount'), '1000000')
    await fireEvent.press(screen.getByText('Transfer'))
    expect(await screen.findByText('1,300,000đ')).toBeTruthy()
    expect(await screen.findByText('Bank → Wallet')).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 3_000_000, Wallet: 1_300_000 })
  })

  it('deletes an account once that is confirmed, and gives what it held to the default', async () => {
    await bankAndWallet()
    await show(<AccountsView />)

    await fireEvent.press(await screen.findByLabelText('Edit account Wallet'))
    await fireEvent.press(await screen.findByText('Delete'))
    expect(await screen.findByText(/will move to "Bank"/, hidden)).toBeTruthy()
    await fireEvent.press(screen.getAllByText('Delete', hidden).at(-1)!)

    expect(await screen.findByText('4,300,000đ')).toBeTruthy()
    expect(await balances()).toEqual({ Bank: 4_300_000 })
  })

  it('keeps the default account while there is another one', async () => {
    await bankAndWallet()
    await show(<AccountsView />)
    await fireEvent.press(await screen.findByLabelText('Edit account Bank'))
    await fireEvent.press(await screen.findByText('Delete'))
    expect(await screen.findByText('Make another account the default before deleting this one.')).toBeTruthy()
    expect(await api<Account[]>('/accounts')).toHaveLength(2)
  })
})

describe('forms that choose an account', () => {
  it('saves a transaction in the account chosen, and refuses more than the account holds', async () => {
    await bankAndWallet()
    const onSaved = jest.fn()
    await show(<TransactionForm defaults={{ date: '2003-05-06' }} onSaved={onSaved} />)

    await fireEvent.changeText(await screen.findByLabelText('Amount'), '500000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByLabelText(/^Account: /))
    await fireEvent.press(await screen.findByLabelText('Wallet'))
    await fireEvent.press(screen.getByText('Save transaction'))
    expect(await screen.findByText(/"Wallet" does not hold enough/)).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()

    await fireEvent.changeText(screen.getByLabelText('Amount'), '100000')
    await fireEvent.press(screen.getByText('Save transaction'))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect((await api<Page<Transaction>>('/transactions')).data).toMatchObject([{ amount: 100_000, account: { name: 'Wallet' } }])
    expect(await balances()).toEqual({ Bank: 4_000_000, Wallet: 200_000 })
  })

  it('moves the money of a goal contribution from the account chosen', async () => {
    await bankAndWallet()
    const { id } = await api<{ id: number }>('/goals', { method: 'POST', body: { name: 'Trip', targetAmount: 5_000_000, deadline: '2099-12-31', accountId: 2 } })
    await show(<GoalDetail goalId={id} onGone={jest.fn()} />)
    expect(await screen.findByText(/kept in Wallet/)).toBeTruthy()

    await fireEvent.press(screen.getByText('Add contribution'))
    await fireEvent.changeText(await screen.findByLabelText('Amount'), '2000000')
    await fireEvent.press(screen.getAllByText('Add contribution').at(-1)!)

    expect(await screen.findByText('3,000,000đ to go')).toBeTruthy()
    expect(await screen.findByText(/from Bank/)).toBeTruthy()
    expect((await api<GoalDetailData>(`/goals/${id}`, { params: { date: today() } })).contributions).toMatchObject([{ amount: 2_000_000, fromAccount: { name: 'Bank' } }])
    expect(await balances()).toEqual({ Bank: 2_000_000, Wallet: 2_300_000 })
  })
})
