import type {
  BackupAccount,
  BackupBudget,
  BackupCategory,
  BackupDismissal,
  BackupFund,
  BackupFundNav,
  BackupFundTrade,
  BackupGoal,
  BackupGoalContribution,
  BackupPaymentMethod,
  BackupReminder,
  BackupTransaction,
  BackupTransfer,
} from './lib/backup-format'
import type { CategoryIconName } from './lib/constants'

// Everything the app knows, as plain JSON. The records have the shape of the backup file,
// so a backup is this data written out and a restore is a file read back in.
//
// ponytail: the whole data set lives in memory and is saved as one value after each change.
// That is simple and fast for one person's records (tens of thousands of transactions);
// beyond that, move the collections to real tables and query them where they are stored.

export type CategoryRow = BackupCategory
export type PaymentMethodRow = BackupPaymentMethod
/** Deleted transactions are kept, marked, so a delete can be undone. */
export type TransactionRow = BackupTransaction & { deletedAt: string | null }
export type BudgetRow = BackupBudget
export type ReminderRow = BackupReminder
export type GoalRow = BackupGoal
/** Where money is kept. Once one exists, every transaction belongs to one and exactly one is the default. */
export type AccountRow = BackupAccount
/** Money moved from one account to another: never income, never an expense. */
export type TransferRow = BackupTransfer
/** Money set aside for a goal. A record of its own: never a transaction, never part of a total. */
export type GoalContributionRow = BackupGoalContribution
/** An open-ended fund held in an investment account. */
export type FundRow = BackupFund
/** A buy or a sell of fund units, recorded once the order matched. */
export type FundTradeRow = BackupFundTrade
/** The NAV of a fund on one date, fetched or entered by hand. */
export type FundNavRow = BackupFundNav

export const COLLECTIONS = ['categories', 'paymentMethods', 'transactions', 'budgets', 'reminders', 'goals', 'goalContributions', 'accounts', 'transfers', 'funds', 'fundTrades', 'fundNavs'] as const
export type Collection = (typeof COLLECTIONS)[number]

export interface Data {
  /** Bumped when the stored shape changes, so an older save can be upgraded on load */
  schema: 6
  /** The id the next record of each kind gets. Ids are never reused. */
  nextId: Record<Collection, number>
  settings: {
    currency: string
    budgetThresholds: number[]
    /** The money there was before the first recorded transaction. Part of the balance, never income. */
    openingBalance: number
  }
  categories: CategoryRow[]
  paymentMethods: PaymentMethodRow[]
  transactions: TransactionRow[]
  budgets: BudgetRow[]
  reminders: ReminderRow[]
  goals: GoalRow[]
  goalContributions: GoalContributionRow[]
  accounts: AccountRow[]
  transfers: TransferRow[]
  funds: FundRow[]
  fundTrades: FundTradeRow[]
  fundNavs: FundNavRow[]
  dismissals: BackupDismissal[]
}

/** Where the data is kept between sessions: IndexedDB in the browser, SQLite on a phone. */
export interface Persistence {
  /** The saved data, or null on first use */
  load(): Promise<Data | null>
  /** Replaces what is saved; must either store all of it or leave the previous save intact */
  save(data: Data): Promise<void>
}

// The first-start categories: name, icon, colour. Typed so a seed icon must be one both apps draw.
const EXPENSE_CATEGORIES: [string, CategoryIconName, string][] = [
  ['Ăn uống', 'utensils', '#E8590C'],
  ['Đi lại', 'car', '#1971C2'],
  ['Nhà ở', 'house', '#5F3DC4'],
  ['Mua sắm', 'shopping-bag', '#D6336C'],
  ['Sức khỏe', 'heart-pulse', '#AE3EC9'],
  ['Giải trí', 'gamepad-2', '#0C8599'],
  ['Giáo dục', 'book-open', '#9C6F00'],
  ['Tiết kiệm / đầu tư', 'piggy-bank', '#364FC7'],
  ['Khác', 'package', '#868E96'],
]

const INCOME_CATEGORIES: [string, CategoryIconName, string][] = [
  ['Lương', 'briefcase', '#7950F2'],
  ['Thưởng', 'gift', '#F08C00'],
  ['Đầu tư', 'trending-up', '#364FC7'],
  ['Thu nhập khác', 'banknote', '#868E96'],
]

const PAYMENT_METHODS = [
  ['Tiền mặt', '💵'],
  ['Ngân hàng', '🏦'],
  ['Ví điện tử', '📱'],
  ['Thẻ', '💳'],
  ['Khác', '🔖'],
]

/** What a first start looks like: the default categories and payment methods, and one daily reminder. */
export function seed(now = new Date().toISOString()): Data {
  const stamps = { createdAt: now, updatedAt: now }
  const categories: CategoryRow[] = [
    ...EXPENSE_CATEGORIES.map((row) => ({ row, type: 'EXPENSE' as const })),
    ...INCOME_CATEGORIES.map((row) => ({ row, type: 'INCOME' as const })),
  ].map(({ row: [name, icon, color], type }, index) => ({ id: index + 1, name, type, icon, color, archivedAt: null, ...stamps }))
  const paymentMethods: PaymentMethodRow[] = PAYMENT_METHODS.map(([name, icon], index) => ({
    id: index + 1,
    name,
    icon,
    archivedAt: null,
    ...stamps,
  }))
  return {
    schema: 6,
    nextId: { categories: categories.length + 1, paymentMethods: paymentMethods.length + 1, transactions: 1, budgets: 1, reminders: 2, goals: 1, goalContributions: 1, accounts: 1, transfers: 1, funds: 1, fundTrades: 1, fundNavs: 1 },
    settings: { currency: 'VND', budgetThresholds: [80, 100], openingBalance: 0 },
    categories,
    paymentMethods,
    transactions: [],
    budgets: [],
    reminders: [
      { id: 1, type: 'DAILY', title: 'Nhắc bạn nhập chi tiêu hôm nay', time: '21:00', amount: null, dayOfMonth: null, categoryId: null, enabled: true, fundId: null, accountId: null, ...stamps },
    ],
    goals: [],
    goalContributions: [],
    accounts: [],
    transfers: [],
    funds: [],
    fundTrades: [],
    fundNavs: [],
    dismissals: [],
  }
}

/** Brings a save of an older schema to the current one. Schema 1 had no opening balance, schema 2 no goals, schema 3 no accounts, schema 4 no account category, schema 5 no funds. */
export function upgrade(saved: Data): Data {
  saved.settings.openingBalance ??= 0
  saved.goals ??= []
  saved.goalContributions ??= []
  saved.nextId.goals ??= 1
  saved.nextId.goalContributions ??= 1
  saved.accounts ??= []
  saved.transfers ??= []
  saved.nextId.accounts ??= 1
  saved.nextId.transfers ??= 1
  for (const transaction of saved.transactions) transaction.accountId ??= null
  for (const goal of saved.goals) goal.accountId ??= null
  for (const contribution of saved.goalContributions) contribution.transferId ??= null
  for (const account of saved.accounts) account.categoryId ??= null
  saved.funds ??= []
  saved.fundTrades ??= []
  saved.fundNavs ??= []
  saved.nextId.funds ??= 1
  saved.nextId.fundTrades ??= 1
  saved.nextId.fundNavs ??= 1
  for (const reminder of saved.reminders) {
    reminder.fundId ??= null
    reminder.accountId ??= null
  }
  saved.schema = 6
  return saved
}

/** Takes the next id of a collection. */
export function nextId(data: Data, collection: Collection): number {
  return data.nextId[collection]++
}

/** A copy a request can change freely; it replaces the data only when the request succeeds. */
export function draftOf(data: Data): Data {
  return JSON.parse(JSON.stringify(data)) as Data
}
