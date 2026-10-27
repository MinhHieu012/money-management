import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { useFundInsightSources } from '../api/hooks'
import { useFundMetrics, useFundPerformance, useFundPortfolio } from '../api/hooks'
import type { ActivityRow, ChartMode, ChartRange, FundMetrics, FundPortfolio, IndexCode, MetricsWindow, ReturnStats } from '../api/types'
import { formatDate, formatMonth, formatMonthInline } from '../lib/date'
import { formatMoney, formatNumber, formatPercent, formatUnits } from '../lib/money'
import { PriceLines, SectorStack } from './charts'
import { DateField } from './DateField'
import { Card, CardTitle, Chip, Chips, EmptyState, ListSkeleton, QueryView, Segmented, T } from './ui'
import { useTheme } from '../lib/theme'

// Fund insights: the fund's price against VN-Index and VN30, what its monthly reports say it
// bought, sold and holds, and its return and risk. Every figure comes from the API; the
// screen pulls the public sources through the hooks and shows what comes back.

type Tab = 'overview' | 'holdings' | 'metrics'
type Sources = ReturnType<typeof useFundInsightSources>

const RANGES: ChartRange[] = ['1M', '3M', 'YTD', '1Y', '3Y', '5Y', 'ALL']
const WINDOWS: MetricsWindow[] = ['1Y', '3Y', '5Y']
const INDEXES: { code: IndexCode; name: string }[] = [
  { code: 'VNINDEX', name: 'VN-Index' },
  { code: 'VN30', name: 'VN30' },
]

export function FundInsights({ fundId, code, sources }: { fundId: number; code: string; sources: Sources }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('overview')
  const [period, setPeriod] = useState<string | null>(null)
  const portfolio = useFundPortfolio(fundId, code, sources, period)
  return (
    <>
      <Segmented
        label={t('fundInsights.tabs')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: t('fundInsights.tabOverview') },
          { value: 'holdings', label: t('fundInsights.tabHoldings') },
          { value: 'metrics', label: t('fundInsights.tabMetrics') },
        ]}
      />
      <SourcesLine sources={sources} tab={tab} />
      {tab === 'overview' && (
        <>
          <PriceCard fundId={fundId} code={code} sources={sources} />
          <PortfolioView sources={sources} portfolio={portfolio}>
            {(data) => <Overview portfolio={data} />}
          </PortfolioView>
        </>
      )}
      {tab === 'holdings' && (
        <Card>
          <PortfolioView sources={sources} portfolio={portfolio}>
            {(data) => <HoldingsTable portfolio={data} onPeriod={setPeriod} />}
          </PortfolioView>
        </Card>
      )}
      {tab === 'metrics' && <MetricsCard fundId={fundId} code={code} sources={sources} />}
    </>
  )
}

/** When the sources a tab reads were last checked, and why one failed. Pulling down checks them again. */
function SourcesLine({ sources, tab }: { sources: Sources; tab: Tab }) {
  const { t } = useTranslation()
  const all = [
    { name: t('fundInsights.sourceNavs'), tabs: ['overview', 'metrics'], checkedOn: sources.navs.data?.cache?.checkedOn, error: sources.navs.data?.error },
    { name: t('fundInsights.sourceIndexes'), tabs: ['overview', 'metrics'], checkedOn: sources.indexes.data?.cache?.checkedOn, error: sources.indexes.data?.error },
    {
      name: t('fundInsights.sourceReports'),
      tabs: ['overview', 'holdings'],
      checkedOn: sources.reports.data?.cache.checkedOn,
      error: sources.reports.data?.error ?? (sources.reports.error ? sources.reports.error.message : null),
    },
  ].filter((source) => source.tabs.includes(tab))
  const oldest = all
    .map((source) => source.checkedOn)
    .filter((day): day is string => day !== undefined)
    .sort()[0]
  return (
    <View accessibilityLiveRegion="polite">
      <T size="sm" color="muted">
        {[oldest && t('fundInsights.updated', { date: formatDate(oldest) }), t('m.fundInsights.pullHint')].filter(Boolean).join(' · ')}
      </T>
      {all
        .filter((source) => source.error)
        .map((source) => (
          <T key={source.name} size="sm" color="warning">
            {t('fundInsights.sourceFailed', { source: source.name, reason: source.error })}
          </T>
        ))}
    </View>
  )
}

// ---- Price ---------------------------------------------------------------------

function PriceCard({ fundId, code, sources }: { fundId: number; code: string; sources: Sources }) {
  const { t } = useTranslation()
  const [range, setRange] = useState<ChartRange | { from: string; to: string } | null>(null)
  const [mode, setMode] = useState<ChartMode>('PERCENT')
  const [compare, setCompare] = useState<IndexCode[]>(['VNINDEX', 'VN30'])
  const performance = useFundPerformance(fundId, sources, { range, mode, compare })
  const indexes = sources.indexes.data
  const noIndexes = indexes !== undefined && indexes.cache === null
  const compareNote = mode === 'NAV' ? t('fundInsights.compareNavMode') : noIndexes ? t('fundInsights.compareFailed', { reason: indexes.error }) : null

  return (
    <Card>
      <CardTitle>{t('fundInsights.priceTitle')}</CardTitle>
      <QueryView query={performance} loading={<ListSkeleton rows={1} height={220} />}>
        {(data) => {
          if (!data.hasHistory) return <EmptyState title={t('fundInsights.noNav')} description={t('fundInsights.noNavDescription')} />
          const chosen = range === null ? data.defaultRange : typeof range === 'string' ? range : null
          const setDay = (side: 'from' | 'to', day: string | null) => {
            const next = { from: data.from ?? '', to: data.to ?? '', [side]: day ?? '' }
            if (next.from && next.to && next.from <= next.to) setRange(next)
          }
          return (
            <View style={styles.gap}>
              <View accessibilityRole="radiogroup" accessibilityLabel={t('fundInsights.ranges')} style={styles.wrap}>
                {RANGES.map((option) => (
                  <Chip
                    key={option}
                    label={t(`fundInsights.range.${option}`)}
                    selected={option === chosen}
                    disabled={!data.ranges.includes(option)}
                    onPress={() => setRange(option)}
                  />
                ))}
              </View>
              <Segmented
                label={t('fundInsights.mode')}
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'PERCENT', label: t('fundInsights.modePercent') },
                  { value: 'NAV', label: t('fundInsights.modeNav') },
                ]}
              />
              <View style={styles.row}>
                <View style={styles.grow}>
                  <DateField mode="date" label={t('fundInsights.from')} value={data.from} onChange={(day) => setDay('from', day)} />
                </View>
                <View style={styles.grow}>
                  <DateField mode="date" label={t('fundInsights.to')} value={data.to} onChange={(day) => setDay('to', day)} />
                </View>
              </View>
              <View>
                <T size="sm" weight="500">
                  {t('fundInsights.compare')}
                </T>
                <View style={styles.wrap}>
                  {INDEXES.map(({ code: index, name }) => (
                    <Chip
                      key={index}
                      role="checkbox"
                      label={name}
                      selected={compare.includes(index)}
                      disabled={compareNote !== null}
                      onPress={() => setCompare((codes) => (codes.includes(index) ? codes.filter((c) => c !== index) : [...codes, index]))}
                    />
                  ))}
                </View>
                {compareNote && (
                  <T size="sm" color="muted">
                    {compareNote}
                  </T>
                )}
              </View>
              {data.points.length === 0 ? (
                <T size="sm" color="muted" style={styles.center}>
                  {t('fundInsights.noPoints')}
                </T>
              ) : (
                <PriceLines
                  data={data}
                  mode={mode}
                  code={code}
                  label={t('fundInsights.chartLabel', { code, from: formatDate(data.from!), to: formatDate(data.to!) })}
                />
              )}
            </View>
          )
        }}
      </QueryView>
    </Card>
  )
}

// ---- Portfolio -----------------------------------------------------------------

function PortfolioView({ sources, portfolio, children }: { sources: Sources; portfolio: ReturnType<typeof useFundPortfolio>; children: (data: FundPortfolio) => ReactNode }) {
  const { t } = useTranslation()
  return (
    <QueryView query={sources.reports} loading={<ListSkeleton rows={3} />}>
      {() => (
        <QueryView query={portfolio} loading={<ListSkeleton rows={3} />}>
          {(data) => (data.periods.length === 0 ? <EmptyState title={t('fundInsights.noReports')} description={t('fundInsights.noReportsDescription')} /> : children(data))}
        </QueryView>
      )}
    </QueryView>
  )
}

/** A table with fixed column widths that scrolls sideways inside its card when it does not fit. */
function Table({ head, widths, rows }: { head: string[]; widths: number[]; rows: { key: string; cells: ReactNode[] }[] }) {
  const { c } = useTheme()
  const cell = (index: number) => [{ width: widths[index] }, index > 0 && styles.right]
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View>
        <View style={styles.tableRow}>
          {head.map((label, index) => (
            <T key={label} size="sm" color="muted" style={cell(index)}>
              {label}
            </T>
          ))}
        </View>
        {rows.map((row) => (
          <View key={row.key} style={[styles.tableRow, { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
            {row.cells.map((content, index) =>
              typeof content === 'string' ? (
                <T key={index} size="sm" weight={index === 0 ? '600' : '400'} tabular style={cell(index)}>
                  {content}
                </T>
              ) : (
                <View key={index} style={{ width: widths[index] }}>
                  {content}
                </View>
              ),
            )}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

function ActivityCard({ title, rows, tone, note }: { title: string; rows: ActivityRow[] | null; tone?: 'income' | 'expense'; note?: string }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && (
        <T size="sm" color="muted">
          {note}
        </T>
      )}
      {rows === null ? (
        <T size="sm" color="muted">
          {t('fundInsights.notEnough')}
        </T>
      ) : rows.length === 0 ? (
        <T size="sm" color="muted">
          {t('fundInsights.noneChanged')}
        </T>
      ) : (
        <Table
          head={[t('fundInsights.ticker'), t('fundInsights.class'), t('fundInsights.units'), t('fundInsights.weight')]}
          widths={[64, 88, 104, 72]}
          rows={rows.map((row) => ({
            key: row.ticker,
            cells: [
              row.ticker,
              t(`funds.assetClass.${row.assetClass}`),
              <T key="units" size="sm" tabular color={tone ?? 'fg'} style={styles.right}>
                {formatNumber(row.units)}
              </T>,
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
  // Said only when months are missing between the two reports.
  const note = activity.gap && activity.comparedTo ? t('fundInsights.comparedTo', { month: formatMonthInline(activity.comparedTo) }) : undefined
  return (
    <>
      <View>
        <T weight="700" accessibilityRole="header">
          {t('fundInsights.activityTitle')}
        </T>
        <T size="sm" color="muted">
          {formatMonth(activity.period)}
        </T>
      </View>
      <ActivityCard title={t('fundInsights.buysTitle')} rows={activity.buys} tone="income" note={note} />
      <ActivityCard title={t('fundInsights.sellsTitle')} rows={activity.sells} tone="expense" note={note} />
      <ActivityCard title={t('fundInsights.topTitle')} rows={activity.top} />
      <Card>
        <CardTitle>{t('fundInsights.sectorsTitle')}</CardTitle>
        <SectorStack columns={portfolio.sectors} />
      </Card>
    </>
  )
}

function HoldingsTable({ portfolio, onPeriod }: { portfolio: FundPortfolio; onPeriod: (period: string) => void }) {
  const { t } = useTranslation()
  const holdings = portfolio.holdings!
  return (
    <>
      <Chips
        label={t('fundInsights.holdingsPeriod')}
        options={portfolio.periods.map((period) => ({ value: period, label: formatMonth(period) }))}
        value={holdings.period}
        onChange={onPeriod}
        limit={4}
      />
      <Table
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
        widths={[88, 180, 150, 150, 110, 150, 80, 110]}
        rows={holdings.rows.map((row, index) => ({
          key: `${row.ticker}-${index}`,
          cells: [
            row.ticker,
            <T key="name" size="sm" color="muted" numberOfLines={1}>
              {row.name ?? '—'}
            </T>,
            t(`fundInsights.sector.${row.group}`),
            t(`funds.assetClass.${row.assetClass}`),
            formatNumber(row.units),
            formatMoney(row.value),
            formatPercent(row.percent, 2),
            row.change === null ? '—' : `${row.change > 0 ? '+' : ''}${formatUnits(row.change)}`,
          ],
        }))}
      />
    </>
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
      <QueryView query={metrics} loading={<ListSkeleton rows={4} />}>
        {(data) =>
          !data.hasHistory ? (
            <EmptyState title={t('fundInsights.noNav')} description={t('fundInsights.noNavDescription')} />
          ) : (
            <>
              <Segmented label={t('fundInsights.windows')} value={span} onChange={setSpan} options={WINDOWS.map((w) => ({ value: w, label: w }))} />
              {data.asOf && (
                <T size="sm" color="muted">
                  {t('fundInsights.asOf', { date: formatDate(data.asOf) })}
                </T>
              )}
              <MetricsTable code={code} window={data.windows[span]} />
            </>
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
  const rows = [
    { key: 'total', name: t('fundInsights.metricTotal'), hint: t('fundInsights.metricTotalHint'), cells: stat('totalReturn') },
    { key: 'annual', name: t('fundInsights.metricAnnual'), hint: t('fundInsights.metricAnnualHint'), cells: stat('annualReturn') },
    { key: 'volatility', name: t('fundInsights.metricVolatility'), hint: t('fundInsights.metricVolatilityHint'), cells: stat('volatility') },
    { key: 'drawdown', name: t('fundInsights.metricDrawdown'), hint: t('fundInsights.metricDrawdownHint'), cells: stat('maxDrawdown') },
    { key: 'beta', name: t('fundInsights.metricBeta'), hint: t('fundInsights.metricBetaHint'), cells: [ratioOrDash(window.beta), '—', '—'] },
    { key: 'correlation', name: t('fundInsights.metricCorrelation'), hint: t('fundInsights.metricCorrelationHint'), cells: [ratioOrDash(window.correlation), '—', '—'] },
  ]
  return (
    <Table
      head={[t('fundInsights.metric'), `${t('fundInsights.fund')} ${code}`, 'VN-Index', 'VN30']}
      widths={[200, 96, 88, 88]}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          <View key="name">
            <T size="sm" weight="600">
              {row.name}
            </T>
            <T size="xs" color="muted">
              {row.hint}
            </T>
          </View>,
          ...row.cells,
        ],
      }))}
    />
  )
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  center: { textAlign: 'center', paddingVertical: 24 },
  right: { textAlign: 'right' },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
})
