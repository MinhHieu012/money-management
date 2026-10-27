import { router, useLocalSearchParams } from 'expo-router'
import { Search, SlidersHorizontal } from '@/components/icons'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { errorMessage } from '../../api/client'
import { useAccounts, useCategories, useDeleteTransaction, usePaymentMethods, useRestoreTransaction, useTransactionList } from '../../api/hooks'
import type { Transaction, TransactionFilter, TransactionSort, TransactionType } from '../../api/types'
import { DateField } from '../../components/DateField'
import { TransactionRow } from '../../components/finance'
import { Sheet, useToast } from '../../components/overlay'
import { Button, Chips, EmptyState, ErrorState, Field, Input, ListSkeleton, Segmented, SignedAmount, T } from '../../components/ui'
import { formatDate, formatDayHeading } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { formatMoney, formatSigned, formatSignedBalance } from '../../lib/money'
import { useTheme } from '../../lib/theme'

const SORTS: TransactionSort[] = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc']
const DEFAULT_SORT: TransactionSort = 'date_desc'
/** Stands for "no choice" in a chip group, where every option needs a value. */
const ALL = 0

type Filter = Omit<TransactionFilter, 'q'>

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

const appliedCount = (filter: Filter) =>
  [filter.from, filter.to, filter.type, filter.categoryId, filter.paymentMethodId, filter.accountId].filter(Boolean).length +
  (filter.sort && filter.sort !== DEFAULT_SORT ? 1 : 0)

interface FilterSheetProps {
  open: boolean
  filter: Filter
  onApply: (filter: Filter) => void
  onClose: () => void
}

/** Every filter in one sheet, applied together, instead of a row of controls above the list. */
function FilterSheet({ open, filter, onApply, onClose }: FilterSheetProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(filter)
  const [wasOpen, setWasOpen] = useState(open)
  // Reopening starts from what is applied, not from an abandoned draft.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setDraft(filter)
  }
  const categories = useCategories({ includeArchived: true })
  const methods = usePaymentMethods()
  const accounts = useAccounts()
  const set = (patch: Filter) => setDraft((current) => ({ ...current, ...patch }))

  const categoryOptions = (categories.data ?? [])
    .filter((category) => !draft.type || category.type === draft.type)
    .map((category) => ({
      value: category.id,
      icon: category.icon,
      label: category.archived ? t('transactions.archivedOption', { name: category.name }) : category.name,
    }))
  const rangeError = draft.from && draft.to && draft.to < draft.from ? t('statistics.errorRange') : undefined

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('transactions.filters')}
      footer={
        <>
          <Button style={styles.grow} onPress={() => onApply({ sort: DEFAULT_SORT })}>
            {t('transactions.clearFilters')}
          </Button>
          <Button style={styles.grow} variant="primary" disabled={!!rangeError} onPress={() => onApply(draft)}>
            {t('transactions.showResults')}
          </Button>
        </>
      }
    >
      <Segmented<TransactionType | 'ALL'>
        label={t('transactions.typeLabel')}
        options={[
          { value: 'ALL', label: t('common.all') },
          { value: 'EXPENSE', label: t('transactions.typeExpense') },
          { value: 'INCOME', label: t('transactions.typeIncome') },
        ]}
        value={draft.type ?? 'ALL'}
        // Categories belong to one type, so a chosen category is dropped with the type.
        onChange={(type) => set({ type: type === 'ALL' ? undefined : type, categoryId: undefined })}
      />

      <View style={styles.row}>
        <View style={styles.grow}>
          <Field label={t('common.fromDate')}>
            <DateField mode="date" label={t('common.fromDate')} value={draft.from ?? null} onChange={(from) => set({ from: from ?? undefined })} clearable />
          </Field>
        </View>
        <View style={styles.grow}>
          <Field label={t('common.toDate')} error={rangeError}>
            <DateField mode="date" label={t('common.toDate')} value={draft.to ?? null} onChange={(to) => set({ to: to ?? undefined })} clearable />
          </Field>
        </View>
      </View>

      <Chips
        label={t('common.category')}
        options={[{ value: ALL, label: t('common.all') }, ...categoryOptions]}
        value={draft.categoryId ?? ALL}
        onChange={(id) => set({ categoryId: id || undefined })}
      />
      <Chips
        label={t('transactions.formPaymentMethod')}
        options={[
          { value: ALL, label: t('common.all') },
          ...(methods.data ?? []).map((method) => ({ value: method.id, label: method.name, icon: method.icon })),
        ]}
        value={draft.paymentMethodId ?? ALL}
        onChange={(id) => set({ paymentMethodId: id || undefined })}
      />
      {accounts.data && accounts.data.length > 0 && (
        <Chips
          label={t('accounts.account')}
          options={[{ value: ALL, label: t('common.all') }, ...accounts.data.map((account) => ({ value: account.id, label: account.name }))]}
          value={draft.accountId ?? ALL}
          onChange={(id) => set({ accountId: id || undefined })}
        />
      )}
      <Chips
        label={t('transactions.sortLabel')}
        options={SORTS.map((sort) => ({ value: sort, label: t(`transactions.sort.${sort}`) }))}
        value={draft.sort ?? DEFAULT_SORT}
        onChange={(sort) => set({ sort })}
      />
    </Sheet>
  )
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailLine}>
      <T size="sm" color="muted">
        {label}
      </T>
      <T style={styles.detailValue}>{value}</T>
    </View>
  )
}

export default function TransactionsScreen() {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim(), 300)
  const [filter, setFilter] = useState<Filter>({ sort: DEFAULT_SORT })
  // Statistics opens this tab on one category and range; each new ask replaces the filters.
  // ponytail: the same ask twice in a row is not applied again; add a nonce param if that matters.
  const params = useLocalSearchParams<{ categoryId?: string; type?: TransactionType; from?: string; to?: string }>()
  const asked = params.categoryId ? [params.categoryId, params.type, params.from, params.to].join('|') : ''
  const [seen, setSeen] = useState('')
  if (asked !== seen) {
    setSeen(asked)
    if (asked) setFilter({ sort: DEFAULT_SORT, categoryId: Number(params.categoryId), type: params.type, from: params.from, to: params.to })
  }
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detail, setDetail] = useState<Transaction | null>(null)
  const [pulled, setPulled] = useState(false)

  const list = useTransactionList({ ...filter, q: q || undefined })
  const remove = useDeleteTransaction()
  const restore = useRestoreTransaction()

  const rows = list.data?.pages.flatMap((page) => page.data) ?? []
  const total = list.data?.pages[0]?.meta.total ?? 0
  const totals = list.data?.pages[0]?.totals
  // What each day added up to, over every match; a day split across pages has the same total on both.
  const dayTotals = new Map(list.data?.pages.flatMap((page) => page.days.map((day) => [day.date, day] as const)))
  /** "Hôm nay, 14/10 · − 97.000đ": the day and what it added up to, as the API counted it. */
  const dayHeading = (date: string) => {
    const day = dayTotals.get(date)
    if (!day) return formatDayHeading(date)
    return t('transactions.dayHeading', { day: formatDayHeading(date), amount: formatSignedBalance(day.balance) })
  }
  const applied = appliedCount(filter)
  const filtered = applied > 0 || q !== ''

  // Days get a heading when the list is in date order; an amount order mixes days, so each row carries its date.
  const byDay = (filter.sort ?? DEFAULT_SORT).startsWith('date')
  const sections: { title: string | null; data: Transaction[] }[] = []
  for (const transaction of rows) {
    const title = byDay ? transaction.date : null
    const last = sections[sections.length - 1]
    if (last && last.title === title) last.data.push(transaction)
    else sections.push({ title, data: [transaction] })
  }

  // Deleted at once with an undo: a transaction is quick to put back.
  const deleteTransaction = (transaction: Transaction) => {
    setDetail(null)
    remove.mutate(transaction.id, {
      // Reported only once it has been deleted; the row leaves the list with the refetch.
      onSuccess: () =>
        toast.success(t('transactions.deleted'), {
          label: t('transactions.undo'),
          onPress: () => restore.mutate(transaction.id, { onError: (error) => toast.error(errorMessage(error)) }),
        }),
      onError: (error) => toast.error(errorMessage(error)),
    })
  }

  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <SectionList
        sections={sections}
        keyExtractor={(transaction) => String(transaction.id)}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={pulled && list.isRefetching}
            tintColor={c.muted}
            onRefresh={() => {
              setPulled(true)
              void list.refetch().finally(() => setPulled(false))
            }}
          />
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage()
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Input
                  accessibilityLabel={t('transactions.searchLabel')}
                  placeholder={t('transactions.searchPlaceholder')}
                  value={search}
                  onChangeText={setSearch}
                  returnKeyType="search"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                  style={styles.search}
                />
                <View pointerEvents="none" style={styles.searchIcon}>
                  <Search size={18} color={c.muted} />
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={applied ? `${t('transactions.filters')}: ${applied} ${t('transactions.filtersApplied')}` : t('transactions.filters')}
                onPress={() => setFiltersOpen(true)}
                style={[styles.filterButton, { backgroundColor: applied ? c.fg : c.field, borderColor: applied ? c.fg : c.fieldLine, borderRadius: r.control }]}
              >
                <SlidersHorizontal size={20} color={applied ? c.bg : c.fg} />
                {applied > 0 && (
                  <T size="sm" weight="700" color="bg">
                    {applied}
                  </T>
                )}
              </Pressable>
            </View>
            {list.data && total > 0 && (
              <T size="sm" color="muted">
                {t('transactions.count', { count: total })}
              </T>
            )}
            {totals && total > 0 && (
              <View accessibilityLabel={t('transactions.summaryLabel')} style={[styles.summary, { backgroundColor: c.surface2, borderRadius: r.control }]}>
                {[
                  { label: t('common.income'), value: formatSigned('INCOME', totals.income), color: 'income' as const },
                  { label: t('common.expense'), value: formatSigned('EXPENSE', totals.expense), color: 'expense' as const },
                  { label: t('statistics.difference'), value: `${totals.balance < 0 ? '− ' : ''}${formatMoney(Math.abs(totals.balance))}`, color: 'fg' as const },
                ].map((item) => (
                  <View key={item.label} style={styles.grow} accessible accessibilityLabel={`${item.label}: ${item.value}`}>
                    <T size="xs" color="muted">
                      {item.label}
                    </T>
                    <T size="sm" weight="700" color={item.color} tabular adjustsFontSizeToFit numberOfLines={1}>
                      {item.value}
                    </T>
                  </View>
                ))}
              </View>
            )}
          </View>
        }
        renderSectionHeader={({ section }) =>
          section.title ? (
            <T size="sm" weight="600" color="muted" style={styles.dayHeading} accessibilityRole="header">
              {dayHeading(section.title)}
            </T>
          ) : null
        }
        renderItem={({ item }) => <TransactionRow transaction={item} showDate={!byDay} onPress={() => setDetail(item)} />}
        ListEmptyComponent={
          list.data ? (
            filtered ? (
              <EmptyState
                title={t('transactions.noMatchTitle')}
                description={t('transactions.noMatchDescription')}
                action={
                  <Button
                    onPress={() => {
                      setSearch('')
                      setFilter({ sort: DEFAULT_SORT })
                    }}
                  >
                    {t('transactions.clearFilters')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title={t('transactions.emptyTitle')}
                description={t('transactions.emptyDescription')}
                action={
                  <Button variant="primary" onPress={() => router.push('/transaction')}>
                    {t('common.addTransaction')}
                  </Button>
                }
              />
            )
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <ListSkeleton rows={6} height={56} />
          )
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <ActivityIndicator color={c.muted} style={styles.footer} accessibilityLabel={t('m.common.loadingMore')} />
          ) : list.isFetchNextPageError ? (
            <ErrorState error={list.error} onRetry={() => void list.fetchNextPage()} />
          ) : null
        }
      />

      <FilterSheet
        open={filtersOpen}
        filter={filter}
        onClose={() => setFiltersOpen(false)}
        onApply={(next) => {
          setFilter(next)
          setFiltersOpen(false)
        }}
      />

      <Sheet
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={t('transactions.detailTitle')}
        footer={
          detail && (
            <>
              <Button style={styles.grow} variant="danger" onPress={() => deleteTransaction(detail)}>
                {t('common.delete')}
              </Button>
              <Button
                style={styles.grow}
                variant="primary"
                onPress={() => {
                  setDetail(null)
                  router.push({ pathname: '/transaction', params: { id: detail.id } })
                }}
              >
                {t('common.edit')}
              </Button>
            </>
          )
        }
      >
        {detail && (
          <View style={styles.detail}>
            <SignedAmount type={detail.type} amount={detail.amount} size="2xl" />
            <DetailLine
              label={t('transactions.detailType')}
              value={detail.type === 'EXPENSE' ? t('transactions.typeExpense') : t('transactions.typeIncome')}
            />
            <DetailLine label={t('transactions.detailTime')} value={[formatDate(detail.date), detail.time].filter(Boolean).join(' · ')} />
            <DetailLine label={t('common.category')} value={categoryText(detail.category)} />
            <DetailLine label={t('transactions.detailMethod')} value={`${detail.paymentMethod.icon} ${detail.paymentMethod.name}`} />
            {detail.account && <DetailLine label={t('accounts.account')} value={detail.account.name} />}
            {detail.note && <DetailLine label={t('transactions.formNote')} value={detail.note} />}
          </View>
        )}
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  header: { gap: 8, marginBottom: 4 },
  row: { flexDirection: 'row', gap: 12 },
  search: { paddingLeft: 40 },
  searchIcon: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' },
  filterButton: { minWidth: 48, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderWidth: 1 },
  dayHeading: { marginTop: 16, marginBottom: 2 },
  summary: { flexDirection: 'row', gap: 8, padding: 12 },
  footer: { paddingVertical: 16 },
  detail: { gap: 12 },
  detailLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  detailValue: { flex: 1, textAlign: 'right' },
})
