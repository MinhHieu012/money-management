import { describe, expect, it } from 'vitest';
import { computeBudgetPace, computeBudgetProgress } from './budget-progress';

const THRESHOLDS = [70, 80, 90, 100];

describe('computeBudgetProgress', () => {
  it('is ok below the first threshold', () => {
    expect(computeBudgetProgress(2_000_000, 1_000_000, THRESHOLDS)).toEqual({
      spent: 1_000_000,
      remaining: 1_000_000,
      percent: 50,
      status: 'ok',
      reachedThreshold: null,
    });
  });

  it('warns with the highest threshold reached', () => {
    const progress = computeBudgetProgress(2_000_000, 1_700_000, THRESHOLDS);
    expect(progress).toMatchObject({
      percent: 85,
      remaining: 300_000,
      status: 'warning',
      reachedThreshold: 80,
    });
  });

  it('treats exactly 100% as used up, not exceeded', () => {
    expect(
      computeBudgetProgress(2_000_000, 2_000_000, THRESHOLDS),
    ).toMatchObject({
      remaining: 0,
      status: 'warning',
      reachedThreshold: 100,
    });
  });

  it('reports the overspend as a negative remaining amount', () => {
    expect(
      computeBudgetProgress(1_500_000, 1_600_000, THRESHOLDS),
    ).toMatchObject({
      remaining: -100_000,
      percent: 106.7,
      status: 'exceeded',
      reachedThreshold: 100,
    });
  });

  it('does not let rounding reach a threshold early', () => {
    // 99.99995% displays as 100 but has not reached the 100% threshold.
    expect(computeBudgetProgress(2_000_000, 1_999_999, [100])).toMatchObject({
      percent: 100,
      status: 'ok',
      reachedThreshold: null,
    });
  });

  it('is exceeded even when no threshold is configured that low', () => {
    expect(computeBudgetProgress(100, 150, [])).toMatchObject({
      status: 'exceeded',
      reachedThreshold: null,
    });
  });
});

describe('computeBudgetPace', () => {
  it('spreads what is left over the days left, today included', () => {
    // 14 October: 18 days to go (14 to 31), and 14 of 31 days gone.
    expect(computeBudgetPace(5_000_000, 2_714_000, '2026-10', '2026-10-14')).toEqual({
      daysLeft: 18,
      dailyAllowance: 127_000,
      expectedPercent: 45.2,
    });
  });

  it('rounds the allowance down, so following it never overspends', () => {
    expect(computeBudgetPace(100, 0, '2026-10', '2026-10-01')).toMatchObject({ daysLeft: 31, dailyAllowance: 3 });
  });

  it('allows nothing more once the budget is used up', () => {
    expect(computeBudgetPace(1_000_000, 1_200_000, '2026-02', '2026-02-28')).toEqual({
      daysLeft: 1,
      dailyAllowance: 0,
      expectedPercent: 100,
    });
  });

  it('has no pace outside the month', () => {
    expect(computeBudgetPace(1_000_000, 0, '2026-10', '2026-09-30')).toBeNull();
    expect(computeBudgetPace(1_000_000, 0, '2026-10', '2026-11-01')).toBeNull();
  });
});
