import { fundPosition } from './fund-ledger';
import type { LedgerTrade } from './fund-ledger';

interface Money {
  accounts: { id: number; openingBalance: number }[];
  transactions: {
    accountId: number | null;
    type: string;
    amount: number;
    deletedAt: string | null;
  }[];
  transfers: { fromAccountId: number; toAccountId: number; amount: number }[];
  funds?: { id: number; accountId: number }[];
  fundTrades?: (LedgerTrade & { fundId: number; via: string })[];
}

/**
 * Money a fund's investment account holds that came neither from a transaction
 * nor from a transfer: buys from before the app was used, and the gain (or loss)
 * each sale realized. Neither is income or an expense.
 */
export function fundBalanceEffects(data: Money): Map<number, number> {
  const effects = new Map<number, number>();
  for (const fund of data.funds ?? []) {
    const trades = (data.fundTrades ?? []).filter((x) => x.fundId === fund.id);
    const outside = trades
      .filter((x) => x.kind === 'BUY' && x.via === 'OUTSIDE')
      .reduce((sum, x) => sum + x.amount, 0);
    const effect = outside + fundPosition(trades).realized;
    effects.set(fund.accountId, (effects.get(fund.accountId) ?? 0) + effect);
  }
  return effects;
}

/**
 * What each account holds: what it opened with, plus the income and minus the
 * expenses recorded in it, plus the transfers that arrived and minus those that
 * left, plus what its funds added (`fundBalanceEffects`). Deleted transactions
 * do not count.
 */
export function accountBalances(data: Money): Map<number, number> {
  const balances = new Map(data.accounts.map((a) => [a.id, a.openingBalance]));
  const add = (accountId: number | null, amount: number) => {
    if (accountId === null || !balances.has(accountId)) return;
    balances.set(accountId, (balances.get(accountId) ?? 0) + amount);
  };
  for (const x of data.transactions) {
    if (x.deletedAt !== null) continue;
    add(x.accountId, x.type === 'INCOME' ? x.amount : -x.amount);
  }
  for (const x of data.transfers) {
    add(x.fromAccountId, -x.amount);
    add(x.toAccountId, x.amount);
  }
  for (const [accountId, amount] of fundBalanceEffects(data)) add(accountId, amount);
  return balances;
}

/**
 * The account a change pushed below zero, if any: one that is negative now and lower
 * than it was. An account that was already negative may still rise, or stay put.
 */
export function overdrawn(
  before: Money,
  after: Money,
): { id: number; balance: number } | undefined {
  const was = accountBalances(before);
  for (const [id, balance] of accountBalances(after)) {
    if (balance < 0 && balance < (was.get(id) ?? 0)) return { id, balance };
  }
  return undefined;
}
