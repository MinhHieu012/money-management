import { parseBankNotification } from './lib/bank-notification'
import { t } from './lib/i18n'
import { checkedTransaction, insertTransaction } from './handlers'
import { fail, HttpError, int, listOf, localDate, parse, text, time } from './http'
import type { Data } from './store'

// Notifications a phone collected from bank apps, on their way to becoming transactions.
// The phone keeps them until then; nothing here stores one. As with a file import there
// are two requests: a preview that writes nothing, then one write for the rows kept.

const MAX_ROWS = 500

/** The `items` of a body: a list that is neither empty nor longer than one request may carry. */
const itemsOf = (body: unknown): unknown[] => parse(body, { items: listOf((item) => item, 1, MAX_ROWS) }).items

const notificationFields = {
  /** The phone's own id for it, handed back so a draft can be matched to its notification */
  id: int(),
  app: text(1, 255),
  title: text(0, 1000),
  text: text(0, 5000),
  date: localDate,
  time,
}

/**
 * What each notification says, as the fields of a transaction. `duplicate` marks a draft
 * whose type, amount, date and time are those of a transaction that is not deleted: a
 * draft has no category or payment method yet, so that is all there is to compare. It also
 * marks a notification whose app and words are those of an earlier one in the request: a
 * bank app that posts the same notification again must not record the money twice.
 */
export function previewDrafts(data: Data, body: unknown) {
  const sameMoment = (x: { type: string | null; amount: number | null; date: string; time: string | null }) =>
    [x.type, x.amount, x.date, x.time].join(' ')
  const recorded = new Set(data.transactions.filter((x) => x.deletedAt === null).map(sameMoment))
  const seen = new Set<string>()
  const items = itemsOf(body).map((item) => {
    const { id, app, title, ...rest } = parse(item, notificationFields)
    const draft = parseBankNotification({ app, title, ...rest })
    const words = [app, title, rest.text].join('\u0001')
    const repeated = seen.has(words)
    seen.add(words)
    const saved = draft.type !== null && draft.amount !== null && recorded.has(sameMoment(draft))
    return { id, app, text: rest.text, ...draft, duplicate: repeated || saved }
  })
  return { items }
}

/**
 * Adds every row to `data`, a draft the caller keeps only when this returns. One row that
 * is not valid refuses them all, with the reasons listed by row.
 */
export function createTransactions(data: Data, body: unknown) {
  const rows: { row: number; messages: string[] }[] = []
  const checked = itemsOf(body).map((item, index) => {
    try {
      return checkedTransaction(data, item)
    } catch (error) {
      if (!(error instanceof HttpError)) throw error
      rows.push({ row: index + 1, messages: [error.body.message].flat() as string[] })
      return null
    }
  })
  if (rows.length > 0) throw fail(400, t('bulkRowsInvalid'), { rows })
  for (const input of checked) if (input) insertTransaction(data, input)
  return { created: checked.length }
}
