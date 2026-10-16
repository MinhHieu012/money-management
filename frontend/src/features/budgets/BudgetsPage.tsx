import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useBudgets, useCategories, useCopyBudgets, useCreateBudget, useDeleteBudget, useUpdateBudget } from '../../api/hooks'
import type { Budget } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CardTitle, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, QueryView, Select, Skeleton } from '../../components/ui'
import { addMonths, formatMonth, formatMonthInline, monthOf, today } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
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
  const { t } = useTranslation()
  const categories = useCategories({ type: 'EXPENSE' })
  const create = useCreateBudget()
  const update = useUpdateBudget()
  const available = categories.data?.filter((c) => !taken.has(String(c.id))) ?? []

  const [scope, setScope] = useState(taken.has(OVERALL) ? '' : OVERALL)
  const [amount, setAmount] = useState(budget?.amount)
  const [submitted, setSubmitted] = useState(false)

  const amountError = amount === undefined || amount < 1 ? t('budgets.errorAmount') : amount > MAX_AMOUNT ? t('validation.amountTooLarge') : undefined
  const scopeError = !budget && scope === '' ? t('budgets.errorScope') : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (amountError || scopeError || amount === undefined) return
    try {
      if (budget) await update.mutateAsync({ id: budget.id, amount })
      else await create.mutateAsync({ month, amount, categoryId: scope === OVERALL ? null : Number(scope) })
      toast.success(budget ? t('budgets.updated') : t('budgets.created'))
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {budget ? (
        <p className="text-sm text-muted">
          {budget.category ? categoryText(budget.category) : t('budgets.overallName')} · {formatMonth(month)}
        </p>
      ) : (
        <Field label={t('budgets.formScope')} error={submitted ? scopeError : undefined}>
          {(control) => (
            <Select {...control} value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="" disabled>
                {t('budgets.formScopePlaceholder')}
              </option>
              {!taken.has(OVERALL) && <option value={OVERALL}>{t('budgets.formScopeOverall')}</option>}
              {available.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryText(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label={t('budgets.formAmount')} error={submitted ? amountError : undefined}>
        {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" autoFocus />}
      </Field>
      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {budget ? t('common.saveChanges') : t('budgets.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

export function BudgetsPage() {
  const { t } = useTranslation()
  const [month, setMonth] = useState(monthOf(today()))
  const [form, setForm] = useState<{ budget?: Budget } | null>(null)
  const budgets = useBudgets(month)
  const remove = useDeleteBudget()
  const copy = useCopyBudgets()
  const confirm = useConfirm()

  const all = budgets.data ? [...(budgets.data.overall ? [budgets.data.overall] : []), ...budgets.data.categories] : []
  const taken = new Set(all.map((b) => (b.category ? String(b.category.id) : OVERALL)))

  const nameOf = (budget: Budget) => budget.category?.name ?? t('budgets.overallInline')

  const deleteBudget = async (budget: Budget) => {
    const confirmed = await confirm({
      title: t('budgets.deleteTitle'),
      message: t('budgets.deleteMessage', { name: nameOf(budget), month: formatMonthInline(month) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    remove.mutate(budget.id, {
      onSuccess: () => toast.success(t('budgets.deleted')),
      onError: (error) => toast.error(errorMessage(error)),
    })
  }

  const copyFromLastMonth = () =>
    copy.mutate(
      { fromMonth: addMonths(month, -1), toMonth: month },
      {
        onSuccess: ({ copied }) =>
          copied > 0 ? toast.success(t('budgets.copied', { count: copied })) : toast.info(t('budgets.nothingToCopy')),
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  const rowActions = (budget: Budget) => (
    <>
      <IconButton label={t('budgets.editItem', { name: nameOf(budget) })} onClick={() => setForm({ budget })}>
        <Pencil className="size-4" aria-hidden />
      </IconButton>
      <IconButton label={t('budgets.deleteItem', { name: nameOf(budget) })} onClick={() => void deleteBudget(budget)}>
        <Trash2 className="size-4" aria-hidden />
      </IconButton>
    </>
  )

  return (
    <>
      <PageHeader
        title={t('budgets.title')}
        description={t('budgets.description')}
        actions={
          <>
            <div className="w-44">
              <Input type="month" aria-label={t('common.month')} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            </div>
            <Button variant="primary" onClick={() => setForm({})}>
              <Plus className="size-4" aria-hidden />
              {t('budgets.add')}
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
                title={t('budgets.emptyTitle', { month: formatMonthInline(month) })}
                description={t('budgets.emptyDescription')}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="primary" onClick={() => setForm({})}>
                      <Plus className="size-4" aria-hidden />
                      {t('budgets.add')}
                    </Button>
                    <Button onClick={copyFromLastMonth} loading={copy.isPending}>
                      <Copy className="size-4" aria-hidden />
                      {t('budgets.copyLastMonth')}
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : (
            <div className="flex flex-col gap-4">
              <Card>
                <CardTitle>{t('budgets.overallTitle')}</CardTitle>
                {data.overall ? (
                  <ul>
                    <BudgetRow budget={data.overall} actions={rowActions(data.overall)} />
                  </ul>
                ) : (
                  <p className="text-sm text-muted">{t('budgets.overallEmpty')}</p>
                )}
              </Card>
              <Card>
                <CardTitle>{t('budgets.byCategoryTitle')}</CardTitle>
                {data.categories.length === 0 ? (
                  <p className="text-sm text-muted">{t('budgets.byCategoryEmpty')}</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line">
                    {data.categories.map((budget) => (
                      <BudgetRow key={budget.id} budget={budget} actions={rowActions(budget)} />
                    ))}
                  </ul>
                )}
              </Card>
              <p className="text-sm text-muted">
                {t('budgets.thresholdsNote', { thresholds: data.thresholds.map((threshold) => `${threshold}%`).join(', ') })}
              </p>
            </div>
          )
        }
      </QueryView>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.budget ? t('budgets.editTitle') : t('budgets.addTitle', { month: formatMonthInline(month) })}>
        {form && <BudgetForm month={month} budget={form.budget} taken={taken} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
