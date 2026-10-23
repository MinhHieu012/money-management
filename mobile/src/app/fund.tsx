import { useLocalSearchParams, useRouter } from 'expo-router'
import { useFund } from '../api/hooks'
import { FundDetail } from '../components/Funds'
import { Screen } from '../components/ui'

/**
 * One fund, opened from the list with its `fundId`. The monthly buy notification adds `amount`,
 * `accountId` and `dismissKey`, which open the buy form filled in.
 */
export default function FundScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ fundId: string; amount?: string; accountId?: string; dismissKey?: string }>()
  const fundId = Number(params.fundId)
  const fund = useFund(fundId)
  const buy = params.dismissKey
    ? { amount: params.amount ? Number(params.amount) : undefined, accountId: params.accountId ? Number(params.accountId) : undefined, dismissKey: params.dismissKey }
    : undefined
  return (
    <Screen refresh={[fund]}>
      <FundDetail fundId={fundId} buy={buy} onGone={() => (router.canGoBack() ? router.back() : router.replace('/funds'))} />
    </Screen>
  )
}
