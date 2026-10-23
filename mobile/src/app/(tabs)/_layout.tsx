import { router } from 'expo-router'
import type { BottomTabBarButtonProps } from 'expo-router/js-tabs'
import { Tabs } from 'expo-router/js-tabs'
import { ArrowLeftRight, Bell, ChartColumn, Ellipsis, House, PiggyBank, Plus, ScanQrCode } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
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

/** Every tab's header: the tools and settings, then the bell; the dashboard's also opens the QR scanner. */
function HeaderActions({ scan }: { scan?: boolean }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  return (
    <View style={styles.actions}>
      {scan && (
        <IconButton label={t('m.qr.title')} onPress={() => router.push('/pay-qr')}>
          <ScanQrCode size={22} color={c.fg} />
        </IconButton>
      )}
      <IconButton label={t('nav.more')} onPress={() => router.push('/more')}>
        <Ellipsis size={22} color={c.fg} />
      </IconButton>
      <NotificationBell />
    </View>
  )
}

const actions = () => <HeaderActions />
const scanAndActions = () => <HeaderActions scan />

/** The middle of the tab bar: a round add button that opens the form instead of switching tab. */
function AddButton({ style }: BottomTabBarButtonProps) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.addTransaction')}
      onPress={() => router.push('/transaction')}
      style={[style, styles.addTab]}
    >
      {({ pressed }) => (
        <View style={[styles.add, { backgroundColor: c.accent, borderColor: c.accentEdge, borderRadius: r.pill, opacity: pressed ? 0.85 : 1 }]}>
          <Plus size={28} color={c.accentFg} />
        </View>
      )}
    </Pressable>
  )
}

const addButton = (props: BottomTabBarButtonProps) => <AddButton {...props} />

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
        headerRight: actions,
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
          headerRight: scanAndActions,
          tabBarIcon: ({ color, size }) => <House color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{ title: t('nav.transactions'), tabBarIcon: ({ color, size }) => <ArrowLeftRight color={color} size={size} /> }}
      />
      <Tabs.Screen name="add" options={{ title: t('common.addTransaction'), tabBarButton: addButton }} />
      <Tabs.Screen
        name="statistics"
        options={{ title: t('nav.statistics'), tabBarIcon: ({ color, size }) => <ChartColumn color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="assets"
        options={{ title: t('m.nav.assets'), tabBarIcon: ({ color, size }) => <PiggyBank color={color} size={size} /> }}
      />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center' },
  bell: { marginRight: 8 },
  addTab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  add: { width: 52, height: 52, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
})
