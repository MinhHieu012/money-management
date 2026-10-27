import { describe, expect, it } from 'vitest';
import dcds from './__fixtures__/dcds-2026-08-09.json';
import { addDays } from './date.util';
import type { ReportHolding, StoredReport } from './digiwealth';
import type { NavPoint } from './fmarket';
import {
  fundPerformance,
  fundPortfolio,
  rangesOf,
  type PerformanceInput,
} from './fund-insights';
import type { IndexPoint } from './kbs';

const REPORTS = dcds.reports as StoredReport[];

const stock = (
  ticker: string,
  units: number,
  percent: number,
  sector: string | null = 'Ngân hàng',
): ReportHolding => ({
  assetClass: 'STOCK',
  ticker,
  name: null,
  sector,
  units,
  value: units * 10,
  percent,
});
const cash = (percent: number): ReportHolding => ({
  assetClass: 'CASH',
  ticker: 'CASH',
  name: null,
  sector: null,
  units: 0,
  value: 1,
  percent,
});
const report = (period: string, holdings: ReportHolding[]): StoredReport => ({
  code: 'X',
  period,
  holdings,
});

describe('fundPortfolio, the month activity (AE1)', () => {
  const { activity } = fundPortfolio(REPORTS, null);

  it('gives the top 5 net buys and sells of DCDS in 2026-09 against 2026-08', () => {
    expect(activity?.period).toBe('2026-09');
    expect(activity?.comparedTo).toBe('2026-08');
    expect(activity?.gap).toBe(false);
    expect(activity?.buys?.map((r) => [r.ticker, r.units])).toEqual([
      ['VPB', 6023467],
      ['NVL', 2888800],
      ['TCB', 2336600],
      ['PVT', 1343400],
      ['PLX', 1100800],
    ]);
    expect(activity?.sells?.map((r) => [r.ticker, r.units])).toEqual([
      ['VIX', 2907300],
      ['SSI', 2712800],
      ['PDR', 2518300],
      ['MBB', 2281650],
      ['HPG', 2028600],
    ]);
  });

  it('gives a ticker that left the portfolio a weight of 0', () => {
    expect(activity?.sells?.find((r) => r.ticker === 'PDR')?.percent).toBe(0);
  });

  it('lists the 5 biggest holdings of the month, without cash or other assets', () => {
    const top = activity?.top ?? [];
    expect(top).toHaveLength(5);
    const percents = top.map((r) => r.percent);
    expect([...percents].sort((a, b) => b - a)).toEqual(percents);
    expect(top.every((r) => r.assetClass === 'STOCK' || r.assetClass === 'BOND')).toBe(true);
    const sep = REPORTS[1].holdings.filter((h) => h.assetClass === 'STOCK');
    const biggest = Math.max(...sep.map((h) => h.percent));
    expect(top[0].percent).toBe(Math.round(biggest * 100) / 100);
  });
});

describe('fundPortfolio, the report compared with (AE4)', () => {
  it('compares with the latest earlier report and says so when a month is missing', () => {
    const { activity } = fundPortfolio(
      [
        report('2026-09', [stock('ACB', 300, 30), cash(70)]),
        report('2026-07', [stock('ACB', 100, 10), cash(90)]),
      ],
      null,
    );
    expect(activity?.comparedTo).toBe('2026-07');
    expect(activity?.gap).toBe(true);
    expect(activity?.buys).toEqual([
      { ticker: 'ACB', assetClass: 'STOCK', units: 200, percent: 30 },
    ]);
  });

  it('has no buys or sells with one report, but still the biggest holdings', () => {
    const { activity } = fundPortfolio([report('2026-09', [stock('ACB', 300, 30), cash(70)])], null);
    expect(activity?.comparedTo).toBeNull();
    expect(activity?.buys).toBeNull();
    expect(activity?.sells).toBeNull();
    expect(activity?.top).toEqual([
      { ticker: 'ACB', assetClass: 'STOCK', units: 300, percent: 30 },
    ]);
  });

  it('is empty when the fund has no report', () => {
    expect(fundPortfolio([], null)).toEqual({
      periods: [],
      activity: null,
      sectors: [],
      holdings: null,
    });
  });
});

describe('fundPortfolio, sectors', () => {
  it('puts a stock with no known sector in OTHER (AE5)', () => {
    const { sectors } = fundPortfolio(
      [
        report('2026-09', [
          stock('DMX', 10, 10, null),
          stock('ACB', 10, 30),
          stock('XYZ', 10, 20, 'Ngành mới'),
          cash(40),
        ]),
      ],
      null,
    );
    expect(sectors).toEqual([
      {
        period: '2026-09',
        groups: [
          { group: 'FINANCE', percent: 30 },
          { group: 'CASH', percent: 40 },
          { group: 'OTHER', percent: 30 },
        ],
      },
    ]);
  });

  it('puts DMX and DRI of DCDS in OTHER, and every column adds up to 100', () => {
    const { sectors } = fundPortfolio(REPORTS, null);
    expect(sectors.map((c) => c.period)).toEqual(['2026-08', '2026-09']);
    for (const column of sectors) {
      const sum = column.groups.reduce((s, g) => s + g.percent, 0);
      expect(Math.round(sum * 100) / 100).toBe(100);
    }
    const sep = REPORTS[1].holdings;
    expect(sep.find((h) => h.ticker === 'DMX')?.sector).toBeNull();
    expect(sep.find((h) => h.ticker === 'DRI')?.sector).toBeNull();
    expect(sectors[1].groups.find((g) => g.group === 'OTHER')?.percent).toBeGreaterThan(1.9);
  });

  it('scales a column whose reported weights add up to 99.6 to 100', () => {
    const { sectors } = fundPortfolio([report('2026-09', [stock('ACB', 1, 49.8), cash(49.8)])], null);
    expect(sectors[0].groups).toEqual([
      { group: 'FINANCE', percent: 50 },
      { group: 'CASH', percent: 50 },
    ]);
  });

  it('keeps the 12 newest reports of 14', () => {
    const reports = Array.from({ length: 14 }, (_, i) =>
      report(`2025-${String(i + 1).padStart(2, '0')}`.replace('2025-13', '2026-01').replace('2025-14', '2026-02'), [cash(100)]),
    );
    const { sectors } = fundPortfolio(reports, null);
    expect(sectors).toHaveLength(12);
    expect(sectors[0].period).toBe('2025-03');
    expect(sectors[11].period).toBe('2026-02');
  });
});

describe('fundPortfolio, the holdings table', () => {
  it('lists every row of the newest report by weight, with the change in units', () => {
    const { holdings, periods } = fundPortfolio(REPORTS, null);
    expect(periods).toEqual(['2026-09', '2026-08']);
    expect(holdings?.period).toBe('2026-09');
    expect(holdings?.rows).toHaveLength(59);
    const vpb = holdings?.rows.find((r) => r.ticker === 'VPB');
    expect(vpb?.change).toBe(6023467);
    expect(vpb?.group).toBe('FINANCE');
    const percents = holdings?.rows.map((r) => r.percent) ?? [];
    expect([...percents].sort((a, b) => b - a)).toEqual(percents);
  });

  it('shows the report chosen, with no change when there is no earlier one', () => {
    const { holdings } = fundPortfolio(REPORTS, '2026-08');
    expect(holdings?.period).toBe('2026-08');
    expect(holdings?.rows).toHaveLength(65);
    expect(holdings?.rows.every((r) => r.change === null)).toBe(true);
  });
});

// ---- Performance -------------------------------------------------------------

/** One point a day from `from`, `count` days, with the value `f(i)`. */
function daily<T>(from: string, count: number, f: (i: number, date: string) => T): T[] {
  return Array.from({ length: count }, (_, i) => f(i, addDays(from, i)));
}
const navsFrom = (from: string, count: number, step = 1): NavPoint[] =>
  daily(from, count, (i, date) => ({ date, nav: 100 + i * step }));

const input = (o: Partial<PerformanceInput>): PerformanceInput => ({
  navs: [],
  indexes: null,
  range: 'ALL',
  mode: 'PERCENT',
  compare: [],
  ...o,
});

describe('rangesOf', () => {
  it('offers neither 3Y nor 5Y for two years of history, and 1Y by default', () => {
    const navs = navsFrom('2024-10-24', 731);
    expect(rangesOf(navs)).toEqual({
      ranges: ['1M', '3M', 'YTD', '1Y', 'ALL'],
      defaultRange: '1Y',
    });
  });

  it('offers no range longer than six months of history, and ALL by default', () => {
    const navs = navsFrom('2026-04-24', 183);
    expect(rangesOf(navs)).toEqual({
      ranges: ['1M', '3M', 'ALL'],
      defaultRange: 'ALL',
    });
  });
});

describe('fundPerformance', () => {
  // NAV from 2004-05-20 on business-like days; VN-Index from 2016-01-04 (AE2).
  const navs = [
    { date: '2004-05-20', nav: 10000 },
    { date: '2015-12-31', nav: 20000 },
    { date: '2016-01-05', nav: 21000 },
    { date: '2016-01-08', nav: 22000 },
  ];
  const vnindex: IndexPoint[] = [
    { date: '2016-01-04', close: 500 },
    { date: '2016-01-05', close: 510 },
    { date: '2016-01-07', close: 520 },
  ];
  const indexes = { VNINDEX: vnindex, VN30: vnindex };

  it('starts at the first NAV day every line shown has a price (AE2)', () => {
    const result = fundPerformance(input({ navs, indexes, compare: ['VNINDEX'] }));
    expect(result.from).toBe('2016-01-05');
    expect(result.to).toBe('2016-01-08');
    expect(result.points).toEqual([
      { date: '2016-01-05', fund: 0, VNINDEX: 0, VN30: null },
      { date: '2016-01-08', fund: 4.76, VNINDEX: 4, VN30: null },
    ]);
  });

  it('goes back to the first NAV with no index shown (AE2)', () => {
    const result = fundPerformance(input({ navs, indexes, compare: [] }));
    expect(result.from).toBe('2004-05-20');
    expect(result.points[0]).toEqual({ date: '2004-05-20', fund: 0, VNINDEX: null, VN30: null });
    expect(result.points.at(-1)?.fund).toBe(120);
  });

  it('gives each NAV the close of the last session before its day, weekly too', () => {
    const fridays = [
      { date: '2026-10-02', nav: 100 },
      { date: '2026-10-09', nav: 110 },
    ];
    // Fmarket dates a NAV the day after the session it values: the same day's close never counts.
    const closes = [
      { date: '2026-10-01', close: 1000 },
      { date: '2026-10-02', close: 1500 },
      { date: '2026-10-05', close: 1010 },
      { date: '2026-10-08', close: 1050 },
      { date: '2026-10-09', close: 2000 },
    ];
    const result = fundPerformance(
      input({ navs: fridays, indexes: { VNINDEX: closes, VN30: closes }, compare: ['VNINDEX', 'VN30'] }),
    );
    expect(result.points).toEqual([
      { date: '2026-10-02', fund: 0, VNINDEX: 0, VN30: 0 },
      { date: '2026-10-09', fund: 10, VNINDEX: 5, VN30: 5 },
    ]);
  });

  it('draws only the fund, in VND, in NAV mode (AE3)', () => {
    const result = fundPerformance(input({ navs, indexes, compare: ['VNINDEX', 'VN30'], mode: 'NAV' }));
    expect(result.from).toBe('2004-05-20');
    expect(result.points.at(-1)).toEqual({ date: '2016-01-08', fund: 22000, VNINDEX: null, VN30: null });
  });

  it('reads a range back from the newest NAV, and a range of chosen dates', () => {
    const daily = navsFrom('2024-10-24', 731);
    const year = fundPerformance(input({ navs: daily, range: '1Y' }));
    expect(year.from).toBe('2025-10-24');
    expect(year.to).toBe('2026-10-24');
    const chosen = fundPerformance(input({ navs: daily, range: { from: '2025-01-01', to: '2025-01-31' } }));
    expect(chosen.from).toBe('2025-01-01');
    expect(chosen.to).toBe('2025-01-31');
    expect(chosen.points).toHaveLength(31);
  });

  it('has no point when there are fewer than two NAVs', () => {
    const result = fundPerformance(input({ navs: [{ date: '2026-10-01', nav: 1 }] }));
    expect(result.points).toEqual([]);
  });
});
