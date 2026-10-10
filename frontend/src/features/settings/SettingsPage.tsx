import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { usePaymentMethods, useSettings, useUpdateSettings } from '../../api/hooks'
import { Card, CardTitle, PageHeader, QueryView, Rich, Segmented, Skeleton } from '../../components/ui'
import type { Language } from '../../i18n'
import { LANGUAGES, setLanguage } from '../../i18n'
import type { Theme } from '../../lib/theme'
import { useTheme } from '../../lib/theme'

const LANGUAGE_OPTIONS = Object.entries(LANGUAGES).map(([value, label]) => ({ value: value as Language, label }))

const THRESHOLD_CHOICES = [50, 70, 80, 90, 100]

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()
  const themeOptions: readonly { value: Theme; label: string }[] = [
    { value: 'light', label: t('settings.themeLight') },
    { value: 'dark', label: t('settings.themeDark') },
    { value: 'system', label: t('settings.themeSystem') },
  ]
  const settings = useSettings()
  const methods = usePaymentMethods()
  const update = useUpdateSettings()

  const toggleThreshold = (current: number[], threshold: number) => {
    const next = current.includes(threshold) ? current.filter((t) => t !== threshold) : [...current, threshold]
    if (next.length === 0) {
      toast.info(t('settings.thresholdsKeepOne'))
      return
    }
    update.mutate(
      { budgetThresholds: next },
      { onSuccess: () => toast.success(t('settings.thresholdsSaved')), onError: (error) => toast.error(errorMessage(error)) },
    )
  }

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="flex max-w-2xl flex-col gap-4">
        <Card>
          <CardTitle>{t('settings.appearance')}</CardTitle>
          <Segmented label={t('settings.appearance')} options={themeOptions} value={theme} onChange={setTheme} />
        </Card>

        <Card>
          <CardTitle>{t('language.label')}</CardTitle>
          <Segmented label={t('language.label')} options={LANGUAGE_OPTIONS} value={i18n.language as Language} onChange={setLanguage} />
        </Card>

        <Card>
          <CardTitle>{t('settings.thresholdsTitle')}</CardTitle>
          <p className="mb-3 text-sm text-muted">{t('settings.thresholdsDescription')}</p>
          <QueryView query={settings} loading={<Skeleton className="h-10" />}>
            {(data) => (
              <fieldset disabled={update.isPending} className="flex flex-wrap gap-2">
                <legend className="sr-only">{t('settings.thresholdsTitle')}</legend>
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
          <CardTitle>{t('settings.paymentMethods')}</CardTitle>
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
          <CardTitle>{t('settings.dataTitle')}</CardTitle>
          <p className="text-sm text-muted">
            <Rich i18nKey="settings.dataDescription" values={{ currency: settings.data?.currency ?? 'VND' }} />
          </p>
        </Card>
      </div>
    </>
  )
}
