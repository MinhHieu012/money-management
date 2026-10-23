import { listFunds } from './funds'
import { listGoals } from './goals'
import { balance } from './handlers'
import { accountBalances } from './lib/account-balance'
import type { AccountType } from './lib/constants'
import { ACCOUNT_TYPES } from './lib/constants'
import { percentOf } from './lib/money.util'
import type { Data } from './store'

/** What the goals have saved against what they aim for, together. */
function goalTotals(goals: { status: string; saved: number; targetAmount: number }[]) {
  const saved = goals.reduce((sum, goal) => sum + goal.saved, 0)
  const target = goals.reduce((sum, goal) => sum + goal.targetAmount, 0)
  return { count: goals.length, completed: goals.filter((goal) => goal.status === 'completed').length, saved, target, percent: percentOf(saved, target) }
}

/**
 * Where the money is: the total assets split by account type, an investment account at what its
 * funds are worth (its balance plus their unrealized gain); then the funds' gains and the money
 * set aside for goals, which already sits in the accounts. Without accounts, one part with no type.
 */
export function assetMix(data: Data, query: unknown) {
  const goals = listGoals(data, query)
  const { totals } = listFunds(data)
  const total = totals.totalAssets
  const amounts = new Map<AccountType | null, number>()
  if (data.accounts.length === 0) amounts.set(null, balance(data).balance)
  const balances = accountBalances(data)
  for (const account of data.accounts) amounts.set(account.type, (amounts.get(account.type) ?? 0) + (balances.get(account.id) ?? 0))
  if (totals.unrealized !== 0) amounts.set('INVESTMENT', (amounts.get('INVESTMENT') ?? 0) + totals.unrealized)
  const order = (type: AccountType | null) => (type === null ? -1 : ACCOUNT_TYPES.indexOf(type))
  return {
    total,
    types: [...amounts]
      .filter(([, amount]) => amount !== 0)
      .sort(([a, x], [b, y]) => y - x || order(a) - order(b))
      .map(([type, amount]) => ({ type, amount, percent: percentOf(amount, total) })),
    funds:
      data.funds.length === 0
        ? null
        : {
            capital: totals.capital,
            value: totals.value,
            unrealized: totals.unrealized,
            realized: totals.realized,
            // Fund figures carry two decimals; null with nothing still invested.
            percent: totals.capital > 0 ? percentOf(totals.unrealized, totals.capital, 2) : null,
          },
    goals: goals.length === 0 ? null : goalTotals(goals),
  }
}
