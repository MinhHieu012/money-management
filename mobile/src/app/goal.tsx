import { useLocalSearchParams, useRouter } from 'expo-router'
import { useGoal } from '../api/hooks'
import { GoalDetail } from '../components/Goals'
import { Screen } from '../components/ui'

/** One savings goal, opened from the list with its `id`. */
export default function GoalScreen() {
  const router = useRouter()
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const goal = useGoal(id)
  return (
    <Screen refresh={[goal]}>
      <GoalDetail goalId={id} onGone={() => (router.canGoBack() ? router.back() : router.replace('/goals'))} />
    </Screen>
  )
}
