export const TRANSACTION_TYPES = ['EXPENSE', 'INCOME'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const REMINDER_TYPES = ['DAILY', 'RECURRING_PAYMENT'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

/** Upper bound for a single amount; keeps every sum far inside Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT = 999_999_999_999;

/** The single local user. Replaced by the authenticated user once auth exists. */
export const DEFAULT_USER_ID = 1;
