import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useCategoryStats, useSummary, useTimeseries } from '../../api/hooks'
import type { CategoryStats, TransactionType } from '../../api/types'
import { CategoryDonut, SeriesBars } from '../../components/charts'
import { DateField } from '../../components/DateField'
import { CategoryStatList } from '../../components/finance'
import { Card, CardTitle, CategoryIcon, Chip, EmptyState, Field, QueryView, Screen, Segmented, Skeleton, T } from '../../components/ui'
import type { DateRange, RangePreset } from '../../lib/date'
import { diffDays, formatDate, presetRange, RANGE_PRESETS, today } from '../../lib/date'
import { formatCompact, formatMoney } from '../../lib/money'
import { useTheme } from '../../lib/theme'

/** Ranges up to about three months are charted by day, longer ones by month (the web app's rule). */
const MAX_DAILY_POINTS = 92

type Preset = RangePreset | 'custom'
type SeriesChoice = 'expense' | 'both'

function Total({ label, amount, color }: { label: string; amount: string; color: 'income' | 'expense' | 'fg' }) {
  return (
    <View style={styles.total}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T tabular weight="700" color={color}>
        {amount}
      </T>
    </View>
  )
}

/** Each category's spending in this period next to the one before; every figure is the API's. */
function CategoryComparison({ current, previous }: { current: CategoryStats; previous: CategoryStats }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const before = new Map(previous.items.map((item) => [item.category.id, item]))
  const now = new Set(current.items.map((item) => item.category.id))
  const rows = [
    ...current.items.map((item) => ({ category: item.category, now: item.amount, then: before.get(item.category.id)?.amount ?? 0 })),
    ...previous.items
      .filter((item) => !now.has(item.category.id))
      .map((item) => ({ category: item.category, now: 0, then: item.amount })),
  ]
  if (rows.length === 0) return <EmptyState title={t('statistics.compareEmpty')} />
  return (
    <View>
      <View style={styles.compareRow}>
        <T size="xs" color="muted" style={styles.grow}>
          {t('common.category')}
        </T>
        <T size="xs" color="muted" style={styles.compareAmount}>
          {t('statistics.compareCurrent')}
        </T>
        <T size="xs" color="muted" style={styles.compareAmount}>
          {t('statistics.comparePrevious')}
        </T>
      </View>
      {rows.map(({ category, now, then }) => (
        <View
          key={category.id}
          accessible
          accessibilityLabel={`${category.name}: ${t('statistics.compareCurrent')} ${formatMoney(now)}, ${t('statistics.comparePrevious')} ${formatMoney(then)}`}
          style={[styles.compareRow, { borderTopWidth: 1, borderTopColor: c.line }]}
        >
          <View style={[styles.grow, styles.compareName]}>
            <CategoryIcon icon={category.icon} color={category.color} size={28} />
            <T size="sm" numberOfLines={1} style={styles.grow}>
              {category.name}
            </T>
          </View>
          <T size="sm" weight="600" tabular style={styles.compareAmount}>
            {formatCompact(now)}
          </T>
          <T size="sm" color="muted" tabular style={styles.compareAmount}>
            {formatCompact(then)}
          </T>
        </View>
      ))}
    </View>
  )
}

export default function StatisticsScreen() {
  const { t } = useTranslation()
  const [preset, setPreset] = useState<Preset>('month')
  const [custom, setCustom] = useState<DateRange>(() => presetRange('30d'))
  const [type, setType] = useState<TransactionType>('EXPENSE')
  const [series, setSeries] = useState<SeriesChoice>('expense')

  const rangeError = preset === 'custom' && custom.to < custom.from ? t('statistics.errorRange') : undefined
  // An invalid custom range keeps showing the last valid one rather than an error from the API.
  const [valid, setValid] = useState<DateRange>(custom)
  if (!rangeError && preset === 'custom' && (valid.from !== custom.from || valid.to !== custom.to)) setValid(custom)
  const range = preset === 'custom' ? valid : presetRange(preset)
  const granularity = diffDays(range.from, range.to) < MAX_DAILY_POINTS ? 'day' : 'month'

  const summary = useSummary(range)
  const categories = useCategoryStats(range, type)
  const overTime = useTimeseries(range, granularity)
  // The period before, as the API counts it; until the summary arrives this is the same query as above.
  const current = useCategoryStats(range)
  const previous = useCategoryStats(summary.data ? { from: summary.data.previous.from, to: summary.data.previous.to } : range)

  return (
    <Screen refresh={[summary, categories, overTime, current, previous]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('statistics.rangeLabel')}
        contentContainerStyle={styles.presets}
        style={styles.bleed}
      >
        {([...RANGE_PRESETS, 'custom'] as const).map((option) => (
          <Chip key={option} label={t(`statistics.presets.${option}`)} selected={option === preset} onPress={() => setPreset(option)} />
        ))}
      </ScrollView>

      {preset === 'custom' && (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field label={t('common.fromDate')}>
              <DateField mode="date" label={t('common.fromDate')} value={custom.from} onChange={(from) => setCustom({ ...custom, from: from ?? today() })} />
            </Field>
          </View>
          <View style={styles.grow}>
            <Field label={t('common.toDate')} error={rangeError}>
              <DateField mode="date" label={t('common.toDate')} value={custom.to} onChange={(to) => setCustom({ ...custom, to: to ?? today() })} />
            </Field>
          </View>
        </View>
      )}

      <T size="sm" color="muted">
        {t('statistics.range', { from: formatDate(range.from), to: formatDate(range.to) })}
      </T>

      <Card>
        <QueryView query={summary} loading={<Skeleton height={48} />}>
          {(data) => (
            <View style={styles.totals}>
              <Total label={t('common.income')} amount={`+ ${formatMoney(data.income)}`} color="income" />
              <Total label={t('common.expense')} amount={`− ${formatMoney(data.expense)}`} color="expense" />
              <Total
                label={t('statistics.difference')}
                amount={`${data.balance < 0 ? '− ' : ''}${formatMoney(Math.abs(data.balance))}`}
                color="fg"
              />
            </View>
          )}
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{type === 'EXPENSE' ? t('statistics.byCategory') : t('common.income')}</CardTitle>
        <Segmented
          label={t('transactions.typeLabel')}
          options={[
            { value: 'EXPENSE', label: t('common.expense') },
            { value: 'INCOME', label: t('common.income') },
          ]}
          value={type}
          onChange={setType}
        />
        <QueryView query={categories} loading={<Skeleton height={220} />}>
          {(stats) =>
            stats.items.length === 0 ? (
              <EmptyState title={type === 'EXPENSE' ? t('statistics.byCategoryEmpty') : t('m.statistics.noData')} />
            ) : (
              <>
                <CategoryDonut stats={stats} />
                <CategoryStatList stats={stats} />
              </>
            )
          }
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{t('statistics.compareTitle')}</CardTitle>
        {summary.data && current.data && previous.data ? (
          <CategoryComparison current={current.data} previous={previous.data} />
        ) : (
          <Skeleton height={160} />
        )}
      </Card>

      <Card>
        <CardTitle>{granularity === 'day' ? t('statistics.byDay') : t('statistics.byMonth')}</CardTitle>
        <Segmented
          label={t('statistics.overTimeLabel')}
          options={[
            { value: 'expense', label: t('m.statistics.seriesExpense') },
            { value: 'both', label: t('m.statistics.seriesBoth') },
          ]}
          value={series}
          onChange={setSeries}
        />
        <QueryView query={overTime} loading={<Skeleton height={220} />}>
          {(data) => (
            <>
              <SeriesBars
                points={data.points}
                granularity={data.granularity}
                series={series === 'both' ? ['income', 'expense'] : ['expense']}
                label={series === 'both' ? t('statistics.incomeAndExpense') : t('statistics.overTimeLabel')}
              />
              <T size="xs" color="muted">
                {t('m.statistics.tapHint')}
              </T>
            </>
          )}
        </QueryView>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  // One line each: three amounts side by side do not fit a phone once they reach millions.
  totals: { gap: 8 },
  total: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  // The chip row scrolls edge to edge, past the screen's gutter.
  bleed: { marginHorizontal: -16 },
  presets: { gap: 8, paddingHorizontal: 16 },
  compareRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  compareName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compareAmount: { width: 72, textAlign: 'right' },
})
