import type { Workbook } from 'exceljs'
import type { TransactionType } from './lib/constants'
import { localToday, monthOf, monthRange } from './lib/date.util'
import { t } from './lib/i18n'
import { normalizeText } from './lib/text.util'
import type { Column, Plain } from './lib/excel-cells'
import {
  addSheet,
  columnOf,
  COLUMNS,
  display,
  HEADERS,
  MAX_EXCEL_BYTES,
  MAX_EXCEL_ROWS,
  parseAmount,
  parseDate,
  parseTime,
  parseType,
  plain,
  REQUIRED_COLUMNS,
  TRANSACTION_COLUMNS,
  TRANSACTION_SHEET,
  XLSX_MIME,
} from './lib/excel-cells'
import { transactionKey } from './lib/transaction-key'
import { accountFor } from './accounts'
import { overdrawn } from './lib/account-balance'
import { formatVnd } from './lib/money.util'
import { matchingTransactions, parseExportQuery } from './handlers'
import { fail, flag, optional, parse } from './http'
import type { Data } from './store'
import { draftOf, nextId } from './store'

// Excel import and export. Reading cells and building sheets is in lib/excel-cells.ts.
// The Excel library is large, so the app hands it in only when one of these runs.

/** The part of the `exceljs` module this file uses. */
export interface ExcelModule {
  Workbook: new () => Workbook
}

export interface FileResult {
  bytes: Uint8Array
  filename: string
  mimeType: string
}

// Icon and colour of a category or payment method created by an import; the user can
// change them afterwards on the Categories screen.
const NEW_CATEGORY = { icon: '📦', color: '#64748B' }
const NEW_METHOD_ICON = '🔖'

// The account column is only there once there are accounts, so it is not one of COLUMNS:
// a file without it is complete, and its rows go to the default account.
const ACCOUNT_COLUMN = { header: 'Account', width: 24 }
const ACCOUNT_HEADERS = ['account', 'tai khoan']

const MAX_ISSUES = 200
const SAMPLE_SIZE = 5

type Cells = Record<Column, string>

interface RowValue {
  type: TransactionType
  amount: number
  date: string
  time: string | null
  note: string | null
  /** Name as stored, or as it will be created */
  category: string
  /** Missing when the category is to be created */
  categoryId?: number
  paymentMethod: string
  paymentMethodId?: number
  /** null while there is no account */
  accountId: number | null
}

interface Row {
  /** Row number in the sheet, as Excel shows it */
  row: number
  cells: Cells
  /** The account cell as written; kept apart from `cells`, which hold the columns every file has */
  account: string
  errors: string[]
  /** Why the row repeats a transaction; set only on rows without errors */
  duplicate?: string
  value?: RowValue
}

type ValidRow = Row & { value: RowValue }

interface Analysis {
  sheet: string
  rows: Row[]
  /** Rows that will be written with the chosen options */
  importable: ValidRow[]
  newCategories: { name: string; type: TransactionType }[]
  newPaymentMethods: string[]
}

interface ImportOptions {
  createMissing?: boolean | null
  importDuplicates?: boolean | null
  /** The file replaces every transaction there is. What both apps send; without it the rows are added. */
  replace?: boolean | null
}

const optionsOf = (query: unknown): ImportOptions =>
  parse(query, { createMissing: optional(flag), importDuplicates: optional(flag), replace: optional(flag) })

/** Exact name first, then the only one that differs by letter case. Never a guess. */
function findByName<T extends { name: string }>(items: T[], name: string): T | undefined {
  const wanted = name.normalize('NFC')
  const exact = items.find((item) => item.name.normalize('NFC') === wanted)
  if (exact) return exact
  const loose = items.filter((item) => item.name.normalize('NFC').toLowerCase() === wanted.toLowerCase())
  return loose.length === 1 ? loose[0] : undefined
}

async function toFile(workbook: Workbook, filename: string): Promise<FileResult> {
  return { bytes: new Uint8Array(await workbook.xlsx.writeBuffer()), filename, mimeType: XLSX_MIME }
}

// ---- Export -------------------------------------------------------------------

function addNameSheets(workbook: Workbook, data: Data, includeArchived: boolean) {
  const shown = <T extends { archivedAt: string | null }>(items: T[]) => items.filter((item) => includeArchived || item.archivedAt === null)
  addSheet(
    workbook,
    'Categories',
    [
      { header: 'Name', width: 24 },
      { header: 'Type', width: 12 },
      { header: 'Icon', width: 8 },
      { header: 'Color', width: 12 },
      { header: 'Archived', width: 10 },
    ],
    shown(data.categories).map((c) => [c.name, c.type, c.icon, c.color, c.archivedAt !== null]),
  )
  addSheet(
    workbook,
    'Payment Methods',
    [
      { header: 'Name', width: 24 },
      { header: 'Icon', width: 8 },
      { header: 'Archived', width: 10 },
    ],
    shown(data.paymentMethods).map((m) => [m.name, m.icon, m.archivedAt !== null]),
  )
  if (data.accounts.length > 0) {
    addSheet(
      workbook,
      'Accounts',
      [
        { header: 'Name', width: 24 },
        { header: 'Type', width: 14 },
        { header: 'Opening Balance', width: 18, format: '#,##0' },
        { header: 'Default', width: 10 },
      ],
      data.accounts.map((a) => [a.name, a.type, a.openingBalance, a.isDefault]),
    )
  }
}

function addPlanSheets(workbook: Workbook, data: Data) {
  const categoryName = (id: number | null) => (id === null ? null : (data.categories.find((c) => c.id === id)?.name ?? null))
  addSheet(
    workbook,
    'Budgets',
    [
      { header: 'Month', width: 10, format: '@' },
      { header: 'Scope', width: 12 },
      { header: 'Category', width: 24 },
      { header: 'Amount', width: 18, format: '#,##0' },
    ],
    [...data.budgets]
      .sort((a, b) => (a.month === b.month ? a.id - b.id : a.month < b.month ? 1 : -1))
      .map((b) => [b.month, b.categoryId === null ? 'OVERALL' : 'CATEGORY', categoryName(b.categoryId), b.amount]),
  )
  addSheet(
    workbook,
    'Reminders',
    [
      { header: 'Type', width: 20 },
      { header: 'Title', width: 40 },
      { header: 'Time', width: 10, format: '@' },
      { header: 'Amount', width: 18, format: '#,##0' },
      { header: 'Day of Month', width: 14 },
      { header: 'Category', width: 24 },
      { header: 'Enabled', width: 10 },
    ],
    data.reminders.map((r) => [r.type, r.title, r.time, r.amount, r.dayOfMonth, categoryName(r.categoryId), r.enabled]),
  )
  if (data.accounts.length > 0) {
    const accountName = (id: number) => data.accounts.find((a) => a.id === id)?.name ?? ''
    addSheet(
      workbook,
      'Transfers',
      [
        { header: 'Date', width: 14, format: '@' },
        { header: 'From', width: 24 },
        { header: 'To', width: 24 },
        { header: 'Amount', width: 18, format: '#,##0' },
        { header: 'Note', width: 40 },
      ],
      [...data.transfers]
        .sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1))
        .map((x) => [x.date, accountName(x.fromAccountId), accountName(x.toAccountId), x.amount, x.note]),
    )
  }
}

const transactionColumns = (data: Data) => (data.accounts.length > 0 ? [...TRANSACTION_COLUMNS, ACCOUNT_COLUMN] : TRANSACTION_COLUMNS)

/** An empty Transactions sheet, the names it may use and how to fill it in. */
export function template(excel: ExcelModule, data: Data): Promise<FileResult> {
  const workbook = new excel.Workbook()
  addSheet(workbook, TRANSACTION_SHEET, transactionColumns(data), [])
  addNameSheets(workbook, data, false)
  const [title, ...lines] = t('excelInstructions').split('\n')
  addSheet(
    workbook,
    'Instructions',
    [{ header: title, width: 120 }],
    lines.map((line) => [line]),
  )
  return toFile(workbook, 'transactions-template.xlsx')
}

/** Every transaction the filter matches; with scope "all", the other data too. */
export function exportWorkbook(excel: ExcelModule, data: Data, query: unknown): Promise<FileResult> {
  const { all, filter: checked } = parseExportQuery(query)
  const workbook = new excel.Workbook()
  const name = <T extends { id: number; name: string }>(items: T[], id: number) => items.find((item) => item.id === id)?.name ?? ''
  addSheet(
    workbook,
    TRANSACTION_SHEET,
    transactionColumns(data),
    matchingTransactions(data, checked).map((x) => [
      x.type,
      x.amount,
      name(data.categories, x.categoryId),
      x.date,
      x.time,
      name(data.paymentMethods, x.paymentMethodId),
      x.note,
      ...(x.accountId === null ? [] : [name(data.accounts, x.accountId)]),
    ]),
  )
  if (all) {
    addNameSheets(workbook, data, true)
    addPlanSheets(workbook, data)
  }

  const { from, to } = checked
  const wholeMonth = from && to && from.endsWith('-01') && monthRange(monthOf(from)).to === to
  const filename = all
    ? `money-management-${localToday()}.xlsx`
    : wholeMonth
      ? `transactions-${monthOf(from)}.xlsx`
      : from || to
        ? `transactions-${from ?? 'start'}_${to ?? 'end'}.xlsx`
        : `transactions-all-${localToday()}.xlsx`
  return toFile(workbook, filename)
}

// ---- Import -------------------------------------------------------------------

function report(analysis: Analysis) {
  const { rows } = analysis
  const failed = rows.filter((row) => row.errors.length > 0)
  const duplicates = rows.filter((row) => row.duplicate)
  const issues = [
    ...failed.map((row) => ({ row: row.row, kind: 'error' as const, cells: row.cells, messages: row.errors })),
    ...duplicates.map((row) => ({ row: row.row, kind: 'duplicate' as const, cells: row.cells, messages: [row.duplicate ?? ''] })),
  ].sort((a, b) => a.row - b.row)

  return {
    sheet: analysis.sheet,
    total: rows.length,
    valid: rows.length - failed.length,
    errors: failed.length,
    duplicates: duplicates.length,
    toImport: analysis.importable.length,
    newCategories: analysis.newCategories,
    newPaymentMethods: analysis.newPaymentMethods,
    issues: issues.slice(0, MAX_ISSUES),
    /** Issues left out of `issues`; the error file has every refused row */
    issuesOmitted: Math.max(0, issues.length - MAX_ISSUES),
    sample: analysis.importable.slice(0, SAMPLE_SIZE).map(({ row, cells }) => ({ row, cells })),
  }
}

/**
 * A row is a duplicate when a transaction that is not deleted has the same type, amount,
 * date, time, category, payment method, note and account, or when an earlier row of the file does.
 */
function markDuplicates(data: Data, rows: ValidRow[], replace: boolean) {
  // A file that replaces everything cannot repeat what it is about to delete; only its own rows can repeat.
  const existing = new Set(replace ? [] : data.transactions.filter((x) => x.deletedAt === null).map((x) => transactionKey(x)))
  const firstRow = new Map<string, number>()
  for (const row of rows) {
    const v = row.value
    const key = transactionKey({
      ...v,
      categoryId: v.categoryId ?? `new ${v.category}`,
      paymentMethodId: v.paymentMethodId ?? `new ${v.paymentMethod}`,
    })
    const first = firstRow.get(key)
    if (existing.has(key)) row.duplicate = t('excelDuplicateExisting')
    else if (first !== undefined) row.duplicate = t('excelDuplicateInFile', { row: first })
    else firstRow.set(key, row.row)
  }
}

/** Reads and checks every row. Throws 400 when the file as a whole cannot be used. */
async function analyze(excel: ExcelModule, data: Data, file: Uint8Array | undefined, options: ImportOptions): Promise<Analysis> {
  if (!file) throw fail(400, t('fileRequired'))
  if (file.byteLength > MAX_EXCEL_BYTES) throw fail(413, 'File too large')
  const workbook = new excel.Workbook()
  try {
    // ExcelJS types its own `Buffer`; bytes are what it reads at run time.
    await workbook.xlsx.load(file as unknown as ArrayBuffer)
  } catch {
    throw fail(400, t('excelInvalidFile'))
  }
  const sheet = workbook.worksheets.find((s) => ['transactions', 'giao dich'].includes(normalizeText(s.name))) ?? workbook.worksheets[0]
  if (!sheet) throw fail(400, t('excelInvalidFile'))

  // Columns are found by their header, so their order in the file is free.
  const columnIndex: Partial<Record<Column, number>> = {}
  let accountIndex: number | undefined
  sheet.getRow(1).eachCell((cell, index) => {
    const header = display(plain(cell.value))
    const column = columnOf(header)
    if (column) columnIndex[column] ??= index
    else if (ACCOUNT_HEADERS.includes(normalizeText(header).replace(/\s+/g, ' '))) accountIndex ??= index
  })
  const missing = REQUIRED_COLUMNS.filter((c) => !columnIndex[c])
  if (missing.length > 0) {
    throw fail(400, t('excelMissingColumns', { sheet: sheet.name, columns: missing.map((c) => HEADERS[c]).join(', ') }))
  }

  const raws: { row: number; raw: Record<Column, Plain>; account: string }[] = []
  sheet.eachRow((row, number) => {
    if (number === 1) return
    const raw = Object.fromEntries(
      COLUMNS.map((column) => {
        const index = columnIndex[column]
        return [column, index ? plain(row.getCell(index).value) : null]
      }),
    ) as Record<Column, Plain>
    // A row with nothing in the known columns is blank, not wrong.
    const account = accountIndex ? display(plain(row.getCell(accountIndex).value)).trim() : ''
    if (COLUMNS.some((column) => raw[column] !== null)) raws.push({ row: number, raw, account })
  })
  if (raws.length === 0) throw fail(400, t('excelNoRows'))
  if (raws.length > MAX_EXCEL_ROWS) throw fail(400, t('excelTooManyRows', { max: MAX_EXCEL_ROWS }))

  // Names the file introduces, in the spelling of their first row.
  const pendingCategories: { name: string; type: TransactionType }[] = []
  const pendingMethods: { name: string }[] = []

  const defaultAccountId = accountFor(data, null)

  const rows = raws.map(({ row, raw, account }): Row => {
    const cells = Object.fromEntries(COLUMNS.map((column) => [column, display(raw[column])])) as Cells
    const errors: string[] = []
    const required = (column: Column) => errors.push(t('excelRequired', { column: HEADERS[column] }))

    let type: TransactionType | null = null
    if (raw.type === null) required('type')
    else if (!(type = parseType(raw.type))) errors.push(t('excelTypeInvalid', { value: cells.type }))

    let amount: number | null = null
    if (raw.amount === null) required('amount')
    else if (!(amount = parseAmount(raw.amount))) errors.push(t('excelAmountInvalid', { value: cells.amount }))

    let date: string | null = null
    let time: string | null = null
    if (raw.date === null) required('date')
    else {
      const parsed = parseDate(raw.date)
      if (parsed) ({ date, time } = parsed)
      else errors.push(t('excelDateInvalid', { value: cells.date }))
    }
    if (raw.time !== null) {
      const parsed = parseTime(raw.time)
      if (parsed) time = parsed
      else errors.push(t('excelTimeInvalid', { value: cells.time }))
    }
    // Show what was understood, in the form the app stores it.
    if (type) cells.type = type
    if (amount) cells.amount = String(amount)
    if (date) cells.date = date
    if (time) cells.time = time

    let categoryId: number | undefined
    if (raw.category === null) required('category')
    else if (type) {
      // Without a valid type there is no telling which category is meant.
      const sameType = (c: { type: string }) => c.type === type
      const existing = findByName(data.categories.filter(sameType), cells.category)
      const pending = findByName(pendingCategories.filter(sameType), cells.category)
      if (existing?.archivedAt) errors.push(t('excelCategoryArchived', { name: existing.name }))
      else if (existing) {
        categoryId = existing.id
        cells.category = existing.name
      } else if (!options.createMissing) errors.push(t('excelCategoryNotFound', { name: cells.category, type }))
      else if (cells.category.length > 50) errors.push(t('excelNameTooLong', { name: cells.category }))
      else if (pending) cells.category = pending.name
      else pendingCategories.push({ name: cells.category, type })
    }

    let paymentMethodId: number | undefined
    if (raw.paymentMethod === null) required('paymentMethod')
    else {
      const existing = findByName(data.paymentMethods, cells.paymentMethod)
      const pending = findByName(pendingMethods, cells.paymentMethod)
      if (existing) {
        paymentMethodId = existing.id
        cells.paymentMethod = existing.name
      } else if (!options.createMissing) errors.push(t('excelPaymentMethodNotFound', { name: cells.paymentMethod }))
      else if (cells.paymentMethod.length > 50) errors.push(t('excelNameTooLong', { name: cells.paymentMethod }))
      else if (pending) cells.paymentMethod = pending.name
      else pendingMethods.push({ name: cells.paymentMethod })
    }

    if (cells.note.length > 255) errors.push(t('excelNoteTooLong'))

    // A row that names no account goes to the default one; a name the app does not know is never guessed at.
    let accountId = defaultAccountId
    if (account !== '') {
      const existing = findByName(data.accounts, account)
      if (existing) accountId = existing.id
      else errors.push(t('excelAccountNotFound', { name: account }))
    }

    if (errors.length > 0 || !type || !amount || !date) return { row, cells, account, errors }
    return {
      row,
      cells,
      account,
      errors,
      value: { type, amount, date, time, note: cells.note || null, category: cells.category, categoryId, paymentMethod: cells.paymentMethod, paymentMethodId, accountId },
    }
  })

  const valid = rows.filter((row): row is ValidRow => row.value !== undefined)
  markDuplicates(data, valid, options.replace === true)
  const importable = valid.filter((row) => options.importDuplicates || !row.duplicate)

  // Only what an imported row needs is created.
  const newCategories = new Map<string, { name: string; type: TransactionType }>()
  const newPaymentMethods = new Set<string>()
  for (const { value } of importable) {
    if (value.categoryId === undefined) newCategories.set(`${value.type} ${value.category}`, { name: value.category, type: value.type })
    if (value.paymentMethodId === undefined) newPaymentMethods.add(value.paymentMethod)
  }

  return { sheet: sheet.name, rows, importable, newCategories: [...newCategories.values()], newPaymentMethods: [...newPaymentMethods] }
}

/** What an import of this file would do. Writes nothing. */
export async function previewImport(excel: ExcelModule, data: Data, query: unknown, file: Uint8Array | undefined) {
  const options = optionsOf(query)
  const analysis = await analyze(excel, data, file, options)
  if (!options.replace) return report(analysis)
  // The import is tried on a copy, to say before anything is written how many transactions go and
  // whether an account would end below zero, which the import itself would then refuse.
  const after = draftOf(data)
  writeRows(after, analysis, true)
  const short = overdrawn(data, after)
  const name = short && data.accounts.find((a) => a.id === short.id)?.name
  return {
    ...report(analysis),
    replaces: data.transactions.filter((x) => x.deletedAt === null).length,
    overdraft: short ? t('accountBalanceNegative', { name: name ?? '', amount: formatVnd(-short.balance) }) : null,
  }
}

/**
 * Imports the rows that passed every check into `data`, which is a draft the caller keeps
 * only when this returns: the rows are all written or none is. Rows with errors are never
 * written; they are reported, and `errorFile` returns them for fixing.
 */
export async function importRows(excel: ExcelModule, data: Data, query: unknown, file: Uint8Array | undefined) {
  const options = optionsOf(query)
  const analysis = await analyze(excel, data, file, options)
  writeRows(data, analysis, options.replace === true)
  return { ...report(analysis), imported: analysis.importable.length }
}

/** Writes the importable rows, and what they need, into `data`; replacing, the transactions there were go first. */
function writeRows(data: Data, analysis: Analysis, replace: boolean) {
  // Deleted ones too: a replaced list has nothing left to bring back.
  if (replace) data.transactions = []
  const now = new Date().toISOString()
  const stamps = { createdAt: now, updatedAt: now }

  const categoryIds = new Map<string, number>()
  for (const { name, type } of analysis.newCategories) {
    const id = nextId(data, 'categories')
    data.categories.push({ id, name, type, ...NEW_CATEGORY, archivedAt: null, ...stamps })
    categoryIds.set(`${type} ${name}`, id)
  }
  const methodIds = new Map<string, number>()
  for (const name of analysis.newPaymentMethods) {
    const id = nextId(data, 'paymentMethods')
    data.paymentMethods.push({ id, name, icon: NEW_METHOD_ICON, archivedAt: null, ...stamps })
    methodIds.set(name, id)
  }
  const created = (ids: Map<string, number>, key: string) => {
    const id = ids.get(key)
    if (id === undefined) throw new Error(`Nothing created for ${key}`)
    return id
  }
  for (const { value: v } of analysis.importable) {
    data.transactions.push({
      id: nextId(data, 'transactions'),
      type: v.type,
      amount: v.amount,
      categoryId: v.categoryId ?? created(categoryIds, `${v.type} ${v.category}`),
      paymentMethodId: v.paymentMethodId ?? created(methodIds, v.paymentMethod),
      date: v.date,
      time: v.time,
      note: v.note,
      accountId: v.accountId,
      deletedAt: null,
      ...stamps,
    })
  }
}

/** The rows that were refused, with the reason in a last column, ready to fix and import again. */
export async function errorFile(excel: ExcelModule, data: Data, query: unknown, file: Uint8Array | undefined): Promise<FileResult> {
  const { rows } = await analyze(excel, data, file, optionsOf(query))
  const workbook = new excel.Workbook()
  addSheet(
    workbook,
    TRANSACTION_SHEET,
    [...transactionColumns(data), { header: 'Error', width: 80 }],
    rows
      .filter((row) => row.errors.length > 0)
      .map((row) => [
        ...COLUMNS.map((column) => (column === 'amount' ? (parseAmount(row.cells.amount) ?? row.cells.amount) : row.cells[column] || null)),
        // The account comes back as it was written, so a fixed file imports into the same account.
        ...(data.accounts.length > 0 ? [row.account || null] : []),
        row.errors.join('; '),
      ]),
  )
  return toFile(workbook, 'transactions-errors.xlsx')
}
