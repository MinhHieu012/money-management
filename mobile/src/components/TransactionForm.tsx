import { zodResolver } from '@hookform/resolvers/zod'
import { HeaderHeightContext } from 'expo-router/react-navigation'
import type { ReactNode } from 'react'
import { createElement, useContext, useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { errorMessage } from '../api/client'
import { useAccounts, useCategories, useCreateTransaction, usePaymentMethods, useUpdateTransaction } from '../api/hooks'
import type { Account, Category, PaymentMethod, Transaction, TransactionInput } from '../api/types'
import type { TranslationKey } from '../i18n'
import { categoryIconOf } from '../lib/categoryIcons'
import { nowTime, today } from '../lib/date'
import { formatNumber, MAX_AMOUNT } from '../lib/money'
import { getPref, setPref } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { Sheet, useToast } from './overlay'
import { Banknote, Calendar, Check, ChevronRight, ChevronUp, Clock, Ellipsis, PenLine, Wallet } from './icons'
import { Button, Card, CategoryIcon, ErrorState, ErrorText, Field, Input, ListSkeleton, MoneyInput, Segmented, T } from './ui'

// Messages are translation keys, resolved when shown, so an open form follows a language switch.
const message = (key: TranslationKey) => key

/** The same rules as the API's `CreateTransactionDto`, checked before anything is sent. */
export const transactionSchema = z.object({
  type: z.enum(['EXPENSE', 'INCOME']),
  amount: z
    .number({ error: message('validation.amountRequired') })
    .int()
    .min(1, message('validation.amountPositive'))
    .max(MAX_AMOUNT, message('validation.amountTooLarge')),
  categoryId: z.number({ error: message('transactions.errorCategory') }),
  paymentMethodId: z.number({ error: message('transactions.errorMethod') }),
  // Only there once the app has accounts.
  accountId: z.number().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message('transactions.errorDate')),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  note: z.string().max(255, message('transactions.errorNote')),
})

export type TransactionFormValues = z.infer<typeof transactionSchema>

/** What goes to the API: the integer amount, and null rather than blank text. */
export function toTransactionInput(values: TransactionFormValues): TransactionInput {
  return { ...values, note: values.note.trim() || null }
}

export interface TransactionFormProps {
  /** Edit this transaction; omit to create a new one */
  transaction?: Transaction
  /** Initial values for a new transaction, e.g. from a recurring payment reminder */
  defaults?: Partial<TransactionInput>
  onSaved: (transaction: Transaction) => void
  /** Tells the screen whether leaving now would lose input */
  onDirtyChange?: (dirty: boolean) => void
  /** Runs once the values are valid, before anything is saved; resolving false saves nothing */
  beforeSave?: (values: TransactionFormValues) => Promise<boolean>
  /** The save button's label, for a screen whose save does more than save */
  submitLabel?: string
  /** Locks the save button while the screen still needs something */
  submitDisabled?: boolean
  /** Shown above the fields, inside the form's scroll */
  header?: ReactNode
}

export function TransactionForm(props: TransactionFormProps) {
  const categories = useCategories({ sort: 'usage' })
  const methods = usePaymentMethods()
  const accounts = useAccounts()

  if (categories.data && methods.data && accounts.data) {
    return <LoadedForm {...props} categories={categories.data} methods={methods.data} accounts={accounts.data} />
  }
  if (categories.isError || methods.isError || accounts.isError) {
    return (
      <ErrorState
        error={categories.error ?? methods.error ?? accounts.error}
        onRetry={() => {
          void categories.refetch()
          void methods.refetch()
          void accounts.refetch()
        }}
      />
    )
  }
  return (
    <View style={styles.content}>
      <ListSkeleton rows={4} />
    </View>
  )
}

interface LoadedFormProps extends TransactionFormProps {
  categories: Category[]
  methods: PaymentMethod[]
  accounts: Account[]
}

function LoadedForm({
  transaction,
  defaults,
  onSaved,
  onDirtyChange,
  beforeSave,
  submitLabel,
  submitDisabled,
  header,
  categories,
  methods,
  accounts,
}: LoadedFormProps) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const insets = useSafeAreaInsets()
  // The keyboard is measured from the top of the window, the form from below the header.
  const headerHeight = useContext(HeaderHeightContext) ?? 0
  const toast = useToast()
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const [preparing, setPreparing] = useState(false)
  const saving = preparing || create.isPending || update.isPending

  const lastMethodId = Number(getPref('lastPaymentMethodId')) || undefined
  const {
    control,
    handleSubmit,
    setValue,
    reset,
    getValues,
    formState: { errors, isDirty },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: transaction?.type ?? defaults?.type ?? 'EXPENSE',
      amount: transaction?.amount ?? defaults?.amount,
      categoryId: transaction?.category.id ?? defaults?.categoryId ?? undefined,
      paymentMethodId:
        transaction?.paymentMethod.id ??
        defaults?.paymentMethodId ??
        (methods.some((m) => m.id === lastMethodId) ? lastMethodId : methods[0]?.id),
      accountId: transaction?.account?.id ?? defaults?.accountId ?? accounts.find((account) => account.isDefault)?.id,
      date: transaction?.date ?? defaults?.date ?? today(),
      time: transaction ? transaction.time : (defaults?.time ?? nowTime()),
      note: transaction?.note ?? defaults?.note ?? '',
    },
  })

  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange])

  const shown = (key: string | undefined) => (key ? t(key as TranslationKey) : undefined)
  const type = useWatch({ control, name: 'type' })
  // An archived category is no longer offered, except on the transaction that already uses it.
  const categoryOptions = categories.filter((category) => category.type === type && !category.archived)
  if (transaction && transaction.type === type && !categoryOptions.some((category) => category.id === transaction.category.id)) {
    categoryOptions.push({ ...transaction.category, type, archived: true })
  }

  /** Saves; with `next`, stays open for another one instead of leaving. */
  const save = (next: boolean) => handleSubmit(async (values) => {
    if (beforeSave) {
      setPreparing(true)
      const proceed = await beforeSave(values).finally(() => setPreparing(false))
      if (!proceed) return
    }
    const payload = toTransactionInput(values)
    try {
      const saved = transaction ? await update.mutateAsync({ id: transaction.id, ...payload }) : await create.mutateAsync(payload)
      setPref('lastPaymentMethodId', String(values.paymentMethodId))
      // The form is clean again, so leaving it no longer asks to discard.
      onDirtyChange?.(false)
      toast.success(transaction ? t('transactions.updated') : t('transactions.created'))
      if (!next) return onSaved(saved)
      // The type, day, method and account usually stay the same from one to the next.
      reset({ ...getValues(), amount: undefined, categoryId: undefined as unknown as number, time: nowTime(), note: '' })
    } catch (error) {
      // Nothing was saved: the form stays open with its values.
      toast.error(errorMessage(error))
    }
  })

  const submit = save(false)
  const submitAndNew = save(true)

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {header}

        {/* What and how much: the type and the amount, set large, in the colour of the type. */}
        <Card style={styles.hero}>
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Segmented
                label={t('transactions.typeLabel')}
                options={[
                  { value: 'EXPENSE', label: t('transactions.typeExpense') },
                  { value: 'INCOME', label: t('transactions.typeIncome') },
                ]}
                value={field.value}
                onChange={(next) => {
                  field.onChange(next)
                  // Categories belong to one type, so the previous choice no longer applies.
                  setValue('categoryId', undefined as unknown as number)
                }}
              />
            )}
          />
          <Controller
            control={control}
            name="amount"
            render={({ field }) => {
              // The sign and the colour say which way the money goes; both stay quiet until there is an amount.
              const tone = field.value ? (type === 'INCOME' ? 'income' : 'expense') : 'muted'
              return (
                <View style={styles.amount}>
                  <MoneyInput
                    large
                    accessibilityLabel={t('common.amount')}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    autoFocus={!transaction}
                    prefix={
                      <T size="3xl" weight="700" color={tone}>
                        {type === 'INCOME' ? '+' : '−'}
                      </T>
                    }
                    accessibilityHint={type === 'INCOME' ? t('transactions.typeIncome') : t('transactions.typeExpense')}
                    style={{ color: c[tone] }}
                  />
                  {/* Round amounts in one tap each, added to what is there. */}
                  <View style={styles.quickRow}>
                    {QUICK_AMOUNTS.map((step) => (
                      <Pressable
                        key={step}
                        accessibilityRole="button"
                        accessibilityLabel={`+${formatNumber(step)}`}
                        onPress={() => field.onChange(Math.min(MAX_AMOUNT, (field.value ?? 0) + step))}
                        style={({ pressed }) => [styles.quick, { borderRadius: r.pill, backgroundColor: c.surface2, opacity: pressed ? 0.6 : 1 }]}
                      >
                        <T size="sm" weight="600" tabular numberOfLines={1}>
                          +{formatNumber(step)}
                        </T>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )
            }}
          />
          {errors.amount?.message && <ErrorText>{t(errors.amount.message as TranslationKey)}</ErrorText>}
        </Card>

        <Card>
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) =>
              categoryOptions.length === 0 ? (
                <Field label={type === 'EXPENSE' ? t('common.category') : t('transactions.formIncomeCategory')} error={shown(errors.categoryId?.message)}>
                  <T size="sm" color="muted">
                    {t('m.form.noCategories')}
                  </T>
                </Field>
              ) : (
                <CategoryGrid
                  label={type === 'EXPENSE' ? t('common.category') : t('transactions.formIncomeCategory')}
                  categories={categoryOptions}
                  value={field.value}
                  onChange={field.onChange}
                  error={shown(errors.categoryId?.message)}
                />
              )
            }
          />
        </Card>

        {/* When, from where and why: one grouped list, each line showing its value and changing it in place. */}
        <Card style={styles.list}>
          <Controller
            control={control}
            name="date"
            render={({ field }) => (
              <Row icon={<Calendar size={18} color={c.fg} />} label={t('transactions.formDate')}>
                <DateField bare mode="date" label={t('transactions.formDate')} value={field.value} onChange={(value) => field.onChange(value ?? today())} />
                <ChevronRight size={18} color={c.muted} />
              </Row>
            )}
          />
          <Controller
            control={control}
            name="time"
            render={({ field }) => (
              <Row icon={<Clock size={18} color={c.fg} />} label={t('transactions.formTime')}>
                <DateField bare mode="time" label={t('transactions.formTime')} value={field.value} onChange={field.onChange} clearable />
              </Row>
            )}
          />
          {accounts.length > 0 && (
            <Controller
              control={control}
              name="accountId"
              render={({ field }) => (
                <SelectRow
                  icon={<Wallet size={18} color={c.fg} />}
                  label={t('accounts.account')}
                  options={accounts.map((account) => ({ value: account.id, label: account.name }))}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          )}
          <Controller
            control={control}
            name="paymentMethodId"
            render={({ field }) => (
              <SelectRow
                icon={<Banknote size={18} color={c.fg} />}
                label={type === 'EXPENSE' ? t('transactions.formPaymentMethod') : t('transactions.formReceiveMethod')}
                options={methods.map((method) => ({ value: method.id, label: method.name, icon: method.icon }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="note"
            render={({ field }) => (
              <Row icon={<PenLine size={18} color={c.fg} />} last>
                <Input
                  accessibilityLabel={t('transactions.formNote')}
                  placeholder={t('transactions.formNotePlaceholder')}
                  maxLength={255}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  returnKeyType="done"
                  style={[styles.noteInput, { backgroundColor: c.surface }]}
                />
              </Row>
            )}
          />
        </Card>
        {[errors.date?.message, errors.paymentMethodId?.message, errors.note?.message].map(
          (key) => key && <ErrorText key={key}>{t(key as TranslationKey)}</ErrorText>,
        )}
      </ScrollView>

      {/* Pinned above the keyboard, in reach of the thumb. */}
      <View style={[styles.footer, { backgroundColor: c.surface, borderColor: c.line, paddingBottom: insets.bottom + 12 }]}>
        {/* A new transaction can be followed by the next; a payment (from a reminder or a QR code) or an edit is one save. */}
        {!transaction && !beforeSave && defaults?.amount === undefined && (
          <Button disabled={saving} style={styles.grow} onPress={() => void submitAndNew()}>
            {t('transactions.saveAndNew')}
          </Button>
        )}
        <Button variant="primary" loading={saving} disabled={submitDisabled} style={styles.grow} onPress={() => void submit()}>
          {submitLabel ?? (transaction ? t('common.saveChanges') : t('transactions.formSave'))}
        </Button>
      </View>
    </KeyboardAvoidingView>
  )
}

/** The steps of the quick amount buttons, in VND. */
const QUICK_AMOUNTS = [10_000, 50_000, 100_000, 500_000]

/** Shown before "N more": two rows of four with the button. */
const CATEGORY_LIMIT = 7

interface CategoryGridProps {
  label: string
  categories: Category[]
  value: number | undefined
  onChange: (id: number) => void
  error?: string
}

/** The categories as a grid of tiles in their own colours, most used first, so the usual one is a glance away. */
function CategoryGrid({ label, categories, value, onChange, error }: CategoryGridProps) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? categories : categories.filter((category, index) => index < CATEGORY_LIMIT || category.id === value)
  const hidden = categories.length - shown.length
  return (
    <View style={styles.field}>
      <T size="sm" weight="500">
        {label}
      </T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.grid}>
        {shown.map((category) => {
          const selected = category.id === value
          return (
            <Pressable
              key={category.id}
              accessibilityRole="radio"
              accessibilityLabel={category.name}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(category.id)}
              style={({ pressed }) => [
                styles.tile,
                {
                  borderRadius: r.control,
                  borderColor: selected ? c.fg : c.surface,
                  backgroundColor: selected ? c.surface2 : c.surface,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <CategoryIcon icon={category.icon} color={category.color} size={44} faded={category.archived} />
              <T size="xs" weight={selected ? '700' : '500'} numberOfLines={2} style={styles.tileLabel}>
                {category.name}
              </T>
            </Pressable>
          )
        })}
        {(hidden > 0 || (expanded && categories.length > CATEGORY_LIMIT)) && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded(!expanded)}
            style={({ pressed }) => [styles.tile, { borderRadius: r.control, borderColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={[styles.moreIcon, { borderRadius: r.control, borderColor: c.fieldLine }]}>
              {expanded ? <ChevronUp size={22} color={c.fg} /> : <Ellipsis size={22} color={c.fg} />}
            </View>
            <T size="xs" weight="600" numberOfLines={1} style={styles.tileLabel}>
              {expanded ? t('transactions.fewerCategories') : t('transactions.moreCategories', { count: hidden })}
            </T>
          </Pressable>
        )}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  )
}

/** One line of the details list: an icon, a name and what it is set to, on the right. */
function Row({ icon, label, last, children }: { icon: ReactNode; label?: string; last?: boolean; children: ReactNode }) {
  const { c, r } = useTheme()
  return (
    <View style={[styles.listRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
      <View style={[styles.rowIcon, { borderRadius: r.inner, backgroundColor: c.surface2 }]}>{icon}</View>
      {label !== undefined && (
        <T style={styles.grow} numberOfLines={1}>
          {label}
        </T>
      )}
      {children}
    </View>
  )
}

interface SelectRowProps {
  icon: ReactNode
  label: string
  options: { value: number; label: string; icon?: string }[]
  value: number | undefined
  onChange: (value: number) => void
}

/** A list line whose value is chosen from a bottom sheet, for a choice that is usually left as it is. */
function SelectRow({ icon, label, options, value, onChange }: SelectRowProps) {
  const { c, r } = useTheme()
  const [open, setOpen] = useState(false)
  const current = options.find((option) => option.value === value)
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? ''}`}
        accessibilityState={{ disabled: options.length === 0 }}
        // Nothing to choose from: the save reports the missing choice instead of opening an empty sheet.
        disabled={options.length === 0}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.listRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}
      >
        <View style={[styles.rowIcon, { borderRadius: r.inner, backgroundColor: c.surface2 }]}>{icon}</View>
        <T style={styles.grow} numberOfLines={1}>
          {label}
        </T>
        {current?.icon && <OptionIcon icon={current.icon} />}
        <T weight="600" numberOfLines={1} style={styles.rowValue}>
          {current?.label ?? ''}
        </T>
        <ChevronRight size={18} color={c.muted} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View accessibilityRole="radiogroup" accessibilityLabel={label}>
          {options.map((option) => {
            const selected = option.value === value
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ selected, checked: selected }}
                onPress={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
                style={({ pressed }) => [
                  styles.option,
                  { borderRadius: r.control, backgroundColor: selected ? c.surface2 : c.pop, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                {option.icon && <OptionIcon icon={option.icon} />}
                <T weight={selected ? '700' : '400'} style={styles.grow} numberOfLines={1}>
                  {option.label}
                </T>
                {selected && <Check size={20} color={c.fg} />}
              </Pressable>
            )
          })}
        </View>
      </Sheet>
    </>
  )
}

/** A payment method's icon: a drawn one by name, or the emoji it was saved with. */
function OptionIcon({ icon }: { icon: string }) {
  const { c } = useTheme()
  const Icon = categoryIconOf(icon)
  return Icon ? createElement(Icon, { size: 18, color: c.fg }) : <T>{icon}</T>
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: 16, gap: 12 },
  hero: { gap: 16 },
  amount: { gap: 12 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quick: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  list: { paddingVertical: 4, gap: 0 },
  listRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  rowValue: { maxWidth: '50%' },
  noteInput: { flex: 1, borderWidth: 0, paddingHorizontal: 0 },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  grow: { flex: 1 },
  field: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  tile: { width: '25%', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 2, borderWidth: 1.5 },
  tileLabel: { textAlign: 'center', alignSelf: 'stretch' },
  moreIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed' },
  // One row, so the keyboard leaves room for the fields above it.
  footer: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, gap: 8 },
})
