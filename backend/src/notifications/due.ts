import { diffDays, lastDayOfMonth, monthOf } from '../common/date.util';
import { formatVnd } from '../common/money.util';

export interface AppNotification {
  /** Stable id of this occurrence; dismissing it hides exactly this occurrence */
  key: string;
  type: 'DAILY_REMINDER' | 'RECURRING_PAYMENT' | 'BUDGET_ALERT';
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
  now: { date: string; time: string; hasTransactionToday: boolean },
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
        message: 'Hôm nay bạn chưa ghi giao dịch nào.',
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

    const when =
      daysLeft > 0
        ? `đến hạn sau ${daysLeft} ngày`
        : daysLeft === 0
          ? 'đến hạn hôm nay'
          : `đã quá hạn ${-daysLeft} ngày`;
    notifications.push({
      key: `recurring:${reminder.id}:${month}`,
      type: 'RECURRING_PAYMENT',
      severity: daysLeft < 0 ? 'danger' : daysLeft === 0 ? 'warning' : 'info',
      title: reminder.title,
      message: `${formatVnd(reminder.amount)} ${when}.`,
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
      const name = budget.category?.name ?? 'tổng tháng';
      const exceeded = budget.status === 'exceeded';
      return {
        // A higher threshold has a new key, so it shows again after a dismissal.
        key: `budget:${budget.id}:${exceeded ? 'exceeded' : budget.reachedThreshold}`,
        type: 'BUDGET_ALERT' as const,
        severity: exceeded ? ('danger' as const) : ('warning' as const),
        title: `Ngân sách ${name}`,
        message: exceeded
          ? `Bạn đã vượt ngân sách ${name} ${formatVnd(budget.spent - budget.amount)}.`
          : `Bạn đã sử dụng ${budget.reachedThreshold}% ngân sách ${name}.`,
        data: { budgetId: budget.id, month: budget.month },
      };
    });
}
