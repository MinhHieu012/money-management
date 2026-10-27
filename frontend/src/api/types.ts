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

export type AccountType = 'CASH' | 'BANK' | 'E_WALLET' | 'INVESTMENT' | 'SAVINGS' | 'OTHER'
export const ACCOUNT_TYPES: AccountType[] = ['CASH', 'BANK', 'E_WALLET', 'INVESTMENT', 'SAVINGS', 'OTHER']

export interface AccountRef {
  id: number
  name: string
  type: AccountType
}

/** Where money is kept, with what it holds now. Exactly one account is the default once there is any. */
export interface Account extends AccountRef {
  openingBalance: number
  isDefault: boolean
  /** Savings or investment: the expense category whose budget counts the money put in */
  categoryId: number | null
  /** May be below zero only for records from before accounts */
  balance: number
}

export interface AccountInput {
  name: string
  type: AccountType
  /** Left out for the first account, it takes over the opening balance the app had */
  openingBalance?: number
  isDefault?: boolean
  categoryId?: number | null
}

/** Money moved between two accounts: never income, never an expense. */
export interface Transfer {
  id: number
  from: AccountRef
  to: AccountRef
  amount: number
  /** YYYY-MM-DD */
  date: string
  note: string | null
  /** The goal whose contribution made this transfer; it is then changed through that contribution */
  goal: { id: number; name: string } | null
  /** The fund whose buy or sell made this transfer; it is then changed through that trade */
  fund: { id: number; code: string; kind: FundTradeKind } | null
}

export interface TransferInput {
  fromAccountId: number
  toAccountId: number
  amount: number
  date: string
  note?: string | null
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
  /** Absent while there is no account */
  account?: AccountRef
  createdAt: string
  updatedAt: string
}

export interface TransactionInput {
  type: TransactionType
  amount: number
  categoryId: number
  paymentMethodId: number
  /** Left out, the transaction goes to the default account */
  accountId?: number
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

/** What `POST /payment-qr/preview` read from a VietQR transfer code */
export interface PaymentQr {
  bin: string
  /** The bank's short name, or its BIN when the API does not know the bank */
  bankName: string
  accountNumber: string
  amount: number | null
  name: string | null
  /** The transfer content the code carries */
  note: string | null
}

/** `POST /payment-qr/transfer`: the scanned code rebuilt for the amount (and note) chosen */
export interface PaymentQrTransfer {
  code: string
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
  accountId?: number
  q?: string
  sort?: TransactionSort
}

export interface Page<T> {
  data: T[]
  meta: { page: number; pageSize: number; total: number }
}

/** Income and expense of one day of a transaction list, counting the matches on every page */
export interface DayTotal {
  date: string
  income: number
  expense: number
  balance: number
}

/** A page of transactions with the totals of every match and of each day on the page. */
export interface TransactionPage extends Page<Transaction> {
  totals: Totals
  days: DayTotal[]
}

export interface Totals {
  income: number
  expense: number
  balance: number
}

export interface Summary extends Totals {
  from: string
  to: string
  /** The share of the income kept, in percent (negative when spending passed it); null without income */
  savingsRate: number | null
  previous: Totals & { from: string; to: string; savingsRate: number | null }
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

export interface CategoryChange {
  category: CategoryRef
  current: number
  previous: number
  /** current − previous */
  change: number
  /** Percent change; null when the category had nothing in the previous period */
  percent: number | null
}

export interface CategoryComparison {
  from: string
  to: string
  type: TransactionType
  previous: { from: string; to: string }
  /** The largest change first, up or down */
  items: CategoryChange[]
}

/** How the expenses of a period were spent */
export interface SpendingHabits {
  from: string
  to: string
  days: number
  total: number
  dailyAverage: number
  /** Monday 1 to Sunday 7; null without expenses */
  busiestWeekday: number | null
  weekdays: { weekday: number; amount: number; count: number; percent: number }[]
  /** The five largest expenses */
  largest: Transaction[]
  /** Most used first */
  paymentMethods: { paymentMethod: { id: number; name: string; icon: string }; amount: number; count: number; percent: number }[]
}

/** Where the money is, now */
export interface AssetMix {
  total: number
  /** By account type, an investment account at what its funds are worth; `type` is null without accounts */
  types: { type: AccountType | null; amount: number; percent: number }[]
  funds: { capital: number; value: number; unrealized: number; realized: number; percent: number | null } | null
  goals: { count: number; completed: number; saved: number; target: number; percent: number } | null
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
  /** What one period averaged over the range, empty periods included */
  average: { income: number; expense: number }
}

export interface PacePoint {
  date: string
  /** Spent from the 1st to this day; null after the day asked about */
  spent: number | null
  /** The overall budget spent evenly; null without one */
  budget: number | null
  /** From the day asked about: spending the daily allowance each day */
  projected: number | null
}

export interface SpendingPace {
  month: string
  budget: number | null
  dailyAllowance: number | null
  points: PacePoint[]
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
  /** Asked for with a day: null when that day is not in the budget's month */
  pace?: BudgetPace | null
}

/** How a budget stands on the day asked about, for the month that day is in */
export interface BudgetPace {
  /** Days still to spend in, today included */
  daysLeft: number
  /** What can be spent each of those days to end the month on budget */
  dailyAllowance: number
  /** Where spending would be today at an even pace, in percent */
  expectedPercent: number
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
  /** The account that keeps the money of the goal; absent for a goal from before accounts */
  account?: AccountRef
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
  /** The account the money came from, when the contribution moved money */
  fromAccount?: AccountRef
}

export interface GoalDetail extends Goal {
  /** Newest first */
  contributions: GoalContribution[]
}

export type GoalInput = Pick<Goal, 'name' | 'targetAmount' | 'deadline'> & { accountId?: number }
export type GoalContributionInput = Omit<GoalContribution, 'id' | 'fromAccount'> & { fromAccountId?: number }

export type ReminderType = 'DAILY' | 'RECURRING_PAYMENT' | 'FUND_PURCHASE'

export interface Reminder {
  id: number
  type: ReminderType
  title: string
  time: string | null
  amount: number | null
  dayOfMonth: number | null
  category: CategoryRef | null
  enabled: boolean
  /** FUND_PURCHASE only: the fund to buy and the account it is paid from */
  fundId?: number
  accountId?: number | null
}

export interface ReminderInput {
  type: ReminderType
  title: string
  time?: string | null
  amount?: number | null
  dayOfMonth?: number | null
  categoryId?: number | null
  enabled?: boolean
  fundId?: number
  accountId?: number | null
}

export interface AppNotification {
  key: string
  type: 'DAILY_REMINDER' | 'RECURRING_PAYMENT' | 'FUND_PURCHASE' | 'BUDGET_ALERT'
  severity: 'info' | 'warning' | 'danger'
  title: string
  message: string
  data: Record<string, string | number | null>
}

export type FundTradeKind = 'BUY' | 'SELL'
/** Where the money went: another account, the fund's own account, or (a buy) from before the app */
export type FundTradeVia = 'ACCOUNT' | 'SELF' | 'OUTSIDE'
export type NavSource = 'AUTO' | 'MANUAL'

/** An open-ended fund held in an investment account, valued at its latest NAV. */
export interface Fund {
  id: number
  code: string
  name: string
  account: AccountRef
  /** Up to four decimals */
  units: number
  /** What the units held cost */
  capital: number
  realized: number
  nav: { date: string; nav: number; source: NavSource } | null
  value: number
  unrealized: number
  /** Unrealized gain as a percent of the capital */
  percent: number
  /** False while the fund has no NAV: it is then valued at cost */
  priced: boolean
}

export interface FundTotals {
  capital: number
  value: number
  unrealized: number
  realized: number
  /** The balance plus the unrealized gain */
  totalAssets: number
}

export interface FundList {
  funds: Fund[]
  totals: FundTotals
}

export interface FundTrade {
  id: number
  kind: FundTradeKind
  /** YYYY-MM-DD */
  date: string
  units: number
  amount: number
  fee: number
  via: FundTradeVia
  /** The account at the other end; the fund's own account for SELF, null for OUTSIDE */
  account: AccountRef | null
  note: string | null
  matchedNav: number
  /** Sells only */
  realized: number | null
}

export interface FundNav {
  id: number
  date: string
  nav: number
  source: NavSource
}

export interface FundDetail extends Fund {
  trades: FundTrade[]
  navs: FundNav[]
}

export interface FundInput {
  code: string
  name: string
  accountId: number
}

export interface FundTradeInput {
  kind: FundTradeKind
  date: string
  units: number
  amount: number
  fee?: number
  /** The other account; the fund's own account for money already there; null for a buy from before the app */
  accountId: number | null
  note?: string | null
}

export interface NavInput {
  fundId: number
  date: string
  nav: number
  source?: NavSource
}

export type AssetClass = 'STOCK' | 'CASH' | 'BOND' | 'OTHER'
/** Money in a fund whose portfolio report is not available */
export type AllocationKind = AssetClass | 'MISSING'

export interface FundHolding {
  assetClass: AssetClass
  ticker: string
  /** The company's name, for a stock the source names */
  name?: string | null
  /** Percent of the fund's NAV, as the fund reported it */
  percent: number
}

/** What the money in funds is invested in, from each fund's latest portfolio report */
export interface FundAllocation {
  /** What the funds still held are worth */
  total: number
  classes: { assetClass: AllocationKind; amount: number; percent: number }[]
  /** One row per stock and one per other kind of asset, largest first */
  rows: { kind: AllocationKind; ticker: string | null; name: string | null; amount: number; percent: number }[]
  /** The report month (YYYY-MM) of each fund in the merge */
  periods: { code: string; period: string }[]
  /** Every fund's own portfolio */
  funds: { fundId: number; code: string; period: string | null; holdings: FundHolding[] }[]
}

export type IndexCode = 'VNINDEX' | 'VN30'
export type ChartRange = '1M' | '3M' | 'YTD' | '1Y' | '3Y' | '5Y' | 'ALL'
export type ChartMode = 'PERCENT' | 'NAV'

/** The price chart of a fund (`POST /funds/:id/performance`) */
export interface FundPerformance {
  /** False when neither Fmarket nor the app has two NAVs of the fund */
  hasHistory: boolean
  /** The first day drawn, the base the percents count from */
  from: string | null
  to: string | null
  /** The ranges the history covers */
  ranges: ChartRange[]
  /** 1Y, or ALL when the history is shorter than a year */
  defaultRange: ChartRange
  /** Percent since `from`, or the NAV in VND in NAV mode; an index not drawn is null */
  points: { date: string; fund: number; VNINDEX: number | null; VN30: number | null }[]
}

export type MetricsWindow = '1Y' | '3Y' | '5Y'

/** Return and risk over a window, in percent; `maxDrawdown` is 0 or below */
export interface ReturnStats {
  totalReturn: number
  annualReturn: number
  volatility: number
  maxDrawdown: number
}

/** `POST /funds/:id/metrics`: a window longer than the history is null */
export interface FundMetrics {
  hasHistory: boolean
  /** The newest NAV day, where every window ends */
  asOf: string | null
  windows: Record<
    MetricsWindow,
    { fund: ReturnStats | null; VNINDEX: ReturnStats | null; VN30: ReturnStats | null; beta: number | null; correlation: number | null }
  >
}

export type SectorGroup =
  | 'FINANCE'
  | 'REAL_ESTATE'
  | 'CONSUMER_DISCRETIONARY'
  | 'CONSUMER_STAPLES'
  | 'INDUSTRIALS'
  | 'MATERIALS'
  | 'ENERGY'
  | 'UTILITIES'
  | 'TECHNOLOGY'
  | 'CASH'
  | 'OTHER'

/** A row of the month tables: units bought, sold, or held for the biggest holdings */
export interface ActivityRow {
  ticker: string
  assetClass: AssetClass
  units: number
  /** Percent of NAV this month; 0 for a ticker that left */
  percent: number
}

/** `POST /funds/:id/portfolio`: what the fund's monthly reports say */
export interface FundPortfolio {
  /** Every report month (YYYY-MM), newest first; empty when the source has no report of the fund */
  periods: string[]
  activity: {
    period: string
    /** The report compared with, or null when there is only one */
    comparedTo: string | null
    /** Months are missing between the two reports */
    gap: boolean
    buys: ActivityRow[] | null
    sells: ActivityRow[] | null
    top: ActivityRow[]
  } | null
  /** The newest 12 reports, each adding up to 100 */
  sectors: { period: string; groups: { group: SectorGroup; percent: number }[] }[]
  holdings: {
    period: string
    rows: {
      ticker: string
      name: string | null
      group: SectorGroup
      assetClass: AssetClass
      units: number
      value: number
      percent: number
      /** Units since the report before; null without one, or for cash and other assets */
      change: number | null
    }[]
  } | null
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
  /** The file replaces every transaction in the app; both apps always import this way */
  replace?: boolean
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
  /** When replacing: how many transactions in the app the import deletes */
  replaces?: number
  /** When replacing: why the import would be refused, an account that would end below zero */
  overdraft?: string | null
}

export type TransactionFilter = Omit<TransactionQuery, 'page' | 'pageSize'>

export interface ExcelExportQuery extends TransactionFilter {
  scope?: 'transactions' | 'all'
}

export type RestoreMode = 'replace' | 'merge'

export const RESTORE_ENTITIES = ['categories', 'paymentMethods', 'transactions', 'budgets', 'reminders', 'goals', 'goalContributions', 'accounts', 'transfers', 'funds', 'fundTrades', 'fundNavs'] as const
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
