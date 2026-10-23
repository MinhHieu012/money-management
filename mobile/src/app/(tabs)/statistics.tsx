import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useAssetMix, useBudgets, useCategoryComparison, useCategoryStats, useSpendingHabits, useSpendingPace, useSummary, useTimeseries } from '../../api/hooks'
import type { CategoryComparison, TransactionType } from '../../api/types'
import { CategoryDonut, PaceLines, SeriesBars } from '../../components/charts'
import { DateField } from '../../components/DateField'
import { BudgetRow, CategoryStatList } from '../../components/finance'
import { AssetsView, HabitsView } from '../../components/Insights'
import { Button, Card, CardTitle, CategoryIcon, Chip, EmptyState, Field, QueryView, Screen, Segmented, Skeleton, T } from '../../components/ui'
import type { DateRange, RangePreset } from '../../lib/date'
import { diffDays, formatDate, formatMonthInline, monthOf, presetRange, RANGE_PRESETS, today } from '../../lib/date'
import { formatCompact, formatMoney, formatPercent } from '../../lib/money'
import { useTheme } from '../../lib/theme'

/** Ranges up to about three months are charted by day, longer ones by month (the web app's rule). */
const MAX_DAILY_POINTS = 92

type Preset = RangePreset | 'custom'
type SeriesChoice = 'expense' | 'both'
type Group = 'spending' | 'habits' | 'assets'

/**
 * One figure of the period with how it moved against the period before. `upIsGood` says which
 * way is good news: more income is, more spending is not.
 */
function Kpi({ label, value, color, change, upIsGood, note }: { label: string; value: string; color: 'income' | 'expense' | 'fg'; change?: number | null; upIsGood?: boolean; note?: string }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  let line = note
  let lineColor = c.muted
  if (change !== undefined) {
    if (change === null) line = t('m.statistics.noPrevious')
    else {
      const sign = change > 0 ? '▲ +' : change < 0 ? '▼ −' : ''
      line = t('m.statistics.vsPrevious', { change: `${sign}${formatPercent(Math.abs(change))}` })
      if (change !== 0) lineColor = change > 0 === upIsGood ? c.income : c.expense
    }
  }
  return (
    <View style={[styles.kpi, { borderColor: c.line, borderRadius: r.control }]}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T size="lg" tabular weight="700" color={color} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
      {line !== undefined && (
        <T size="xs" tabular style={{ color: lineColor }}>
          {line}
        </T>
      )}
    </View>
  )
}

/** This month's spending against the overall budget, with the pace chart; the dashboard's figures. */
function PaceCard() {
  const { t } = useTranslation()
  const month = monthOf(today())
  const budgets = useBudgets(month)
  const pace = useSpendingPace(month)
  return (
    <Card>
      <CardTitle>{t('m.statistics.paceTitle')}</CardTitle>
      <QueryView query={budgets} loading={<Skeleton height={200} />}>
        {(data) =>
          data.overall ? (
            <>
              <BudgetRow budget={data.overall} onPress={() => router.push('/budgets')} />
              {data.overall.pace && (
                <T>{t('m.statistics.paceLine', { percent: formatPercent(data.overall.percent), expected: formatPercent(data.overall.pace.expectedPercent) })}</T>
              )}
              <QueryView query={pace} loading={<Skeleton height={200} />}>
                {(points) => <PaceLines pace={points} label={t('dashboard.paceLabel', { month: formatMonthInline(month) })} />}
              </QueryView>
            </>
          ) : (
            <T size="sm" color="muted">
              {t('dashboard.paceNoBudget')}
            </T>
          )
        }
      </QueryView>
    </Card>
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
  const habits = useSpendingHabits(range)
  const mix = useAssetMix()
  const [group, setGroup] = useState<Group>('spending')
  const refresh = group === 'spending' ? [summary, categories, overTime, comparison] : group === 'habits' ? [habits] : [mix]

  return (
    <Screen refresh={refresh}>
      <Segmented
        label={t('m.statistics.groupLabel')}
        options={[
          { value: 'spending', label: t('m.statistics.groupSpending') },
          { value: 'habits', label: t('m.statistics.groupHabits') },
          { value: 'assets', label: t('m.statistics.groupAssets') },
        ]}
        value={group}
        onChange={setGroup}
      />
      {group !== 'assets' && (
        <>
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
        </>
      )}

      {group === 'habits' && <HabitsView habits={habits} />}
      {group === 'assets' && <AssetsView mix={mix} />}

      {group === 'spending' && (
        <>
          <Card>
            <QueryView query={summary} loading={<Skeleton height={48} />}>
              {(data) => (
                <View style={styles.kpis}>
                  <Kpi label={t('common.income')} value={`+ ${formatCompact(data.income)}`} color="income" change={data.change.income} upIsGood />
                  <Kpi label={t('common.expense')} value={`− ${formatCompact(data.expense)}`} color="expense" change={data.change.expense} upIsGood={false} />
                  <Kpi
                    label={t('statistics.difference')}
                    value={`${data.balance < 0 ? '− ' : '+ '}${formatCompact(Math.abs(data.balance))}`}
                    color="fg"
                    change={data.change.balance}
                    upIsGood
                  />
                  <Kpi
                    label={t('m.statistics.savingsRate')}
                    value={data.savingsRate === null ? '—' : formatPercent(data.savingsRate)}
                    color="fg"
                    note={
                      data.previous.savingsRate === null
                        ? t('m.statistics.noPrevious')
                        : t('m.statistics.savingsPrevious', { percent: formatPercent(data.previous.savingsRate) })
                    }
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
                    <T>{t('m.statistics.topCategory', { name: stats.items[0].category.name, percent: formatPercent(stats.items[0].percent) })}</T>
                    <CategoryDonut stats={stats} />
                    <CategoryStatList
                      stats={stats}
                      onPress={(item) => router.navigate({ pathname: '/transactions', params: { categoryId: item.category.id, type, from: range.from, to: range.to } })}
                    />
                    <T size="xs" color="muted">
                      {t('m.statistics.categoryHint')}
                    </T>
                  </>
                )
              }
            </QueryView>
          </Card>

          {preset === 'month' && <PaceCard />}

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
                  <T>
                    {t(data.granularity === 'day' ? 'm.statistics.averageDay' : 'm.statistics.averageMonth', { amount: formatMoney(data.average.expense) })}
                  </T>
                  <SeriesBars
                    points={data.points}
                    granularity={data.granularity}
                    series={series === 'both' ? ['income', 'expense'] : ['expense']}
                    label={series === 'both' ? t('statistics.incomeAndExpense') : t('statistics.overTimeLabel')}
                    average={data.average.expense}
                  />
                  <T size="xs" color="muted">
                    {t('m.statistics.tapHint')}
                  </T>
                </>
              )}
            </QueryView>
          </Card>
        </>
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  // Two by two; compact amounts so millions fit half a phone.
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpi: { flexBasis: '47%', flexGrow: 1, gap: 2, padding: 12, borderWidth: 1 },
  // The chip row scrolls edge to edge, past the screen's gutter.
  bleed: { marginHorizontal: -16 },
  presets: { gap: 8, paddingHorizontal: 16 },
  compareRow: { gap: 4, paddingVertical: 10 },
  compareName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Lined up under the name, past the icon.
  compareChange: { flexDirection: 'row', gap: 6, paddingLeft: 36 },
  compareTrack: { height: 6, marginLeft: 36, overflow: 'hidden' },
})
