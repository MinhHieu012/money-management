import { parseLanguage, setLanguage } from './lib/i18n'
import * as accounts from './accounts'
import { assetMix } from './assets'
import * as backup from './backup'
import * as bankNotifications from './bank-notifications'
import type { ExcelModule, FileResult } from './excel'
import * as excel from './excel'
import * as funds from './funds'
import * as goals from './goals'
import * as handlers from './handlers'
import { paymentQrForTransfer, previewPaymentQr } from './payment-qr'
import { fail, HttpError, idOf } from './http'
import type { Data, Persistence } from './store'
import { draftOf, seed, upgrade } from './store'

export type { ExcelModule, FileResult } from './excel'
export type { Data, Persistence } from './store'

// The app's API. It is shaped like a REST service (paths, JSON, status codes) but runs
// inside the app: the web and mobile clients call `request()` where a client of a server
// would call `fetch()`, and everything above their API client is written against that shape.

export interface LocalRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  /** e.g. `/transactions/12` */
  path: string
  /** The query string, as values */
  params?: Record<string, unknown>
  body?: unknown
  /** The content of an uploaded file */
  file?: Uint8Array
  /** Language for the messages in the answer: a tag such as "en" or "vi-VN" */
  language?: string
}

export interface LocalResponse {
  status: number
  /** The JSON body; an error body has `statusCode` and `message` */
  body?: unknown
  /** Set instead of `body` by the endpoints that download a file */
  file?: FileResult
  /**
   * The request was fine but could not be carried out, which on a device means the data
   * could not be read or saved. Apps show their own message for it.
   */
  failed?: true
}

export interface LocalApiOptions {
  persistence: Persistence
  /** Loads the Excel library when an Excel endpoint is first used */
  loadExcel: () => Promise<ExcelModule>
}

interface Context {
  data: Data
  query: Record<string, unknown>
  body: unknown
  file: Uint8Array | undefined
  /** The ids captured from the path */
  ids: number[]
  excel: () => Promise<ExcelModule>
}

type Result = { status?: number; body?: unknown; file?: FileResult }

interface Route {
  method: LocalRequest['method']
  pattern: RegExp
  /** Changes data: runs on a draft that is saved and kept only if the handler succeeds */
  write?: boolean
  /**
   * A write that may leave an account lower than it was and below zero: creating or deleting an
   * account moves no money in or out of the app, and a restore takes a file as it is.
   */
  unchecked?: boolean
  run: (context: Context) => Result | Promise<Result>
}

const json = (body: unknown, status = 200): Result => ({ status, body })
const empty: Result = { status: 204 }
const ID = '(-?\\w+)'

function route(method: Route['method'], path: string, run: Route['run'], write = false): Route {
  return { method, pattern: new RegExp(`^${path.replace(/:id/g, ID)}$`), run, write }
}
const read = (path: string, run: Route['run']) => route('GET', path, run)
const write = (method: Route['method'], path: string, run: Route['run']) => route(method, path, run, true)
const unchecked = (method: Route['method'], path: string, run: Route['run']): Route => ({ ...write(method, path, run), unchecked: true })

const ROUTES: Route[] = [
  read('/categories', (c) => json(handlers.listCategories(c.data, c.query))),
  write('POST', '/categories', (c) => json(handlers.createCategory(c.data, c.body), 201)),
  write('PATCH', '/categories/:id', (c) => json(handlers.updateCategory(c.data, c.ids[0], c.body))),
  write('POST', '/categories/:id/archive', (c) => json(handlers.setCategoryArchived(c.data, c.ids[0], true))),
  write('POST', '/categories/:id/restore', (c) => json(handlers.setCategoryArchived(c.data, c.ids[0], false))),
  write('DELETE', '/categories/:id', (c) => (handlers.removeCategory(c.data, c.ids[0], c.query), empty)),

  read('/payment-methods', (c) => json(handlers.listPaymentMethods(c.data))),

  read('/transactions', (c) => json(handlers.listTransactions(c.data, c.query))),
  read('/transactions/:id', (c) => json(handlers.findTransaction(c.data, c.ids[0]))),
  write('POST', '/transactions', (c) => json(handlers.createTransaction(c.data, c.body), 201)),
  write('PATCH', '/transactions/:id', (c) => json(handlers.updateTransaction(c.data, c.ids[0], c.body))),
  write('DELETE', '/transactions/:id', (c) => (handlers.removeTransaction(c.data, c.ids[0]), empty)),
  write('POST', '/transactions/:id/restore', (c) => json(handlers.restoreTransaction(c.data, c.ids[0]))),
  write('POST', '/transactions/bulk', (c) => json(bankNotifications.createTransactions(c.data, c.body), 201)),
  route('POST', '/bank-notifications/preview', (c) => json(bankNotifications.previewDrafts(c.data, c.body))),
  route('POST', '/payment-qr/preview', (c) => json(previewPaymentQr(c.body))),
  route('POST', '/payment-qr/transfer', (c) => json(paymentQrForTransfer(c.body))),

  read('/statistics/summary', (c) => json(handlers.summary(c.data, c.query))),
  read('/statistics/balance', (c) => json(handlers.balance(c.data))),
  read('/statistics/categories',(c) => json(handlers.statsByCategory(c.data, c.query))),
  read('/statistics/categories/compare', (c) => json(handlers.compareCategories(c.data, c.query))),
  read('/statistics/habits', (c) => json(handlers.spendingHabits(c.data, c.query))),
  read('/statistics/assets', (c) => json(assetMix(c.data, c.query))),
  read('/statistics/timeseries', (c) => json(handlers.timeseries(c.data, c.query))),
  read('/statistics/pace', (c) => json(handlers.spendingPace(c.data, c.query))),

  read('/budgets', (c) => json(handlers.listBudgets(c.data, c.query))),
  write('POST', '/budgets', (c) => json(handlers.createBudget(c.data, c.body), 201)),
  write('POST', '/budgets/copy', (c) => json(handlers.copyBudgets(c.data, c.body))),
  write('PATCH', '/budgets/:id', (c) => json(handlers.updateBudget(c.data, c.ids[0], c.body))),
  write('DELETE', '/budgets/:id', (c) => (handlers.removeBudget(c.data, c.ids[0]), empty)),

  read('/goals', (c) => json(goals.listGoals(c.data, c.query))),
  read('/goals/:id', (c) => json(goals.findGoal(c.data, c.ids[0], c.query))),
  write('POST', '/goals', (c) => json(goals.createGoal(c.data, c.body), 201)),
  write('PATCH', '/goals/:id', (c) => json(goals.updateGoal(c.data, c.ids[0], c.body))),
  write('DELETE', '/goals/:id', (c) => (goals.removeGoal(c.data, c.ids[0]), empty)),
  write('POST', '/goals/:id/contributions', (c) => json(goals.addContribution(c.data, c.ids[0], c.body), 201)),
  write('PATCH', '/goals/:id/contributions/:id', (c) => json(goals.updateContribution(c.data, c.ids[0], c.ids[1], c.body))),
  write('DELETE', '/goals/:id/contributions/:id', (c) => (goals.removeContribution(c.data, c.ids[0], c.ids[1]), empty)),

  read('/funds', (c) => json(funds.listFunds(c.data))),
  write('POST', '/funds/navs', (c) => json(funds.saveNavs(c.data, c.body))),
  route('POST', '/funds/allocation', (c) => json(funds.allocateFunds(c.data, c.body))),
  route('POST', '/funds/:id/performance', (c) => json(funds.fundPerformanceOf(c.data, c.ids[0], c.body))),
  route('POST', '/funds/:id/metrics', (c) => json(funds.fundMetricsOf(c.data, c.ids[0], c.body))),
  route('POST', '/funds/:id/portfolio', (c) => json(funds.fundPortfolioOf(c.data, c.ids[0], c.body))),
  read('/funds/:id', (c) => json(funds.findFund(c.data, c.ids[0]))),
  write('POST', '/funds', (c) => json(funds.createFund(c.data, c.body), 201)),
  write('PATCH', '/funds/:id', (c) => json(funds.updateFund(c.data, c.ids[0], c.body))),
  write('DELETE', '/funds/:id', (c) => (funds.removeFund(c.data, c.ids[0]), empty)),
  write('POST', '/funds/:id/trades', (c) => json(funds.addTrade(c.data, c.ids[0], c.body), 201)),
  write('PATCH', '/funds/:id/trades/:id', (c) => json(funds.updateTrade(c.data, c.ids[0], c.ids[1], c.body))),
  write('DELETE', '/funds/:id/trades/:id', (c) => (funds.removeTrade(c.data, c.ids[0], c.ids[1]), empty)),
  write('DELETE', '/funds/:id/navs/:id', (c) => (funds.removeNav(c.data, c.ids[0], c.ids[1]), empty)),

  // Creating an account (the first one takes whatever balance there was) and deleting one
  // (its money goes to the default account) change no total, so they are not held to the overdraft rule.
  read('/accounts', (c) => json(accounts.listAccounts(c.data))),
  unchecked('POST', '/accounts', (c) => json(accounts.createAccount(c.data, c.body), 201)),
  write('PATCH', '/accounts/:id', (c) => json(accounts.updateAccount(c.data, c.ids[0], c.body))),
  unchecked('DELETE', '/accounts/:id', (c) => (accounts.removeAccount(c.data, c.ids[0]), empty)),

  read('/transfers', (c) => json(accounts.listTransfers(c.data, c.query))),
  write('POST', '/transfers', (c) => json(accounts.createTransfer(c.data, c.body), 201)),
  write('PATCH', '/transfers/:id', (c) => json(accounts.updateTransfer(c.data, c.ids[0], c.body))),
  write('DELETE', '/transfers/:id', (c) => (accounts.removeTransfer(c.data, c.ids[0]), empty)),

  read('/reminders', (c) => json(handlers.listReminders(c.data))),
  write('POST', '/reminders', (c) => json(handlers.createReminder(c.data, c.body), 201)),
  write('PATCH', '/reminders/:id', (c) => json(handlers.updateReminder(c.data, c.ids[0], c.body))),
  write('DELETE', '/reminders/:id', (c) => (handlers.removeReminder(c.data, c.ids[0]), empty)),

  read('/notifications', (c) => json(handlers.listNotifications(c.data, c.query))),
  write('POST', '/notifications/dismiss', (c) => (handlers.dismissNotification(c.data, c.body), empty)),

  read('/settings', (c) => json(handlers.getSettings(c.data))),
  write('PATCH', '/settings', (c) => json(handlers.updateSettings(c.data, c.body))),

  // Every import is two requests with the same file: a preview that writes nothing, then
  // the write itself, which runs all the checks again.
  read('/data/excel/template', async (c) => ({ file: await excel.template(await c.excel(), c.data) })),
  read('/data/excel/export', async (c) => ({ file: await excel.exportWorkbook(await c.excel(), c.data, c.query) })),
  route('POST', '/data/excel/preview', async (c) => json(await excel.previewImport(await c.excel(), c.data, c.query, c.file))),
  write('POST', '/data/excel/import', async (c) => json(await excel.importRows(await c.excel(), c.data, c.query, c.file))),
  route('POST', '/data/excel/errors', async (c) => ({ file: await excel.errorFile(await c.excel(), c.data, c.query, c.file) })),
  read('/data/backup', (c) => ({ file: backup.backupFile(c.data) })),
  route('POST', '/data/backup/preview', (c) => json(backup.previewRestore(c.data, c.query, c.file))),
  // A restore brings back what a file holds, as it is.
  unchecked('POST', '/data/backup/restore', (c) => json(backup.restore(c.data, c.query, c.file))),
]

export interface LocalApi {
  request(request: LocalRequest): Promise<LocalResponse>
}

export function createLocalApi({ persistence, loadExcel }: LocalApiOptions): LocalApi {
  let data: Data | undefined
  // One request at a time, in the order they were made: a write is finished and saved
  // before the next request reads.
  let queue: Promise<unknown> = Promise.resolve()

  async function load(): Promise<Data> {
    if (data) return data
    const saved = await persistence.load()
    if (saved) return (data = upgrade(saved))
    // First use: the starting categories, payment methods and reminder.
    const fresh = seed()
    await persistence.save(fresh)
    return (data = fresh)
  }

  async function handle(request: LocalRequest): Promise<LocalResponse> {
    // Messages in the answer are written in the language of the request.
    setLanguage(parseLanguage(request.language))
    try {
      for (const candidate of ROUTES) {
        if (candidate.method !== request.method) continue
        const match = candidate.pattern.exec(request.path)
        if (!match) continue
        const current = await load()
        // A write works on a copy, so a failure half way leaves the data as it was.
        const working = candidate.write ? draftOf(current) : current
        const result = await candidate.run({
          data: working,
          query: request.params ?? {},
          body: request.body,
          file: request.file,
          ids: match.slice(1).map(idOf),
          excel: loadExcel,
        })
        // The one place that keeps every account at zero or above, whatever the write was.
        if (candidate.write && !candidate.unchecked) accounts.assertNoOverdraft(current, working)
        if (candidate.write) {
          // Saved first: what the app shows as done is on disk.
          await persistence.save(working)
          data = working
        }
        return { status: result.status ?? 200, body: result.body, file: result.file }
      }
      throw fail(404, `Cannot ${request.method} /api/v1${request.path}`)
    } catch (error) {
      if (error instanceof HttpError) return { status: error.status, body: error.body }
      // A bug rather than a refused request: say so where a developer will see it.
      console.error('[local-api]', request.method, request.path, error)
      return { status: 500, failed: true, body: { statusCode: 500, message: 'Internal server error' } }
    } finally {
      setLanguage(undefined)
    }
  }

  return {
    request(request) {
      const result = queue.then(() => handle(request))
      queue = result.catch(() => undefined)
      return result
    },
  }
}
