import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { capturedBetween, removeCaptured } from '../lib/bankNotifications'
import type { DateRange } from '../lib/date'
import { nowTime, today } from '../lib/date'
import type { DownloadedFile } from './client'
import { api, apiDownload } from './client'
import type {
  Account,
  AccountInput,
  AppNotification,
  BankDraft,
  BudgetMonth,
  Category,
  CategoryStats,
  ExcelExportQuery,
  ExcelImportOptions,
  ExcelReport,
  Goal,
  GoalContribution,
  GoalContributionInput,
  GoalDetail,
  GoalInput,
  Granularity,
  PaymentMethod,
  PaymentQr,
  PaymentQrTransfer,
  PickedFile,
  Reminder,
  ReminderInput,
  RestoreMode,
  RestoreReport,
  Settings,
  SpendingPace,
  Summary,
  Timeseries,
  Totals,
  Transaction,
  TransactionFilter,
  TransactionInput,
  TransactionPage,
  TransactionQuery,
  TransactionType,
  Transfer,
  TransferInput,
} from './types'

// Every request the app makes. The same endpoints, query keys and refetch rule as the web
// app's hooks, so both apps show the numbers the API computed.

// ---- Queries ----------------------------------------------------------------

export function useCategories(options: { type?: TransactionType; includeArchived?: boolean; sort?: 'usage' } = {}) {
  return useQuery({
    queryKey: ['categories', options],
    queryFn: () => api<Category[]>('/categories', { params: options }),
  })
}

export function usePaymentMethods() {
  return useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => api<PaymentMethod[]>('/payment-methods'),
  })
}

/** One page of transactions (the latest few on the dashboard). */
export function useTransactions(query: TransactionQuery) {
  return useQuery({
    queryKey: ['transactions', query],
    queryFn: () => api<TransactionPage>('/transactions', { params: { ...query, withTotals: true } }),
    placeholderData: keepPreviousData,
  })
}

const LIST_PAGE_SIZE = 30

/** The transaction history, loaded a page at a time as the list is scrolled. */
export function useTransactionList(filter: TransactionFilter) {
  return useInfiniteQuery({
    queryKey: ['transactions', 'list', filter],
    queryFn: ({ pageParam }) =>
      api<TransactionPage>('/transactions', { params: { ...filter, page: pageParam, pageSize: LIST_PAGE_SIZE, withTotals: true } }),
    initialPageParam: 1,
    getNextPageParam: ({ meta }) => (meta.page * meta.pageSize < meta.total ? meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
  })
}

export function useTransaction(id: number | undefined) {
  return useQuery({
    queryKey: ['transactions', 'one', id],
    queryFn: () => api<Transaction>(`/transactions/${id}`),
    enabled: id !== undefined,
  })
}

export function useSummary(range: DateRange) {
  return useQuery({
    queryKey: ['statistics', 'summary', range],
    queryFn: () => api<Summary>('/statistics/summary', { params: { ...range } }),
    placeholderData: keepPreviousData,
  })
}

/** The balance of everything recorded so far, whatever month is on screen. */
export function useBalance() {
  return useQuery({
    queryKey: ['statistics', 'balance'],
    queryFn: () => api<Totals>('/statistics/balance'),
  })
}

export function useCategoryStats(range: DateRange, type: TransactionType = 'EXPENSE') {
  return useQuery({
    queryKey: ['statistics', 'categories', range, type],
    queryFn: () => api<CategoryStats>('/statistics/categories', { params: { ...range, type } }),
    placeholderData: keepPreviousData,
  })
}

export function useTimeseries(range: DateRange, granularity: Granularity) {
  return useQuery({
    queryKey: ['statistics', 'timeseries', range, granularity],
    queryFn: () => api<Timeseries>('/statistics/timeseries', { params: { ...range, granularity } }),
    placeholderData: keepPreviousData,
  })
}

/** A month's spending day by day against its overall budget. */
export function useSpendingPace(month: string) {
  return useQuery({
    queryKey: ['statistics', 'pace', month, today()],
    queryFn: () => api<SpendingPace>('/statistics/pace', { params: { month, date: today() } }),
    placeholderData: keepPreviousData,
  })
}

export function useBudgets(month: string) {
  return useQuery({
    queryKey: ['budgets', month, today()],
    // With the day, each budget says how its month is paced.
    queryFn: () => api<BudgetMonth>('/budgets', { params: { month, date: today() } }),
    placeholderData: keepPreviousData,
  })
}

export function useAccounts() {
  return useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('/accounts') })
}

export function useTransfers(accountId?: number) {
  return useQuery({ queryKey: ['transfers', accountId], queryFn: () => api<Transfer[]>('/transfers', { params: { accountId } }) })
}

// A goal is further along or overdue depending on the day, so the request says which day it is.
export function useGoals() {
  return useQuery({ queryKey: ['goals'], queryFn: () => api<Goal[]>('/goals', { params: { date: today() } }) })
}

export function useGoal(id: number) {
  return useQuery({ queryKey: ['goals', id], queryFn: () => api<GoalDetail>(`/goals/${id}`, { params: { date: today() } }) })
}

export function useReminders() {
  return useQuery({ queryKey: ['reminders'], queryFn: () => api<Reminder[]>('/reminders') })
}

/** Due reminders and budget alerts, re-checked every minute while the app is open. */
export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    // The API is told what "now" is here, so the answer follows the phone's clock.
    queryFn: () => api<AppNotification[]>('/notifications', { params: { date: today(), time: nowTime() } }),
    refetchInterval: 60_000,
  })
}

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') })
}

// ---- Mutations --------------------------------------------------------------

/**
 * Almost every write changes totals somewhere else (a transaction moves the dashboard,
 * budgets and notifications), so a successful mutation refetches what is mounted. Nothing is
 * updated optimistically: the screen changes only after the write has been saved.
 */
function useApiMutation<TVariables, TResult = unknown>(fn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

const remove = (path: string) => api<void>(path, { method: 'DELETE' })

export const useCreateTransaction = () =>
  useApiMutation((body: TransactionInput) => api<Transaction>('/transactions', { method: 'POST', body }))

export const useUpdateTransaction = () =>
  useApiMutation(({ id, ...body }: Partial<TransactionInput> & { id: number }) =>
    api<Transaction>(`/transactions/${id}`, { method: 'PATCH', body }),
  )

export const useDeleteTransaction = () => useApiMutation((id: number) => remove(`/transactions/${id}`))

export const useRestoreTransaction = () =>
  useApiMutation((id: number) => api<Transaction>(`/transactions/${id}/restore`, { method: 'POST' }))

export type CategoryInput = Pick<Category, 'name' | 'type' | 'icon' | 'color'>

export const useCreateCategory = () =>
  useApiMutation((body: CategoryInput) => api<Category>('/categories', { method: 'POST', body }))

export const useUpdateCategory = () =>
  useApiMutation(({ id, ...body }: Omit<CategoryInput, 'type'> & { id: number }) =>
    api<Category>(`/categories/${id}`, { method: 'PATCH', body }),
  )

export const useArchiveCategory = () =>
  useApiMutation(({ id, archived }: { id: number; archived: boolean }) =>
    api<Category>(`/categories/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST' }),
  )

export const useDeleteCategory = () =>
  useApiMutation(({ id, reassignTo }: { id: number; reassignTo?: number }) =>
    api<void>(`/categories/${id}`, { method: 'DELETE', params: { reassignTo } }),
  )

export const useCreateBudget = () =>
  useApiMutation((body: { month: string; categoryId?: number | null; amount: number }) =>
    api('/budgets', { method: 'POST', body }),
  )

export const useUpdateBudget = () =>
  useApiMutation(({ id, amount }: { id: number; amount: number }) =>
    api(`/budgets/${id}`, { method: 'PATCH', body: { amount } }),
  )

export const useDeleteBudget = () => useApiMutation((id: number) => remove(`/budgets/${id}`))

export const useCopyBudgets = () =>
  useApiMutation((body: { fromMonth: string; toMonth: string }) =>
    api<{ copied: number }>('/budgets/copy', { method: 'POST', body }),
  )

export const useCreateAccount = () => useApiMutation((body: AccountInput) => api<Account>('/accounts', { method: 'POST', body }))

export const useUpdateAccount = () =>
  useApiMutation(({ id, ...body }: Partial<AccountInput> & { id: number }) => api<Account>(`/accounts/${id}`, { method: 'PATCH', body }))

export const useDeleteAccount = () => useApiMutation((id: number) => remove(`/accounts/${id}`))

export const useCreateTransfer = () => useApiMutation((body: TransferInput) => api<Transfer>('/transfers', { method: 'POST', body }))

export const useUpdateTransfer = () =>
  useApiMutation(({ id, ...body }: Partial<TransferInput> & { id: number }) => api<Transfer>(`/transfers/${id}`, { method: 'PATCH', body }))

export const useDeleteTransfer = () => useApiMutation((id: number) => remove(`/transfers/${id}`))

export const useCreateGoal = () => useApiMutation((body: GoalInput) => api('/goals', { method: 'POST', body }))

export const useUpdateGoal = () =>
  useApiMutation(({ id, ...body }: Partial<GoalInput> & { id: number }) => api(`/goals/${id}`, { method: 'PATCH', body }))

export const useDeleteGoal = () => useApiMutation((id: number) => remove(`/goals/${id}`))

export const useAddGoalContribution = () =>
  useApiMutation(({ goalId, ...body }: GoalContributionInput & { goalId: number }) =>
    api<GoalContribution>(`/goals/${goalId}/contributions`, { method: 'POST', body }),
  )

export const useUpdateGoalContribution = () =>
  useApiMutation(({ goalId, id, ...body }: Partial<GoalContributionInput> & { goalId: number; id: number }) =>
    api<GoalContribution>(`/goals/${goalId}/contributions/${id}`, { method: 'PATCH', body }),
  )

export const useDeleteGoalContribution = () =>
  useApiMutation(({ goalId, id }: { goalId: number; id: number }) => remove(`/goals/${goalId}/contributions/${id}`))

export const useCreateReminder = () =>
  useApiMutation((body: ReminderInput) => api<Reminder>('/reminders', { method: 'POST', body }))

export const useUpdateReminder = () =>
  useApiMutation(({ id, ...body }: Partial<Omit<ReminderInput, 'type'>> & { id: number }) =>
    api<Reminder>(`/reminders/${id}`, { method: 'PATCH', body }),
  )

export const useDeleteReminder = () => useApiMutation((id: number) => remove(`/reminders/${id}`))

export const useDismissNotification = () =>
  useApiMutation((key: string) => api<void>('/notifications/dismiss', { method: 'POST', body: { key } }))

export const useUpdateSettings = () =>
  useApiMutation((body: Partial<Pick<Settings, 'budgetThresholds' | 'openingBalance'>>) =>
    api<Settings>('/settings', { method: 'PATCH', body }),
  )

// ---- Bank notifications -----------------------------------------------------
// The phone keeps the notifications (lib/bankNotifications.ts); the API reads them into
// drafts and, later, saves the ones the user kept.

/** As many as one request may carry. */
const DRAFTS_PER_REQUEST = 500

/** The bank notifications that arrived in a range of days, each read into a draft transaction. */
export function useBankDrafts(range: DateRange) {
  return useQuery({
    queryKey: ['bank-notifications', range],
    queryFn: async () => {
      // ponytail: the oldest 500 of the range; the rest show once these are saved or discarded.
      const items = (await capturedBetween(range.from, range.to)).slice(0, DRAFTS_PER_REQUEST)
      if (items.length === 0) return []
      return (await api<{ items: BankDraft[] }>('/bank-notifications/preview', { method: 'POST', body: { items } })).items
    },
  })
}

/** Saves every row in one write, or none, then takes them out of the phone's inbox. */
export const useSaveBankDrafts = () =>
  useApiMutation(async (rows: { id: number; input: TransactionInput }[]) => {
    const result = await api<{ created: number }>('/transactions/bulk', { method: 'POST', body: { items: rows.map((row) => row.input) } })
    // The transactions are saved whatever happens next. A row the inbox fails to drop comes
    // back in the list; the screen shows it unselected so it is not saved twice.
    await removeCaptured(rows.map((row) => row.id)).catch(() => {})
    return result
  })

export const useDiscardBankDrafts = () => useApiMutation((ids: number[]) => removeCaptured(ids))

// ---- Files ------------------------------------------------------------------
// Previews and downloads change nothing, so they do not refetch anything.
// An import or a restore changes almost everything, so it goes through `useApiMutation`.

type ExcelUpload = ExcelImportOptions & { file: PickedFile }
type BackupUpload = { file: PickedFile; mode: RestoreMode }

const uploadExcel = (path: string, { file, ...params }: ExcelUpload) =>
  api<ExcelReport>(path, { method: 'POST', file, params })

const uploadBackup = (path: string, { file, mode }: BackupUpload) =>
  api<RestoreReport>(path, { method: 'POST', file, params: { mode } })

/** Reads a scanned payment code; it writes nothing, so nothing is refetched afterwards. */
export const usePaymentQrPreview = () =>
  useMutation({ mutationFn: (code: string) => api<PaymentQr>('/payment-qr/preview', { method: 'POST', body: { code } }) })

/** The scanned code rebuilt for the amount and note chosen; it writes nothing either. */
export const usePaymentQrTransfer = () =>
  useMutation({
    mutationFn: (body: { code: string; amount: number; note: string | null }) =>
      api<PaymentQrTransfer>('/payment-qr/transfer', { method: 'POST', body }),
  })

export const useExcelPreview = () =>
  useMutation({ mutationFn: (variables: ExcelUpload) => uploadExcel('/data/excel/preview', variables) })

export const useExcelImport = () => useApiMutation((variables: ExcelUpload) => uploadExcel('/data/excel/import', variables))

export const useBackupPreview = () =>
  useMutation({ mutationFn: (variables: BackupUpload) => uploadBackup('/data/backup/preview', variables) })

export const useBackupRestore = () =>
  useApiMutation((variables: BackupUpload) => uploadBackup('/data/backup/restore', variables))

export type Download =
  | { kind: 'template' }
  | { kind: 'backup' }
  | { kind: 'excel'; query: ExcelExportQuery }
  | ({ kind: 'excelErrors' } & ExcelUpload)

function download(request: Download): Promise<DownloadedFile> {
  switch (request.kind) {
    case 'template':
      return apiDownload('/data/excel/template')
    case 'backup':
      return apiDownload('/data/backup')
    case 'excel':
      return apiDownload('/data/excel/export', { params: { ...request.query } })
    case 'excelErrors':
      return apiDownload('/data/excel/errors', {
        method: 'POST',
        file: request.file,
        params: { createMissing: request.createMissing, importDuplicates: request.importDuplicates, replace: request.replace },
      })
  }
}

/** Fetches a file from the API; the caller saves or shares it (see `lib/files.ts`). */
export const useDownload = () => useMutation({ mutationFn: download })
