import { fundBalanceEffects } from './lib/account-balance'
import { fundPosition } from './lib/fund-ledger'
import { computeBudgetPace, computeBudgetProgress } from './lib/budget-progress'
import { MAX_AMOUNT, REMINDER_TYPES, TRANSACTION_TYPES } from './lib/constants'
import type { ReminderType, TransactionType } from './lib/constants'
import { diffDays, eachDay, eachMonth, localTime, localToday, monthOf, monthRange, previousPeriod, weekdayOf } from './lib/date.util'
import { t } from './lib/i18n'
import { percentOf } from './lib/money.util'
import { normalizeText } from './lib/text.util'
import { budgetNotifications, reminderNotifications } from './lib/due'
import { blankToNull, bool, fail, flag, HttpError, int, listOf, localDate, matching, month, oneOf, optional, parse, text, time } from './http'
import { accountFor, accountRef } from './accounts'
import type { BudgetRow, CategoryRow, Data, ReminderRow, TransactionRow } from './store'
import { nextId } from './store'

// The resources of the API, working on the data in memory. The rules live here; the pure
// calculations they use (budget progress, due notifications, dates, percentages) are in
// lib/. `api.test.ts` holds every one of these to the answers of the backend this replaced.

const now = () => new Date().toISOString()
const amount = int(1, MAX_AMOUNT)
const id = int()

const SORTS = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] as const
type Sort = (typeof SORTS)[number]

/** A name that must be unique is taken. */
const exists = () => new HttpError(409, { statusCode: 409, message: t('dataExists'), error: 'CONFLICT' })

// ---- Categories and payment methods -------------------------------------------

const categoryRef = (category: CategoryRow) => ({ id: category.id, name: category.name, icon: category.icon, color: category.color })

function categoryDto(category: CategoryRow) {
  return {
    id: category.id,
    name: category.name,
    type: category.type,
    icon: category.icon,
    color: category.color,
    archived: category.archivedAt !== null,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  }
}

function categoryById(data: Data, categoryId: number): CategoryRow {
  const category = data.categories.find((c) => c.id === categoryId)
  if (!category) throw fail(404, t('categoryNotFound'))
  return category
}

const categoryFields = {
  name: text(1, 50, { trim: true }),
  type: oneOf(TRANSACTION_TYPES),
  icon: text(1, 16),
  // A hex colour, with or without "#", short or long, with or without alpha.
  color: matching(/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i),
}

export function listCategories(data: Data, query: unknown) {
  const { type, includeArchived, sort } = parse(query, {
    type: optional(oneOf(TRANSACTION_TYPES)),
    includeArchived: optional(flag),
    sort: optional(oneOf(['usage'])),
  })
  const categories = data.categories.filter((c) => (!type || c.type === type) && (includeArchived || c.archivedAt === null))
  if (sort === 'usage') {
    // The most used first, so a form can offer them before the rest; ties keep the usual order.
    const uses = new Map<number, number>()
    for (const x of data.transactions) if (x.deletedAt === null) uses.set(x.categoryId, (uses.get(x.categoryId) ?? 0) + 1)
    categories.sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0))
  }
  return categories.map(categoryDto)
}

export function createCategory(data: Data, body: unknown) {
  const input = parse(body, categoryFields)
  if (data.categories.some((c) => c.type === input.type && c.name === input.name)) throw exists()
  const category: CategoryRow = { id: nextId(data, 'categories'), ...input, archivedAt: null, createdAt: now(), updatedAt: now() }
  data.categories.push(category)
  return categoryDto(category)
}

export function updateCategory(data: Data, categoryId: number, body: unknown) {
  // The type of a category cannot change once it exists.
  const input = parse(body, { name: optional(categoryFields.name), icon: optional(categoryFields.icon), color: optional(categoryFields.color) })
  const category = categoryById(data, categoryId)
  const name = input.name ?? category.name
  if (data.categories.some((c) => c.id !== category.id && c.type === category.type && c.name === name)) throw exists()
  Object.assign(category, { name, icon: input.icon ?? category.icon, color: input.color ?? category.color, updatedAt: now() })
  return categoryDto(category)
}

export function setCategoryArchived(data: Data, categoryId: number, archived: boolean) {
  const category = categoryById(data, categoryId)
  Object.assign(category, { archivedAt: archived ? now() : null, updatedAt: now() })
  return categoryDto(category)
}

/**
 * A category that still has transactions is never deleted silently: the caller either
 * archives it or passes `reassignTo` to move the transactions first.
 */
export function removeCategory(data: Data, categoryId: number, query: unknown) {
  const { reassignTo } = parse(query, { reassignTo: optional(id) })
  const category = categoryById(data, categoryId)
  const transactionCount = data.transactions.filter((x) => x.categoryId === categoryId && x.deletedAt === null).length

  if (transactionCount > 0 && reassignTo == null) {
    throw new HttpError(409, { statusCode: 409, error: 'Conflict', message: t('categoryInUse', { count: transactionCount }), transactionCount })
  }
  if (reassignTo != null) {
    const target = categoryById(data, reassignTo)
    if (target.id === categoryId || target.type !== category.type || target.archivedAt) throw fail(400, t('categoryReassignInvalid'))
    for (const transaction of data.transactions) {
      if (transaction.categoryId === categoryId) transaction.categoryId = reassignTo
    }
  } else {
    // Only deleted transactions can be left here; they go with the category.
    data.transactions = data.transactions.filter((x) => x.categoryId !== categoryId)
  }
  // What depends on the category: its budgets go with it, reminders and accounts lose the category.
  data.budgets = data.budgets.filter((b) => b.categoryId !== categoryId)
  for (const record of [...data.reminders, ...data.accounts]) {
    if (record.categoryId === categoryId) record.categoryId = null
  }
  data.categories = data.categories.filter((c) => c.id !== categoryId)
}

export function listPaymentMethods(data: Data) {
  return data.paymentMethods.filter((m) => m.archivedAt === null).map((m) => ({ id: m.id, name: m.name, icon: m.icon }))
}

// ---- Transactions -------------------------------------------------------------

function transactionDto(data: Data, x: TransactionRow) {
  const category = data.categories.find((c) => c.id === x.categoryId)
  const method = data.paymentMethods.find((m) => m.id === x.paymentMethodId)
  if (!category || !method) throw new Error(`Transaction ${x.id} points at a missing category or payment method`)
  const account = data.accounts.find((a) => a.id === x.accountId)
  return {
    id: x.id,
    type: x.type,
    amount: x.amount,
    date: x.date,
    time: x.time,
    note: x.note,
    category: categoryRef(category),
    paymentMethod: { id: method.id, name: method.name, icon: method.icon },
    // Only when it has one: without accounts the answer is the one it always was.
    ...(account ? { account: accountRef(account) } : {}),
    createdAt: x.createdAt,
    updatedAt: x.updatedAt,
  }
}

const filterFields = {
  from: optional(localDate),
  to: optional(localDate),
  type: optional(oneOf(TRANSACTION_TYPES)),
  categoryId: optional(id),
  paymentMethodId: optional(id),
  accountId: optional(id),
  q: optional(text(0, 100)),
  sort: optional(oneOf(SORTS)),
}
export type TransactionFilter = ReturnType<typeof parse<typeof filterFields>>

// A transaction without a time sorts as the earliest of its day.
const byText = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1)

const ORDER: Record<Sort, (a: TransactionRow, b: TransactionRow) => number> = {
  date_desc: (a, b) => byText(b.date, a.date) || byText(b.time, a.time) || b.id - a.id,
  date_asc: (a, b) => byText(a.date, b.date) || byText(a.time, b.time) || a.id - b.id,
  amount_desc: (a, b) => b.amount - a.amount || b.id - a.id,
  amount_asc: (a, b) => a.amount - b.amount || b.id - a.id,
}

/** Every transaction the filter matches, in order. Shared by the list and the Excel export. */
export function matchingTransactions(data: Data, filter: TransactionFilter): TransactionRow[] {
  const q = normalizeText(filter.q)
  // The search matches the note or the category name, ignoring case and Vietnamese diacritics.
  const categoryIds = new Set(q ? data.categories.filter((c) => normalizeText(c.name).includes(q)).map((c) => c.id) : [])
  return data.transactions
    .filter(
      (x) =>
        x.deletedAt === null &&
        (!filter.type || x.type === filter.type) &&
        (filter.categoryId == null || x.categoryId === filter.categoryId) &&
        (filter.paymentMethodId == null || x.paymentMethodId === filter.paymentMethodId) &&
        (filter.accountId == null || x.accountId === filter.accountId) &&
        (!filter.from || x.date >= filter.from) &&
        (!filter.to || x.date <= filter.to) &&
        (!q || normalizeText(x.note).includes(q) || categoryIds.has(x.categoryId)),
    )
    .sort(ORDER[filter.sort ?? 'date_desc'])
}

/** The filter of the transaction list plus what the Excel export adds to it. */
export function parseExportQuery(query: unknown) {
  const { scope, ...filter } = parse(query, { ...filterFields, scope: optional(oneOf(['transactions', 'all'])) })
  return { all: scope === 'all', filter }
}

export function listTransactions(data: Data, query: unknown) {
  const { page, pageSize, withTotals, ...filter } = parse(query, {
    ...filterFields,
    page: optional(int(1)),
    pageSize: optional(int(1, 100)),
    withTotals: optional(flag),
  })
  const size = pageSize ?? 20
  const current = page ?? 1
  const rows = matchingTransactions(data, filter)
  const shown = rows.slice((current - 1) * size, current * size)
  const list = { data: shown.map((x) => transactionDto(data, x)), meta: { page: current, pageSize: size, total: rows.length } }
  if (!withTotals) return list
  // Each day on the page with the total of all its matches, including those on other pages.
  const onDate = new Map<string, TransactionRow[]>()
  for (const x of rows) {
    const same = onDate.get(x.date)
    if (same) same.push(x)
    else onDate.set(x.date, [x])
  }
  const days = [...new Set(shown.map((x) => x.date))].map((date) => ({ date, ...totals(onDate.get(date) ?? []) }))
  return { ...list, totals: totals(rows), days }
}

function liveTransaction(data: Data, transactionId: number): TransactionRow {
  const transaction = data.transactions.find((x) => x.id === transactionId && x.deletedAt === null)
  if (!transaction) throw fail(404, t('transactionNotFound'))
  return transaction
}

export const findTransaction = (data: Data, transactionId: number) => transactionDto(data, liveTransaction(data, transactionId))

function assertReferences(data: Data, type: string, categoryId: number, paymentMethodId: number, allowArchivedCategory = false) {
  const category = data.categories.find((c) => c.id === categoryId)
  if (!category) throw fail(400, t('categoryMissing'))
  if (category.type !== type) throw fail(400, t('categoryTypeMismatch'))
  if (category.archivedAt && !allowArchivedCategory) throw fail(400, t('categoryArchived'))
  if (!data.paymentMethods.some((m) => m.id === paymentMethodId)) throw fail(400, t('paymentMethodMissing'))
}

const transactionFields = {
  type: oneOf(TRANSACTION_TYPES),
  amount,
  categoryId: id,
  paymentMethodId: id,
  accountId: optional(id),
  date: localDate,
  time: blankToNull(time),
  note: blankToNull(text(1, 255)),
}

/**
 * The fields of a new transaction, checked; refuses with the reason when one is not valid.
 * One that names no account goes to the default account.
 */
export function checkedTransaction(data: Data, body: unknown) {
  const input = parse(body, transactionFields)
  assertReferences(data, input.type, input.categoryId, input.paymentMethodId)
  return { ...input, accountId: accountFor(data, input.accountId) }
}

export function insertTransaction(data: Data, input: ReturnType<typeof checkedTransaction>): TransactionRow {
  const transaction: TransactionRow = {
    id: nextId(data, 'transactions'),
    ...input,
    time: input.time ?? null,
    note: input.note ?? null,
    deletedAt: null,
    createdAt: now(),
    updatedAt: now(),
  }
  data.transactions.push(transaction)
  return transaction
}

export const createTransaction = (data: Data, body: unknown) => transactionDto(data, insertTransaction(data, checkedTransaction(data, body)))

export function updateTransaction(data: Data, transactionId: number, body: unknown) {
  const input = parse(body, {
    type: optional(transactionFields.type),
    amount: optional(amount),
    categoryId: optional(id),
    paymentMethodId: optional(id),
    accountId: optional(id),
    date: optional(localDate),
    time: transactionFields.time,
    note: transactionFields.note,
  })
  const current = liveTransaction(data, transactionId)
  const type = input.type ?? current.type
  const categoryId = input.categoryId ?? current.categoryId
  const paymentMethodId = input.paymentMethodId ?? current.paymentMethodId
  // Editing other fields of a transaction in an archived category stays allowed.
  assertReferences(data, type, categoryId, paymentMethodId, categoryId === current.categoryId)
  const accountId = input.accountId == null ? current.accountId : accountFor(data, input.accountId)

  Object.assign(current, {
    type,
    categoryId,
    paymentMethodId,
    accountId,
    amount: input.amount ?? current.amount,
    date: input.date ?? current.date,
    // Undefined keeps the value; null clears it.
    time: input.time === undefined ? current.time : input.time,
    note: input.note === undefined ? current.note : input.note,
    updatedAt: now(),
  })
  return transactionDto(data, current)
}

/** Soft delete, so an accidental delete can be undone with `restoreTransaction`. */
export function removeTransaction(data: Data, transactionId: number) {
  Object.assign(liveTransaction(data, transactionId), { deletedAt: now(), updatedAt: now() })
}

export function restoreTransaction(data: Data, transactionId: number) {
  const transaction = data.transactions.find((x) => x.id === transactionId)
  if (!transaction) throw fail(404, t('transactionNotFound'))
  Object.assign(transaction, { deletedAt: null, updatedAt: now() })
  return transactionDto(data, transaction)
}

// ---- Statistics ---------------------------------------------------------------

const MAX_RANGE_DAYS = 366 * 5
const rangeFields = { from: localDate, to: localDate }

function assertRange(from: string, to: string) {
  if (from > to) throw fail(400, 'from must not be after to')
  if (diffDays(from, to) > MAX_RANGE_DAYS) throw fail(400, 'The date range is too large')
}

const inRange = (data: Data, from: string, to: string) =>
  data.transactions.filter((x) => x.deletedAt === null && x.date >= from && x.date <= to)

const SET_ASIDE_TYPES: readonly string[] = ['SAVINGS', 'INVESTMENT']
/**
 * Transfers between an everyday account and savings or an investment, as what they add to the
 * budgets' spending: money put aside counts as spent, money taken back out takes it off. It counts
 * in the overall budget, and in the budget of the category the set-aside account is linked to.
 * Moves between two everyday accounts, or between two set-aside ones, are not in the list.
 */
function setAsideInRange(data: Data, from: string, to: string) {
  const setAside = new Map(data.accounts.filter((a) => SET_ASIDE_TYPES.includes(a.type)).map((a) => [a.id, a]))
  const capitalBack = saleCapitalByTransfer(data)
  return data.transfers
    .filter((x) => x.date >= from && x.date <= to && setAside.has(x.toAccountId) !== setAside.has(x.fromAccountId))
    .map((x) => {
      const into = setAside.get(x.toAccountId)
      const out = capitalBack.get(x.id) ?? x.amount
      return { date: x.date, amount: into ? x.amount : -out, categoryId: (into ?? setAside.get(x.fromAccountId)!).categoryId }
    })
}

/** A fund sale gives back only the capital it took out: its gain or loss never reaches a budget. */
function saleCapitalByTransfer(data: Data) {
  const capital = new Map<number, number>()
  for (const fund of data.funds) {
    const trades = data.fundTrades.filter((x) => x.fundId === fund.id)
    const { sales } = fundPosition(trades)
    for (const trade of trades) {
      const sale = sales.get(trade.id)
      if (trade.transferId !== null && sale) capital.set(trade.transferId, sale.capitalOut)
    }
  }
  return capital
}

function totals(transactions: Data['transactions']) {
  let income = 0
  let expense = 0
  for (const x of transactions) {
    if (x.type === 'INCOME') income += x.amount
    else expense += x.amount
  }
  return { income, expense, balance: income - expense }
}

/** Change from `previous` to `current` in percent; null when there is nothing to compare with. */
function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) * 1000) / Math.abs(previous)) / 10
}

/** The share of the income kept (the balance), in percent; null without income. */
function savingsRate({ income, balance }: { income: number; balance: number }): number | null {
  return income > 0 ? percentOf(balance, income) : null
}

/** Income, expense and balance of a period, compared with the period before it. */
export function summary(data: Data, query: unknown) {
  const { from, to } = parse(query, rangeFields)
  assertRange(from, to)
  const previousRange = previousPeriod(from, to)
  const current = totals(inRange(data, from, to))
  const previous = totals(inRange(data, previousRange.from, previousRange.to))
  return {
    from,
    to,
    ...current,
    savingsRate: savingsRate(current),
    previous: { ...previousRange, ...previous, savingsRate: savingsRate(previous) },
    change: {
      income: changePercent(current.income, previous.income),
      expense: changePercent(current.expense, previous.expense),
      balance: changePercent(current.balance, previous.balance),
    },
  }
}

/**
 * Income and expense of every transaction ever recorded, and the money there is now: what
 * was there to begin with (in the accounts once there are any) plus what came in, minus
 * what went out, plus what the funds added. Transfers move money between accounts and change none of this.
 */
export function balance(data: Data) {
  const all = totals(data.transactions.filter((x) => x.deletedAt === null))
  const opening = data.accounts.reduce((sum, account) => sum + account.openingBalance, data.settings.openingBalance)
  // Buys from before the app and realized fund gains sit in the investment accounts, outside the totals.
  const funds = [...fundBalanceEffects(data).values()].reduce((sum, amount) => sum + amount, 0)
  return { ...all, balance: opening + funds + all.balance }
}

/** Totals per category, largest first, with each category's share of the total. */
export function statsByCategory(data: Data, query: unknown) {
  const { from, to, type: requested } = parse(query, { ...rangeFields, type: optional(oneOf(TRANSACTION_TYPES)) })
  const type: TransactionType = requested ?? 'EXPENSE'
  assertRange(from, to)
  const groups = new Map<number, { amount: number; count: number }>()
  for (const x of inRange(data, from, to)) {
    if (x.type !== type) continue
    const group = groups.get(x.categoryId) ?? { amount: 0, count: 0 }
    groups.set(x.categoryId, { amount: group.amount + x.amount, count: group.count + 1 })
  }
  const amounts = [...groups]
    .sort(([a], [b]) => a - b)
    .map(([categoryId, group]) => ({ category: categoryRef(categoryById(data, categoryId)), ...group }))
  const total = amounts.reduce((sum, row) => sum + row.amount, 0)
  return {
    from,
    to,
    type,
    total,
    items: amounts.sort((a, b) => b.amount - a.amount).map((row) => ({ ...row, percent: percentOf(row.amount, total) })),
  }
}

/**
 * Each category's amount in a period next to the period before it (as `summary` counts it),
 * with the change, the largest change first either way. A category in only one of the two
 * periods is listed with 0 for the other.
 */
export function compareCategories(data: Data, query: unknown) {
  const current = statsByCategory(data, query)
  const previousRange = previousPeriod(current.from, current.to)
  const previous = statsByCategory(data, { ...previousRange, type: current.type })
  const before = new Map(previous.items.map((item) => [item.category.id, item.amount]))
  const now = new Set(current.items.map((item) => item.category.id))
  const rows = [
    ...current.items.map((item) => ({ category: item.category, current: item.amount, previous: before.get(item.category.id) ?? 0 })),
    ...previous.items.filter((item) => !now.has(item.category.id)).map((item) => ({ category: item.category, current: 0, previous: item.amount })),
  ]
  return {
    from: current.from,
    to: current.to,
    type: current.type,
    previous: previousRange,
    items: rows
      .map((row) => ({ ...row, change: row.current - row.previous, percent: changePercent(row.current, row.previous) }))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)),
  }
}

/**
 * How the expenses of a period were spent: per day on average, by day of the week (Monday 1),
 * the five largest, and the payment methods, most used first.
 */
export function spendingHabits(data: Data, query: unknown) {
  const { from, to } = parse(query, rangeFields)
  assertRange(from, to)
  const expenses = inRange(data, from, to).filter((x) => x.type === 'EXPENSE')
  const total = expenses.reduce((sum, x) => sum + x.amount, 0)
  const days = diffDays(from, to) + 1
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, amount: 0, count: 0 }))
  const methods = new Map<number, { amount: number; count: number }>()
  for (const x of expenses) {
    const day = weekdays[weekdayOf(x.date) - 1]
    day.amount += x.amount
    day.count++
    const method = methods.get(x.paymentMethodId) ?? { amount: 0, count: 0 }
    methods.set(x.paymentMethodId, { amount: method.amount + x.amount, count: method.count + 1 })
  }
  // The first of equals wins, so the answer does not depend on the order of the records.
  const busiest = weekdays.reduce((best, day) => (day.amount > best.amount ? day : best))
  return {
    from,
    to,
    days,
    total,
    dailyAverage: Math.round(total / days),
    busiestWeekday: total > 0 ? busiest.weekday : null,
    weekdays: weekdays.map((day) => ({ ...day, percent: percentOf(day.amount, total) })),
    largest: [...expenses]
      .sort((a, b) => b.amount - a.amount || (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
      .slice(0, 5)
      .map((x) => transactionDto(data, x)),
    paymentMethods: [...methods]
      .map(([id, method]) => {
        const row = data.paymentMethods.find((m) => m.id === id)!
        return { paymentMethod: { id: row.id, name: row.name, icon: row.icon }, ...method, percent: percentOf(method.amount, total) }
      })
      .sort((a, b) => b.count - a.count || b.amount - a.amount || a.paymentMethod.id - b.paymentMethod.id),
  }
}

/** Income and expense per day or per month, with empty periods filled with zeros, and their average per period. */
export function timeseries(data: Data, query: unknown) {
  const { from, to, granularity: requested } = parse(query, { ...rangeFields, granularity: optional(oneOf(['day', 'month'])) })
  const granularity = requested ?? 'day'
  assertRange(from, to)
  const periodOf = granularity === 'day' ? (date: string) => date : monthOf
  const periods = granularity === 'day' ? eachDay(from, to) : eachMonth(from, to)
  const points = new Map(periods.map((period) => [period, { period, income: 0, expense: 0 }]))
  for (const x of inRange(data, from, to)) {
    const point = points.get(periodOf(x.date))
    if (!point) continue
    if (x.type === 'INCOME') point.income += x.amount
    else point.expense += x.amount
  }
  const list = [...points.values()]
  const per = (key: 'income' | 'expense') => Math.round(list.reduce((sum, point) => sum + point[key], 0) / list.length)
  // What each period averaged, for a line across the bars.
  return { from, to, granularity, points: list, average: { income: per('income'), expense: per('expense') } }
}

/**
 * A month's spending added up day by day until `date`, next to its overall budget spent
 * evenly, and from `date` on what spending the daily allowance each remaining day would add.
 */
export function spendingPace(data: Data, query: unknown) {
  const { month: requested, date } = parse(query, { month, date: localDate })
  const { from, to } = monthRange(requested)
  const spentOn = new Map<string, number>()
  for (const x of [...inRange(data, from, to).filter((x) => x.type === 'EXPENSE'), ...setAsideInRange(data, from, to)]) {
    spentOn.set(x.date, (spentOn.get(x.date) ?? 0) + x.amount)
  }
  // The overall budget with its pace, as the budget list works it out.
  const { overall } = budgetsOfMonth(data, requested, date)
  const pace = overall?.pace ?? null
  const days = eachDay(from, to)
  let spent = 0
  let spentByDate = 0
  const points = days.map((day, index) => {
    spent += spentOn.get(day) ?? 0
    if (day === date) spentByDate = Math.max(0, spent)
    return {
      date: day,
      spent: day <= date ? Math.max(0, spent) : null,
      budget: overall ? Math.round((overall.amount * (index + 1)) / days.length) : null,
      projected: pace && day >= date ? spentByDate + pace.dailyAllowance * diffDays(date, day) : null,
    }
  })
  return { month: requested, budget: overall?.amount ?? null, dailyAllowance: pace?.dailyAllowance ?? null, points }
}

// ---- Budgets ------------------------------------------------------------------

function budgetById(data: Data, budgetId: number): BudgetRow {
  const budget = data.budgets.find((b) => b.id === budgetId)
  if (!budget) throw fail(404, t('budgetNotFound'))
  return budget
}

/** Budgets of a month with how much of each has been spent, and how that is paced on `date` when given. */
export function budgetsOfMonth(data: Data, requested: string = monthOf(localToday()), date?: string) {
  const { from, to } = monthRange(requested)
  const spentByCategory = new Map<number, number>()
  let totalSpent = 0
  for (const x of inRange(data, from, to)) {
    if (x.type !== 'EXPENSE') continue
    spentByCategory.set(x.categoryId, (spentByCategory.get(x.categoryId) ?? 0) + x.amount)
    totalSpent += x.amount
  }
  for (const x of setAsideInRange(data, from, to)) {
    totalSpent += x.amount
    if (x.categoryId !== null) spentByCategory.set(x.categoryId, (spentByCategory.get(x.categoryId) ?? 0) + x.amount)
  }
  const thresholds = data.settings.budgetThresholds
  const withProgress = (budget: BudgetRow) => {
    // Taking out more than was put aside this month cannot undo more than was spent.
    const spent = Math.max(0, budget.categoryId === null ? totalSpent : (spentByCategory.get(budget.categoryId) ?? 0))
    return {
      id: budget.id,
      month: budget.month,
      category: budget.categoryId === null ? null : categoryRef(categoryById(data, budget.categoryId)),
      amount: budget.amount,
      ...computeBudgetProgress(budget.amount, spent, thresholds),
      ...(date ? { pace: computeBudgetPace(budget.amount, spent, budget.month, date) } : {}),
    }
  }
  const budgets = data.budgets.filter((b) => b.month === requested)
  return {
    month: requested,
    thresholds,
    overall: budgets.filter((b) => b.categoryId === null).map(withProgress)[0] ?? null,
    categories: budgets.filter((b) => b.categoryId !== null).map(withProgress),
  }
}

export function listBudgets(data: Data, query: unknown) {
  const input = parse(query, { month: optional(month), date: optional(localDate) })
  return budgetsOfMonth(data, input.month ?? undefined, input.date ?? undefined)
}

export function createBudget(data: Data, body: unknown) {
  const input = parse(body, { month, categoryId: optional(id), amount })
  const categoryId = input.categoryId ?? null
  if (categoryId !== null && !data.categories.some((c) => c.id === categoryId && c.type === 'EXPENSE')) {
    throw fail(400, t('expenseCategoryMissing'))
  }
  // One budget per month for the whole month, and one per category.
  if (data.budgets.some((b) => b.month === input.month && b.categoryId === categoryId)) throw fail(409, t('budgetExists'))
  const budget: BudgetRow = { id: nextId(data, 'budgets'), month: input.month, categoryId, amount: input.amount, createdAt: now(), updatedAt: now() }
  data.budgets.push(budget)
  return { id: budget.id }
}

export function updateBudget(data: Data, budgetId: number, body: unknown) {
  const input = parse(body, { amount })
  Object.assign(budgetById(data, budgetId), { amount: input.amount, updatedAt: now() })
  return { id: budgetId }
}

export function removeBudget(data: Data, budgetId: number) {
  budgetById(data, budgetId)
  data.budgets = data.budgets.filter((b) => b.id !== budgetId)
}

/** Copies the budgets of one month into another, skipping any that already exist. */
export function copyBudgets(data: Data, body: unknown) {
  const { fromMonth, toMonth } = parse(body, { fromMonth: month, toMonth: month })
  const active = (categoryId: number | null) => categoryId === null || data.categories.some((c) => c.id === categoryId && c.archivedAt === null)
  const taken = new Set(data.budgets.filter((b) => b.month === toMonth).map((b) => b.categoryId))
  // Copies get their ids in scope order (categories by id as text, then the overall budget),
  // the order the reference answers in api.test.ts were recorded with.
  const scope = (b: BudgetRow) => (b.categoryId === null ? 'overall' : `category:${b.categoryId}`)
  const copies = data.budgets
    .filter((b) => b.month === fromMonth && active(b.categoryId) && !taken.has(b.categoryId))
    .sort((a, b) => (scope(a) < scope(b) ? -1 : 1))
    .map((b): BudgetRow => ({ id: nextId(data, 'budgets'), month: toMonth, categoryId: b.categoryId, amount: b.amount, createdAt: now(), updatedAt: now() }))
  data.budgets.push(...copies)
  return { copied: copies.length }
}

// ---- Reminders and notifications ----------------------------------------------

function reminderDto(data: Data, reminder: ReminderRow) {
  const category = reminder.categoryId === null ? undefined : data.categories.find((c) => c.id === reminder.categoryId)
  return {
    id: reminder.id,
    type: reminder.type,
    title: reminder.title,
    time: reminder.time,
    amount: reminder.amount,
    dayOfMonth: reminder.dayOfMonth,
    category: category ? categoryRef(category) : null,
    enabled: reminder.enabled,
    // Only a fund buy names a fund, so the other reminders answer as they did before funds.
    ...(reminder.type === 'FUND_PURCHASE' ? { fundId: reminder.fundId, accountId: reminder.accountId } : {}),
  }
}

const reminderFields = {
  title: text(1, 100, { trim: true }),
  time: optional(time),
  amount: optional(amount),
  dayOfMonth: optional(int(1, 31)),
  categoryId: optional(id),
  enabled: optional(bool),
  fundId: optional(id),
  accountId: optional(id),
}

interface ReminderValues {
  time?: string | null
  amount?: number | null
  dayOfMonth?: number | null
  categoryId?: number | null
  fundId?: number | null
  accountId?: number | null
}

/** Checks the fields each reminder type requires and drops the ones it does not use. */
function normalizeReminder(data: Data, type: ReminderType, fields: ReminderValues, reminderId?: number) {
  if (type === 'FUND_PURCHASE') {
    if (!fields.amount || !fields.dayOfMonth || fields.fundId == null || fields.categoryId != null) throw fail(400, t('reminderRecurringNeedsFields'))
    if (!data.funds.some((f) => f.id === fields.fundId)) throw fail(404, t('fundNotFound'))
    // One monthly buy per fund: it is what the fund page shows and edits.
    if (data.reminders.some((r) => r.fundId === fields.fundId && r.id !== reminderId)) throw fail(409, t('fundReminderExists'))
    const accountId = fields.accountId == null ? null : accountFor(data, fields.accountId)
    return { time: null, amount: fields.amount, dayOfMonth: fields.dayOfMonth, categoryId: null, fundId: fields.fundId, accountId }
  }
  if (fields.fundId != null || fields.accountId != null) throw fail(400, t('reminderRecurringNeedsFields'))
  if (type === 'DAILY') {
    if (!fields.time) throw fail(400, t('reminderDailyNeedsTime'))
    return { time: fields.time, amount: null, dayOfMonth: null, categoryId: null, fundId: null, accountId: null }
  }
  if (!fields.amount || !fields.dayOfMonth) throw fail(400, t('reminderRecurringNeedsFields'))
  if (fields.categoryId != null && !data.categories.some((c) => c.id === fields.categoryId && c.type === 'EXPENSE')) {
    throw fail(400, t('expenseCategoryMissing'))
  }
  return { time: null, amount: fields.amount, dayOfMonth: fields.dayOfMonth, categoryId: fields.categoryId ?? null, fundId: null, accountId: null }
}

export const listReminders = (data: Data) => data.reminders.map((reminder) => reminderDto(data, reminder))

export function createReminder(data: Data, body: unknown) {
  const input = parse(body, { type: oneOf(REMINDER_TYPES), ...reminderFields })
  const reminder: ReminderRow = {
    id: nextId(data, 'reminders'),
    type: input.type,
    title: input.title,
    ...normalizeReminder(data, input.type, input),
    enabled: input.enabled ?? true,
    createdAt: now(),
    updatedAt: now(),
  }
  data.reminders.push(reminder)
  return reminderDto(data, reminder)
}

export function updateReminder(data: Data, reminderId: number, body: unknown) {
  const input = parse(body, { ...reminderFields, title: optional(reminderFields.title) })
  const current = data.reminders.find((r) => r.id === reminderId)
  if (!current) throw fail(404, t('reminderNotFound'))
  // Undefined keeps a value; null clears it, and the type then decides whether that is allowed.
  const kept = <K extends keyof ReminderValues>(key: K) => (input[key] === undefined ? current[key] : input[key])
  const values = normalizeReminder(data, current.type, {
    time: kept('time'),
    amount: kept('amount'),
    dayOfMonth: kept('dayOfMonth'),
    categoryId: kept('categoryId'),
    fundId: kept('fundId'),
    accountId: kept('accountId'),
  }, reminderId)
  Object.assign(current, values, { title: input.title ?? current.title, enabled: input.enabled ?? current.enabled, updatedAt: now() })
  return reminderDto(data, current)
}

export function removeReminder(data: Data, reminderId: number) {
  if (!data.reminders.some((r) => r.id === reminderId)) throw fail(404, t('reminderNotFound'))
  data.reminders = data.reminders.filter((r) => r.id !== reminderId)
}

/**
 * Reminders and budget alerts that are due now and have not been dismissed. Worked out
 * when asked, from the reminders, the budgets and the transactions, so nothing runs in the background.
 */
export function listNotifications(data: Data, query: unknown) {
  const input = parse(query, { date: optional(localDate), time: optional(time) })
  const date = input.date ?? localToday()
  const budgets = budgetsOfMonth(data, monthOf(date))
  const dismissed = new Set(data.dismissals.map((d) => d.key))
  return [
    ...budgetNotifications([...(budgets.overall ? [budgets.overall] : []), ...budgets.categories]),
    ...reminderNotifications(
      data.reminders.filter((r) => r.enabled),
      {
        date,
        time: input.time ?? localTime(),
        hasTransactionToday: data.transactions.some((x) => x.deletedAt === null && x.date === date),
        lastBuyOf: (fundId) =>
          data.fundTrades
            .filter((x) => x.fundId === fundId && x.kind === 'BUY')
            .reduce<string | null>((last, x) => (last === null || x.date > last ? x.date : last), null),
      },
    ),
  ].filter((notification) => !dismissed.has(notification.key))
}

export function dismissNotification(data: Data, body: unknown) {
  const { key } = parse(body, { key: text(1, 100) })
  if (!data.dismissals.some((d) => d.key === key)) data.dismissals.push({ key, createdAt: now() })
}

// ---- Settings -----------------------------------------------------------------

export const getSettings = (data: Data) => ({
  currency: data.settings.currency,
  budgetThresholds: data.settings.budgetThresholds,
  openingBalance: data.settings.openingBalance,
})

export function updateSettings(data: Data, body: unknown) {
  const { budgetThresholds, openingBalance } = parse(body, {
    budgetThresholds: optional(listOf(int(1, 100), 1, 6)),
    openingBalance: optional(int(0, MAX_AMOUNT)),
  })
  // With accounts, the money there was to begin with is kept on each of them.
  if (openingBalance != null && data.accounts.length > 0) throw fail(409, t('openingBalanceOnAccounts'))
  if (budgetThresholds) data.settings.budgetThresholds = [...budgetThresholds].sort((a, b) => a - b)
  if (openingBalance != null) data.settings.openingBalance = openingBalance
  return getSettings(data)
}
