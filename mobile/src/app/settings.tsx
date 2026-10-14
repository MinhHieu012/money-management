import Constants from 'expo-constants'
import { router } from 'expo-router'
import { Check } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { errorMessage } from '../api/client'
import { useAccounts, usePaymentMethods, useSettings, useUpdateSettings } from '../api/hooks'
import { useToast } from '../components/overlay'
import { Button, Card, CardTitle, Chip, Chips, Field, ListSkeleton, MoneyInput, QueryView, Screen, Segmented, Skeleton, T } from '../components/ui'
import type { Language } from '../i18n'
import { currentLanguage, LANGUAGES, setLanguage } from '../i18n'
import { BANK_APPS } from '../lib/bankApps'
import { getPref, setPref } from '../lib/storage'
import type { ColorMode } from '../lib/theme'
import { THEME_IDS, THEMES, useTheme } from '../lib/theme'

const THRESHOLD_CHOICES = [50, 70, 80, 90, 100]

/** The opening balance as a small form; an empty field means none. */
function OpeningBalanceForm({ saved }: { saved: number }) {
  const { t } = useTranslation()
  const toast = useToast()
  const update = useUpdateSettings()
  const [amount, setAmount] = useState<number | undefined>(saved || undefined)
  const save = () =>
    update.mutate(
      { openingBalance: amount ?? 0 },
      { onSuccess: () => toast.success(t('settings.openingBalanceSaved')), onError: (error) => toast.error(errorMessage(error)) },
    )
  return (
    <>
      <MoneyInput accessibilityLabel={t('settings.openingBalanceTitle')} value={amount} onChange={setAmount} />
      <Button variant="primary" loading={update.isPending} disabled={(amount ?? 0) === saved} onPress={save}>
        {t('common.saveChanges')}
      </Button>
    </>
  )
}

/** The bank app and account a scanned payment starts with; both are choices of this phone. */
function QrPaymentDefaults({ accounts }: { accounts: { id: number; name: string }[] }) {
  const { t } = useTranslation()
  const [app, setApp] = useState(getPref('qrBankApp') ?? '')
  const saved = Number(getPref('qrAccountId'))
  const [accountId, setAccountId] = useState(accounts.some((account) => account.id === saved) ? saved : 0)
  return (
    <>
      <T size="sm" color="muted">
        {t('m.qr.settingsDescription')} {t('m.qr.autofillNote')}
      </T>
      <Chips
        label={t('m.qr.bankApp')}
        options={[
          { value: '', label: t('m.qr.chooseEachTime') },
          ...BANK_APPS.map((bank) => ({ value: bank.id, label: bank.autofill ? `${bank.name} ✓` : bank.name })),
        ]}
        value={app}
        onChange={(next) => {
          setApp(next)
          setPref('qrBankApp', next || null)
        }}
      />
      {accounts.length > 0 && (
        <Chips
          label={t('m.qr.account')}
          options={[{ value: 0, label: t('m.qr.defaultAccount') }, ...accounts.map((account) => ({ value: account.id, label: account.name }))]}
          value={accountId}
          onChange={(next) => {
            setAccountId(next)
            setPref('qrAccountId', next ? String(next) : null)
          }}
        />
      )}
    </>
  )
}

export default function SettingsScreen() {
  const { t } = useTranslation()
  const { c, r, theme, setTheme, mode, setMode, resolved } = useTheme()
  const toast = useToast()
  const settings = useSettings()
  const methods = usePaymentMethods()
  const accounts = useAccounts()
  const update = useUpdateSettings()

  const toggleThreshold = (current: number[], threshold: number) => {
    const next = current.includes(threshold) ? current.filter((value) => value !== threshold) : [...current, threshold]
    if (next.length === 0) return toast.info(t('settings.thresholdsKeepOne'))
    update.mutate(
      { budgetThresholds: next },
      { onSuccess: () => toast.success(t('settings.thresholdsSaved')), onError: (error) => toast.error(errorMessage(error)) },
    )
  }

  return (
    <Screen refresh={[settings, methods]}>
      <Card>
        <CardTitle>{t('settings.appearance')}</CardTitle>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.theme')} style={styles.themes}>
          {THEME_IDS.map((id) => {
            const selected = id === theme
            // Each option previews its own colours, in the colour mode currently showing.
            const preview = THEMES[id][resolved]
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityLabel={`${t(`settings.themeName.${id}`)}: ${t(`settings.themeDescription.${id}`)}`}
                accessibilityState={{ selected, checked: selected }}
                onPress={() => setTheme(id)}
                style={[styles.theme, { borderColor: selected ? c.fg : c.line, borderRadius: r.control }]}
              >
                <View style={[styles.swatch, { backgroundColor: preview.bg, borderColor: preview.line, borderRadius: THEMES[id].radius.control }]}>
                  <View style={[styles.swatchDot, { backgroundColor: preview.accent, borderRadius: THEMES[id].radius.pill }]} />
                  <View style={[styles.swatchBar, { backgroundColor: preview.fg, borderRadius: THEMES[id].radius.pill }]} />
                </View>
                <View style={styles.grow}>
                  <T weight="600">{t(`settings.themeName.${id}`)}</T>
                  <T size="sm" color="muted">
                    {t(`settings.themeDescription.${id}`)}
                  </T>
                </View>
                {selected && <Check size={20} color={c.fg} />}
              </Pressable>
            )
          })}
        </View>
        {theme === 'glass' && (
          <T size="sm" color="muted">
            {t('m.settings.themeNoteGlass')}
          </T>
        )}
        <Field label={t('settings.colorMode')}>
          <Segmented<ColorMode>
            label={t('settings.colorMode')}
            options={[
              { value: 'light', label: t('settings.themeLight') },
              { value: 'dark', label: t('settings.themeDark') },
              { value: 'system', label: t('settings.themeSystem') },
            ]}
            value={mode}
            onChange={setMode}
          />
        </Field>
        <Field label={t('language.label')}>
          <Segmented<Language>
            label={t('language.label')}
            options={(Object.keys(LANGUAGES) as Language[]).map((value) => ({ value, label: LANGUAGES[value] }))}
            value={currentLanguage()}
            onChange={setLanguage}
          />
        </Field>
      </Card>

      <Card>
        <CardTitle>{t('settings.openingBalanceTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('settings.openingBalanceDescription')}
        </T>
        <QueryView query={settings} loading={<Skeleton height={44} />}>
          {/* Keyed by the saved value, so a restore or another save resets what is typed. */}
          {(data) =>
            // With accounts, each one says what it opened with.
            accounts.data && accounts.data.length > 0 ? (
              <>
                <T size="sm">{t('settings.openingBalanceOnAccounts')}</T>
                <Button onPress={() => router.push('/accounts')}>{t('settings.openingBalanceAccountsLink')}</Button>
              </>
            ) : (
              <OpeningBalanceForm key={data.openingBalance} saved={data.openingBalance} />
            )
          }
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{t('settings.thresholdsTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('settings.thresholdsDescription')}
        </T>
        <QueryView query={settings} loading={<Skeleton height={44} />}>
          {(data) => (
            <View style={styles.chips}>
              {THRESHOLD_CHOICES.map((threshold) => (
                <Chip
                  key={threshold}
                  role="checkbox"
                  label={`${threshold}%`}
                  selected={data.budgetThresholds.includes(threshold)}
                  onPress={() => toggleThreshold(data.budgetThresholds, threshold)}
                />
              ))}
            </View>
          )}
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{t('settings.paymentMethods')}</CardTitle>
        <QueryView query={methods} loading={<ListSkeleton rows={2} height={24} />}>
          {(data) => (
            <View style={styles.chips}>
              {data.map((method) => (
                <View key={method.id} style={[styles.method, { backgroundColor: c.surface2, borderRadius: r.control }]}>
                  <T size="sm">
                    {method.icon} {method.name}
                  </T>
                </View>
              ))}
            </View>
          )}
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{t('m.qr.settingsTitle')}</CardTitle>
        <QueryView query={accounts} loading={<ListSkeleton rows={2} height={24} />}>
          {(data) => <QrPaymentDefaults accounts={data} />}
        </QueryView>
      </Card>

      <Card>
        <CardTitle>{t('settings.dataTitle')}</CardTitle>
        {settings.data && (
          <T size="sm" color="muted">
            {t('m.settings.dataDescription', { currency: settings.data.currency })}
          </T>
        )}
        <Button onPress={() => router.push('/data')}>{t('m.nav.data')}</Button>
      </Card>

      <Card>
        <CardTitle>{t('m.settings.aboutTitle')}</CardTitle>
        <T size="sm" color="muted">
          {Constants.expoConfig?.name} · {t('m.settings.version', { version: Constants.expoConfig?.version ?? '?' })}
        </T>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  themes: { gap: 8 },
  theme: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderWidth: 1 },
  swatch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1 },
  swatchDot: { width: 16, height: 16 },
  swatchBar: { width: 24, height: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  method: { paddingHorizontal: 12, paddingVertical: 8 },
})
