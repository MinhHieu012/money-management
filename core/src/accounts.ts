import { accountBalances, overdrawn } from './lib/account-balance'
import { ACCOUNT_TYPES, MAX_AMOUNT } from './lib/constants'
import { t } from './lib/i18n'
import { formatVnd } from './lib/money.util'
import { blankToNull, bool, fail, int, localDate, oneOf, optional, parse, text } from './http'
import type { AccountRow, Data, TransferRow } from './store'
import { nextId } from './store'

// Accounts are where the money is: a bank account, an e-wallet, an investment account.
// - There may be none: then the app is what it was before accounts, with one balance.
// - Once there is one, every transaction belongs to an account and exactly one account is
//   the default, which takes whatever arrives without naming one.
// - Money moves between accounts with transfers, which are never income or expenses.
// - No write may push an account below zero (`assertNoOverdraft`, called from index.ts).

const now = () => new Date().toISOString()
const amount = int(1, MAX_AMOUNT)
const id = int()

const accountFields = {
  name: text(1, 50, { trim: true }),
  type: oneOf(ACCOUNT_TYPES),
  openingBalance: optional(int(0, MAX_AMOUNT)),
  isDefault: optional(bool),
  /** For savings or investment: the expense category whose budget counts the money put in */
  categoryId: optional(id),
}
const transferFields = { fromAccountId: id, toAccountId: id, amount, date: localDate, note: blankToNull(text(1, 255)) }

export const accountRef = (account: AccountRow) => ({ id: account.id, name: account.name, type: account.type })

const accountDto = (account: AccountRow, balance: number) => ({
  ...accountRef(account),
  openingBalance: account.openingBalance,
  isDefault: account.isDefault,
  categoryId: account.categoryId,
  balance,
})

function accountById(data: Data, accountId: number): AccountRow {
  const account = data.accounts.find((a) => a.id === accountId)
  if (!account) throw fail(404, t('accountNotFound'))
  return account
}

export const defaultAccount = (data: Data) => data.accounts.find((a) => a.isDefault)

/**
 * The account a new record goes to: the one it names, or the default. While there is no
 * account at all there is none to name, and the answer is null.
 */
export function accountFor(data: Data, accountId: number | null | undefined): number | null {
  if (accountId == null) return defaultAccount(data)?.id ?? null
  if (!data.accounts.some((a) => a.id === accountId)) throw fail(400, t('accountMissing'))
  return accountId
}

function checkCategory(data: Data, categoryId: number | null | undefined) {
  if (categoryId != null && !data.categories.some((c) => c.id === categoryId && c.type === 'EXPENSE')) throw fail(400, t('expenseCategoryMissing'))
}

function checkNameFree(data: Data, name: string, exceptId?: number) {
  if (data.accounts.some((a) => a.name === name && a.id !== exceptId)) throw fail(409, t('accountExists'))
}

function makeDefault(data: Data, account: AccountRow) {
  for (const other of data.accounts) other.isDefault = other === account
}

/** Refuses a change that pushed an account below zero. `before` is the data the request started from. */
export function assertNoOverdraft(before: Data, after: Data) {
  const short = overdrawn(before, after)
  if (!short) return
  const name = after.accounts.find((a) => a.id === short.id)?.name ?? ''
  throw fail(409, t('accountBalanceNegative', { name, amount: formatVnd(-short.balance) }))
}

/** Every account with what it holds, the default first. */
export function listAccounts(data: Data) {
  const balances = accountBalances(data)
  return data.accounts
    .map((account) => accountDto(account, balances.get(account.id) ?? 0))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id - b.id)
}

const answer = (data: Data, account: AccountRow) => accountDto(account, accountBalances(data).get(account.id) ?? 0)

export function createAccount(data: Data, body: unknown) {
  const input = parse(body, accountFields)
  checkNameFree(data, input.name)
  checkCategory(data, input.categoryId)
  const first = data.accounts.length === 0
  // Before accounts there is one balance: what the first account will hold unless told otherwise.
  const before = first ? data.settings.openingBalance + accountBalances({ accounts: [{ id: 0, openingBalance: 0 }], transactions: data.transactions.map((x) => ({ ...x, accountId: 0 })), transfers: [] }).get(0)! : 0
  const account: AccountRow = {
    id: nextId(data, 'accounts'),
    name: input.name,
    type: input.type,
    // The first account takes over the money there was before accounts, unless told what it holds.
    openingBalance: input.openingBalance ?? (first ? data.settings.openingBalance : 0),
    isDefault: false,
    categoryId: input.categoryId ?? null,
    createdAt: now(),
    updatedAt: now(),
  }
  data.accounts.push(account)
  if (first) {
    // Everything recorded so far was recorded without an account: it belongs to this one.
    data.settings.openingBalance = 0
    for (const transaction of data.transactions) transaction.accountId = account.id
    // Records from before accounts may leave it below zero; an opening balance typed lower than
    // what there was may not push it further down.
    const balance = accountBalances(data).get(account.id) ?? 0
    if (balance < 0 && balance < before) throw fail(409, t('accountBalanceNegative', { name: account.name, amount: formatVnd(-balance) }))
  }
  if (first || input.isDefault) makeDefault(data, account)
  return answer(data, account)
}

export function updateAccount(data: Data, accountId: number, body: unknown) {
  const input = parse(body, { ...accountFields, name: optional(accountFields.name), type: optional(accountFields.type) })
  const account = accountById(data, accountId)
  if (input.name != null) checkNameFree(data, input.name, accountId)
  checkCategory(data, input.categoryId)
  // The default is given up only by handing it to another account.
  if (input.isDefault === false && account.isDefault) throw fail(400, t('accountDefaultRequired'))
  // A fund sits in an investment account, and its trades count in the budgets as money put aside.
  if (input.type != null && input.type !== 'INVESTMENT' && holdsFunds(data, accountId)) throw fail(409, t('accountHoldsFunds'))
  Object.assign(account, {
    name: input.name ?? account.name,
    type: input.type ?? account.type,
    openingBalance: input.openingBalance ?? account.openingBalance,
    // Undefined keeps the category; null unlinks it.
    categoryId: input.categoryId === undefined ? account.categoryId : input.categoryId,
    updatedAt: now(),
  })
  if (input.isDefault) makeDefault(data, account)
  return answer(data, account)
}

/**
 * Deletes an account without losing money: what it held goes to the default account. The
 * default itself can only go last, and then the app is back to having no account.
 */
export function removeAccount(data: Data, accountId: number) {
  const account = accountById(data, accountId)
  const heir = account.isDefault ? undefined : defaultAccount(data)
  if (holdsFunds(data, accountId)) throw fail(409, t('accountHoldsFunds'))
  if (account.isDefault && data.accounts.length > 1) throw fail(409, t('accountDefaultInUse'))

  data.accounts = data.accounts.filter((a) => a.id !== accountId)
  if (heir) heir.openingBalance += account.openingBalance
  else data.settings.openingBalance += account.openingBalance
  const moved = (owner: number | null) => (owner === accountId ? (heir?.id ?? null) : owner)

  for (const transaction of data.transactions) transaction.accountId = moved(transaction.accountId)
  for (const goal of data.goals) goal.accountId = moved(goal.accountId)
  for (const reminder of data.reminders) reminder.accountId = moved(reminder.accountId)
  // A transfer needs two different accounts: one that would now go from the heir to itself is dropped.
  const kept: TransferRow[] = []
  for (const transfer of data.transfers) {
    const from = moved(transfer.fromAccountId)
    const to = moved(transfer.toAccountId)
    if (from !== null && to !== null && from !== to) kept.push({ ...transfer, fromAccountId: from, toAccountId: to })
  }
  data.transfers = kept
  const left = new Set(kept.map((x) => x.id))
  for (const contribution of data.goalContributions) {
    if (contribution.transferId !== null && !left.has(contribution.transferId)) contribution.transferId = null
  }
  // A fund trade whose transfer went from the heir to itself was paid with money already in the fund's account.
  for (const trade of data.fundTrades) {
    if (trade.transferId !== null && !left.has(trade.transferId)) Object.assign(trade, { transferId: null, via: 'SELF' })
  }
}

const holdsFunds = (data: Data, accountId: number) => data.funds.some((f) => f.accountId === accountId)

// ---- Transfers ------------------------------------------------------------------

function transferDto(data: Data, transfer: TransferRow) {
  const account = (accountId: number) => accountRef(accountById(data, accountId))
  const contribution = data.goalContributions.find((c) => c.transferId === transfer.id)
  const goal = contribution && data.goals.find((g) => g.id === contribution.goalId)
  const trade = data.fundTrades.find((x) => x.transferId === transfer.id)
  const fund = trade && data.funds.find((f) => f.id === trade.fundId)
  return {
    id: transfer.id,
    from: account(transfer.fromAccountId),
    to: account(transfer.toAccountId),
    amount: transfer.amount,
    date: transfer.date,
    note: transfer.note,
    /** The goal whose contribution made this transfer; such a transfer is changed through the contribution. */
    goal: goal ? { id: goal.id, name: goal.name } : null,
    /** The fund whose buy or sell made this transfer; such a transfer is changed through the trade. */
    fund: fund && trade ? { id: fund.id, code: fund.code, kind: trade.kind } : null,
  }
}

function transferById(data: Data, transferId: number): TransferRow {
  const transfer = data.transfers.find((x) => x.id === transferId)
  if (!transfer) throw fail(404, t('transferNotFound'))
  return transfer
}

/** A transfer a goal contribution or a fund trade made is changed through it, so the two never disagree. */
function assertOwnsItself(data: Data, transferId: number) {
  if (data.goalContributions.some((c) => c.transferId === transferId)) throw fail(409, t('transferOwnedByGoal'))
  if (data.fundTrades.some((x) => x.transferId === transferId)) throw fail(409, t('transferOwnedByFund'))
}

function checkEnds(data: Data, fromAccountId: number, toAccountId: number) {
  for (const accountId of [fromAccountId, toAccountId]) accountFor(data, accountId)
  if (fromAccountId === toAccountId) throw fail(400, t('transferSameAccount'))
}

/** Adds a transfer to `data`. Shared with goal contributions, which move money the same way. */
export function insertTransfer(data: Data, input: { fromAccountId: number; toAccountId: number; amount: number; date: string; note: string | null }): TransferRow {
  checkEnds(data, input.fromAccountId, input.toAccountId)
  const transfer: TransferRow = { id: nextId(data, 'transfers'), ...input, createdAt: now(), updatedAt: now() }
  data.transfers.push(transfer)
  return transfer
}

/** Transfers, newest first; with `accountId`, those that left or reached that account. */
export function listTransfers(data: Data, query: unknown) {
  const { accountId } = parse(query, { accountId: optional(id) })
  return data.transfers
    .filter((x) => accountId == null || x.fromAccountId === accountId || x.toAccountId === accountId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
    .map((transfer) => transferDto(data, transfer))
}

export function createTransfer(data: Data, body: unknown) {
  const input = parse(body, transferFields)
  return transferDto(data, insertTransfer(data, { ...input, note: input.note ?? null }))
}

export function updateTransfer(data: Data, transferId: number, body: unknown) {
  const input = parse(body, {
    fromAccountId: optional(id),
    toAccountId: optional(id),
    amount: optional(amount),
    date: optional(localDate),
    note: transferFields.note,
  })
  const transfer = transferById(data, transferId)
  assertOwnsItself(data, transferId)
  const fromAccountId = input.fromAccountId ?? transfer.fromAccountId
  const toAccountId = input.toAccountId ?? transfer.toAccountId
  checkEnds(data, fromAccountId, toAccountId)
  Object.assign(transfer, {
    fromAccountId,
    toAccountId,
    amount: input.amount ?? transfer.amount,
    date: input.date ?? transfer.date,
    // Undefined keeps the note; null or blank text clears it.
    note: input.note === undefined ? transfer.note : input.note,
    updatedAt: now(),
  })
  return transferDto(data, transfer)
}

export function removeTransfer(data: Data, transferId: number) {
  transferById(data, transferId)
  assertOwnsItself(data, transferId)
  data.transfers = data.transfers.filter((x) => x.id !== transferId)
}
