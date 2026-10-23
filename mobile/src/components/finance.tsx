import { CircleCheck, OctagonAlert, TriangleAlert } from '@/components/icons'
import { useTranslation } from 'react-i18next'
import { router } from 'expo-router'
import type { StyleProp, ViewStyle } from 'react-native'
import { Pressable, StyleSheet, View } from 'react-native'
import type { AppNotification, Budget, CategoryStatItem, CategoryStats, Transaction } from '../api/types'
import { formatDate } from '../lib/date'
import { categoryText } from '../lib/categoryIcons'
import { formatMoney, formatNumber, formatPercent, formatSigned } from '../lib/money'
import { useTheme } from '../lib/theme'
import { Button, CategoryIcon, ProgressBar, SignedAmount, T } from './ui'

// Rows that several screens share. They take plain data and hold no fetching.

interface TransactionRowProps {
  transaction: Transaction
  onPress?: () => void
  /** Show the date in the row, for lists that are not grouped by day */
  showDate?: boolean
}

export function TransactionRow({ transaction, onPress, showDate }: TransactionRowProps) {
  const { t } = useTranslation()
  const { category, paymentMethod, account, note, time, date, type, amount } = transaction
  const title = note ?? category.name
  // Without a note the category is already the title; it is not repeated under it.
  const details = [showDate ? formatDate(date) : null, time, note ? category.name : null, paymentMethod.name, account?.name].filter(Boolean).join(' · ')
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${t('transactions.viewItem', { title })}, ${formatSigned(type, amount)}, ${details}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <CategoryIcon icon={category.icon} color={category.color} />
      <View style={styles.grow}>
        <T weight="500" numberOfLines={1}>
          {title}
        </T>
        <T size="sm" color="muted" numberOfLines={1}>
          {details}
        </T>
      </View>
      <SignedAmount type={type} amount={amount} />
    </Pressable>
  )
}

const STATUS = {
  ok: { Icon: CircleCheck, color: 'income' },
  warning: { Icon: TriangleAlert, color: 'warning' },
  exceeded: { Icon: OctagonAlert, color: 'expense' },
} as const

/** A budget with its progress bar and a status that is spelled out, not just coloured. Every figure is the API's. */
export function BudgetRow({ budget, onPress }: { budget: Budget; onPress?: () => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const name = budget.category?.name ?? t('budgets.overallName')
  const statusText =
    budget.status === 'exceeded'
      ? t('budgets.statusExceeded', { amount: formatMoney(-budget.remaining) })
      : budget.status === 'warning'
        ? t('budgets.statusWarning', { percent: formatPercent(budget.percent), amount: formatMoney(budget.remaining) })
        : t('budgets.statusOk', { amount: formatMoney(budget.remaining) })
  const { Icon, color } = STATUS[budget.status]
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={onPress ? t('budgets.editItem', { name }) : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.budget, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.rowPlain}>
        <CategoryIcon icon={budget.category?.icon ?? '🧮'} color={budget.category?.color ?? '#64748B'} />
        <View style={styles.grow}>
          <T weight="500" numberOfLines={1}>
            {name}
          </T>
          <T size="sm" color="muted" tabular>
            {formatNumber(budget.spent)} / {formatMoney(budget.amount)}
          </T>
        </View>
        <T size="sm" weight="700" color={color} tabular>
          {formatPercent(budget.percent)}
        </T>
      </View>
      <ProgressBar percent={budget.percent} status={budget.status} label={t('budgets.progressLabel', { name })} marker={budget.pace?.expectedPercent} />
      <View style={styles.status}>
        <Icon size={16} color={c[color]} />
        <T size="sm" weight="500" color={color} style={styles.grow}>
          {statusText}
        </T>
      </View>
      {budget.pace && budget.remaining > 0 && (
        <T
          size="sm"
          color="muted"
          accessibilityLabel={`${t('budgets.paceLine', { count: budget.pace.daysLeft, amount: formatMoney(budget.pace.dailyAllowance) })}. ${t('budgets.paceMarker', { percent: formatPercent(budget.pace.expectedPercent) })}`}
        >
          {t('budgets.paceLine', { count: budget.pace.daysLeft, amount: formatMoney(budget.pace.dailyAllowance) })}
        </T>
      )}
    </Pressable>
  )
}

/** What to do about a notification: open the budgets, or record the payment or a transaction. */
export function NotificationAction({ notification, style }: { notification: AppNotification; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation()
  const act = () => {
    if (notification.type === 'BUDGET_ALERT') return router.navigate('/budgets')
    if (notification.type === 'DAILY_REMINDER') return router.push('/transaction')
    // A fund buy opens the fund with its buy form filled in; saving it settles the reminder.
    if (notification.type === 'FUND_PURCHASE') {
      return router.push({
        pathname: '/fund',
        params: {
          fundId: notification.data.fundId ?? undefined,
          amount: notification.data.amount ?? undefined,
          accountId: notification.data.accountId ?? undefined,
          dismissKey: notification.key,
        },
      })
    }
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
  return (
    <Button style={style} onPress={act}>
      {notification.type === 'BUDGET_ALERT'
        ? t('notifications.viewBudgets')
        : notification.type === 'RECURRING_PAYMENT'
          ? t('notifications.recordPayment')
          : notification.type === 'FUND_PURCHASE'
            ? t('m.funds.recordBuy')
            : t('common.addTransaction')}
    </Button>
  )
}

/** The categories of a breakdown as text: colour dot, name, share and amount. */
/** `onPress` makes each row a button, such as one that opens the category's transactions. */
export function CategoryStatList({ stats, limit, onPress }: { stats: CategoryStats; limit?: number; onPress?: (item: CategoryStatItem) => void }) {
  const { r } = useTheme()
  return (
    <View style={styles.statList}>
      {stats.items.slice(0, limit).map((item) => (
        <Pressable
          key={item.category.id}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          onPress={() => onPress?.(item)}
          style={[styles.statRow, onPress && styles.statRowTap]}
        >
          <View style={[styles.dot, { backgroundColor: item.category.color, borderRadius: r.pill }]} />
          <T size="sm" numberOfLines={1} style={styles.grow}>
            {categoryText(item.category)}
          </T>
          <T size="sm" color="muted" tabular>
            {formatPercent(item.percent)}
          </T>
          <T size="sm" weight="500" tabular style={styles.statAmount}>
            {formatMoney(item.amount)}
          </T>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  rowPlain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  budget: { gap: 8, paddingVertical: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statList: { gap: 10 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statRowTap: { minHeight: 44 },
  dot: { width: 10, height: 10 },
  statAmount: { minWidth: 96, textAlign: 'right' },
})
