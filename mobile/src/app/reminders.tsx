import { Plus } from '@/components/icons'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native'
import { errorMessage } from '../api/client'
import { useCategories, useCreateReminder, useDeleteReminder, useReminders, useUpdateReminder } from '../api/hooks'
import type { Reminder, ReminderType } from '../api/types'
import { DateField } from '../components/DateField'
import { Sheet, useConfirm, useToast } from '../components/overlay'
import { Button, Card, CardTitle, Chips, EmptyState, ErrorText, Field, Input, ListSkeleton, MoneyInput, QueryView, Screen, Segmented, T } from '../components/ui'
import { formatMoney } from '../lib/money'
import type { PermissionState } from '../lib/notifications'
import { DEVICE_NOTIFICATIONS_SUPPORTED, deviceNotificationsEnabled, permissionState, requestPermission, syncReminderNotifications } from '../lib/notifications'
import { categoryIconOf } from '../lib/categoryIcons'
import { setPref } from '../lib/storage'
import { useTheme } from '../lib/theme'

/** The chip for "no category", among category ids (which start at 1). */
const NONE = 0

function ReminderForm({ reminder, onDone }: { reminder?: Reminder; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const categories = useCategories({ type: 'EXPENSE' })
  const create = useCreateReminder()
  const update = useUpdateReminder()
  const remove = useDeleteReminder()
  // The type of a reminder cannot change once it exists.
  const [type, setType] = useState<ReminderType>(reminder?.type ?? 'RECURRING_PAYMENT')
  const [title, setTitle] = useState(reminder?.title ?? '')
  const [time, setTime] = useState<string | null>(reminder?.time ?? '21:00')
  const [amount, setAmount] = useState(reminder?.amount ?? undefined)
  const [day, setDay] = useState(reminder?.dayOfMonth ? String(reminder.dayOfMonth) : '')
  const [categoryId, setCategoryId] = useState(reminder?.category?.id ?? NONE)
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const daily = type === 'DAILY'
  const dayOfMonth = Number(day)
  const errors = {
    title: title.trim() === '' ? t('reminders.errorTitle') : undefined,
    time: daily && !time ? t('reminders.errorTime') : undefined,
    amount: !daily && !amount ? t('validation.amountRequired') : undefined,
    day: !daily && !(Number.isInteger(dayOfMonth) && dayOfMonth >= 1 && dayOfMonth <= 31) ? t('reminders.errorDayOfMonth') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (Object.values(errors).some(Boolean)) return
    const fields = daily
      ? { title: title.trim(), time }
      : { title: title.trim(), amount, dayOfMonth, categoryId: categoryId === NONE ? null : categoryId }
    try {
      if (reminder) await update.mutateAsync({ id: reminder.id, ...fields })
      else await create.mutateAsync({ type, ...fields })
      toast.success(reminder ? t('reminders.updated') : t('reminders.created'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteReminder = async () => {
    if (!reminder) return
    const confirmed = await confirm({
      title: t('reminders.deleteTitle'),
      message: t('reminders.deleteMessage', { title: reminder.title }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(reminder.id)
      toast.success(t('reminders.deleted'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  // A fund buy is set on its fund's page; here it is only switched off (the list) or deleted.
  if (reminder?.type === 'FUND_PURCHASE') {
    return (
      <>
        <T size="sm" color="muted">
          {t('m.reminders.fundHint')}
        </T>
        {failure && <ErrorText>{failure}</ErrorText>}
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteReminder()}>
          {t('common.delete')}
        </Button>
      </>
    )
  }

  return (
    <>
      {!reminder && (
        <Segmented
          label={t('reminders.typeLabel')}
          options={[
            { value: 'RECURRING_PAYMENT', label: t('reminders.typeRecurring') },
            { value: 'DAILY', label: t('reminders.typeDaily') },
          ]}
          value={type}
          onChange={setType}
        />
      )}
      <Field label={t('reminders.formTitle')} error={shown(errors.title)}>
        <Input
          accessibilityLabel={t('reminders.formTitle')}
          placeholder={daily ? t('reminders.formTitleDailyPlaceholder') : t('reminders.formTitleRecurringPlaceholder')}
          value={title}
          onChangeText={setTitle}
          maxLength={100}
        />
      </Field>
      {daily ? (
        <Field label={t('reminders.formTime')} error={shown(errors.time)} hint={t('reminders.formTimeHint')}>
          <DateField mode="time" label={t('reminders.formTime')} value={time} onChange={setTime} />
        </Field>
      ) : (
        <>
          <Field label={t('common.amount')} error={shown(errors.amount)}>
            <MoneyInput accessibilityLabel={t('common.amount')} value={amount} onChange={setAmount} />
          </Field>
          <Field label={t('reminders.formDayOfMonth')} error={shown(errors.day)}>
            <Input
              accessibilityLabel={t('reminders.formDayOfMonth')}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={2}
              value={day}
              onChangeText={(text) => setDay(text.replace(/\D/g, ''))}
            />
          </Field>
          <Chips
            label={t('common.category')}
            options={[
              { value: NONE, label: t('reminders.formNoCategory') },
              ...(categories.data ?? []).map((category) => ({ value: category.id, label: category.name, icon: category.icon })),
            ]}
            value={categoryId}
            onChange={setCategoryId}
          />
          <T size="sm" color="muted">
            {t('reminders.formCategoryHint')}
          </T>
        </>
      )}
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {reminder ? t('common.saveChanges') : t('reminders.formCreate')}
      </Button>
      {reminder && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteReminder()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

/** Opt-in to notifications raised by the phone itself. The permission is asked for only when this is turned on. */
function DeviceNotificationsCard({ reminders }: { reminders: Reminder[] | undefined }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const [enabled, setEnabled] = useState(deviceNotificationsEnabled)
  const [permission, setPermission] = useState<PermissionState>()

  useEffect(() => {
    void permissionState().then(setPermission)
  }, [])

  if (!DEVICE_NOTIFICATIONS_SUPPORTED) {
    return (
      <Card>
        <CardTitle>{t('m.reminders.deviceTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('m.reminders.deviceUnsupported')}
        </T>
      </Card>
    )
  }

  const toggle = async (next: boolean) => {
    if (next) {
      // Asking here, right after the explanation above the switch, is the only place the prompt appears.
      const result = permission === 'granted' ? 'granted' : await requestPermission()
      setPermission(result)
      if (result !== 'granted') return
    }
    setPref('deviceNotifications', next ? '1' : null)
    setEnabled(next)
    await syncReminderNotifications(reminders ?? [])
    toast.info(next ? t('m.reminders.deviceOn') : t('m.reminders.deviceOff'))
  }
  const on = enabled && permission === 'granted'

  return (
    <Card>
      <View style={styles.switchRow}>
        <T weight="700" style={styles.grow} accessibilityRole="header">
          {t('m.reminders.deviceTitle')}
        </T>
        <Switch
          accessibilityLabel={t('m.reminders.deviceTitle')}
          value={on}
          onValueChange={(next) => void toggle(next)}
          trackColor={{ true: c.income, false: c.fieldLine }}
        />
      </View>
      <T size="sm" color="muted">
        {t('m.reminders.deviceDescription')} {t('m.reminders.deviceWhy')}
      </T>
      {on && (
        <T size="sm" color="muted">
          {t('m.reminders.deviceLimits')}
        </T>
      )}
      {permission === 'denied' && (
        <>
          <ErrorText>{t('m.reminders.deviceDenied')}</ErrorText>
          <Button onPress={() => void Linking.openSettings()}>{t('m.reminders.openSystemSettings')}</Button>
        </>
      )}
    </Card>
  )
}

export default function RemindersScreen() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const [form, setForm] = useState<{ reminder?: Reminder } | null>(null)
  const reminders = useReminders()
  const update = useUpdateReminder()

  const summary = (reminder: Reminder) =>
    reminder.type === 'DAILY'
      ? t('reminders.summaryDaily', { time: reminder.time })
      : reminder.type === 'FUND_PURCHASE'
        ? t('m.reminders.fundSummary', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth })
        : t('reminders.summaryRecurring', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth })

  return (
    <Screen refresh={[reminders]}>
      <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setForm({})}>
        {t('reminders.add')}
      </Button>

      <QueryView query={reminders} loading={<ListSkeleton rows={3} height={64} />}>
        {(data) =>
          data.length === 0 ? (
            <Card>
              <EmptyState title={t('reminders.emptyTitle')} description={t('reminders.emptyDescription')} />
            </Card>
          ) : (
            <Card style={styles.list}>
              {data.map((reminder) => (
                <View key={reminder.id} style={styles.item}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('reminders.editItem', { title: reminder.title })}
                    onPress={() => setForm({ reminder })}
                    style={({ pressed }) => [styles.grow, { opacity: pressed ? 0.6 : 1 }]}
                  >
                    <T weight="500" numberOfLines={1}>
                      {reminder.category && !categoryIconOf(reminder.category.icon) ? `${reminder.category.icon} ` : ''}
                      {reminder.title}
                    </T>
                    <T size="sm" color="muted" tabular>
                      {summary(reminder)}
                    </T>
                  </Pressable>
                  <Switch
                    accessibilityLabel={`${t('reminders.enabled')}: ${reminder.title}`}
                    value={reminder.enabled}
                    disabled={update.isPending}
                    onValueChange={(enabled) =>
                      update.mutate({ id: reminder.id, enabled }, { onError: (error) => toast.error(errorMessage(error)) })
                    }
                    trackColor={{ true: c.income, false: c.fieldLine }}
                  />
                </View>
              ))}
            </Card>
          )
        }
      </QueryView>

      <DeviceNotificationsCard reminders={reminders.data} />

      <Sheet open={form !== null} onClose={() => setForm(null)} title={form?.reminder ? t('reminders.editTitle') : t('reminders.add')}>
        {form && <ReminderForm key={form.reminder?.id ?? 'new'} reminder={form.reminder} onDone={() => setForm(null)} />}
      </Sheet>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  list: { paddingVertical: 6, gap: 0 },
  item: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
})
