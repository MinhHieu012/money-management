import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAccounts, useBalance, useBudgets,useCategoryStats, useSummary, useTimeseries, useTransactions } from '../../api/hooks'
import { CategoryDonut, SeriesChart } from '../../components/charts'
import { Button, Card, CardTitle, EmptyState, IconButton, PageHeader, QueryView, Rich, Skeleton } from '../../components/ui'
import { addMonths, formatMonth, formatMonthInline, monthOf, monthRange, today } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { formatMoney, formatPercent } from '../../lib/money'
import { BudgetRow } from '../budgets/BudgetRow'
import { useTransactionDialog } from '../transactions/TransactionDialog'
import { TransactionItem } from '../transactions/TransactionItem'

const linkClass = 'inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 md:min-h-0'

interface ChangeProps {
  /** Percent change versus last month, null when last month had no data */
  value: number | null
  /** Whether an increase is good news (income, balance) or bad news (spending) */
  upIsGood: boolean
}

function Change({ value, upIsGood }: ChangeProps) {
  const { t } = useTranslation()
  if (value === null) return <p className="text-sm text-muted">{t('dashboard.changeNoData')}</p>
  if (value === 0) return <p className="text-sm text-muted">{t('dashboard.changeNone')}</p>
  const up = value > 0
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <p className={clsx('flex flex-wrap items-center gap-x-1 text-sm font-medium', up === upIsGood ? 'text-income' : 'text-expense')}>
      <Icon className="size-4" aria-hidden />
      {up ? '↑' : '↓'} {formatPercent(Math.abs(value))} <span className="font-normal text-muted">{t('dashboard.changeVersus')}</span>
    </p>
  )
}

interface SummaryCardProps {
  label: string
  amount: number
  sign: string
  change: number | null
  upIsGood: boolean
  /** The headline figure: full width and larger on phones */
  primary?: boolean
}

function SummaryCard({ label, amount, sign, change, upIsGood, primary }: SummaryCardProps) {
  return (
    <Card label={label} className={clsx(primary && 'max-lg:col-span-2')}>
      <p className="text-sm text-muted">{label}</p>
      <p className={clsx('tabular mt-1 mb-2 font-bold break-words', primary ? 'text-3xl lg:text-2xl' : 'text-lg md:text-2xl')}>
        {sign}
        {formatMoney(amount)}
      </p>
      <Change value={change} upIsGood={upIsGood} />
    </Card>
  )
}

const listSkeleton = (
  <div className="flex flex-col gap-3" aria-busy>
    <Skeleton className="h-12" />
    <Skeleton className="h-12" />
    <Skeleton className="h-12" />
  </div>
)

/** What each account holds, once there are accounts. */
function AccountBalances() {
  const { t } = useTranslation()
  const accounts = useAccounts()
  if (!accounts.data || accounts.data.length === 0) return null
  return (
    <Card className="mb-3 md:mb-4">
      <CardTitle
        action={
          <Link to="/accounts" className={linkClass}>
            {t('dashboard.accountsLink')}
          </Link>
        }
      >
        {t('dashboard.accountsTitle')}
      </CardTitle>
      <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {accounts.data.map((account) => (
          <li key={account.id} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm">{account.name}</span>
            <span className="tabular font-medium">
              {account.balance < 0 ? '− ' : ''}
              {formatMoney(Math.abs(account.balance))}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function DashboardPage() {
  const { t } = useTranslation()
  const currentMonth = monthOf(today())
  const [month, setMonth] = useState(currentMonth)
  const range = monthRange(month)
  const openTransaction = useTransactionDialog()

  const total = useBalance()
  const summary = useSummary(range)
  const categories = useCategoryStats(range)
  const monthly = useTimeseries({ from: monthRange(addMonths(month, -5)).from, to: range.to }, 'month')
  const recent = useTransactions({ pageSize: 5 })
  const budgets = useBudgets(month)

  const isNewUser = recent.data?.meta.total === 0

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        description={t('dashboard.description')}
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-line bg-field p-1 max-md:w-full">
            <IconButton label={t('dashboard.previousMonth')} onClick={() => setMonth(addMonths(month, -1))}>
              <ChevronLeft className="size-5" aria-hidden />
            </IconButton>
            <span className="min-w-32 flex-1 text-center text-sm font-semibold" aria-live="polite">
              {formatMonth(month)}
            </span>
            <IconButton label={t('dashboard.nextMonth')} disabled={month >= currentMonth} onClick={() => setMonth(addMonths(month, 1))}>
              <ChevronRight className="size-5" aria-hidden />
            </IconButton>
          </div>
        }
      />

      {isNewUser && (
        <Card className="mb-4 bg-accent/20">
          <h2 className="text-lg font-bold">{t('dashboard.welcomeTitle')}</h2>
          <p className="mt-1 mb-4 max-w-xl text-sm text-muted">
            {t('dashboard.welcomeBody')}
          </p>
          <Button variant="primary" onClick={() => openTransaction()}>
            <Plus className="size-4" aria-hidden />
            {t('dashboard.welcomeAction')}
          </Button>
        </Card>
      )}

      {/* No region label: "Số dư" would then name two regions. The text is read as it is. */}
      <QueryView query={total} loading={<Skeleton className="mb-3 h-16 md:mb-4" />}>
        {(data) => (
          <Card className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 md:mb-4">
            <p className="text-sm text-muted">{t('dashboard.totalBalance')}</p>
            <p className="tabular text-2xl font-bold break-words">
              {data.balance < 0 ? '− ' : ''}
              {formatMoney(Math.abs(data.balance))}
            </p>
          </Card>
        )}
      </QueryView>

      <AccountBalances />

      {/* Phones and tablets lead with the balance across the full width, then income and spending side by side. */}
      <QueryView
        query={summary}
        loading={
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3" aria-busy>
            <Skeleton className="h-32 max-lg:col-span-2" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        }
      >
        {(data) => (
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
            <SummaryCard
              primary
              label={t('dashboard.balance')}
              sign={data.balance < 0 ? '− ' : ''}
              amount={Math.abs(data.balance)}
              change={data.change.balance}
              upIsGood
            />
            <SummaryCard label={t('common.income')} sign={'+ '} amount={data.income} change={data.change.income} upIsGood />
            <SummaryCard label={t('common.expense')} sign={'− '} amount={data.expense} change={data.change.expense} upIsGood={false} />
          </div>
        )}
      </QueryView>

      {/* What needs attention (budgets, latest activity) comes before the charts on every screen size. */}
      <div className="mt-3 grid gap-3 md:mt-4 md:gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle
            action={
              <Link to="/budgets" className={linkClass}>
                {t('dashboard.budgetsManage')}
              </Link>
            }
          >
            {t('dashboard.budgetsTitle', { month: formatMonthInline(month) })}
          </CardTitle>
          <QueryView query={budgets} loading={listSkeleton}>
            {(data) => {
              const all = [...(data.overall ? [data.overall] : []), ...data.categories]
              return all.length === 0 ? (
                <EmptyState
                  title={t('dashboard.budgetsEmptyTitle')}
                  description={t('dashboard.budgetsEmptyDescription')}
                  action={
                    <Link to="/budgets" className={linkClass}>
                      {t('dashboard.budgetsEmptyAction')}
                    </Link>
                  }
                />
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {all.map((budget) => (
                    <BudgetRow key={budget.id} budget={budget} />
                  ))}
                </ul>
              )
            }}
          </QueryView>
        </Card>

        <Card>
          <CardTitle
            action={
              <Link to="/transactions" className={linkClass}>
                {t('dashboard.recentViewAll')}
              </Link>
            }
          >
            {t('dashboard.recentTitle')}
          </CardTitle>
          <QueryView query={recent} loading={listSkeleton}>
            {(page) =>
              page.data.length === 0 ? (
                <EmptyState title={t('dashboard.recentEmptyTitle')} description={t('dashboard.recentEmptyDescription')} />
              ) : (
                <ul className="-mx-2 flex flex-col">
                  {page.data.map((transaction) => (
                    <TransactionItem key={transaction.id} transaction={transaction} />
                  ))}
                </ul>
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{t('statistics.byCategory')}</CardTitle>
          <QueryView query={categories} loading={<Skeleton className="h-56" />}>
            {(stats) =>
              stats.items.length === 0 ? (
                <EmptyState
                  title={t('dashboard.categoriesEmptyTitle')}
                  description={t('dashboard.categoriesEmptyDescription', { month: formatMonthInline(month) })}
                />
              ) : (
                // Side by side once the card itself is wide enough, whatever the screen size.
                <div className="grid items-center gap-5 @md:grid-cols-[minmax(0,13rem)_1fr]">
                  <CategoryDonut stats={stats} />
                  <div>
                    <p className="mb-3 text-sm text-muted">
                      <Rich
                        i18nKey="dashboard.topCategory"
                        values={{
                          name: categoryText(stats.items[0].category),
                          percent: formatPercent(stats.items[0].percent),
                        }}
                      />
                    </p>
                    <ul className="flex flex-col gap-2">
                      {stats.items.slice(0, 6).map((item) => (
                        <li key={item.category.id} className="flex items-center gap-2 text-sm">
                          <span className="size-2.5 shrink-0 rounded-pill" style={{ backgroundColor: item.category.color }} aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{item.category.name}</span>
                          <span className="tabular text-muted">{formatPercent(item.percent)}</span>
                          <span className="tabular w-28 text-right font-medium">{formatMoney(item.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{t('dashboard.sixMonthsTitle')}</CardTitle>
          <QueryView query={monthly} loading={<Skeleton className="h-64" />}>
            {(data) => (
              <SeriesChart
                points={data.points}
                granularity="month"
                series={['income', 'expense']}
                label={t('dashboard.sixMonthsLabel')}
              />
            )}
          </QueryView>
        </Card>
      </div>
    </>
  )
}
