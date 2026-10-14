import { Stack, useNavigation, useRouter } from 'expo-router'
import { X } from '@/components/icons'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBackHandler, useConfirm } from '../components/overlay'
import { PayQr } from '../components/PayQr'
import { IconButton } from '../components/ui'
import { useTheme } from '../lib/theme'

export default function PayQrScreen() {
  const { t } = useTranslation()
  const { c } = useTheme()
  const router = useRouter()
  const navigation = useNavigation()
  const confirm = useConfirm()
  // Money was sent but the expense is not saved: leaving would lose the only record of it.
  const [unsaved, setUnsaved] = useState(false)

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))
  const close = async () => {
    if (unsaved) {
      const discard = await confirm({
        title: t('m.qr.unsavedTitle'),
        message: t('m.qr.unsavedMessage'),
        confirmLabel: t('m.form.discard'),
        cancelLabel: t('m.form.keepEditing'),
        danger: true,
      })
      if (!discard) return
    }
    leave()
  }
  useBackHandler(unsaved, () => void close())
  useEffect(() => navigation.setOptions({ gestureEnabled: !unsaved }), [navigation, unsaved])

  return (
    <>
      <Stack.Screen
        options={{
          title: t('m.qr.title'),
          headerBackVisible: !unsaved,
          headerLeft: unsaved
            ? () => (
                <IconButton label={t('common.close')} onPress={() => void close()}>
                  <X size={22} color={c.fg} />
                </IconButton>
              )
            : undefined,
        }}
      />
      <PayQr onUnsavedPayment={setUnsaved} onSaved={leave} />
    </>
  )
}
