import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { useAccounts, useBalance, useFunds, useGoals } from '../../api/hooks'
import { balanceText } from '../../components/Accounts'
import { GoalProgress } from '../../components/Goals'
import { Card, CardTitle, EmptyState, LinkText, ListSkeleton, QueryView, Screen, Skeleton, T } from '../../components/ui'
import { formatMoney, formatPercent, formatSignedBalance } from '../../lib/money'

/** The total, then where it is: the money in each account, the goals it is kept for, the funds it is invested in. */
function NetWorth() {
  const { t } = useTranslation()
  const balance = useBalance()
  const funds = useFunds()
  return (
    <QueryView query={balance} loading={<Skeleton height={112} />}>
      {({ balance: cash }) => {
        // With funds, the total counts their unrealized gain; the two lines under it say so.
        const totals = funds.data && funds.data.funds.length > 0 ? funds.data.totals : null
        const total = totals?.totalAssets ?? cash
        return (
          <Card style={styles.hero}>
            <T size="sm" color="muted">
              {t('m.funds.totalAssets')}
            </T>
            <T tabular weight="700" size="3xl" adjustsFontSizeToFit numberOfLines={1}>
              {balanceText(total)}
            </T>
            {totals && (
              <>
                <T size="sm" color="muted" tabular>
                  {t('m.assets.cashLine', { amount: balanceText(cash) })}
                </T>
                <T size="sm" color={totals.unrealized < 0 ? 'expense' : 'income'} tabular>
                  {t('m.funds.unrealizedLine', { amount: formatSignedBalance(totals.unrealized) })}
                </T>
              </>
            )}
          </Card>
        )
      }}
    </QueryView>
  )
}

function AccountsCard() {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const open = () => router.push('/accounts')
  return (
    <Card>
      <CardTitle action={<LinkText onPress={open}>{t('dashboard.accountsLink')}</LinkText>}>{t('accounts.title')}</CardTitle>
      <QueryView query={accounts} loading={<ListSkeleton rows={3} height={40} />}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title={t('m.assets.accountsEmpty')} action={<LinkText onPress={open}>{t('accounts.add')}</LinkText>} />
          ) : (
            <View>
              {list.map((account) => (
                <Pressable
                  key={account.id}
                  accessibilityRole="link"
                  accessibilityLabel={`${account.name}, ${t(`accounts.type.${account.type}`)}: ${balanceText(account.balance)}`}
                  onPress={open}
                  style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={styles.grow}>
                    <T numberOfLines={1}>{account.name}</T>
                    <T size="sm" color="muted">
                      {t(`accounts.type.${account.type}`)}
                    </T>
                  </View>
                  <T tabular weight="600">
                    {balanceText(account.balance)}
                  </T>
                </Pressable>
              ))}
            </View>
          )
        }
      </QueryView>
    </Card>
  )
}

function GoalsCard() {
  const { t } = useTranslation()
  const goals = useGoals()
  return (
    <Card>
      <CardTitle action={<LinkText onPress={() => router.push('/goals')}>{t('dashboard.viewGoal')}</LinkText>}>{t('goals.title')}</CardTitle>
      <QueryView query={goals} loading={<ListSkeleton rows={2} />}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState title={t('goals.emptyTitle')} action={<LinkText onPress={() => router.push('/goals')}>{t('goals.add')}</LinkText>} />
          ) : (
            <View style={styles.goals}>
              {data.slice(0, 3).map((goal) => (
                <Pressable
                  key={goal.id}
                  accessibilityRole="link"
                  onPress={() => router.push({ pathname: '/goal', params: { id: goal.id } })}
                  style={({ pressed }) => [styles.goal, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <T weight="600" numberOfLines={1}>
                    {goal.name}
                  </T>
                  <GoalProgress goal={goal} />
                </Pressable>
              ))}
            </View>
          )
        }
      </QueryView>
    </Card>
  )
}

function FundsCard() {
  const { t } = useTranslation()
  const funds = useFunds()
  const open = () => router.push('/funds')
  return (
    <Card>
      <CardTitle action={<LinkText onPress={open}>{t('m.assets.fundsLink')}</LinkText>}>{t('m.funds.title')}</CardTitle>
      <QueryView query={funds} loading={<ListSkeleton rows={2} height={40} />}>
        {({ funds: list, totals }) =>
          list.length === 0 ? (
            <EmptyState title={t('m.funds.emptyTitle')} action={<LinkText onPress={open}>{t('m.funds.add')}</LinkText>} />
          ) : (
            <View>
              {list.map((fund) => (
                <Pressable
                  key={fund.id}
                  accessibilityRole="link"
                  onPress={() => router.push({ pathname: '/fund', params: { fundId: fund.id } })}
                  style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={styles.grow}>
                    <T weight="600">{fund.code}</T>
                    <T size="sm" color="muted" numberOfLines={1}>
                      {fund.name}
                    </T>
                  </View>
                  <View style={styles.end}>
                    <T tabular weight="600">
                      {formatMoney(fund.value)}
                    </T>
                    <T size="sm" tabular color={fund.unrealized < 0 ? 'expense' : 'income'}>
                      {formatSignedBalance(fund.unrealized)} ({formatPercent(fund.percent, 2)})
                    </T>
                  </View>
                </Pressable>
              ))}
              <T size="sm" color="muted" tabular>
                {t('m.assets.fundsTotal', { value: formatMoney(totals.value), capital: formatMoney(totals.capital) })}
              </T>
            </View>
          )
        }
      </QueryView>
    </Card>
  )
}

export default function AssetsScreen() {
  const balance = useBalance()
  const accounts = useAccounts()
  const goals = useGoals()
  const funds = useFunds()
  return (
    <Screen refresh={[balance, accounts, goals, funds]}>
      <NetWorth />
      <AccountsCard />
      <GoalsCard />
      <FundsCard />
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  end: { alignItems: 'flex-end' },
  hero: { gap: 4 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  goals: { gap: 16 },
  goal: { gap: 6 },
})
