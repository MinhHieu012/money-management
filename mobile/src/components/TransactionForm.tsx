import { zodResolver } from '@hookform/resolvers/zod'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { errorMessage } from '../api/client'
import { useAccounts, useCategories, useCreateTransaction, usePaymentMethods, useUpdateTransaction } from '../api/hooks'
import type { Account, Category, PaymentMethod, Transaction, TransactionInput } from '../api/types'
import type { TranslationKey } from '../i18n'
import { nowTime, today } from '../lib/date'
import { MAX_AMOUNT } from '../lib/money'
import { getPref, setPref } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { useToast } from './overlay'
import { ChevronDown, ChevronRight } from './icons'
import { Button, Chips, ErrorState, Field, Input, LinkText, ListSkeleton, MoneyInput, Segmented, T } from './ui'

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
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const [preparing, setPreparing] = useState(false)
  const [changingMethod, setChangingMethod] = useState(false)
  const [details, setDetails] = useState(Boolean(transaction?.note || transaction?.time || defaults?.note || beforeSave))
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
    <KeyboardAvoidingView behavior="padding" style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {header}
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

        <Field label={t('common.amount')} error={shown(errors.amount?.message)}>
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <MoneyInput
                large
                accessibilityLabel={t('common.amount')}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                autoFocus={!transaction}
              />
            )}
          />
        </Field>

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
              <Chips
                label={type === 'EXPENSE' ? t('common.category') : t('transactions.formIncomeCategory')}
                options={categoryOptions.map((category) => ({ value: category.id, label: category.name, icon: category.icon }))}
                value={field.value}
                onChange={field.onChange}
                error={shown(errors.categoryId?.message)}
                limit={5}
              />
            )
          }
        />

        <Field label={t('transactions.formDate')} error={shown(errors.date?.message)}>
              <Controller
                control={control}
                name="date"
                render={({ field }) => (
                  <DateField
                    mode="date"
                    label={t('transactions.formDate')}
                    value={field.value}
                    onChange={(value) => field.onChange(value ?? today())}
                  />
                )}
              />
        </Field>

        {accounts.length > 0 && (
          <Controller
            control={control}
            name="accountId"
            render={({ field }) => (
              <Chips
                label={t('accounts.account')}
                options={accounts.map((account) => ({ value: account.id, label: account.name }))}
                value={field.value as number}
                onChange={field.onChange}
              />
            )}
          />
        )}

        <Controller
          control={control}
          name="paymentMethodId"
          render={({ field }) => {
            // The method used last, alone, until asked to change it.
            const options = methods.filter((method) => changingMethod || method.id === field.value)
            return (
              <View style={styles.field}>
                <Chips
                  label={type === 'EXPENSE' ? t('transactions.formPaymentMethod') : t('transactions.formReceiveMethod')}
                  options={(options.length > 0 ? options : methods).map((method) => ({ value: method.id, label: method.name, icon: method.icon }))}
                  value={field.value}
                  onChange={field.onChange}
                  error={shown(errors.paymentMethodId?.message)}
                />
                {!changingMethod && options.length > 0 && methods.length > 1 && (
                  <View style={styles.start}>
                    <LinkText onPress={() => setChangingMethod(true)}>{t('transactions.changeMethod')}</LinkText>
                  </View>
                )}
              </View>
            )
          }}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: details }}
          onPress={() => setDetails(!details)}
          style={styles.details}
        >
          {details ? <ChevronDown size={20} color={c.fg} /> : <ChevronRight size={20} color={c.fg} />}
          <T weight="600">{t('transactions.formDetails')}</T>
        </Pressable>

        {details && (
          <Field label={t('transactions.formTime')}>
            <Controller
              control={control}
              name="time"
              render={({ field }) => <DateField mode="time" label={t('transactions.formTime')} value={field.value} onChange={field.onChange} clearable />}
            />
          </Field>
        )}

        {details && (
        <Field label={t('transactions.formNote')} error={shown(errors.note?.message)}>
          <Controller
            control={control}
            name="note"
            render={({ field }) => (
              <Input
                accessibilityLabel={t('transactions.formNote')}
                placeholder={t('transactions.formNotePlaceholder')}
                maxLength={255}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                returnKeyType="done"
              />
            )}
          />
        </Field>
        )}
      </ScrollView>

      {/* Pinned above the keyboard, in reach of the thumb. */}
      <View style={[styles.footer, { backgroundColor: c.surface, borderColor: c.line, paddingBottom: insets.bottom + 12 }]}>
        {/* A new transaction can be followed by the next; a payment (from a reminder or a QR code) or an edit is one save. */}
        {!transaction && !beforeSave && defaults?.amount === undefined && (
          <Button disabled={saving} onPress={() => void submitAndNew()}>
            {t('transactions.saveAndNew')}
          </Button>
        )}
        <Button variant="primary" loading={saving} disabled={submitDisabled} onPress={() => void submit()}>
          {submitLabel ?? (transaction ? t('common.saveChanges') : t('transactions.formSave'))}
        </Button>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: 16, gap: 16 },
  row: { flexDirection: 'row', gap: 12 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, gap: 8 },
  field: { gap: 6 },
  start: { alignSelf: 'flex-start' },
  details: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
})
