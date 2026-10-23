import { describe, expect, it } from 'vitest';
import { Workbook } from 'exceljs';
import { withLanguage } from './i18n';
import type { Backup } from './backup-format';
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup } from './backup-format';
import {
  columnOf,
  parseAmount,
  parseDate,
  parseTime,
  parseType,
  plain,
} from './excel-cells';

describe('Excel cells', () => {
  it('recognises headers in English and Vietnamese, whatever the case', () => {
    expect(columnOf('  payment   METHOD ')).toBe('paymentMethod');
    expect(columnOf('Số tiền')).toBe('amount');
    expect(columnOf('Danh mục')).toBe('category');
    expect(columnOf('ID')).toBeUndefined();
  });

  it('reads a transaction type and refuses anything else', () => {
    expect(parseType('expense')).toBe('EXPENSE');
    expect(parseType('Thu')).toBe('INCOME');
    expect(parseType('TRANSFER')).toBeNull();
  });

  it('keeps amounts exact and never rounds', () => {
    expect(parseAmount(50000)).toBe(50000);
    expect(parseAmount('15000000')).toBe(15000000);
    expect(parseAmount('15.000.000')).toBe(15000000);
    expect(parseAmount('15,000,000')).toBe(15000000);
    expect(parseAmount(999_999_999_999)).toBe(999_999_999_999);

    expect(parseAmount(50000.5)).toBeNull();
    expect(parseAmount('50000.5')).toBeNull();
    expect(parseAmount('1.5')).toBeNull();
    expect(parseAmount('1,000.000')).toBeNull();
    expect(parseAmount(0)).toBeNull();
    expect(parseAmount(-5)).toBeNull();
    expect(parseAmount(1_000_000_000_000)).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('reads dates as written, day first when slashed', () => {
    expect(parseDate('2026-10-10')).toEqual({ date: '2026-10-10', time: null });
    expect(parseDate('5/3/2026')).toEqual({ date: '2026-03-05', time: null });
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parseDate('31/04/2026')).toBeNull();
    expect(parseDate('10-10-2026')).toBeNull();
    // A bare number could be anything; it is not guessed to be a date.
    expect(parseDate(46305)).toBeNull();
  });

  it('reads times, absorbing the rounding of Excel day fractions', () => {
    expect(parseTime('9:05')).toBe('09:05');
    expect(parseTime('23:59:30')).toBe('23:59');
    expect(parseTime(0.5)).toBe('12:00');
    expect(parseTime(0)).toBe('00:00');
    expect(parseTime(new Date('1899-12-30T12:29:59.999Z'))).toBe('12:30');
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('noon')).toBeNull();
    expect(parseTime(1.5)).toBeNull();
  });

  // Runs in whatever timezone the machine is in: the day must not move.
  it('keeps the day and time of Excel date cells through a real workbook', async () => {
    const written = new Workbook();
    written.addWorksheet('Transactions').addRows([
      [new Date(Date.UTC(2026, 9, 10)), new Date(Date.UTC(1899, 11, 30, 0, 0))],
      [new Date(Date.UTC(2026, 11, 31, 23, 59)), null],
      [new Date(Date.UTC(2027, 0, 1, 0, 1)), null],
      [
        new Date(Date.UTC(2024, 1, 29)),
        new Date(Date.UTC(1899, 11, 30, 23, 59)),
      ],
    ]);
    const read = new Workbook();
    await read.xlsx.load(await written.xlsx.writeBuffer());
    const sheet = read.worksheets[0];
    const cell = (row: number, column: number) =>
      plain(sheet.getRow(row).getCell(column).value);

    expect(parseDate(cell(1, 1))).toEqual({ date: '2026-10-10', time: null });
    expect(parseTime(cell(1, 2))).toBe('00:00');
    expect(parseDate(cell(2, 1))).toEqual({
      date: '2026-12-31',
      time: '23:59',
    });
    expect(parseDate(cell(3, 1))).toEqual({
      date: '2027-01-01',
      time: '00:01',
    });
    expect(parseDate(cell(4, 1))).toEqual({ date: '2024-02-29', time: null });
    expect(parseTime(cell(4, 2))).toBe('23:59');
  });
});

describe('backup validation', () => {
  const at = '2026-10-11T04:00:00.000Z';
  const stamps = { createdAt: at, updatedAt: at };
  const valid = (): Backup => ({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: at,
    data: {
      settings: { currency: 'VND', budgetThresholds: [80, 100], openingBalance: 0 },
      categories: [
        {
          id: 1,
          name: 'Ăn uống',
          type: 'EXPENSE',
          icon: '🍜',
          color: '#F97316',
          archivedAt: null,
          ...stamps,
        },
        {
          id: 2,
          name: 'Lương',
          type: 'INCOME',
          icon: '💼',
          color: '#22C55E',
          archivedAt: null,
          ...stamps,
        },
      ],
      paymentMethods: [
        { id: 1, name: 'Tiền mặt', icon: '💵', archivedAt: null, ...stamps },
      ],
      transactions: [
        {
          id: 1,
          type: 'EXPENSE',
          amount: 50000,
          categoryId: 1,
          paymentMethodId: 1,
          accountId: null,
          date: '2026-10-10',
          time: '12:30',
          note: 'Ăn trưa',
          ...stamps,
        },
        {
          id: 2,
          type: 'INCOME',
          amount: 999_999_999_999,
          categoryId: 2,
          paymentMethodId: 1,
          accountId: null,
          date: '2026-10-01',
          time: null,
          note: null,
          ...stamps,
        },
      ],
      budgets: [
        {
          id: 1,
          month: '2026-10',
          categoryId: null,
          amount: 5_000_000,
          ...stamps,
        },
        {
          id: 2,
          month: '2026-10',
          categoryId: 1,
          amount: 2_000_000,
          ...stamps,
        },
      ],
      reminders: [
        {
          id: 1,
          type: 'DAILY',
          title: 'Nhập chi tiêu',
          time: '21:00',
          amount: null,
          dayOfMonth: null,
          categoryId: null,
          enabled: true,
          fundId: null,
          accountId: null,
          ...stamps,
        },
        {
          id: 2,
          type: 'RECURRING_PAYMENT',
          title: 'Tiền nhà',
          time: null,
          amount: 3_000_000,
          dayOfMonth: 5,
          categoryId: 1,
          enabled: true,
          fundId: null,
          accountId: null,
          ...stamps,
        },
      ],
      goals: [
        {
          id: 1,
          name: 'Du lịch',
          targetAmount: 10_000_000,
          deadline: '2027-03-31',
          accountId: null,
          ...stamps,
        },
      ],
      goalContributions: [
        {
          id: 1,
          goalId: 1,
          amount: 500_000,
          date: '2026-10-05',
          note: null,
          transferId: null,
          ...stamps,
        },
      ],
      accounts: [],
      transfers: [],
      funds: [],
      fundTrades: [],
      fundNavs: [],
      notificationDismissals: [{ key: 'budget:1:80', createdAt: at }],
    },
  });

  /** The reasons a backup changed by `change` is refused, in English. */
  const errorsOf = (change: (backup: Backup) => unknown): string[] => {
    const backup = valid();
    const changed = change(backup) ?? backup;
    return withLanguage(
      'en',
      () => parseBackup(JSON.stringify(changed)).errors ?? [],
    );
  };

  it('accepts a complete backup and returns it unchanged', () => {
    const result = parseBackup(JSON.stringify(valid()));
    expect(result.errors).toBeUndefined();
    expect(result).toEqual({ backup: valid() });
  });

  it('refuses text that is not JSON or not a backup of this app', () => {
    expect(
      withLanguage('en', () => parseBackup('{ "format": ').errors),
    ).toEqual(['The file is not valid JSON']);
    expect(errorsOf(() => [1, 2, 3])).toEqual([
      'The file is not a Moni Note backup',
    ]);
    expect(errorsOf((b) => ({ ...b, format: 'other-app' }))).toEqual([
      'The file is not a Moni Note backup',
    ]);
  });

  it('refuses a newer version instead of guessing at its shape', () => {
    expect(
      errorsOf((b) => ({ ...b, version: BACKUP_VERSION + 1 }))[0],
    ).toContain('The backup is version 7; this app supports up to version 6');
    expect(errorsOf((b) => ({ ...b, version: '1' }))).toEqual([
      'The backup structure is not valid: version',
    ]);
  });

  it('names a missing group of data', () => {
    expect(
      errorsOf((b) => {
        delete (b.data as Partial<Backup['data']>).budgets;
      }),
    ).toEqual(['The backup is missing the "budgets" data']);
  });

  it('refuses amounts that are not exact positive integers and dates that do not exist', () => {
    const errors = errorsOf((b) => {
      b.data.transactions[0].amount = 50000.5;
      b.data.transactions[1].amount = 1_000_000_000_000;
      b.data.transactions[1].date = '2026-02-30';
      b.data.budgets[0].amount = 0;
    });
    expect(errors).toEqual([
      'transactions[0]: field "amount" is not valid',
      'transactions[1]: field "amount" is not valid',
      'transactions[1]: field "date" is not valid',
      'budgets[0]: field "amount" is not valid',
    ]);
  });

  it('refuses a field it does not know rather than dropping it', () => {
    expect(
      errorsOf((b) => {
        Object.assign(b.data.transactions[0], { currency: 'USD' });
      }),
    ).toEqual(['transactions[0]: field "currency" is not supported']);
  });

  it('refuses repeated ids and repeated unique keys', () => {
    const errors = errorsOf((b) => {
      b.data.transactions[1].id = 1;
      b.data.categories.push({ ...b.data.categories[0], id: 3 });
      b.data.budgets.push({ ...b.data.budgets[0], id: 3 });
    });
    expect(errors).toEqual([
      'transactions: id 1 appears more than once',
      'categories: record "EXPENSE Ăn uống" appears more than once',
      'budgets: record "2026-10 overall" appears more than once',
    ]);
  });

  it('refuses references to records that are not in the file or of the wrong type', () => {
    const errors = errorsOf((b) => {
      b.data.transactions[0].categoryId = 99;
      b.data.transactions[0].paymentMethodId = 77;
      b.data.transactions[1].categoryId = 1;
      b.data.budgets[1].categoryId = 2;
      b.data.reminders[1].categoryId = 50;
      b.data.reminders[0].time = null;
    });
    expect(errors).toEqual([
      'transactions id 1: categoryId 99 does not exist in the backup',
      'transactions id 1: paymentMethodId 77 does not exist in the backup',
      'transactions id 2: the category and the transaction are of different types',
      'budgets id 2: the category must be an expense category',
      'reminders id 2: categoryId 50 does not exist in the backup',
      'reminders id 1: a field this reminder type needs is missing',
    ]);
  });

  it('caps a long list of errors and says how many are left', () => {
    const errors = errorsOf((b) => {
      b.data.transactions = Array.from({ length: 80 }, (_, i) => ({
        ...b.data.transactions[0],
        id: i + 1,
        amount: -1,
      }));
    });
    expect(errors).toHaveLength(51);
    expect(errors[50]).toBe('… and 30 more errors');
  });
});
