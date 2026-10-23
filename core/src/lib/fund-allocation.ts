// What the user's money in funds is invested in: each fund's latest portfolio
// report, weighed by what the fund is worth to the user, merged across funds.

import { ASSET_CLASSES } from './digiwealth';
import type { AssetClass, FundReport, Holding } from './digiwealth';
import { normalizeFundCode } from './fmarket';
import { percentOf } from './money.util';

/** A fund as the user holds it: `value` is the value shown for it. */
export interface AllocationFund {
  fundId: number;
  code: string;
  units: number;
  value: number;
}

/** Money in a fund whose portfolio the source does not report. */
export type AllocationKind = AssetClass | 'MISSING';

export interface FundAllocation {
  /** What the funds still held are worth. */
  total: number;
  classes: { assetClass: AllocationKind; amount: number; percent: number }[];
  /** A row per stock, one per other kind of asset; largest first. */
  rows: {
    kind: AllocationKind;
    ticker: string | null;
    /** The company's name, for a stock the source names. */
    name: string | null;
    amount: number;
    percent: number;
  }[];
  /** The report month of each fund counted in the merge. */
  periods: { code: string; period: string }[];
  /** Every fund's own portfolio, as the fund reported it. */
  funds: {
    fundId: number;
    code: string;
    period: string | null;
    holdings: Holding[];
  }[];
}

const PLACES = 2;

/**
 * How a fund code meets a report's: upper case, letters and digits only. The
 * source names a few funds with a hyphen (VCBF-BCF), which a fund code in the
 * app cannot hold.
 */
export const fundMatchKey = (code: string): string =>
  normalizeFundCode(code).replace(/[^A-Z0-9]/g, '');

const KINDS: AllocationKind[] = [...ASSET_CLASSES, 'MISSING'];
const round = (value: number) =>
  Math.round(value * 10 ** PLACES) / 10 ** PLACES;

/**
 * Merges the reports into the user's allocation. A fund is matched to its
 * report by code. Only funds that still hold units count, at their value.
 * Each report is scaled to add up to 100%, so a fund's rows add up to its
 * value even when the fund reported more or less than that.
 */
export function fundAllocation(
  funds: AllocationFund[],
  reports: FundReport[],
): FundAllocation {
  const reportOf = new Map(
    reports.map((r) => [fundMatchKey(r.code), r]),
  );
  const held = funds.filter((f) => f.units > 0);
  const total = held.reduce((sum, f) => sum + f.value, 0);

  // Amounts stay unrounded until the end, so a row spread over funds rounds
  // once. Stocks get a row each, every other kind one row.
  const amounts = new Map<string, FundAllocation['rows'][number]>();
  const add = (
    kind: AllocationKind,
    ticker: string,
    amount: number,
    name: string | null = null,
  ) => {
    const key = kind === 'STOCK' ? `STOCK:${ticker}` : kind;
    const row = amounts.get(key) ?? {
      kind,
      ticker: kind === 'STOCK' ? ticker : null,
      name: null,
      amount: 0,
      percent: 0,
    };
    if (kind === 'STOCK') row.name ??= name;
    row.amount += amount;
    amounts.set(key, row);
  };
  const periods: FundAllocation['periods'] = [];
  for (const fund of held) {
    const report = reportOf.get(fundMatchKey(fund.code));
    const reported =
      report?.holdings.reduce((sum, h) => sum + h.percent, 0) ?? 0;
    if (!report || reported <= 0) {
      add('MISSING', '', fund.value);
      continue;
    }
    periods.push({ code: fund.code, period: report.period });
    for (const h of report.holdings) {
      const amount = (fund.value * h.percent) / reported;
      add(h.assetClass, h.ticker, amount, h.name ?? null);
    }
  }

  const rows = [...amounts.values()]
    .map((row) => ({
      ...row,
      amount: Math.round(row.amount),
      percent: percentOf(row.amount, total, PLACES),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const classes = KINDS.map((assetClass) => {
    const amount = rows
      .filter((row) => row.kind === assetClass)
      .reduce((sum, row) => sum + row.amount, 0);
    return { assetClass, amount, percent: percentOf(amount, total, PLACES) };
  }).filter((c) => c.amount > 0);

  return {
    total,
    classes,
    rows,
    periods,
    funds: funds.map((fund) => {
      const report = reportOf.get(fundMatchKey(fund.code));
      return {
        fundId: fund.fundId,
        code: fund.code,
        period: report?.period ?? null,
        holdings: (report?.holdings ?? [])
          .map((h) => ({ ...h, percent: round(h.percent) }))
          .sort((a, b) => b.percent - a.percent),
      };
    }),
  };
}
