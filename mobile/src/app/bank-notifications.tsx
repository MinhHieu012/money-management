import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native'
import { BankDrafts } from '../components/BankDrafts'
import { DateField } from '../components/DateField'
import { Button, Card, CardTitle, Chip, Field, Screen, T } from '../components/ui'
import {
  accessEnabled,
  BANK_NOTIFICATIONS_SUPPORTED,
  BANKS,
  enabledApps,
  lastCapturedAt,
  openAccessSettings,
  setEnabledApps,
} from '../lib/bankNotifications'
import { formatDateTime, presetRange, today } from '../lib/date'

const DRAFTS = { queryKey: ['bank-notifications'] }

// From Android 15 (API 35) the system blanks the text of what it takes for a one-time code
// before a listener sees it, unless the listener's app holds this app-op. Only adb can grant it.
const HIDES_SENSITIVE = Platform.OS === 'android' && Number(Platform.Version) >= 35
const SENSITIVE_COMMAND = `adb shell appops set ${Constants.expoConfig?.android?.package} RECEIVE_SENSITIVE_NOTIFICATIONS allow`

/** What the system settings say now; read again whenever the app comes back to the front. */
function useAccess() {
  const read = () => ({ enabled: accessEnabled(), last: lastCapturedAt() })
  const [access, setAccess] = useState(read)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && setAccess(read()))
    return () => subscription.remove()
  }, [])
  return access
}

/**
 * Bank notifications on their way to becoming transactions: switch the collecting on, choose
 * the bank apps, then pick a range of days and go through what arrived.
 */
export default function BankNotificationsScreen() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const fetching = useIsFetching(DRAFTS) > 0
  const { enabled, last } = useAccess()
  const [apps, setApps] = useState(enabledApps)
  const [range, setRange] = useState(() => presetRange('7d'))

  const toggle = (app: string) => {
    const next = apps.includes(app) ? apps.filter((item) => item !== app) : [...apps, app]
    setEnabledApps(next)
    setApps(next)
  }

  if (!BANK_NOTIFICATIONS_SUPPORTED) {
    return (
      <Screen>
        <Card>
          <T size="sm" color="muted">
            {t('m.reminders.deviceUnsupported')}
          </T>
        </Card>
      </Screen>
    )
  }

  return (
    <Screen refresh={[{ refetch: () => queryClient.invalidateQueries(DRAFTS), isRefetching: fetching }]}>
      <Card>
        <CardTitle>{t('m.bank.accessTitle')}</CardTitle>
        {enabled ? (
          <>
            <T size="sm" weight="600" color="income">
              {t('m.bank.accessOn')}
            </T>
            <T size="sm" color="muted">
              {last ? t('m.bank.lastCaptured', { date: formatDateTime(last) }) : t('m.bank.neverCaptured')}
            </T>
          </>
        ) : (
          <>
            <T size="sm" color="muted">
              {t('m.bank.accessOff')}
            </T>
            <Button variant="primary" onPress={openAccessSettings}>
              {t('m.bank.openAccess')}
            </Button>
            <T size="sm" color="muted">
              {t('m.bank.accessRestricted')}
            </T>
            <Button onPress={() => void Linking.openSettings()}>{t('m.bank.openAppInfo')}</Button>
          </>
        )}
        <T size="sm" color="muted">
          {t('m.bank.onlyFromNow')}
        </T>
        {HIDES_SENSITIVE && (
          <>
            <T size="sm" color="muted">
              {t('m.bank.sensitiveNote')}
            </T>
            <T size="sm" selectable style={styles.command}>
              {SENSITIVE_COMMAND}
            </T>
            <T size="sm" color="muted">
              {t('m.bank.sensitiveAfter')}
            </T>
          </>
        )}
      </Card>

      <Card>
        <CardTitle>{t('m.bank.banksTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('m.bank.banksHint')}
        </T>
        <View style={styles.chips}>
          {BANKS.map((bank) => (
            <Chip key={bank.app} role="checkbox" label={bank.name} selected={apps.includes(bank.app)} onPress={() => toggle(bank.app)} />
          ))}
        </View>
      </Card>

      <Card>
        <CardTitle>{t('m.bank.rangeTitle')}</CardTitle>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field label={t('m.bank.from')}>
              <DateField
                mode="date"
                label={t('m.bank.from')}
                value={range.from}
                // The range stays in order whichever end moves.
                onChange={(from) => from && setRange((current) => ({ from, to: from > current.to ? from : current.to }))}
              />
            </Field>
          </View>
          <View style={styles.grow}>
            <Field label={t('m.bank.to')}>
              <DateField
                mode="date"
                label={t('m.bank.to')}
                value={range.to}
                onChange={(to) => setRange((current) => ({ from: (to ?? today()) < current.from ? (to ?? today()) : current.from, to: to ?? today() }))}
              />
            </Field>
          </View>
        </View>
      </Card>

      <BankDrafts range={range} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  command: { fontFamily: 'monospace' },
})
