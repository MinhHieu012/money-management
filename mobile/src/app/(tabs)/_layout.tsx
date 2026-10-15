import { router } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { ArrowLeftRight, Bell, ChartColumn, Ellipsis, House, ScanQrCode, Wallet } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNotifications } from '../../api/hooks'
import { IconButton, T } from '../../components/ui'
import { useTheme } from '../../lib/theme'

/** The bell in every tab's header, with the number of items the API says are due. */
function NotificationBell() {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const count = useNotifications().data?.length ?? 0
  return (
    <IconButton
      label={count ? t('notifications.titleWithCount', { count }) : t('notifications.title')}
      onPress={() => router.push('/notifications')}
      style={styles.bell}
    >
      <Bell size={22} color={c.fg} />
      {count > 0 && (
        <View style={[styles.badge, { backgroundColor: c.expense, borderRadius: r.pill }]}>
          <T size="xs" weight="700" color="onExpense">
            {count}
          </T>
        </View>
      )}
    </IconButton>
  )
}

const bell = () => <NotificationBell />

/** The dashboard's header also opens the QR payment scanner. */
function ScanAndBell() {
  const { t } = useTranslation()
  const { c } = useTheme()
  return (
    <View style={styles.actions}>
      <IconButton label={t('m.qr.title')} onPress={() => router.push('/pay-qr')}>
        <ScanQrCode size={22} color={c.fg} />
      </IconButton>
      <NotificationBell />
    </View>
  )
}

const scanAndBell = () => <ScanAndBell />

export default function TabsLayout() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.fg,
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerRight: bell,
        tabBarActiveTintColor: c.fg,
        tabBarInactiveTintColor: c.muted,
        // Tall enough for the icon and a label at larger font sizes, above the home indicator.
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, height: 64 + insets.bottom, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('dashboard.title'),
          tabBarLabel: t('nav.dashboard'),
          headerRight: scanAndBell,
          tabBarIcon: ({ color, size }) => <House color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{ title: t('nav.transactions'), tabBarIcon: ({ color, size }) => <ArrowLeftRight color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="statistics"
        options={{ title: t('nav.statistics'), tabBarIcon: ({ color, size }) => <ChartColumn color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="budgets"
        options={{ title: t('nav.budgets'), tabBarIcon: ({ color, size }) => <Wallet color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: t('nav.more'), tabBarIcon: ({ color, size }) => <Ellipsis color={color} size={size} /> }}
      />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center' },
  bell: { marginRight: 8 },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
})
