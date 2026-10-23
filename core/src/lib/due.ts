import { addDays, diffDays, lastDayOfMonth, monthOf } from './date.util';
import { t } from './i18n';
import { formatVnd } from './money.util';

export interface AppNotification {
  /** Stable id of this occurrence; dismissing it hides exactly this occurrence */
  key: string;
  type: 'DAILY_REMINDER' | 'RECURRING_PAYMENT' | 'FUND_PURCHASE' | 'BUDGET_ALERT';
  severity: 'info' | 'warning' | 'danger';
  title: string;
  message: string;
  /** Values a client can use to act on the notification, e.g. prefill a transaction */
  data: Record<string, string | number | null>;
}

export interface ReminderInput {
  id: number;
  type: string;
  title: string;
  time: string | null;
  amount: number | null;
  dayOfMonth: number | null;
  categoryId: number | null;
  /** FUND_PURCHASE only: the fund to buy and the account it is paid from */
  fundId?: number | null;
  accountId?: number | null;
}

export interface BudgetInput {
  id: number;
  month: string;
  category: { name: string } | null;
  amount: number;
  spent: number;
  status: 'ok' | 'warning' | 'exceeded';
  reachedThreshold: number | null;
}

/** A recurring payment starts showing this many days before it is due. */
export const UPCOMING_DAYS = 3;

export function reminderNotifications(
  reminders: ReminderInput[],
  now: {
    date: string;
    time: string;
    hasTransactionToday: boolean;
    /** The date of the latest buy of a fund, for FUND_PURCHASE reminders */
    lastBuyOf?: (fundId: number) => string | null;
  },
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const month = monthOf(now.date);

  for (const reminder of reminders) {
    if (reminder.type === 'DAILY') {
      if (
        !reminder.time ||
        now.time < reminder.time ||
        now.hasTransactionToday
      ) {
        continue;
      }
      notifications.push({
        key: `daily:${reminder.id}:${now.date}`,
        type: 'DAILY_REMINDER',
        severity: 'info',
        title: reminder.title,
        message: t('noTransactionToday'),
        data: { reminderId: reminder.id },
      });
      continue;
    }

    if (reminder.dayOfMonth === null || reminder.amount === null) continue;
    // ponytail: only the current month is checked, so a payment left unpaid stops
    // showing when the month rolls over. Track paid periods if that matters.
    const day = Math.min(reminder.dayOfMonth, lastDayOfMonth(month));
    const dueDate = `${month}-${String(day).padStart(2, '0')}`;
    const daysLeft = diffDays(now.date, dueDate);
    if (daysLeft > UPCOMING_DAYS) continue;
    const fundId = reminder.fundId ?? null;
    if (reminder.type === 'FUND_PURCHASE') {
      // A buy recorded once the reminder started showing is this month's buy.
      const lastBuy = fundId === null ? null : (now.lastBuyOf?.(fundId) ?? null);
      if (lastBuy !== null && lastBuy >= addDays(dueDate, -UPCOMING_DAYS)) {
        continue;
      }
    }

    const amount = formatVnd(reminder.amount);
    const message =
      daysLeft > 0
        ? t('paymentDueIn', { amount, days: daysLeft })
        : daysLeft === 0
          ? t('paymentDueToday', { amount })
          : t('paymentOverdue', { amount, days: -daysLeft });
    const severity =
      daysLeft < 0 ? 'danger' : daysLeft === 0 ? 'warning' : 'info';
    if (reminder.type === 'FUND_PURCHASE') {
      notifications.push({
        key: `fundbuy:${reminder.id}:${month}`,
        type: 'FUND_PURCHASE',
        severity,
        title: reminder.title,
        message,
        data: {
          reminderId: reminder.id,
          fundId,
          amount: reminder.amount,
          accountId: reminder.accountId ?? null,
          dueDate,
        },
      });
      continue;
    }
    notifications.push({
      key: `recurring:${reminder.id}:${month}`,
      type: 'RECURRING_PAYMENT',
      severity,
      title: reminder.title,
      message,
      data: {
        reminderId: reminder.id,
        amount: reminder.amount,
        categoryId: reminder.categoryId,
        dueDate,
      },
    });
  }
  return notifications;
}

export function budgetNotifications(budgets: BudgetInput[]): AppNotification[] {
  return budgets
    .filter((budget) => budget.reachedThreshold !== null)
    .map((budget) => {
      const name = budget.category?.name ?? t('budgetOverallName');
      const exceeded = budget.status === 'exceeded';
      return {
        // A higher threshold has a new key, so it shows again after a dismissal.
        key: `budget:${budget.id}:${exceeded ? 'exceeded' : budget.reachedThreshold}`,
        type: 'BUDGET_ALERT' as const,
        severity: exceeded ? ('danger' as const) : ('warning' as const),
        title: t('budgetAlertTitle', { name }),
        message: exceeded
          ? t('budgetExceeded', {
              name,
              amount: formatVnd(budget.spent - budget.amount),
            })
          : t('budgetReached', {
              name,
              percent: budget.reachedThreshold ?? 0,
            }),
        data: { budgetId: budget.id, month: budget.month },
      };
    });
}
