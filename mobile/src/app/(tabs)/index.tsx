import { router } from 'expo-router'
import { Circle, CircleCheck, TrendingDown, TrendingUp, X } from '@/components/icons'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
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
import { balanceText } from '../../components/Accounts'
import { FundAssets } from '../../components/Funds'
import { CategoryDonut, PaceLines } from '../../components/charts'
import { BudgetRow, CategoryStatList, NotificationAction, TransactionRow } from '../../components/finance'
import { GoalProgress } from '../../components/Goals'
import { useToast } from '../../components/overlay'
import {
  Button,
  Card,
  CardTitle,
  EmptyState,
  Fab,
  IconButton,
  LinkText,
  ListSkeleton,
  MoneyInput,
  MonthSwitcher,
  QueryView,
  Screen,
  Skeleton,
  T,
} from '../../components/ui'
import { formatMonth, formatMonthInline, monthOf, monthRange, today } from '../../lib/date'
import { formatCompact, formatMoney, formatPercent, formatSignedBalance } from '../../lib/money'
import { getPref, setPref } from '../../lib/storage'
import { useTheme } from '../../lib/theme'

interface ChangeProps {
  /** Percent change versus last month, null when last month had no data */
  value: number | null
  /** Whether an increase is good news (income, balance) or bad news (spending) */
  upIsGood: boolean
}

function Change({ value, upIsGood }: ChangeProps) {
  const { t } = useTranslation()
  const { c } = useTheme()
  if (value === null || value === 0) {
    return (
      <T size="sm" color="muted">
        {value === null ? t('dashboard.changeNoData') : t('dashboard.changeNone')}
      </T>
    )
  }
  const up = value > 0
  const color = up === upIsGood ? 'income' : 'expense'
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <View style={styles.change}>
      <Icon size={16} color={c[color]} />
      <T size="sm" weight="500" color={color}>
        {up ? '↑' : '↓'} {formatPercent(Math.abs(value))}
      </T>
      <T size="sm" color="muted">
        {t('dashboard.changeVersus')}
      </T>
    </View>
  )
}

interface SummaryCardProps extends ChangeProps {
  label: string
  amount: number
  sign: string
  /** Full width */
  wide?: boolean
}

function SummaryCard({ label, amount, sign, value, upIsGood, wide }: SummaryCardProps) {
  return (
    <Card style={[styles.summaryCard, !wide && styles.half]} accessible accessibilityLabel={`${label}: ${sign}${formatMoney(amount)}`}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T tabular weight="700" size="lg" adjustsFontSizeToFit numberOfLines={1}>
        {sign}
        {formatMoney(amount)}
      </T>
      <Change value={value} upIsGood={upIsGood} />
    </Card>
  )
}

const SEVERITY_COLOR = { info: 'muted', warning: 'warning', danger: 'expense' } as const

/** What wants doing now: budgets gone over, bills due, goals past their deadline. Nothing when there is none. */
function Attention() {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const notifications = useNotifications()
  const goals = useGoals()
  // The daily reminder to record spending is not a problem to deal with; it stays in the bell.
  const due = notifications.data?.filter((n) => n.type !== 'DAILY_REMINDER') ?? []
  const overdue = goals.data?.filter((goal) => goal.status === 'overdue') ?? []
  if (due.length === 0 && overdue.length === 0) return null

  const row = (key: string, severity: keyof typeof SEVERITY_COLOR, title: string, message: string, action: ReactNode, first: boolean) => (
    <View key={key} style={[styles.attention, !first && { borderTopWidth: 1, borderTopColor: c.line }]}>
      <View style={[styles.dot, { backgroundColor: c[SEVERITY_COLOR[severity]], borderRadius: r.pill }]} />
      <View style={styles.grow}>
        <T weight="600" accessibilityLabel={`${t(`notifications.severity.${severity}`)}: ${title}`}>
          {title}
        </T>
        <T size="sm" color="muted">
          {message}
        </T>
        <View style={styles.attentionAction}>{action}</View>
      </View>
    </View>
  )
  return (
    <Card>
      <CardTitle>{t('dashboard.attentionTitle')}</CardTitle>
      <View>
        {due.map((n, index) => row(n.key, n.severity, n.title, n.message, <NotificationAction notification={n} />, index === 0))}
        {overdue.map((goal, index) =>
          row(
            `goal-${goal.id}`,
            'danger',
            t('dashboard.attentionGoal', { name: goal.name }),
            t('dashboard.attentionGoalMessage', { amount: formatMoney(goal.remaining) }),
            <LinkText onPress={() => router.push({ pathname: '/goal', params: { id: goal.id } })}>{t('dashboard.viewGoal')}</LinkText>,
            due.length === 0 && index === 0,
          ),
        )}
      </View>
    </Card>
  )
}

/** The three steps that make the numbers right from the start, ticked off from what the API holds. */
function SetupGuide({ transactionCount }: { transactionCount: number | undefined }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const settings = useSettings()
  const accounts = useAccounts()
  const budgets = useBudgets(monthOf(today()))
  const updateSettings = useUpdateSettings()
  const [hidden, setHidden] = useState(getPref('setupGuideHidden') === '1')
  const [balanceSaved, setBalanceSaved] = useState(getPref('setupBalanceSaved') === '1')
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
    if (complete) setPref('setupGuideHidden', '1')
  }, [complete])
  if (hidden || steps === null || complete) return null

  const titles = { balance: t('dashboard.stepBalance'), transaction: t('dashboard.stepTransaction'), budget: t('dashboard.stepBudget') }
  const hide = () => {
    setHidden(true)
    setPref('setupGuideHidden', '1')
  }
  return (
    <Card>
      <CardTitle
        action={
          <IconButton label={t('dashboard.setupHide')} onPress={hide}>
            <X size={20} color={c.muted} />
          </IconButton>
        }
      >
        {t('dashboard.setupTitle')}
      </CardTitle>
      <T size="sm" color="muted">
        {t('dashboard.setupProgress', { done })}
      </T>
      {steps.map((step) => (
        <View key={step.key} style={styles.step}>
          {step.done ? <CircleCheck size={22} color={c.income} /> : <Circle size={22} color={c.muted} />}
          <View style={[styles.grow, styles.stepBody]}>
            <T
              weight="600"
              color={step.done ? 'muted' : 'fg'}
              style={step.done && styles.strike}
              accessibilityLabel={step.done ? `${titles[step.key]} (${t('dashboard.stepDone')})` : titles[step.key]}
            >
              {titles[step.key]}
            </T>
            {!step.done && step.key === 'balance' && (
              <>
                <MoneyInput accessibilityLabel={titles.balance} value={opening} onChange={setOpening} />
                <T size="sm" color="muted">
                  {t('dashboard.stepBalanceHint')}
                </T>
                <Button
                  variant="primary"
                  loading={updateSettings.isPending}
                  onPress={() =>
                    updateSettings.mutate(
                      { openingBalance: opening ?? 0 },
                      {
                        onSuccess: () => {
                          setBalanceSaved(true)
                          setPref('setupBalanceSaved', '1')
                          toast.success(t('dashboard.stepBalanceSaved'))
                        },
                        onError: (error) => toast.error(errorMessage(error)),
                      },
                    )
                  }
                >
                  {t('common.saveChanges')}
                </Button>
              </>
            )}
            {!step.done && step.key === 'transaction' && <Button onPress={() => router.push('/transaction')}>{t('common.addTransaction')}</Button>}
            {!step.done && step.key === 'budget' && (
              <View style={styles.start}>
                <LinkText onPress={() => router.push('/budgets')}>{t('dashboard.budgetsEmptyAction')}</LinkText>
              </View>
            )}
          </View>
        </View>
      ))}
    </Card>
  )
}

/** Savings goals and how far each has come, so they are not only behind "more". */
function GoalsCard() {
  const { t } = useTranslation()
  const goals = useGoals()
  return (
    <Card>
      <CardTitle action={<LinkText onPress={() => router.push('/goals')}>{t('dashboard.viewGoal')}</LinkText>}>{t('goals.title')}</CardTitle>
      <QueryView query={goals} loading={<ListSkeleton rows={2} />}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState title={t('goals.emptyTitle')} action={<LinkText onPress={() => router.push('/goals')}>{t('goals.add')}</LinkText>} />
          ) : (
            <View style={styles.goals}>
              {data.slice(0, 3).map((goal) => (
                <View key={goal.id} style={styles.goal}>
                  <T weight="600" numberOfLines={1}>
                    {goal.name}
                  </T>
                  <GoalProgress goal={goal} />
                </View>
              ))}
            </View>
          )
        }
      </QueryView>
    </Card>
  )
}

export default function DashboardScreen() {
  const { t } = useTranslation()
  const [month, setMonth] = useState(monthOf(today()))
  const range = monthRange(month)
  const addTransaction = () => router.push('/transaction')

  const total = useBalance()
  const accounts = useAccounts()
  const summary = useSummary(range)
  const categories = useCategoryStats(range)
  const pace = useSpendingPace(month)
  const recent = useTransactions({ pageSize: 5 })
  const budgets = useBudgets(month)
  const funds = useFunds()

  return (
    <View style={styles.fill}>
      <Screen fab refresh={[total, accounts, summary, categories, pace, recent, budgets, funds]}>
        <MonthSwitcher month={month} onChange={setMonth} />

        <SetupGuide transactionCount={recent.data?.meta.total} />

        {/* One headline: the money there is now, with the month in a line under it. */}
        <QueryView query={total} loading={<Skeleton height={112} />}>
          {(data) => {
            const amount = `${data.balance < 0 ? '− ' : ''}${formatMoney(Math.abs(data.balance))}`
            const line =
              summary.data &&
              t('dashboard.heroMonth', {
                month: formatMonth(month),
                difference: formatSignedBalance(summary.data.balance),
                income: formatCompact(summary.data.income),
                expense: formatCompact(summary.data.expense),
              })
            return (
              <Card style={styles.hero} accessible accessibilityLabel={`${t('dashboard.totalBalance')}: ${amount}${line ? `. ${line}` : ''}`}>
                <T size="sm" color="muted">
                  {t('dashboard.totalBalance')}
                </T>
                <T tabular weight="700" size="3xl" adjustsFontSizeToFit numberOfLines={1}>
                  {amount}
                </T>
                {line && (
                  <T size="sm" color="muted" tabular>
                    {line}
                  </T>
                )}
              </Card>
            )
          }}
        </QueryView>

        <FundAssets />

        <Attention />

        {/* What each account holds, once there are accounts. */}
        {accounts.data && accounts.data.length > 0 && (
          <Card>
            <CardTitle action={<LinkText onPress={() => router.push('/accounts')}>{t('dashboard.accountsLink')}</LinkText>}>{t('dashboard.accountsTitle')}</CardTitle>
            {accounts.data.map((account) => (
              <View key={account.id} style={styles.accountRow}>
                <T size="sm" numberOfLines={1} style={styles.accountName}>
                  {account.name}
                </T>
                <T tabular weight="500">
                  {balanceText(account.balance)}
                </T>
              </View>
            ))}
          </Card>
        )}

        {/* The month's difference across the full width, then income and spending side by side. */}
        <QueryView
          query={summary}
          loading={
            <View style={styles.summary}>
              <Skeleton height={104} style={styles.full} />
              <Skeleton height={104} style={styles.half} />
              <Skeleton height={104} style={styles.half} />
            </View>
          }
        >
          {(data) => (
            <View style={styles.summary}>
              <SummaryCard
                wide
                label={t('dashboard.balance')}
                sign={data.balance < 0 ? '− ' : ''}
                amount={Math.abs(data.balance)}
                value={data.change.balance}
                upIsGood
              />
              <SummaryCard label={t('common.income')} sign="+ " amount={data.income} value={data.change.income} upIsGood />
              <SummaryCard label={t('common.expense')} sign="− " amount={data.expense} value={data.change.expense} upIsGood={false} />
            </View>
          )}
        </QueryView>

        {/* What needs attention (budgets, latest activity) comes before the charts. */}
        <Card>
          <CardTitle action={<LinkText onPress={() => router.push('/budgets')}>{t('dashboard.budgetsManage')}</LinkText>}>
            {t('dashboard.budgetsTitle', { month: formatMonthInline(month) })}
          </CardTitle>
          <QueryView query={budgets} loading={<ListSkeleton />}>
            {(data) => {
              const all = [...(data.overall ? [data.overall] : []), ...data.categories]
              return all.length === 0 ? (
                <EmptyState
                  title={t('dashboard.budgetsEmptyTitle')}
                  description={t('dashboard.budgetsEmptyDescription')}
                  action={<LinkText onPress={() => router.push('/budgets')}>{t('dashboard.budgetsEmptyAction')}</LinkText>}
                />
              ) : (
                <View>
                  {all.map((budget) => (
                    <BudgetRow key={budget.id} budget={budget} />
                  ))}
                </View>
              )
            }}
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{t('dashboard.paceTitle', { month: formatMonthInline(month) })}</CardTitle>
          <QueryView query={pace} loading={<Skeleton height={200} />}>
            {(data) => (
              <>
                <PaceLines pace={data} label={t('dashboard.paceLabel', { month: formatMonthInline(month) })} />
                {data.budget === null && (
                  <T size="sm" color="muted">
                    {t('dashboard.paceNoBudget')}
                  </T>
                )}
              </>
            )}
          </QueryView>
        </Card>

        <Card>
          <CardTitle action={<LinkText onPress={() => router.push('/transactions')}>{t('dashboard.recentViewAll')}</LinkText>}>
            {t('dashboard.recentTitle')}
          </CardTitle>
          <QueryView query={recent} loading={<ListSkeleton />}>
            {(page) =>
              page.data.length === 0 ? (
                <EmptyState title={t('dashboard.recentEmptyTitle')} description={t('dashboard.recentEmptyDescription')} />
              ) : (
                <View>
                  {page.data.map((transaction) => (
                    <TransactionRow
                      key={transaction.id}
                      transaction={transaction}
                      showDate
                      onPress={() => router.push({ pathname: '/transaction', params: { id: transaction.id } })}
                    />
                  ))}
                </View>
              )
            }
          </QueryView>
        </Card>

        <GoalsCard />

        <Card>
          <CardTitle>{t('statistics.byCategory')}</CardTitle>
          <QueryView query={categories} loading={<Skeleton height={200} />}>
            {(stats) =>
              stats.items.length === 0 ? (
                <EmptyState
                  title={t('dashboard.categoriesEmptyTitle')}
                  description={t('dashboard.categoriesEmptyDescription', { month: formatMonthInline(month) })}
                />
              ) : (
                <>
                  <CategoryDonut stats={stats} />
                  <CategoryStatList stats={stats} limit={5} />
                </>
              )
            }
          </QueryView>
        </Card>
      </Screen>
      <Fab label={t('common.addTransaction')} onPress={addTransaction} />
    </View>
  )
}

const styles = StyleSheet.create({
  accountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  accountName: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  hero: { gap: 4 },
  attention: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  attentionAction: { alignSelf: 'flex-start', marginTop: 8 },
  dot: { width: 10, height: 10, marginTop: 7 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepBody: { gap: 8 },
  strike: { textDecorationLine: 'line-through' },
  goals: { gap: 16 },
  goal: { gap: 6 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  summaryCard: { gap: 6, flexBasis: '100%' },
  full: { flexBasis: '100%' },
  // Two to a row: the flex basis leaves room for the gap between them.
  half: { flexBasis: '45%', flexGrow: 1 },
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4 },
})
