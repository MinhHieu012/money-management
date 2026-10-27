import { Check } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { ApiError, errorMessage } from '../api/client'
import { useAccounts, useBankDrafts, useCategories, useDiscardBankDrafts, usePaymentMethods, useSaveBankDrafts } from '../api/hooks'
import type { BankDraft, BulkRowError, Category, PaymentMethod, TransactionType } from '../api/types'
import type { TranslationKey } from '../i18n'
import { bankName } from '../lib/bankNotifications'
import type { DateRange } from '../lib/date'
import { categoryText } from '../lib/categoryIcons'
import { formatDate, today } from '../lib/date'
import { formatNumber } from '../lib/money'
import { getPref, setPref } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { Sheet, useConfirm, useToast } from './overlay'
import type { TransactionFormValues } from './TransactionForm'
import { toTransactionInput, transactionSchema } from './TransactionForm'
import { Button, Card, Chips, EmptyState, ErrorState, ErrorText, Field, Input, ListSkeleton, MoneyInput, Segmented, SignedAmount, T } from './ui'

// The bank notifications of a range of days, as drafts the user corrects and then saves
// together. What the API read is the starting point; every edit lives here until the save,
// and leaving the screen drops the edits but not the notifications.

/** A draft as it is being edited: the fields of a transaction, some still missing. */
interface Values {
  type: TransactionType | null
  amount: number | undefined
  categoryId: number | undefined
  paymentMethodId: number | undefined
  /** Left out while the app has no account */
  accountId: number | undefined
  date: string
  time: string | null
  note: string
}

/** Why a row cannot be saved yet, as a translation key; undefined when it can. */
function problemOf(values: Values): TranslationKey | undefined {
  if (values.type === null) return 'm.bank.errorType'
  const result = transactionSchema.safeParse(values)
  return result.success ? undefined : (result.error.issues[0].message as TranslationKey)
}

export function BankDrafts({ range }: { range: DateRange }) {
  const drafts = useBankDrafts(range)
  const categories = useCategories()
  const methods = usePaymentMethods()

  if (drafts.data && categories.data && methods.data) return <Loaded drafts={drafts.data} categories={categories.data} methods={methods.data} />
  if (drafts.isError || categories.isError || methods.isError) {
    return (
      <ErrorState
        error={drafts.error ?? categories.error ?? methods.error}
        onRetry={() => {
          void drafts.refetch()
          void categories.refetch()
          void methods.refetch()
        }}
      />
    )
  }
  return <ListSkeleton rows={3} height={64} />
}

function Loaded({ drafts, categories, methods }: { drafts: BankDraft[]; categories: Category[]; methods: PaymentMethod[] }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const confirm = useConfirm()
  const saver = useSaveBankDrafts()
  const discarder = useDiscardBankDrafts()

  const [edits, setEdits] = useState<Record<number, Partial<Values>>>({})
  const [picks, setPicks] = useState<Record<number, boolean>>({})
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [editing, setEditing] = useState<number | null>(null)
  const [assigning, setAssigning] = useState(false)

  const lastMethodId = Number(getPref('lastPaymentMethodId')) || undefined
  const defaultMethodId = methods.some((method) => method.id === lastMethodId) ? lastMethodId : methods[0]?.id
  const active = categories.filter((category) => !category.archived)
  // What the bank reports goes to the default account unless another one is chosen.
  const accounts = useAccounts().data ?? []
  const defaultAccountId = accounts.find((account) => account.isDefault)?.id

  const rows = drafts.map((draft) => {
    const values: Values = {
      type: draft.type,
      amount: draft.amount ?? undefined,
      categoryId: undefined,
      paymentMethodId: defaultMethodId,
      accountId: defaultAccountId,
      date: draft.date,
      time: draft.time,
      note: draft.note ?? '',
      ...edits[draft.id],
    }
    // Ready to be saved once it has a category; one already recorded has to be chosen on purpose.
    const picked = picks[draft.id] ?? (!draft.duplicate && values.type !== null && values.amount !== undefined)
    return { draft, values, picked, title: values.note || draft.text }
  })
  const chosen = rows.filter((row) => row.picked)
  const edited = rows.find((row) => row.draft.id === editing)

  const change = (ids: number[], patch: (values: Values) => Partial<Values>) => {
    setEdits((current) => {
      const next = { ...current }
      for (const row of rows) if (ids.includes(row.draft.id)) next[row.draft.id] = { ...current[row.draft.id], ...patch(row.values) }
      return next
    })
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(Number(id)))))
  }

  const save = async () => {
    const problems: Record<number, string> = {}
    for (const row of chosen) {
      const problem = problemOf(row.values)
      if (problem) problems[row.draft.id] = t(problem)
    }
    setErrors(problems)
    if (Object.keys(problems).length > 0) return
    try {
      const { created } = await saver.mutateAsync(
        chosen.map((row) => ({ id: row.draft.id, input: toTransactionInput(row.values as TransactionFormValues) })),
      )
      // Should the inbox fail to drop one, it comes back as the bank wrote it and unselected,
      // so the same transaction cannot be saved a second time by pressing Save again.
      const savedIds = chosen.map((row) => row.draft.id)
      setEdits((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !savedIds.includes(Number(id)))))
      setPicks((current) => ({ ...current, ...Object.fromEntries(savedIds.map((id) => [id, false])) }))
      const methodId = chosen[0].values.paymentMethodId
      if (methodId !== undefined) setPref('lastPaymentMethodId', String(methodId))
      toast.success(t('m.bank.saved', { count: created }))
    } catch (error) {
      // Nothing was saved. The API names the rows it refused, counting from 1.
      const refused = error instanceof ApiError ? (error.body.rows as BulkRowError[] | undefined) : undefined
      if (refused) setErrors(Object.fromEntries(refused.map(({ row, messages }) => [chosen[row - 1].draft.id, messages.join('; ')])))
      toast.error(errorMessage(error))
    }
  }

  const discard = async (ids: number[]) => {
    const confirmed = await confirm({
      title: t('m.bank.discardTitle', { count: ids.length }),
      message: t('m.bank.discardMessage'),
      confirmLabel: t('m.bank.discard'),
      danger: true,
    })
    if (!confirmed) return
    setEditing(null)
    discarder.mutate(ids, { onError: (error) => toast.error(errorMessage(error)) })
  }

  if (rows.length === 0) return <EmptyState title={t('m.bank.empty')} description={t('m.bank.onlyFromNow')} />

  const categoryChips = (type: TransactionType) =>
    active.filter((category) => category.type === type).map((category) => ({ value: category.id, label: category.name, icon: category.icon }))
  const methodChips = methods.map((method) => ({ value: method.id, label: method.name, icon: method.icon }))
  const chosenIds = chosen.map((row) => row.draft.id)
  /** The value every selected row shares, so the sheet shows what is already set. */
  const shared = <K extends keyof Values>(key: K, type?: TransactionType) => {
    const values = chosen.filter((row) => !type || row.values.type === type).map((row) => row.values[key])
    return values.length > 0 && values.every((value) => value === values[0]) ? values[0] : undefined
  }

  return (
    <>
      <Card>
        <T size="sm" color="muted" accessibilityLiveRegion="polite">
          {t('m.bank.selected', { count: chosen.length, total: rows.length })}
        </T>
        <Button disabled={chosen.length === 0} onPress={() => setAssigning(true)}>
          {t('m.bank.assign')}
        </Button>
        <View style={styles.actions}>
          <Button style={styles.grow} disabled={chosen.length === 0} loading={discarder.isPending} onPress={() => void discard(chosenIds)}>
            {t('m.bank.discardSelected', { count: chosen.length })}
          </Button>
          <Button variant="primary" style={styles.grow} disabled={chosen.length === 0} loading={saver.isPending} onPress={() => void save()}>
            {t('m.bank.save', { count: chosen.length })}
          </Button>
        </View>
      </Card>

      {/* ponytail: every row is rendered; move to a FlatList if a range routinely holds hundreds. */}
      <Card style={styles.list}>
        {rows.map(({ draft, values, picked, title }, index) => {
          const category = categories.find((item) => item.id === values.categoryId)
          const details = [formatDate(values.date), values.time, bankName(draft.app)].filter(Boolean).join(' · ')
          return (
            <View key={draft.id} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: c.line }]}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={t('m.bank.selectRow', { title })}
                accessibilityState={{ checked: picked }}
                onPress={() => setPicks((current) => ({ ...current, [draft.id]: !picked }))}
                style={styles.check}
              >
                <View style={[styles.box, { borderColor: picked ? c.fg : c.fieldLine, backgroundColor: picked ? c.fg : c.field, borderRadius: r.inner }]}>
                  {picked && <Check size={16} color={c.bg} />}
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('m.bank.editRow', { title })}
                onPress={() => setEditing(draft.id)}
                style={({ pressed }) => [styles.body, { opacity: pressed ? 0.6 : 1 }]}
              >
                <View style={styles.line}>
                  <T weight="500" numberOfLines={2} style={styles.grow}>
                    {title}
                  </T>
                  {values.amount === undefined ? (
                    <T size="sm" weight="600" color="warning">
                      {t('m.bank.noAmount')}
                    </T>
                  ) : values.type === null ? (
                    <T tabular weight="700">
                      {formatNumber(values.amount)}
                    </T>
                  ) : (
                    <SignedAmount type={values.type} amount={values.amount} />
                  )}
                </View>
                <T size="sm" color="muted" numberOfLines={1}>
                  {details}
                </T>
                <T size="sm" color={category ? 'muted' : 'warning'} numberOfLines={1}>
                  {category ? categoryText(category) : t('m.bank.noCategory')}
                </T>
                {draft.duplicate && (
                  <T size="sm" weight="600" color="warning">
                    {t('m.bank.duplicate')}
                  </T>
                )}
                {errors[draft.id] && <ErrorText>{errors[draft.id]}</ErrorText>}
              </Pressable>
            </View>
          )
        })}
      </Card>

      <Sheet
        open={assigning}
        onClose={() => setAssigning(false)}
        title={t('m.bank.assignTitle', { count: chosen.length })}
        footer={
          <Button variant="primary" style={styles.grow} onPress={() => setAssigning(false)}>
            {t('m.common.done')}
          </Button>
        }
      >
        {(['EXPENSE', 'INCOME'] as const).map(
          (type) =>
            chosen.some((row) => row.values.type === type) && (
              <Chips
                key={type}
                label={type === 'EXPENSE' ? t('common.category') : t('transactions.formIncomeCategory')}
                options={categoryChips(type)}
                value={shared('categoryId', type)}
                // A category belongs to one type: rows of the other type are left alone.
                onChange={(categoryId) => change(chosenIds, (values) => (values.type === type ? { categoryId } : {}))}
              />
            ),
        )}
        <Chips
          label={t('transactions.formPaymentMethod')}
          options={methodChips}
          value={shared('paymentMethodId')}
          onChange={(paymentMethodId) => change(chosenIds, () => ({ paymentMethodId }))}
        />
        {accounts.length > 0 && (
          <Chips
            label={t('accounts.account')}
            options={accounts.map((account) => ({ value: account.id, label: account.name }))}
            value={shared('accountId')}
            onChange={(accountId) => change(chosenIds, () => ({ accountId }))}
          />
        )}
      </Sheet>

      <Sheet
        open={edited !== undefined}
        onClose={() => setEditing(null)}
        title={t('m.bank.editTitle')}
        footer={
          <>
            <Button style={styles.grow} onPress={() => edited && void discard([edited.draft.id])}>
              {t('m.bank.discard')}
            </Button>
            <Button variant="primary" style={styles.grow} onPress={() => setEditing(null)}>
              {t('m.common.done')}
            </Button>
          </>
        }
      >
        {edited && (
          <DraftFields
            values={edited.values}
            original={edited.draft.text}
            categories={edited.values.type ? categoryChips(edited.values.type) : []}
            methods={methodChips}
            onChange={(patch) => change([edited.draft.id], () => patch)}
          />
        )}
      </Sheet>
    </>
  )
}

interface DraftFieldsProps {
  values: Values
  original: string
  categories: { value: number; label: string; icon: string }[]
  methods: { value: number; label: string; icon: string }[]
  onChange: (patch: Partial<Values>) => void
}

/** The fields of one draft, the same ones as the transaction form. */
function DraftFields({ values, original, categories, methods, onChange }: DraftFieldsProps) {
  const { t } = useTranslation()
  return (
    <>
      <Field label={t('m.bank.original')}>
        <T size="sm" color="muted" selectable>
          {original}
        </T>
      </Field>
      <Segmented
        label={t('transactions.typeLabel')}
        options={[
          { value: 'EXPENSE', label: t('transactions.typeExpense') },
          { value: 'INCOME', label: t('transactions.typeIncome') },
        ]}
        // Nothing is selected while the notification did not say which it is.
        value={values.type as TransactionType}
        // Categories belong to one type, so the previous choice no longer applies.
        onChange={(type) => onChange({ type, categoryId: undefined })}
      />
      <Field label={t('common.amount')}>
        <MoneyInput accessibilityLabel={t('common.amount')} value={values.amount} onChange={(amount) => onChange({ amount })} />
      </Field>
      {categories.length === 0 ? (
        <Field label={t('common.category')}>
          <T size="sm" color="muted">
            {values.type ? t('m.form.noCategories') : t('m.bank.chooseTypeFirst')}
          </T>
        </Field>
      ) : (
        <Chips
          label={values.type === 'INCOME' ? t('transactions.formIncomeCategory') : t('common.category')}
          options={categories}
          value={values.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
        />
      )}
      <View style={styles.actions}>
        <View style={styles.grow}>
          <Field label={t('transactions.formDate')}>
            <DateField mode="date" label={t('transactions.formDate')} value={values.date} onChange={(date) => onChange({ date: date ?? today() })} />
          </Field>
        </View>
        <View style={styles.grow}>
          <Field label={t('transactions.formTime')}>
            <DateField mode="time" label={t('transactions.formTime')} value={values.time} onChange={(time) => onChange({ time })} clearable />
          </Field>
        </View>
      </View>
      <Chips
        label={t('transactions.formPaymentMethod')}
        options={methods}
        value={values.paymentMethodId}
        onChange={(paymentMethodId) => onChange({ paymentMethodId })}
      />
      <Field label={t('transactions.formNote')}>
        <Input
          accessibilityLabel={t('transactions.formNote')}
          placeholder={t('transactions.formNotePlaceholder')}
          maxLength={255}
          value={values.note}
          onChangeText={(note) => onChange({ note })}
        />
      </Field>
    </>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  actions: { flexDirection: 'row', gap: 12 },
  list: { paddingVertical: 4, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8 },
  check: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  box: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  body: { flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
