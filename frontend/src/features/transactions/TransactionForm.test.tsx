import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TransactionForm } from './TransactionForm'

const CATEGORIES = [
  { id: 1, name: 'Ăn uống', type: 'EXPENSE', icon: '🍜', color: '#F97316', archived: false },
  { id: 2, name: 'Lương', type: 'INCOME', icon: '💼', color: '#22C55E', archived: false },
]
const METHODS = [
  { id: 10, name: 'Tiền mặt', icon: '💵' },
  { id: 11, name: 'Ngân hàng', icon: '🏦' },
]

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  if (url.includes('/categories')) return json(CATEGORIES)
  if (url.includes('/payment-methods')) return json(METHODS)
  if (url.includes('/transactions') && init?.method === 'POST') {
    return json({ id: 99, ...(JSON.parse(String(init.body)) as object) })
  }
  return new Response('{}', { status: 404 })
})

function posts() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
}

function renderForm() {
  const onSaved = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <TransactionForm onSaved={onSaved} onCancel={() => {}} />
    </QueryClientProvider>,
  )
  return { onSaved, user: userEvent.setup() }
}

describe('TransactionForm', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockClear()
    vi.stubGlobal('fetch', fetchMock)
  })

  it('explains what is missing instead of sending an incomplete transaction', async () => {
    const { user, onSaved } = renderForm()
    await user.click(await screen.findByRole('button', { name: 'Lưu giao dịch' }))

    expect(await screen.findByText('Nhập số tiền')).toBeInTheDocument()
    expect(screen.getByText('Chọn một danh mục')).toBeInTheDocument()
    expect(screen.getByLabelText('Số tiền')).toHaveAttribute('aria-invalid', 'true')
    expect(posts()).toHaveLength(0)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('formats the amount while typing and saves an integer', async () => {
    const { user, onSaved } = renderForm()
    const amount = await screen.findByLabelText('Số tiền')
    await user.type(amount, '1500000')
    expect(amount).toHaveValue('1.500.000')

    await user.click(screen.getByRole('radio', { name: /Ăn uống/ }))
    await user.click(screen.getByRole('radio', { name: /Ngân hàng/ }))
    await user.type(screen.getByLabelText('Ghi chú'), '  Ăn tối với bạn bè ')
    await user.click(screen.getByRole('button', { name: 'Lưu giao dịch' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
    const [, init] = posts()[0]
    expect(JSON.parse(String(init?.body))).toMatchObject({
      type: 'EXPENSE',
      amount: 1_500_000,
      categoryId: 1,
      paymentMethodId: 11,
      note: 'Ăn tối với bạn bè',
    })
  })

  it('offers only the categories of the chosen type', async () => {
    const { user } = renderForm()
    await user.click(await screen.findByRole('radio', { name: /Ăn uống/ }))
    await user.click(screen.getByRole('radio', { name: 'Khoản thu' }))

    expect(screen.queryByRole('radio', { name: /Ăn uống/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Lương/ })).not.toBeChecked()
  })
})
