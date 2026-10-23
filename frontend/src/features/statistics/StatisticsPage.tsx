import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  useAssetMix,
  useBudgets,
  useCategoryComparison,
  useCategoryStats,
  useSpendingHabits,
  useSpendingPace,
  useSummary,
  useTimeseries,
} from '../../api/hooks'
import type { CategoryComparison } from '../../api/types'
import { CategoryDonut, PaceChart, SeriesChart } from '../../components/charts'
import { Button, Card, CardTitle, CategoryIcon, EmptyState, Field, Input, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import type { DateRange, RangePreset } from '../../lib/date'
import { RANGE_PRESETS, diffDays, formatDate, formatMonthInline, monthOf, presetRange, today } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'
import { BudgetRow } from '../budgets/BudgetRow'
import { AssetsView, HabitsView } from './Insights'

type PresetChoice = RangePreset | 'custom'
type Group = 'spending' | 'habits' | 'assets'
const PRESET_CHOICES: readonly PresetChoice[] = [...RANGE_PRESETS, 'custom']

/** Daily bars stay readable up to about three months; longer ranges are grouped by month. */
const MAX_DAILY_POINTS = 92

const chartSkeleton = <Skeleton className="h-64" />

/** Comparison rows shown until asked for all of them. */
const COMPARE_SHOWN = 5

/** One figure of the period and how it moved against the period before; `upIsGood` says which way is good news. */
function Kpi({ label, value, change, upIsGood, note }: { label: string; value: string; change?: number | null; upIsGood?: boolean; note?: string }) {
  const { t } = useTranslation()
  let line = note
  let tone = 'text-muted'
  if (change !== undefined) {
    if (change === null) line = t('statistics.noPrevious')
    else {
      const sign = change > 0 ? '▲ +' : change < 0 ? '▼ −' : ''
      line = t('statistics.vsPrevious', { change: `${sign}${formatPercent(Math.abs(change))}` })
      if (change !== 0) tone = change > 0 === upIsGood ? 'text-income' : 'text-expense'
    }
  }
  return (
    <div className="min-w-0 rounded-xl border border-line p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="tabular text-xl font-bold">{value}</dd>
      {line && <dd className={`tabular text-xs ${tone}`}>{line}</dd>}
    </div>
  )
}

/** This month's spending against the overall budget, with the pace chart. */
function PaceCard() {
  const { t } = useTranslation()
  const month = monthOf(today())
  const budgets = useBudgets(month)
  const pace = useSpendingPace(month)
  return (
    <Card>
      <CardTitle>{t('statistics.paceTitle')}</CardTitle>
      <QueryView query={budgets} loading={chartSkeleton}>
        {(data) =>
          data.overall ? (
            <>
              <ul>
                <BudgetRow budget={data.overall} />
              </ul>
              {data.overall.pace && (
                <p className="mb-2">
                  {t('statistics.paceLine', { percent: formatPercent(data.overall.percent), expected: formatPercent(data.overall.pace.expectedPercent) })}
                </p>
              )}
              <QueryView query={pace} loading={chartSkeleton}>
                {(points) => <PaceChart pace={points} label={t('dashboard.paceLabel', { month: formatMonthInline(month) })} />}
              </QueryView>
            </>
          ) : (
            <p className="text-sm text-muted">{t('dashboard.paceNoBudget')}</p>
          )
        }
      </QueryView>
    </Card>
  )
}

/** Each category's spending next to the period before, the largest change first, as the API orders it. */
function CategoryComparisonTable({ comparison }: { comparison: CategoryComparison }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const { items } = comparison
  if (items.length === 0) return <EmptyState title={t('statistics.compareEmpty')} />
  const largest = Math.max(...items.map((item) => Math.abs(item.change)), 1)
  return (
    <>
      <p className="mb-2 text-sm text-muted">
        {t('statistics.compareAgainst', { from: formatDate(comparison.previous.from), to: formatDate(comparison.previous.to) })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted">
            <th scope="col" className="pb-2 font-medium">{t('common.category')}</th>
            <th scope="col" className="pb-2 pl-3 text-right font-medium">{t('statistics.compareCurrent')}</th>
            <th scope="col" className="pb-2 pl-3 text-right font-medium">{t('statistics.compareChange')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {(all ? items : items.slice(0, COMPARE_SHOWN)).map(({ category, current, previous, change, percent }) => {
            const color = change > 0 ? 'var(--expense)' : change < 0 ? 'var(--income)' : 'var(--muted)'
            const share = percent === null ? t('statistics.compareNew') : `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${formatPercent(Math.abs(percent))}`
            return (
              <tr key={category.id}>
                <th scope="row" className="py-2 text-left align-top font-medium">
                  <span className="flex min-w-0 items-center gap-2">
                    <CategoryIcon icon={category.icon} color={category.color} className="size-6 rounded-lg text-sm" />
                    <span className="min-w-0 truncate">{category.name}</span>
                  </span>
                  <span className="mt-1.5 ml-8 block h-1.5 overflow-hidden rounded-pill bg-surface-2" aria-hidden>
                    <span className="block h-full rounded-pill" style={{ width: `${(Math.abs(change) / largest) * 100}%`, backgroundColor: color }} />
                  </span>
                </th>
                <td className="py-2 pl-3 text-right align-top">
                  <span className="tabular block font-medium">{formatMoney(current)}</span>
                  <span className="tabular block text-xs text-muted">
                    {t('statistics.comparePrevious')} {formatMoney(previous)}
                  </span>
                </td>
                <td className="py-2 pl-3 text-right align-top whitespace-nowrap">
                  <span className="tabular block font-semibold" style={{ color }}>
                    {change > 0 ? '▲ +' : change < 0 ? '▼ −' : ''}
                    {formatMoney(Math.abs(change))}
                  </span>
                  <span className="tabular block text-xs text-muted">{share}</span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {items.length > COMPARE_SHOWN && (
        <Button className="mt-2 max-sm:w-full" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? t('statistics.showLess') : t('statistics.showAll')}
        </Button>
      )}
    </>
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
  const comparison = useCategoryComparison(active)
  const habits = useSpendingHabits(active)
  const mix = useAssetMix()
  const [group, setGroup] = useState<Group>('spending')
  const yearly = useTimeseries({ from: `${year}-01-01`, to: `${year}-12-31` }, 'month')

  return (
    <>
      <PageHeader
        title={t('statistics.title')}
        description={group === 'assets' ? undefined : t('statistics.range', { from: formatDate(active.from), to: formatDate(active.to) })}
      />

      <Segmented
        className="mb-4"
        label={t('statistics.groupLabel')}
        options={[
          { value: 'spending', label: t('statistics.groupSpending') },
          { value: 'habits', label: t('statistics.groupHabits') },
          { value: 'assets', label: t('statistics.groupAssets') },
        ]}
        value={group}
        onChange={setGroup}
      />

      <div className={group === 'assets' ? 'hidden' : 'mb-4 flex flex-wrap items-end gap-3'}>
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

      {group === 'habits' && <HabitsView habits={habits} />}
      {group === 'assets' && <AssetsView mix={mix} />}

      {group === 'spending' && (
        <>
          <QueryView query={summary} loading={<Skeleton className="mb-4 h-24" />}>
            {(data) => (
              <Card className="mb-4">
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Kpi label={t('common.income')} value={`+ ${formatMoney(data.income)}`} change={data.change.income} upIsGood />
                  <Kpi label={t('common.expense')} value={`− ${formatMoney(data.expense)}`} change={data.change.expense} upIsGood={false} />
                  <Kpi
                    label={t('statistics.difference')}
                    value={`${data.balance < 0 ? '− ' : '+ '}${formatMoney(Math.abs(data.balance))}`}
                    change={data.change.balance}
                    upIsGood
                  />
                  <Kpi
                    label={t('statistics.savingsRate')}
                    value={data.savingsRate === null ? '—' : formatPercent(data.savingsRate)}
                    note={
                      data.previous.savingsRate === null
                        ? t('statistics.noPrevious')
                        : t('statistics.savingsPrevious', { percent: formatPercent(data.previous.savingsRate) })
                    }
                  />
                </dl>
              </Card>
            )}
          </QueryView>

          <div className="grid gap-4 lg:grid-cols-2">
            {preset === 'month' && <PaceCard />}

            <Card>
              <CardTitle>{t('statistics.byCategory')}</CardTitle>
              <QueryView query={categories} loading={chartSkeleton}>
                {(stats) =>
                  stats.items.length === 0 ? (
                    <EmptyState title={t('statistics.byCategoryEmpty')} />
                  ) : (
                    <>
                      <p className="mb-2">{t('statistics.topCategory', { name: stats.items[0].category.name, percent: formatPercent(stats.items[0].percent) })}</p>
                      <CategoryDonut stats={stats} />
                    </>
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
                          <Link
                            to={`/transactions?${new URLSearchParams({ categoryId: String(item.category.id), type: 'EXPENSE', from: active.from, to: active.to })}`}
                            className="mb-1 flex min-h-11 items-center gap-2 rounded-lg text-sm hover:bg-surface-2 md:min-h-0"
                          >
                            <span className="w-5 text-muted">{index + 1}.</span>
                            <CategoryIcon icon={item.category.icon} color={item.category.color} className="size-6 rounded-lg text-sm" />
                            <span className="min-w-0 flex-1 truncate font-medium">{item.category.name}</span>
                            <span className="tabular text-muted">{formatMoney(item.amount)}</span>
                            <span className="tabular w-14 text-right font-semibold">{formatPercent(item.percent)}</span>
                          </Link>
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
                  <>
                    <p className="mb-2">
                      {t(data.granularity === 'day' ? 'statistics.averageDay' : 'statistics.averageMonth', { amount: formatMoney(data.average.expense) })}
                    </p>
                    <SeriesChart
                      points={data.points}
                      granularity={data.granularity}
                      series={['expense']}
                      label={t('statistics.overTimeLabel')}
                      average={data.average.expense}
                    />
                  </>
                )}
              </QueryView>
            </Card>

            <Card>
              <CardTitle>{t('statistics.compareTitle')}</CardTitle>
              <QueryView query={comparison} loading={chartSkeleton}>
                {(data) => <CategoryComparisonTable comparison={data} />}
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
      )}
    </>
  )
}
