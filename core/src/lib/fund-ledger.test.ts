import { describe, expect, it } from 'vitest';
import {
  fundPosition,
  matchedNav,
  valuation,
  type LedgerTrade,
} from './fund-ledger';

let nextId = 1;
const buy = (date: string, amount: number, units: number): LedgerTrade => ({
  id: nextId++,
  kind: 'BUY',
  date,
  amount,
  units,
});
const sell = (date: string, amount: number, units: number): LedgerTrade => ({
  id: nextId++,
  kind: 'SELL',
  date,
  amount,
  units,
});

describe('fundPosition', () => {
  it('holds the units and capital of a buy', () => {
    const position = fundPosition([buy('2026-10-01', 2_000_000, 100)]);
    expect(position).toMatchObject({
      units: 100,
      capital: 2_000_000,
      realized: 0,
      negativeOn: null,
    });
  });

  it('takes out capital in proportion to the units sold', () => {
    const first = buy('2026-10-01', 2_000_000, 100);
    const sale = sell('2026-10-10', 1_100_000, 50);
    const position = fundPosition([first, sale]);
    expect(position.units).toBe(50);
    expect(position.capital).toBe(1_000_000);
    expect(position.realized).toBe(100_000);
    expect(position.sales.get(sale.id)).toEqual({
      capitalOut: 1_000_000,
      realized: 100_000,
    });
  });

  it('leaves no capital behind when everything is sold', () => {
    const position = fundPosition([
      buy('2026-10-01', 1_000_000, 33.3333),
      buy('2026-10-02', 1_000_001, 33.3333),
      buy('2026-10-03', 999_999, 33.3333),
      sell('2026-10-04', 500_000, 33.3333),
      sell('2026-10-05', 2_600_000, 66.6666),
    ]);
    expect(position.units).toBe(0);
    expect(position.capital).toBe(0);
    expect(position.realized).toBe(3_100_000 - 3_000_000);
  });

  it('starts a fresh average after a full sale', () => {
    const position = fundPosition([
      buy('2026-10-01', 1_000_000, 100),
      sell('2026-10-02', 1_200_000, 100),
      buy('2026-10-03', 3_000_000, 100),
      sell('2026-10-04', 1_500_000, 50),
    ]);
    expect(position.capital).toBe(1_500_000);
    expect(position.realized).toBe(200_000 + 0);
  });

  it('replays a back-dated buy before a later sale', () => {
    const sale = sell('2026-10-10', 1_100_000, 50);
    const position = fundPosition([
      buy('2026-10-05', 2_000_000, 100),
      sale,
      buy('2026-10-01', 1_000_000, 100),
    ]);
    // 200 units for 3,000,000 before the sale: 50 units take out 750,000
    expect(position.sales.get(sale.id)).toEqual({
      capitalOut: 750_000,
      realized: 350_000,
    });
  });

  it('puts buys before sells on the same day', () => {
    const position = fundPosition([
      sell('2026-10-01', 600_000, 50),
      buy('2026-10-01', 1_000_000, 100),
    ]);
    expect(position.negativeOn).toBeNull();
    expect(position.units).toBe(50);
  });

  it('reports the first day the units go below zero', () => {
    const position = fundPosition([
      buy('2026-10-01', 2_000_000, 100),
      sell('2026-10-05', 3_000_000, 150),
    ]);
    expect(position.negativeOn).toBe('2026-10-05');
  });

  it('counts the whole capital out as a loss when a sale returns nothing', () => {
    const sale = sell('2026-10-02', 0, 40);
    const position = fundPosition([buy('2026-10-01', 1_000_000, 100), sale]);
    expect(position.sales.get(sale.id)).toEqual({
      capitalOut: 400_000,
      realized: -400_000,
    });
  });
});

describe('valuation', () => {
  it('values the units at the NAV', () => {
    const position = fundPosition([buy('2026-10-01', 2_000_000, 100)]);
    expect(valuation(position, 22_000)).toEqual({
      value: 2_200_000,
      unrealized: 200_000,
      percent: 10,
      priced: true,
    });
  });

  it('keeps two decimals of the gain percent', () => {
    const position = fundPosition([buy('2026-10-01', 3_000_000, 100)]);
    expect(valuation(position, 30_201).percent).toBe(0.67);
  });

  it('values at cost while there is no NAV', () => {
    const position = fundPosition([buy('2026-10-01', 2_000_000, 100)]);
    expect(valuation(position, null)).toEqual({
      value: 2_000_000,
      unrealized: 0,
      percent: 0,
      priced: false,
    });
  });
});

describe('matchedNav', () => {
  it('is what each unit cost after the fee', () => {
    expect(matchedNav(2_000_000, 0, 100)).toBe(20_000);
    expect(matchedNav(1_010_000, 10_000, 33.3333)).toBe(30_000.03);
  });
});
