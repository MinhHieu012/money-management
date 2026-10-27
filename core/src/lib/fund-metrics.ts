// Return and risk of a fund, VN-Index and VN30 over 1, 3 and 5 years up to the
// fund's newest NAV. The indexes are read on the fund's NAV days, so a fund
// that reports weekly is compared week to week.

import { addDays, diffDays, shiftMonths } from './date.util';
import type { NavPoint } from './fmarket';
import { alignCloses, type IndexSeries } from './fund-insights';
import { INDEX_CODES, type IndexCode } from './kbs';
import { percentOf } from './money.util';

export const WINDOWS = ['1Y', '3Y', '5Y'] as const;
export type MetricsWindow = (typeof WINDOWS)[number];
const YEARS: Record<MetricsWindow, number> = { '1Y': 1, '3Y': 3, '5Y': 5 };

/** A series covers a window when it has a price on its first day or at most this many days before. */
const SLACK_DAYS = 7;

export interface Stats {
  /** Percent over the whole window. */
  totalReturn: number;
  /** Percent a year. */
  annualReturn: number;
  /** Percent a year. */
  volatility: number;
  /** Percent, 0 or below: the worst fall from an earlier peak. */
  maxDrawdown: number;
}

export interface WindowMetrics {
  fund: Stats | null;
  VNINDEX: Stats | null;
  VN30: Stats | null;
  /** Against VN-Index. */
  beta: number | null;
  correlation: number | null;
}

export interface FundMetrics {
  /** The newest NAV day, the end of every window. */
  asOf: string | null;
  windows: Record<MetricsWindow, WindowMetrics>;
}

const pct = (ratio: number) => percentOf(ratio, 1, 2) || 0;
const round = (value: number) => Math.round(value * 100) / 100 || 0;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Sample covariance. */
function covariance(xs: number[], ys: number[]): number {
  const mx = mean(xs);
  const my = mean(ys);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) sum += (xs[i] - mx) * (ys[i] - my);
  return sum / (xs.length - 1);
}

const stepReturns = (values: number[]) =>
  values.slice(1).map((v, i) => v / values[i] - 1);

function statsOf(values: number[], days: number): Stats {
  const first = values[0];
  const last = values[values.length - 1];
  const returns = stepReturns(values);
  // Steps a year from the steps the window has: a weekly NAV gives about 52.
  const stepsPerYear = returns.length / (days / 365);
  const volatility =
    returns.length < 2
      ? 0
      : Math.sqrt(covariance(returns, returns) * stepsPerYear);
  let peak = first;
  let drawdown = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    drawdown = Math.min(drawdown, v / peak - 1);
  }
  return {
    totalReturn: pct(last / first - 1),
    annualReturn: pct((last / first) ** (365 / days) - 1),
    volatility: pct(volatility),
    maxDrawdown: pct(drawdown),
  };
}

const NONE: WindowMetrics = {
  fund: null,
  VNINDEX: null,
  VN30: null,
  beta: null,
  correlation: null,
};

function windowOf(
  navs: NavPoint[],
  indexes: IndexSeries | null,
  years: number,
): WindowMetrics {
  const end = navs[navs.length - 1].date;
  const start = shiftMonths(end, -12 * years);
  const earliest = addDays(start, -SLACK_DAYS);
  // The last NAV on or before the first day, if close enough to it.
  let from = -1;
  for (let i = 0; i < navs.length && navs[i].date <= start; i++) from = i;
  if (from < 0 || navs[from].date < earliest) return NONE;
  const points = navs.slice(from);
  const days = diffDays(points[0].date, end);
  const dates = points.map((p) => p.date);
  const fundValues = points.map((p) => p.nav);

  const aligned = new Map<IndexCode, number[]>();
  for (const code of INDEX_CODES) {
    const closes = alignCloses(dates, indexes?.[code] ?? []);
    if (closes[0] && closes[0].date >= earliest) {
      aligned.set(code, closes.map((c) => c!.close));
    }
  }
  const market = aligned.get('VNINDEX');
  let beta: number | null = null;
  let correlation: number | null = null;
  if (market && points.length > 2) {
    const f = stepReturns(fundValues);
    const m = stepReturns(market);
    const cov = covariance(f, m);
    const varM = covariance(m, m);
    const varF = covariance(f, f);
    if (varM > 0) beta = round(cov / varM);
    if (varM > 0 && varF > 0) correlation = round(cov / Math.sqrt(varM * varF));
  }
  const indexStats = (code: IndexCode) => {
    const values = aligned.get(code);
    return values ? statsOf(values, days) : null;
  };
  return {
    fund: statsOf(fundValues, days),
    VNINDEX: indexStats('VNINDEX'),
    VN30: indexStats('VN30'),
    beta,
    correlation,
  };
}

/** The metrics of each window; a window longer than the history is all null. */
export function fundMetrics(
  navs: NavPoint[],
  indexes: IndexSeries | null,
): FundMetrics {
  const sorted = [...navs].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const windows = Object.fromEntries(
    WINDOWS.map((w) => [
      w,
      sorted.length < 2 ? NONE : windowOf(sorted, indexes, YEARS[w]),
    ]),
  ) as Record<MetricsWindow, WindowMetrics>;
  return { asOf: sorted.at(-1)?.date ?? null, windows };
}
