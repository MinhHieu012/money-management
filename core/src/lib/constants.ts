export const TRANSACTION_TYPES = ['EXPENSE', 'INCOME'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const REMINDER_TYPES = ['DAILY', 'RECURRING_PAYMENT'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const ACCOUNT_TYPES = [
  'CASH',
  'BANK',
  'E_WALLET',
  'INVESTMENT',
  'SAVINGS',
  'OTHER',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Upper bound for a single amount; keeps every sum far inside Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT = 999_999_999_999;
