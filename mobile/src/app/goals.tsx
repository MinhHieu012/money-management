import { useRouter } from 'expo-router'
import { useGoals } from '../api/hooks'
import { GoalList } from '../components/Goals'
import { Screen } from '../components/ui'

export default function GoalsScreen() {
  const router = useRouter()
  const goals = useGoals()
  return (
    <Screen refresh={[goals]}>
      <GoalList onOpen={(goal) => router.push({ pathname: '/goal', params: { id: goal.id } })} />
    </Screen>
  )
}
