import { describe, expect, it } from 'vitest';
import type { FundReport } from './digiwealth';
import { fundAllocation, type AllocationFund } from './fund-allocation';

let nextId = 1;
const fund = (code: string, value: number, units = 100): AllocationFund => ({
  fundId: nextId++,
  code,
  units,
  value,
});

const VESAF: FundReport = {
  code: 'VESAF',
  period: '2026-09',
  holdings: [
    { assetClass: 'STOCK', ticker: 'ACB', percent: 4.22 },
    { assetClass: 'STOCK', ticker: 'MBB', percent: 50.78 },
    { assetClass: 'CASH', ticker: 'CASH', percent: 45 },
  ],
};
const VEOF: FundReport = {
  code: 'VEOF',
  period: '2026-08',
  holdings: [
    { assetClass: 'STOCK', ticker: 'MBB', percent: 60 },
    { assetClass: 'BOND', ticker: 'MSN123010', percent: 30 },
    { assetClass: 'OTHER', ticker: 'X', percent: 10 },
  ],
};

const rowOf = (
  allocation: ReturnType<typeof fundAllocation>,
  kind: string,
  ticker: string | null = null,
) => allocation.rows.find((r) => r.kind === kind && r.ticker === ticker);

describe('fundAllocation', () => {
  it('weighs each holding by what the fund is worth to the user', () => {
    const allocation = fundAllocation(
      [fund('VESAF', 2_000_000), fund('VEOF', 3_000_000)],
      [VESAF, VEOF],
    );
    expect(allocation.total).toBe(5_000_000);
    expect(rowOf(allocation, 'STOCK', 'ACB')).toEqual({
      kind: 'STOCK',
      ticker: 'ACB',
      name: null,
      amount: 84_400,
      percent: 1.69,
    });
    // MBB in both funds: 2,000,000 x 50.78% + 3,000,000 x 60%
    expect(rowOf(allocation, 'STOCK', 'MBB')?.amount).toBe(2_815_600);
  });

  it('groups cash, bonds and other assets into one row each', () => {
    const allocation = fundAllocation(
      [fund('VESAF', 2_000_000), fund('VEOF', 3_000_000)],
      [VESAF, VEOF],
    );
    expect(rowOf(allocation, 'CASH')?.amount).toBe(900_000);
    expect(rowOf(allocation, 'BOND')?.amount).toBe(900_000);
    expect(rowOf(allocation, 'OTHER')?.amount).toBe(300_000);
    expect(allocation.classes).toEqual([
      { assetClass: 'STOCK', amount: 2_900_000, percent: 58 },
      { assetClass: 'CASH', amount: 900_000, percent: 18 },
      { assetClass: 'BOND', amount: 900_000, percent: 18 },
      { assetClass: 'OTHER', amount: 300_000, percent: 6 },
    ]);
  });

  it('lists the rows by amount, largest first', () => {
    const { rows } = fundAllocation(
      [fund('VESAF', 2_000_000), fund('VEOF', 3_000_000)],
      [VESAF, VEOF],
    );
    const amounts = rows.map((r) => r.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  });

  it('puts a fund with no report in one row, so the rows still add up', () => {
    const allocation = fundAllocation(
      [fund('VESAF', 2_000_000), fund('VMMF', 1_000_000)],
      [VESAF],
    );
    expect(rowOf(allocation, 'MISSING')).toEqual({
      kind: 'MISSING',
      ticker: null,
      name: null,
      amount: 1_000_000,
      percent: 33.33,
    });
    const vesaf = allocation.rows
      .filter((r) => r.kind !== 'MISSING')
      .reduce((sum, r) => sum + r.amount, 0);
    expect(Math.abs(vesaf - 2_000_000)).toBeLessThanOrEqual(2);
  });

  it('scales a report that does not add up to 100%, for the merged rows only', () => {
    const mbam: FundReport = {
      code: 'MBAM',
      period: '2026-09',
      holdings: [
        { assetClass: 'STOCK', ticker: 'FPT', percent: 75.9 },
        { assetClass: 'CASH', ticker: 'CASH', percent: 50 },
      ],
    };
    const allocation = fundAllocation([fund('MBAM', 1_259_000)], [mbam]);
    expect(rowOf(allocation, 'STOCK', 'FPT')?.amount).toBe(759_000);
    expect(rowOf(allocation, 'CASH')?.amount).toBe(500_000);
    expect(allocation.funds[0].holdings).toEqual([
      { assetClass: 'STOCK', ticker: 'FPT', percent: 75.9 },
      { assetClass: 'CASH', ticker: 'CASH', percent: 50 },
    ]);
  });

  it('names the report month of every fund it counted', () => {
    const { periods } = fundAllocation(
      [fund('VESAF', 2_000_000), fund('VEOF', 3_000_000)],
      [VESAF, VEOF],
    );
    expect(periods).toEqual([
      { code: 'VESAF', period: '2026-09' },
      { code: 'VEOF', period: '2026-08' },
    ]);
  });

  it('leaves a sold-out fund out of the merge but still gives its portfolio', () => {
    const sold = fund('VEOF', 0, 0);
    const allocation = fundAllocation(
      [fund('VESAF', 2_000_000), sold],
      [VESAF, VEOF],
    );
    expect(allocation.total).toBe(2_000_000);
    expect(rowOf(allocation, 'BOND')).toBeUndefined();
    expect(allocation.periods.map((p) => p.code)).toEqual(['VESAF']);
    expect(allocation.funds.find((f) => f.fundId === sold.fundId)).toEqual({
      fundId: sold.fundId,
      code: 'VEOF',
      period: '2026-08',
      holdings: VEOF.holdings,
    });
  });

  it('lists a fund portfolio largest first, with two decimals', () => {
    const report: FundReport = {
      code: 'VESAF',
      period: '2026-09',
      holdings: [
        { assetClass: 'STOCK', ticker: 'ACB', percent: 0.10581988865427348 },
        { assetClass: 'STOCK', ticker: 'MBB', percent: 10.881867775760803 },
      ],
    };
    const { funds } = fundAllocation([fund('VESAF', 1)], [report]);
    expect(funds[0].holdings).toEqual([
      { assetClass: 'STOCK', ticker: 'MBB', percent: 10.88 },
      { assetClass: 'STOCK', ticker: 'ACB', percent: 0.11 },
    ]);
  });

  it('gives a fund without a report no period and no holdings', () => {
    const vmmf = fund('VMMF', 1_000_000);
    const { funds } = fundAllocation([vmmf], []);
    expect(funds).toEqual([
      { fundId: vmmf.fundId, code: 'VMMF', period: null, holdings: [] },
    ]);
  });

  it('names each stock row after the company, when the report has the name', () => {
    const report: FundReport = {
      ...VESAF,
      holdings: [
        { assetClass: 'STOCK', ticker: 'ACB', name: 'Ngân hàng TMCP Á Châu', percent: 40 },
        { assetClass: 'CASH', ticker: 'CASH', name: null, percent: 60 },
      ],
    };
    const allocation = fundAllocation([fund('VESAF', 1_000_000)], [report]);
    expect(rowOf(allocation, 'STOCK', 'ACB')?.name).toBe('Ngân hàng TMCP Á Châu');
    expect(rowOf(allocation, 'CASH')?.name).toBeNull();
    expect(allocation.funds[0].holdings[1].name).toBe('Ngân hàng TMCP Á Châu');
  });

  it('matches a report whose code has a hyphen to the fund code without it', () => {
    // The source names VCBF-BCF with a hyphen; a fund code in the app is letters and digits.
    const report: FundReport = { ...VEOF, code: 'VCBF-BCF' };
    const vcbf = fund('VCBFBCF', 1_000_000);
    const allocation = fundAllocation([vcbf], [report]);
    expect(rowOf(allocation, 'MISSING')).toBeUndefined();
    expect(allocation.funds[0].period).toBe('2026-08');
  });

  it('is empty, without dividing by zero, when nothing is held', () => {
    const allocation = fundAllocation([fund('VESAF', 0, 0)], [VESAF]);
    expect(allocation).toMatchObject({
      total: 0,
      classes: [],
      rows: [],
      periods: [],
    });
  });
});
