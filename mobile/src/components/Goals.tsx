import { CircleCheck, OctagonAlert, Plus, Target } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { errorMessage } from '../api/client'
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
} from '../api/hooks'
import type { Goal, GoalContribution, GoalDetail as GoalDetailData } from '../api/types'
import { formatDate, today } from '../lib/date'
import { formatMoney, formatNumber, formatPercent } from '../lib/money'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { Sheet, useConfirm, useToast } from './overlay'
import { Button, Card, CardTitle, Chips, EmptyState, ErrorText, Field, Input, ListSkeleton, MoneyInput, ProgressBar, QueryView, T } from './ui'

// Savings goals: the list, one goal with its contributions, and their forms. The screens in
// `app/` only place these and navigate, so everything here runs without a navigator.

// The bar reuses the budget colours; the status itself is always written out under it.
const STATUS = {
  active: { Icon: Target, color: 'fg', bar: 'ok' },
  completed: { Icon: CircleCheck, color: 'income', bar: 'ok' },
  overdue: { Icon: OctagonAlert, color: 'expense', bar: 'exceeded' },
} as const

/** Where a goal stands: the numbers, the bar, and the status and monthly amount in words. */
export function GoalProgress({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const { Icon, color, bar } = STATUS[goal.status]
  const statusText =
    goal.status === 'completed'
      ? t('goals.statusCompleted')
      : goal.status === 'overdue'
        ? t('goals.statusOverdue', { amount: formatMoney(goal.remaining) })
        : t('goals.statusActive', { amount: formatMoney(goal.remaining) })
  return (
    <View style={styles.progress}>
      <View style={styles.row}>
        <T size="sm" color="muted" tabular style={styles.grow}>
          {formatNumber(goal.saved)} / {formatMoney(goal.targetAmount)}
        </T>
        <T size="sm" weight="700" color={color} tabular>
          {formatPercent(goal.percent)}
        </T>
      </View>
      <ProgressBar percent={goal.percent} status={bar} label={t('goals.progressLabel', { name: goal.name })} />
      <View style={styles.status}>
        <Icon size={16} color={c[color]} />
        <T size="sm" weight="500" color={color} style={styles.grow}>
          {statusText}
        </T>
      </View>
      {goal.monthlyAmount !== null && goal.monthsLeft !== null && (
        <T size="sm">{t('goals.monthly', { amount: formatMoney(goal.monthlyAmount), count: goal.monthsLeft })}</T>
      )}
      <T size="sm" color="muted">
        {t('goals.deadline', { date: formatDate(goal.deadline) })}
        {goal.account ? ` · ${t('goals.accountLine', { name: goal.account.name })}` : ''}
      </T>
    </View>
  )
}

/** Creates a goal, or changes or deletes the one given. `onDeleted` runs as soon as a delete is confirmed. */
function GoalForm({ goal, onDone, onDeleted }: { goal?: Goal; onDone: () => void; onDeleted?: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const create = useCreateGoal()
  const update = useUpdateGoal()
  const remove = useDeleteGoal()
  const accounts = useAccounts().data ?? []
  const [name, setName] = useState(goal?.name ?? '')
  // Once there are accounts, a goal says which one keeps its money.
  const [accountId, setAccountId] = useState(goal?.account?.id)
  const [targetAmount, setTargetAmount] = useState(goal?.targetAmount)
  const [deadline, setDeadline] = useState<string | null>(goal?.deadline ?? null)
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const errors = {
    name: name.trim() === '' ? t('goals.errorName') : undefined,
    targetAmount: !targetAmount ? t('goals.errorTarget') : undefined,
    deadline: !deadline ? t('goals.errorDeadline') : undefined,
    account: accounts.length > 0 && accountId === undefined ? t('goals.errorAccount') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (!targetAmount || !deadline || errors.name || errors.account) return
    const fields = { name: name.trim(), targetAmount, deadline, ...(accountId === undefined ? {} : { accountId }) }
    try {
      if (goal) await update.mutateAsync({ id: goal.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(goal ? t('goals.updated') : t('goals.created'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteGoal = async () => {
    if (!goal) return
    const confirmed = await confirm({
      title: t('goals.deleteTitle'),
      message: t('goals.deleteMessage', { name: goal.name, count: goal.contributionCount }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    // The screen of the goal is left first: it is about to show something that no longer exists.
    onDone()
    onDeleted?.()
    try {
      await remove.mutateAsync(goal.id)
      toast.success(t('goals.deleted'))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <>
      <Field label={t('goals.formName')} error={shown(errors.name)}>
        <Input accessibilityLabel={t('goals.formName')} placeholder={t('goals.formNamePlaceholder')} value={name} onChangeText={setName} maxLength={50} />
      </Field>
      <Field label={t('goals.formTarget')} error={shown(errors.targetAmount)}>
        <MoneyInput accessibilityLabel={t('goals.formTarget')} value={targetAmount} onChange={setTargetAmount} />
      </Field>
      <Field label={t('goals.formDeadline')} error={shown(errors.deadline)}>
        <DateField mode="date" label={t('goals.formDeadline')} value={deadline} onChange={setDeadline} />
      </Field>
      {accounts.length > 0 && (
        <>
          <Chips
            label={t('goals.formAccount')}
            options={accounts.map((account) => ({ value: account.id, label: account.name }))}
            value={accountId as number}
            onChange={setAccountId}
            error={shown(errors.account)}
          />
          <T size="sm" color="muted">
            {t('goals.formAccountHint')}
          </T>
        </>
      )}
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {goal ? t('common.saveChanges') : t('goals.formCreate')}
      </Button>
      {goal && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteGoal()}>
          {t('goals.deleteGoal')}
        </Button>
      )}
    </>
  )
}

/** Adds a contribution to a goal, or changes or deletes the one given. */
function ContributionForm({ goal, contribution, onDone }: { goal: GoalDetailData; contribution?: GoalContribution; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const add = useAddGoalContribution()
  const update = useUpdateGoalContribution()
  const remove = useDeleteGoalContribution()
  const goalId = goal.id
  // A goal with an account takes its money from another one. A contribution from before the goal had
  // an account moved nothing, and still does not.
  const sources = (useAccounts().data ?? []).filter((account) => account.id !== goal.account?.id)
  const withSource = goal.account !== undefined && (!contribution || contribution.fromAccount !== undefined)
  const [picked, setPicked] = useState(contribution?.fromAccount?.id)
  const fromAccountId = picked ?? (sources.find((account) => account.isDefault) ?? sources[0])?.id
  const [amount, setAmount] = useState(contribution?.amount)
  const [date, setDate] = useState<string | null>(contribution?.date ?? today())
  const [note, setNote] = useState(contribution?.note ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const errors = {
    amount: !amount ? t('validation.amountRequired') : undefined,
    date: !date ? t('goals.errorContributionDate') : undefined,
    from: withSource && fromAccountId === undefined ? t('goals.errorContributionFrom') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (!amount || !date || errors.from) return
    const fields = { goalId, amount, date, note: note.trim() || null, ...(withSource ? { fromAccountId } : {}) }
    try {
      if (contribution) await update.mutateAsync({ id: contribution.id, ...fields })
      else await add.mutateAsync(fields)
      toast.success(contribution ? t('goals.contributionUpdated') : t('goals.contributionAdded'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteContribution = async () => {
    if (!contribution) return
    const confirmed = await confirm({
      title: t('goals.contributionDeleteTitle'),
      message: t('goals.contributionDeleteMessage', { amount: formatMoney(contribution.amount), date: formatDate(contribution.date) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync({ goalId, id: contribution.id })
      toast.success(t('goals.contributionDeleted'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  return (
    <>
      <Field label={t('common.amount')} error={shown(errors.amount)}>
        <MoneyInput accessibilityLabel={t('common.amount')} value={amount} onChange={setAmount} />
      </Field>
      <Field label={t('goals.contributionDate')} error={shown(errors.date)}>
        <DateField mode="date" label={t('goals.contributionDate')} value={date} onChange={setDate} />
      </Field>
      {withSource && (
        <Chips
          label={t('goals.contributionFrom')}
          options={sources.map((account) => ({ value: account.id, label: `${account.name} (${formatMoney(account.balance)})` }))}
          value={fromAccountId as number}
          onChange={setPicked}
          error={shown(errors.from)}
        />
      )}
      <Field label={t('goals.contributionNote')}>
        <Input
          accessibilityLabel={t('goals.contributionNote')}
          placeholder={t('goals.contributionNotePlaceholder')}
          value={note}
          onChangeText={setNote}
          maxLength={255}
        />
      </Field>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={add.isPending || update.isPending} onPress={() => void save()}>
        {contribution ? t('common.saveChanges') : t('goals.contributionAdd')}
      </Button>
      {contribution && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteContribution()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

/** Every goal with its progress. Pressing one calls `onOpen`. */
export function GoalList({ onOpen }: { onOpen: (goal: Goal) => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const goals = useGoals()
  const [adding, setAdding] = useState(false)

  return (
    <>
      <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setAdding(true)}>
        {t('goals.add')}
      </Button>

      <QueryView query={goals} loading={<ListSkeleton rows={2} height={160} />}>
        {(data) =>
          data.length === 0 ? (
            <Card>
              <EmptyState title={t('goals.emptyTitle')} description={t('goals.emptyDescription')} />
            </Card>
          ) : (
            data.map((goal) => (
              <Pressable
                key={goal.id}
                accessibilityRole="button"
                accessibilityLabel={`${t('goals.open')}: ${goal.name}`}
                onPress={() => onOpen(goal)}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              >
                <Card>
                  <T weight="700">{goal.name}</T>
                  <GoalProgress goal={goal} />
                </Card>
              </Pressable>
            ))
          )
        }
      </QueryView>

      <Sheet open={adding} onClose={() => setAdding(false)} title={t('goals.add')}>
        {adding && <GoalForm onDone={() => setAdding(false)} />}
      </Sheet>
    </>
  )
}

/** One goal: its progress, its contributions newest first, and the forms that change them. `onGone` runs when it is deleted. */
export function GoalDetail({ goalId, onGone }: { goalId: number; onGone: () => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const goal = useGoal(goalId)
  const [editingGoal, setEditingGoal] = useState(false)
  const [form, setForm] = useState<{ contribution?: GoalContribution } | null>(null)

  return (
    <QueryView query={goal} loading={<ListSkeleton rows={2} height={160} />}>
      {(data) => (
        <>
          <Card>
            <T weight="700" accessibilityRole="header">
              {data.name}
            </T>
            <GoalProgress goal={data} />
          </Card>

          <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setForm({})}>
            {t('goals.contributionAdd')}
          </Button>

          <Card style={styles.list}>
            <CardTitle>{t('goals.historyTitle')}</CardTitle>
            {data.contributions.length === 0 ? (
              <T size="sm" color="muted">
                {t('goals.historyEmpty')}
              </T>
            ) : (
              data.contributions.map((contribution) => {
                const values = { amount: formatMoney(contribution.amount), date: formatDate(contribution.date) }
                return (
                  <Pressable
                    key={contribution.id}
                    accessibilityRole="button"
                    accessibilityLabel={t('goals.contributionEditItem', values)}
                    onPress={() => setForm({ contribution })}
                    style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
                  >
                    <T weight="500" tabular>
                      {values.amount}
                    </T>
                    <T size="sm" color="muted">
                      {values.date}
                      {contribution.fromAccount ? ` · ${t('goals.contributionFromLine', { name: contribution.fromAccount.name })}` : ''}
                      {contribution.note ? ` · ${contribution.note}` : ''}
                    </T>
                  </Pressable>
                )
              })
            )}
          </Card>

          <Button onPress={() => setEditingGoal(true)}>{t('goals.editTitle')}</Button>

          <Sheet open={form !== null} onClose={() => setForm(null)} title={form?.contribution ? t('m.goals.contributionEditTitle') : t('goals.contributionAdd')}>
            {form && <ContributionForm key={form.contribution?.id ?? 'new'} goal={data} contribution={form.contribution} onDone={() => setForm(null)} />}
          </Sheet>
          <Sheet open={editingGoal} onClose={() => setEditingGoal(false)} title={t('goals.editTitle')}>
            {editingGoal && <GoalForm goal={data} onDone={() => setEditingGoal(false)} onDeleted={onGone} />}
          </Sheet>
        </>
      )}
    </QueryView>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  progress: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  list: { gap: 0 },
  item: { minHeight: 56, justifyContent: 'center', paddingVertical: 8 },
})
