import { accountFor, accountRef, insertTransfer } from './accounts'
import { balance } from './handlers'
import { MAX_AMOUNT, MAX_UNITS, MIN_NAV, MIN_UNITS, NAV_DECIMALS, NAV_SOURCES, UNIT_DECIMALS } from './lib/constants'
import { ASSET_CLASSES, MAX_HOLDINGS, MAX_REPORTS } from './lib/digiwealth'
import { normalizeFundCode, type NavPoint } from './lib/fmarket'
import type { FundTradeVia, NavSource } from './lib/constants'
import { fundAllocation } from './lib/fund-allocation'
import { CHART_MODES, fundPerformance, fundPortfolio, RANGES, type IndexSeries, type Range } from './lib/fund-insights'
import { fundPosition, matchedNav, valuation } from './lib/fund-ledger'
import { fundMetrics } from './lib/fund-metrics'
import { INDEX_CODES, type IndexPoint } from './lib/kbs'
import { t } from './lib/i18n'
import { blankToNull, decimal, fail, finite, int, invalid, listOf, localDate, matching, month, oneOf, optional, parse, positive, shape, text } from './http'
import type { Rule } from './http'
import type { Data, FundNavRow, FundRow, FundTradeRow } from './store'
import { nextId } from './store'

// Open-ended funds. A fund sits in an INVESTMENT account and is bought and sold once an order
// matched: the amount paid (fee included) or received, and the units. Where the money of a
// trade went is its `via`:
// - ACCOUNT: another account, through a transfer the trade owns. They change and go together,
//   and the transfer is not edited on its own (accounts.ts refuses).
// - SELF: the fund's own account, money already there. Nothing moves.
// - OUTSIDE: a buy from before the app was used. It adds to the fund's account, like an
//   opening balance, and is no transfer, so no budget counts it.
// Units held, capital and realized gains are replayed from the trades on each read
// (lib/fund-ledger.ts); a realized gain adds to the fund's account and is never income.

const now = () => new Date().toISOString()
const id = int()
const units = decimal(UNIT_DECIMALS, MIN_UNITS, MAX_UNITS)
const nav = decimal(NAV_DECIMALS, MIN_NAV, MAX_AMOUNT)
/** A buy that cost nothing, or a sale that returned nothing to another account, is not valid. */
const AMOUNT_INVALID = ['amount is not valid']
const money = int(0, MAX_AMOUNT)

const fundFields = {
  code: matching(/^\s*[A-Za-z0-9]{1,20}\s*$/),
  name: text(1, 50, { trim: true }),
  accountId: id,
}
const tradeFields = {
  date: localDate,
  units,
  amount: money,
  fee: optional(money),
  /** The other account; the fund's own account means money already there, null a buy from before the app */
  accountId: optional(id),
  note: blankToNull(text(1, 255)),
}

const codeOf = normalizeFundCode

const newestFirst = <T extends { date: string; id: number }>(a: T, b: T) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)

function fundById(data: Data, fundId: number): FundRow {
  const fund = data.funds.find((f) => f.id === fundId)
  if (!fund) throw fail(404, t('fundNotFound'))
  return fund
}

/** A trade is only reachable through the fund it belongs to. */
function tradeById(data: Data, fundId: number, tradeId: number): FundTradeRow {
  fundById(data, fundId)
  const trade = data.fundTrades.find((x) => x.id === tradeId && x.fundId === fundId)
  if (!trade) throw fail(404, t('fundTradeNotFound'))
  return trade
}

function investmentAccount(data: Data, accountId: number) {
  const account = data.accounts.find((a) => a.id === accountId)
  if (!account || account.type !== 'INVESTMENT') throw fail(400, t('fundAccountNotInvestment'))
  return account
}

function checkCodeFree(data: Data, code: string, exceptId?: number) {
  if (data.funds.some((f) => f.code === code && f.id !== exceptId)) throw fail(409, t('fundExists'))
}

const tradesOf = (data: Data, fundId: number) => data.fundTrades.filter((x) => x.fundId === fundId)

/** The NAV with the latest date. */
function latestNav(data: Data, fundId: number): FundNavRow | undefined {
  return data.fundNavs.filter((n) => n.fundId === fundId).sort(newestFirst)[0]
}

function fundDto(data: Data, fund: FundRow) {
  const position = fundPosition(tradesOf(data, fund.id))
  const latest = latestNav(data, fund.id)
  const account = data.accounts.find((a) => a.id === fund.accountId)!
  return {
    id: fund.id,
    code: fund.code,
    name: fund.name,
    account: accountRef(account),
    units: position.units,
    capital: position.capital,
    realized: position.realized,
    nav: latest ? { date: latest.date, nav: latest.nav, source: latest.source } : null,
    ...valuation(position, latest?.nav ?? null),
  }
}

/** The account at the other end of a trade's money, as the trade would be entered again. */
function otherAccountOf(data: Data, fund: FundRow, trade: FundTradeRow): number | null {
  if (trade.via === 'OUTSIDE') return null
  if (trade.via === 'SELF') return fund.accountId
  const transfer = data.transfers.find((x) => x.id === trade.transferId)!
  return trade.kind === 'BUY' ? transfer.fromAccountId : transfer.toAccountId
}

function tradeDto(data: Data, fund: FundRow, trade: FundTradeRow, sales: ReturnType<typeof fundPosition>['sales']) {
  const other = otherAccountOf(data, fund, trade)
  const account = other === null ? undefined : data.accounts.find((a) => a.id === other)
  return {
    id: trade.id,
    kind: trade.kind,
    date: trade.date,
    units: trade.units,
    amount: trade.amount,
    fee: trade.fee,
    via: trade.via,
    account: account ? accountRef(account) : null,
    note: trade.note,
    matchedNav: matchedNav(trade.amount, trade.kind === 'BUY' ? trade.fee : -trade.fee, trade.units),
    realized: sales.get(trade.id)?.realized ?? null,
  }
}

/**
 * Points the money of `trade` at `other` (see the header for what each kind of account means),
 * keeping the transfer it owns in step: created, changed or deleted.
 */
function settleMoney(data: Data, fund: FundRow, trade: FundTradeRow, other: number | null) {
  const via: FundTradeVia = other === null ? 'OUTSIDE' : other === fund.accountId ? 'SELF' : 'ACCOUNT'
  if (via === 'OUTSIDE' && trade.kind === 'SELL') throw fail(400, t('fundSellAccountRequired'))
  // A transfer moves something: a sale that returned nothing went nowhere.
  if (via === 'ACCOUNT' && trade.amount === 0) throw fail(400, AMOUNT_INVALID)
  const existing = data.transfers.find((x) => x.id === trade.transferId)
  if (via === 'ACCOUNT') {
    accountFor(data, other)
    const ends = trade.kind === 'BUY' ? { fromAccountId: other!, toAccountId: fund.accountId } : { fromAccountId: fund.accountId, toAccountId: other! }
    if (existing) Object.assign(existing, { ...ends, amount: trade.amount, date: trade.date, updatedAt: now() })
    else trade.transferId = insertTransfer(data, { ...ends, amount: trade.amount, date: trade.date, note: null }).id
  } else {
    data.transfers = data.transfers.filter((x) => x.id !== trade.transferId)
    trade.transferId = null
  }
  trade.via = via
}

/** Refuses a change after which the fund would hold fewer than zero units on some day. */
function assertUnitsHeld(data: Data, fundId: number) {
  const { negativeOn } = fundPosition(tradesOf(data, fundId))
  if (negativeOn !== null) throw fail(409, t('fundUnitsNegative', { date: negativeOn }))
}

function checkTrade(trade: { kind: string; amount: number; fee: number }) {
  if (trade.kind === 'BUY' && (trade.amount === 0 || trade.fee > trade.amount)) throw fail(400, AMOUNT_INVALID)
}

// ---- Funds ----------------------------------------------------------------------

/**
 * Every fund, by code, with what it holds and is worth, and the totals: what the funds cost and
 * are worth, their gains, and the total assets, which is the balance plus the unrealized gain
 * (the balance already holds what was put into the funds).
 */
export function listFunds(data: Data) {
  const funds = data.funds.map((fund) => fundDto(data, fund)).sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
  const sum = (field: 'capital' | 'value' | 'unrealized' | 'realized') => funds.reduce((total, fund) => total + fund[field], 0)
  const unrealized = sum('unrealized')
  return {
    funds,
    totals: { capital: sum('capital'), value: sum('value'), unrealized, realized: sum('realized'), totalAssets: balance(data).balance + unrealized },
  }
}

/** One fund with its trades and NAVs, newest first. */
export function findFund(data: Data, fundId: number) {
  const fund = fundById(data, fundId)
  const trades = tradesOf(data, fundId)
  const { sales } = fundPosition(trades)
  return {
    ...fundDto(data, fund),
    trades: [...trades].sort(newestFirst).map((trade) => tradeDto(data, fund, trade, sales)),
    navs: data.fundNavs
      .filter((n) => n.fundId === fundId)
      .sort(newestFirst)
      .map((n) => ({ id: n.id, date: n.date, nav: n.nav, source: n.source })),
  }
}

export function createFund(data: Data, body: unknown) {
  const input = parse(body, fundFields)
  const code = codeOf(input.code)
  checkCodeFree(data, code)
  investmentAccount(data, input.accountId)
  const fund: FundRow = { id: nextId(data, 'funds'), code, name: input.name, accountId: input.accountId, createdAt: now(), updatedAt: now() }
  data.funds.push(fund)
  return fundDto(data, fund)
}

/**
 * Moving a fund to another investment account moves its history with it, as if it had always
 * been there: each trade keeps the account at its other end, so a transfer now between the new
 * account and itself goes, and money that was already in the old account now comes from it.
 */
export function updateFund(data: Data, fundId: number, body: unknown) {
  const input = parse(body, { code: optional(fundFields.code), name: optional(fundFields.name), accountId: optional(id) })
  const fund = fundById(data, fundId)
  const code = input.code == null ? fund.code : codeOf(input.code)
  checkCodeFree(data, code, fundId)
  if (input.accountId != null && input.accountId !== fund.accountId) {
    investmentAccount(data, input.accountId)
    const trades = tradesOf(data, fundId).map((trade) => ({ trade, other: otherAccountOf(data, fund, trade) }))
    const old = fund.accountId
    fund.accountId = input.accountId
    for (const { trade, other } of trades) {
      settleMoney(data, fund, trade, trade.amount === 0 && other === old ? fund.accountId : other)
      trade.updatedAt = now()
    }
  }
  Object.assign(fund, { code, name: input.name ?? fund.name, updatedAt: now() })
  return fundDto(data, fund)
}

/** Deleting a fund undoes it: its trades and the money they moved, its NAVs and its buy reminder go. */
export function removeFund(data: Data, fundId: number) {
  fundById(data, fundId)
  const owned = new Set(tradesOf(data, fundId).map((x) => x.transferId))
  data.transfers = data.transfers.filter((x) => !owned.has(x.id))
  data.fundTrades = data.fundTrades.filter((x) => x.fundId !== fundId)
  data.fundNavs = data.fundNavs.filter((n) => n.fundId !== fundId)
  data.reminders = data.reminders.filter((r) => r.fundId !== fundId)
  data.funds = data.funds.filter((f) => f.id !== fundId)
}

// ---- Trades ---------------------------------------------------------------------

export function addTrade(data: Data, fundId: number, body: unknown) {
  const input = parse(body, { kind: oneOf(['BUY', 'SELL'] as const), ...tradeFields })
  const fund = fundById(data, fundId)
  const trade: FundTradeRow = {
    id: nextId(data, 'fundTrades'),
    fundId,
    kind: input.kind,
    date: input.date,
    units: input.units,
    amount: input.amount,
    fee: input.fee ?? 0,
    via: 'OUTSIDE',
    transferId: null,
    note: input.note ?? null,
    createdAt: now(),
    updatedAt: now(),
  }
  checkTrade(trade)
  data.fundTrades.push(trade)
  settleMoney(data, fund, trade, input.accountId ?? null)
  assertUnitsHeld(data, fundId)
  return tradeDto(data, fund, trade, fundPosition(tradesOf(data, fundId)).sales)
}

export function updateTrade(data: Data, fundId: number, tradeId: number, body: unknown) {
  const input = parse(body, {
    date: optional(localDate),
    units: optional(units),
    amount: optional(money),
    fee: optional(money),
    accountId: tradeFields.accountId,
    note: tradeFields.note,
  })
  const trade = tradeById(data, fundId, tradeId)
  const fund = fundById(data, fundId)
  // Undefined keeps the account; null makes a buy one from before the app.
  const other = input.accountId === undefined ? otherAccountOf(data, fund, trade) : input.accountId
  Object.assign(trade, {
    date: input.date ?? trade.date,
    units: input.units ?? trade.units,
    amount: input.amount ?? trade.amount,
    fee: input.fee ?? trade.fee,
    note: input.note === undefined ? trade.note : input.note,
    updatedAt: now(),
  })
  checkTrade(trade)
  settleMoney(data, fund, trade, other)
  assertUnitsHeld(data, fundId)
  return tradeDto(data, fund, trade, fundPosition(tradesOf(data, fundId)).sales)
}

export function removeTrade(data: Data, fundId: number, tradeId: number) {
  const { transferId } = tradeById(data, fundId, tradeId)
  data.fundTrades = data.fundTrades.filter((x) => x.id !== tradeId)
  data.transfers = data.transfers.filter((x) => x.id !== transferId)
  assertUnitsHeld(data, fundId)
}

// ---- NAVs -----------------------------------------------------------------------

const navFields = { fundId: id, date: localDate, nav, source: optional(oneOf(NAV_SOURCES)) }

/**
 * Records NAVs, one per fund and date. A NAV entered by hand is never replaced by a fetched one;
 * any other is replaced by the newer value. Answers how many changed, so an app that fetched
 * the same NAVs again knows nothing needs reloading.
 */
export function saveNavs(data: Data, body: unknown) {
  const { navs } = parse(body, {
    navs: (value) => {
      if (!Array.isArray(value) || value.length < 1 || value.length > 200) throw fail(400, ['navs is not valid'])
      return value.map((item) => parse(item, navFields))
    },
  })
  let changed = 0
  for (const input of navs) {
    fundById(data, input.fundId)
    const source: NavSource = input.source ?? 'MANUAL'
    const existing = data.fundNavs.find((n) => n.fundId === input.fundId && n.date === input.date)
    if (!existing) {
      data.fundNavs.push({ id: nextId(data, 'fundNavs'), fundId: input.fundId, date: input.date, nav: input.nav, source, createdAt: now(), updatedAt: now() })
      changed += 1
    } else if (!(existing.source === 'MANUAL' && source === 'AUTO') && (existing.nav !== input.nav || existing.source !== source)) {
      Object.assign(existing, { nav: input.nav, source, updatedAt: now() })
      changed += 1
    }
  }
  return { changed }
}

export function removeNav(data: Data, fundId: number, navId: number) {
  fundById(data, fundId)
  if (!data.fundNavs.some((n) => n.id === navId && n.fundId === fundId)) throw fail(404, t('fundNavNotFound'))
  data.fundNavs = data.fundNavs.filter((n) => n.id !== navId)
}

// ---- Allocation -----------------------------------------------------------------

const allocationFields = {
  reports: listOf(
    shape({
      code: text(1, 20),
      period: month,
      holdings: listOf(shape({ assetClass: oneOf(ASSET_CLASSES), ticker: text(1, 100), name: optional(text(1, 200)), percent: finite }), 0, MAX_HOLDINGS),
    }),
    0,
    MAX_REPORTS,
  ),
}

/**
 * What the money in funds is invested in, from the portfolio reports the app keeps on the device
 * (`lib/digiwealth.ts`): each fund at the value shown for it. Reads only; the reports are never stored here.
 */
export function allocateFunds(data: Data, body: unknown) {
  const { reports } = parse(body, allocationFields)
  const funds = data.funds.map((fund) => {
    const { units, value } = fundDto(data, fund)
    return { fundId: fund.id, code: fund.code, units, value }
  })
  return fundAllocation(funds, reports)
}

// ---- Insights -------------------------------------------------------------------

const MAX_POINTS = 10_000
const MAX_FUND_REPORTS = 60

const navList = listOf(shape({ date: localDate, nav: positive }), 0, MAX_POINTS)
const closeList = listOf(shape({ date: localDate, close: positive }), 0, MAX_POINTS)
const indexFields = optional(shape({ VNINDEX: optional(closeList), VN30: optional(closeList) }))

/** A preset range, or two dates in order. */
const rangeRule: Rule<Range | { from: string; to: string }> = (value) => {
  if (typeof value === 'string') return oneOf(RANGES)(value)
  const range = shape({ from: localDate, to: localDate })(value)
  return range.from <= range.to ? range : invalid()
}

/**
 * The NAVs sent (the history from Fmarket), or the NAVs saved in the app when fewer than two
 * were sent: a fund Fmarket does not list still has the ones entered by hand.
 */
function historyOf(data: Data, fundId: number, sent: NavPoint[]): NavPoint[] {
  fundById(data, fundId)
  if (sent.length >= 2) return sent
  return data.fundNavs.filter((n) => n.fundId === fundId).map((n) => ({ date: n.date, nav: n.nav }))
}

const withoutNull = (indexes: { VNINDEX?: IndexPoint[] | null; VN30?: IndexPoint[] | null } | null | undefined): IndexSeries | null =>
  indexes ? { VNINDEX: indexes.VNINDEX ?? undefined, VN30: indexes.VN30 ?? undefined } : null

const performanceFields = {
  navs: navList,
  indexes: indexFields,
  range: optional(rangeRule),
  mode: oneOf(CHART_MODES),
  compare: listOf(oneOf(INDEX_CODES), 0, INDEX_CODES.length),
}

/** The price chart of a fund against the indexes. Reads only. */
export function fundPerformanceOf(data: Data, fundId: number, body: unknown) {
  const input = parse(body, performanceFields)
  const navs = historyOf(data, fundId, input.navs)
  const result = fundPerformance({ ...input, range: input.range ?? null, navs, indexes: withoutNull(input.indexes) })
  return { hasHistory: navs.length >= 2, ...result }
}

/** Return and risk over 1, 3 and 5 years. Reads only. */
export function fundMetricsOf(data: Data, fundId: number, body: unknown) {
  const input = parse(body, { navs: navList, indexes: indexFields })
  const navs = historyOf(data, fundId, input.navs)
  return { hasHistory: navs.length >= 2, ...fundMetrics(navs, withoutNull(input.indexes)) }
}

const reportFields = {
  reports: listOf(
    shape({
      code: text(1, 20),
      period: month,
      holdings: listOf(
        shape({
          assetClass: oneOf(ASSET_CLASSES),
          ticker: text(1, 100),
          name: optional(text(1, 200)),
          sector: optional(text(1, 100)),
          units: finite,
          value: finite,
          percent: finite,
        }),
        0,
        MAX_HOLDINGS,
      ),
    }),
    0,
    MAX_FUND_REPORTS,
  ),
  period: optional(month),
}

/** The month activity, sector columns and holdings table from the fund's reports. Reads only. */
export function fundPortfolioOf(data: Data, fundId: number, body: unknown) {
  fundById(data, fundId)
  const { reports, period } = parse(body, reportFields)
  return fundPortfolio(
    reports.map((r) => ({ ...r, holdings: r.holdings.map((h) => ({ ...h, name: h.name ?? null, sector: h.sector ?? null })) })),
    period ?? null,
  )
}
