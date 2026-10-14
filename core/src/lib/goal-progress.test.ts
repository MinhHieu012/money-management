import { describe, expect, it } from 'vitest';
import { computeGoalProgress } from './goal-progress';

const TODAY = '2026-10-13';

describe('computeGoalProgress', () => {
  it('spreads what is missing over the months left, both ends included', () => {
    expect(
      computeGoalProgress(12_000_000, 2_000_000, '2027-02-28', TODAY),
    ).toEqual({
      saved: 2_000_000,
      remaining: 10_000_000,
      percent: 16.7,
      status: 'active',
      monthsLeft: 5,
      monthlyAmount: 2_000_000,
    });
  });

  it('rounds the monthly amount up, so paying it every month is enough', () => {
    const progress = computeGoalProgress(1_000_000, 0, '2026-12-01', TODAY);
    expect(progress.monthsLeft).toBe(3);
    expect(progress.monthlyAmount).toBe(333_334);
  });

  it('asks for everything that is missing when the deadline is this month', () => {
    expect(
      computeGoalProgress(2_000_000, 1_500_000, '2026-10-31', TODAY),
    ).toMatchObject({ status: 'active', monthsLeft: 1, monthlyAmount: 500_000 });
  });

  it('is still active on the day of the deadline', () => {
    expect(computeGoalProgress(100, 0, TODAY, TODAY)).toMatchObject({
      status: 'active',
      monthsLeft: 1,
      monthlyAmount: 100,
    });
  });

  it('is overdue the day after, with no monthly amount', () => {
    expect(
      computeGoalProgress(2_000_000, 1_500_000, '2026-10-12', TODAY),
    ).toEqual({
      saved: 1_500_000,
      remaining: 500_000,
      percent: 75,
      status: 'overdue',
      monthsLeft: null,
      monthlyAmount: null,
    });
  });

  it('is completed once the target is reached, whatever the deadline', () => {
    expect(
      computeGoalProgress(5_000_000, 5_500_000, '2026-01-31', TODAY),
    ).toEqual({
      saved: 5_500_000,
      remaining: 0,
      percent: 110,
      status: 'completed',
      monthsLeft: null,
      monthlyAmount: null,
    });
    expect(
      computeGoalProgress(5_000_000, 5_000_000, '2027-01-31', TODAY).status,
    ).toBe('completed');
  });

  it('does not let rounding complete a goal early', () => {
    expect(
      computeGoalProgress(2_000_000, 1_999_999, '2026-10-31', TODAY),
    ).toMatchObject({ status: 'active', percent: 100, remaining: 1 });
  });

  it('starts from nothing saved', () => {
    expect(
      computeGoalProgress(3_000_000, 0, '2026-12-31', TODAY),
    ).toMatchObject({ saved: 0, percent: 0, remaining: 3_000_000 });
  });

  it('counts months across the end of a year', () => {
    expect(
      computeGoalProgress(1_000, 0, '2027-01-15', '2026-12-20').monthsLeft,
    ).toBe(2);
  });
});
