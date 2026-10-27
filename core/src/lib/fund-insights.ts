// What a fund's NAV did against VN-Index and VN30, and what its monthly
// portfolio reports say it bought, sold and holds. Pure: the app hands in the
// histories and reports it keeps on the device.

import { addMonths, shiftMonths } from './date.util';
import type { AssetClass, ReportHolding, StoredReport } from './digiwealth';
import type { NavPoint } from './fmarket';
import type { IndexCode, IndexPoint } from './kbs';
import { percentOf } from './money.util';

export const RANGES = ['1M', '3M', 'YTD', '1Y', '3Y', '5Y', 'ALL'] as const;
export type Range = (typeof RANGES)[number];
export const CHART_MODES = ['PERCENT', 'NAV'] as const;
export type ChartMode = (typeof CHART_MODES)[number];

export type IndexSeries = Partial<Record<IndexCode, IndexPoint[]>>;

const PLACES = 2;
const round = (value: number) =>
  Math.round(value * 10 ** PLACES) / 10 ** PLACES || 0;
const byDate = <T extends { date: string }>(a: T, b: T) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

/**
 * For each NAV day in `dates` (ascending), the close of the last session
 * before it, or null when there is none. Fmarket dates a NAV the day it is
 * published, the session after the prices it values: a fund's daily returns
 * follow VN-Index's from the session before (correlation about 0.9 for equity
 * funds), not the same day's (about 0.1).
 */
export function alignCloses(
  dates: string[],
  closes: IndexPoint[],
): (IndexPoint | null)[] {
  let i = -1;
  return dates.map((date) => {
    while (i + 1 < closes.length && closes[i + 1].date < date) i++;
    return i < 0 ? null : closes[i];
  });
}

// ---- Performance chart --------------------------------------------------------

/** The first day of `range` ending on `last`; ALL starts on `first`. */
export function rangeStart(range: Range, first: string, last: string): string {
  switch (range) {
    case '1M':
      return shiftMonths(last, -1);
    case '3M':
      return shiftMonths(last, -3);
    case 'YTD':
      return `${last.slice(0, 4)}-01-01`;
    case '1Y':
      return shiftMonths(last, -12);
    case '3Y':
      return shiftMonths(last, -36);
    case '5Y':
      return shiftMonths(last, -60);
    case 'ALL':
      return first;
  }
}

/**
 * The ranges the history covers, and the one to open with: 1Y, or ALL when
 * the history is shorter than a year.
 */
export function rangesOf(navs: NavPoint[]): {
  ranges: Range[];
  defaultRange: Range;
} {
  if (navs.length < 2) return { ranges: ['ALL'], defaultRange: 'ALL' };
  const first = navs[0].date;
  const last = navs[navs.length - 1].date;
  const ranges = RANGES.filter(
    (range) => range === 'ALL' || first <= rangeStart(range, first, last),
  );
  return { ranges, defaultRange: ranges.includes('1Y') ? '1Y' : 'ALL' };
}

export interface PerformanceInput {
  /** The fund's NAVs. */
  navs: NavPoint[];
  indexes: IndexSeries | null;
  /** Null for the default range. */
  range: Range | { from: string; to: string } | null;
  mode: ChartMode;
  /** The indexes drawn next to the fund, in PERCENT mode. */
  compare: IndexCode[];
}

export interface PerformancePoint {
  date: string;
  /** Percent since the first point, or the NAV in VND in NAV mode. */
  fund: number;
  VNINDEX: number | null;
  VN30: number | null;
}

export interface Performance {
  /** The first point drawn: the base the percents are counted from. */
  from: string | null;
  to: string | null;
  ranges: Range[];
  defaultRange: Range;
  points: PerformancePoint[];
}

/**
 * The lines of the chart. In PERCENT mode every line counts from the first NAV
 * day of the range on which each index drawn has a price, and each index takes
 * the close of its last session before the NAV day (see `alignCloses`).
 */
export function fundPerformance(input: PerformanceInput): Performance {
  const navs = [...input.navs].sort(byDate);
  const { ranges, defaultRange } = rangesOf(navs);
  const empty = { from: null, to: null, ranges, defaultRange, points: [] };
  if (navs.length < 2) return empty;
  const first = navs[0].date;
  const last = navs[navs.length - 1].date;
  const range = input.range ?? defaultRange;
  const { from, to } =
    typeof range === 'string'
      ? { from: rangeStart(range, first, last), to: last }
      : range;
  const shown =
    input.mode === 'NAV'
      ? []
      : input.compare.filter((code) => input.indexes?.[code]?.length);
  const closes = new Map(
    shown.map((code) => [code, input.indexes?.[code] ?? []] as const),
  );
  // Every index drawn has a session before the first NAV day drawn.
  const firstSession = [...closes.values()]
    .map((c) => c[0].date)
    .reduce((a, b) => (a > b ? a : b), '');
  const drawn = navs.filter(
    (p) => p.date >= from && p.date <= to && p.date > firstSession,
  );
  if (drawn.length === 0) return empty;
  const dates = drawn.map((p) => p.date);
  const lines = new Map(
    [...closes].map(([code, c]) => [code, alignCloses(dates, c)] as const),
  );
  const base = drawn[0].nav;
  const indexValue = (code: IndexCode, i: number): number | null => {
    // Every date drawn is on or after the index's first session.
    const line = lines.get(code);
    if (!line) return null;
    const start = line[0]!.close;
    return percentOf(line[i]!.close - start, start, PLACES);
  };
  return {
    from: dates[0],
    to: dates[dates.length - 1],
    ranges,
    defaultRange,
    points: drawn.map((p, i) => ({
      date: p.date,
      fund:
        input.mode === 'NAV' ? p.nav : percentOf(p.nav - base, base, PLACES),
      VNINDEX: indexValue('VNINDEX', i),
      VN30: indexValue('VN30', i),
    })),
  };
}

// ---- Portfolio ----------------------------------------------------------------

export const SECTOR_GROUPS = [
  'FINANCE',
  'REAL_ESTATE',
  'CONSUMER_DISCRETIONARY',
  'CONSUMER_STAPLES',
  'INDUSTRIALS',
  'MATERIALS',
  'ENERGY',
  'UTILITIES',
  'TECHNOLOGY',
  'CASH',
  'OTHER',
] as const;
export type SectorGroup = (typeof SECTOR_GROUPS)[number];

/** The source's 24 sectors in 11 groups; anything else is OTHER. */
const GROUP_OF: Record<string, SectorGroup> = {
  'Ngân hàng': 'FINANCE',
  'Bảo hiểm': 'FINANCE',
  'Chứng khoán': 'FINANCE',
  BĐS: 'REAL_ESTATE',
  'Bán lẻ': 'CONSUMER_DISCRETIONARY',
  'Ô tô': 'CONSUMER_DISCRETIONARY',
  'Dệt may': 'CONSUMER_DISCRETIONARY',
  'Du lịch': 'CONSUMER_DISCRETIONARY',
  'Dịch vụ': 'CONSUMER_DISCRETIONARY',
  'Tiêu dùng': 'CONSUMER_DISCRETIONARY',
  'Thực phẩm': 'CONSUMER_STAPLES',
  'Đồ uống': 'CONSUMER_STAPLES',
  'Dược phẩm': 'CONSUMER_STAPLES',
  'Hạ tầng': 'INDUSTRIALS',
  'Xây dựng': 'INDUSTRIALS',
  Logistics: 'INDUSTRIALS',
  'Vận tải': 'INDUSTRIALS',
  'Sản xuất': 'INDUSTRIALS',
  'Vật liệu': 'MATERIALS',
  'Dầu khí': 'ENERGY',
  'Tiện ích': 'UTILITIES',
  Điện: 'UTILITIES',
  'Công nghệ': 'TECHNOLOGY',
  'Viễn thông': 'TECHNOLOGY',
};

export function groupOf(holding: ReportHolding): SectorGroup {
  if (holding.assetClass === 'CASH') return 'CASH';
  if (holding.assetClass !== 'STOCK') return 'OTHER';
  return GROUP_OF[holding.sector ?? ''] ?? 'OTHER';
}

/** Rows with units: stocks and bonds. Cash and other assets have none. */
const hasUnits = (h: ReportHolding) =>
  h.assetClass === 'STOCK' || h.assetClass === 'BOND';

const SECTOR_COLUMNS = 12;
const TOP = 5;

export interface ActivityRow {
  ticker: string;
  assetClass: AssetClass;
  /** Units bought or sold (always positive), or held for the top holdings. */
  units: number;
  /** Percent of NAV in the month shown; 0 for a ticker that left. */
  percent: number;
}

export interface MonthActivity {
  /** YYYY-MM, the newest report. */
  period: string;
  /** The report compared with, or null when there is only one. */
  comparedTo: string | null;
  /** True when months are missing between the two reports. */
  gap: boolean;
  buys: ActivityRow[] | null;
  sells: ActivityRow[] | null;
  top: ActivityRow[];
}

export interface SectorColumn {
  period: string;
  /** The groups the report has, in SECTOR_GROUPS order, adding up to 100. */
  groups: { group: SectorGroup; percent: number }[];
}

export interface PortfolioRow {
  ticker: string;
  name: string | null;
  group: SectorGroup;
  assetClass: AssetClass;
  units: number;
  value: number;
  percent: number;
  /** Units since the report before; null without one, or for cash and other assets. */
  change: number | null;
}

export interface FundPortfolio {
  /** Every report month, newest first. */
  periods: string[];
  activity: MonthActivity | null;
  sectors: SectorColumn[];
  holdings: { period: string; rows: PortfolioRow[] } | null;
}

/** Units of each ticker with units, summed in case a ticker is listed twice. */
function unitsOf(report: StoredReport | undefined) {
  const units = new Map<string, { units: number; holding: ReportHolding }>();
  for (const h of report?.holdings ?? []) {
    if (!hasUnits(h)) continue;
    const seen = units.get(h.ticker);
    units.set(h.ticker, {
      units: (seen?.units ?? 0) + h.units,
      holding: seen?.holding ?? h,
    });
  }
  return units;
}

function percentsOf(report: StoredReport): Map<string, number> {
  const percents = new Map<string, number>();
  for (const h of report.holdings) {
    percents.set(h.ticker, (percents.get(h.ticker) ?? 0) + h.percent);
  }
  return percents;
}

function activityOf(report: StoredReport, before: StoredReport | undefined) {
  const now = unitsOf(report);
  const percents = percentsOf(report);
  const row = (ticker: string, assetClass: AssetClass, units: number) => ({
    ticker,
    assetClass,
    units,
    percent: round(percents.get(ticker) ?? 0),
  });
  const top = [...now]
    .map(([ticker, { units, holding }]) =>
      row(ticker, holding.assetClass, units),
    )
    .sort((a, b) => b.percent - a.percent)
    .slice(0, TOP);
  if (!before) return { buys: null, sells: null, top };
  const then = unitsOf(before);
  const changes = [...new Set([...now.keys(), ...then.keys()])].map(
    (ticker) => {
      const holding = (now.get(ticker) ?? then.get(ticker))!.holding;
      const delta = (now.get(ticker)?.units ?? 0) - (then.get(ticker)?.units ?? 0);
      return { ticker, assetClass: holding.assetClass, delta };
    },
  );
  const side = (sign: 1 | -1) =>
    changes
      .filter((c) => c.delta * sign > 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, TOP)
      .map((c) => row(c.ticker, c.assetClass, Math.abs(c.delta)));
  return { buys: side(1), sells: side(-1), top };
}

/** The report's weight by group, scaled so the column adds up to 100. */
function sectorColumn(report: StoredReport): SectorColumn {
  const sums = new Map<SectorGroup, number>();
  for (const h of report.holdings) {
    const group = groupOf(h);
    sums.set(group, (sums.get(group) ?? 0) + h.percent);
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  // In hundredths, so the rounding left over can go to the biggest group.
  const groups = SECTOR_GROUPS.filter((g) => (sums.get(g) ?? 0) > 0).map(
    (group) => ({
      group,
      hundredths: Math.round(((sums.get(group) as number) * 10_000) / total),
    }),
  );
  const left = 10_000 - groups.reduce((a, g) => a + g.hundredths, 0);
  if (groups.length > 0) {
    const biggest = groups.reduce((a, b) => (b.hundredths > a.hundredths ? b : a));
    biggest.hundredths += left;
  }
  return {
    period: report.period,
    groups: groups.map((g) => ({ group: g.group, percent: g.hundredths / 100 })),
  };
}

function holdingsOf(report: StoredReport, before: StoredReport | undefined) {
  const then = before && unitsOf(before);
  return report.holdings
    .map(
      (h): PortfolioRow => ({
        ticker: h.ticker,
        name: h.name ?? null,
        group: groupOf(h),
        assetClass: h.assetClass,
        units: h.units,
        value: h.value,
        percent: round(h.percent),
        change:
          then && hasUnits(h) ? h.units - (then.get(h.ticker)?.units ?? 0) : null,
      }),
    )
    .sort((a, b) => b.percent - a.percent);
}

/**
 * The month activity (newest report against the one before it), the sector
 * columns of the newest 12 reports and the full table of `period` (the newest
 * when null or unknown).
 */
export function fundPortfolio(
  reports: StoredReport[],
  period: string | null,
): FundPortfolio {
  const sorted = [...reports].sort((a, b) =>
    a.period < b.period ? -1 : a.period > b.period ? 1 : 0,
  );
  if (sorted.length === 0) {
    return { periods: [], activity: null, sectors: [], holdings: null };
  }
  const latest = sorted[sorted.length - 1];
  const before = sorted[sorted.length - 2];
  const found = sorted.findIndex((r) => r.period === period);
  const index = found >= 0 ? found : sorted.length - 1;
  return {
    periods: sorted.map((r) => r.period).reverse(),
    activity: {
      period: latest.period,
      comparedTo: before?.period ?? null,
      gap: !!before && addMonths(latest.period, -1) !== before.period,
      ...activityOf(latest, before),
    },
    sectors: sorted.slice(-SECTOR_COLUMNS).map(sectorColumn),
    holdings: {
      period: sorted[index].period,
      rows: holdingsOf(sorted[index], sorted[index - 1]),
    },
  };
}
