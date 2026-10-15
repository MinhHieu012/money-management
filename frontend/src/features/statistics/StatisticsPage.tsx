import { useState } from 'react'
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
  const comparison = useTimeseries(active, 'month')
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
          <CardTitle>{t('statistics.incomeAndExpense')}</CardTitle>
          <QueryView query={comparison} loading={chartSkeleton}>
            {(data) => (
              <SeriesChart points={data.points} granularity="month" series={['income', 'expense']} label={t('statistics.incomeVersusExpenseLabel')} />
            )}
          </QueryView>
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
