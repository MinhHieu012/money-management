import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useBudgets, useCategoryStats, useSummary, useTimeseries, useTransactions } from '../../api/hooks'
import { CategoryDonut, SeriesChart } from '../../components/charts'
import { Button, Card, CardTitle, EmptyState, IconButton, PageHeader, QueryView, Skeleton } from '../../components/ui'
import { addMonths, formatMonth, monthOf, monthRange, today } from '../../lib/date'
import { formatMoney, formatPercent } from '../../lib/money'
import { BudgetRow } from '../budgets/BudgetRow'
import { useTransactionDialog } from '../transactions/TransactionDialog'
import { TransactionItem } from '../transactions/TransactionItem'

const linkClass = 'inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 md:min-h-0'

interface ChangeProps {
  /** Percent change versus last month, null when last month had no data */
  value: number | null
  /** Whether an increase is good news (income, balance) or bad news (spending) */
  upIsGood: boolean
}

function Change({ value, upIsGood }: ChangeProps) {
  if (value === null) return <p className="text-sm text-muted">Chưa có dữ liệu tháng trước</p>
  if (value === 0) return <p className="text-sm text-muted">Không đổi so với tháng trước</p>
  const up = value > 0
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <p className={clsx('flex flex-wrap items-center gap-x-1 text-sm font-medium', up === upIsGood ? 'text-income' : 'text-expense')}>
      <Icon className="size-4" aria-hidden />
      {up ? '↑' : '↓'} {formatPercent(Math.abs(value))} <span className="font-normal text-muted">so với tháng trước</span>
    </p>
  )
}

interface SummaryCardProps {
  label: string
  amount: number
  sign: string
  change: number | null
  upIsGood: boolean
  /** The headline figure: full width and larger on phones */
  primary?: boolean
}

function SummaryCard({ label, amount, sign, change, upIsGood, primary }: SummaryCardProps) {
  return (
    <Card label={label} className={clsx(primary && 'max-lg:col-span-2')}>
      <p className="text-sm text-muted">{label}</p>
      <p className={clsx('tabular mt-1 mb-2 font-bold break-words', primary ? 'text-3xl lg:text-2xl' : 'text-lg md:text-2xl')}>
        {sign}
        {formatMoney(amount)}
      </p>
      <Change value={change} upIsGood={upIsGood} />
    </Card>
  )
}

const listSkeleton = (
  <div className="flex flex-col gap-3" aria-busy>
    <Skeleton className="h-12" />
    <Skeleton className="h-12" />
    <Skeleton className="h-12" />
  </div>
)

export function DashboardPage() {
  const currentMonth = monthOf(today())
  const [month, setMonth] = useState(currentMonth)
  const range = monthRange(month)
  const openTransaction = useTransactionDialog()

  const summary = useSummary(range)
  const categories = useCategoryStats(range)
  const monthly = useTimeseries({ from: monthRange(addMonths(month, -5)).from, to: range.to }, 'month')
  const recent = useTransactions({ pageSize: 5 })
  const budgets = useBudgets(month)

  const isNewUser = recent.data?.meta.total === 0

  return (
    <>
      <PageHeader
        title="Tổng quan"
        description="Tháng này bạn kiếm được bao nhiêu, tiêu bao nhiêu và tiền đang đi đâu."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1 max-md:w-full">
            <IconButton label="Tháng trước" onClick={() => setMonth(addMonths(month, -1))}>
              <ChevronLeft className="size-5" aria-hidden />
            </IconButton>
            <span className="min-w-32 flex-1 text-center text-sm font-semibold" aria-live="polite">
              {formatMonth(month)}
            </span>
            <IconButton label="Tháng sau" disabled={month >= currentMonth} onClick={() => setMonth(addMonths(month, 1))}>
              <ChevronRight className="size-5" aria-hidden />
            </IconButton>
          </div>
        }
      />

      {isNewUser && (
        <Card className="mb-4 bg-accent/20">
          <h2 className="text-lg font-bold">Chào mừng bạn 👋</h2>
          <p className="mt-1 mb-4 max-w-xl text-sm text-muted">
            Hãy ghi lại khoản thu hoặc khoản chi đầu tiên. Tổng quan, thống kê và ngân sách sẽ tự cập nhật theo những
            gì bạn nhập.
          </p>
          <Button variant="primary" onClick={() => openTransaction()}>
            <Plus className="size-4" aria-hidden />
            Thêm giao dịch đầu tiên
          </Button>
        </Card>
      )}

      {/* Phones and tablets lead with the balance across the full width, then income and spending side by side. */}
      <QueryView
        query={summary}
        loading={
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3" aria-busy>
            <Skeleton className="h-32 max-lg:col-span-2" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        }
      >
        {(data) => (
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
            <SummaryCard
              primary
              label="Số dư"
              sign={data.balance < 0 ? '− ' : ''}
              amount={Math.abs(data.balance)}
              change={data.change.balance}
              upIsGood
            />
            <SummaryCard label="Thu nhập" sign={'+ '} amount={data.income} change={data.change.income} upIsGood />
            <SummaryCard label="Chi tiêu" sign={'− '} amount={data.expense} change={data.change.expense} upIsGood={false} />
          </div>
        )}
      </QueryView>

      {/* What needs attention (budgets, latest activity) comes before the charts on every screen size. */}
      <div className="mt-3 grid gap-3 md:mt-4 md:gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle
            action={
              <Link to="/budgets" className={linkClass}>
                Quản lý
              </Link>
            }
          >
            Ngân sách {formatMonth(month).toLowerCase()}
          </CardTitle>
          <QueryView query={budgets} loading={listSkeleton}>
            {(data) => {
              const all = [...(data.overall ? [data.overall] : []), ...data.categories]
              return all.length === 0 ? (
                <EmptyState
                  title="Chưa đặt ngân sách"
                  description="Đặt hạn mức chi tiêu để được cảnh báo trước khi tiêu quá tay."
                  action={
                    <Link to="/budgets" className={linkClass}>
                      Tạo ngân sách
                    </Link>
                  }
                />
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {all.map((budget) => (
                    <BudgetRow key={budget.id} budget={budget} />
                  ))}
                </ul>
              )
            }}
          </QueryView>
        </Card>

        <Card>
          <CardTitle
            action={
              <Link to="/transactions" className={linkClass}>
                Xem tất cả
              </Link>
            }
          >
            Giao dịch gần đây
          </CardTitle>
          <QueryView query={recent} loading={listSkeleton}>
            {(page) =>
              page.data.length === 0 ? (
                <EmptyState title="Chưa có giao dịch" description="Giao dịch bạn thêm sẽ xuất hiện ở đây." />
              ) : (
                <ul className="-mx-2 flex flex-col">
                  {page.data.map((transaction) => (
                    <TransactionItem key={transaction.id} transaction={transaction} />
                  ))}
                </ul>
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>Chi tiêu theo danh mục</CardTitle>
          <QueryView query={categories} loading={<Skeleton className="h-56" />}>
            {(stats) =>
              stats.items.length === 0 ? (
                <EmptyState
                  title="Chưa có khoản chi nào"
                  description={`Các khoản chi trong ${formatMonth(month).toLowerCase()} sẽ được chia theo danh mục ở đây.`}
                />
              ) : (
                // Side by side once the card itself is wide enough, whatever the screen size.
                <div className="grid items-center gap-5 @md:grid-cols-[minmax(0,13rem)_1fr]">
                  <CategoryDonut stats={stats} />
                  <div>
                    <p className="mb-3 text-sm text-muted">
                      Chi nhiều nhất:{' '}
                      <strong className="text-fg">
                        {stats.items[0].category.icon} {stats.items[0].category.name}
                      </strong>{' '}
                      ({formatPercent(stats.items[0].percent)})
                    </p>
                    <ul className="flex flex-col gap-2">
                      {stats.items.slice(0, 6).map((item) => (
                        <li key={item.category.id} className="flex items-center gap-2 text-sm">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.category.color }} aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{item.category.name}</span>
                          <span className="tabular text-muted">{formatPercent(item.percent)}</span>
                          <span className="tabular w-28 text-right font-medium">{formatMoney(item.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )
            }
          </QueryView>
        </Card>

        <Card>
          <CardTitle>So sánh 6 tháng gần nhất</CardTitle>
          <QueryView query={monthly} loading={<Skeleton className="h-64" />}>
            {(data) => (
              <SeriesChart
                points={data.points}
                granularity="month"
                series={['income', 'expense']}
                label="Thu nhập và chi tiêu theo tháng"
              />
            )}
          </QueryView>
        </Card>
      </div>
    </>
  )
}
