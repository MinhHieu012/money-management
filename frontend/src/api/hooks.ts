import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DateRange } from '../lib/date'
import { nowTime, today } from '../lib/date'
import type { DownloadedFile } from './client'
import { api, apiDownload } from './client'
import type {
  Account,
  AccountInput,
  AppNotification,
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
  TransactionInput,
  TransactionPage,
  TransactionQuery,
  TransactionType,
  Transfer,
  TransferInput,
} from './types'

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
    staleTime: Infinity,
  })
}

export function useTransactions(query: TransactionQuery) {
  return useQuery({
    queryKey: ['transactions', query],
    queryFn: () => api<TransactionPage>('/transactions', { params: { ...query, withTotals: true } }),
    placeholderData: keepPreviousData,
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
    queryFn: () =>
      api<AppNotification[]>('/notifications', { params: { date: today(), time: nowTime() } }),
    refetchInterval: 60_000,
  })
}

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') })
}

// ---- Mutations --------------------------------------------------------------

/**
 * Almost every write changes totals somewhere else (a transaction moves the dashboard,
 * budgets and notifications), so a successful mutation simply refetches what is on screen.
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

// ---- Files ------------------------------------------------------------------
// Previews and downloads change nothing in the API, so they do not refetch anything.
// An import or a restore changes almost everything, so it goes through `useApiMutation`.

type ExcelUpload = ExcelImportOptions & { file: File }
type BackupUpload = { file: File; mode: RestoreMode }

const uploadExcel = (path: string, { file, ...params }: ExcelUpload) =>
  api<ExcelReport>(path, { method: 'POST', file, params })

const uploadBackup = (path: string, { file, mode }: BackupUpload) =>
  api<RestoreReport>(path, { method: 'POST', file, params: { mode } })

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

/** Fetches a file from the API; the caller saves it (see `lib/download.ts`). */
export const useDownload = () => useMutation({ mutationFn: download })
