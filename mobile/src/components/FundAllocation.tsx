import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useFundAllocation, useFundReports, useFunds } from '../api/hooks'
import type { AllocationKind, Fund, FundAllocation as Allocation } from '../api/types'
import { formatMonthInline } from '../lib/date'
import { formatMoney, formatPercent } from '../lib/money'
import type { Colors } from '../lib/theme'
import { useTheme } from '../lib/theme'
import { Donut } from './charts'
import { Button, Card, CardTitle, ListSkeleton, QueryView, T } from './ui'

// What the money in funds is invested in, from each fund's latest portfolio report. The API
// works it out; this file formats and lists it.

const COLORS: Record<AllocationKind, keyof Colors> = {
  STOCK: 'accent',
  CASH: 'income',
  BOND: 'warning',
  OTHER: 'muted',
  MISSING: 'line',
}

/** Longer lists show this many rows until asked for all of them. */
const ROWS_SHOWN = 10

/** The reports kept on the phone and the allocation the API works out from them. */
function useAllocation(funds: Fund[], enabled: boolean) {
  const reports = useFundReports(enabled)
  const allocation = useFundAllocation(funds, reports.query.data?.cache)
  return { reports, allocation }
}

/** The report month most funds share, then the funds on another month. */
function Periods({ periods }: { periods: Allocation['periods'] }) {
  const { t } = useTranslation()
  if (periods.length === 0) return null
  const counts = new Map<string, number>()
  for (const { period } of periods) counts.set(period, (counts.get(period) ?? 0) + 1)
  const main = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0][0]
  return (
    <T size="sm" color="muted">
      {[
        t('funds.allocationPeriod', { month: formatMonthInline(main) }),
        ...periods.filter((p) => p.period !== main).map((p) => t('funds.allocationPeriodOther', { code: p.code, month: formatMonthInline(p.period) })),
      ].join(' · ')}
    </T>
  )
}

/** Rows of a label (with a note under it, such as the company's name) and figures, the first ROWS_SHOWN until asked for the rest. */
function ShortList({ rows }: { rows: { key: string; label: string; note?: string | null; figures: string[] }[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  return (
    <View style={styles.list}>
      {(all ? rows : rows.slice(0, ROWS_SHOWN)).map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={styles.grow}>
            <T size="sm" weight={row.note ? '600' : '400'}>
              {row.label}
            </T>
            {row.note && (
              <T size="xs" color="muted">
                {row.note}
              </T>
            )}
          </View>
          {row.figures.map((figure, index) => (
            <T key={index} size="sm" tabular color={index === row.figures.length - 1 ? 'fg' : 'muted'} weight={index === row.figures.length - 1 ? '600' : '400'}>
              {figure}
            </T>
          ))}
        </View>
      ))}
      {rows.length > ROWS_SHOWN && (
        <Button accessibilityState={{ expanded: all }} onPress={() => setAll((value) => !value)}>
          {all ? t('funds.allocationShowLess') : t('funds.allocationShowAll')}
        </Button>
      )}
    </View>
  )
}

/** What the money in all funds is invested in, merged across funds. Nothing while no fund holds units. */
export function FundAllocationCard({ funds }: { funds: Fund[] }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  // Sold-out funds count for nothing, so there is nothing to show, or ask for, without units.
  const held = funds.some((fund) => fund.units > 0)
  const { reports, allocation } = useAllocation(funds, held)
  if (!held) return null
  const name = (kind: AllocationKind, ticker: string | null) => ticker ?? t(`funds.assetClass.${kind}`)
  return (
    <Card>
      <CardTitle>{t('funds.allocationTitle')}</CardTitle>
      <T size="sm" color="muted">
        {t('funds.allocationDescription')}
      </T>
      <QueryView query={reports.query} loading={<ListSkeleton rows={3} />}>
        {() => (
          <QueryView query={allocation} loading={<ListSkeleton rows={3} />}>
            {(data) => (
              <View style={styles.list}>
                {data.classes.length > 1 && (
                  <Donut
                    slices={data.classes.map((item) => ({ key: item.assetClass, percent: item.percent, color: c[COLORS[item.assetClass]] }))}
                    label={t('funds.allocationTotal')}
                    total={data.total}
                  />
                )}
                {data.classes.map((item) => (
                  <View key={item.assetClass} style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: c[COLORS[item.assetClass]], borderRadius: r.pill }]} />
                    <T size="sm" style={styles.grow}>
                      {name(item.assetClass, null)}
                    </T>
                    <T size="sm" color="muted" tabular>
                      {formatMoney(item.amount)}
                    </T>
                    <T size="sm" weight="600" tabular>
                      {formatPercent(item.percent, 2)}
                    </T>
                  </View>
                ))}
                <Periods periods={data.periods} />
                <ShortList
                  rows={data.rows.map((row) => ({
                    key: `${row.kind}:${row.ticker ?? ''}`,
                    label: name(row.kind, row.ticker),
                    note: row.name,
                    figures: [formatMoney(row.amount), formatPercent(row.percent, 2)],
                  }))}
                />
              </View>
            )}
          </QueryView>
        )}
      </QueryView>
    </Card>
  )
}

/** One fund's own portfolio, as the fund reported it. */
export function FundHoldings({ fundId }: { fundId: number }) {
  const { t } = useTranslation()
  const funds = useFunds()
  const { reports, allocation } = useAllocation(funds.data?.funds ?? [], funds.data !== undefined)
  return (
    <Card>
      <CardTitle>{t('funds.holdingsTitle')}</CardTitle>
      <QueryView query={reports.query} loading={<ListSkeleton rows={2} />}>
        {() => (
          <QueryView query={allocation} loading={<ListSkeleton rows={2} />}>
            {(data) => {
              const fund = data.funds.find((f) => f.fundId === fundId)
              if (!fund?.period) {
                return (
                  <T size="sm" color="muted">
                    {t('funds.holdingsNone')}
                  </T>
                )
              }
              return (
                <View style={styles.list}>
                  <T size="sm" color="muted">
                    {t('funds.holdingsPeriod', { month: formatMonthInline(fund.period) })}
                  </T>
                  <ShortList
                    rows={fund.holdings.map((h, index) => ({
                      key: `${h.ticker}:${index}`,
                      label: h.ticker,
                      note: h.name,
                      figures: [t(`funds.assetClass.${h.assetClass}`), formatPercent(h.percent, 2)],
                    }))}
                  />
                </View>
              )
            }}
          </QueryView>
        )}
      </QueryView>
    </Card>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10 },
})
