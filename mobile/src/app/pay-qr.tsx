import { Stack, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { PayQr } from '../components/PayQr'

export default function PayQrScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  return (
    <>
      <Stack.Screen options={{ title: t('m.qr.title') }} />
      <PayQr onSaved={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </>
  )
}
