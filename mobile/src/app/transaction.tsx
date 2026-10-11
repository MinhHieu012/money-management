import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { useDismissNotification, useTransaction } from '../api/hooks'
import type { TransactionType } from '../api/types'
import { useBackHandler, useConfirm } from '../components/overlay'
import { TransactionForm } from '../components/TransactionForm'
import { ErrorState, IconButton, ListSkeleton } from '../components/ui'
import { useTheme } from '../lib/theme'

/**
 * Add or edit a transaction. `id` edits; without it the other parameters prefill a new one
 * (a recurring payment passes its amount, category and title, and the notification to settle).
 */
export default function TransactionScreen() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const router = useRouter()
  const navigation = useNavigation()
  const confirm = useConfirm()
  const params = useLocalSearchParams<{
    id?: string
    type?: TransactionType
    amount?: string
    categoryId?: string
    note?: string
    dismissKey?: string
  }>()
  const id = params.id ? Number(params.id) : undefined
  const transaction = useTransaction(id)
  const dismiss = useDismissNotification()
  const [dirty, setDirty] = useState(false)

  // Opened from a link there is no screen to go back to, so the form closes onto the dashboard.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

  // Leaving with unsaved input asks first, whichever way the user leaves: the close button,
  // the Android back button or the iOS swipe (switched off while there is something to lose).
  const close = async () => {
    if (dirty) {
      const discard = await confirm({
        title: t('m.form.discardTitle'),
        message: t('m.form.discardMessage'),
        confirmLabel: t('m.form.discard'),
        cancelLabel: t('m.form.keepEditing'),
        danger: true,
      })
      if (!discard) return
    }
    leave()
  }
  useBackHandler(dirty, () => void close())
  useEffect(() => navigation.setOptions({ gestureEnabled: !dirty }), [navigation, dirty])

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: id ? t('transactions.editTitle') : t('transactions.addTitle'),
          headerBackVisible: false,
          headerLeft: () => (
            <IconButton label={t('common.close')} onPress={() => void close()}>
              <X size={22} color={c.fg} />
            </IconButton>
          ),
        }}
      />
      {id !== undefined && !transaction.data ? (
        transaction.isError ? (
          <ErrorState error={transaction.error} onRetry={() => void transaction.refetch()} />
        ) : (
          <View style={{ padding: 16 }}>
            <ListSkeleton rows={4} />
          </View>
        )
      ) : (
        <TransactionForm
          transaction={transaction.data}
          defaults={{
            type: params.type,
            amount: Number(params.amount) || undefined,
            categoryId: Number(params.categoryId) || undefined,
            note: params.note,
          }}
          onDirtyChange={setDirty}
          onSaved={() => {
            // Recording the payment is what settles the reminder for this month.
            if (params.dismissKey) dismiss.mutate(params.dismissKey)
            leave()
          }}
        />
      )}
    </View>
  )
}
