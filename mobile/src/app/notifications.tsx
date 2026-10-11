import { router } from 'expo-router'
import { X } from 'lucide-react-native'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { errorMessage } from '../api/client'
import { useDismissNotification, useNotifications } from '../api/hooks'
import type { AppNotification } from '../api/types'
import { useToast } from '../components/overlay'
import { Button, Card, EmptyState, IconButton, ListSkeleton, QueryView, Screen, T } from '../components/ui'
import { useTheme } from '../lib/theme'

const SEVERITY_COLOR = { info: 'muted', warning: 'warning', danger: 'expense' } as const

/** What the API says is due now: reminders to act on and budgets that crossed a threshold. */
export default function NotificationsScreen() {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const notifications = useNotifications()
  const dismiss = useDismissNotification()

  const act = (notification: AppNotification) => {
    if (notification.type === 'BUDGET_ALERT') return router.navigate('/budgets')
    if (notification.type === 'DAILY_REMINDER') return router.push('/transaction')
    // A recurring payment opens the form filled in; saving it settles the reminder for this month.
    router.push({
      pathname: '/transaction',
      params: {
        type: 'EXPENSE',
        amount: notification.data.amount ?? undefined,
        categoryId: notification.data.categoryId ?? undefined,
        note: notification.title,
        dismissKey: notification.key,
      },
    })
  }
  const actionLabel = (notification: AppNotification) =>
    notification.type === 'BUDGET_ALERT'
      ? t('notifications.viewBudgets')
      : notification.type === 'RECURRING_PAYMENT'
        ? t('notifications.recordPayment')
        : t('common.addTransaction')

  return (
    <Screen refresh={[notifications]}>
      <QueryView query={notifications} loading={<ListSkeleton rows={3} height={96} />}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState title={t('notifications.empty')} />
          ) : (
            data.map((notification) => (
              <Card key={notification.key} style={styles.card}>
                <View style={[styles.dot, { backgroundColor: c[SEVERITY_COLOR[notification.severity]], borderRadius: r.pill }]} />
                <View style={styles.body}>
                  <T weight="600" accessibilityLabel={`${t(`notifications.severity.${notification.severity}`)}: ${notification.title}`}>
                    {notification.title}
                  </T>
                  <T size="sm" color="muted">
                    {notification.message}
                  </T>
                  <Button style={styles.action} onPress={() => act(notification)}>
                    {actionLabel(notification)}
                  </Button>
                </View>
                <IconButton
                  label={t('notifications.dismiss', { title: notification.title })}
                  onPress={() => dismiss.mutate(notification.key, { onError: (error) => toast.error(errorMessage(error)) })}
                >
                  <X size={20} color={c.muted} />
                </IconButton>
              </Card>
            ))
          )
        }
      </QueryView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 4 },
  dot: { width: 10, height: 10, marginTop: 7 },
  body: { flex: 1, gap: 4 },
  action: { alignSelf: 'flex-start', marginTop: 8 },
})
