import clsx from 'clsx'
import { Check } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useAccounts, usePaymentMethods, useSettings, useUpdateSettings } from '../../api/hooks'
import { Button, Card, CardTitle, Field, MoneyInput, PageHeader, QueryView, Rich, Segmented, Skeleton } from '../../components/ui'
import { DataManagement } from '../data/DataManagement'
import type { Language } from '../../i18n'
import { LANGUAGES, setLanguage } from '../../i18n'
import type { ColorMode, ThemeId } from '../../lib/theme'
import { THEME_IDS, useTheme } from '../../lib/theme'

const LANGUAGE_OPTIONS = Object.entries(LANGUAGES).map(([value, label]) => ({ value: value as Language, label }))

const THRESHOLD_CHOICES = [50, 70, 80, 90, 100]

/**
 * A small mock of the app drawn with another theme's tokens. `data-theme` scopes the
 * tokens to this element, so the preview is the real theme, in the current colour mode.
 */
function ThemePreview({ id }: { id: ThemeId }) {
  return (
    <span data-theme={id} className="app-bg flex h-24 gap-1.5 overflow-hidden rounded-lg border border-line p-1.5 font-sans text-fg" aria-hidden>
      <span className="panel flex w-5 flex-col items-center gap-1 rounded-lg border py-1.5">
        <span className="size-2.5 rounded-lg bg-accent" />
        <span className="h-0.5 w-2.5 rounded-pill bg-muted" />
        <span className="h-0.5 w-2.5 rounded-pill bg-muted" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="panel flex flex-1 flex-col justify-between rounded-lg border p-1.5">
          <span className="deco-heading tabular text-xs leading-none font-bold">Aa 123</span>
          <span className="flex items-end gap-1">
            <span className="h-4 w-2 rounded-t-lg bg-income" />
            <span className="h-2.5 w-2 rounded-t-lg bg-expense" />
            <span className="ml-auto h-1 w-8 rounded-pill bg-surface-2" />
          </span>
        </span>
        <span className="flex gap-1">
          <span className="h-3 w-8 rounded-lg bg-accent" />
          <span className="h-3 w-8 rounded-lg border border-field-line bg-field" />
        </span>
      </span>
    </span>
  )
}

/** The design themes as a radio group of cards, so click, arrow keys and screen readers all work. */
function ThemePicker() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  return (
    <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <legend className="mb-2 text-sm font-medium">{t('settings.theme')}</legend>
      {THEME_IDS.map((id) => (
        <label
          key={id}
          className={clsx(
            'relative flex cursor-pointer flex-col gap-2 rounded-xl border p-2 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
            id === theme ? 'border-fg bg-surface-2' : 'border-line hover:bg-surface-2',
          )}
        >
          <input type="radio" name="theme" className="sr-only" checked={id === theme} onChange={() => setTheme(id)} />
          <ThemePreview id={id} />
          <span className="flex min-h-5 items-center justify-between gap-2 px-1 text-sm font-semibold">
            {t(`settings.themeName.${id}`)}
            {id === theme && <Check className="size-4 shrink-0" aria-hidden />}
          </span>
          <span className="px-1 pb-1 text-xs text-muted">{t(`settings.themeDescription.${id}`)}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** The opening balance as a small form; an empty field means none. */
function OpeningBalanceForm({ saved }: { saved: number }) {
  const { t } = useTranslation()
  const update = useUpdateSettings()
  const [amount, setAmount] = useState<number | undefined>(saved || undefined)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate(
      { openingBalance: amount ?? 0 },
      { onSuccess: () => toast.success(t('settings.openingBalanceSaved')), onError: (error) => toast.error(errorMessage(error)) },
    )
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <Field label={t('settings.openingBalanceTitle')} className="min-w-0 flex-1">
        {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
      </Field>
      <Button type="submit" variant="primary" loading={update.isPending} disabled={(amount ?? 0) === saved}>
        {t('common.saveChanges')}
      </Button>
    </form>
  )
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { mode, setMode } = useTheme()
  const accounts = useAccounts()
  const modeOptions: readonly { value: ColorMode; label: string }[] = [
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
          <ThemePicker />
          <p className="mt-5 mb-2 text-sm font-medium" aria-hidden>
            {t('settings.colorMode')}
          </p>
          <Segmented label={t('settings.colorMode')} options={modeOptions} value={mode} onChange={setMode} />
        </Card>

        <Card>
          <CardTitle>{t('language.label')}</CardTitle>
          <Segmented label={t('language.label')} options={LANGUAGE_OPTIONS} value={i18n.language as Language} onChange={setLanguage} />
        </Card>

        <Card>
          <CardTitle>{t('settings.openingBalanceTitle')}</CardTitle>
          <p className="mb-3 text-sm text-muted">{t('settings.openingBalanceDescription')}</p>
          <QueryView query={settings} loading={<Skeleton className="h-11" />}>
            {/* Keyed by the saved value, so a restore or another save resets what is typed. */}
            {(data) =>
              // With accounts, each one says what it opened with.
              accounts.data && accounts.data.length > 0 ? (
                <p className="text-sm">
                  {t('settings.openingBalanceOnAccounts')}{' '}
                  <Link to="/accounts" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 md:min-h-0">
                    {t('settings.openingBalanceAccountsLink')}
                  </Link>
                </p>
              ) : (
                <OpeningBalanceForm key={data.openingBalance} saved={data.openingBalance} />
              )
            }
          </QueryView>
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
                        'tabular cursor-pointer rounded-xl border px-4 py-2 text-sm font-medium transition has-focus-visible:outline-2 has-focus-visible:outline-ring',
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

        <DataManagement />
      </div>
    </>
  )
}
