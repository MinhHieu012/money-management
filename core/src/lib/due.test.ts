import { describe, expect, it } from 'vitest';
import { parseLanguage, withLanguage } from './i18n';
import {
  BudgetInput,
  ReminderInput,
  budgetNotifications,
  reminderNotifications,
} from './due';

const daily: ReminderInput = {
  id: 1,
  type: 'DAILY',
  title: 'Nhắc bạn nhập chi tiêu hôm nay',
  time: '21:00',
  amount: null,
  dayOfMonth: null,
  categoryId: null,
};

const internet: ReminderInput = {
  id: 2,
  type: 'RECURRING_PAYMENT',
  title: 'Internet',
  time: null,
  amount: 500_000,
  dayOfMonth: 10,
  categoryId: 3,
};

const at = (date: string, time = '12:00', hasTransactionToday = false) => ({
  date,
  time,
  hasTransactionToday,
});

describe('reminderNotifications', () => {
  it('raises the daily reminder only after its time and without transactions today', () => {
    expect(reminderNotifications([daily], at('2026-10-08', '20:59'))).toEqual(
      [],
    );
    expect(
      reminderNotifications([daily], at('2026-10-08', '21:00', true)),
    ).toEqual([]);
    expect(
      reminderNotifications([daily], at('2026-10-08', '21:00')),
    ).toMatchObject([{ key: 'daily:1:2026-10-08', type: 'DAILY_REMINDER' }]);
  });

  it('shows a recurring payment from three days before it is due', () => {
    expect(reminderNotifications([internet], at('2026-10-06'))).toEqual([]);
    expect(reminderNotifications([internet], at('2026-10-07'))).toMatchObject([
      {
        key: 'recurring:2:2026-10',
        severity: 'info',
        message: '500.000đ đến hạn sau 3 ngày.',
        data: { amount: 500_000, categoryId: 3, dueDate: '2026-10-10' },
      },
    ]);
  });

  it('escalates a recurring payment on and after the due date', () => {
    expect(
      reminderNotifications([internet], at('2026-10-10'))[0],
    ).toMatchObject({
      severity: 'warning',
      message: '500.000đ đến hạn hôm nay.',
    });
    expect(
      reminderNotifications([internet], at('2026-10-12'))[0],
    ).toMatchObject({
      severity: 'danger',
      message: '500.000đ đã quá hạn 2 ngày.',
    });
  });

  it('uses the last day of a month that is shorter than the due day', () => {
    const rent = { ...internet, dayOfMonth: 31 };
    expect(reminderNotifications([rent], at('2026-02-28'))[0]).toMatchObject({
      data: { dueDate: '2026-02-28' },
      severity: 'warning',
    });
  });

  it('raises a fund buy until a buy is recorded once it started showing', () => {
    const vesaf: ReminderInput = {
      id: 4,
      type: 'FUND_PURCHASE',
      title: 'Mua VESAF',
      time: null,
      amount: 2_000_000,
      dayOfMonth: 5,
      categoryId: null,
      fundId: 7,
      accountId: 3,
    };
    const on = (date: string, lastBuy: string | null) => ({
      ...at(date),
      lastBuyOf: (fundId: number) => (fundId === 7 ? lastBuy : null),
    });
    expect(reminderNotifications([vesaf], on('2026-10-03', null))).toEqual([
      {
        key: 'fundbuy:4:2026-10',
        type: 'FUND_PURCHASE',
        severity: 'info',
        title: 'Mua VESAF',
        message: '2.000.000đ đến hạn sau 2 ngày.',
        data: {
          reminderId: 4,
          fundId: 7,
          amount: 2_000_000,
          accountId: 3,
          dueDate: '2026-10-05',
        },
      },
    ]);
    expect(reminderNotifications([vesaf], on('2026-10-01', null))).toEqual([]);
    expect(
      reminderNotifications([vesaf], on('2026-10-06', '2026-10-01')),
    ).toHaveLength(1);
    expect(
      reminderNotifications([vesaf], on('2026-10-06', '2026-10-02')),
    ).toEqual([]);
  });
});

describe('budgetNotifications', () => {
  const budget: BudgetInput = {
    id: 7,
    month: '2026-10',
    category: { name: 'Ăn uống' },
    amount: 2_000_000,
    spent: 1_800_000,
    status: 'warning',
    reachedThreshold: 90,
  };

  it('is silent until a threshold is reached', () => {
    expect(
      budgetNotifications([
        { ...budget, status: 'ok', reachedThreshold: null },
      ]),
    ).toEqual([]);
  });

  it('reports the reached threshold', () => {
    expect(budgetNotifications([budget])).toMatchObject([
      {
        key: 'budget:7:90',
        severity: 'warning',
        message: 'Bạn đã sử dụng 90% ngân sách Ăn uống.',
      },
    ]);
  });

  it('reports the overspend for an exceeded overall budget', () => {
    const overall: BudgetInput = {
      ...budget,
      category: null,
      spent: 2_100_000,
      status: 'exceeded',
      reachedThreshold: 100,
    };
    expect(budgetNotifications([overall])).toMatchObject([
      {
        key: 'budget:7:exceeded',
        severity: 'danger',
        message: 'Bạn đã vượt ngân sách tổng tháng 100.000đ.',
      },
    ]);
  });

  it('writes the messages in the language of the request', () => {
    expect(parseLanguage('en-US,en;q=0.9,vi;q=0.8')).toBe('en');
    expect(parseLanguage('vi-VN')).toBe('vi');
    expect(parseLanguage('ja-JP')).toBe('vi');
    expect(parseLanguage(undefined)).toBe('vi');

    withLanguage('en', () => {
      expect(
        reminderNotifications([internet], at('2026-10-09'))[0].message,
      ).toBe('500,000đ due in 1 day.');
      expect(
        reminderNotifications([internet], at('2026-10-12'))[0].message,
      ).toBe('500,000đ overdue by 2 days.');
      expect(
        budgetNotifications([{ ...budget, category: null }])[0],
      ).toMatchObject({
        title: 'Budget: monthly total',
        message: 'You have used 90% of the monthly total budget.',
      });
    });
  });
});
