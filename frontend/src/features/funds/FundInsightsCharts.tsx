import { useTranslation } from 'react-i18next'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ChartMode, FundPerformance, FundPortfolio, SectorGroup } from '../../api/types'
import { formatDate, formatMonth, formatMonthShort } from '../../lib/date'
import { formatNav, formatPercent } from '../../lib/money'

// The charts of the fund insights. Colours are theme tokens (themes.css); each chart is hidden from
// assistive tech and followed by the same numbers in a visually hidden table.

const TOOLTIP_STYLE = {
  background: 'var(--pop)',
  border: '1px solid var(--line)',
  borderRadius: 'var(--r-control)',
  color: 'var(--fg)',
  fontSize: 13,
}
const AXIS_TICK = { fill: 'var(--muted)', fontSize: 12 }

const LINE_COLORS = { fund: 'var(--series-1)', VNINDEX: 'var(--series-3)', VN30: 'var(--series-2)' } as const

const SECTOR_COLORS: Record<SectorGroup, string> = {
  FINANCE: 'var(--series-1)',
  REAL_ESTATE: 'var(--series-2)',
  CONSUMER_DISCRETIONARY: 'var(--series-3)',
  CASH: 'var(--series-4)',
  OTHER: 'var(--series-5)',
  INDUSTRIALS: 'var(--series-6)',
  MATERIALS: 'var(--series-7)',
  ENERGY: 'var(--series-8)',
  TECHNOLOGY: 'var(--series-9)',
  CONSUMER_STAPLES: 'var(--series-10)',
  UTILITIES: 'var(--series-11)',
}

type LineKey = keyof typeof LINE_COLORS

const signed = (percent: number) => `${percent > 0 ? '+' : ''}${formatPercent(percent, 2)}`

interface PriceChartProps {
  data: FundPerformance
  mode: ChartMode
  /** The fund code, the name of its line */
  code: string
  label: string
}

/** The fund's NAV, or its return next to the indexes', with each line's last value at the right edge. */
export function PriceChart({ data, mode, code, label }: PriceChartProps) {
  const { t } = useTranslation()
  const format = mode === 'NAV' ? formatNav : signed
  const lines: { key: LineKey; name: string }[] = [
    { key: 'fund', name: code },
    { key: 'VNINDEX', name: 'VN-Index' },
    { key: 'VN30', name: 'VN30' },
  ]
  const shown = lines.filter(({ key }) => data.points.some((point) => point[key] !== null))
  const last = data.points.length - 1
  return (
    <figure className="flex flex-col gap-2">
      <div className="h-64 w-full md:h-80" aria-hidden>
        <ResponsiveContainer>
          <LineChart data={data.points} margin={{ top: 8, right: mode === 'NAV' ? 96 : 76, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={formatDate} tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={48} />
            <YAxis
              tickFormatter={(value: number) => (mode === 'NAV' ? formatNav(value) : signed(value))}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={mode === 'NAV' ? 88 : 72}
              domain={['auto', 'auto']}
            />
            <Tooltip
              formatter={(value) => format(Number(value))}
              labelFormatter={(date) => formatDate(String(date))}
              contentStyle={TOOLTIP_STYLE}
            />
            {shown.map(({ key, name }) => (
              <Line
                key={key}
                dataKey={key}
                name={name}
                stroke={LINE_COLORS[key]}
                strokeWidth={key === 'fund' ? 2 : 1.5}
                dot={false}
                isAnimationActive={false}
                // Each line's last value, at the right edge.
                label={({ x, y, index, value }) =>
                  index === last && value !== undefined && value !== null ? (
                    <text x={Number(x) + 6} y={Number(y)} dy={4} fontSize={12} fill={LINE_COLORS[key]} className="tabular">
                      {format(Number(value))}
                    </text>
                  ) : (
                    <g />
                  )
                }
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* The legend carries each line's last value, which the reference shows at the right edge. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {shown.map(({ key, name }) => (
          <li key={key} className="flex items-center gap-2">
            <span className="h-0.5 w-4 rounded-pill" style={{ background: LINE_COLORS[key] }} aria-hidden />
            <span className="text-muted">{name}</span>
            <span className="tabular font-medium">{last >= 0 ? format(data.points[last][key] ?? 0) : '—'}</span>
          </li>
        ))}
      </ul>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fundInsights.chartDate')}</th>
              {shown.map(({ key, name }) => (
                <th key={key} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.points.map((point) => (
              <tr key={point.date}>
                <th scope="row">{formatDate(point.date)}</th>
                {shown.map(({ key }) => (
                  <td key={key}>{point[key] === null ? '—' : format(point[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

/** One stacked bar per report: the share of each sector group, adding up to 100%. */
export function SectorBars({ columns }: { columns: FundPortfolio['sectors'] }) {
  const { t } = useTranslation()
  const groups = (Object.keys(SECTOR_COLORS) as SectorGroup[]).filter((group) =>
    columns.some((column) => column.groups.some((g) => g.group === group)),
  )
  const rows = columns.map((column) => ({
    period: column.period,
    ...Object.fromEntries(column.groups.map((g) => [g.group, g.percent])),
  }))
  return (
    <figure className="flex flex-col gap-3">
      <div className="h-64 w-full md:h-80" aria-hidden>
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="period" tickFormatter={formatMonthShort} tick={AXIS_TICK} tickLine={false} axisLine={false} />
            {/* The groups add up to 100 in hundredths; summing them as floats can land a hair over. */}
            <YAxis domain={[0, 100]} allowDataOverflow ticks={[0, 25, 50, 75, 100]} tickFormatter={(value: number) => `${value}%`} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
            <Tooltip
              formatter={(value, name) => [formatPercent(Number(value), 2), t(`fundInsights.sector.${name as SectorGroup}`)]}
              labelFormatter={(period) => formatMonth(String(period))}
              contentStyle={TOOLTIP_STYLE}
              cursor={{ fill: 'var(--surface-2)' }}
            />
            {groups.map((group) => (
              <Bar key={group} dataKey={group} stackId="sectors" fill={SECTOR_COLORS[group]} maxBarSize={40} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {groups.map((group) => (
          <li key={group} className="flex items-center gap-2">
            <span className="size-2.5 rounded-pill" style={{ background: SECTOR_COLORS[group] }} aria-hidden />
            {t(`fundInsights.sector.${group}`)}
          </li>
        ))}
      </ul>
      <div className="sr-only">
        <table>
          <caption>{t('fundInsights.sectorsLabel')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fundInsights.sectorsPeriod')}</th>
              {groups.map((group) => (
                <th key={group} scope="col">
                  {t(`fundInsights.sector.${group}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr key={column.period}>
                <th scope="row">{formatMonth(column.period)}</th>
                {groups.map((group) => (
                  <td key={group}>{formatPercent(column.groups.find((g) => g.group === group)?.percent ?? 0, 2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
