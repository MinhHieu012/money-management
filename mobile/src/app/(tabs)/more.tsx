import type { Href } from 'expo-router'
import { router } from 'expo-router'
import type { LucideIcon } from 'lucide-react-native'
import { BellRing, ChevronRight, Database, Landmark, ScanQrCode, Settings, Tags, Target, TrendingUp, Wallet } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { Card, Screen, T } from '../../components/ui'
import { BANK_NOTIFICATIONS_SUPPORTED } from '../../lib/bankNotifications'
import { useTheme } from '../../lib/theme'

/** Everything that is not opened daily, one tap away instead of crowding the tab bar. */
export default function MoreScreen() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const items: { href: Href; label: string; description: string; Icon: LucideIcon }[] = [
    { href: '/pay-qr', label: t('m.qr.title'), description: t('m.qr.description'), Icon: ScanQrCode },
    { href: '/categories', label: t('nav.categories'), description: t('categories.description'), Icon: Tags },
    { href: '/accounts', label: t('accounts.title'), description: t('accounts.description'), Icon: Wallet },
    { href: '/goals', label: t('goals.title'), description: t('goals.description'), Icon: Target },
    { href: '/funds', label: t('m.funds.title'), description: t('m.funds.description'), Icon: TrendingUp },
    { href: '/reminders', label: t('nav.reminders'), description: t('reminders.description'), Icon: BellRing },
    // Android only: the notifications are collected by a native service that exists nowhere else.
    ...(BANK_NOTIFICATIONS_SUPPORTED
      ? [{ href: '/bank-notifications' as const, label: t('m.bank.title'), description: t('m.bank.description'), Icon: Landmark }]
      : []),
    { href: '/data', label: t('m.nav.data'), description: t('data.backupDescription'), Icon: Database },
    { href: '/settings', label: t('nav.settings'), description: t('settings.appearance'), Icon: Settings },
  ]
  return (
    <Screen>
      <Card style={styles.card}>
        {items.map(({ href, label, description, Icon }, index) => (
          <Pressable
            key={label}
            accessibilityRole="link"
            accessibilityLabel={label}
            accessibilityHint={description}
            onPress={() => router.push(href)}
            style={({ pressed }) => [styles.item, index > 0 && { borderTopWidth: 1, borderTopColor: c.line }, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Icon size={22} color={c.fg} />
            <View style={styles.grow}>
              <T weight="600">{label}</T>
              <T size="sm" color="muted" numberOfLines={2}>
                {description}
              </T>
            </View>
            <ChevronRight size={20} color={c.muted} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  card: { paddingVertical: 4, gap: 0 },
  item: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
})
