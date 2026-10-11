import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CategoryStats, Granularity, SeriesPoint } from '../api/types'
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

/** Donut of spending per category with the total in the middle. Pair it with a text list of the same data. */
export function CategoryDonut({ stats }: { stats: CategoryStats }) {
  const { t } = useTranslation()
  const data = stats.items.map((item) => ({
    name: item.category.name,
    value: item.amount,
    fill: item.category.color,
  }))
  return (
    <div className="relative mx-auto aspect-square w-full max-w-44 @md:max-w-56" aria-hidden>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false} />
          <Tooltip formatter={(value) => formatMoney(Number(value))} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: 'var(--fg)' }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted">{t('statistics.chartTotal')}</span>
        <span className="tabular text-lg font-bold">{formatCompact(stats.total)}</span>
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
}

/** Bars per day or month. A visually hidden table carries the same numbers for assistive tech. */
export function SeriesChart({ points, granularity, series, label }: SeriesChartProps) {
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
