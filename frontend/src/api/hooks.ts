import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { latestReports, type HoldingsCache } from '../../../core/src/lib/digiwealth'
import { fundMatchKey } from '../../../core/src/lib/fund-allocation'
import type { DateRange } from '../lib/date'
import { nowTime, today } from '../lib/date'
import type { DownloadedFile } from './client'
import { api, apiDownload, fetchFundNavs, refreshFundNavHistory, refreshFundReports, refreshMarketIndexes } from './client'
import type {
  Account,
  AccountInput,
  AppNotification,
  AssetMix,
  BudgetMonth,
  Category,
  CategoryComparison,
  CategoryStats,
  ChartMode,
  ChartRange,
  ExcelExportQuery,
  ExcelImportOptions,
  ExcelReport,
  Fund,
  FundAllocation,
  FundDetail,
  FundInput,
  FundList,
  FundMetrics,
  FundPerformance,
  FundPortfolio,
  FundTrade,
  FundTradeInput,
  NavInput,
  Goal,
  GoalContribution,
  GoalContributionInput,
  GoalDetail,
  GoalInput,
  Granularity,
  IndexCode,
  PaymentMethod,
  Reminder,
  ReminderInput,
  RestoreMode,
  RestoreReport,
  Settings,
  SpendingHabits,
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

const NAV_FETCH = 'fundNavFetch'
const FUND_REPORTS = 'fundReports'
const NAV_HISTORY = 'fundNavHistory'
const MARKET_INDEXES = 'marketIndexes'
/** Reads that copy public figures onto this device: a write never repeats them. */
const DOWNLOADS = new Set<unknown>([NAV_FETCH, FUND_REPORTS, NAV_HISTORY, MARKET_INDEXES])
/** Set by `refresh()` for the next read of the reports; module-wide because every view of them shares one query. */
let forceReports = false
let forceNavHistory = false
let forceIndexes = false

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

/** Each category's spending next to the period before it, the largest change first. */
export function useCategoryComparison(range: DateRange) {
  return useQuery({
    queryKey: ['statistics', 'categories', 'compare', range],
    queryFn: () => api<CategoryComparison>('/statistics/categories/compare', { params: { ...range } }),
    placeholderData: keepPreviousData,
  })
}

/** How the expenses of a range were spent: per day, by weekday, the largest and the payment methods. */
export function useSpendingHabits(range: DateRange) {
  return useQuery({
    queryKey: ['statistics', 'habits', range],
    queryFn: () => api<SpendingHabits>('/statistics/habits', { params: { ...range } }),
    placeholderData: keepPreviousData,
  })
}

/** Where the money is now. */
export function useAssetMix() {
  return useQuery({ queryKey: ['statistics', 'assets', today()], queryFn: () => api<AssetMix>('/statistics/assets', { params: { date: today() } }) })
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

export function useFunds() {
  return useQuery({ queryKey: ['funds'], queryFn: () => api<FundList>('/funds') })
}

export function useFund(id: number) {
  return useQuery({ queryKey: ['funds', id], queryFn: () => api<FundDetail>(`/funds/${id}`) })
}

/**
 * Reads the latest NAVs from Fmarket and records the ones found. It runs each time the funds
 * page opens and when asked again, never in the background: writes skip it (`useApiMutation`).
 * The funds are reloaded only when a NAV actually changed.
 */
export function useFundNavFetch(funds: Pick<Fund, 'id' | 'code'>[]) {
  const queryClient = useQueryClient()
  const codes = funds.map((fund) => fund.code)
  return useQuery({
    queryKey: [NAV_FETCH, codes],
    staleTime: 0,
    enabled: codes.length > 0,
    queryFn: async () => {
      const result = await fetchFundNavs(codes, today())
      const navs: NavInput[] = result.navs.map((nav) => ({
        fundId: funds.find((fund) => fund.code === nav.code)!.id,
        date: nav.date,
        nav: nav.nav,
        source: 'AUTO',
      }))
      if (navs.length > 0) {
        const { changed } = await api<{ changed: number }>('/funds/navs', { method: 'POST', body: { navs } })
        if (changed > 0) await queryClient.invalidateQueries({ queryKey: ['funds'] })
      }
      return result
    },
  })
}

/**
 * The fund portfolio reports kept on this device, checked against their source when the funds page
 * opens (at most once a day) and when `refresh()` asks. Writes skip it, like the NAV fetch. With no
 * copy kept yet, a failed read is an error to retry; with one, that copy is shown.
 */
export function useFundReports(enabled: boolean) {
  const query = useQuery({
    queryKey: [FUND_REPORTS],
    staleTime: 0,
    enabled,
    queryFn: async () => {
      const forced = forceReports
      forceReports = false
      const result = await refreshFundReports(today(), forced)
      if (!result.cache) throw new Error(result.error ?? '')
      return { cache: result.cache, error: result.error }
    },
  })
  // refetch() runs even while the query is disabled, so a pull with nothing to show asks nothing.
  const refresh = async () => {
    if (!enabled) return
    forceReports = true
    await query.refetch()
  }
  return { query, refresh }
}

/**
 * What the money in funds is invested in, from the reports kept on this device. Its key starts with
 * `funds`, so a new NAV or any write recomputes it with the fund values.
 */
export function useFundAllocation(funds: Pick<Fund, 'code'>[], cache: HoldingsCache | undefined) {
  const codes = funds.map((fund) => fund.code)
  const keys = new Set(codes.map(fundMatchKey))
  return useQuery({
    queryKey: ['funds', 'allocation', cache?.revision, codes],
    enabled: cache !== undefined,
    placeholderData: keepPreviousData,
    // Only the newest report of each fund held is sent; the copy keeps every month of every fund.
    queryFn: () =>
      api<FundAllocation>('/funds/allocation', {
        method: 'POST',
        body: { reports: latestReports(cache!.reports).filter((report) => keys.has(fundMatchKey(report.code))) },
      }),
  })
}

/**
 * What the fund insights read from outside: the fund's whole NAV history, the VN-Index and VN30
 * closes, and the portfolio reports, each kept on this device and checked at most once a day.
 * `refresh()` checks all three again. The NAV and index reads never fail: the copy kept, or none,
 * comes back with the reason, so the fund's own figures show whatever the indexes do.
 */
export function useFundInsightSources(code: string | undefined) {
  const navs = useQuery({
    queryKey: [NAV_HISTORY, code],
    staleTime: 0,
    enabled: code !== undefined,
    queryFn: () => {
      const forced = forceNavHistory
      forceNavHistory = false
      return refreshFundNavHistory(code!, today(), forced)
    },
  })
  const indexes = useQuery({
    queryKey: [MARKET_INDEXES],
    staleTime: 0,
    queryFn: () => {
      const forced = forceIndexes
      forceIndexes = false
      return refreshMarketIndexes(today(), forced)
    },
  })
  const reports = useFundReports(code !== undefined)
  const refresh = async () => {
    forceNavHistory = true
    forceIndexes = true
    await Promise.all([navs.refetch(), indexes.refetch(), reports.refresh()])
  }
  return { navs, indexes, reports: reports.query, refresh }
}

type InsightSources = ReturnType<typeof useFundInsightSources>

/** The bodies the insight endpoints take from the copies kept on this device. */
const historyBody = (sources: InsightSources) => ({
  navs: sources.navs.data?.cache?.points ?? [],
  indexes: sources.indexes.data?.cache?.series ?? null,
})
const sourcesVersion = (sources: InsightSources) => [sources.navs.dataUpdatedAt, sources.indexes.dataUpdatedAt]

/** The price chart. `range` null asks for the default range. Its key starts with `funds`, so a new NAV redraws it. */
export function useFundPerformance(
  fundId: number,
  sources: InsightSources,
  options: { range: ChartRange | { from: string; to: string } | null; mode: ChartMode; compare: IndexCode[] },
) {
  return useQuery({
    queryKey: ['funds', fundId, 'performance', ...sourcesVersion(sources), options],
    enabled: !sources.navs.isPending && !sources.indexes.isPending,
    placeholderData: keepPreviousData,
    queryFn: () => api<FundPerformance>(`/funds/${fundId}/performance`, { method: 'POST', body: { ...historyBody(sources), ...options } }),
  })
}

export function useFundMetrics(fundId: number, sources: InsightSources) {
  return useQuery({
    queryKey: ['funds', fundId, 'metrics', ...sourcesVersion(sources)],
    enabled: !sources.navs.isPending && !sources.indexes.isPending,
    queryFn: () => api<FundMetrics>(`/funds/${fundId}/metrics`, { method: 'POST', body: historyBody(sources) }),
  })
}

/** The month tables, sector columns and the holdings table of `period` (the newest when null). */
export function useFundPortfolio(fundId: number, code: string | undefined, sources: InsightSources, period: string | null) {
  const cache = sources.reports.data?.cache
  return useQuery({
    queryKey: ['funds', fundId, 'portfolio', sources.reports.dataUpdatedAt, period],
    enabled: cache !== undefined && code !== undefined,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const key = fundMatchKey(code!)
      // The endpoint takes up to 60 months, the newest.
      const reports = cache!.reports
        .filter((report) => fundMatchKey(report.code) === key)
        .sort((a, b) => (a.period < b.period ? 1 : -1))
        .slice(0, 60)
      return api<FundPortfolio>(`/funds/${fundId}/portfolio`, { method: 'POST', body: { reports, period } })
    },
  })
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
 * The one exception is the NAV read from Fmarket: a write must not send it out again.
 */
function useApiMutation<TVariables, TResult = unknown>(fn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ predicate: (query) => !DOWNLOADS.has(query.queryKey[0]) }),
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

export const useCreateFund = () => useApiMutation((body: FundInput) => api<Fund>('/funds', { method: 'POST', body }))

export const useUpdateFund = () =>
  useApiMutation(({ id, ...body }: Partial<FundInput> & { id: number }) => api<Fund>(`/funds/${id}`, { method: 'PATCH', body }))

export const useDeleteFund = () => useApiMutation((id: number) => remove(`/funds/${id}`))

export const useAddFundTrade = () =>
  useApiMutation(({ fundId, ...body }: FundTradeInput & { fundId: number }) =>
    api<FundTrade>(`/funds/${fundId}/trades`, { method: 'POST', body }),
  )

export const useUpdateFundTrade = () =>
  useApiMutation(({ fundId, id, ...body }: Partial<Omit<FundTradeInput, 'kind'>> & { fundId: number; id: number }) =>
    api<FundTrade>(`/funds/${fundId}/trades/${id}`, { method: 'PATCH', body }),
  )

export const useDeleteFundTrade = () =>
  useApiMutation(({ fundId, id }: { fundId: number; id: number }) => remove(`/funds/${fundId}/trades/${id}`))

/** NAVs entered by hand. */
export const useSaveNav = () =>
  useApiMutation((nav: Omit<NavInput, 'source'>) =>
    api<{ changed: number }>('/funds/navs', { method: 'POST', body: { navs: [{ ...nav, source: 'MANUAL' }] } }),
  )

export const useDeleteNav = () => useApiMutation(({ fundId, id }: { fundId: number; id: number }) => remove(`/funds/${fundId}/navs/${id}`))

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
