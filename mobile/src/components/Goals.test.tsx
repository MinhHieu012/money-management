import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import type { Data, LocalApi } from '../../../core/src'
import { api } from '../api/client'
import type { Goal, GoalDetail as GoalDetailData } from '../api/types'
import { today } from '../lib/date'
import { ThemeProvider } from '../lib/ThemeProvider'
import { GoalDetail, GoalList } from './Goals'
import { OverlayHost } from './overlay'

// The goal screens' content against the real API on a store kept in memory.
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

const trip = { name: 'Trip', targetAmount: 12_000_000, deadline: '2099-12-31' }
const createGoal = (body: object = trip) => api<{ id: number }>('/goals', { method: 'POST', body })
const contribute = (goalId: number, amount: number, note: string | null = null) =>
  api(`/goals/${goalId}/contributions`, { method: 'POST', body: { amount, date: today(), note } })
const savedGoal = (id: number) => api<GoalDetailData>(`/goals/${id}`, { params: { date: today() } })

// A confirmation or a second sheet is drawn over an open sheet, and two modal layers hide each
// other from the accessibility tree the queries read.
const hidden = { includeHiddenElements: true }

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

beforeEach(() => {
  mockDisk.saved = null
  mockDisk.api = undefined
  onOpen.mockClear()
  onGone.mockClear()
})

describe('GoalList', () => {
  it('invites a first goal when there is none', async () => {
    await show(<GoalList onOpen={onOpen} />)
    expect(await screen.findByText('No savings goals yet')).toBeTruthy()
  })

  it('says what is missing, then saves the goal and shows what to save', async () => {
    await show(<GoalList onOpen={onOpen} />)
    await fireEvent.press(await screen.findByText('Add goal'))
    await fireEvent.press(screen.getByText('Create goal'))
    expect(screen.getByText('Enter a name for the goal')).toBeTruthy()
    expect(screen.getByText('Enter the amount to reach')).toBeTruthy()
    expect(screen.getByText('Choose a deadline')).toBeTruthy()
    expect(await api<Goal[]>('/goals')).toEqual([])

    await fireEvent.changeText(screen.getByLabelText('Name'), ' Phone ')
    await fireEvent.changeText(screen.getByLabelText('Target amount'), '3000000')
    // The picker opens on today; taking it as it is makes this month the last one.
    await fireEvent.press(screen.getByLabelText(/^Deadline: /))
    await fireEvent.press(await screen.findByText('Done', hidden))
    await fireEvent.press(await screen.findByText('Create goal'))

    expect(await screen.findByText('Save 3,000,000đ this month to arrive on time')).toBeTruthy()
    expect(await api<Goal[]>('/goals')).toMatchObject([{ name: 'Phone', targetAmount: 3_000_000, deadline: today(), status: 'active' }])

    await fireEvent.press(screen.getByLabelText('Details and contributions: Phone'))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: 'Phone' }))
  })

  it('shows why a goal was refused and keeps what was typed', async () => {
    await createGoal()
    await show(<GoalList onOpen={onOpen} />)
    await fireEvent.press(await screen.findByText('Add goal'))
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Trip')
    await fireEvent.changeText(screen.getByLabelText('Target amount'), '500')
    await fireEvent.press(screen.getByLabelText(/^Deadline: /))
    await fireEvent.press(await screen.findByText('Done', hidden))
    await fireEvent.press(await screen.findByText('Create goal'))

    expect(await screen.findByText('There is already a goal with this name')).toBeTruthy()
    expect(screen.getByLabelText('Name').props.value).toBe('Trip')
    expect(await api<Goal[]>('/goals')).toHaveLength(1)
  })

  it('writes out that a goal is overdue and asks for no monthly amount', async () => {
    await createGoal({ ...trip, deadline: '2020-01-31' })
    await show(<GoalList onOpen={onOpen} />)
    expect(await screen.findByText('Overdue · 12,000,000đ to go')).toBeTruthy()
    expect(screen.queryByText(/^Save /)).toBeNull()
  })
})

describe('GoalDetail', () => {
  it('adds a contribution and shows the progress it made', async () => {
    const { id } = await createGoal()
    await show(<GoalDetail goalId={id} onGone={onGone} />)
    expect(await screen.findByText('No contributions yet.')).toBeTruthy()

    await fireEvent.press(screen.getByText('Add contribution'))
    await fireEvent.changeText(screen.getByLabelText('Amount'), '3000000')
    await fireEvent.changeText(screen.getByLabelText('Note'), 'Salary')
    await fireEvent.press(screen.getAllByText('Add contribution').at(-1)!)

    expect(await screen.findByText('9,000,000đ to go')).toBeTruthy()
    expect(screen.getByText(/· Salary$/)).toBeTruthy()
    expect((await savedGoal(id)).contributions).toMatchObject([{ amount: 3_000_000, date: today(), note: 'Salary' }])
  })

  it('deletes a contribution once that is confirmed', async () => {
    const { id } = await createGoal()
    await contribute(id, 3_000_000)
    await contribute(id, 1_000_000, 'Bonus')
    await show(<GoalDetail goalId={id} onGone={onGone} />)
    expect(await screen.findByText('8,000,000đ to go')).toBeTruthy()

    await fireEvent.press(screen.getByLabelText(/^Edit the contribution of 1,000,000đ/))
    await fireEvent.press(await screen.findByText('Delete'))
    await screen.findByText('Delete contribution?', hidden)
    await fireEvent.press(screen.getAllByText('Delete', hidden).at(-1)!)

    expect(await screen.findByText('9,000,000đ to go')).toBeTruthy()
    expect((await savedGoal(id)).saved).toBe(3_000_000)
  })

  it('leaves the goal and deletes it with its contributions', async () => {
    const { id } = await createGoal()
    await contribute(id, 3_000_000)
    await show(<GoalDetail goalId={id} onGone={onGone} />)

    await fireEvent.press(await screen.findByText('Edit goal'))
    await fireEvent.press(await screen.findByText('Delete goal'))
    expect(await screen.findByText(/"Trip" and its 1 contribution will be deleted/, hidden)).toBeTruthy()
    await fireEvent.press(screen.getByText('Delete', hidden))

    await waitFor(() => expect(onGone).toHaveBeenCalled())
    await waitFor(async () => expect(await api<Goal[]>('/goals')).toEqual([]))
  })
})
