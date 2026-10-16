import clsx from 'clsx'
import { CircleCheck, OctagonAlert, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import {
  useAccounts,
  useAddGoalContribution,
  useCreateGoal,
  useDeleteGoal,
  useDeleteGoalContribution,
  useGoal,
  useGoals,
  useUpdateGoal,
  useUpdateGoalContribution,
} from '../../api/hooks'
import type { Goal, GoalContribution, GoalDetail as GoalDetailData } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, ProgressBar, QueryView, Select, Skeleton } from '../../components/ui'
import { formatDate, today } from '../../lib/date'
import { formatMoney, formatNumber, formatPercent } from '../../lib/money'

// The bar reuses the budget colours; the status itself is always written out next to it.
const STATUS = {
  active: { icon: Target, className: 'text-fg', bar: 'ok' },
  completed: { icon: CircleCheck, className: 'text-income', bar: 'ok' },
  overdue: { icon: OctagonAlert, className: 'text-expense', bar: 'exceeded' },
} as const

/** Where a goal stands: the numbers, the bar, and the status and monthly amount in words. */
export function GoalProgress({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const { icon: StatusIcon, className, bar } = STATUS[goal.status]
  const statusText =
    goal.status === 'completed'
      ? t('goals.statusCompleted')
      : goal.status === 'overdue'
        ? t('goals.statusOverdue', { amount: formatMoney(goal.remaining) })
        : t('goals.statusActive', { amount: formatMoney(goal.remaining) })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="tabular min-w-0 text-sm break-words text-muted">
          {formatNumber(goal.saved)} / {formatMoney(goal.targetAmount)}
        </p>
        <span className={clsx('tabular text-sm font-bold', className)}>{formatPercent(goal.percent)}</span>
      </div>
      <ProgressBar percent={goal.percent} status={bar} label={t('goals.progressLabel', { name: goal.name })} />
      <p className={clsx('flex items-center gap-1.5 text-sm font-medium', className)}>
        <StatusIcon className="size-4 shrink-0" aria-hidden />
        {statusText}
      </p>
      {goal.monthlyAmount !== null && goal.monthsLeft !== null && (
        <p className="text-sm">{t('goals.monthly', { amount: formatMoney(goal.monthlyAmount), count: goal.monthsLeft })}</p>
      )}
      <p className="text-sm text-muted">
        {t('goals.deadline', { date: formatDate(goal.deadline) })}
        {goal.account ? ` · ${t('goals.accountLine', { name: goal.account.name })}` : ''}
      </p>
    </div>
  )
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
  const { t } = useTranslation()
  const create = useCreateGoal()
  const update = useUpdateGoal()
  const accounts = useAccounts().data ?? []

  const [name, setName] = useState(goal?.name ?? '')
  // Once there are accounts, a goal says which one keeps its money.
  const [accountId, setAccountId] = useState<number | ''>(goal?.account?.id ?? '')
  const [targetAmount, setTargetAmount] = useState(goal?.targetAmount)
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [submitted, setSubmitted] = useState(false)

  const errors = {
    name: name.trim() === '' ? t('goals.errorName') : undefined,
    targetAmount: targetAmount === undefined || targetAmount < 1 ? t('goals.errorTarget') : undefined,
    deadline: deadline === '' ? t('goals.errorDeadline') : undefined,
    account: accounts.length > 0 && accountId === '' ? t('goals.errorAccount') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (targetAmount === undefined || Object.values(errors).some(Boolean)) return
    const fields = { name: name.trim(), targetAmount, deadline, ...(accountId === '' ? {} : { accountId }) }
    try {
      if (goal) await update.mutateAsync({ id: goal.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(goal ? t('goals.updated') : t('goals.created'))
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <Field label={t('goals.formName')} error={shown(errors.name)}>
        {(control) => <Input {...control} value={name} maxLength={50} autoFocus placeholder={t('goals.formNamePlaceholder')} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('goals.formTarget')} error={shown(errors.targetAmount)}>
          {(control) => <MoneyInput {...control} value={targetAmount} onChange={setTargetAmount} placeholder="0" />}
        </Field>
        <Field label={t('goals.formDeadline')} error={shown(errors.deadline)}>
          {(control) => <Input type="date" {...control} value={deadline} onChange={(e) => setDeadline(e.target.value)} />}
        </Field>
      </div>
      {accounts.length > 0 && (
        <Field label={t('goals.formAccount')} error={shown(errors.account)} hint={t('goals.formAccountHint')}>
          {(control) => (
            <Select {...control} value={accountId} onChange={(e) => setAccountId(Number(e.target.value) || '')}>
              <option value="">{t('goals.formAccountPlaceholder')}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {goal ? t('common.saveChanges') : t('goals.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

/** Adds a contribution, or changes the one being edited. */
function ContributionForm({ goal, editing, onDone }: { goal: GoalDetailData; editing: GoalContribution | null; onDone: () => void }) {
  const { t } = useTranslation()
  const add = useAddGoalContribution()
  const update = useUpdateGoalContribution()
  const goalId = goal.id
  // A goal with an account takes its money from another one. A contribution from before the goal had
  // an account moved nothing, and still does not.
  const sources = (useAccounts().data ?? []).filter((account) => account.id !== goal.account?.id)
  const withSource = goal.account !== undefined && (!editing || editing.fromAccount !== undefined)
  const [picked, setPicked] = useState(editing?.fromAccount?.id)
  const fromAccountId = picked ?? (sources.find((account) => account.isDefault) ?? sources[0])?.id

  const [amount, setAmount] = useState(editing?.amount)
  const [date, setDate] = useState(editing?.date ?? today())
  const [note, setNote] = useState(editing?.note ?? '')
  const [submitted, setSubmitted] = useState(false)

  const errors = {
    amount: amount === undefined || amount < 1 ? t('validation.amountRequired') : undefined,
    date: date === '' ? t('goals.errorContributionDate') : undefined,
    from: withSource && fromAccountId === undefined ? t('goals.errorContributionFrom') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (amount === undefined || Object.values(errors).some(Boolean)) return
    const fields = { goalId, amount, date, note: note.trim() || null, ...(withSource ? { fromAccountId } : {}) }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...fields })
      else await add.mutateAsync(fields)
      toast.success(editing ? t('goals.contributionUpdated') : t('goals.contributionAdded'))
      setAmount(undefined)
      setNote('')
      setSubmitted(false)
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('common.amount')} error={shown(errors.amount)}>
          {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
        </Field>
        <Field label={t('goals.contributionDate')} error={shown(errors.date)}>
          {(control) => <Input type="date" {...control} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
      </div>
      {withSource && (
        <Field label={t('goals.contributionFrom')} error={shown(errors.from)}>
          {(control) => (
            <Select {...control} value={fromAccountId ?? ''} onChange={(e) => setPicked(Number(e.target.value))}>
              {sources.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} ({formatMoney(account.balance)})
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label={t('goals.contributionNote')}>
        {(control) => <Input {...control} value={note} maxLength={255} placeholder={t('goals.contributionNotePlaceholder')} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="flex gap-2 *:flex-1 sm:justify-end sm:*:flex-none">
        {editing && <Button onClick={onDone}>{t('common.cancel')}</Button>}
        <Button type="submit" variant="primary" loading={add.isPending || update.isPending}>
          {editing ? t('common.saveChanges') : t('goals.contributionAdd')}
        </Button>
      </div>
    </form>
  )
}

function GoalDetail({ goalId, onEdit, onDelete }: { goalId: number; onEdit: (goal: Goal) => void; onDelete: (goal: Goal) => void }) {
  const { t } = useTranslation()
  const goal = useGoal(goalId)
  const remove = useDeleteGoalContribution()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<GoalContribution | null>(null)

  const deleteContribution = async (contribution: GoalContribution) => {
    const confirmed = await confirm({
      title: t('goals.contributionDeleteTitle'),
      message: t('goals.contributionDeleteMessage', { amount: formatMoney(contribution.amount), date: formatDate(contribution.date) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    remove.mutate(
      { goalId, id: contribution.id },
      {
        onSuccess: () => {
          // The form may still hold the contribution that just went away.
          setEditing((current) => (current?.id === contribution.id ? null : current))
          toast.success(t('goals.contributionDeleted'))
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    )
  }

  return (
    <QueryView
      query={goal}
      loading={
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-24" />
          <Skeleton className="h-32" />
        </div>
      }
    >
      {(data) => (
        <div className="flex flex-col gap-5">
          <GoalProgress goal={data} />

          {/* The key starts the form again, empty or filled, whenever what it edits changes. */}
          <ContributionForm key={editing?.id ?? 'new'} goal={data} editing={editing} onDone={() => setEditing(null)} />

          <section aria-labelledby="goal-history">
            <h3 id="goal-history" className="mb-1 text-sm font-semibold">
              {t('goals.historyTitle')}
            </h3>
            {data.contributions.length === 0 ? (
              <p className="py-3 text-sm text-muted">{t('goals.historyEmpty')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.contributions.map((contribution) => {
                  const values = { amount: formatMoney(contribution.amount), date: formatDate(contribution.date) }
                  return (
                    <li key={contribution.id} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="tabular font-medium">{values.amount}</p>
                        <p className="text-sm break-words text-muted">
                          {values.date}
                          {contribution.fromAccount ? ` · ${t('goals.contributionFromLine', { name: contribution.fromAccount.name })}` : ''}
                          {contribution.note ? ` · ${contribution.note}` : ''}
                        </p>
                      </div>
                      <IconButton label={t('goals.contributionEditItem', values)} onClick={() => setEditing(contribution)}>
                        <Pencil className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={t('goals.contributionDeleteItem', values)} onClick={() => void deleteContribution(contribution)}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <ModalActions>
            <Button onClick={() => onDelete(data)}>
              <Trash2 className="size-4" aria-hidden />
              {t('goals.deleteGoal')}
            </Button>
            <Button onClick={() => onEdit(data)}>
              <Pencil className="size-4" aria-hidden />
              {t('goals.editTitle')}
            </Button>
          </ModalActions>
        </div>
      )}
    </QueryView>
  )
}

export function GoalsPage() {
  const { t } = useTranslation()
  const goals = useGoals()
  const remove = useDeleteGoal()
  const confirm = useConfirm()
  const [form, setForm] = useState<{ goal?: Goal } | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  // Read from the list, so the title follows a rename and the dialog closes when the goal is gone.
  const open = goals.data?.find((goal) => goal.id === openId)

  const deleteGoal = async (goal: Goal) => {
    const confirmed = await confirm({
      title: t('goals.deleteTitle'),
      message: t('goals.deleteMessage', { name: goal.name, count: goal.contributionCount }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    // Closed first: the open goal is about to stop existing.
    setOpenId(null)
    remove.mutate(goal.id, { onSuccess: () => toast.success(t('goals.deleted')), onError: (error) => toast.error(errorMessage(error)) })
  }

  const addButton = (
    <Button variant="primary" onClick={() => setForm({})}>
      <Plus className="size-4" aria-hidden />
      {t('goals.add')}
    </Button>
  )

  return (
    <>
      <PageHeader title={t('goals.title')} description={t('goals.description')} actions={addButton} />

      <QueryView
        query={goals}
        loading={
          <div className="grid gap-3 md:gap-4 lg:grid-cols-2" aria-busy>
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
        }
      >
        {(data) =>
          data.length === 0 ? (
            <Card>
              <EmptyState icon={<Target className="size-6" />} title={t('goals.emptyTitle')} description={t('goals.emptyDescription')} action={addButton} />
            </Card>
          ) : (
            <ul className="grid gap-3 md:gap-4 lg:grid-cols-2">
              {data.map((goal) => (
                <li key={goal.id} className="min-w-0">
                  <Card className="flex h-full flex-col gap-3">
                    <h2 className="deco-heading text-base font-semibold break-words">{goal.name}</h2>
                    <GoalProgress goal={goal} />
                    <Button className="mt-auto self-start max-sm:w-full" onClick={() => setOpenId(goal.id)}>
                      {t('goals.open')}
                      <span className="sr-only">: {goal.name}</span>
                    </Button>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>

      <Modal open={open !== undefined} onClose={() => setOpenId(null)} title={open?.name ?? ''}>
        {open && <GoalDetail goalId={open.id} onEdit={(goal) => setForm({ goal })} onDelete={(goal) => void deleteGoal(goal)} />}
      </Modal>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.goal ? t('goals.editTitle') : t('goals.add')}>
        {form && <GoalForm goal={form.goal} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
