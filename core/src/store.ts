import type {
  BackupAccount,
  BackupBudget,
  BackupCategory,
  BackupDismissal,
  BackupGoal,
  BackupGoalContribution,
  BackupPaymentMethod,
  BackupReminder,
  BackupTransaction,
  BackupTransfer,
} from './lib/backup-format'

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

export const COLLECTIONS = ['categories', 'paymentMethods', 'transactions', 'budgets', 'reminders', 'goals', 'goalContributions', 'accounts', 'transfers'] as const
export type Collection = (typeof COLLECTIONS)[number]

export interface Data {
  /** Bumped when the stored shape changes, so an older save can be upgraded on load */
  schema: 4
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
  dismissals: BackupDismissal[]
}

/** Where the data is kept between sessions: IndexedDB in the browser, SQLite on a phone. */
export interface Persistence {
  /** The saved data, or null on first use */
  load(): Promise<Data | null>
  /** Replaces what is saved; must either store all of it or leave the previous save intact */
  save(data: Data): Promise<void>
}

const EXPENSE_CATEGORIES = [
  ['Ăn uống', '🍜', '#F97316'],
  ['Đi lại', '🚗', '#3B82F6'],
  ['Nhà ở', '🏠', '#8B5CF6'],
  ['Mua sắm', '🛍️', '#EC4899'],
  ['Sức khỏe', '💊', '#EF4444'],
  ['Giải trí', '🎮', '#14B8A6'],
  ['Giáo dục', '📚', '#EAB308'],
  ['Tiết kiệm / đầu tư', '💰', '#22C55E'],
  ['Khác', '📦', '#64748B'],
]

const INCOME_CATEGORIES = [
  ['Lương', '💼', '#22C55E'],
  ['Thưởng', '🎁', '#EAB308'],
  ['Đầu tư', '📈', '#3B82F6'],
  ['Thu nhập khác', '💵', '#64748B'],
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
    schema: 4,
    nextId: { categories: categories.length + 1, paymentMethods: paymentMethods.length + 1, transactions: 1, budgets: 1, reminders: 2, goals: 1, goalContributions: 1, accounts: 1, transfers: 1 },
    settings: { currency: 'VND', budgetThresholds: [80, 100], openingBalance: 0 },
    categories,
    paymentMethods,
    transactions: [],
    budgets: [],
    reminders: [
      { id: 1, type: 'DAILY', title: 'Nhắc bạn nhập chi tiêu hôm nay', time: '21:00', amount: null, dayOfMonth: null, categoryId: null, enabled: true, ...stamps },
    ],
    goals: [],
    goalContributions: [],
    accounts: [],
    transfers: [],
    dismissals: [],
  }
}

/** Brings a save of an older schema to the current one. Schema 1 had no opening balance, schema 2 no goals, schema 3 no accounts. */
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
  saved.schema = 4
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
