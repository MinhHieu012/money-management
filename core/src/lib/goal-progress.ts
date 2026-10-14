import { eachMonth } from './date.util';
import { percentOf } from './money.util';

export type GoalStatus = 'active' | 'completed' | 'overdue';

export interface GoalProgress {
  saved: number;
  /** Never below zero: saving more than the target leaves nothing missing */
  remaining: number;
  /** Rounded to one decimal, for display; above 100 when more than the target is saved */
  percent: number;
  status: GoalStatus;
  /** Calendar months from this one to the deadline's, both included. Active goals only. */
  monthsLeft: number | null;
  /** What to save each of those months to arrive on time. Active goals only. */
  monthlyAmount: number | null;
}

/**
 * How far a savings goal is on `today`. The status is decided on the exact integer
 * amounts and the date strings, not on the rounded percent, and the monthly amount is
 * rounded up so that saving it every month is always enough.
 */
export function computeGoalProgress(
  targetAmount: number,
  saved: number,
  deadline: string,
  today: string,
): GoalProgress {
  const remaining = Math.max(0, targetAmount - saved);
  const status: GoalStatus =
    saved >= targetAmount
      ? 'completed'
      : deadline < today
        ? 'overdue'
        : 'active';
  const monthsLeft =
    status === 'active' ? eachMonth(today, deadline).length : null;

  return {
    saved,
    remaining,
    percent: percentOf(saved, targetAmount),
    status,
    monthsLeft,
    monthlyAmount: monthsLeft === null ? null : Math.ceil(remaining / monthsLeft),
  };
}
