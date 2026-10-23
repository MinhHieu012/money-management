import type { Href } from 'expo-router'
import { router } from 'expo-router'
import type { LucideIcon } from 'lucide-react-native'
import { BellRing, Database, Landmark, PiggyBank, ScanQrCode, Settings, Tags, Target, TrendingUp, Wallet } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { useBankInboxCount, useNotifications } from '../api/hooks'
import { Screen, T } from '../components/ui'
import { BANK_NOTIFICATIONS_SUPPORTED } from '../lib/bankNotifications'
import { useTheme } from '../lib/theme'

interface Item {
  href: Href
  label: string
  description: string
  Icon: LucideIcon
  /** Something waiting there, such as notifications to review, said in full for screen readers */
  badge?: { count: number; label: string }
}

/** A group of tiles, two to a row, each with its icon, its name and what waits there. */
function Section({ title, items }: { title: string; items: Item[] }) {
  const { c, r } = useTheme()
  return (
    <View style={styles.section}>
      <T size="sm" weight="600" color="muted" accessibilityRole="header">
        {title}
      </T>
      <View style={styles.grid}>
        {items.map(({ href, label, description, Icon, badge }) => (
          <Pressable
            key={label}
            accessibilityRole="link"
            accessibilityLabel={badge && badge.count > 0 ? `${label}, ${badge.label}` : label}
            accessibilityHint={description}
            onPress={() => router.push(href)}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: c.surface, borderColor: c.cardLine, borderRadius: r.card, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <View style={styles.tileTop}>
              <Icon size={24} color={c.fg} />
              {badge && badge.count > 0 && (
                <View style={[styles.badge, { backgroundColor: c.expense, borderRadius: r.pill }]}>
                  <T size="xs" weight="700" style={{ color: c.onExpense }}>
                    {badge.count > 99 ? '99+' : String(badge.count)}
                  </T>
                </View>
              )}
            </View>
            <T weight="600" numberOfLines={2}>
              {label}
            </T>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

/** Every tool and setting as tiles in three groups; the tiles say what waits for the person. */
export default function MoreScreen() {
  const { t } = useTranslation()
  const notifications = useNotifications()
  const inbox = useBankInboxCount()
  const due = notifications.data?.filter((n) => n.type === 'RECURRING_PAYMENT').length ?? 0
  const waiting = inbox.data ?? 0
  const record: Item[] = [
    { href: '/pay-qr', label: t('m.qr.title'), description: t('m.qr.description'), Icon: ScanQrCode },
    // Android only: the notifications are collected by a native service that exists nowhere else.
    ...(BANK_NOTIFICATIONS_SUPPORTED
      ? [
          {
            href: '/bank-notifications' as const,
            label: t('m.bank.title'),
            description: t('m.bank.description'),
            Icon: Landmark,
            badge: { count: waiting, label: t('m.more.badgeBank', { count: waiting }) },
          },
        ]
      : []),
    {
      href: '/reminders',
      label: t('nav.reminders'),
      description: t('reminders.description'),
      Icon: BellRing,
      badge: { count: due, label: t('m.more.badgeReminders', { count: due }) },
    },
  ]
  const assets: Item[] = [
    { href: '/accounts', label: t('accounts.title'), description: t('accounts.description'), Icon: Wallet },
    { href: '/goals', label: t('goals.title'), description: t('goals.title'), Icon: Target },
    { href: '/funds', label: t('m.funds.title'), description: t('m.funds.description'), Icon: TrendingUp },
    { href: '/budgets', label: t('nav.budgets'), description: t('nav.budgets'), Icon: PiggyBank },
  ]
  const setup: Item[] = [
    { href: '/categories', label: t('nav.categories'), description: t('categories.description'), Icon: Tags },
    { href: '/data', label: t('m.nav.data'), description: t('data.backupDescription'), Icon: Database },
    { href: '/settings', label: t('nav.settings'), description: t('settings.appearance'), Icon: Settings },
  ]
  return (
    <Screen refresh={[notifications, inbox]}>
      <Section title={t('m.more.record')} items={record} />
      <Section title={t('m.more.assets')} items={assets} />
      <Section title={t('m.more.setup')} items={setup} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Two to a row; the third of an odd group keeps the same width.
  tile: { flexBasis: '48%', flexGrow: 0, minHeight: 88, padding: 14, gap: 10, borderWidth: 1, justifyContent: 'space-between' },
  tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
})
