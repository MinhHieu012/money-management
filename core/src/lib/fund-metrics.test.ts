import { describe, expect, it } from 'vitest';
import { addDays } from './date.util';
import type { NavPoint } from './fmarket';
import { fundMetrics } from './fund-metrics';
import type { IndexPoint } from './kbs';

const END = '2026-10-23';

/** One NAV a day for `days` days up to END, the value from the day number. */
function navs(days: number, f: (dayFromStart: number) => number): NavPoint[] {
  const start = addDays(END, -days);
  return Array.from({ length: days + 1 }, (_, i) => ({
    date: addDays(start, i),
    nav: f(i),
  }));
}
/** The closes of an index the NAVs follow: each NAV is dated the day after its session. */
const closesOf = (points: NavPoint[]): IndexPoint[] =>
  points.map((p) => ({ date: addDays(p.date, -1), close: p.nav }));

describe('fundMetrics', () => {
  it('gives 10% a year and no drawdown for a fund that grows 10% a year for 3 years', () => {
    const fund = navs(3 * 366, (i) => 100 * 1.1 ** (i / 365));
    const { asOf, windows } = fundMetrics(fund, null);
    expect(asOf).toBe(END);
    expect(windows['3Y'].fund).toMatchObject({ annualReturn: 10, maxDrawdown: 0 });
    expect(windows['1Y'].fund).toMatchObject({ totalReturn: 10, annualReturn: 10 });
    expect(windows['5Y'].fund).toBeNull();
  });

  it('gives a drawdown of -20% for 100, 80, 120', () => {
    const fund = navs(400, (i) => (i < 200 ? 100 : i < 300 ? 80 : 120));
    expect(fundMetrics(fund, null).windows['1Y'].fund?.maxDrawdown).toBe(-20);
  });

  it('gives a beta and a correlation of 1 to a fund that is VN-Index', () => {
    const fund = navs(400, (i) => 100 + 10 * Math.sin(i / 7) + i / 10);
    const series = closesOf(fund);
    const { windows } = fundMetrics(fund, { VNINDEX: series, VN30: series });
    expect(windows['1Y'].beta).toBe(1);
    expect(windows['1Y'].correlation).toBe(1);
    expect(windows['1Y'].VNINDEX).toEqual(windows['1Y'].fund);
  });

  it('puts the volatility on the scale of a year, whether the NAV is daily or weekly', () => {
    // +1% and back every step: the step volatility is the same daily and weekly.
    const daily = navs(400, (i) => (i % 2 === 0 ? 100 : 101));
    const weekly = daily.filter((_, i) => i % 7 === 0);
    const half = (0.01 - (100 / 101 - 1)) / 2;
    const vol = (series: NavPoint[]) => fundMetrics(series, null).windows['1Y'].fund?.volatility;
    expect(vol(daily)).toBeCloseTo(half * Math.sqrt(365) * 100, 0);
    expect(vol(weekly)).toBeCloseTo(half * Math.sqrt(365 / 7) * 100, 0);
  });

  it('has no 3Y nor 5Y for a year and a half of history', () => {
    const { windows } = fundMetrics(navs(548, (i) => 100 + i), null);
    expect(windows['1Y'].fund).not.toBeNull();
    expect(windows['3Y'].fund).toBeNull();
    expect(windows['5Y'].fund).toBeNull();
  });

  it('keeps the fund figures and gives no index figure without the indexes (AE6)', () => {
    const { windows } = fundMetrics(navs(400, (i) => 100 + i), null);
    expect(windows['1Y'].fund).not.toBeNull();
    expect(windows['1Y'].VNINDEX).toBeNull();
    expect(windows['1Y'].VN30).toBeNull();
    expect(windows['1Y'].beta).toBeNull();
    expect(windows['1Y'].correlation).toBeNull();
  });

  it('has no index figure for a window the index does not cover', () => {
    const fund = navs(400, (i) => 100 + i);
    const late = closesOf(fund.slice(100));
    const { windows } = fundMetrics(fund, { VNINDEX: late, VN30: late });
    expect(windows['1Y'].VNINDEX).toBeNull();
    expect(windows['1Y'].beta).toBeNull();
  });
});
