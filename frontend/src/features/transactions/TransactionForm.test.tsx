import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import type { Page, Transaction } from '../../api/types'
import { TransactionForm } from './TransactionForm'

// The form runs against the real API and the real storage code; only IndexedDB itself is
// an in-memory one, because jsdom has none.
const savedTransactions = async () => (await api<Page<Transaction>>('/transactions')).data

function renderForm() {
  const onSaved = vi.fn()
  const onCancel = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <TransactionForm onSaved={onSaved} onCancel={onCancel} />
    </QueryClientProvider>,
  )
  return { onSaved, onCancel, user: userEvent.setup() }
}

describe('TransactionForm', () => {
  beforeEach(() => {
    localStorage.clear()
    // An empty browser and a fresh copy of the API on top of it: the defaults of a first start.
    globalThis.indexedDB = new IDBFactory()
    vi.resetModules()
  })

  it('explains what is missing instead of saving an incomplete transaction', async () => {
    const { user, onSaved } = renderForm()
    await user.click(await screen.findByRole('button', { name: 'Lưu giao dịch' }))

    expect(await screen.findByText('Nhập số tiền')).toBeInTheDocument()
    expect(screen.getByText('Chọn một danh mục')).toBeInTheDocument()
    expect(screen.getByLabelText('Số tiền')).toHaveAttribute('aria-invalid', 'true')
    expect(await savedTransactions()).toHaveLength(0)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('formats the amount while typing and saves an integer', async () => {
    const { user, onSaved } = renderForm()
    const amount = await screen.findByLabelText('Số tiền')
    await user.type(amount, '1500000')
    expect(amount).toHaveValue('1.500.000')

    await user.click(screen.getByRole('radio', { name: /Ăn uống/ }))
    // The method last used is offered alone until asked to change it.
    await user.click(screen.getByRole('button', { name: 'Đổi phương thức' }))
    await user.click(screen.getByRole('radio', { name: /Ngân hàng/ }))
    // The time and the note wait behind "Chi tiết".
    await user.click(screen.getByText('Chi tiết'))
    await user.type(screen.getByLabelText('Ghi chú'), '  Ăn tối với bạn bè ')
    await user.click(screen.getByRole('button', { name: 'Lưu giao dịch' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
    const expected = {
      type: 'EXPENSE',
      amount: 1_500_000,
      category: { name: 'Ăn uống' },
      paymentMethod: { name: 'Ngân hàng' },
      note: 'Ăn tối với bạn bè',
    }
    expect(onSaved.mock.calls[0][0]).toMatchObject(expected)
    // What the form reported as saved is what the API now holds.
    expect(await savedTransactions()).toMatchObject([expected])
  })

  it('offers only the categories of the chosen type', async () => {
    const { user } = renderForm()
    await user.click(await screen.findByRole('radio', { name: /Ăn uống/ }))
    await user.click(screen.getByRole('radio', { name: 'Khoản thu' }))

    expect(screen.queryByRole('radio', { name: /Ăn uống/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Lương/ })).not.toBeChecked()
  })

  it('offers the five most used categories first and the rest on request', async () => {
    await api('/transactions', { method: 'POST', body: { type: 'EXPENSE', amount: 1000, categoryId: 6, paymentMethodId: 1, date: '2026-10-01' } })
    const { user } = renderForm()
    const categories = () => within(screen.getByRole('group', { name: 'Danh mục' })).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent)
    await screen.findByRole('radio', { name: /Giải trí/ })
    // Giải trí was used, so it comes first; the next four follow in the usual order.
    expect(categories()).toEqual(['Giải trí', 'Ăn uống', 'Đi lại', 'Nhà ở', 'Mua sắm'])
    expect(screen.queryByRole('radio', { name: /Giáo dục/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thêm 4' }))
    expect(screen.getByRole('radio', { name: /Giáo dục/ })).toBeInTheDocument()
  })

  it('saves and starts the next one in the same form', async () => {
    const { user, onSaved } = renderForm()
    await user.type(await screen.findByLabelText('Số tiền'), '30000')
    await user.click(screen.getByRole('radio', { name: /Ăn uống/ }))
    await user.click(screen.getByRole('button', { name: 'Lưu và thêm tiếp' }))

    await vi.waitFor(async () => expect(await savedTransactions()).toHaveLength(1))
    expect(onSaved).not.toHaveBeenCalled()
    // Ready for the next one: no amount, no category, the amount field focused.
    await vi.waitFor(() => expect(screen.getByLabelText('Số tiền')).toHaveValue(''))
    expect(screen.getByLabelText('Số tiền')).toHaveFocus()
    expect(screen.getByRole('radio', { name: /Ăn uống/ })).not.toBeChecked()
  })
})
