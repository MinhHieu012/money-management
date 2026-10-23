import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useCategoryComparison, useCategoryStats, useSummary, useTimeseries } from '../../api/hooks'
import type { CategoryComparison, TransactionType } from '../../api/types'
import { CategoryDonut, SeriesBars } from '../../components/charts'
import { DateField } from '../../components/DateField'
import { CategoryStatList } from '../../components/finance'
import { Button, Card, CardTitle, CategoryIcon, Chip, EmptyState, Field, QueryView, Screen, Segmented, Skeleton, T } from '../../components/ui'
import type { DateRange, RangePreset } from '../../lib/date'
import { diffDays, formatDate, presetRange, RANGE_PRESETS, today } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'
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

/** Rows shown until asked for all of them. */
const COMPARE_SHOWN = 5

/**
 * Each category's spending next to the period before, the largest change first, as the API
 * orders it. A bar as long as the change, scaled to the largest; spending more is the bad way.
 */
function CategoryComparisonList({ comparison }: { comparison: CategoryComparison }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const [all, setAll] = useState(false)
  const { items } = comparison
  if (items.length === 0) return <EmptyState title={t('statistics.compareEmpty')} />
  const largest = Math.max(...items.map((item) => Math.abs(item.change)), 1)
  return (
    <View>
      <T size="sm" color="muted">
        {t('m.statistics.compareAgainst', { from: formatDate(comparison.previous.from), to: formatDate(comparison.previous.to) })}
      </T>
      {(all ? items : items.slice(0, COMPARE_SHOWN)).map(({ category, current, previous, change, percent }) => {
        const color = change > 0 ? c.expense : change < 0 ? c.income : c.muted
        const amount = formatMoney(Math.abs(change))
        const share = percent === null ? t('m.statistics.compareNew') : `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${formatPercent(Math.abs(percent))}`
        const said = change > 0 ? t('m.statistics.compareUp', { amount }) : change < 0 ? t('m.statistics.compareDown', { amount }) : t('m.statistics.compareSame')
        return (
          <View
            key={category.id}
            accessible
            accessibilityLabel={`${category.name}: ${t('statistics.compareCurrent')} ${formatMoney(current)}, ${t('statistics.comparePrevious')} ${formatMoney(previous)}, ${said} (${share})`}
            style={[styles.compareRow, { borderTopWidth: 1, borderTopColor: c.line }]}
          >
            <View style={styles.compareName}>
              <CategoryIcon icon={category.icon} color={category.color} size={28} />
              <T size="sm" numberOfLines={1} style={styles.grow}>
                {category.name}
              </T>
              <T size="sm" weight="600" tabular>
                {formatMoney(current)}
              </T>
            </View>
            <View style={styles.compareChange}>
              <T size="sm" weight="600" tabular style={{ color }}>
                {`${change > 0 ? '▲ +' : change < 0 ? '▼ −' : ''}${amount}`}
              </T>
              <T size="sm" color="muted" tabular>
                {`(${share})`}
              </T>
            </View>
            <View style={[styles.compareTrack, { backgroundColor: c.surface2, borderRadius: r.pill }]}>
              <View style={{ width: `${(Math.abs(change) / largest) * 100}%`, height: '100%', backgroundColor: color, borderRadius: r.pill }} />
            </View>
          </View>
        )
      })}
      {items.length > COMPARE_SHOWN && (
        <Button accessibilityState={{ expanded: all }} onPress={() => setAll((value) => !value)}>
          {all ? t('m.statistics.showLess') : t('m.statistics.showAll')}
        </Button>
      )}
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
  const comparison = useCategoryComparison(range)

  return (
    <Screen refresh={[summary, categories, overTime, comparison]}>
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
        <QueryView query={comparison} loading={<Skeleton height={160} />}>
          {(data) => <CategoryComparisonList comparison={data} />}
        </QueryView>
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
  compareRow: { gap: 4, paddingVertical: 10 },
  compareName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Lined up under the name, past the icon.
  compareChange: { flexDirection: 'row', gap: 6, paddingLeft: 36 },
  compareTrack: { height: 6, marginLeft: 36, overflow: 'hidden' },
})
