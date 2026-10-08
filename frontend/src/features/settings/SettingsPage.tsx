import clsx from 'clsx'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { usePaymentMethods, useSettings, useUpdateSettings } from '../../api/hooks'
import { Card, CardTitle, PageHeader, QueryView, Segmented, Skeleton } from '../../components/ui'
import type { Theme } from '../../lib/theme'
import { useTheme } from '../../lib/theme'

const THEME_OPTIONS: readonly { value: Theme; label: string }[] = [
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
  { value: 'system', label: 'Theo hệ thống' },
]

const THRESHOLD_CHOICES = [50, 70, 80, 90, 100]

export function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const settings = useSettings()
  const methods = usePaymentMethods()
  const update = useUpdateSettings()

  const toggleThreshold = (current: number[], threshold: number) => {
    const next = current.includes(threshold) ? current.filter((t) => t !== threshold) : [...current, threshold]
    if (next.length === 0) {
      toast.info('Cần giữ ít nhất một ngưỡng cảnh báo')
      return
    }
    update.mutate(
      { budgetThresholds: next },
      { onSuccess: () => toast.success('Đã lưu ngưỡng cảnh báo'), onError: (error) => toast.error(errorMessage(error)) },
    )
  }

  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="flex max-w-2xl flex-col gap-4">
        <Card>
          <CardTitle>Giao diện</CardTitle>
          <Segmented label="Giao diện" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        </Card>

        <Card>
          <CardTitle>Ngưỡng cảnh báo ngân sách</CardTitle>
          <p className="mb-3 text-sm text-muted">Bạn sẽ được cảnh báo khi chi tiêu chạm các mức sau của một ngân sách.</p>
          <QueryView query={settings} loading={<Skeleton className="h-10" />}>
            {(data) => (
              <fieldset disabled={update.isPending} className="flex flex-wrap gap-2">
                <legend className="sr-only">Ngưỡng cảnh báo ngân sách</legend>
                {THRESHOLD_CHOICES.map((threshold) => {
                  const checked = data.budgetThresholds.includes(threshold)
                  return (
                    <label
                      key={threshold}
                      className={clsx(
                        'tabular cursor-pointer rounded-xl border px-4 py-2 text-sm font-medium transition has-focus-visible:outline-2 has-focus-visible:outline-fg',
                        checked ? 'border-fg bg-fg text-bg' : 'border-line hover:bg-surface-2',
                      )}
                    >
                      <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleThreshold(data.budgetThresholds, threshold)} />
                      {checked ? '✓ ' : ''}
                      {threshold}%
                    </label>
                  )
                })}
              </fieldset>
            )}
          </QueryView>
        </Card>

        <Card>
          <CardTitle>Phương thức thanh toán</CardTitle>
          <QueryView query={methods} loading={<Skeleton className="h-10" />}>
            {(data) => (
              <ul className="flex flex-wrap gap-2">
                {data.map((method) => (
                  <li key={method.id} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
                    <span aria-hidden>{method.icon}</span> {method.name}
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Card>

        <Card>
          <CardTitle>Dữ liệu</CardTitle>
          <p className="text-sm text-muted">
            Đơn vị tiền tệ: <strong className="text-fg">{settings.data?.currency ?? 'VND'}</strong>. Dữ liệu được lưu trên máy
            của bạn trong một tệp SQLite và không gửi đi đâu khác.
          </p>
        </Card>
      </div>
    </>
  )
}
