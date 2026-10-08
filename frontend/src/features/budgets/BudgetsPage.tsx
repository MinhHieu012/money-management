import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useBudgets, useCategories, useCopyBudgets, useCreateBudget, useDeleteBudget, useUpdateBudget } from '../../api/hooks'
import type { Budget } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CardTitle, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, QueryView, Select, Skeleton } from '../../components/ui'
import { addMonths, formatMonth, monthOf, today } from '../../lib/date'
import { MAX_AMOUNT } from '../../lib/money'
import { BudgetRow } from './BudgetRow'

const OVERALL = 'overall'

interface BudgetFormProps {
  month: string
  /** Edit this budget; omit to create one */
  budget?: Budget
  /** Scopes that already have a budget this month */
  taken: Set<string>
  onDone: () => void
}

function BudgetForm({ month, budget, taken, onDone }: BudgetFormProps) {
  const categories = useCategories({ type: 'EXPENSE' })
  const create = useCreateBudget()
  const update = useUpdateBudget()
  const available = categories.data?.filter((c) => !taken.has(String(c.id))) ?? []

  const [scope, setScope] = useState(taken.has(OVERALL) ? '' : OVERALL)
  const [amount, setAmount] = useState(budget?.amount)
  const [submitted, setSubmitted] = useState(false)

  const amountError = amount === undefined || amount < 1 ? 'Nhập số tiền ngân sách' : amount > MAX_AMOUNT ? 'Số tiền quá lớn' : undefined
  const scopeError = !budget && scope === '' ? 'Chọn phạm vi ngân sách' : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (amountError || scopeError || amount === undefined) return
    try {
      if (budget) await update.mutateAsync({ id: budget.id, amount })
      else await create.mutateAsync({ month, amount, categoryId: scope === OVERALL ? null : Number(scope) })
      toast.success(budget ? 'Đã cập nhật ngân sách' : 'Đã tạo ngân sách')
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {budget ? (
        <p className="text-sm text-muted">
          {budget.category ? `${budget.category.icon} ${budget.category.name}` : 'Tổng ngân sách tháng'} · {formatMonth(month)}
        </p>
      ) : (
        <Field label="Áp dụng cho" error={submitted ? scopeError : undefined}>
          {(control) => (
            <Select {...control} value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="" disabled>
                Chọn phạm vi
              </option>
              {!taken.has(OVERALL) && <option value={OVERALL}>Tổng chi tiêu cả tháng</option>}
              {available.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="Ngân sách" error={submitted ? amountError : undefined}>
        {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" autoFocus />}
      </Field>
      <ModalActions>
        <Button onClick={onDone}>Hủy</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {budget ? 'Lưu thay đổi' : 'Tạo ngân sách'}
        </Button>
      </ModalActions>
    </form>
  )
}

export function BudgetsPage() {
  const [month, setMonth] = useState(monthOf(today()))
  const [form, setForm] = useState<{ budget?: Budget } | null>(null)
  const budgets = useBudgets(month)
  const remove = useDeleteBudget()
  const copy = useCopyBudgets()
  const confirm = useConfirm()

  const all = budgets.data ? [...(budgets.data.overall ? [budgets.data.overall] : []), ...budgets.data.categories] : []
  const taken = new Set(all.map((b) => (b.category ? String(b.category.id) : OVERALL)))

  const deleteBudget = async (budget: Budget) => {
    const name = budget.category?.name ?? 'tổng tháng'
    const confirmed = await confirm({
      title: 'Xóa ngân sách?',
      message: `Ngân sách ${name} của ${formatMonth(month).toLowerCase()} sẽ bị xóa. Các giao dịch không bị ảnh hưởng.`,
      confirmLabel: 'Xóa',
      danger: true,
    })
    if (!confirmed) return
    remove.mutate(budget.id, {
      onSuccess: () => toast.success('Đã xóa ngân sách'),
      onError: (error) => toast.error(errorMessage(error)),
    })
  }

  const copyFromLastMonth = () =>
    copy.mutate(
      { fromMonth: addMonths(month, -1), toMonth: month },
      {
        onSuccess: ({ copied }) =>
          copied > 0 ? toast.success(`Đã sao chép ${copied} ngân sách`) : toast.info('Tháng trước không có ngân sách nào để sao chép'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  const rowActions = (budget: Budget) => (
    <>
      <IconButton label={`Sửa ngân sách ${budget.category?.name ?? 'tổng tháng'}`} onClick={() => setForm({ budget })}>
        <Pencil className="size-4" aria-hidden />
      </IconButton>
      <IconButton label={`Xóa ngân sách ${budget.category?.name ?? 'tổng tháng'}`} onClick={() => void deleteBudget(budget)}>
        <Trash2 className="size-4" aria-hidden />
      </IconButton>
    </>
  )

  return (
    <>
      <PageHeader
        title="Ngân sách"
        description="Đặt hạn mức cho cả tháng và cho từng danh mục chi tiêu."
        actions={
          <>
            <div className="w-44">
              <Input type="month" aria-label="Tháng" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            </div>
            <Button variant="primary" onClick={() => setForm({})}>
              <Plus className="size-4" aria-hidden />
              Thêm ngân sách
            </Button>
          </>
        }
      />

      <QueryView
        query={budgets}
        loading={
          <div className="flex flex-col gap-4" aria-busy>
            <Skeleton className="h-32" />
            <Skeleton className="h-48" />
          </div>
        }
      >
        {(data) =>
          all.length === 0 ? (
            <Card>
              <EmptyState
                title={`Chưa có ngân sách cho ${formatMonth(month).toLowerCase()}`}
                description="Tạo ngân sách mới, hoặc dùng lại các hạn mức của tháng trước."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="primary" onClick={() => setForm({})}>
                      <Plus className="size-4" aria-hidden />
                      Thêm ngân sách
                    </Button>
                    <Button onClick={copyFromLastMonth} loading={copy.isPending}>
                      <Copy className="size-4" aria-hidden />
                      Sao chép từ tháng trước
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : (
            <div className="flex flex-col gap-4">
              <Card>
                <CardTitle>Tổng tháng</CardTitle>
                {data.overall ? (
                  <ul>
                    <BudgetRow budget={data.overall} actions={rowActions(data.overall)} />
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Chưa đặt ngân sách tổng cho tháng này.</p>
                )}
              </Card>
              <Card>
                <CardTitle>Theo danh mục</CardTitle>
                {data.categories.length === 0 ? (
                  <p className="text-sm text-muted">Chưa đặt ngân sách cho danh mục nào.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line">
                    {data.categories.map((budget) => (
                      <BudgetRow key={budget.id} budget={budget} actions={rowActions(budget)} />
                    ))}
                  </ul>
                )}
              </Card>
              <p className="text-sm text-muted">
                Cảnh báo được bật khi chi tiêu đạt {data.thresholds.map((t) => `${t}%`).join(', ')} ngân sách. Bạn có thể đổi các
                ngưỡng này trong Cài đặt.
              </p>
            </div>
          )
        }
      </QueryView>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.budget ? 'Sửa ngân sách' : `Thêm ngân sách ${formatMonth(month).toLowerCase()}`}>
        {form && <BudgetForm month={month} budget={form.budget} taken={taken} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
