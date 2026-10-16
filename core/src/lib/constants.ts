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

/**
 * The icons a category can have, stored by name in its `icon`. Both apps map every
 * name to a drawing, so a name missing on either side fails their type check.
 * Anything else in `icon` is an emoji from before icons and is shown as it is.
 */
export const CATEGORY_ICON_NAMES = [
  'utensils',
  'coffee',
  'shopping-cart',
  'car',
  'fuel',
  'house',
  'lightbulb',
  'shopping-bag',
  'shirt',
  'pill',
  'heart-pulse',
  'gamepad-2',
  'clapperboard',
  'plane',
  'book-open',
  'graduation-cap',
  'piggy-bank',
  'trending-up',
  'briefcase',
  'gift',
  'banknote',
  'dog',
  'baby',
  'dumbbell',
  'smartphone',
  'receipt',
  'party-popper',
  'package',
] as const;
export type CategoryIconName = (typeof CATEGORY_ICON_NAMES)[number];

/** Upper bound for a single amount; keeps every sum far inside Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT = 999_999_999_999;
