import {
  ACCOUNT_TYPES,
  FUND_TRADE_KINDS,
  FUND_TRADE_VIA,
  MAX_AMOUNT,
  MAX_UNITS,
  MIN_NAV,
  MIN_UNITS,
  NAV_DECIMALS,
  NAV_SOURCES,
  REMINDER_TYPES,
  TRANSACTION_TYPES,
  UNIT_DECIMALS,
} from './constants';
import type {
  AccountType,
  FundTradeKind,
  FundTradeVia,
  NavSource,
  ReminderType,
  TransactionType,
} from './constants';
import { isRealDate, MONTH_RE, TIME_RE } from './date.util';
import { fundPosition } from './fund-ledger';
import { t } from './i18n';
import { isDecimal } from './money.util';

// The JSON backup: its shape and the checks a file must pass before anything is written.
// Nothing here touches the database.
//
// Versioning: `version` is bumped whenever the shape changes. A file from a newer
// version is refused. An older file is upgraded here, before validation, so the rest
// of the code only ever sees the current shape.
// - 1 -> 2: `settings.openingBalance` was added; a version 1 file has none, which is 0.
// - 2 -> 3: `goals` and `goalContributions` were added; an older file has none of either.
// - 3 -> 4: `accounts` and `transfers` were added, with `accountId` on transactions and
//   goals and `transferId` on goal contributions; an older file has no account, so none
//   of its records points at one.
// - 4 -> 5: `categoryId` was added on accounts; an older file links no account to a category.
// - 5 -> 6: `funds`, `fundTrades` and `fundNavs` were added, with `fundId` and
//   `accountId` on reminders; an older file has no fund, so no reminder names one.

export const BACKUP_FORMAT = 'money-management-backup';
export const BACKUP_VERSION = 6;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_BACKUP_RECORDS = 200_000;
const MAX_ERRORS = 50;

interface Timestamps {
  createdAt: string;
  updatedAt: string;
}

export interface BackupCategory extends Timestamps {
  id: number;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  archivedAt: string | null;
}

export interface BackupPaymentMethod extends Timestamps {
  id: number;
  name: string;
  icon: string;
  archivedAt: string | null;
}

export interface BackupTransaction extends Timestamps {
  id: number;
  type: TransactionType;
  /** Integer VND */
  amount: number;
  categoryId: number;
  paymentMethodId: number;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  /** Local time, HH:mm */
  time: string | null;
  note: string | null;
  /** null only while no account exists */
  accountId: number | null;
}

export interface BackupBudget extends Timestamps {
  id: number;
  /** YYYY-MM */
  month: string;
  /** null for the overall monthly budget */
  categoryId: number | null;
  amount: number;
}

export interface BackupReminder extends Timestamps {
  id: number;
  type: ReminderType;
  title: string;
  time: string | null;
  amount: number | null;
  dayOfMonth: number | null;
  categoryId: number | null;
  enabled: boolean;
  /** The fund a FUND_PURCHASE reminder buys; null for the other types */
  fundId: number | null;
  /** The account a FUND_PURCHASE reminder pays from by default */
  accountId: number | null;
}

export interface BackupGoal extends Timestamps {
  id: number;
  name: string;
  /** Integer VND */
  targetAmount: number;
  /** Local calendar date, YYYY-MM-DD */
  deadline: string;
  /** The account that keeps the money of the goal; null for a goal from before accounts */
  accountId: number | null;
}

export interface BackupGoalContribution extends Timestamps {
  id: number;
  goalId: number;
  /** Integer VND */
  amount: number;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  note: string | null;
  /** The transfer that moved the money; null when none was moved */
  transferId: number | null;
}

export interface BackupAccount extends Timestamps {
  id: number;
  name: string;
  type: AccountType;
  /** Integer VND, from zero up */
  openingBalance: number;
  isDefault: boolean;
  /** The expense category whose budget counts the money put into this savings or investment account */
  categoryId: number | null;
}

export interface BackupTransfer extends Timestamps {
  id: number;
  fromAccountId: number;
  toAccountId: number;
  /** Integer VND */
  amount: number;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  note: string | null;
}

export interface BackupFund extends Timestamps {
  id: number;
  /** Upper case, as the fund manager writes it (e.g. VESAF) */
  code: string;
  name: string;
  /** The INVESTMENT account that holds the fund */
  accountId: number;
}

export interface BackupFundTrade extends Timestamps {
  id: number;
  fundId: number;
  kind: FundTradeKind;
  /** Local calendar date the order matched, YYYY-MM-DD */
  date: string;
  /** Up to four decimals */
  units: number;
  /** Integer VND: paid, fee included, for a buy; received, after the fee, for a sell */
  amount: number;
  /** Integer VND */
  fee: number;
  via: FundTradeVia;
  /** The transfer the trade owns; set exactly when `via` is ACCOUNT */
  transferId: number | null;
  note: string | null;
}

export interface BackupFundNav extends Timestamps {
  id: number;
  fundId: number;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  /** VND per unit, up to two decimals */
  nav: number;
  source: NavSource;
}

export interface BackupDismissal {
  key: string;
  createdAt: string;
}

export interface BackupData {
  settings: {
    currency: string;
    budgetThresholds: number[];
    /** Integer VND */
    openingBalance: number;
  };
  categories: BackupCategory[];
  paymentMethods: BackupPaymentMethod[];
  transactions: BackupTransaction[];
  budgets: BackupBudget[];
  reminders: BackupReminder[];
  goals: BackupGoal[];
  goalContributions: BackupGoalContribution[];
  accounts: BackupAccount[];
  transfers: BackupTransfer[];
  funds: BackupFund[];
  fundTrades: BackupFundTrade[];
  fundNavs: BackupFundNav[];
  notificationDismissals: BackupDismissal[];
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** ISO 8601, UTC */
  exportedAt: string;
  data: BackupData;
}

type Check = (value: unknown) => boolean;

const int =
  (min: number, max: number): Check =>
  (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const text =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'string' && v.length >= min && v.length <= max;
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const oneOf =
  (values: readonly string[]): Check =>
  (v) =>
    typeof v === 'string' && values.includes(v);
const matches =
  (re: RegExp): Check =>
  (v) =>
    typeof v === 'string' && re.test(v);

const id = int(1, 2_147_483_647);
const amount = int(1, MAX_AMOUNT);
const units: Check = (v) => isDecimal(v, UNIT_DECIMALS, MIN_UNITS, MAX_UNITS);
const nav: Check = (v) => isDecimal(v, NAV_DECIMALS, MIN_NAV, MAX_AMOUNT);
const time = matches(TIME_RE);
const date: Check = (v) => typeof v === 'string' && isRealDate(v);
const timestamp: Check = (v) =>
  matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/)(
    v,
  ) && !Number.isNaN(Date.parse(v as string));
const timestamps = { createdAt: timestamp, updatedAt: timestamp };

const ENTITIES = [
  'categories',
  'paymentMethods',
  'transactions',
  'budgets',
  'reminders',
  'goals',
  'goalContributions',
  'accounts',
  'transfers',
  'funds',
  'fundTrades',
  'fundNavs',
  'notificationDismissals',
] as const;
type Entity = (typeof ENTITIES)[number];

const FIELDS: Record<Entity, Record<string, Check>> = {
  categories: {
    id,
    name: text(1, 50),
    type: oneOf(TRANSACTION_TYPES),
    icon: text(1, 16),
    color: matches(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i),
    archivedAt: nullable(timestamp),
    ...timestamps,
  },
  paymentMethods: {
    id,
    name: text(1, 50),
    icon: text(1, 16),
    archivedAt: nullable(timestamp),
    ...timestamps,
  },
  transactions: {
    id,
    type: oneOf(TRANSACTION_TYPES),
    amount,
    categoryId: id,
    paymentMethodId: id,
    date,
    time: nullable(time),
    note: nullable(text(1, 255)),
    accountId: nullable(id),
    ...timestamps,
  },
  budgets: {
    id,
    month: matches(MONTH_RE),
    categoryId: nullable(id),
    amount,
    ...timestamps,
  },
  reminders: {
    id,
    type: oneOf(REMINDER_TYPES),
    title: text(1, 100),
    time: nullable(time),
    amount: nullable(amount),
    dayOfMonth: nullable(int(1, 31)),
    categoryId: nullable(id),
    enabled: (v) => typeof v === 'boolean',
    fundId: nullable(id),
    accountId: nullable(id),
    ...timestamps,
  },
  goals: {
    id,
    name: text(1, 50),
    targetAmount: amount,
    deadline: date,
    accountId: nullable(id),
    ...timestamps,
  },
  goalContributions: {
    id,
    goalId: id,
    amount,
    date,
    note: nullable(text(1, 255)),
    transferId: nullable(id),
    ...timestamps,
  },
  accounts: {
    id,
    name: text(1, 50),
    type: oneOf(ACCOUNT_TYPES),
    openingBalance: int(0, MAX_AMOUNT),
    isDefault: (v) => typeof v === 'boolean',
    categoryId: nullable(id),
    ...timestamps,
  },
  transfers: {
    id,
    fromAccountId: id,
    toAccountId: id,
    amount,
    date,
    note: nullable(text(1, 255)),
    ...timestamps,
  },
  funds: {
    id,
    code: matches(/^[A-Z0-9]{1,20}$/),
    name: text(1, 50),
    accountId: id,
    ...timestamps,
  },
  fundTrades: {
    id,
    fundId: id,
    kind: oneOf(FUND_TRADE_KINDS),
    date,
    units,
    amount: int(0, MAX_AMOUNT),
    fee: int(0, MAX_AMOUNT),
    via: oneOf(FUND_TRADE_VIA),
    transferId: nullable(id),
    note: nullable(text(1, 255)),
    ...timestamps,
  },
  fundNavs: {
    id,
    fundId: id,
    date,
    nav,
    source: oneOf(NAV_SOURCES),
    ...timestamps,
  },
  notificationDismissals: { key: text(1, 200), createdAt: timestamp },
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The values that appear more than once. */
function repeated<T>(values: T[]): T[] {
  const seen = new Set<T>();
  const again = new Set<T>();
  for (const value of values) (seen.has(value) ? again : seen).add(value);
  return [...again];
}

/**
 * Reads the text of a backup file. Returns the backup when every check passes,
 * otherwise the reasons it was refused, in the language of the request.
 */
export function parseBackup(
  content: string,
): { backup: Backup; errors?: undefined } | { errors: string[] } {
  let root: unknown;
  try {
    root = JSON.parse(content);
  } catch {
    return { errors: [t('backupInvalidJson')] };
  }
  if (!isObject(root) || root.format !== BACKUP_FORMAT) {
    return { errors: [t('backupWrongFormat')] };
  }
  if (!int(1, Number.MAX_SAFE_INTEGER)(root.version)) {
    return { errors: [t('backupInvalidStructure', { field: 'version' })] };
  }
  if ((root.version as number) > BACKUP_VERSION) {
    return {
      errors: [
        t('backupVersionUnsupported', {
          version: root.version as number,
          supported: BACKUP_VERSION,
        }),
      ],
    };
  }
  if (!timestamp(root.exportedAt)) {
    return { errors: [t('backupInvalidStructure', { field: 'exportedAt' })] };
  }
  const data = root.data;
  if (!isObject(data)) {
    return { errors: [t('backupInvalidStructure', { field: 'data' })] };
  }

  const errors: string[] = [];
  let total = 0;
  const fail = (message: string) => {
    total += 1;
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  for (const key of Object.keys(data)) {
    if (key !== 'settings' && !ENTITIES.includes(key as Entity)) {
      fail(t('backupUnknownEntity', { entity: key }));
    }
  }

  if ((root.version as number) < 3) {
    data.goals ??= [];
    data.goalContributions ??= [];
  }
  if ((root.version as number) < 4) {
    data.accounts ??= [];
    data.transfers ??= [];
    const without = (entity: Entity, field: string) => {
      const list = data[entity];
      if (!Array.isArray(list)) return;
      for (const record of list) if (isObject(record)) record[field] ??= null;
    };
    without('transactions', 'accountId');
    without('goals', 'accountId');
    without('goalContributions', 'transferId');
  }
  if ((root.version as number) < 5 && Array.isArray(data.accounts)) {
    for (const account of data.accounts) {
      if (isObject(account)) account.categoryId ??= null;
    }
  }
  if ((root.version as number) < 6) {
    data.funds ??= [];
    data.fundTrades ??= [];
    data.fundNavs ??= [];
    if (Array.isArray(data.reminders)) {
      for (const reminder of data.reminders) {
        if (!isObject(reminder)) continue;
        reminder.fundId ??= null;
        reminder.accountId ??= null;
      }
    }
  }

  const settings = data.settings;
  if (root.version === 1 && isObject(settings)) settings.openingBalance ??= 0;
  if (
    !isObject(settings) ||
    !text(1, 10)(settings.currency) ||
    !Array.isArray(settings.budgetThresholds) ||
    settings.budgetThresholds.length < 1 ||
    settings.budgetThresholds.length > 6 ||
    !settings.budgetThresholds.every(int(1, 100)) ||
    repeated(settings.budgetThresholds).length > 0 ||
    !int(0, MAX_AMOUNT)(settings.openingBalance) ||
    Object.keys(settings).length !== 3
  ) {
    fail(t('backupInvalidStructure', { field: 'settings' }));
  }

  let records = 0;
  for (const entity of ENTITIES) {
    const list = data[entity];
    if (!Array.isArray(list)) {
      fail(t('backupMissingEntity', { entity }));
      continue;
    }
    records += list.length;
    const fields = FIELDS[entity];
    list.forEach((record: unknown, index) => {
      if (!isObject(record)) {
        fail(t('backupInvalidRecord', { entity, index }));
        return;
      }
      for (const [field, check] of Object.entries(fields)) {
        if (!check(record[field])) {
          fail(t('backupInvalidField', { entity, index, field }));
        }
      }
      for (const field of Object.keys(record)) {
        if (!(field in fields)) {
          fail(t('backupUnknownField', { entity, index, field }));
        }
      }
    });
  }
  if (records > MAX_BACKUP_RECORDS) {
    fail(t('backupTooManyRecords', { max: MAX_BACKUP_RECORDS }));
  }

  // The relations are only worth checking once every record has the right shape.
  if (total === 0) checkRelations(data as unknown as BackupData, fail);

  if (total > errors.length) {
    errors.push(t('backupMoreErrors', { count: total - errors.length }));
  }
  return total > 0 ? { errors } : { backup: root as unknown as Backup };
}

function checkRelations(data: BackupData, fail: (message: string) => void) {
  for (const entity of ENTITIES) {
    if (entity === 'notificationDismissals') continue;
    for (const duplicate of repeated(data[entity].map((r) => r.id))) {
      fail(t('backupDuplicateId', { entity, id: duplicate }));
    }
  }

  // The same rules the database enforces with unique keys.
  const keys: [Entity, string[]][] = [
    ['categories', data.categories.map((c) => `${c.type} ${c.name}`)],
    ['paymentMethods', data.paymentMethods.map((m) => m.name)],
    [
      'budgets',
      data.budgets.map((b) => `${b.month} ${b.categoryId ?? 'overall'}`),
    ],
    ['goals', data.goals.map((g) => g.name)],
    ['accounts', data.accounts.map((a) => a.name)],
    ['funds', data.funds.map((f) => f.code)],
    ['fundNavs', data.fundNavs.map((n) => `${n.fundId} ${n.date}`)],
    [
      'reminders',
      data.reminders.flatMap((r) =>
        r.fundId === null ? [] : [`fund ${r.fundId}`],
      ),
    ],
    ['notificationDismissals', data.notificationDismissals.map((d) => d.key)],
  ];
  for (const [entity, values] of keys) {
    for (const key of repeated(values)) {
      fail(t('backupDuplicateKey', { entity, key }));
    }
  }

  const categories = new Map(data.categories.map((c) => [c.id, c]));
  const methods = new Set(data.paymentMethods.map((m) => m.id));
  const missing = (
    entity: Entity,
    record: { id: number },
    field: string,
    value: number,
  ) =>
    fail(t('backupBrokenReference', { entity, id: record.id, field, value }));

  for (const transaction of data.transactions) {
    const category = categories.get(transaction.categoryId);
    if (!category) {
      missing(
        'transactions',
        transaction,
        'categoryId',
        transaction.categoryId,
      );
    } else if (category.type !== transaction.type) {
      fail(t('backupTypeMismatch', { id: transaction.id }));
    }
    if (!methods.has(transaction.paymentMethodId)) {
      missing(
        'transactions',
        transaction,
        'paymentMethodId',
        transaction.paymentMethodId,
      );
    }
  }

  // Budgets, recurring payments and an account's budget category are about spending, as in the rest of the API.
  for (const entity of ['budgets', 'reminders', 'accounts'] as const) {
    for (const record of data[entity]) {
      if (record.categoryId === null) continue;
      const category = categories.get(record.categoryId);
      if (!category) {
        missing(entity, record, 'categoryId', record.categoryId);
      } else if (category.type !== 'EXPENSE') {
        fail(t('backupExpenseCategoryOnly', { entity, id: record.id }));
      }
    }
  }

  // With accounts, exactly one is the default and every transaction belongs to one; without, none does.
  const accounts = new Set(data.accounts.map((a) => a.id));
  if (
    accounts.size > 0 &&
    data.accounts.filter((a) => a.isDefault).length !== 1
  ) {
    fail(t('backupDefaultAccount'));
  }
  for (const transaction of data.transactions) {
    if (transaction.accountId === null) {
      if (accounts.size > 0) {
        fail(t('backupAccountRequired', { id: transaction.id }));
      }
    } else if (!accounts.has(transaction.accountId)) {
      missing('transactions', transaction, 'accountId', transaction.accountId);
    }
  }
  for (const transfer of data.transfers) {
    for (const field of ['fromAccountId', 'toAccountId'] as const) {
      if (!accounts.has(transfer[field])) {
        missing('transfers', transfer, field, transfer[field]);
      }
    }
    if (transfer.fromAccountId === transfer.toAccountId) {
      fail(t('backupTransferSameAccount', { id: transfer.id }));
    }
  }
  for (const goal of data.goals) {
    if (goal.accountId !== null && !accounts.has(goal.accountId)) {
      missing('goals', goal, 'accountId', goal.accountId);
    }
  }
  // A transfer belongs to at most one contribution or fund trade.
  const transfers = new Set(data.transfers.map((x) => x.id));
  const owned: number[] = data.fundTrades.flatMap((trade) =>
    trade.transferId === null ? [] : [trade.transferId],
  );
  for (const contribution of data.goalContributions) {
    if (contribution.transferId === null) continue;
    owned.push(contribution.transferId);
    if (!transfers.has(contribution.transferId)) {
      missing(
        'goalContributions',
        contribution,
        'transferId',
        contribution.transferId,
      );
    }
  }
  for (const transferId of repeated(owned)) {
    fail(
      t('backupDuplicateKey', {
        entity: 'goalContributions',
        key: `transfer ${transferId}`,
      }),
    );
  }

  const goals = new Set(data.goals.map((g) => g.id));
  for (const contribution of data.goalContributions) {
    if (!goals.has(contribution.goalId)) {
      missing(
        'goalContributions',
        contribution,
        'goalId',
        contribution.goalId,
      );
    }
  }

  const funds = new Map(data.funds.map((f) => [f.id, f]));
  for (const reminder of data.reminders) {
    const monthly = reminder.amount !== null && reminder.dayOfMonth !== null;
    const complete =
      reminder.type === 'DAILY'
        ? reminder.time !== null
        : reminder.type === 'FUND_PURCHASE'
          ? monthly && reminder.fundId !== null && reminder.categoryId === null
          : monthly;
    const fundFields =
      reminder.type === 'FUND_PURCHASE' ||
      (reminder.fundId === null && reminder.accountId === null);
    if (!complete || !fundFields) {
      fail(t('backupReminderFields', { id: reminder.id }));
    }
    if (reminder.fundId !== null && !funds.has(reminder.fundId)) {
      missing('reminders', reminder, 'fundId', reminder.fundId);
    }
    if (reminder.accountId !== null && !accounts.has(reminder.accountId)) {
      missing('reminders', reminder, 'accountId', reminder.accountId);
    }
  }

  checkFunds(data, funds, fail, missing);
}

/** Funds sit in an investment account, and their trades own the transfers they say. */
function checkFunds(
  data: BackupData,
  funds: Map<number, BackupFund>,
  fail: (message: string) => void,
  missing: (
    entity: Entity,
    record: { id: number },
    field: string,
    value: number,
  ) => void,
) {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  for (const fund of data.funds) {
    const account = accounts.get(fund.accountId);
    if (!account) missing('funds', fund, 'accountId', fund.accountId);
    else if (account.type !== 'INVESTMENT') {
      fail(t('backupFundAccount', { id: fund.id }));
    }
  }

  const transfers = new Map(data.transfers.map((x) => [x.id, x]));
  for (const trade of data.fundTrades) {
    const fund = funds.get(trade.fundId);
    if (!fund) {
      missing('fundTrades', trade, 'fundId', trade.fundId);
      continue;
    }
    const transfer =
      trade.transferId === null ? undefined : transfers.get(trade.transferId);
    if (trade.transferId !== null && !transfer) {
      missing('fundTrades', trade, 'transferId', trade.transferId);
      continue;
    }
    const investmentEnd =
      transfer &&
      (trade.kind === 'BUY' ? transfer.toAccountId : transfer.fromAccountId);
    const consistent =
      (trade.via === 'ACCOUNT') === (transfer !== undefined) &&
      (trade.via !== 'OUTSIDE' || trade.kind === 'BUY') &&
      (trade.kind !== 'BUY' ||
        (trade.amount > 0 && trade.fee <= trade.amount)) &&
      (transfer === undefined ||
        (investmentEnd === fund.accountId &&
          transfer.amount === trade.amount));
    if (!consistent) fail(t('backupFundTrade', { id: trade.id }));
  }

  for (const nav of data.fundNavs) {
    if (!funds.has(nav.fundId)) missing('fundNavs', nav, 'fundId', nav.fundId);
  }

  for (const fund of data.funds) {
    const trades = data.fundTrades.filter((x) => x.fundId === fund.id);
    const { negativeOn } = fundPosition(trades);
    if (negativeOn !== null) {
      fail(t('backupFundUnits', { id: fund.id, date: negativeOn }));
    }
  }
}
