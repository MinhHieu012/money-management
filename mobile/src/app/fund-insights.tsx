import { useLocalSearchParams } from 'expo-router'
import { useFund, useFundInsightSources } from '../api/hooks'
import { FundInsights } from '../components/FundInsights'
import { ListSkeleton, QueryView, Screen, T } from '../components/ui'

/** A fund's insights, opened from its detail with its `fundId`. Pulling down checks the three sources again. */
export default function FundInsightsScreen() {
  const fundId = Number(useLocalSearchParams<{ fundId: string }>().fundId)
  const fund = useFund(fundId)
  const sources = useFundInsightSources(fund.data?.code)
  const refresh = { refetch: sources.refresh, isRefetching: sources.navs.isRefetching || sources.indexes.isRefetching || sources.reports.isRefetching }
  return (
    <Screen refresh={[fund, refresh]}>
      <QueryView query={fund} loading={<ListSkeleton rows={3} height={160} />}>
        {(data) => (
          <>
            <T size="xl" weight="700" accessibilityRole="header">
              {data.code}
            </T>
            <FundInsights fundId={fundId} code={data.code} sources={sources} />
          </>
        )}
      </QueryView>
    </Screen>
  )
}
