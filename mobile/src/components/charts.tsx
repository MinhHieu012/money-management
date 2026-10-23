import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Circle, Polyline } from 'react-native-svg'
import type { CategoryStats, Granularity, SeriesPoint, SpendingPace } from '../api/types'
import { formatDate, formatDayShort, formatMonth, formatMonthShort } from '../lib/date'
import { formatCompact, formatMoney } from '../lib/money'
import { useTheme } from '../lib/theme'
import { T } from './ui'

// Charts sized for a phone. They only draw what the statistics API returned: no totals or
// percentages are computed here.

const CHART_HEIGHT = 150

type Series = 'income' | 'expense'

interface SeriesBarsProps {
  points: SeriesPoint[]
  granularity: Granularity
  series: readonly Series[]
  /** What the chart shows, for screen readers */
  label: string
  /** The API's average per period, drawn as a dashed line across the bars */
  average?: number
}

/**
 * Bars over time. A phone has no hover, so tapping a bar selects it and its amounts are
 * written out above the chart. Only the first, middle and last periods are labelled on the
 * axis, so labels can never overlap however many bars there are.
 */
export function SeriesBars({ points, granularity, series, label, average }: SeriesBarsProps) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const [picked, setPicked] = useState<string | null>(null)

  const max = Math.max(0, ...points.flatMap((point) => series.map((key) => point[key])))
  if (points.length === 0 || max === 0) {
    return (
      <T size="sm" color="muted" style={styles.empty}>
        {t('m.statistics.noData')}
      </T>
    )
  }

  // Until a bar is tapped, the latest period that has something to show is selected.
  const selected =
    points.find((point) => point.period === picked) ??
    points.findLast((point) => series.some((key) => point[key] > 0)) ??
    points[points.length - 1]
  const long = (period: string) => (granularity === 'day' ? formatDate(period) : formatMonth(period))
  const short = (period: string) => (granularity === 'day' ? formatDayShort(period) : formatMonthShort(period))
  const colors = { income: c.income, expense: c.expense }
  const names = { income: t('common.income'), expense: t('common.expense') }
  const describe = (point: SeriesPoint) =>
    `${long(point.period)}: ${series.map((key) => `${names[key]} ${formatMoney(point[key])}`).join(', ')}`
  const axis = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])]

  return (
    <View style={styles.gap}>
      <View accessibilityLiveRegion="polite">
        <T size="sm" weight="600">
          {long(selected.period)}
        </T>
        <View style={styles.legend}>
          {series.map((key) => (
            <View key={key} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: colors[key], borderRadius: r.pill }]} />
              <T size="sm" color="muted">
                {names[key]}
              </T>
              <T size="sm" weight="600" tabular>
                {formatMoney(selected[key])}
              </T>
            </View>
          ))}
        </View>
      </View>

      <View
        accessibilityLabel={`${label}. ${t('m.statistics.chartSummary', { count: points.length, max: formatMoney(max) })}`}
        style={[styles.plot, { borderColor: c.line }]}
      >
        <T size="xs" color="muted" tabular style={styles.maxLabel}>
          {formatCompact(max)}
        </T>
        {average !== undefined && average > 0 && (
          <View pointerEvents="none" style={[styles.average, { bottom: (average / max) * CHART_HEIGHT, borderColor: c.fg }]} />
        )}
        {points.map((point) => {
          const active = point.period === selected.period
          return (
            <Pressable
              key={point.period}
              accessibilityRole="button"
              accessibilityLabel={describe(point)}
              accessibilityState={{ selected: active }}
              onPress={() => setPicked(point.period)}
              style={[styles.column, active && { backgroundColor: c.surface2 }]}
            >
              {series.map((key) => (
                <View
                  key={key}
                  style={{
                    flex: 1,
                    maxWidth: 28,
                    // A non-zero amount always shows at least a sliver.
                    height: point[key] === 0 ? 0 : Math.max(2, (point[key] / max) * CHART_HEIGHT),
                    backgroundColor: colors[key],
                    borderTopLeftRadius: Math.min(r.inner, 4),
                    borderTopRightRadius: Math.min(r.inner, 4),
                    opacity: active ? 1 : 0.75,
                  }}
                />
              ))}
            </Pressable>
          )
        })}
      </View>

      <View style={styles.axis}>
        {axis.map((index) => (
          <T key={index} size="xs" color="muted" tabular>
            {short(points[index].period)}
          </T>
        ))}
      </View>
    </View>
  )
}

type PaceKey = 'spent' | 'budget' | 'projected'

/**
 * A month's spending added up day by day, next to its overall budget spent evenly and, from
 * today, spending the daily allowance. The latest figures are written out under it.
 */
export function PaceLines({ pace, label }: { pace: SpendingPace; label: string }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const [width, setWidth] = useState(0)
  const values = pace.points.flatMap((point) => [point.spent, point.budget, point.projected]).filter((value): value is number => value !== null)
  const max = Math.max(0, ...values)
  if (max === 0) {
    return (
      <T size="sm" color="muted" style={styles.empty}>
        {t('m.statistics.noData')}
      </T>
    )
  }
  const last = pace.points.length - 1
  const line = (key: PaceKey) =>
    pace.points
      .flatMap((point, index) => {
        const value = point[key]
        return value === null ? [] : [`${(index / last) * width},${CHART_HEIGHT - (value / max) * CHART_HEIGHT}`]
      })
      .join(' ')
  const spent = pace.points.findLast((point) => point.spent !== null)?.spent ?? 0
  const lines: { key: PaceKey; name: string; value?: string; color: string; dash?: string; width: number }[] = [
    { key: 'spent', name: t('dashboard.paceSpent'), value: formatMoney(spent), color: c.expense, width: 2.5 },
    ...(pace.budget === null ? [] : [{ key: 'budget' as const, name: t('dashboard.paceBudget'), value: formatMoney(pace.budget), color: c.muted, width: 1.5 }]),
    // Nothing is left to spend once the budget is gone over: a line at 0 a day would say nothing.
    ...(pace.dailyAllowance === null || pace.dailyAllowance === 0
      ? []
      : [{ key: 'projected' as const, name: t('dashboard.paceProjected', { amount: formatMoney(pace.dailyAllowance) }), color: c.fg, dash: '5 4', width: 1.5 }]),
  ]
  return (
    <View style={styles.gap}>
      <View
        accessible
        accessibilityLabel={`${label}. ${lines.map((item) => [item.name, item.value].filter(Boolean).join(' ')).join(', ')}`}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.lines, { borderColor: c.line }]}
      >
        <T size="xs" color="muted" tabular style={styles.maxLabel}>
          {formatCompact(max)}
        </T>
        {width > 0 && (
          <Svg width={width} height={CHART_HEIGHT}>
            {lines.map((item) => (
              <Polyline key={item.key} points={line(item.key)} fill="none" stroke={item.color} strokeWidth={item.width} strokeDasharray={item.dash} />
            ))}
          </Svg>
        )}
      </View>
      <View style={styles.axis}>
        <T size="xs" color="muted" tabular>
          {formatDayShort(pace.points[0].date)}
        </T>
        <T size="xs" color="muted" tabular>
          {formatDayShort(pace.points[last].date)}
        </T>
      </View>
      <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {lines.map((item) => (
          <View key={item.key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: item.color, borderRadius: r.pill }]} />
            <T size="sm" color="muted">
              {item.name}
            </T>
            {item.value && (
              <T size="sm" weight="600" tabular>
                {item.value}
              </T>
            )}
          </View>
        ))}
      </View>
    </View>
  )
}

const DONUT_SIZE = 148
const DONUT_STROKE = 22

export interface DonutSlice {
  key: string
  /** Share of the whole, 0 to 100 */
  percent: number
  color: string
}

/** Share of each category as a ring. The same figures are listed as text next to it by the caller. */
export function CategoryDonut({ stats }: { stats: CategoryStats }) {
  const { t } = useTranslation()
  const slices = stats.items.map((item) => ({ key: String(item.category.id), percent: item.percent, color: item.category.color }))
  return <Donut slices={slices} label={t('statistics.chartTotal')} total={stats.total} />
}

/** Shares as a ring with a label and the total in the middle. The caller lists the same figures as text. */
export function Donut({ slices, label, total }: { slices: DonutSlice[]; label: string; total: number }) {
  const { c } = useTheme()
  const radius = (DONUT_SIZE - DONUT_STROKE) / 2
  const circumference = 2 * Math.PI * radius
  // Each segment starts where the ones before it end.
  const starts = slices.map((_, index) => slices.slice(0, index).reduce((sum, item) => sum + item.percent, 0))
  return (
    <View style={styles.donut} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={DONUT_SIZE} height={DONUT_SIZE} style={styles.donutSvg}>
        <Circle cx={DONUT_SIZE / 2} cy={DONUT_SIZE / 2} r={radius} stroke={c.surface2} strokeWidth={DONUT_STROKE} fill="none" />
        {slices.map((item, index) => {
          const length = (item.percent / 100) * circumference
          const dashOffset = -(starts[index] / 100) * circumference
          return (
            <Circle
              key={item.key}
              cx={DONUT_SIZE / 2}
              cy={DONUT_SIZE / 2}
              r={radius}
              stroke={item.color}
              strokeWidth={DONUT_STROKE}
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={dashOffset}
              fill="none"
            />
          )
        })}
      </Svg>
      <View style={styles.donutCenter}>
        <T size="xs" color="muted">
          {label}
        </T>
        <T weight="700" tabular>
          {formatCompact(total)}
        </T>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  empty: { textAlign: 'center', paddingVertical: 24 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 2, marginTop: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10 },
  average: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.6 },
  plot: { height: CHART_HEIGHT + 20, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1, paddingTop: 20 },
  maxLabel: { position: 'absolute', top: 0, left: 0 },
  lines: { height: CHART_HEIGHT + 20, justifyContent: 'flex-end', borderBottomWidth: 1, paddingTop: 20 },
  swatch: { width: 14, height: 3 },
  column: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 1, paddingHorizontal: 1 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  donut: { width: DONUT_SIZE, height: DONUT_SIZE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  // The ring starts at twelve o'clock.
  donutSvg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  donutCenter: { alignItems: 'center' },
})
