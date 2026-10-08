import { percentOf } from '../common/money.util';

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
