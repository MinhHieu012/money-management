
// A fund's position, worked out from its buys and sells on every read and never
// stored. Units carry up to four decimals and are counted here in ten-thousandths,
// so adding and comparing them is exact; amounts stay whole VND.

export interface LedgerTrade {
  id: number;
  kind: 'BUY' | 'SELL';
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  /** Whole VND: paid for a buy (fee included), received for a sell */
  amount: number;
  units: number;
}

export interface SaleResult {
  /** The capital the sold units carried, at the average cost of the moment */
  capitalOut: number;
  realized: number;
}

export interface FundPosition {
  units: number;
  /** What the units still held cost */
  capital: number;
  realized: number;
  sales: Map<number, SaleResult>;
  /** The first date the units held went below zero, or null */
  negativeOn: string | null;
}

export interface Valuation {
  value: number;
  unrealized: number;
  /** Unrealized gain as a percent of the capital, two decimals */
  percent: number;
  /** False while the fund has no NAV: it is then valued at cost */
  priced: boolean;
}

const SCALE = 10_000;
const scaled = (units: number) => Math.round(units * SCALE);

/** Buys come before sells on the same day, then the order they were recorded in. */
function byTimeline(a: LedgerTrade, b: LedgerTrade): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.kind !== b.kind) return a.kind === 'BUY' ? -1 : 1;
  return a.id - b.id;
}

/**
 * Replays the trades at average cost. A sale takes out its share of the capital,
 * rounded to the đồng; selling every unit takes out exactly what is left.
 */
export function fundPosition(trades: readonly LedgerTrade[]): FundPosition {
  let held = 0;
  let capital = 0;
  let realized = 0;
  let negativeOn: string | null = null;
  const sales = new Map<number, SaleResult>();

  for (const trade of [...trades].sort(byTimeline)) {
    const units = scaled(trade.units);
    if (trade.kind === 'BUY') {
      held += units;
      capital += trade.amount;
      continue;
    }
    if (units > held) {
      negativeOn ??= trade.date;
      held -= units;
      continue;
    }
    const capitalOut =
      units === held ? capital : Math.round((capital * units) / held);
    held -= units;
    capital -= capitalOut;
    realized += trade.amount - capitalOut;
    sales.set(trade.id, { capitalOut, realized: trade.amount - capitalOut });
  }

  return { units: held / SCALE, capital, realized, sales, negativeOn };
}

/** What the units held are worth at `nav`, or at cost when there is no NAV. */
export function valuation(
  position: FundPosition,
  nav: number | null,
): Valuation {
  const value =
    nav === null ? position.capital : Math.round(position.units * nav);
  const unrealized = value - position.capital;
  return {
    value,
    unrealized,
    percent:
      position.capital === 0
        ? 0
        : Math.round((unrealized * 10_000) / position.capital) / 100,
    priced: nav !== null,
  };
}

/** The NAV a trade matched at: what each unit cost once the fee is set aside. */
export function matchedNav(amount: number, fee: number, units: number): number {
  return Math.round(((amount - fee) / units) * 100) / 100;
}
