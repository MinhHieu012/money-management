import { useState } from 'react'
import type { CategoryStats } from '../../api/types'
import { useTranslation } from 'react-i18next'
import { useCategoryStats, useSummary, useTimeseries } from '../../api/hooks'
import { CategoryDonut, SeriesChart } from '../../components/charts'
import { Card, CardTitle, CategoryIcon, EmptyState, Field, Input, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import type { DateRange, RangePreset } from '../../lib/date'
import { RANGE_PRESETS, diffDays, formatDate, presetRange, today } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'

type PresetChoice = RangePreset | 'custom'
const PRESET_CHOICES: readonly PresetChoice[] = [...RANGE_PRESETS, 'custom']

/** Daily bars stay readable up to about three months; longer ranges are grouped by month. */
const MAX_DAILY_POINTS = 92

const chartSkeleton = <Skeleton className="h-64" />

/** Each category's spending in this period next to the one before, with its share of each. */
function CategoryComparison({ current, previous }: { current: CategoryStats; previous: CategoryStats }) {
  const { t } = useTranslation()
  const before = new Map(previous.items.map((item) => [item.category.id, item]))
  const now = new Set(current.items.map((item) => item.category.id))
  const rows = [
    ...current.items.map((item) => ({ category: item.category, now: item, then: before.get(item.category.id) })),
    ...previous.items.filter((item) => !now.has(item.category.id)).map((item) => ({ category: item.category, now: undefined, then: item })),
  ]
  if (rows.length === 0) return <EmptyState title={t('statistics.compareEmpty')} />
  const cell = (item: CategoryStats['items'][number] | undefined, color: string) => (
    <td className="py-2 pl-3 text-right align-top">
      <span className="tabular block font-medium">{formatMoney(item?.amount ?? 0)}</span>
      <span className="tabular block text-xs text-muted">{formatPercent(item?.percent ?? 0)}</span>
      <span className="mt-1 ml-auto block h-1.5 w-full max-w-24 overflow-hidden rounded-pill bg-surface-2" aria-hidden>
        <span className="block h-full rounded-pill" style={{ width: `${item?.percent ?? 0}%`, backgroundColor: color }} />
      </span>
    </td>
  )
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-muted">
          <th scope="col" className="pb-2 font-medium">{t('common.category')}</th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">{t('statistics.compareCurrent')}</th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">{t('statistics.comparePrevious')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map(({ category, now, then }) => (
          <tr key={category.id}>
            <th scope="row" className="py-2 text-left align-top font-medium">
              <span className="flex min-w-0 items-center gap-2">
                <CategoryIcon icon={category.icon} color={category.color} className="size-6 rounded-lg text-sm" />
                <span className="min-w-0 truncate">{category.name}</span>
              </span>
            </th>
            {cell(now, category.color)}
            {cell(then, 'var(--muted)')}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function StatisticsPage() {
  const { t } = useTranslation()
  const [preset, setPreset] = useState<PresetChoice>('month')
  const [custom, setCustom] = useState<DateRange>(() => presetRange('30d'))
  const currentYear = Number(today().slice(0, 4))
  const [year, setYear] = useState(currentYear)

  const range = preset === 'custom' ? custom : presetRange(preset)
  const validRange = range.from !== '' && range.to !== '' && range.from <= range.to
  // Queries need a valid range; while the custom dates are incomplete they keep the last good one.
  const [lastValid, setLastValid] = useState(range)
  if (validRange && (lastValid.from !== range.from || lastValid.to !== range.to)) setLastValid(range)
  const active = validRange ? range : lastValid

  const granularity = diffDays(active.from, active.to) < MAX_DAILY_POINTS ? 'day' : 'month'
  const summary = useSummary(active)
  const categories = useCategoryStats(active)
  const spending = useTimeseries(active, granularity)
  // The period before, as the API counts it; until the summary arrives this is the same query as above.
  const previousRange = summary.data ? { from: summary.data.previous.from, to: summary.data.previous.to } : active
  const previous = useCategoryStats(previousRange)
  const yearly = useTimeseries({ from: `${year}-01-01`, to: `${year}-12-31` }, 'month')

  return (
    <>
      <PageHeader title={t('statistics.title')} description={t('statistics.range', { from: formatDate(active.from), to: formatDate(active.to) })} />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Segmented
          label={t('statistics.rangeLabel')}
          options={PRESET_CHOICES.map((value) => ({ value, label: t(`statistics.presets.${value}`) }))}
          value={preset}
          onChange={setPreset}
        />
        {preset === 'custom' && (
          <div className="flex flex-wrap items-start gap-3">
            <Field label={t('common.fromDate')}>
              {(control) => (
                <Input type="date" {...control} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              )}
            </Field>
            <Field label={t('common.toDate')} error={validRange ? undefined : t('statistics.errorRange')}>
              {(control) => (
                <Input type="date" {...control} value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
              )}
            </Field>
          </div>
        )}
      </div>

      <QueryView query={summary} loading={<Skeleton className="mb-4 h-24" />}>
        {(data) => (
          <Card className="mb-4">
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted">{t('common.income')}</dt>
                <dd className="tabular text-xl font-bold">+ {formatMoney(data.income)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">{t('common.expense')}</dt>
                <dd className="tabular text-xl font-bold">− {formatMoney(data.expense)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">{t('statistics.difference')}</dt>
                <dd className="tabular text-xl font-bold">
                  {data.balance < 0 ? '− ' : ''}
                  {formatMoney(Math.abs(data.balance))}
                </dd>
              </div>
            </dl>
          </Card>
        )}
      </QueryView>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>{t('statistics.byCategory')}</CardTitle>
          <QueryView query={categories} loading={chartSkeleton}>
            {(stats) =>
              stats.items.length === 0 ? (
                <EmptyState title={t('statistics.byCategoryEmpty')} />
              ) : (
                <CategoryDonut stats={stats} />
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{t('statistics.topCategories')}</CardTitle>
          <QueryView query={categories} loading={chartSkeleton}>
            {(stats) =>
              stats.items.length === 0 ? (
                <EmptyState title={t('statistics.topCategoriesEmpty')} />
              ) : (
                <ol className="flex flex-col gap-3">
                  {stats.items.map((item, index) => (
                    <li key={item.category.id}>
                      <div className="mb-1 flex items-center gap-2 text-sm">
                        <span className="w-5 text-muted">{index + 1}.</span>
                        <CategoryIcon icon={item.category.icon} color={item.category.color} className="size-6 rounded-lg text-sm" />
                        <span className="min-w-0 flex-1 truncate font-medium">{item.category.name}</span>
                        <span className="tabular text-muted">{formatMoney(item.amount)}</span>
                        <span className="tabular w-14 text-right font-semibold">{formatPercent(item.percent)}</span>
                      </div>
                      <div className="ml-7 h-1.5 overflow-hidden rounded-pill bg-surface-2" aria-hidden>
                        <div className="h-full rounded-pill" style={{ width: `${item.percent}%`, backgroundColor: item.category.color }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{granularity === 'day' ? t('statistics.byDay') : t('statistics.byMonth')}</CardTitle>
          <QueryView query={spending} loading={chartSkeleton}>
            {(data) => (
              <SeriesChart points={data.points} granularity={data.granularity} series={['expense']} label={t('statistics.overTimeLabel')} />
            )}
          </QueryView>
        </Card>

        <Card>
          <CardTitle>{t('statistics.compareTitle')}</CardTitle>
          {summary.data && categories.data && previous.data ? (
            <CategoryComparison current={categories.data} previous={previous.data} />
          ) : (
            chartSkeleton
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle
            action={
              <div className="w-28 shrink-0">
                <Select aria-label={t('statistics.year')} value={year} onChange={(e) => setYear(Number(e.target.value))}>
                  {Array.from({ length: 5 }, (_, i) => currentYear - i).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
            }
          >
            {t('statistics.yearlyTitle')}
          </CardTitle>
          <QueryView query={yearly} loading={chartSkeleton}>
            {(data) => (
              <SeriesChart points={data.points} granularity="month" series={['expense']} label={t('statistics.yearlyLabel', { year })} />
            )}
          </QueryView>
        </Card>
      </div>
    </>
  )
}
