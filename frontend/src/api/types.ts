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

export type TransactionSort = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'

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
}
