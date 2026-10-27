import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { latestReports, type HoldingsCache } from '../../../core/src/lib/digiwealth'
import { fundMatchKey } from '../../../core/src/lib/fund-allocation'
import { BANK_NOTIFICATIONS_SUPPORTED, capturedBetween, removeCaptured } from '../lib/bankNotifications'
import type { DateRange } from '../lib/date'
import { nowTime, today } from '../lib/date'
import type { DownloadedFile } from './client'
import { api, apiDownload, fetchFundNavs, refreshFundNavHistory, refreshFundReports, refreshMarketIndexes } from './client'
import type {
  Account,
  AccountInput,
  AppNotification,
  AssetMix,
  BankDraft,
  BudgetMonth,
  Category,
  CategoryComparison,
  CategoryStats,
  ChartMode,
  ChartRange,
  SpendingHabits,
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
  Goal,
  GoalContribution,
  GoalContributionInput,
  GoalDetail,
  GoalInput,
  Granularity,
  IndexCode,
  NavInput,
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

export function useSpendingHabits(range: DateRange) {
  return useQuery({
    queryKey: ['statistics', 'habits', range],
    queryFn: () => api<SpendingHabits>('/statistics/habits', { params: { ...range } }),
    placeholderData: keepPreviousData,
  })
}

export function useAssetMix() {
  return useQuery({ queryKey: ['statistics', 'assets', today()], queryFn: () => api<AssetMix>('/statistics/assets', { params: { date: today() } }) })
}

/** Each category's spending next to the period before it, the largest change first. */
export function useCategoryComparison(range: DateRange) {
  return useQuery({
    queryKey: ['statistics', 'categories', 'compare', range],
    queryFn: () => api<CategoryComparison>('/statistics/categories/compare', { params: { ...range } }),
    placeholderData: keepPreviousData,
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

/** Fetching NAVs is the app's one request out; mutations never refetch it (see `useApiMutation`). */
const NAV_FETCH_KEY = 'fundNavFetch'
const FUND_REPORTS_KEY = 'fundReports'
const NAV_HISTORY_KEY = 'fundNavHistory'
const MARKET_INDEXES_KEY = 'marketIndexes'
/** Reads that copy public figures onto the phone: a write never repeats them. */
const DOWNLOADS = new Set<unknown>([NAV_FETCH_KEY, FUND_REPORTS_KEY, NAV_HISTORY_KEY, MARKET_INDEXES_KEY])
/** Set by `refresh()` for the next read of the reports; module-wide because every view of them shares one query. */
let forceReports = false
let forceNavHistory = false
let forceIndexes = false

/**
 * Reads the latest NAVs from Fmarket and records the ones found. It runs each time the funds
 * screen opens and on pull-to-refresh, never in the background, and reloads the funds only when
 * a NAV changed. Answers which codes Fmarket does not list and whether the read failed.
 */
export function useFundNavFetch() {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: [NAV_FETCH_KEY],
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { funds } = await api<FundList>('/funds')
      const result = await fetchFundNavs(
        funds.map((fund) => fund.code),
        today(),
      )
      const navs = result.navs.flatMap((found) => {
        const fund = funds.find((f) => f.code === found.code)
        return fund ? [{ fundId: fund.id, date: found.date, nav: found.nav, source: 'AUTO' as const }] : []
      })
      if (navs.length > 0) {
        const { changed } = await api<{ changed: number }>('/funds/navs', { method: 'POST', body: { navs } })
        if (changed > 0) await queryClient.invalidateQueries({ queryKey: ['funds'] })
      }
      return { unavailable: result.unavailable, error: result.error }
    },
  })
}

/**
 * The fund portfolio reports kept on the phone, checked against their source when the funds screen
 * opens (at most once a day) and when `refresh()` asks. Writes skip it, like the NAV fetch. With no
 * copy kept yet, a failed read is an error to retry; with one, that copy is shown.
 */
export function useFundReports(enabled: boolean) {
  const query = useQuery({
    queryKey: [FUND_REPORTS_KEY],
    staleTime: 0,
    refetchOnWindowFocus: false,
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
 * What the money in funds is invested in, from the reports kept on the phone. Its key starts with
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
 * closes, and the portfolio reports, each kept on the phone and checked at most once a day.
 * `refresh()` (pull to refresh) checks all three again. The NAV and index reads never fail: the
 * copy kept, or none, comes back with the reason, so the fund's own figures show whatever the indexes do.
 */
export function useFundInsightSources(code: string | undefined) {
  const navs = useQuery({
    queryKey: [NAV_HISTORY_KEY, code],
    staleTime: 0,
    refetchOnWindowFocus: false,
    enabled: code !== undefined,
    queryFn: () => {
      const forced = forceNavHistory
      forceNavHistory = false
      return refreshFundNavHistory(code!, today(), forced)
    },
  })
  const indexes = useQuery({
    queryKey: [MARKET_INDEXES_KEY],
    staleTime: 0,
    refetchOnWindowFocus: false,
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

/** The bodies the insight endpoints take from the copies kept on the phone. */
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
    // The fund downloads go to the network: a write must not send those requests again.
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

export const useSaveNav = () =>
  useApiMutation((nav: NavInput) => api<{ changed: number }>('/funds/navs', { method: 'POST', body: { navs: [nav] } }))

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

/** How many bank notifications wait in the phone's inbox, for a badge; 0 where there is no inbox. */
export function useBankInboxCount() {
  return useQuery({
    queryKey: ['bank-notifications', 'count'],
    queryFn: async () => (BANK_NOTIFICATIONS_SUPPORTED ? (await capturedBetween('2000-01-01', today())).length : 0),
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
