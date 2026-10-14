// Shapes of the JSON the API returns. Amounts are integers in VND.

export type TransactionType = 'EXPENSE' | 'INCOME'

export interface CategoryRef {
  id: number
  name: string
  icon: string
  color: string
}

export interface Category extends CategoryRef {
  type: TransactionType
  archived: boolean
}

export interface PaymentMethod {
  id: number
  name: string
  icon: string
}

export interface Transaction {
  id: number
  type: TransactionType
  amount: number
  date: string
  time: string | null
  note: string | null
  category: CategoryRef
  paymentMethod: PaymentMethod
  createdAt: string
  updatedAt: string
}

export interface TransactionInput {
  type: TransactionType
  amount: number
  categoryId: number
  paymentMethodId: number
  date: string
  time?: string | null
  note?: string | null
}

/** A notification the phone collected from a bank app, as it is sent for a preview */
export interface BankNotificationInput {
  /** The phone's id for it */
  id: number
  app: string
  title: string
  text: string
  date: string
  time: string
}

/** What the API read from one notification; a field the text does not state is null */
export interface BankDraft {
  id: number
  app: string
  text: string
  type: TransactionType | null
  amount: number | null
  date: string
  time: string
  note: string | null
  /** A transaction with this type, amount, date and time is already recorded */
  duplicate: boolean
}

/** Why one row of `POST /transactions/bulk` was refused; `row` counts from 1 */
export interface BulkRowError {
  row: number
  messages: string[]
}

export type TransactionSort ='date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'

export interface TransactionQuery {
  page?: number
  pageSize?: number
  from?: string
  to?: string
  type?: TransactionType
  categoryId?: number
  paymentMethodId?: number
  q?: string
  sort?: TransactionSort
}

export interface Page<T> {
  data: T[]
  meta: { page: number; pageSize: number; total: number }
}

export interface Totals {
  income: number
  expense: number
  balance: number
}

export interface Summary extends Totals {
  from: string
  to: string
  previous: Totals & { from: string; to: string }
  /** Percent change versus the previous period; null when that period was empty */
  change: { income: number | null; expense: number | null; balance: number | null }
}

export interface CategoryStatItem {
  category: CategoryRef
  amount: number
  count: number
  percent: number
}

export interface CategoryStats {
  type: TransactionType
  total: number
  items: CategoryStatItem[]
}

export type Granularity = 'day' | 'month'

export interface SeriesPoint {
  period: string
  income: number
  expense: number
}

export interface Timeseries {
  granularity: Granularity
  points: SeriesPoint[]
}

export type BudgetStatus = 'ok' | 'warning' | 'exceeded'

export interface Budget {
  id: number
  month: string
  category: CategoryRef | null
  amount: number
  spent: number
  /** Negative once the budget is exceeded */
  remaining: number
  percent: number
  status: BudgetStatus
  reachedThreshold: number | null
}

export interface BudgetMonth {
  month: string
  thresholds: number[]
  overall: Budget | null
  categories: Budget[]
}

export type GoalStatus = 'active' | 'completed' | 'overdue'

/** A savings goal with where it stands on the day asked about. */
export interface Goal {
  id: number
  name: string
  targetAmount: number
  /** YYYY-MM-DD */
  deadline: string
  saved: number
  /** Never below zero */
  remaining: number
  percent: number
  status: GoalStatus
  /** Calendar months left, this one included; only while the goal is active */
  monthsLeft: number | null
  /** What to save each month to arrive on time; only while the goal is active */
  monthlyAmount: number | null
  contributionCount: number
}

export interface GoalContribution {
  id: number
  amount: number
  /** YYYY-MM-DD */
  date: string
  note: string | null
}

export interface GoalDetail extends Goal {
  /** Newest first */
  contributions: GoalContribution[]
}

export type GoalInput = Pick<Goal, 'name' | 'targetAmount' | 'deadline'>
export type GoalContributionInput = Omit<GoalContribution, 'id'>

export type ReminderType = 'DAILY' | 'RECURRING_PAYMENT'

export interface Reminder {
  id: number
  type: ReminderType
  title: string
  time: string | null
  amount: number | null
  dayOfMonth: number | null
  category: CategoryRef | null
  enabled: boolean
}

export interface ReminderInput {
  type: ReminderType
  title: string
  time?: string | null
  amount?: number | null
  dayOfMonth?: number | null
  categoryId?: number | null
  enabled?: boolean
}

export interface AppNotification {
  key: string
  type: 'DAILY_REMINDER' | 'RECURRING_PAYMENT' | 'BUDGET_ALERT'
  severity: 'info' | 'warning' | 'danger'
  title: string
  message: string
  data: Record<string, string | number | null>
}

export interface Settings {
  currency: string
  budgetThresholds: number[]
  /** The money there was before the first recorded transaction */
  openingBalance: number
}

export interface ExcelImportOptions {
  /** Create the categories and payment methods the file names when they do not exist yet */
  createMissing: boolean
  /** Import a row even when the same transaction already exists */
  importDuplicates: boolean
}

export type ExcelCells = Record<'type' | 'amount' | 'category' | 'date' | 'time' | 'paymentMethod' | 'note', string>

/** What the API found in an Excel file. `imported` is set once the rows have been written. */
export interface ExcelReport {
  sheet: string
  total: number
  valid: number
  errors: number
  duplicates: number
  toImport: number
  imported?: number
  newCategories: { name: string; type: TransactionType }[]
  newPaymentMethods: string[]
  /** Rows with errors and duplicate rows, with the reason in the language of the request */
  issues: { row: number; kind: 'error' | 'duplicate'; cells: ExcelCells; messages: string[] }[]
  issuesOmitted: number
  sample: { row: number; cells: ExcelCells }[]
}

export type TransactionFilter = Omit<TransactionQuery, 'page' | 'pageSize'>

export interface ExcelExportQuery extends TransactionFilter {
  scope?: 'transactions' | 'all'
}

export type RestoreMode = 'replace' | 'merge'

export const RESTORE_ENTITIES = ['categories', 'paymentMethods', 'transactions', 'budgets', 'reminders', 'goals', 'goalContributions', 'accounts', 'transfers'] as const
export type RestoreEntity = (typeof RESTORE_ENTITIES)[number]

export interface RestoreCount {
  inFile: number
  add: number
  skip: number
  /** Skipped records whose details differ from the one kept */
  conflicts: number
  remove: number
}

/** What a restore will do (preview) or did (restore); the two have the same shape. */
export interface RestoreReport {
  mode: RestoreMode
  version: number
  exportedAt: string
  counts: Record<RestoreEntity, RestoreCount>
}
