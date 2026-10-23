import { useRouter } from 'expo-router'
import { useFundNavFetch, useFundReports, useFunds } from '../api/hooks'
import { FundList } from '../components/Funds'
import { Screen } from '../components/ui'

/** The funds. Opening it and pulling to refresh fetch the latest NAVs, and pulling also checks the portfolio reports. */
export default function FundsScreen() {
  const router = useRouter()
  const funds = useFunds()
  const navFetch = useFundNavFetch()
  const reports = useFundReports(funds.data?.funds.some((fund) => fund.units > 0) ?? false)
  return (
    <Screen refresh={[funds, navFetch, { refetch: reports.refresh, isRefetching: reports.query.isRefetching }]}>
      <FundList onOpen={(fund) => router.push({ pathname: '/fund', params: { fundId: fund.id } })} />
    </Screen>
  )
}
