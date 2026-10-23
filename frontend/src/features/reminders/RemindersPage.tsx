import { BellRing, CalendarClock, ChartLine, Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useCategories, useCreateReminder, useDeleteReminder, useReminders, useUpdateReminder } from '../../api/hooks'
import type { Reminder, ReminderType } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CardTitle, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { categoryText } from '../../lib/categoryIcons'

function ReminderForm({ reminder, onDone }: { reminder?: Reminder; onDone: () => void }) {
  const { t } = useTranslation()
  const categories = useCategories({ type: 'EXPENSE' })
  const create = useCreateReminder()
  const update = useUpdateReminder()

  const [type, setType] = useState<ReminderType>(reminder?.type ?? 'RECURRING_PAYMENT')
  const [title, setTitle] = useState(reminder?.title ?? '')
  const [time, setTime] = useState(reminder?.time ?? '21:00')
  const [amount, setAmount] = useState(reminder?.amount ?? undefined)
  const [dayOfMonth, setDayOfMonth] = useState(String(reminder?.dayOfMonth ?? 1))
  const [categoryId, setCategoryId] = useState(String(reminder?.category?.id ?? ''))
  const [submitted, setSubmitted] = useState(false)

  const day = Number(dayOfMonth)
  const errors = {
    title: title.trim() === '' ? t('reminders.errorTitle') : undefined,
    time: type === 'DAILY' && time === '' ? t('reminders.errorTime') : undefined,
    amount: type === 'RECURRING_PAYMENT' && (amount === undefined || amount < 1) ? t('validation.amountRequired') : undefined,
    dayOfMonth: type === 'RECURRING_PAYMENT' && !(Number.isInteger(day) && day >= 1 && day <= 31) ? t('reminders.errorDayOfMonth') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (Object.values(errors).some(Boolean)) return
    const fields =
      type === 'DAILY'
        ? { title: title.trim(), time }
        : { title: title.trim(), amount, dayOfMonth: day, categoryId: categoryId ? Number(categoryId) : null }
    try {
      if (reminder) await update.mutateAsync({ id: reminder.id, ...fields })
      else await create.mutateAsync({ type, ...fields })
      toast.success(reminder ? t('reminders.updated') : t('reminders.created'))
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {!reminder && (
        <Segmented
          label={t('reminders.typeLabel')}
          options={[
            { value: 'RECURRING_PAYMENT', label: t('reminders.typeRecurring') },
            { value: 'DAILY', label: t('reminders.typeDaily') },
          ]}
          value={type}
          onChange={setType}
          className="w-full"
        />
      )}

      <Field label={t('reminders.formTitle')} error={shown(errors.title)}>
        {(control) => (
          <Input {...control} value={title} maxLength={100} autoFocus placeholder={type === 'DAILY' ? t('reminders.formTitleDailyPlaceholder') : t('reminders.formTitleRecurringPlaceholder')} onChange={(e) => setTitle(e.target.value)} />
        )}
      </Field>

      {type === 'DAILY' ? (
        <Field label={t('reminders.formTime')} error={shown(errors.time)} hint={t('reminders.formTimeHint')}>
          {(control) => <Input type="time" {...control} value={time} onChange={(e) => setTime(e.target.value)} />}
        </Field>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.amount')} error={shown(errors.amount)}>
              {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
            </Field>
            <Field label={t('reminders.formDayOfMonth')} error={shown(errors.dayOfMonth)}>
              {(control) => <Input type="number" min={1} max={31} {...control} value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} />}
            </Field>
          </div>
          <Field label={t('common.category')} hint={t('reminders.formCategoryHint')}>
            {(control) => (
              <Select {...control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">{t('reminders.formNoCategory')}</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryText(c)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </>
      )}

      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {reminder ? t('common.saveChanges') : t('reminders.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

/** Lets the user turn on system notifications, which only fire while the app is open in a tab. */
function BrowserNotificationCard() {
  const { t } = useTranslation()
  const supported = 'Notification' in window
  const [permission, setPermission] = useState(supported ? Notification.permission : 'denied')

  return (
    <Card className="mb-4">
      <CardTitle>{t('reminders.browserTitle')}</CardTitle>
      <p className="mb-3 max-w-2xl text-sm text-muted">
        {t('reminders.browserDescription')}
      </p>
      {!supported ? (
        <p className="text-sm">{t('reminders.browserUnsupported')}</p>
      ) : permission === 'granted' ? (
        <p className="text-sm font-medium text-income">{t('reminders.browserGranted')}</p>
      ) : permission === 'denied' ? (
        <p className="text-sm">{t('reminders.browserDenied')}</p>
      ) : (
        <Button onClick={() => void Notification.requestPermission().then(setPermission)}>
          <BellRing className="size-4" aria-hidden />
          {t('reminders.browserEnable')}
        </Button>
      )}
    </Card>
  )
}

export function RemindersPage() {
  const { t } = useTranslation()
  const reminders = useReminders()
  const update = useUpdateReminder()
  const remove = useDeleteReminder()
  const confirm = useConfirm()
  const [form, setForm] = useState<{ reminder?: Reminder } | null>(null)

  const onError = (error: unknown) => toast.error(errorMessage(error))

  const deleteReminder = async (reminder: Reminder) => {
    const confirmed = await confirm({
      title: t('reminders.deleteTitle'),
      message: t('reminders.deleteMessage', { title: reminder.title }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (confirmed) remove.mutate(reminder.id, { onSuccess: () => toast.success(t('reminders.deleted')), onError })
  }

  return (
    <>
      <PageHeader
        title={t('reminders.title')}
        description={t('reminders.description')}
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus className="size-4" aria-hidden />
            {t('reminders.add')}
          </Button>
        }
      />

      <BrowserNotificationCard />

      <Card>
        <QueryView
          query={reminders}
          loading={
            <div className="flex flex-col gap-3" aria-busy>
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          }
        >
          {(data) =>
            data.length === 0 ? (
              <EmptyState title={t('reminders.emptyTitle')} description={t('reminders.emptyDescription')} />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.map((reminder) => {
                  const Icon = reminder.type === 'DAILY' ? Clock : reminder.type === 'FUND_PURCHASE' ? ChartLine : CalendarClock
                  const isFundBuy = reminder.type === 'FUND_PURCHASE'
                  return (
                    <li key={reminder.id} className="flex flex-wrap items-center gap-x-3 py-3">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted" aria-hidden>
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium break-words">{reminder.title}</p>
                        <p className="text-sm break-words text-muted">
                          {reminder.type === 'DAILY'
                            ? t('reminders.summaryDaily', { time: reminder.time ?? '' })
                            : isFundBuy
                              ? t('reminders.summaryFundPurchase', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth ?? 1 })
                              : `${t('reminders.summaryRecurring', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth ?? 1 })}${reminder.category ? ` · ${reminder.category.name}` : ''}`}
                        </p>
                      </div>
                      {/* On phones the controls take their own line, so the text keeps the full width. */}
                      <div className="flex items-center max-sm:w-full max-sm:justify-end">
                      <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 px-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-5 accent-(--fg)"
                          checked={reminder.enabled}
                          onChange={(e) => update.mutate({ id: reminder.id, enabled: e.target.checked }, { onError })}
                        />
                        <span>{t('reminders.enabled')}</span>
                        <span className="sr-only">: {reminder.title}</span>
                      </label>
                      {/* A fund's buy reminder is changed on the funds page. */}
                      {!isFundBuy && (
                        <IconButton label={t('reminders.editItem', { title: reminder.title })} onClick={() => setForm({ reminder })}>
                          <Pencil className="size-4" aria-hidden />
                        </IconButton>
                      )}
                      <IconButton label={t('reminders.deleteItem', { title: reminder.title })} onClick={() => void deleteReminder(reminder)}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )
          }
        </QueryView>
      </Card>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.reminder ? t('reminders.editTitle') : t('reminders.add')}>
        {form && <ReminderForm reminder={form.reminder} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
