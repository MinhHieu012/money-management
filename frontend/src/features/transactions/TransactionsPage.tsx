import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import {
  useCategories,
  useDeleteTransaction,
  useAccounts,
  usePaymentMethods,
  useRestoreTransaction,
  useTransactions,
} from '../../api/hooks'
import type { DayTotal, Transaction, TransactionQuery, TransactionSort, TransactionType } from '../../api/types'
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
import { formatDate, formatDayHeading, formatMonth, monthRange } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { formatMoney, formatSigned } from '../../lib/money'
import { useIsWide } from '../../lib/useMediaQuery'
import { useSaveDownload } from '../data/files'
import { useTransactionDialog } from './TransactionDialog'
import { TransactionItem } from './TransactionItem'

const PAGE_SIZE = 20

type TypeFilter = '' | TransactionType

const SORTS: TransactionSort[] = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc']

/** Everything that narrows the list. The search text is handled apart from the rest on phones. */
const FILTER_KEYS = ['type', 'from', 'to', 'categoryId', 'paymentMethodId', 'accountId'] as const

interface DetailDialogProps {
  transaction: Transaction | null
  onClose: () => void
  onEdit: (t: Transaction) => void
  onDelete: (t: Transaction) => void
}

function DetailDialog({ transaction: t, onClose, onEdit, onDelete }: DetailDialogProps) {
  const { t: translate } = useTranslation()
  return (
    <Modal open={t !== null} onClose={onClose} title={translate('transactions.detailTitle')}>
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
            <dt className="text-muted">{translate('transactions.detailType')}</dt>
            <dd>{t.type === 'INCOME' ? translate('transactions.typeIncome') : translate('transactions.typeExpense')}</dd>
            <dt className="text-muted">{translate('common.category')}</dt>
            <dd>{t.category.name}</dd>
            <dt className="text-muted">{translate('transactions.detailTime')}</dt>
            <dd>
              {formatDate(t.date)} {t.time ?? ''}
            </dd>
            <dt className="text-muted">{translate('transactions.detailMethod')}</dt>
            <dd>
              {t.paymentMethod.icon} {t.paymentMethod.name}
            </dd>
            {t.account && (
              <>
                <dt className="text-muted">{translate('accounts.account')}</dt>
                <dd>{t.account.name}</dd>
              </>
            )}
            <dt className="text-muted">{translate('transactions.formNote')}</dt>
            <dd className="break-words">{t.note || '—'}</dd>
          </dl>
          <ModalActions>
            <Button onClick={() => onDelete(t)}>
              <Trash2 className="size-4" aria-hidden />
              {translate('common.delete')}
            </Button>
            <Button variant="primary" onClick={() => onEdit(t)}>
              <Pencil className="size-4" aria-hidden />
              {translate('common.edit')}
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

/** "Hôm nay, 14/10 · − 97.000đ": the day and what it added up to, from the totals the API sent with the page. */
function dayHeading(date: string, days: DayTotal[], translate: TFunction) {
  const day = days.find((d) => d.date === date)
  if (!day) return formatDayHeading(date)
  const amount = formatSigned(day.balance < 0 ? 'EXPENSE' : 'INCOME', Math.abs(day.balance))
  return translate('transactions.dayHeading', { day: formatDayHeading(date), amount })
}

export function TransactionsPage() {
  const { t: translate } = useTranslation()
  // Filters live in the URL, so a filtered view survives reloads and the back button.
  const [params, setParams] = useSearchParams()
  const [detail, setDetail] = useState<Transaction | null>(null)
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [sheetOpen, setSheetOpen] = useState(false)
  const isWide = useIsWide()
  const openTransaction = useTransactionDialog()
  const categories = useCategories({ includeArchived: true })
  const methods = usePaymentMethods()
  const accounts = useAccounts()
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
    accountId: Number(params.get('accountId')) || undefined,
    sort: (params.get('sort') as TransactionSort | null) ?? 'date_desc',
  }
  const transactions = useTransactions(query)
  const { save, pending } = useSaveDownload()
  // The same filters without the paging: the file holds every match, not this page.
  const { page: _page, pageSize: _pageSize, ...filter } = query
  const activeFilters = FILTER_KEYS.filter((key) => params.has(key)).length
  const hasFilters = activeFilters > 0 || params.has('q')
  const sortedByDate = query.sort === 'date_desc' || query.sort === 'date_asc'
  const month =
    query.from && query.to && query.from.endsWith('-01') && monthRange(query.from.slice(0, 7)).to === query.to
      ? query.from.slice(0, 7)
      : ''

  const named = <T extends { id: number; name: string }>(list: T[] | undefined, key: string) =>
    list?.find((item) => item.id === Number(params.get(key)))
  const category = named(categories.data, 'categoryId')
  const chips: { label: string; clear: Record<string, string> }[] = [
    ...(month
      ? [{ label: formatMonth(month), clear: { from: '', to: '' } }]
      : [
          ...(query.from ? [{ label: translate('transactions.filterFrom', { date: formatDate(query.from) }), clear: { from: '' } }] : []),
          ...(query.to ? [{ label: translate('transactions.filterTo', { date: formatDate(query.to) }), clear: { to: '' } }] : []),
        ]),
    ...(query.type ? [{ label: query.type === 'INCOME' ? translate('transactions.typeIncome') : translate('transactions.typeExpense'), clear: { type: '' } }] : []),
    ...(category ? [{ label: categoryText(category), clear: { categoryId: '' } }] : []),
    ...[named(methods.data, 'paymentMethodId')].flatMap((m) => (m ? [{ label: m.name, clear: { paymentMethodId: '' } }] : [])),
    ...[named(accounts.data, 'accountId')].flatMap((a) => (a ? [{ label: a.name, clear: { accountId: '' } }] : [])),
    ...(query.sort && query.sort !== 'date_desc' ? [{ label: translate(`transactions.sort.${query.sort}`), clear: { sort: '' } }] : []),
  ]

  const clearFilters = () => {
    setSearch('')
    setParams({}, { replace: true })
  }

  // Deleted at once with an undo, as on the phone: a transaction is quick to put back.
  const deleteTransaction = async (t: Transaction) => {
    try {
      await remove.mutateAsync(t.id)
      setDetail(null)
      toast.success(translate('transactions.deleted'), {
        action: {
          label: translate('transactions.undo'),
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
        aria-label={translate('transactions.searchLabel')}
        placeholder={translate('transactions.searchPlaceholder')}
        className="pl-9"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
    </div>
  )

  const typeFilter = (
    <Segmented
      label={translate('transactions.typeLabel')}
      options={[
        { value: '', label: translate('common.all') },
        { value: 'EXPENSE', label: translate('common.expenseShort') },
        { value: 'INCOME', label: translate('common.incomeShort') },
      ]}
      value={(params.get('type') ?? '') as TypeFilter}
      onChange={(value) => setParam('type', value)}
      className="w-full"
    />
  )

  // The same fields serve the inline bar on wide screens and the bottom sheet on phones.
  const filterFields = (
    <div className="grid grid-cols-2 gap-3">
      <Field label={translate('common.month')} className="max-md:col-span-2">
        {(control) => (
          <Input
            type="month"
            {...control}
            value={month}
            onChange={(event) => updateParams(event.target.value ? { ...monthRange(event.target.value) } : { from: '', to: '' })}
          />
        )}
      </Field>
      <Field label={translate('common.fromDate')}>
        {(control) => (
          <Input type="date" {...control} value={query.from ?? ''} max={query.to} onChange={(event) => setParam('from', event.target.value)} />
        )}
      </Field>
      <Field label={translate('common.toDate')}>
        {(control) => (
          <Input type="date" {...control} value={query.to ?? ''} min={query.from} onChange={(event) => setParam('to', event.target.value)} />
        )}
      </Field>
      <Field label={translate('common.category')} className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={params.get('categoryId') ?? ''} onChange={(event) => setParam('categoryId', event.target.value)}>
            <option value="">{translate('common.all')}</option>
            {categories.data
              ?.filter((c) => !query.type || c.type === query.type)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.archived ? translate('transactions.archivedOption', { name: categoryText(c) }) : categoryText(c)}
                </option>
              ))}
          </Select>
        )}
      </Field>
      <Field label={translate('transactions.detailMethod')} className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={params.get('paymentMethodId') ?? ''} onChange={(event) => setParam('paymentMethodId', event.target.value)}>
            <option value="">{translate('common.all')}</option>
            {methods.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.icon} {m.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {accounts.data && accounts.data.length > 0 && (
        <Field label={translate('accounts.account')} className="max-md:col-span-2">
          {(control) => (
            <Select {...control} value={params.get('accountId') ?? ''} onChange={(event) => setParam('accountId', event.target.value)}>
              <option value="">{translate('common.all')}</option>
              {accounts.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label={translate('transactions.sortLabel')} className="max-md:col-span-2">
        {(control) => (
          <Select {...control} value={query.sort} onChange={(event) => setParam('sort', event.target.value === 'date_desc' ? '' : event.target.value)}>
            {SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {translate(`transactions.sort.${sort}`)}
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
          <span className="flex opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
            <IconButton label={translate('transactions.editItem', { title: t.note || t.category.name })} onClick={() => editTransaction(t)}>
              <Pencil className="size-4" aria-hidden />
            </IconButton>
            <IconButton label={translate('transactions.deleteItem', { title: t.note || t.category.name })} onClick={() => void deleteTransaction(t)}>
              <Trash2 className="size-4" aria-hidden />
            </IconButton>
          </span>
        )
      }
    />
  )

  return (
    <>
      <PageHeader
        title={translate('transactions.title')}
        description={translate('transactions.description')}
        actions={
          <Button
            title={translate('data.exportMatching')}
            loading={pending === 'excel'}
            disabled={!transactions.data || transactions.data.meta.total === 0}
            onClick={() => save({ kind: 'excel', query: filter })}
          >
            <Download className="size-4" aria-hidden />
            {translate('data.exportExcel')}
          </Button>
        }
      />

      <div className="mb-3 flex flex-col gap-3 md:mb-4">
        <div className="max-w-xl">{searchBox}</div>
        <ul className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <li key={chip.label}>
              <button
                type="button"
                aria-label={translate('transactions.removeFilter', { label: chip.label })}
                onClick={() => updateParams(chip.clear)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-fg bg-fg px-3 text-sm font-semibold text-bg transition hover:opacity-90 md:min-h-9"
              >
                {chip.label}
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-field px-3 text-sm font-medium transition hover:bg-surface-2 md:min-h-9"
            >
              <Plus className="size-4" aria-hidden />
              {translate('transactions.filters')}
              {activeFilters > 0 && <span className="sr-only">: {activeFilters} {translate('transactions.filtersApplied')}</span>}
            </button>
          </li>
          {chips.length > 1 && (
            <li>
              <Button size="sm" variant="ghost" onClick={clearFilters}>
                {translate('transactions.clearFilters')}
              </Button>
            </li>
          )}
        </ul>
      </div>

      <Modal open={sheetOpen} onClose={() => setSheetOpen(false)} title={translate('transactions.filters')}>
        <div className="flex flex-col gap-4">
          {typeFilter}
          {filterFields}
        </div>
        <ModalActions>
          <Button onClick={clearFilters} disabled={!hasFilters}>
            {translate('transactions.clearFilters')}
          </Button>
          <Button variant="primary" onClick={() => setSheetOpen(false)}>
            {translate('transactions.showResults')}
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
          {({ data, meta, totals, days }) => {
            const pageCount = Math.max(1, Math.ceil(meta.total / meta.pageSize))
            if (data.length === 0) {
              return hasFilters ? (
                <EmptyState
                  title={translate('transactions.noMatchTitle')}
                  description={translate('transactions.noMatchDescription')}
                  action={<Button onClick={clearFilters}>{translate('transactions.clearFilters')}</Button>}
                />
              ) : (
                <EmptyState
                  title={translate('transactions.emptyTitle')}
                  description={translate('transactions.emptyDescription')}
                  action={
                    <Button variant="primary" onClick={() => openTransaction()}>
                      <Plus className="size-4" aria-hidden />
                      {translate('common.addTransaction')}
                    </Button>
                  }
                />
              )
            }
            return (
              <>
                <p className="mb-2 text-sm text-muted" aria-live="polite">
                  {translate('transactions.count', { count: meta.total })}
                </p>
                <dl aria-label={translate('transactions.summaryLabel')} className="mb-4 grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-sm">
                  <div className="min-w-0">
                    <dt className="text-muted">{translate('common.income')}</dt>
                    <dd className="tabular font-semibold break-words text-income">{formatSigned('INCOME', totals.income)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted">{translate('common.expense')}</dt>
                    <dd className="tabular font-semibold break-words text-expense">{formatSigned('EXPENSE', totals.expense)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted">{translate('statistics.difference')}</dt>
                    <dd className="tabular font-semibold break-words">
                      {totals.balance < 0 ? '− ' : ''}
                      {formatMoney(Math.abs(totals.balance))}
                    </dd>
                  </div>
                </dl>
                {sortedByDate ? (
                  <div className="flex flex-col gap-3">
                    {groupByDate(data).map((group) => (
                      <section key={group.date}>
                        <h2 className="tabular mb-1 text-sm font-semibold text-muted">{dayHeading(group.date, days, translate)}</h2>
                        <ul className="-mx-2 flex flex-col">{group.items.map(row)}</ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <ul className="-mx-2 flex flex-col">{data.map(row)}</ul>
                )}
                {pageCount > 1 && (
                  <nav aria-label={translate('transactions.pagination')} className="mt-4 flex items-center justify-center gap-3">
                    <IconButton label={translate('transactions.previousPage')} disabled={page <= 1} onClick={() => setParam('page', String(page - 1))}>
                      <ChevronLeft className="size-5" aria-hidden />
                    </IconButton>
                    <span className="text-sm">
                      {translate('transactions.pageOf', { page: meta.page, total: pageCount })}
                    </span>
                    <IconButton label={translate('transactions.nextPage')} disabled={page >= pageCount} onClick={() => setParam('page', String(page + 1))}>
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
