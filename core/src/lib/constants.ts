export const TRANSACTION_TYPES = ['EXPENSE', 'INCOME'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const REMINDER_TYPES = [
  'DAILY',
  'RECURRING_PAYMENT',
  'FUND_PURCHASE',
] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const FUND_TRADE_KINDS = ['BUY', 'SELL'] as const;
export type FundTradeKind = (typeof FUND_TRADE_KINDS)[number];

/**
 * Where the money of a fund trade comes from or goes to: another account (through
 * a transfer the trade owns), the fund's own investment account, or, for a buy
 * from before the app was used, outside the app.
 */
export const FUND_TRADE_VIA = ['ACCOUNT', 'SELF', 'OUTSIDE'] as const;
export type FundTradeVia = (typeof FUND_TRADE_VIA)[number];

export const NAV_SOURCES = ['AUTO', 'MANUAL'] as const;
export type NavSource = (typeof NAV_SOURCES)[number];

/** Fund units carry up to this many decimals, a NAV up to two. */
export const UNIT_DECIMALS = 4;
export const NAV_DECIMALS = 2;
export const MIN_UNITS = 0.0001;
export const MAX_UNITS = 999_999_999;
export const MIN_NAV = 0.01;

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
