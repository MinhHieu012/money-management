import { ChevronLeft, ChevronRight, Pencil, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import {
  useCategories,
  useDeleteTransaction,
  usePaymentMethods,
  useRestoreTransaction,
  useTransactions,
} from '../../api/hooks'
import type { Transaction, TransactionQuery, TransactionSort, TransactionType } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import {
  Button,
  Card,
  CategoryIcon,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  QueryView,
  Segmented,
  Select,
  SignedAmount,
  Skeleton,
} from '../../components/ui'
import { formatDate, formatDayHeading, monthRange } from '../../lib/date'
import { formatSigned } from '../../lib/money'
import { useIsWide } from '../../lib/useMediaQuery'
import { useTransactionDialog } from './TransactionDialog'
import { TransactionItem } from './TransactionItem'

const PAGE_SIZE = 20

const TYPE_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'EXPENSE', label: 'Chi' },
  { value: 'INCOME', label: 'Thu' },
] as const

const SORT_OPTIONS: { value: TransactionSort; label: string }[] = [
  { value: 'date_desc', label: 'Mới nhất' },
  { value: 'date_asc', label: 'Cũ nhất' },
  { value: 'amount_desc', label: 'Số tiền giảm dần' },
  { value: 'amount_asc', label: 'Số tiền tăng dần' },
]

/** Everything that narrows the list. The search text is handled apart from the rest on phones. */
const FILTER_KEYS = ['type', 'from', 'to', 'categoryId', 'paymentMethodId'] as const

interface DetailDialogProps {
  transaction: Transaction | null
  onClose: () => void
  onEdit: (t: Transaction) => void
  onDelete: (t: Transaction) => void
}

function DetailDialog({ transaction: t, onClose, onEdit, onDelete }: DetailDialogProps) {
  return (
    <Modal open={t !== null} onClose={onClose} title="Chi tiết giao dịch">
      {t && (
        <>
          <div className="mb-5 flex items-center gap-3">
            <CategoryIcon icon={t.category.icon} color={t.category.color} className="size-12 text-2xl" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{t.note || t.category.name}</p>
              <SignedAmount type={t.type} amount={t.amount} className="text-xl" />
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted">Loại</dt>
            <dd>{t.type === 'INCOME' ? 'Khoản thu' : 'Khoản chi'}</dd>
            <dt className="text-muted">Danh mục</dt>
            <dd>{t.category.name}</dd>
            <dt className="text-muted">Thời gian</dt>
            <dd>
              {formatDate(t.date)} {t.time ?? ''}
            </dd>
            <dt className="text-muted">Phương thức</dt>
            <dd>
              {t.paymentMethod.icon} {t.paymentMethod.name}
            </dd>
            <dt className="text-muted">Ghi chú</dt>
            <dd className="break-words">{t.note || '—'}</dd>
          </dl>
          <ModalActions>
            <Button onClick={() => onDelete(t)}>
              <Trash2 className="size-4" aria-hidden />
              Xóa
            </Button>
            <Button variant="primary" onClick={() => onEdit(t)}>
              <Pencil className="size-4" aria-hidden />
              Sửa
            </Button>
          </ModalActions>
        </>
      )}
    </Modal>
  )
}

/** Consecutive transactions of the same day, in the order the API returned them. */
function groupByDate(transactions: Transaction[]): { date: string; items: Transaction[] }[] {
  const groups: { date: string; items: Transaction[] }[] = []
  for (const t of transactions) {
    const last = groups.at(-1)
    if (last?.date === t.date) last.items.push(t)
    else groups.push({ date: t.date, items: [t] })
  }
  return groups
}

export function TransactionsPage() {
  // Filters live in the URL, so a filtered view survives reloads and the back button.
  const [params, setParams] = useSearchParams()
  const [detail, setDetail] = useState<Transaction | null>(null)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [sheetOpen, setSheetOpen] = useState(false)
  const isWide = useIsWide()
  const openTransaction = useTransactionDialog()
  const confirm = useConfirm()
  const categories = useCategories({ includeArchived: true })
  const methods = usePaymentMethods()
  const remove = useDeleteTransaction()
  const restore = useRestoreTransaction()

  const updateParams = (changes: Record<string, string>) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (!('page' in changes)) next.delete('page')
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  }
  const setParam = (key: string, value: string) => updateParams({ [key]: value })

  // Wait for a pause in typing before searching.
  const searchTimer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(searchTimer.current), [])
  const onSearch = (value: string) => {
    setSearch(value)
    window.clearTimeout(searchTimer.current)
    searchTimer.current = window.setTimeout(() => setParam('q', value.trim()), 300)
  }

  const page = Number(params.get('page')) || 1
  const query: TransactionQuery = {
    page,
    pageSize: PAGE_SIZE,
    q: params.get('q') ?? undefined,
    type: (params.get('type') as TransactionType | null) ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    categoryId: Number(params.get('categoryId')) || undefined,
    paymentMethodId: Number(params.get('paymentMethodId')) || undefined,
    sort: (params.get('sort') as TransactionSort | null) ?? 'date_desc',
  }
  const transactions = useTransactions(query)
  const activeFilters = FILTER_KEYS.filter((key) => params.has(key)).length
  const hasFilters = activeFilters > 0 || params.has('q')
  const sortedByDate = query.sort === 'date_desc' || query.sort === 'date_asc'
  const month =
    query.from && query.to && query.from.endsWith('-01') && monthRange(query.from.slice(0, 7)).to === query.to
      ? query.from.slice(0, 7)
      : ''

  const clearFilters = () => {
    setSearch('')
    setParams({}, { replace: true })
  }

  const deleteTransaction = async (t: Transaction) => {
    const confirmed = await confirm({
      title: 'Xóa giao dịch?',
      message: (
        <>
          <strong className="text-fg">{t.note || t.category.name}</strong> ({formatSigned(t.type, t.amount)}) sẽ bị xóa
          khỏi danh sách và các thống kê.
        </>
      ),
      confirmLabel: 'Xóa',
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(t.id)
      setDetail(null)
      toast.success('Đã xóa giao dịch', {
        action: {
          label: 'Hoàn tác',
          onClick: () => restore.mutate(t.id, { onError: (error) => toast.error(errorMessage(error)) }),
        },
      })
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const editTransaction = (t: Transaction) => {
    setDetail(null)
    openTransaction({ transaction: t })
  }

  const searchBox = (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input
        type="search"
        aria-label="Tìm theo ghi chú hoặc danh mục"
        placeholder="Tìm giao dịch"
        className="pl-9"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
    </div>
  )

  const typeFilter = (
    <Segmented
      label="Loại giao dịch"
      options={TYPE_OPTIONS}
      value={(params.get('type') ?? '') as (typeof TYPE_OPTIONS)[number]['value']}
      onChange={(value) => setParam('type', value)}
      className="max-md:w-full"
    />
  )

  // The same fields serve the inline bar on wide screens and the bottom sheet on phones.
  const filterFields = (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Field label="Tháng" className="max-md:col-span-2">
        {(control) => (
          <Input
            type="month"
            {...control}
            value={month}
            onChange={(event) => updateParams(event.target.value ? { ...monthRange(event.target.value) } : { from: '', to: '' })}
          />
        )}
      </Field>
      <Field label="Từ ngày">
        {(control) => (
          <Input type="date" {...control} value={query.from ?? ''} max={query.to} onChange={(event) => setParam('from', event.target.value)} />
        )}
      </Field>
      <Field label="Đến ngày">
        {(control) => (
          <Input type="date" {...control} value={query.to ?? ''} min={query.from} onChange={(event) => setParam('to', event.target.value)} />
        )}
      </Field>
      <Field label="Danh mục" className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={params.get('categoryId') ?? ''} onChange={(event) => setParam('categoryId', event.target.value)}>
            <option value="">Tất cả</option>
            {categories.data
              ?.filter((c) => !query.type || c.type === query.type)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                  {c.archived ? ' (đã lưu trữ)' : ''}
                </option>
              ))}
          </Select>
        )}
      </Field>
      <Field label="Phương thức" className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={params.get('paymentMethodId') ?? ''} onChange={(event) => setParam('paymentMethodId', event.target.value)}>
            <option value="">Tất cả</option>
            {methods.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.icon} {m.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Sắp xếp" className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={query.sort} onChange={(event) => setParam('sort', event.target.value === 'date_desc' ? '' : event.target.value)}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  )

  const row = (t: Transaction) => (
    <TransactionItem
      key={t.id}
      transaction={t}
      hideDate={sortedByDate}
      onOpen={() => setDetail(t)}
      // On phones the row opens the detail sheet, which holds edit and delete at thumb height.
      actions={
        isWide && (
          <>
            <IconButton label={`Sửa: ${t.note || t.category.name}`} onClick={() => editTransaction(t)}>
              <Pencil className="size-4" aria-hidden />
            </IconButton>
            <IconButton label={`Xóa: ${t.note || t.category.name}`} onClick={() => void deleteTransaction(t)}>
              <Trash2 className="size-4" aria-hidden />
            </IconButton>
          </>
        )
      }
    />
  )

  return (
    <>
      <PageHeader title="Giao dịch" description="Toàn bộ lịch sử thu chi của bạn." />

      {isWide ? (
        <Card className="mb-4">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {searchBox}
            {typeFilter}
          </div>
          {filterFields}
          {hasFilters && (
            <Button size="sm" variant="ghost" className="mt-3" onClick={clearFilters}>
              <X className="size-4" aria-hidden />
              Xóa bộ lọc
            </Button>
          )}
        </Card>
      ) : (
        <div className="mb-3 flex items-center gap-2">
          {searchBox}
          <Button onClick={() => setSheetOpen(true)} aria-haspopup="dialog" className="shrink-0">
            <SlidersHorizontal className="size-4" aria-hidden />
            Bộ lọc
            {activeFilters > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-fg px-1.5 text-xs text-bg">
                {activeFilters}
                <span className="sr-only"> đang áp dụng</span>
              </span>
            )}
          </Button>
        </div>
      )}

      <Modal open={sheetOpen && !isWide} onClose={() => setSheetOpen(false)} title="Bộ lọc">
        <div className="flex flex-col gap-4">
          {typeFilter}
          {filterFields}
        </div>
        <ModalActions>
          <Button onClick={clearFilters} disabled={!hasFilters}>
            Xóa bộ lọc
          </Button>
          <Button variant="primary" onClick={() => setSheetOpen(false)}>
            Xem kết quả
          </Button>
        </ModalActions>
      </Modal>

      <Card>
        <QueryView
          query={transactions}
          loading={
            <div className="flex flex-col gap-3" aria-busy>
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          }
        >
          {({ data, meta }) => {
            const pageCount = Math.max(1, Math.ceil(meta.total / meta.pageSize))
            if (data.length === 0) {
              return hasFilters ? (
                <EmptyState
                  title="Không có giao dịch phù hợp"
                  description="Thử đổi từ khóa hoặc nới bộ lọc."
                  action={<Button onClick={clearFilters}>Xóa bộ lọc</Button>}
                />
              ) : (
                <EmptyState
                  title="Chưa có giao dịch nào"
                  description="Ghi lại khoản thu hoặc khoản chi đầu tiên để bắt đầu theo dõi."
                  action={
                    <Button variant="primary" onClick={() => openTransaction()}>
                      <Plus className="size-4" aria-hidden />
                      Thêm giao dịch
                    </Button>
                  }
                />
              )
            }
            return (
              <>
                <p className="mb-2 text-sm text-muted" aria-live="polite">
                  {meta.total} giao dịch
                </p>
                {sortedByDate ? (
                  <div className="flex flex-col gap-3">
                    {groupByDate(data).map((group) => (
                      <section key={group.date}>
                        <h2 className="mb-1 text-sm font-semibold text-muted">{formatDayHeading(group.date)}</h2>
                        <ul className="-mx-2 flex flex-col">{group.items.map(row)}</ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <ul className="-mx-2 flex flex-col">{data.map(row)}</ul>
                )}
                {pageCount > 1 && (
                  <nav aria-label="Phân trang" className="mt-4 flex items-center justify-center gap-3">
                    <IconButton label="Trang trước" disabled={page <= 1} onClick={() => setParam('page', String(page - 1))}>
                      <ChevronLeft className="size-5" aria-hidden />
                    </IconButton>
                    <span className="text-sm">
                      Trang {meta.page} / {pageCount}
                    </span>
                    <IconButton label="Trang sau" disabled={page >= pageCount} onClick={() => setParam('page', String(page + 1))}>
                      <ChevronRight className="size-5" aria-hidden />
                    </IconButton>
                  </nav>
                )}
              </>
            )
          }}
        </QueryView>
      </Card>

      <DetailDialog transaction={detail} onClose={() => setDetail(null)} onEdit={editTransaction} onDelete={(t) => void deleteTransaction(t)} />
    </>
  )
}
