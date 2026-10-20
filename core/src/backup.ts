import { localTime, localToday } from './lib/date.util'
import { t } from './lib/i18n'
import type {
  Backup,
  BackupAccount,
  BackupBudget,
  BackupCategory,
  BackupData,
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
import { BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_BYTES, parseBackup } from './lib/backup-format'
import { transactionKey } from './lib/transaction-key'
import { fail, HttpError, oneOf, parse } from './http'
import type { Collection, Data } from './store'
import { COLLECTIONS, nextId } from './store'

// JSON backup and restore. The file format and its checks are in lib/backup-format.ts;
// this file works out what a restore changes and applies it. The web app and the phone
// read and write the same files.

const RESTORE_MODES = ['replace', 'merge'] as const
type RestoreMode = (typeof RESTORE_MODES)[number]

interface Count {
  /** Records of this kind in the file */
  inFile: number
  /** Records the restore creates */
  add: number
  /** Records left out because the same record is already here */
  skip: number
  /** Skipped records whose details differ from the one kept */
  conflicts: number
  /** Current records the restore deletes */
  remove: number
}

/** What a restore will write, worked out before anything is written. */
interface Plan {
  counts: Record<Collection, Count>
  categories: BackupCategory[]
  paymentMethods: BackupPaymentMethod[]
  transactions: BackupTransaction[]
  budgets: BackupBudget[]
  reminders: BackupReminder[]
  goals: BackupGoal[]
  goalContributions: BackupGoalContribution[]
  accounts: BackupAccount[]
  transfers: BackupTransfer[]
  funds: BackupFund[]
  fundTrades: BackupFundTrade[]
  fundNavs: BackupFundNav[]
  /** Backup id -> id here. Filled for existing records, then for created ones. */
  categoryIds: Map<number, number>
  methodIds: Map<number, number>
  goalIds: Map<number, number>
  accountIds: Map<number, number>
  transferIds: Map<number, number>
  fundIds: Map<number, number>
}

const live = (data: Data) => data.transactions.filter((x) => x.deletedAt === null)

/**
 * Everything needed to rebuild the data elsewhere. Deleted transactions are left out:
 * they are gone for the user.
 */
export function exportBackup(data: Data): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      settings: data.settings,
      categories: data.categories,
      paymentMethods: data.paymentMethods,
      transactions: live(data).map(({ deletedAt: _deletedAt, ...transaction }) => transaction),
      budgets: data.budgets,
      reminders: data.reminders,
      goals: data.goals,
      goalContributions: data.goalContributions,
      accounts: data.accounts,
      transfers: data.transfers,
      funds: data.funds,
      fundTrades: data.fundTrades,
      fundNavs: data.fundNavs,
      notificationDismissals: data.dismissals,
    },
  }
}

export function backupFile(data: Data) {
  return {
    bytes: new TextEncoder().encode(JSON.stringify(exportBackup(data), null, 2)),
    filename: `money-management-backup-${localToday()}-${localTime().replace(':', '')}.json`,
    mimeType: 'application/json',
  }
}

/** The backup in a picked file, or a 400 that lists why it was refused. */
function read(file: Uint8Array | undefined): Backup {
  if (!file) throw fail(400, t('fileRequired'))
  if (file.byteLength > MAX_BACKUP_BYTES) throw fail(413, 'File too large')
  let content: string
  try {
    content = new TextDecoder('utf-8').decode(file).replace(/^﻿/, '')
  } catch {
    content = ''
  }
  const result = parseBackup(content)
  if (result.errors) throw new HttpError(400, { statusCode: 400, message: t('backupInvalid'), errors: result.errors })
  return result.backup
}

const modeOf = (query: unknown): RestoreMode => parse(query, { mode: oneOf(RESTORE_MODES) }).mode

const report = (backup: Backup, mode: RestoreMode, plan: Plan) => ({
  mode,
  version: backup.version,
  exportedAt: backup.exportedAt,
  counts: plan.counts,
})

/** Replace: every current record goes, every record of the file comes in with its id. */
function planReplace(data: Data, file: BackupData): Plan {
  const current: Record<Collection, number> = {
    categories: data.categories.length,
    paymentMethods: data.paymentMethods.length,
    transactions: live(data).length,
    budgets: data.budgets.length,
    reminders: data.reminders.length,
    goals: data.goals.length,
    goalContributions: data.goalContributions.length,
    accounts: data.accounts.length,
    transfers: data.transfers.length,
    funds: data.funds.length,
    fundTrades: data.fundTrades.length,
    fundNavs: data.fundNavs.length,
  }
  const count = (entity: Collection): Count => ({ inFile: file[entity].length, add: file[entity].length, skip: 0, conflicts: 0, remove: current[entity] })
  return {
    counts: Object.fromEntries(COLLECTIONS.map((entity) => [entity, count(entity)])) as Record<Collection, Count>,
    categories: file.categories,
    paymentMethods: file.paymentMethods,
    transactions: file.transactions,
    budgets: file.budgets,
    reminders: file.reminders,
    goals: file.goals,
    goalContributions: file.goalContributions,
    accounts: file.accounts,
    transfers: file.transfers,
    funds: file.funds,
    fundTrades: file.fundTrades,
    fundNavs: file.fundNavs,
    categoryIds: new Map(),
    methodIds: new Map(),
    goalIds: new Map(),
    accountIds: new Map(),
    transferIds: new Map(),
    fundIds: new Map(),
  }
}

const reminderKey = (r: { type: string; title: string; time: string | null; amount: number | null; dayOfMonth: number | null; categoryId: number | string | null }) =>
  [r.type, r.title, r.time, r.amount, r.dayOfMonth, r.categoryId].join('\u0001')

const transferKey = (x: { fromAccountId: number | string; toAccountId: number | string; amount: number; date: string; note: string | null }) =>
  [x.fromAccountId, x.toAccountId, x.amount, x.date, x.note].join('\u0001')

const contributionKey = (c: { goalId: number | string; amount: number; date: string; note: string | null }) => [c.goalId, c.amount, c.date, c.note].join('\u0001')

/** Takes one from the tally of `key`. False when none is left. */
function take(tally: Map<string, number>, key: string): boolean {
  const left = tally.get(key) ?? 0
  if (left > 0) tally.set(key, left - 1)
  return left > 0
}

function tallyOf(keys: string[]): Map<string, number> {
  const tally = new Map<string, number>()
  for (const key of keys) tally.set(key, (tally.get(key) ?? 0) + 1)
  return tally
}

/**
 * Merge: nothing here is changed or deleted, the settings and the opening balance included.
 * A record of the file is added unless the same
 * record already exists, where "the same" is:
 * - category: type + name; payment method: name; budget: month + category; goal: name; account: name
 *   (the one here is kept, and counted as a conflict when its details differ);
 * - transaction, reminder, goal contribution and transfer: every field equal. Equal records are matched one to one, so
 *   two identical purchases in the file stay two, and merging the same file again adds nothing.
 * A file with funds is refused: no screen merges, so funds were never given a "same" rule.
 */
function planMerge(data: Data, file: BackupData): Plan {
  if (file.funds.length > 0) throw fail(400, t('backupMergeFunds'))
  const plan: Plan = {
    counts: Object.fromEntries(COLLECTIONS.map((entity) => [entity, { inFile: file[entity].length, add: 0, skip: 0, conflicts: 0, remove: 0 }])) as Record<Collection, Count>,
    categories: [],
    paymentMethods: [],
    transactions: [],
    budgets: [],
    reminders: [],
    goals: [],
    goalContributions: [],
    accounts: [],
    transfers: [],
    funds: [],
    fundTrades: [],
    fundNavs: [],
    categoryIds: new Map(),
    methodIds: new Map(),
    goalIds: new Map(),
    accountIds: new Map(),
    transferIds: new Map(),
    fundIds: new Map(),
  }
  const settle = (entity: Collection, exists: boolean, differs = false) => {
    plan.counts[entity][exists ? 'skip' : 'add'] += 1
    if (exists && differs) plan.counts[entity].conflicts += 1
    return !exists
  }

  const categories = new Map(data.categories.map((c) => [`${c.type} ${c.name}`, c]))
  for (const category of file.categories) {
    const existing = categories.get(`${category.type} ${category.name}`)
    if (existing) plan.categoryIds.set(category.id, existing.id)
    const differs =
      existing !== undefined &&
      (existing.icon !== category.icon || existing.color !== category.color || (existing.archivedAt === null) !== (category.archivedAt === null))
    if (settle('categories', existing !== undefined, differs)) plan.categories.push(category)
  }

  const methods = new Map(data.paymentMethods.map((m) => [m.name, m]))
  for (const method of file.paymentMethods) {
    const existing = methods.get(method.name)
    if (existing) plan.methodIds.set(method.id, existing.id)
    if (settle('paymentMethods', existing !== undefined, existing !== undefined && existing.icon !== method.icon)) plan.paymentMethods.push(method)
  }

  // A record that points at a category or method not created yet cannot exist here.
  const NEW = 'new'
  const categoryRef = (id: number) => plan.categoryIds.get(id) ?? NEW
  const methodRef = (id: number) => plan.methodIds.get(id) ?? NEW

  const accounts = new Map(data.accounts.map((a) => [a.name, a]))
  for (const account of file.accounts) {
    const existing = accounts.get(account.name)
    if (existing) plan.accountIds.set(account.id, existing.id)
    const differs =
      existing !== undefined &&
      (existing.type !== account.type ||
        existing.openingBalance !== account.openingBalance ||
        existing.categoryId !== (account.categoryId === null ? null : categoryRef(account.categoryId)))
    if (settle('accounts', existing !== undefined, differs)) plan.accounts.push(account)
  }
  // Unlike a category, an account that is not here yet can still be told from another one that is not.
  const accountRef = (id: number) => plan.accountIds.get(id) ?? `new ${id}`
  // The account each side falls back to: a transaction of the file that names none goes to the default
  // here, and when the file brings the first accounts, the ones here go to the default it brings.
  const defaultHere = data.accounts.find((a) => a.isDefault)?.id ?? null
  const defaultOfFile = file.accounts.find((a) => a.isDefault)
  const adopted = defaultHere ?? (defaultOfFile ? accountRef(defaultOfFile.id) : null)

  const transfers = tallyOf(data.transfers.map(transferKey))
  for (const transfer of file.transfers) {
    const key = transferKey({ ...transfer, fromAccountId: accountRef(transfer.fromAccountId), toAccountId: accountRef(transfer.toAccountId) })
    if (settle('transfers', take(transfers, key))) plan.transfers.push(transfer)
  }

  const transactions = tallyOf(live(data).map((x) => transactionKey({ ...x, accountId: x.accountId ?? adopted })))
  for (const transaction of file.transactions) {
    const key = transactionKey({
      ...transaction,
      categoryId: categoryRef(transaction.categoryId),
      paymentMethodId: methodRef(transaction.paymentMethodId),
      accountId: transaction.accountId === null ? defaultHere : accountRef(transaction.accountId),
    })
    if (settle('transactions', take(transactions, key))) plan.transactions.push(transaction)
  }

  const budgets = new Map(data.budgets.map((b) => [`${b.month} ${b.categoryId ?? 'overall'}`, b]))
  for (const budget of file.budgets) {
    const category = budget.categoryId === null ? 'overall' : categoryRef(budget.categoryId)
    const existing = category === NEW ? undefined : budgets.get(`${budget.month} ${category}`)
    if (settle('budgets', existing !== undefined, existing !== undefined && existing.amount !== budget.amount)) plan.budgets.push(budget)
  }

  const reminders = tallyOf(data.reminders.map(reminderKey))
  for (const reminder of file.reminders) {
    const key = reminderKey({ ...reminder, categoryId: reminder.categoryId === null ? null : categoryRef(reminder.categoryId) })
    if (settle('reminders', take(reminders, key))) plan.reminders.push(reminder)
  }

  const goals = new Map(data.goals.map((g) => [g.name, g]))
  for (const goal of file.goals) {
    const existing = goals.get(goal.name)
    if (existing) plan.goalIds.set(goal.id, existing.id)
    const differs = existing !== undefined && (existing.targetAmount !== goal.targetAmount || existing.deadline !== goal.deadline)
    if (settle('goals', existing !== undefined, differs)) plan.goals.push(goal)
  }

  const contributions = tallyOf(data.goalContributions.map(contributionKey))
  for (const contribution of file.goalContributions) {
    const key = contributionKey({ ...contribution, goalId: plan.goalIds.get(contribution.goalId) ?? NEW })
    if (settle('goalContributions', take(contributions, key))) plan.goalContributions.push(contribution)
  }
  return plan
}

const planOf = (data: Data, file: BackupData, mode: RestoreMode) => (mode === 'replace' ? planReplace(data, file) : planMerge(data, file))

function mapped(ids: Map<number, number>, id: number): number {
  const target = ids.get(id)
  if (target === undefined) throw new Error(`No record for backup id ${id}`)
  return target
}

function apply(data: Data, file: BackupData, mode: RestoreMode, plan: Plan) {
  // Ids are kept on replace, so dismissed notifications (whose keys hold ids) stay dismissed.
  const keepIds = mode === 'replace'
  if (keepIds) {
    data.categories = []
    data.paymentMethods = []
    data.transactions = []
    data.budgets = []
    data.reminders = []
    data.goals = []
    data.goalContributions = []
    data.accounts = []
    data.transfers = []
    data.funds = []
    data.fundTrades = []
    data.fundNavs = []
    data.dismissals = file.notificationDismissals.map((d) => ({ key: d.key, createdAt: d.createdAt }))
    data.settings = {
      currency: file.settings.currency,
      budgetThresholds: [...file.settings.budgetThresholds].sort((a, b) => a - b),
      openingBalance: file.settings.openingBalance,
    }
  }
  const idFor = (collection: Collection, id: number) => {
    if (!keepIds) return nextId(data, collection)
    // An id is never handed out twice, including the ones a restore brings in.
    data.nextId[collection] = Math.max(data.nextId[collection], id + 1)
    return id
  }

  for (const category of plan.categories) {
    const id = idFor('categories', category.id)
    data.categories.push({ ...category, id })
    plan.categoryIds.set(category.id, id)
  }
  for (const method of plan.paymentMethods) {
    const id = idFor('paymentMethods', method.id)
    data.paymentMethods.push({ ...method, id })
    plan.methodIds.set(method.id, id)
  }
  const categoryId = (id: number | null) => (id === null ? null : mapped(plan.categoryIds, id))

  // A merge keeps the default account that is here; the default of a file only counts where there was none.
  const hadAccounts = data.accounts.length > 0
  for (const account of plan.accounts) {
    const id = idFor('accounts', account.id)
    data.accounts.push({ ...account, id, isDefault: account.isDefault && !hadAccounts, categoryId: categoryId(account.categoryId) })
    plan.accountIds.set(account.id, id)
  }
  // Once an account exists every transaction belongs to one: those that name none go to the default,
  // the ones already here included when the file brings the first accounts.
  const defaultAccountId = data.accounts.find((a) => a.isDefault)?.id ?? null
  const accountId = (id: number | null) => (id === null ? defaultAccountId : mapped(plan.accountIds, id))
  if (!hadAccounts) for (const transaction of data.transactions) transaction.accountId = defaultAccountId

  for (const transaction of plan.transactions) {
    data.transactions.push({
      ...transaction,
      id: idFor('transactions', transaction.id),
      categoryId: mapped(plan.categoryIds, transaction.categoryId),
      paymentMethodId: mapped(plan.methodIds, transaction.paymentMethodId),
      accountId: accountId(transaction.accountId),
      deletedAt: null,
    })
  }
  for (const budget of plan.budgets) {
    data.budgets.push({ ...budget, id: idFor('budgets', budget.id), categoryId: categoryId(budget.categoryId) })
  }
  for (const transfer of plan.transfers) {
    const id = idFor('transfers', transfer.id)
    data.transfers.push({ ...transfer, id, fromAccountId: mapped(plan.accountIds, transfer.fromAccountId), toAccountId: mapped(plan.accountIds, transfer.toAccountId) })
    plan.transferIds.set(transfer.id, id)
  }
  for (const fund of plan.funds) {
    const id = idFor('funds', fund.id)
    data.funds.push({ ...fund, id, accountId: mapped(plan.accountIds, fund.accountId) })
    plan.fundIds.set(fund.id, id)
  }
  for (const trade of plan.fundTrades) {
    data.fundTrades.push({
      ...trade,
      id: idFor('fundTrades', trade.id),
      fundId: mapped(plan.fundIds, trade.fundId),
      transferId: trade.transferId === null ? null : mapped(plan.transferIds, trade.transferId),
    })
  }
  for (const nav of plan.fundNavs) {
    data.fundNavs.push({ ...nav, id: idFor('fundNavs', nav.id), fundId: mapped(plan.fundIds, nav.fundId) })
  }
  for (const reminder of plan.reminders) {
    data.reminders.push({
      ...reminder,
      id: idFor('reminders', reminder.id),
      categoryId: categoryId(reminder.categoryId),
      fundId: reminder.fundId === null ? null : mapped(plan.fundIds, reminder.fundId),
      accountId: reminder.accountId === null ? null : mapped(plan.accountIds, reminder.accountId),
    })
  }
  for (const goal of plan.goals) {
    const id = idFor('goals', goal.id)
    data.goals.push({ ...goal, id, accountId: goal.accountId === null ? null : mapped(plan.accountIds, goal.accountId) })
    plan.goalIds.set(goal.id, id)
  }
  for (const contribution of plan.goalContributions) {
    data.goalContributions.push({
      ...contribution,
      id: idFor('goalContributions', contribution.id),
      goalId: mapped(plan.goalIds, contribution.goalId),
      // A transfer the merge did not add (the same one is already here) is not looked up: the contribution stays without one.
      transferId: contribution.transferId === null ? null : (plan.transferIds.get(contribution.transferId) ?? null),
    })
  }
  // With accounts, the money there was to begin with belongs to them: an opening balance kept in the
  // settings (a merge that brought the first accounts, a file written so) goes to the default account.
  const owner = data.accounts.find((a) => a.isDefault)
  if (owner && data.settings.openingBalance !== 0) {
    owner.openingBalance += data.settings.openingBalance
    data.settings.openingBalance = 0
  }
}

/** What a restore would do, without changing anything. */
export function previewRestore(data: Data, query: unknown, file: Uint8Array | undefined) {
  const backup = read(file)
  const mode = modeOf(query)
  return report(backup, mode, planOf(data, backup.data, mode))
}

/**
 * Restores a backup into `data`, which is a draft: the caller keeps it only when this
 * returns, so any failure leaves the current data as it was.
 */
export function restore(data: Data, query: unknown, file: Uint8Array | undefined) {
  const backup = read(file)
  const mode = modeOf(query)
  try {
    const plan = planOf(data, backup.data, mode)
    apply(data, backup.data, mode, plan)
    return report(backup, mode, plan)
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw fail(500, t('restoreFailed'))
  }
}
