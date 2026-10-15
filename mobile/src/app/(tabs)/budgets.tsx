import { Plus } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../api/client'
import { useBudgets, useCategories, useCopyBudgets, useCreateBudget, useDeleteBudget, useUpdateBudget } from '../../api/hooks'
import type { Budget, BudgetMonth } from '../../api/types'
import { BudgetRow } from '../../components/finance'
import { Sheet, useConfirm, useToast } from '../../components/overlay'
import { Button, Card, CardTitle, Chips, EmptyState, ErrorText, Field, ListSkeleton, MoneyInput, MonthSwitcher, QueryView, Screen, T } from '../../components/ui'
import { addMonths, formatMonth, formatMonthInline, monthOf, today } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { useTheme } from '../../lib/theme'

/** The chip for the overall budget, among category ids (which start at 1). */
const OVERALL = 0

interface BudgetFormProps {
  month: string
  /** Edit this budget's amount; omit to add a budget */
  budget?: Budget
  existing: BudgetMonth
  onDone: () => void
}

function BudgetForm({ month, budget, existing, onDone }: BudgetFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const categories = useCategories({ type: 'EXPENSE' })
  const create = useCreateBudget()
  const update = useUpdateBudget()
  const remove = useDeleteBudget()
  const [amount, setAmount] = useState(budget?.amount)
  const [scope, setScope] = useState<number>()
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  // One budget per scope and month: scopes that already have one are not offered again.
  const taken = new Set(existing.categories.map((item) => item.category?.id))
  const scopes = [
    ...(existing.overall ? [] : [{ value: OVERALL, label: t('budgets.formScopeOverall'), icon: '🧮' }]),
    ...(categories.data ?? [])
      .filter((category) => !taken.has(category.id))
      .map((category) => ({ value: category.id, label: category.name, icon: category.icon })),
  ]
  const name = budget ? (budget.category?.name ?? t('budgets.overallInline')) : ''
  const amountError = !amount ? t('budgets.errorAmount') : undefined
  const scopeError = !budget && scope === undefined ? t('budgets.errorScope') : undefined

  const save = async () => {
    setSubmitted(true)
    if (amountError || scopeError || !amount) return
    try {
      if (budget) await update.mutateAsync({ id: budget.id, amount })
      else await create.mutateAsync({ month, categoryId: scope === OVERALL ? null : scope, amount })
      toast.success(budget ? t('budgets.updated') : t('budgets.created'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteBudget = async () => {
    if (!budget) return
    const confirmed = await confirm({
      title: t('budgets.deleteTitle'),
      message: t('budgets.deleteMessage', { name, month: formatMonthInline(month) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(budget.id)
      toast.success(t('budgets.deleted'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  return (
    <>
      {budget ? (
        <T color="muted">{budget.category ? categoryText(budget.category) : t('budgets.overallName')}</T>
      ) : (
        <Chips label={t('budgets.formScope')} options={scopes} value={scope} onChange={setScope} error={submitted ? scopeError : undefined} />
      )}
      <Field label={t('budgets.formAmount')} error={submitted ? amountError : undefined}>
        <MoneyInput accessibilityLabel={t('budgets.formAmount')} value={amount} onChange={setAmount} autoFocus={!!budget} />
      </Field>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {budget ? t('common.saveChanges') : t('budgets.formCreate')}
      </Button>
      {budget && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteBudget()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

export default function BudgetsScreen() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const [month, setMonth] = useState(monthOf(today()))
  const [form, setForm] = useState<{ budget?: Budget } | null>(null)
  const budgets = useBudgets(month)
  const copy = useCopyBudgets()

  const copyLastMonth = () =>
    copy.mutate(
      { fromMonth: addMonths(month, -1), toMonth: month },
      {
        onSuccess: ({ copied }) => (copied ? toast.success(t('budgets.copied', { count: copied })) : toast.info(t('budgets.nothingToCopy'))),
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  return (
    <Screen refresh={[budgets]}>
      {/* Budgets can be planned ahead, so the coming months are offered too. */}
      <MonthSwitcher month={month} onChange={setMonth} allowFuture />
      <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setForm({})}>
        {t('budgets.add')}
      </Button>

      <QueryView query={budgets} loading={<ListSkeleton rows={3} height={96} />}>
        {(data) =>
          !data.overall && data.categories.length === 0 ? (
            <Card>
              <EmptyState
                title={t('budgets.emptyTitle', { month: formatMonthInline(month) })}
                description={t('budgets.emptyDescription')}
                action={
                  <Button loading={copy.isPending} onPress={copyLastMonth}>
                    {t('budgets.copyLastMonth')}
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <Card>
                <CardTitle>{t('budgets.overallTitle')}</CardTitle>
                {data.overall ? (
                  <BudgetRow budget={data.overall} onPress={() => setForm({ budget: data.overall ?? undefined })} />
                ) : (
                  <T size="sm" color="muted">
                    {t('budgets.overallEmpty')}
                  </T>
                )}
              </Card>
              <Card>
                <CardTitle>{t('budgets.byCategoryTitle')}</CardTitle>
                {data.categories.length === 0 ? (
                  <T size="sm" color="muted">
                    {t('budgets.byCategoryEmpty')}
                  </T>
                ) : (
                  data.categories.map((budget) => <BudgetRow key={budget.id} budget={budget} onPress={() => setForm({ budget })} />)
                )}
              </Card>
              <T size="sm" color="muted">
                {t('budgets.thresholdsNote', { thresholds: data.thresholds.map((threshold) => `${threshold}%`).join(', ') })}
              </T>
            </>
          )
        }
      </QueryView>

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.budget ? t('budgets.editTitle') : t('budgets.addTitle', { month: formatMonth(month) })}
      >
        {form && budgets.data && (
          <BudgetForm key={form.budget?.id ?? 'new'} month={month} budget={form.budget} existing={budgets.data} onDone={() => setForm(null)} />
        )}
      </Sheet>
    </Screen>
  )
}
