import { describe, expect, it } from 'vitest';
import { computeBudgetProgress } from './budget-progress';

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
