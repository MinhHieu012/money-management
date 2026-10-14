import { router } from 'expo-router'
import { TrendingDown, TrendingUp } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useAccounts, useBalance, useBudgets,useCategoryStats, useSummary, useTimeseries, useTransactions } from '../../api/hooks'
import { CategoryDonut, SeriesBars } from '../../components/charts'
import { balanceText } from '../../components/Accounts'
import { BudgetRow, CategoryStatList, TransactionRow } from '../../components/finance'
import { Button, Card, CardTitle, EmptyState, Fab, LinkText, ListSkeleton, MonthSwitcher, QueryView, Screen, Skeleton, T } from '../../components/ui'
import { addMonths, formatMonthInline, monthOf, monthRange, today } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'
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
  /** The headline figure: full width and larger */
  primary?: boolean
}

function SummaryCard({ label, amount, sign, value, upIsGood, primary }: SummaryCardProps) {
  return (
    <Card style={[styles.summaryCard, !primary && styles.half]} accessible accessibilityLabel={`${label}: ${sign}${formatMoney(amount)}`}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T tabular weight="700" size={primary ? '3xl' : 'lg'} adjustsFontSizeToFit numberOfLines={1}>
        {sign}
        {formatMoney(amount)}
      </T>
      <Change value={value} upIsGood={upIsGood} />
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
  const monthly = useTimeseries({ from: monthRange(addMonths(month, -5)).from, to: range.to }, 'month')
  const recent = useTransactions({ pageSize: 5 })
  const budgets = useBudgets(month)

  const isNewUser = recent.data?.meta.total === 0

  return (
    <View style={styles.fill}>
      <Screen fab refresh={[total, accounts, summary,categories, monthly, recent, budgets]}>
        <MonthSwitcher month={month} onChange={setMonth} />

        {isNewUser && (
          <Card>
            <T size="lg" weight="700">
              {t('dashboard.welcomeTitle')}
            </T>
            <T size="sm" color="muted">
              {t('dashboard.welcomeBody')}
            </T>
            <Button variant="primary" onPress={addTransaction}>
              {t('dashboard.welcomeAction')}
            </Button>
          </Card>
        )}

        <QueryView query={total} loading={<Skeleton height={64} />}>
          {(data) => {
            const amount = `${data.balance < 0 ? '− ' : ''}${formatMoney(Math.abs(data.balance))}`
            return (
              <Card style={styles.total} accessible accessibilityLabel={`${t('dashboard.totalBalance')}: ${amount}`}>
                <T size="sm" color="muted">
                  {t('dashboard.totalBalance')}
                </T>
                <T tabular weight="700" size="2xl" adjustsFontSizeToFit numberOfLines={1}>
                  {amount}
                </T>
              </Card>
            )
          }}
        </QueryView>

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

        {/* The balance leads across the full width, then income and spending side by side. */}
        <QueryView
          query={summary}
          loading={
            <View style={styles.summary}>
              <Skeleton height={124} style={styles.full} />
              <Skeleton height={104} style={styles.half} />
              <Skeleton height={104} style={styles.half} />
            </View>
          }
        >
          {(data) => (
            <View style={styles.summary}>
              <SummaryCard
                primary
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

        <Card>
          <CardTitle>{t('dashboard.sixMonthsTitle')}</CardTitle>
          <QueryView query={monthly} loading={<Skeleton height={200} />}>
            {(data) => (
              <SeriesBars points={data.points} granularity="month" series={['income', 'expense']} label={t('dashboard.sixMonthsLabel')} />
            )}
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
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 16, rowGap: 4 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  summaryCard: { gap: 6, flexBasis: '100%' },
  full: { flexBasis: '100%' },
  // Two to a row: the flex basis leaves room for the gap between them.
  half: { flexBasis: '45%', flexGrow: 1 },
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4 },
})
