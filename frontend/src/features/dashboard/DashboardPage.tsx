import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Circle, CircleCheck, Plus, TrendingDown, TrendingUp, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import {
  useAccounts,
  useBalance,
  useFunds,
  useBudgets,
  useCategoryStats,
  useGoals,
  useNotifications,
  useSettings,
  useSpendingPace,
  useSummary,
  useTransactions,
  useUpdateSettings,
} from '../../api/hooks'
import { CategoryDonut, PaceChart } from '../../components/charts'
import { Button, Card, CardTitle, EmptyState, IconButton, MoneyInput, PageHeader, QueryView, Rich, Skeleton } from '../../components/ui'
import { formatMonth, formatMonthInline, monthOf, monthRange, today, addMonths } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { formatCompact, formatMoney, formatPercent, formatSignedBalance } from '../../lib/money'
import { BudgetRow } from '../budgets/BudgetRow'
import { GoalProgress } from '../goals/GoalsPage'
import { NotificationAction } from '../reminders/NotificationBell'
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
  /** Full width on phones and tablets */
  wide?: boolean
}

function SummaryCard({ label, amount, sign, change, upIsGood, wide }: SummaryCardProps) {
  return (
    <Card label={label} className={clsx(wide && 'max-lg:col-span-2')}>
      <p className="text-sm text-muted">{label}</p>
      <p className="tabular mt-1 mb-2 text-lg font-bold break-words md:text-2xl">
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

const SEVERITY_DOT = { info: 'bg-muted', warning: 'bg-warning', danger: 'bg-expense' }

/** What wants doing now: budgets gone over, bills due, goals past their deadline. Nothing when there is none. */
function Attention() {
  const { t } = useTranslation()
  const notifications = useNotifications()
  const goals = useGoals()
  // The daily reminder to record spending is not a problem to deal with; it stays in the bell.
  const due = notifications.data?.filter((n) => n.type !== 'DAILY_REMINDER') ?? []
  const overdue = goals.data?.filter((goal) => goal.status === 'overdue') ?? []
  if (due.length === 0 && overdue.length === 0) return null

  const row = (key: string, dot: string, severity: string, title: string, message: string, action: ReactNode) => (
    <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <span className={clsx('size-2.5 shrink-0 rounded-pill', dot)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          <span className="sr-only">{severity}: </span>
          {title}
        </p>
        <p className="text-sm text-muted">{message}</p>
      </div>
      <div className="max-sm:w-full max-sm:pl-5.5">{action}</div>
    </li>
  )
  return (
    <Card className="mb-3 md:mb-4">
      <CardTitle>{t('dashboard.attentionTitle')}</CardTitle>
      <ul className="-my-3 flex flex-col divide-y divide-line">
        {due.map((n) => row(n.key, SEVERITY_DOT[n.severity], t(`notifications.severity.${n.severity}`), n.title, n.message, <NotificationAction notification={n} />))}
        {overdue.map((goal) =>
          row(
            `goal-${goal.id}`,
            SEVERITY_DOT.danger,
            t('notifications.severity.danger'),
            t('dashboard.attentionGoal', { name: goal.name }),
            t('dashboard.attentionGoalMessage', { amount: formatMoney(goal.remaining) }),
            <Link to="/goals" className={linkClass}>
              {t('dashboard.viewGoal')}
            </Link>,
          ),
        )}
      </ul>
    </Card>
  )
}

// Per device: the guide was finished or hidden, and an opening balance (possibly 0) was saved from it.
const SETUP_HIDDEN_KEY = 'setupGuideHidden'
const SETUP_BALANCE_KEY = 'setupBalanceSaved'

function readFlag(key: string) {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Remembered for this visit only.
  }
}

/** The three steps that make the numbers right from the start, ticked off from what the API holds. */
function SetupGuide({ transactionCount }: { transactionCount: number | undefined }) {
  const { t } = useTranslation()
  const settings = useSettings()
  const accounts = useAccounts()
  const budgets = useBudgets(monthOf(today()))
  const updateSettings = useUpdateSettings()
  const openTransaction = useTransactionDialog()
  const [hidden, setHidden] = useState(() => readFlag(SETUP_HIDDEN_KEY))
  const [balanceSaved, setBalanceSaved] = useState(() => readFlag(SETUP_BALANCE_KEY))
  const [opening, setOpening] = useState<number>()

  // With accounts, the money there was to begin with is kept on each of them. Starting from 0 is a real answer too.
  const steps =
    settings.data && accounts.data && budgets.data && transactionCount !== undefined
      ? ([
          { key: 'balance', done: balanceSaved || settings.data.openingBalance > 0 || accounts.data.length > 0 },
          { key: 'transaction', done: transactionCount > 0 },
          { key: 'budget', done: budgets.data.overall !== null || budgets.data.categories.length > 0 },
        ] as const)
      : null
  const done = steps?.filter((step) => step.done).length ?? 0
  const complete = steps !== null && done === steps.length
  // Finished once is finished: a month without a budget yet does not bring the guide back.
  useEffect(() => {
    if (complete) writeFlag(SETUP_HIDDEN_KEY)
  }, [complete])
  if (hidden || steps === null || complete) return null

  const hide = () => {
    setHidden(true)
    writeFlag(SETUP_HIDDEN_KEY)
  }
  const saveOpening = () =>
    updateSettings.mutate(
      { openingBalance: opening ?? 0 },
      {
        onSuccess: () => {
          setBalanceSaved(true)
          writeFlag(SETUP_BALANCE_KEY)
          toast.success(t('dashboard.stepBalanceSaved'))
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    )
  const titles = { balance: t('dashboard.stepBalance'), transaction: t('dashboard.stepTransaction'), budget: t('dashboard.stepBudget') }

  return (
    <Card className="mb-3 bg-accent/20 md:mb-4">
      <CardTitle
        action={
          <IconButton label={t('dashboard.setupHide')} onClick={hide}>
            <X className="size-4" aria-hidden />
          </IconButton>
        }
      >
        {t('dashboard.setupTitle')}
      </CardTitle>
      <p className="-mt-2 mb-3 text-sm text-muted">{t('dashboard.setupProgress', { done })}</p>
      <ol className="flex flex-col gap-4">
        {steps.map((step) => (
          <li key={step.key} className="flex gap-3">
            {step.done ? (
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-income" aria-hidden />
            ) : (
              <Circle className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className={clsx('font-medium', step.done && 'text-muted line-through')}>
                {titles[step.key]}
                {step.done && <span className="sr-only"> ({t('dashboard.stepDone')})</span>}
              </p>
              {!step.done && step.key === 'balance' && (
                <>
                  <form
                    className="mt-2 flex max-w-sm gap-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      saveOpening()
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <MoneyInput aria-label={titles.balance} value={opening} onChange={setOpening} />
                    </div>
                    <Button type="submit" variant="primary" loading={updateSettings.isPending}>
                      {t('common.saveChanges')}
                    </Button>
                  </form>
                  <p className="mt-1 text-sm text-muted">{t('dashboard.stepBalanceHint')}</p>
                </>
              )}
              {!step.done && step.key === 'transaction' && (
                <Button className="mt-2" onClick={() => openTransaction()}>
                  <Plus className="size-4" aria-hidden />
                  {t('common.addTransaction')}
                </Button>
              )}
              {!step.done && step.key === 'budget' && (
                <Link to="/budgets" className={linkClass}>
                  {t('dashboard.budgetsEmptyAction')}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** Savings goals and how far each has come, so they are not only behind "more". */
function GoalsCard() {
  const { t } = useTranslation()
  const goals = useGoals()
  return (
    <Card>
      <CardTitle
        action={
          <Link to="/goals" className={linkClass}>
            {t('dashboard.viewGoal')}
          </Link>
        }
      >
        {t('goals.title')}
      </CardTitle>
      <QueryView query={goals} loading={listSkeleton}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState
              title={t('goals.emptyTitle')}
              action={
                <Link to="/goals" className={linkClass}>
                  {t('goals.add')}
                </Link>
              }
            />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.slice(0, 3).map((goal) => (
                <li key={goal.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="mb-1 truncate font-medium">{goal.name}</p>
                  <GoalProgress goal={goal} />
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </Card>
  )
}

export function DashboardPage() {
  const { t } = useTranslation()
  const currentMonth = monthOf(today())
  const [month, setMonth] = useState(currentMonth)
  const range = monthRange(month)

  const total = useBalance()
  const funds = useFunds()
  const summary = useSummary(range)
  const categories = useCategoryStats(range)
  const pace = useSpendingPace(month)
  const recent = useTransactions({ pageSize: 5 })
  const budgets = useBudgets(month)

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        description={t('dashboard.description')}
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-field-line bg-field p-1 max-md:w-full">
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

      <SetupGuide transactionCount={recent.data?.meta.total} />

      {/* One headline: the money there is now, with the month in a line under it. */}
      <QueryView query={total} loading={<Skeleton className="mb-3 h-28 md:mb-4" />}>
        {(data) => (
          <Card label={t('dashboard.totalBalance')} className="mb-3 md:mb-4">
            <p className="text-sm text-muted">{t('dashboard.totalBalance')}</p>
            <p className="tabular mt-1 text-3xl font-bold break-words md:text-4xl">
              {data.balance < 0 ? '− ' : ''}
              {formatMoney(Math.abs(data.balance))}
            </p>
            {/* Funds are counted at what they cost in the balance; the market's move on them is a line of its own. */}
            {funds.data && funds.data.funds.length > 0 && (
              <p className="tabular mt-2 text-sm">
                {t('dashboard.totalAssets', {
                  amount: `${funds.data.totals.totalAssets < 0 ? '− ' : ''}${formatMoney(Math.abs(funds.data.totals.totalAssets))}`,
                  gain: formatSignedBalance(funds.data.totals.unrealized),
                })}
              </p>
            )}
            {summary.data && (
              <p className="tabular mt-2 text-sm text-muted">
                {t('dashboard.heroMonth', {
                  month: formatMonth(month),
                  difference: formatSignedBalance(summary.data.balance),
                  income: formatCompact(summary.data.income),
                  expense: formatCompact(summary.data.expense),
                })}
              </p>
            )}
          </Card>
        )}
      </QueryView>

      <Attention />

      <AccountBalances />

      {/* Phones and tablets show the month's difference across the full width, then income and spending side by side. */}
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
              wide
              label={t('dashboard.balance')}
              sign={data.balance < 0 ? '− ' : ''}
              amount={Math.abs(data.balance)}
              change={data.change.balance}
              upIsGood
            />
            <SummaryCard label={t('common.income')} sign={'+ '} amount={data.income} change={data.change.income} upIsGood />
            <SummaryCard label={t('common.expense')} sign={'− '} amount={data.expense} change={data.change.expense} upIsGood={false} />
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
          <CardTitle>{t('dashboard.paceTitle', { month: formatMonthInline(month) })}</CardTitle>
          <QueryView query={pace} loading={<Skeleton className="h-64" />}>
            {(data) => (
              <>
                <PaceChart pace={data} label={t('dashboard.paceLabel', { month: formatMonthInline(month) })} />
                {data.budget === null && <p className="mt-2 text-sm text-muted">{t('dashboard.paceNoBudget')}</p>}
              </>
            )}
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

        <GoalsCard />

        <Card className="lg:col-span-2">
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
      </div>
    </>
  )
}
