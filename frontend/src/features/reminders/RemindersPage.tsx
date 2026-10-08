import { BellRing, CalendarClock, Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useCategories, useCreateReminder, useDeleteReminder, useReminders, useUpdateReminder } from '../../api/hooks'
import type { Reminder, ReminderType } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CardTitle, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import { formatMoney } from '../../lib/money'

const TYPE_OPTIONS = [
  { value: 'RECURRING_PAYMENT', label: 'Thanh toán định kỳ' },
  { value: 'DAILY', label: 'Nhắc hằng ngày' },
] as const

function ReminderForm({ reminder, onDone }: { reminder?: Reminder; onDone: () => void }) {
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
    title: title.trim() === '' ? 'Nhập nội dung nhắc nhở' : undefined,
    time: type === 'DAILY' && time === '' ? 'Chọn giờ nhắc' : undefined,
    amount: type === 'RECURRING_PAYMENT' && (amount === undefined || amount < 1) ? 'Nhập số tiền' : undefined,
    dayOfMonth: type === 'RECURRING_PAYMENT' && !(Number.isInteger(day) && day >= 1 && day <= 31) ? 'Nhập ngày từ 1 đến 31' : undefined,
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
      toast.success(reminder ? 'Đã cập nhật nhắc nhở' : 'Đã tạo nhắc nhở')
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {!reminder && <Segmented label="Loại nhắc nhở" options={TYPE_OPTIONS} value={type} onChange={setType} className="w-full" />}

      <Field label="Nội dung" error={shown(errors.title)}>
        {(control) => (
          <Input {...control} value={title} maxLength={100} autoFocus placeholder={type === 'DAILY' ? 'Nhắc bạn nhập chi tiêu hôm nay' : 'Ví dụ: Internet'} onChange={(e) => setTitle(e.target.value)} />
        )}
      </Field>

      {type === 'DAILY' ? (
        <Field label="Giờ nhắc" error={shown(errors.time)} hint="Chỉ nhắc khi hôm đó bạn chưa ghi giao dịch nào.">
          {(control) => <Input type="time" {...control} value={time} onChange={(e) => setTime(e.target.value)} />}
        </Field>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Số tiền" error={shown(errors.amount)}>
              {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
            </Field>
            <Field label="Ngày hằng tháng" error={shown(errors.dayOfMonth)}>
              {(control) => <Input type="number" min={1} max={31} {...control} value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} />}
            </Field>
          </div>
          <Field label="Danh mục" hint="Dùng để điền sẵn khi bạn ghi nhận khoản thanh toán.">
            {(control) => (
              <Select {...control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Không chọn</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </>
      )}

      <ModalActions>
        <Button onClick={onDone}>Hủy</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {reminder ? 'Lưu thay đổi' : 'Tạo nhắc nhở'}
        </Button>
      </ModalActions>
    </form>
  )
}

/** Lets the user turn on system notifications, which only fire while the app is open in a tab. */
function BrowserNotificationCard() {
  const supported = 'Notification' in window
  const [permission, setPermission] = useState(supported ? Notification.permission : 'denied')

  return (
    <Card className="mb-4">
      <CardTitle>Thông báo trình duyệt</CardTitle>
      <p className="mb-3 max-w-2xl text-sm text-muted">
        Nhắc nhở luôn hiện ở biểu tượng chuông phía trên. Nếu bật thêm thông báo trình duyệt, bạn sẽ thấy thông báo của hệ
        điều hành khi ứng dụng đang mở trong một tab. Khi đã đóng tab thì chưa thể nhận thông báo.
      </p>
      {!supported ? (
        <p className="text-sm">Trình duyệt này không hỗ trợ thông báo.</p>
      ) : permission === 'granted' ? (
        <p className="text-sm font-medium text-income">✓ Đã bật thông báo trình duyệt.</p>
      ) : permission === 'denied' ? (
        <p className="text-sm">Thông báo đang bị chặn. Hãy cho phép lại trong phần cài đặt trang của trình duyệt.</p>
      ) : (
        <Button onClick={() => void Notification.requestPermission().then(setPermission)}>
          <BellRing className="size-4" aria-hidden />
          Bật thông báo trình duyệt
        </Button>
      )}
    </Card>
  )
}

export function RemindersPage() {
  const reminders = useReminders()
  const update = useUpdateReminder()
  const remove = useDeleteReminder()
  const confirm = useConfirm()
  const [form, setForm] = useState<{ reminder?: Reminder } | null>(null)

  const onError = (error: unknown) => toast.error(errorMessage(error))

  const deleteReminder = async (reminder: Reminder) => {
    const confirmed = await confirm({
      title: 'Xóa nhắc nhở?',
      message: `Nhắc nhở "${reminder.title}" sẽ bị xóa.`,
      confirmLabel: 'Xóa',
      danger: true,
    })
    if (confirmed) remove.mutate(reminder.id, { onSuccess: () => toast.success('Đã xóa nhắc nhở'), onError })
  }

  return (
    <>
      <PageHeader
        title="Nhắc nhở"
        description="Nhắc ghi chi tiêu mỗi ngày và các khoản phải trả hằng tháng."
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus className="size-4" aria-hidden />
            Thêm nhắc nhở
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
              <EmptyState title="Chưa có nhắc nhở" description="Thêm khoản thanh toán định kỳ như tiền nhà, Internet để không bị quên." />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.map((reminder) => {
                  const Icon = reminder.type === 'DAILY' ? Clock : CalendarClock
                  return (
                    <li key={reminder.id} className="flex flex-wrap items-center gap-x-3 py-3">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted" aria-hidden>
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium break-words">{reminder.title}</p>
                        <p className="text-sm break-words text-muted">
                          {reminder.type === 'DAILY'
                            ? `Hằng ngày lúc ${reminder.time}`
                            : `${formatMoney(reminder.amount ?? 0)} · ngày ${reminder.dayOfMonth} hằng tháng${reminder.category ? ` · ${reminder.category.name}` : ''}`}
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
                        <span>Bật</span>
                        <span className="sr-only">: {reminder.title}</span>
                      </label>
                      <IconButton label={`Sửa nhắc nhở ${reminder.title}`} onClick={() => setForm({ reminder })}>
                        <Pencil className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={`Xóa nhắc nhở ${reminder.title}`} onClick={() => void deleteReminder(reminder)}>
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

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.reminder ? 'Sửa nhắc nhở' : 'Thêm nhắc nhở'}>
        {form && <ReminderForm reminder={form.reminder} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
