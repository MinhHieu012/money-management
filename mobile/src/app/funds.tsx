import { useRouter } from 'expo-router'
import { useFundNavFetch, useFunds } from '../api/hooks'
import { FundList } from '../components/Funds'
import { Screen } from '../components/ui'

/** The funds. Opening it and pulling to refresh fetch the latest NAVs. */
export default function FundsScreen() {
  const router = useRouter()
  const funds = useFunds()
  const navFetch = useFundNavFetch()
  return (
    <Screen refresh={[funds, navFetch]}>
      <FundList onOpen={(fund) => router.push({ pathname: '/fund', params: { fundId: fund.id } })} />
    </Screen>
  )
}
