import type { UseQueryResult } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AssetMix, SpendingHabits } from '../../api/types'
import { Card, CardTitle, EmptyState, ProgressBar, QueryView, Skeleton } from '../../components/ui'
import { formatMoney, formatPercent, formatSignedBalance } from '../../lib/money'
import { TransactionItem } from '../transactions/TransactionItem'

// The Habits and Assets groups of the Statistics page. Every figure is the API's; bars are drawn
// against the largest one shown, which is presentation, not a figure. Each bar list is a table,
// so the numbers read in order with or without the bars.

type Weekday = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7'

const linkClass = 'inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 md:min-h-0'

/** A bar as long as `share` (0 to 1), behind the figures of a table row. */
function Bar({ share, color }: { share: number; color: string }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-pill bg-surface-2" aria-hidden>
      <span className="block h-full rounded-pill" style={{ width: `${Math.max(share, 0) * 100}%`, backgroundColor: color }} />
    </span>
  )
}

/** How the expenses of the range were spent: per day, by weekday, the largest and how they were paid. */
export function HabitsView({ habits }: { habits: UseQueryResult<SpendingHabits> }) {
  const { t } = useTranslation()
  const short = (weekday: number) => t(`statistics.weekdays.d${weekday}` as `statistics.weekdays.${Weekday}`)
  const long = (weekday: number) => t(`statistics.weekdaysLong.d${weekday}` as `statistics.weekdaysLong.${Weekday}`)
  return (
    <QueryView query={habits} loading={<Skeleton className="h-80" />}>
      {(data) => {
        if (data.total === 0) {
          return (
            <Card>
              <EmptyState title={t('statistics.noExpenses')} />
            </Card>
          )
        }
        const largestDay = Math.max(...data.weekdays.map((day) => day.amount), 1)
        const largestMethod = Math.max(...data.paymentMethods.map((m) => m.amount), 1)
        return (
          <div className="grid gap-3 md:gap-4 lg:grid-cols-2">
            <Card className="lg:col-span-2">
              <CardTitle>{t('statistics.habitsTitle')}</CardTitle>
              <p className="mb-3">
                {t('statistics.dailyAverage', { amount: formatMoney(data.dailyAverage), days: data.days })}
                {data.busiestWeekday !== null && ` ${t('statistics.busiest', { weekday: long(data.busiestWeekday) })}`}
              </p>
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t('statistics.weekday')}</th>
                    <th scope="col">{t('statistics.amount')}</th>
                    <th scope="col">{t('statistics.transactionsCount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.weekdays.map((day) => (
                    <tr key={day.weekday}>
                      <th scope="row" className="w-20 py-1.5 pr-3 text-left font-normal">
                        <span aria-hidden>{short(day.weekday)}</span>
                        <span className="sr-only">{long(day.weekday)}</span>
                      </th>
                      <td className="w-full py-1.5">
                        <Bar share={day.amount / largestDay} color={day.weekday === data.busiestWeekday ? 'var(--expense)' : 'var(--accent)'} />
                      </td>
                      <td className="tabular py-1.5 pl-3 text-right font-semibold whitespace-nowrap">{formatMoney(day.amount)}</td>
                      <td className="tabular py-1.5 pl-3 text-right whitespace-nowrap text-muted">{t('statistics.times', { count: day.count })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card>
              <CardTitle>{t('statistics.largestTitle')}</CardTitle>
              <ul className="flex flex-col divide-y divide-line">
                {data.largest.map((transaction) => (
                  <TransactionItem key={transaction.id} transaction={transaction} />
                ))}
              </ul>
            </Card>

            <Card>
              <CardTitle>{t('statistics.methodsTitle')}</CardTitle>
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t('statistics.methodsTitle')}</th>
                    <th scope="col">{t('statistics.amount')}</th>
                    <th scope="col">{t('statistics.transactionsCount')}</th>
                    <th scope="col">{t('statistics.share')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.paymentMethods.map((method) => (
                    <tr key={method.paymentMethod.id}>
                      <th scope="row" className="py-2 pr-3 text-left font-medium">
                        <span className="block">{method.paymentMethod.name}</span>
                        <Bar share={method.amount / largestMethod} color="var(--accent)" />
                      </th>
                      <td className="tabular py-2 pl-3 text-right align-top font-semibold whitespace-nowrap">{formatMoney(method.amount)}</td>
                      <td className="tabular py-2 pl-3 text-right align-top whitespace-nowrap text-muted">{t('statistics.times', { count: method.count })}</td>
                      <td className="tabular py-2 pl-3 text-right align-top whitespace-nowrap text-muted">{formatPercent(method.percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        )
      }}
    </QueryView>
  )
}

/** Where the money is now: by kind of account, then the funds' gains and the goals' savings. */
export function AssetsView({ mix }: { mix: UseQueryResult<AssetMix> }) {
  const { t } = useTranslation()
  const typeName = (type: AssetMix['types'][number]['type']) => (type === null ? t('statistics.assetsMoney') : t(`accounts.type.${type}`))
  return (
    <QueryView query={mix} loading={<Skeleton className="h-64" />}>
      {(data) => {
        const largest = Math.max(...data.types.map((part) => part.amount), 1)
        return (
          <div className="grid gap-3 md:gap-4 lg:grid-cols-2">
            <Card className="lg:col-span-2">
              <CardTitle>{t('statistics.assetsTitle')}</CardTitle>
              <p className="text-sm text-muted">{t('statistics.totalAssets')}</p>
              <p className="tabular mb-3 text-2xl font-bold">{formatMoney(data.total)}</p>
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t('statistics.assetsType')}</th>
                    <th scope="col">{t('statistics.amount')}</th>
                    <th scope="col">{t('statistics.share')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.types.map((part) => (
                    <tr key={part.type ?? 'all'}>
                      <th scope="row" className="py-2 pr-3 text-left font-medium">
                        <span className="block">{typeName(part.type)}</span>
                        <Bar share={part.amount / largest} color="var(--accent)" />
                      </th>
                      <td className="tabular py-2 pl-3 text-right align-top font-semibold whitespace-nowrap">{formatMoney(part.amount)}</td>
                      <td className="tabular py-2 pl-3 text-right align-top whitespace-nowrap text-muted">{formatPercent(part.percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            {data.funds && (
              <Card>
                <CardTitle
                  action={
                    <Link to="/funds" className={linkClass}>
                      {t('statistics.fundsLink')}
                    </Link>
                  }
                >
                  {t('funds.title')}
                </CardTitle>
                <dl className="flex flex-col gap-2 text-sm">
                  <Figure label={t('funds.value')} value={formatMoney(data.funds.value)} />
                  <Figure label={t('funds.capital')} value={formatMoney(data.funds.capital)} />
                  <Figure
                    label={t('funds.unrealized')}
                    value={`${formatSignedBalance(data.funds.unrealized)}${data.funds.percent === null ? '' : ` (${formatPercent(data.funds.percent, 2)})`}`}
                    className={data.funds.unrealized < 0 ? 'text-expense' : 'text-income'}
                  />
                  <Figure
                    label={t('funds.realized')}
                    value={formatSignedBalance(data.funds.realized)}
                    className={data.funds.realized < 0 ? 'text-expense' : 'text-income'}
                  />
                </dl>
              </Card>
            )}

            {data.goals && (
              <Card>
                <CardTitle
                  action={
                    <Link to="/goals" className={linkClass}>
                      {t('statistics.goalsLink')}
                    </Link>
                  }
                >
                  {t('statistics.goalsTitle')}
                </CardTitle>
                <p className="mb-3">
                  {t('statistics.goalsLine', { saved: formatMoney(data.goals.saved), target: formatMoney(data.goals.target), count: data.goals.count })}
                </p>
                <ProgressBar percent={data.goals.percent} status="ok" label={t('statistics.goalsTitle')} />
                <p className="mt-2 text-sm text-muted">
                  {t('statistics.goalsCompleted', { count: data.goals.completed, percent: formatPercent(data.goals.percent) })}
                </p>
              </Card>
            )}
          </div>
        )
      }}
    </QueryView>
  )
}

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={`tabular font-semibold ${className ?? ''}`}>{value}</dd>
    </div>
  )
}
