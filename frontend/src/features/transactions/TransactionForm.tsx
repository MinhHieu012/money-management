import { zodResolver } from '@hookform/resolvers/zod'
import clsx from 'clsx'
import { useId } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { errorMessage } from '../../api/client'
import { useCategories, useCreateTransaction, usePaymentMethods, useUpdateTransaction } from '../../api/hooks'
import type { Transaction, TransactionInput } from '../../api/types'
import { ModalActions } from '../../components/Modal'
import { Button, ErrorState, Field, Input, MoneyInput, Segmented, Skeleton } from '../../components/ui'
import { nowTime, today } from '../../lib/date'
import { MAX_AMOUNT } from '../../lib/money'

const schema = z.object({
  type: z.enum(['EXPENSE', 'INCOME']),
  amount: z
    .number({ error: 'Nhập số tiền' })
    .int()
    .min(1, 'Số tiền phải lớn hơn 0')
    .max(MAX_AMOUNT, 'Số tiền quá lớn'),
  categoryId: z.number({ error: 'Chọn một danh mục' }),
  paymentMethodId: z.number({ error: 'Chọn một phương thức' }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Chọn ngày'),
  time: z.string(),
  note: z.string().max(255, 'Ghi chú tối đa 255 ký tự'),
})

type FormValues = z.infer<typeof schema>

const TYPE_OPTIONS = [
  { value: 'EXPENSE', label: 'Khoản chi' },
  { value: 'INCOME', label: 'Khoản thu' },
] as const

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

interface ChipsProps {
  legend: string
  options: ChipOption[]
  value: number | undefined
  onChange: (id: number) => void
  error?: string
}

/** One-tap choice between a handful of options; radio inputs keep it keyboard friendly. */
function Chips({ legend, options, value, onChange, error }: ChipsProps) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.id}
            className={clsx(
              'flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm transition md:min-h-0 has-focus-visible:outline-2 has-focus-visible:outline-fg',
              option.id === value
                ? 'border-fg bg-fg font-semibold text-bg'
                : 'border-line bg-surface hover:bg-surface-2',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={option.id === value}
              onChange={() => onChange(option.id)}
            />
            <span aria-hidden>{option.icon}</span>
            {option.name}
          </label>
        ))}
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
  const categories = useCategories()
  const methods = usePaymentMethods()

  if (categories.isError || methods.isError) {
    return (
      <ErrorState
        error={categories.error ?? methods.error}
        onRetry={() => {
          void categories.refetch()
          void methods.refetch()
        }}
      />
    )
  }
  if (!categories.data || !methods.data) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-24" />
        <Skeleton className="h-11" />
      </div>
    )
  }
  return <LoadedForm {...props} categories={categories.data} methods={methods.data} />
}

interface LoadedFormProps extends TransactionFormProps {
  categories: (ChipOption & { type: string })[]
  methods: ChipOption[]
}

function LoadedForm({ transaction, defaults, onSaved, onCancel, categories, methods }: LoadedFormProps) {
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const saving = create.isPending || update.isPending

  const lastMethodId = readLastMethodId()
  const {
    control,
    register,
    handleSubmit,
    setValue,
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
      date: transaction?.date ?? defaults?.date ?? today(),
      time: transaction ? (transaction.time ?? '') : (defaults?.time ?? nowTime()),
      note: transaction?.note ?? defaults?.note ?? '',
    },
  })

  const type = useWatch({ control, name: 'type' })
  // An archived category is no longer offered, except on the transaction that already uses it.
  const categoryOptions: ChipOption[] = categories.filter((c) => c.type === type)
  if (transaction && transaction.type === type && !categoryOptions.some((c) => c.id === transaction.category.id)) {
    categoryOptions.push(transaction.category)
  }

  const submit = handleSubmit(async (values) => {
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
      toast.success(transaction ? 'Đã cập nhật giao dịch' : 'Đã thêm giao dịch')
      onSaved(saved)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <Segmented
            label="Loại giao dịch"
            className="w-full"
            options={TYPE_OPTIONS}
            value={field.value}
            onChange={(next) => {
              field.onChange(next)
              // Categories belong to one type, so the previous choice no longer applies.
              setValue('categoryId', undefined as unknown as number)
            }}
          />
        )}
      />

      <Field label="Số tiền" error={errors.amount?.message}>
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
            legend={type === 'EXPENSE' ? 'Danh mục' : 'Loại thu nhập'}
            options={categoryOptions}
            value={field.value}
            onChange={field.onChange}
            error={errors.categoryId?.message}
          />
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày" error={errors.date?.message}>
          {(control_) => <Input type="date" {...control_} {...register('date')} />}
        </Field>
        <Field label="Giờ">{(control_) => <Input type="time" {...control_} {...register('time')} />}</Field>
      </div>

      <Controller
        control={control}
        name="paymentMethodId"
        render={({ field }) => (
          <Chips
            legend={type === 'EXPENSE' ? 'Phương thức thanh toán' : 'Phương thức nhận tiền'}
            options={methods}
            value={field.value}
            onChange={field.onChange}
            error={errors.paymentMethodId?.message}
          />
        )}
      />

      <Field label="Ghi chú" error={errors.note?.message}>
        {(control_) => <Input placeholder="Ví dụ: Ăn trưa" maxLength={255} {...control_} {...register('note')} />}
      </Field>

      <ModalActions>
        <Button onClick={onCancel}>Hủy</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {transaction ? 'Lưu thay đổi' : 'Lưu giao dịch'}
        </Button>
      </ModalActions>
    </form>
  )
}
