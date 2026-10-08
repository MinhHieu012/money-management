import {
  addDays,
  addMonths,
  diffDays,
  eachDay,
  eachMonth,
  lastDayOfMonth,
  monthRange,
  previousPeriod,
} from './date.util';
import { percentOf, toNumber } from './money.util';
import { normalizeText } from './text.util';

describe('date.util', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('counts whole days between dates', () => {
    expect(diffDays('2026-10-08', '2026-10-10')).toBe(2);
    expect(diffDays('2026-10-10', '2026-10-08')).toBe(-2);
  });

  it('handles month arithmetic and month lengths', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(lastDayOfMonth('2026-02')).toBe(28);
    expect(lastDayOfMonth('2024-02')).toBe(29);
    expect(monthRange('2026-10')).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
  });

  it('enumerates days and months inclusively', () => {
    expect(eachDay('2026-02-27', '2026-03-01')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
    ]);
    expect(eachMonth('2025-12-15', '2026-02-01')).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('compares whole months with the preceding whole months', () => {
    expect(previousPeriod('2026-10-01', '2026-10-31')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
    });
    expect(previousPeriod('2026-01-01', '2026-03-31')).toEqual({
      from: '2025-10-01',
      to: '2025-12-31',
    });
  });

  it('compares any other range with the same number of days before it', () => {
    expect(previousPeriod('2026-10-02', '2026-10-08')).toEqual({
      from: '2026-09-25',
      to: '2026-10-01',
    });
  });
});

describe('money.util', () => {
  it('converts database amounts to safe integers', () => {
    expect(toNumber(1_500_000n)).toBe(1_500_000);
    expect(toNumber(null)).toBe(0);
    expect(() => toNumber(2n ** 60n)).toThrow(RangeError);
  });

  it('rounds percentages to one decimal and tolerates a zero total', () => {
    expect(percentOf(3_500_000, 8_500_000)).toBe(41.2);
    expect(percentOf(1, 0)).toBe(0);
  });
});

describe('normalizeText', () => {
  it('strips Vietnamese diacritics and case', () => {
    expect(normalizeText('  Ăn trưa với Đồng nghiệp ')).toBe(
      'an trua voi dong nghiep',
    );
    expect(normalizeText(null)).toBe('');
  });
});
