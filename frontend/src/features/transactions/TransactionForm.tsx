import { zodResolver } from '@hookform/resolvers/zod'
import clsx from 'clsx'
import { createElement, useId, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { errorMessage } from '../../api/client'
import { useAccounts, useCategories, useCreateTransaction, usePaymentMethods, useUpdateTransaction } from '../../api/hooks'
import type { Account, Transaction, TransactionInput } from '../../api/types'
import { ModalActions } from '../../components/Modal'
import type { TranslationKey } from '../../i18n'
import { Button, ErrorState, Field, Input, MoneyInput, Segmented, Select, Skeleton } from '../../components/ui'
import { nowTime, today } from '../../lib/date'
import { categoryIconOf } from '../../lib/categoryIcons'
import { MAX_AMOUNT } from '../../lib/money'

// Messages are translation keys, resolved when shown, so an open form follows a language switch.
const message = (key: TranslationKey) => key

const schema = z.object({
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
  time: z.string(),
  note: z.string().max(255, message('transactions.errorNote')),
})

type FormValues = z.infer<typeof schema>

const LAST_METHOD_KEY = 'lastPaymentMethodId'

function readLastMethodId(): number | undefined {
  try {
    return Number(localStorage.getItem(LAST_METHOD_KEY)) || undefined
  } catch {
    return undefined
  }
}

interface ChipOption {
  id: number
  name: string
  icon: string
}

function ChipIcon({ icon }: { icon: string }) {
  const Icon = categoryIconOf(icon)
  return Icon ? createElement(Icon, { className: 'size-4', 'aria-hidden': true }) : <span aria-hidden>{icon}</span>
}

interface ChipsProps {
  legend: string
  options: ChipOption[]
  value: number | undefined
  onChange: (id: number) => void
  error?: string
  /** Show only this many (and the chosen one) until "N more" is pressed */
  limit?: number
}

/** One-tap choice between a handful of options; radio inputs keep it keyboard friendly. */
function Chips({ legend, options, value, onChange, error, limit = Infinity }: ChipsProps) {
  const { t } = useTranslation()
  const name = useId()
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? options : options.filter((option, index) => index < limit || option.id === value)
  const hidden = options.length - shown.length
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {shown.map((option) => (
          <label
            key={option.id}
            className={clsx(
              'flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm transition md:min-h-0 has-focus-visible:outline-2 has-focus-visible:outline-ring',
              option.id === value
                ? 'border-fg bg-fg font-semibold text-bg'
                : 'border-field-line bg-field hover:bg-surface-2',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={option.id === value}
              onChange={() => onChange(option.id)}
            />
            <ChipIcon icon={option.icon} />
            {option.name}
          </label>
        ))}
        {(hidden > 0 || (expanded && options.length > limit)) && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold underline underline-offset-4 md:min-h-0"
          >
            {expanded ? t('transactions.fewerCategories') : t('transactions.moreCategories', { count: hidden })}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-expense">
          {error}
        </p>
      )}
    </fieldset>
  )
}

export interface TransactionFormProps {
  /** Edit this transaction; omit to create a new one */
  transaction?: Transaction
  /** Initial values for a new transaction, e.g. from a recurring payment reminder */
  defaults?: Partial<TransactionInput>
  onSaved: (transaction: Transaction) => void
  onCancel: () => void
}

export function TransactionForm(props: TransactionFormProps) {
  const categories = useCategories({ sort: 'usage' })
  const methods = usePaymentMethods()
  const accounts = useAccounts()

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
  if (!categories.data || !methods.data || !accounts.data) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-24" />
        <Skeleton className="h-11" />
      </div>
    )
  }
  return <LoadedForm {...props} categories={categories.data} methods={methods.data} accounts={accounts.data} />
}

interface LoadedFormProps extends TransactionFormProps {
  categories: (ChipOption & { type: string })[]
  methods: ChipOption[]
  accounts: Account[]
}

function LoadedForm({ transaction, defaults, onSaved, onCancel, categories, methods, accounts }: LoadedFormProps) {
  const { t } = useTranslation()
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const saving = create.isPending || update.isPending

  const lastMethodId = readLastMethodId()
  const [changingMethod, setChangingMethod] = useState(false)
  const {
    control,
    register,
    handleSubmit,
    setValue,
    setFocus,
    reset,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: transaction?.type ?? defaults?.type ?? 'EXPENSE',
      amount: transaction?.amount ?? defaults?.amount,
      categoryId: transaction?.category.id ?? defaults?.categoryId ?? undefined,
      paymentMethodId:
        transaction?.paymentMethod.id ??
        defaults?.paymentMethodId ??
        (methods.some((m) => m.id === lastMethodId) ? lastMethodId : methods[0]?.id),
      accountId: transaction?.account?.id ?? defaults?.accountId ?? accounts.find((a) => a.isDefault)?.id,
      date: transaction?.date ?? defaults?.date ?? today(),
      time: transaction ? (transaction.time ?? '') : (defaults?.time ?? nowTime()),
      note: transaction?.note ?? defaults?.note ?? '',
    },
  })

  const typeOptions = [
    { value: 'EXPENSE', label: t('transactions.typeExpense') },
    { value: 'INCOME', label: t('transactions.typeIncome') },
  ] as const
  const shown = (key: string | undefined) => (key ? t(key as TranslationKey) : undefined)

  const type = useWatch({ control, name: 'type' })
  // An archived category is no longer offered, except on the transaction that already uses it.
  const categoryOptions: ChipOption[] = categories.filter((c) => c.type === type)
  if (transaction && transaction.type === type && !categoryOptions.some((c) => c.id === transaction.category.id)) {
    categoryOptions.push(transaction.category)
  }

  /** Saves; with `next`, stays open for another one instead of closing. */
  const save = (next: boolean) => handleSubmit(async (values) => {
    const payload: TransactionInput = {
      ...values,
      time: values.time || null,
      note: values.note.trim() || null,
    }
    try {
      const saved = transaction
        ? await update.mutateAsync({ id: transaction.id, ...payload })
        : await create.mutateAsync(payload)
      try {
        localStorage.setItem(LAST_METHOD_KEY, String(values.paymentMethodId))
      } catch {
        // Remembering the method is a convenience only.
      }
      toast.success(transaction ? t('transactions.updated') : t('transactions.created'))
      if (!next) return onSaved(saved)
      // The type, day, method and account usually stay the same from one to the next.
      const kept = getValues()
      reset({ ...kept, amount: undefined, categoryId: undefined as unknown as number, time: nowTime(), note: '' })
      // After the re-render that reset brings, or the focus lands nowhere.
      setTimeout(() => setFocus('amount'))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  })

  const submit = save(false)
  const submitAndNew = save(true)

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <Segmented
            label={t('transactions.typeLabel')}
            className="w-full"
            options={typeOptions}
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
        {(control_) => (
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <MoneyInput
                {...control_}
                ref={field.ref}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder="0"
                autoFocus
                className="h-14 text-2xl font-bold"
              />
            )}
          />
        )}
      </Field>

      <Controller
        control={control}
        name="categoryId"
        render={({ field }) => (
          <Chips
            legend={type === 'EXPENSE' ? t('common.category') : t('transactions.formIncomeCategory')}
            options={categoryOptions}
            value={field.value}
            onChange={field.onChange}
            error={shown(errors.categoryId?.message)}
            limit={5}
          />
        )}
      />

      <Field label={t('transactions.formDate')} error={shown(errors.date?.message)}>
        {(control_) => <Input type="date" {...control_} {...register('date')} />}
      </Field>

      {accounts.length > 0 && (
        <Field label={t('accounts.account')}>
          {(control_) => (
            <Select {...control_} {...register('accountId', { valueAsNumber: true })}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <Controller
        control={control}
        name="paymentMethodId"
        render={({ field }) => {
          const chosen = methods.find((method) => method.id === field.value)
          return (
            <Chips
              legend={type === 'EXPENSE' ? t('transactions.formPaymentMethod') : t('transactions.formReceiveMethod')}
              options={changingMethod || !chosen ? methods : [chosen]}
              value={field.value}
              onChange={field.onChange}
              error={shown(errors.paymentMethodId?.message)}
            />
          )
        }}
      />
      {!changingMethod && methods.length > 1 && (
        <button type="button" onClick={() => setChangingMethod(true)} className="-mt-2 flex min-h-11 items-center self-start text-sm font-semibold underline underline-offset-4 md:min-h-0">
          {t('transactions.changeMethod')}
        </button>
      )}

      <details open={Boolean(transaction?.note || transaction?.time || defaults?.note) || undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold md:min-h-9">{t('transactions.formDetails')}</summary>
        <div className="mt-2 flex flex-col gap-4">
          <Field label={t('transactions.formTime')}>{(control_) => <Input type="time" {...control_} {...register('time')} />}</Field>
          <Field label={t('transactions.formNote')} error={shown(errors.note?.message)}>
            {(control_) => <Input placeholder={t('transactions.formNotePlaceholder')} maxLength={255} {...control_} {...register('note')} />}
          </Field>
        </div>
      </details>

      <ModalActions>
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        {/* A payment from a reminder is one save; a plain new transaction can be followed by the next. */}
        {!transaction && defaults?.amount === undefined && (
          <Button disabled={saving} onClick={() => void submitAndNew()}>
            {t('transactions.saveAndNew')}
          </Button>
        )}
        <Button type="submit" variant="primary" loading={saving}>
          {transaction ? t('common.saveChanges') : t('transactions.formSave')}
        </Button>
      </ModalActions>
    </form>
  )
}
