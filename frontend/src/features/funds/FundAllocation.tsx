import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFundAllocation, useFundReports, useFunds } from '../../api/hooks'
import type { AllocationKind, Fund, FundAllocation as Allocation } from '../../api/types'
import { Donut } from '../../components/charts'
import { Button, Card, CardTitle, QueryView, Skeleton } from '../../components/ui'
import { formatMonthInline } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'

const COLORS: Record<AllocationKind, string> = {
  STOCK: 'var(--accent)',
  CASH: 'var(--income)',
  BOND: 'var(--warning)',
  OTHER: 'var(--muted)',
  MISSING: 'var(--line)',
}

/** Longer tables show this many rows until asked for all of them. */
const ROWS_SHOWN = 10

/** The reports kept on this device and the allocation the API works out from them. */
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
  const others = periods.filter((p) => p.period !== main)
  return (
    <p className="text-sm text-muted">
      {[
        t('funds.allocationPeriod', { month: formatMonthInline(main) }),
        ...others.map((p) => t('funds.allocationPeriodOther', { code: p.code, month: formatMonthInline(p.period) })),
      ].join(' · ')}
    </p>
  )
}

/** A ticker with the company's name under it, when the source has one. */
function Asset({ ticker, name }: { ticker: string; name?: string | null }) {
  return (
    <>
      <span className="font-medium">{ticker}</span>
      {name && <span className="block text-xs text-muted">{name}</span>}
    </>
  )
}

/** A table that shows its first rows and a button for the rest. */
function ShortTable({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, ROWS_SHOWN)
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted">
            {head.map((label, index) => (
              <th key={label} scope="col" className={index === 0 ? 'py-2 font-medium' : 'py-2 pl-3 text-right font-medium'}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.key} className="border-t border-line">
              {row.cells.map((cell, index) => (
                <td key={index} className={index === 0 ? 'py-2 break-words' : 'tabular py-2 pl-3 text-right whitespace-nowrap'}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > ROWS_SHOWN && (
        <Button className="self-start max-sm:w-full" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? t('funds.allocationShowLess') : t('funds.allocationShowAll')}
        </Button>
      )}
    </div>
  )
}

/** What the money in all funds is invested in, merged across funds. */
export function FundAllocationCard({ funds }: { funds: Fund[] }) {
  const { t } = useTranslation()
  // Sold-out funds count for nothing, so there is nothing to show, or ask for, without units.
  const held = funds.some((fund) => fund.units > 0)
  const { reports, allocation } = useAllocation(funds, held)
  if (!held) return null
  return (
    <Card label={t('funds.allocationTitle')}>
      <CardTitle
        action={
          <Button loading={reports.query.isFetching} onClick={() => void reports.refresh()}>
            {!reports.query.isFetching && <RefreshCw className="size-4" aria-hidden />}
            {t('funds.allocationRefresh')}
          </Button>
        }
      >
        {t('funds.allocationTitle')}
      </CardTitle>
      <p className="mb-4 text-sm text-muted">{t('funds.allocationDescription')}</p>
      <QueryView query={reports.query} loading={<Skeleton className="h-48" />}>
        {() => (
          <QueryView query={allocation} loading={<Skeleton className="h-48" />}>
            {(data) => (
              <div className="flex flex-col gap-4">
                <div className="grid items-center gap-4 @md:grid-cols-[11rem_1fr]">
                  {data.classes.length > 1 && (
                    <Donut
                      slices={data.classes.map((c) => ({ name: t(`funds.assetClass.${c.assetClass}`), value: c.amount, fill: COLORS[c.assetClass] }))}
                      label={t('funds.allocationTotal')}
                      total={data.total}
                    />
                  )}
                  <ul className="flex flex-col gap-2 text-sm">
                    {data.classes.map((c) => (
                      <li key={c.assetClass} className="flex items-center gap-2">
                        <span className="size-2.5 shrink-0 rounded-pill" style={{ backgroundColor: COLORS[c.assetClass] }} aria-hidden />
                        <span className="min-w-0 flex-1 break-words">{t(`funds.assetClass.${c.assetClass}`)}</span>
                        <span className="tabular text-muted">{formatMoney(c.amount)}</span>
                        <span className="tabular w-16 text-right font-semibold">{formatPercent(c.percent, 2)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Periods periods={data.periods} />
                <ShortTable
                  head={[t('funds.allocationAsset'), t('funds.allocationAmount'), t('funds.allocationShare')]}
                  rows={data.rows.map((row) => ({
                    key: `${row.kind}:${row.ticker ?? ''}`,
                    cells: [
                      row.ticker ? <Asset key="asset" ticker={row.ticker} name={row.name} /> : t(`funds.assetClass.${row.kind}`),
                      formatMoney(row.amount), formatPercent(row.percent, 2),
                    ],
                  }))}
                />
              </div>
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
  const loading = <Skeleton className="h-32" />
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t('funds.holdingsTitle')}</h3>
      <QueryView query={reports.query} loading={loading}>
        {() => (
          <QueryView query={allocation} loading={loading}>
            {(data) => {
              const fund = data.funds.find((f) => f.fundId === fundId)
              if (!fund?.period) return <p className="text-sm text-muted">{t('funds.holdingsNone')}</p>
              return (
                <>
                  <p className="text-sm text-muted">{t('funds.holdingsPeriod', { month: formatMonthInline(fund.period) })}</p>
                  <ShortTable
                    head={[t('funds.holdingsTicker'), t('funds.holdingsClass'), t('funds.holdingsShare')]}
                    rows={fund.holdings.map((h, index) => ({
                      key: `${h.ticker}:${index}`,
                      cells: [<Asset key="asset" ticker={h.ticker} name={h.name} />, t(`funds.assetClass.${h.assetClass}`), formatPercent(h.percent, 2)],
                    }))}
                  />
                </>
              )
            }}
          </QueryView>
        )}
      </QueryView>
    </section>
  )
}
