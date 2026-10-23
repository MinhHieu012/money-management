import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CategoryStats, Granularity, SeriesPoint, SpendingPace } from '../api/types'
import { formatDate, formatDayShort, formatMonth, formatMonthShort } from '../lib/date'
import { formatCompact, formatMoney } from '../lib/money'
import { THEMES, useTheme } from '../lib/theme'

// Colours, radius and type come from the CSS variables in themes.css, so charts follow the theme.
// The one value Recharts needs as a number, the bar radius, comes from the theme registry.
const TOOLTIP_STYLE = {
  background: 'var(--pop)',
  border: '1px solid var(--line)',
  borderRadius: 'var(--r-control)',
  color: 'var(--fg)',
  fontSize: 13,
}
const AXIS_TICK = { fill: 'var(--muted)', fontSize: 12 }
const SERIES = {
  income: { name: 'common.income', color: 'var(--income)' },
  expense: { name: 'common.expense', color: 'var(--expense)' },
} as const

const shortLabel = (granularity: Granularity) => (granularity === 'day' ? formatDayShort : formatMonthShort)
const longLabel = (granularity: Granularity) => (granularity === 'day' ? formatDate : formatMonth)

export interface DonutSlice {
  name: string
  /** An amount in VND */
  value: number
  /** A colour, or a `var(--token)` */
  fill: string
}

/** Donut of spending per category with the total in the middle. Pair it with a text list of the same data. */
export function CategoryDonut({ stats }: { stats: CategoryStats }) {
  const { t } = useTranslation()
  const slices = stats.items.map((item) => ({ name: item.category.name, value: item.amount, fill: item.category.color }))
  return <Donut slices={slices} label={t('statistics.chartTotal')} total={stats.total} />
}

/** Donut of amounts with a label and the total in the middle. Pair it with a text list of the same data. */
export function Donut({ slices, label, total }: { slices: DonutSlice[]; label: string; total: number }) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-44 @md:max-w-56" aria-hidden>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false} />
          <Tooltip formatter={(value) => formatMoney(Number(value))} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: 'var(--fg)' }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted">{label}</span>
        <span className="tabular text-lg font-bold">{formatCompact(total)}</span>
      </div>
    </div>
  )
}

interface SeriesChartProps {
  points: SeriesPoint[]
  granularity: Granularity
  /** Which series to draw */
  series: readonly ('income' | 'expense')[]
  /** Describes the chart for screen readers; the same data follows as a table */
  label: string
  /** The API's average per period, drawn as a dashed line across the bars */
  average?: number
}

/** Bars per day or month. A visually hidden table carries the same numbers for assistive tech. */
export function SeriesChart({ points, granularity, series, label, average }: SeriesChartProps) {
  const { t } = useTranslation()
  const { barRadius } = THEMES[useTheme().theme].chart
  const short = shortLabel(granularity)
  const long = longLabel(granularity)
  return (
    <figure>
      <div className="h-52 w-full md:h-64" aria-hidden>
        <ResponsiveContainer>
          <BarChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="period" tickFormatter={short} tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={12} />
            <YAxis tickFormatter={formatCompact} tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} />
            <Tooltip
              formatter={(value) => formatMoney(Number(value))}
              labelFormatter={(period) => long(String(period))}
              contentStyle={TOOLTIP_STYLE}
              cursor={{ fill: 'var(--surface-2)' }}
            />
            {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />}
            {series.map((key) => (
              <Bar key={key} dataKey={key} name={t(SERIES[key].name)} fill={SERIES[key].color} radius={[barRadius, barRadius, 0, 0]} maxBarSize={32} isAnimationActive={false} />
            ))}
            {average !== undefined && average > 0 && <ReferenceLine y={average} stroke="var(--fg)" strokeDasharray="4 4" strokeOpacity={0.6} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{t('statistics.chartPeriod')}</th>
            {series.map((key) => (
              <th key={key} scope="col">
                {t(SERIES[key].name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.period}>
              <th scope="row">{long(point.period)}</th>
              {series.map((key) => (
                <td key={key}>{formatMoney(point[key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/**
 * A month's spending added up day by day, next to its budget spent evenly and, from today,
 * spending the daily allowance. One large day bends the line instead of flattening every
 * other day as bars would. A visually hidden table carries the same numbers.
 */
export function PaceChart({ pace, label }: { pace: SpendingPace; label: string }) {
  const { t } = useTranslation()
  const all: { key: 'spent' | 'budget' | 'projected'; name: string; color: string; dash?: string; width: number }[] = [
    { key: 'spent', name: t('dashboard.paceSpent'), color: 'var(--expense)', width: 2.5 },
    { key: 'budget', name: t('dashboard.paceBudget'), color: 'var(--muted)', width: 1.5 },
    { key: 'projected', name: t('dashboard.paceProjected', { amount: formatMoney(pace.dailyAllowance ?? 0) }), color: 'var(--fg)', dash: '5 4', width: 1.5 },
  ]
  // The budget needs an overall budget; the allowance also needs the month to be under way.
  const lines = all.filter(({ key }) => key === 'spent' || (key === 'budget' ? pace.budget !== null : pace.dailyAllowance !== null))
  const shown = (point: SpendingPace['points'][number]) => lines.some(({ key }) => point[key] !== null)
  return (
    <figure>
      <div className="h-52 w-full md:h-64" aria-hidden>
        <ResponsiveContainer>
          <LineChart data={pace.points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={formatDayShort} tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis tickFormatter={formatCompact} tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} />
            <Tooltip formatter={(value) => formatMoney(Number(value))} labelFormatter={(date) => formatDate(String(date))} contentStyle={TOOLTIP_STYLE} />
            {lines.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 13 }} />}
            {lines.map(({ key, name, color, dash, width }) => (
              <Line key={key} dataKey={key} name={name} stroke={color} strokeDasharray={dash} strokeWidth={width} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* A table cannot shrink to the 1px of sr-only, so a box that can clips it. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{t('statistics.chartPeriod')}</th>
              {lines.map(({ key, name }) => (
                <th key={key} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pace.points.filter(shown).map((point) => (
              <tr key={point.date}>
                <th scope="row">{formatDate(point.date)}</th>
                {lines.map(({ key }) => (
                  <td key={key}>{point[key] === null ? '—' : formatMoney(point[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
