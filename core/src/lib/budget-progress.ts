import { percentOf } from './money.util';
import { lastDayOfMonth, monthOf } from './date.util';

export type BudgetStatus = 'ok' | 'warning' | 'exceeded';

export interface BudgetProgress {
  spent: number;
  /** Negative once the budget is exceeded */
  remaining: number;
  /** Rounded to one decimal, for display */
  percent: number;
  status: BudgetStatus;
  /** Highest configured threshold (in percent) that spending has reached, if any */
  reachedThreshold: number | null;
}

/**
 * Thresholds are compared on the exact integer amounts, not on the rounded percent,
 * so 1.999.999 / 2.000.000 never counts as having reached 100%.
 */
export function computeBudgetProgress(
  amount: number,
  spent: number,
  thresholds: number[],
): BudgetProgress {
  const reached = thresholds.filter((t) => spent * 100 >= t * amount);
  const reachedThreshold = reached.length ? Math.max(...reached) : null;
  const status: BudgetStatus =
    spent > amount ? 'exceeded' : reachedThreshold !== null ? 'warning' : 'ok';

  return {
    spent,
    remaining: amount - spent,
    percent: percentOf(spent, amount),
    status,
    reachedThreshold,
  };
}

export interface BudgetPace {
  /** Days still to spend in, today included */
  daysLeft: number;
  /** What can be spent each of those days to end the month on budget, rounded down */
  dailyAllowance: number;
  /** Share of the month gone by the end of today: where spending would be at an even pace */
  expectedPercent: number;
}

/** How a month's budget stands on `date`; null when `date` is not in that month. */
export function computeBudgetPace(
  amount: number,
  spent: number,
  month: string,
  date: string,
): BudgetPace | null {
  if (monthOf(date) !== month) return null;
  const days = lastDayOfMonth(month);
  const day = Number(date.slice(8, 10));
  const daysLeft = days - day + 1;
  return {
    daysLeft,
    dailyAllowance: Math.floor(Math.max(0, amount - spent) / daysLeft),
    expectedPercent: percentOf(day, days),
  };
}
