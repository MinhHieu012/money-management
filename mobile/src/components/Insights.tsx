import type { UseQueryResult } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import type { AssetMix, SpendingHabits } from '../api/types'
import { formatCompact, formatMoney, formatPercent, formatSignedBalance } from '../lib/money'
import { useTheme } from '../lib/theme'
import { TransactionRow } from './finance'
import { Card, CardTitle, EmptyState, LinkText, ListSkeleton, ProgressBar, QueryView, Skeleton, T } from './ui'

// The Habits and Assets groups of the Statistics screen. Every figure is the API's; bars are
// drawn against the largest one shown, which is presentation, not a figure.

type Weekday = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7'

/** A label, a bar as long as `share` (0 to 1) and the figures after it, all on one row. */
function BarRow({ label, share, color, figures, accessibilityLabel }: { label: string; share: number; color: string; figures: string[]; accessibilityLabel: string }) {
  const { c, r } = useTheme()
  return (
    <View accessible accessibilityLabel={accessibilityLabel} style={styles.barRow}>
      <T size="sm" numberOfLines={1} style={styles.barLabel}>
        {label}
      </T>
      <View style={[styles.track, { backgroundColor: c.surface2, borderRadius: r.pill }]}>
        <View style={{ width: `${Math.max(share, 0) * 100}%`, height: '100%', backgroundColor: color, borderRadius: r.pill }} />
      </View>
      {figures.map((figure, index) => (
        <T key={index} size="sm" tabular weight={index === 0 ? '600' : '400'} color={index === 0 ? 'fg' : 'muted'} style={index === 0 ? styles.barAmount : undefined}>
          {figure}
        </T>
      ))}
    </View>
  )
}

/** How the expenses of the range were spent: per day, by weekday, the largest and how they were paid. */
export function HabitsView({ habits }: { habits: UseQueryResult<SpendingHabits> }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const short = (weekday: number) => t(`m.statistics.weekdays.d${weekday}` as `m.statistics.weekdays.${Weekday}`)
  const long = (weekday: number) => t(`m.statistics.weekdaysLong.d${weekday}` as `m.statistics.weekdaysLong.${Weekday}`)
  return (
    <QueryView query={habits} loading={<Skeleton height={320} />}>
      {(data) => {
        if (data.total === 0) {
          return (
            <Card>
              <EmptyState title={t('m.statistics.noData')} />
            </Card>
          )
        }
        const largestDay = Math.max(...data.weekdays.map((day) => day.amount), 1)
        const largestMethod = Math.max(...data.paymentMethods.map((m) => m.amount), 1)
        return (
          <>
            <Card>
              <CardTitle>{t('m.statistics.habitsTitle')}</CardTitle>
              <T>
                {t('m.statistics.dailyAverage', { amount: formatMoney(data.dailyAverage), days: data.days })}
                {data.busiestWeekday !== null && ` ${t('m.statistics.busiest', { weekday: long(data.busiestWeekday) })}`}
              </T>
              <View style={styles.list}>
                {data.weekdays.map((day) => (
                  <BarRow
                    key={day.weekday}
                    label={short(day.weekday)}
                    share={day.amount / largestDay}
                    color={day.weekday === data.busiestWeekday ? c.expense : c.accent}
                    figures={[formatCompact(day.amount)]}
                    accessibilityLabel={t('m.statistics.weekdayLine', { weekday: long(day.weekday), amount: formatMoney(day.amount), count: day.count })}
                  />
                ))}
              </View>
            </Card>

            <Card>
              <CardTitle>{t('m.statistics.largestTitle')}</CardTitle>
              <View>
                {data.largest.map((transaction) => (
                  <TransactionRow key={transaction.id} transaction={transaction} showDate onPress={() => router.push({ pathname: '/transaction', params: { id: transaction.id } })} />
                ))}
              </View>
            </Card>

            <Card>
              <CardTitle>{t('m.statistics.methodsTitle')}</CardTitle>
              <View style={styles.list}>
                {data.paymentMethods.map((method) => (
                  <BarRow
                    key={method.paymentMethod.id}
                    label={method.paymentMethod.name}
                    share={method.amount / largestMethod}
                    color={c.accent}
                    figures={[formatCompact(method.amount), t('m.statistics.times', { count: method.count })]}
                    accessibilityLabel={t('m.statistics.methodLine', {
                      name: method.paymentMethod.name,
                      count: method.count,
                      amount: formatMoney(method.amount),
                      percent: formatPercent(method.percent),
                    })}
                  />
                ))}
              </View>
            </Card>
          </>
        )
      }}
    </QueryView>
  )
}

/** Where the money is now: by kind of account, then the funds' gains and the goals' savings. */
export function AssetsView({ mix }: { mix: UseQueryResult<AssetMix> }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const typeName = (type: AssetMix['types'][number]['type']) => (type === null ? t('m.statistics.assetsMoney') : t(`accounts.type.${type}`))
  return (
    <QueryView query={mix} loading={<ListSkeleton rows={4} />}>
      {(data) => {
        const largest = Math.max(...data.types.map((part) => part.amount), 1)
        return (
          <>
            <Card>
              <CardTitle>{t('m.statistics.assetsTitle')}</CardTitle>
              <T size="sm" color="muted">
                {t('m.funds.totalAssets')}
              </T>
              <T size="2xl" weight="700" tabular adjustsFontSizeToFit numberOfLines={1}>
                {formatMoney(data.total)}
              </T>
              <View style={styles.list}>
                {data.types.map((part) => (
                  <BarRow
                    key={part.type ?? 'all'}
                    label={typeName(part.type)}
                    share={part.amount / largest}
                    color={c.accent}
                    figures={[formatCompact(part.amount), formatPercent(part.percent)]}
                    accessibilityLabel={`${typeName(part.type)}: ${formatMoney(part.amount)}, ${formatPercent(part.percent)}`}
                  />
                ))}
              </View>
            </Card>

            {data.funds && (
              <Card>
                <CardTitle action={<LinkText onPress={() => router.push('/funds')}>{t('m.assets.fundsLink')}</LinkText>}>{t('m.funds.title')}</CardTitle>
                <View style={styles.figures}>
                  <Figure label={t('m.funds.value')} value={formatMoney(data.funds.value)} />
                  <Figure label={t('m.funds.capital')} value={formatMoney(data.funds.capital)} />
                  <Figure
                    label={t('m.funds.unrealized')}
                    value={`${formatSignedBalance(data.funds.unrealized)}${data.funds.percent === null ? '' : ` (${formatPercent(data.funds.percent, 2)})`}`}
                    color={data.funds.unrealized < 0 ? 'expense' : 'income'}
                  />
                  <Figure label={t('m.funds.realized')} value={formatSignedBalance(data.funds.realized)} color={data.funds.realized < 0 ? 'expense' : 'income'} />
                </View>
              </Card>
            )}

            {data.goals && (
              <Card>
                <CardTitle action={<LinkText onPress={() => router.push('/goals')}>{t('m.statistics.goalsLink')}</LinkText>}>{t('m.statistics.goalsTitle')}</CardTitle>
                <T>{t('m.statistics.goalsLine', { saved: formatMoney(data.goals.saved), target: formatMoney(data.goals.target), count: data.goals.count })}</T>
                <ProgressBar percent={data.goals.percent} status="ok" label={t('m.statistics.goalsTitle')} />
                <T size="sm" color="muted">
                  {t('m.statistics.goalsCompleted', { count: data.goals.completed, percent: formatPercent(data.goals.percent) })}
                </T>
              </Card>
            )}
          </>
        )
      }}
    </QueryView>
  )
}

function Figure({ label, value, color = 'fg' }: { label: string; value: string; color?: 'fg' | 'income' | 'expense' }) {
  return (
    <View style={styles.figure}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T tabular weight="600" color={color}>
        {value}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  barLabel: { width: 88 },
  track: { flex: 1, height: 8, overflow: 'hidden' },
  barAmount: { minWidth: 56, textAlign: 'right' },
  figures: { gap: 8 },
  figure: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
})
