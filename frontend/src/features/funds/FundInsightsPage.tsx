import clsx from 'clsx'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { useFund, useFundInsightSources, useFundMetrics, useFundPerformance, useFundPortfolio } from '../../api/hooks'
import type { ActivityRow, ChartMode, ChartRange, FundMetrics, FundPortfolio, IndexCode, MetricsWindow, ReturnStats } from '../../api/types'
import { Button, Card, CardTitle, EmptyState, Field, Input, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import { formatDate, formatMonth, formatMonthInline } from '../../lib/date'
import { formatMoney, formatNumber, formatPercent, formatUnits } from '../../lib/money'
import { PriceChart, SectorBars } from './FundInsightsCharts'

// Fund insights: the fund's price against VN-Index and VN30, what its monthly reports say it
// bought, sold and holds, and its return and risk. Every figure comes from the API; this page
// downloads the public sources through the hooks and shows what comes back.

type Tab = 'overview' | 'holdings' | 'metrics'
type Sources = ReturnType<typeof useFundInsightSources>

const RANGES: ChartRange[] = ['1M', '3M', 'YTD', '1Y', '3Y', '5Y', 'ALL']
const WINDOWS: MetricsWindow[] = ['1Y', '3Y', '5Y']
const INDEXES: { code: IndexCode; name: string }[] = [
  { code: 'VNINDEX', name: 'VN-Index' },
  { code: 'VN30', name: 'VN30' },
]

export function FundInsightsPage() {
  const { t } = useTranslation()
  const fundId = Number(useParams().id)
  const fund = useFund(fundId)
  const code = fund.data?.code
  const sources = useFundInsightSources(code)
  const [tab, setTab] = useState<Tab>('overview')
  const [period, setPeriod] = useState<string | null>(null)
  const portfolio = useFundPortfolio(fundId, code, sources, period)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    try {
      await sources.refresh()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <PageHeader
        title={t('fundInsights.title', { code: code ?? '' })}
        description={fund.data?.name}
        actions={
          <Link to="/funds" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4 md:min-h-0">
            <ArrowLeft className="size-4" aria-hidden />
            {t('fundInsights.back')}
          </Link>
        }
      />
      <QueryView query={fund} loading={<Skeleton className="h-96" />}>
        {(data) => (
          <>
            <Segmented
              label={t('fundInsights.tabs')}
              value={tab}
              onChange={setTab}
              className="self-start"
              options={[
                { value: 'overview', label: t('fundInsights.tabOverview') },
                { value: 'holdings', label: t('fundInsights.tabHoldings') },
                { value: 'metrics', label: t('fundInsights.tabMetrics') },
              ]}
            />
            <SourcesLine sources={sources} tab={tab} refreshing={refreshing} onRefresh={() => void refresh()} />
            {tab === 'overview' && (
              <>
                <PriceCard fundId={fundId} code={data.code} sources={sources} />
                <PortfolioView sources={sources} portfolio={portfolio}>
                  {(result) => <Overview portfolio={result} />}
                </PortfolioView>
              </>
            )}
            {tab === 'holdings' && (
              <Card>
                <PortfolioView sources={sources} portfolio={portfolio}>
                  {(result) => <HoldingsTable portfolio={result} onPeriod={setPeriod} />}
                </PortfolioView>
              </Card>
            )}
            {tab === 'metrics' && <MetricsCard fundId={fundId} code={data.code} sources={sources} />}
          </>
        )}
      </QueryView>
    </div>
  )
}

/** When the sources a tab reads were last checked, why one failed, and a button to check again. */
function SourcesLine({ sources, tab, refreshing, onRefresh }: { sources: Sources; tab: Tab; refreshing: boolean; onRefresh: () => void }) {
  const { t } = useTranslation()
  const reports = sources.reports.data
  const all = [
    { name: t('fundInsights.sourceNavs'), tabs: ['overview', 'metrics'], checkedOn: sources.navs.data?.cache?.checkedOn, error: sources.navs.data?.error },
    { name: t('fundInsights.sourceIndexes'), tabs: ['overview', 'metrics'], checkedOn: sources.indexes.data?.cache?.checkedOn, error: sources.indexes.data?.error },
    {
      name: t('fundInsights.sourceReports'),
      tabs: ['overview', 'holdings'],
      checkedOn: reports?.cache.checkedOn,
      error: reports?.error ?? (sources.reports.error ? sources.reports.error.message : null),
    },
  ].filter((source) => source.tabs.includes(tab))
  const days = all.map((source) => source.checkedOn).filter((day): day is string => day !== undefined)
  const oldest = days.sort()[0]
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 text-sm text-muted" aria-live="polite">
        {oldest && <p>{t('fundInsights.updated', { date: formatDate(oldest) })}</p>}
        {all
          .filter((source) => source.error)
          .map((source) => (
            <p key={source.name} className="text-warning">
              {t('fundInsights.sourceFailed', { source: source.name, reason: source.error })}
            </p>
          ))}
      </div>
      <Button size="sm" loading={refreshing} onClick={onRefresh} className="max-sm:w-full">
        {!refreshing && <RefreshCw className="size-4" aria-hidden />}
        {t('fundInsights.refresh')}
      </Button>
    </div>
  )
}

// ---- Price ---------------------------------------------------------------------

/** Radio chips for the ranges; a range longer than the history is disabled. */
function RangeChips({ value, usable, onChange }: { value: ChartRange | null; usable: ChartRange[]; onChange: (range: ChartRange) => void }) {
  const { t } = useTranslation()
  const name = useId()
  return (
    <fieldset className="inline-flex max-w-full min-w-0 overflow-x-auto rounded-xl bg-surface-2 p-1">
      <legend className="sr-only">{t('fundInsights.ranges')}</legend>
      {RANGES.map((range) => (
        <label
          key={range}
          className="relative flex min-h-10 cursor-pointer items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted transition has-checked:bg-surface has-checked:text-fg has-checked:shadow-control has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-ring md:min-h-0"
        >
          <input type="radio" className="sr-only" name={name} checked={range === value} disabled={!usable.includes(range)} onChange={() => onChange(range)} />
          {t(`fundInsights.range.${range}`)}
        </label>
      ))}
    </fieldset>
  )
}

function PriceCard({ fundId, code, sources }: { fundId: number; code: string; sources: Sources }) {
  const { t } = useTranslation()
  const [range, setRange] = useState<ChartRange | { from: string; to: string } | null>(null)
  const [mode, setMode] = useState<ChartMode>('PERCENT')
  const [compare, setCompare] = useState<IndexCode[]>(['VNINDEX', 'VN30'])
  const performance = useFundPerformance(fundId, sources, { range, mode, compare })
  const indexes = sources.indexes.data
  const noIndexes = indexes !== undefined && indexes.cache === null
  const compareNote = mode === 'NAV' ? t('fundInsights.compareNavMode') : noIndexes ? t('fundInsights.compareFailed', { reason: indexes.error }) : null

  const setDay = (side: 'from' | 'to', day: string, current: { from: string | null; to: string | null }) => {
    const next = { from: current.from ?? day, to: current.to ?? day, [side]: day }
    if (day && next.from <= next.to) setRange(next)
  }

  return (
    <Card>
      <CardTitle>{t('fundInsights.priceTitle')}</CardTitle>
      <QueryView query={performance} loading={<Skeleton className="h-80" />}>
        {(data) =>
          !data.hasHistory ? (
            <EmptyState title={t('fundInsights.noNav')} description={t('fundInsights.noNavDescription')} />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <RangeChips value={range === null ? data.defaultRange : typeof range === 'string' ? range : null} usable={data.ranges} onChange={setRange} />
                <Segmented
                  label={t('fundInsights.mode')}
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'PERCENT', label: t('fundInsights.modePercent') },
                    { value: 'NAV', label: t('fundInsights.modeNav') },
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
                <Field label={t('fundInsights.from')}>
                  {(control) => <Input {...control} type="date" value={data.from ?? ''} onChange={(event) => setDay('from', event.target.value, data)} />}
                </Field>
                <Field label={t('fundInsights.to')}>
                  {(control) => <Input {...control} type="date" value={data.to ?? ''} onChange={(event) => setDay('to', event.target.value, data)} />}
                </Field>
              </div>
              <fieldset className="flex flex-wrap items-center gap-x-4">
                <legend className="sr-only">{t('fundInsights.compare')}</legend>
                <span className="text-sm text-muted" aria-hidden>
                  {t('fundInsights.compare')}
                </span>
                {INDEXES.map(({ code: index, name }) => (
                  <label key={index} className="flex min-h-11 items-center gap-2 text-sm has-disabled:opacity-50 md:min-h-9">
                    <input
                      type="checkbox"
                      className="size-4 accent-current"
                      checked={compare.includes(index)}
                      disabled={compareNote !== null}
                      onChange={(event) => setCompare((codes) => (event.target.checked ? [...codes, index] : codes.filter((c) => c !== index)))}
                    />
                    {name}
                  </label>
                ))}
                {compareNote && <p className="w-full text-sm text-muted">{compareNote}</p>}
              </fieldset>
              {data.from && data.to && (
                <p className="tabular text-sm text-muted">{t('fundInsights.period', { from: formatDate(data.from), to: formatDate(data.to) })}</p>
              )}
              {data.points.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">{t('fundInsights.noPoints')}</p>
              ) : (
                <PriceChart
                  data={data}
                  mode={mode}
                  code={code}
                  label={t('fundInsights.chartLabel', { code, from: formatDate(data.from!), to: formatDate(data.to!) })}
                />
              )}
            </div>
          )
        }
      </QueryView>
    </Card>
  )
}

// ---- Portfolio -----------------------------------------------------------------

/** The reports kept on this device, then what the API works out from them, or that the source has no report of the fund. */
function PortfolioView({ sources, portfolio, children }: { sources: Sources; portfolio: ReturnType<typeof useFundPortfolio>; children: (data: FundPortfolio) => ReactNode }) {
  const { t } = useTranslation()
  return (
    <QueryView query={sources.reports} loading={<Skeleton className="h-64" />}>
      {() => (
        <QueryView query={portfolio} loading={<Skeleton className="h-64" />}>
          {(data) =>
            data.periods.length === 0 ? <EmptyState title={t('fundInsights.noReports')} description={t('fundInsights.noReportsDescription')} /> : children(data)
          }
        </QueryView>
      )}
    </QueryView>
  )
}

/** A table whose cells line up with numbers on the right; it scrolls inside its box, never the page. */
function Table({ head, rows, sticky = false }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; sticky?: boolean }) {
  const first = clsx('py-2 pr-3 text-left', sticky && 'sticky left-0 z-10 bg-surface')
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted">
            {head.map((label, index) => (
              <th key={label} scope="col" className={clsx('font-medium', index === 0 ? first : 'py-2 pl-3 text-right whitespace-nowrap')}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-line">
              {row.cells.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row" className={clsx('font-medium', first)}>
                    {cell}
                  </th>
                ) : (
                  <td key={index} className="tabular py-2 pl-3 text-right whitespace-nowrap">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ActivityCard({ title, rows, tone, note }: { title: string; rows: ActivityRow[] | null; tone?: 'income' | 'expense'; note?: string }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && <p className="-mt-3 mb-3 text-sm text-muted">{note}</p>}
      {rows === null ? (
        <p className="text-sm text-muted">{t('fundInsights.notEnough')}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">{t('fundInsights.noneChanged')}</p>
      ) : (
        <Table
          head={[t('fundInsights.ticker'), t('fundInsights.class'), t('fundInsights.units'), t('fundInsights.weight')]}
          rows={rows.map((row) => ({
            key: row.ticker,
            cells: [
              row.ticker,
              t(`funds.assetClass.${row.assetClass}`),
              <span key="units" className={clsx(tone === 'income' && 'text-income', tone === 'expense' && 'text-expense')}>{formatNumber(row.units)}</span>,
              formatPercent(row.percent, 2),
            ],
          }))}
        />
      )}
    </Card>
  )
}

function Overview({ portfolio }: { portfolio: FundPortfolio }) {
  const { t } = useTranslation()
  const activity = portfolio.activity!
  // Said only when months are missing between the two reports (R14).
  const note = activity.gap && activity.comparedTo ? t('fundInsights.comparedTo', { month: formatMonthInline(activity.comparedTo) }) : undefined
  return (
    <>
      <section className="flex flex-col gap-3" aria-labelledby="fund-activity">
        <div>
          <h2 id="fund-activity" className="deco-heading text-base font-semibold">
            {t('fundInsights.activityTitle')}
          </h2>
          <p className="text-sm text-muted">{formatMonth(activity.period)}</p>
        </div>
        <div className="grid gap-3 md:gap-4 lg:grid-cols-3">
          <ActivityCard title={t('fundInsights.buysTitle')} rows={activity.buys} tone="income" note={note} />
          <ActivityCard title={t('fundInsights.sellsTitle')} rows={activity.sells} tone="expense" note={note} />
          <ActivityCard title={t('fundInsights.topTitle')} rows={activity.top} />
        </div>
      </section>
      <Card>
        <CardTitle>{t('fundInsights.sectorsTitle')}</CardTitle>
        <SectorBars columns={portfolio.sectors} />
      </Card>
    </>
  )
}

function HoldingsTable({ portfolio, onPeriod }: { portfolio: FundPortfolio; onPeriod: (period: string) => void }) {
  const { t } = useTranslation()
  const holdings = portfolio.holdings!
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('fundInsights.holdingsPeriod')} className="sm:max-w-xs">
        {(control) => (
          <Select {...control} value={holdings.period} onChange={(event) => onPeriod(event.target.value)}>
          {portfolio.periods.map((period) => (
            <option key={period} value={period}>
              {formatMonth(period)}
            </option>
          ))}
        </Select>
        )}
      </Field>
      <Table
        sticky
        head={[
          t('fundInsights.ticker'),
          t('fundInsights.holdingsName'),
          t('fundInsights.holdingsSector'),
          t('fundInsights.class'),
          t('fundInsights.units'),
          t('fundInsights.holdingsValue'),
          t('fundInsights.holdingsShare'),
          t('fundInsights.holdingsChange'),
        ]}
        rows={holdings.rows.map((row, index) => ({
          key: `${row.ticker}-${index}`,
          cells: [
            row.ticker,
            <span key="name" className="block max-w-56 truncate text-left text-muted">{row.name ?? '—'}</span>,
            t(`fundInsights.sector.${row.group}`),
            t(`funds.assetClass.${row.assetClass}`),
            formatNumber(row.units),
            formatMoney(row.value),
            formatPercent(row.percent, 2),
            row.change === null ? '—' : `${row.change > 0 ? '+' : ''}${formatUnits(row.change)}`,
          ],
        }))}
      />
    </div>
  )
}

// ---- Metrics -------------------------------------------------------------------

function MetricsCard({ fundId, code, sources }: { fundId: number; code: string; sources: Sources }) {
  const { t } = useTranslation()
  const metrics = useFundMetrics(fundId, sources)
  const [span, setSpan] = useState<MetricsWindow>('1Y')
  return (
    <Card>
      <CardTitle>{t('fundInsights.tabMetrics')}</CardTitle>
      <QueryView query={metrics} loading={<Skeleton className="h-64" />}>
        {(data) =>
          !data.hasHistory ? (
            <EmptyState title={t('fundInsights.noNav')} description={t('fundInsights.noNavDescription')} />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Segmented label={t('fundInsights.windows')} value={span} onChange={setSpan} options={WINDOWS.map((w) => ({ value: w, label: w }))} />
                {data.asOf && <p className="text-sm text-muted">{t('fundInsights.asOf', { date: formatDate(data.asOf) })}</p>}
              </div>
              <MetricsTable code={code} window={data.windows[span]} />
            </div>
          )
        }
      </QueryView>
    </Card>
  )
}

const percentOrDash = (value: number | null | undefined) => (value === null || value === undefined ? '—' : formatPercent(value, 2))
const ratioOrDash = (value: number | null) => (value === null ? '—' : formatNumber(value))

function MetricsTable({ code, window }: { code: string; window: FundMetrics['windows'][MetricsWindow] }) {
  const { t } = useTranslation()
  const stat = (key: keyof ReturnStats) => [window.fund?.[key], window.VNINDEX?.[key], window.VN30?.[key]].map(percentOrDash)
  const rows: { key: string; name: string; hint: string; cells: string[] }[] = [
    { key: 'total', name: t('fundInsights.metricTotal'), hint: t('fundInsights.metricTotalHint'), cells: stat('totalReturn') },
    { key: 'annual', name: t('fundInsights.metricAnnual'), hint: t('fundInsights.metricAnnualHint'), cells: stat('annualReturn') },
    { key: 'volatility', name: t('fundInsights.metricVolatility'), hint: t('fundInsights.metricVolatilityHint'), cells: stat('volatility') },
    { key: 'drawdown', name: t('fundInsights.metricDrawdown'), hint: t('fundInsights.metricDrawdownHint'), cells: stat('maxDrawdown') },
    { key: 'beta', name: t('fundInsights.metricBeta'), hint: t('fundInsights.metricBetaHint'), cells: [ratioOrDash(window.beta), '—', '—'] },
    {
      key: 'correlation',
      name: t('fundInsights.metricCorrelation'),
      hint: t('fundInsights.metricCorrelationHint'),
      cells: [ratioOrDash(window.correlation), '—', '—'],
    },
  ]
  return (
    <Table
      sticky
      head={[t('fundInsights.metric'), `${t('fundInsights.fund')} ${code}`, 'VN-Index', 'VN30']}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          <span key="name" className="block min-w-44 max-w-72">
            {row.name}
            <span className="block text-xs font-normal text-muted">{row.hint}</span>
          </span>,
          ...row.cells,
        ],
      }))}
    />
  )
}
