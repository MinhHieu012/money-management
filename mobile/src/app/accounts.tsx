import { useLocalSearchParams } from 'expo-router'
import { useAccounts, useTransfers } from '../api/hooks'
import { AccountsView } from '../components/Accounts'
import { Screen } from '../components/ui'

export default function AccountsScreen() {
  const { transfer } = useLocalSearchParams<{ transfer?: string }>()
  const accounts = useAccounts()
  const transfers = useTransfers()
  return (
    <Screen refresh={[accounts, transfers]}>
      <AccountsView startTransfer={transfer === '1'} />
    </Screen>
  )
}
