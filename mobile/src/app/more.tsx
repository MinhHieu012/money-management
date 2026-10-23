import type { Href } from 'expo-router'
import { router } from 'expo-router'
import type { LucideIcon } from 'lucide-react-native'
import { BellRing, ChevronRight, Database, Landmark, ScanQrCode, Settings, Tags } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { Card, Screen, T } from '../components/ui'
import { BANK_NOTIFICATIONS_SUPPORTED } from '../lib/bankNotifications'
import { useTheme } from '../lib/theme'

interface Item {
  href: Href
  label: string
  description: string
  Icon: LucideIcon
}

function Section({ title, items }: { title: string; items: Item[] }) {
  const { c } = useTheme()
  return (
    <View style={styles.section}>
      <T size="sm" weight="600" color="muted" accessibilityRole="header">
        {title}
      </T>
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
    </View>
  )
}

/** The tools and settings that are not opened daily; accounts, goals and funds have their own tab. */
export default function MoreScreen() {
  const { t } = useTranslation()
  const record: Item[] = [
    { href: '/pay-qr', label: t('m.qr.title'), description: t('m.qr.description'), Icon: ScanQrCode },
    // Android only: the notifications are collected by a native service that exists nowhere else.
    ...(BANK_NOTIFICATIONS_SUPPORTED
      ? [{ href: '/bank-notifications' as const, label: t('m.bank.title'), description: t('m.bank.description'), Icon: Landmark }]
      : []),
    { href: '/reminders', label: t('nav.reminders'), description: t('reminders.description'), Icon: BellRing },
  ]
  const setup: Item[] = [
    { href: '/categories', label: t('nav.categories'), description: t('categories.description'), Icon: Tags },
    { href: '/data', label: t('m.nav.data'), description: t('data.backupDescription'), Icon: Database },
    { href: '/settings', label: t('nav.settings'), description: t('settings.appearance'), Icon: Settings },
  ]
  return (
    <Screen>
      <Section title={t('m.more.record')} items={record} />
      <Section title={t('m.more.setup')} items={setup} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  section: { gap: 8 },
  card: { paddingVertical: 4, gap: 0 },
  item: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
})
