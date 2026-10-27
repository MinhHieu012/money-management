import { Plus } from '@/components/icons'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { errorMessage } from '../api/client'
import {
  useAccounts,
  useAddFundTrade,
  useCreateFund,
  useCreateReminder,
  useDeleteFund,
  useDeleteFundTrade,
  useDeleteNav,
  useDeleteReminder,
  useDismissNotification,
  useFund,
  useFundNavFetch,
  useFunds,
  useReminders,
  useSaveNav,
  useUpdateFund,
  useUpdateFundTrade,
  useUpdateReminder,
} from '../api/hooks'
import type { Fund, FundDetail as FundDetailData, FundNav, FundTrade, FundTradeKind, Reminder } from '../api/types'
import { formatDate, today } from '../lib/date'
import { formatMoney, formatPercent, formatSignedBalance, formatUnits, parseDecimalInput } from '../lib/money'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { FundAllocationCard, FundHoldings } from './FundAllocation'
import { Sheet, useConfirm, useToast } from './overlay'
import { Button, Card, CardTitle, Chips, DecimalInput, EmptyState, ErrorText, Field, Input, ListSkeleton, MoneyInput, QueryView, T } from './ui'
import { NAV_DECIMALS, UNIT_DECIMALS } from '../../../core/src/lib/constants'

// Open-ended funds: the list with the portfolio totals, one fund with its trades, NAVs and buy
// reminder, and their forms. Every figure is the API's; this file formats and collects only.
// The screens in `app/` only place these and navigate.

/** The source chip of a buy from before the app (account ids start at 1). */
const OUTSIDE = 0

/** A buy opened from its monthly reminder: what to fill in, and the notification to settle once saved. */
export interface BuyPrefill {
  amount?: number
  accountId?: number
  dismissKey?: string
}

/** What a fund holds and is worth, every number written out. */
function FundSummary({ fund, manual }: { fund: Fund; manual?: boolean }) {
  const { t } = useTranslation()
  return (
    <View style={styles.summary}>
      <T size="sm" color="muted" tabular>
        {t('m.funds.holding', { units: formatUnits(fund.units), capital: formatMoney(fund.capital) })}
      </T>
      <T size="sm" color="muted" tabular>
        {fund.nav ? t('m.funds.navLine', { nav: formatMoney(fund.nav.nav), date: formatDate(fund.nav.date) }) : t('m.funds.noNav')}
      </T>
      {manual && (
        <T size="sm" weight="500" color="warning">
          {t('m.funds.manualNeeded')}
        </T>
      )}
      <View style={styles.row}>
        <T weight="700" tabular style={styles.grow}>
          {formatMoney(fund.value)}
        </T>
        <T size="sm" weight="600" color={fund.unrealized < 0 ? 'expense' : 'income'} tabular>
          {t('m.funds.gainLine', { amount: formatSignedBalance(fund.unrealized), percent: formatPercent(fund.percent, 2) })}
        </T>
      </View>
      {fund.realized !== 0 && (
        <T size="sm" color="muted" tabular>
          {t('m.funds.realizedLine', { amount: formatSignedBalance(fund.realized) })}
        </T>
      )}
    </View>
  )
}

/** Total assets and the unrealized gain, under the balance on the dashboard; nothing until there is a fund. */
export function FundAssets() {
  const { t } = useTranslation()
  const funds = useFunds()
  if (!funds.data || funds.data.funds.length === 0) return null
  const { totals } = funds.data
  return (
    <Card>
      <T size="sm" color="muted">
        {t('m.funds.totalAssets')}
      </T>
      <T tabular weight="700" size="2xl" adjustsFontSizeToFit numberOfLines={1}>
        {formatMoney(totals.totalAssets)}
      </T>
      <T size="sm" color={totals.unrealized < 0 ? 'expense' : 'income'} tabular>
        {t('m.funds.unrealizedLine', { amount: formatSignedBalance(totals.unrealized) })}
      </T>
    </Card>
  )
}

/** Adds a fund, or changes or deletes the one given. `onDeleted` runs as soon as a delete is confirmed. */
function FundForm({ fund, onDone, onDeleted }: { fund?: Fund; onDone: () => void; onDeleted?: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const create = useCreateFund()
  const update = useUpdateFund()
  const remove = useDeleteFund()
  const investments = (useAccounts().data ?? []).filter((account) => account.type === 'INVESTMENT')
  const [code, setCode] = useState(fund?.code ?? '')
  const [name, setName] = useState(fund?.name ?? '')
  const [picked, setPicked] = useState(fund?.account.id)
  const accountId = picked ?? investments[0]?.id
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const errors = {
    code: /^[A-Za-z0-9]{1,20}$/.test(code.trim()) ? undefined : t('m.funds.errorCode'),
    name: name.trim() === '' ? t('m.funds.errorName') : undefined,
    account: accountId === undefined ? t('m.funds.errorAccount') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (Object.values(errors).some(Boolean) || accountId === undefined) return
    const fields = { code: code.trim(), name: name.trim(), accountId }
    try {
      if (fund) await update.mutateAsync({ id: fund.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(fund ? t('m.funds.updated') : t('m.funds.created'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteFund = async () => {
    if (!fund) return
    const confirmed = await confirm({
      title: t('m.funds.deleteTitle'),
      message: t('m.funds.deleteMessage', { code: fund.code }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(fund.id)
      toast.success(t('m.funds.deleted'))
      onDone()
      onDeleted?.()
    } catch (error) {
      // Refused when it would leave an account below zero: the fund stays, and so does its screen.
      setFailure(errorMessage(error))
    }
  }

  return (
    <>
      <Field label={t('m.funds.formCode')} error={shown(errors.code)}>
        <Input
          accessibilityLabel={t('m.funds.formCode')}
          placeholder={t('m.funds.formCodePlaceholder')}
          autoCapitalize="characters"
          autoCorrect={false}
          value={code}
          onChangeText={setCode}
          maxLength={20}
        />
      </Field>
      <Field label={t('m.funds.formName')} error={shown(errors.name)}>
        <Input accessibilityLabel={t('m.funds.formName')} placeholder={t('m.funds.formNamePlaceholder')} value={name} onChangeText={setName} maxLength={50} />
      </Field>
      <Chips
        label={t('m.funds.formAccount')}
        options={investments.map((account) => ({ value: account.id, label: account.name }))}
        value={accountId}
        onChange={setPicked}
        error={shown(errors.account)}
      />
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {fund ? t('common.saveChanges') : t('m.funds.add')}
      </Button>
      {fund && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteFund()}>
          {t('m.funds.deleteFund')}
        </Button>
      )}
    </>
  )
}

interface TradeFormProps {
  fund: FundDetailData
  kind: FundTradeKind
  trade?: FundTrade
  prefill?: BuyPrefill
  onDone: () => void
}

/** Records a buy or a sell once its order matched, or changes or deletes the trade given. */
function TradeForm({ fund, kind, trade, prefill, onDone }: TradeFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const add = useAddFundTrade()
  const update = useUpdateFundTrade()
  const remove = useDeleteFundTrade()
  const dismiss = useDismissNotification()
  const accounts = useAccounts().data ?? []
  const buy = kind === 'BUY'
  const own = fund.account
  const others = accounts.filter((account) => account.id !== own.id)
  const ownAccount = accounts.find((account) => account.id === own.id)

  // A buy is paid from another account, from the money already in the fund's account, or from
  // before the app; a sell's money goes to any account, the fund's own included.
  const options = [
    ...(buy ? others : accounts).map((account) => ({
      value: account.id,
      label: buy || account.id !== own.id ? `${account.name} (${formatMoney(account.balance)})` : account.name,
    })),
    ...(buy
      ? [
          { value: own.id, label: t('m.funds.sourceSelf', { name: own.name }) },
          { value: OUTSIDE, label: t('m.funds.sourceOutside') },
        ]
      : []),
  ]
  const fallback = (others.find((account) => account.isDefault) ?? others[0] ?? ownAccount)?.id
  const initial = trade ? (trade.account?.id ?? OUTSIDE) : (prefill?.accountId ?? fallback)
  const [picked, setPicked] = useState(initial)
  const source = options.some((option) => option.value === picked) ? picked : fallback

  const [date, setDate] = useState<string | null>(trade?.date ?? today())
  const [amount, setAmount] = useState(trade?.amount ?? prefill?.amount)
  const [unitsText, setUnitsText] = useState(trade ? String(trade.units) : '')
  const [fee, setFee] = useState(trade?.fee)
  const [note, setNote] = useState(trade?.note ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()
  const units = parseDecimalInput(unitsText, UNIT_DECIMALS)

  const errors = {
    date: !date ? t('m.funds.errorDate') : undefined,
    amount: amount === undefined || (buy && amount === 0) ? t('validation.amountRequired') : undefined,
    units: !units ? t('m.funds.errorUnits') : undefined,
    source: source === undefined ? t('m.funds.errorAccountPick') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (!date || amount === undefined || !units || source === undefined || errors.amount) return
    const fields = { date, amount, units, fee: fee ?? 0, accountId: source === OUTSIDE ? null : source, note: note.trim() || null }
    try {
      if (trade) await update.mutateAsync({ fundId: fund.id, id: trade.id, ...fields })
      else await add.mutateAsync({ fundId: fund.id, kind, ...fields })
      // Opened from the monthly reminder: the buy is recorded, so the reminder is done for this month.
      if (prefill?.dismissKey) dismiss.mutate(prefill.dismissKey)
      toast.success(t('m.funds.tradeSaved'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteTrade = async () => {
    if (!trade) return
    const confirmed = await confirm({
      title: t('m.funds.tradeDeleteTitle'),
      message: t('m.funds.tradeDeleteMessage', { units: formatUnits(trade.units), date: formatDate(trade.date) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync({ fundId: fund.id, id: trade.id })
      toast.success(t('m.funds.tradeDeleted'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const amountLabel = buy ? t('m.funds.amountPaid') : t('m.funds.amountReceived')
  const unitsLabel = buy ? t('m.funds.unitsBought') : t('m.funds.unitsSold')
  const sourceLabel = buy ? t('m.funds.source') : t('m.funds.receiving')
  return (
    <>
      <Field label={t('m.funds.tradeDate')} error={shown(errors.date)}>
        <DateField mode="date" label={t('m.funds.tradeDate')} value={date} onChange={setDate} />
      </Field>
      <Field label={amountLabel} error={shown(errors.amount)}>
        <MoneyInput accessibilityLabel={amountLabel} value={amount} onChange={setAmount} />
      </Field>
      <Field label={unitsLabel} error={shown(errors.units)}>
        <DecimalInput accessibilityLabel={unitsLabel} value={unitsText} onChangeText={setUnitsText} />
      </Field>
      <Field label={t('m.funds.fee')}>
        <MoneyInput accessibilityLabel={t('m.funds.fee')} value={fee} onChange={setFee} />
      </Field>
      <Chips label={sourceLabel} options={options} value={source} onChange={setPicked} error={shown(errors.source)} />
      {source === OUTSIDE && (
        <T size="sm" color="muted">
          {t('m.funds.sourceOutsideHint', { name: own.name })}
        </T>
      )}
      <Field label={t('m.funds.note')}>
        <Input accessibilityLabel={t('m.funds.note')} placeholder={t('m.funds.notePlaceholder')} value={note} onChangeText={setNote} maxLength={255} />
      </Field>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={add.isPending || update.isPending} onPress={() => void save()}>
        {trade ? t('common.saveChanges') : buy ? t('m.funds.saveBuy') : t('m.funds.saveSell')}
      </Button>
      {trade && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteTrade()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

/** A NAV entered by hand, for any day; it is never replaced by a fetched one. */
function NavForm({ fundId, onDone }: { fundId: number; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveNav()
  const [date, setDate] = useState<string | null>(today())
  const [text, setText] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()
  const nav = parseDecimalInput(text, NAV_DECIMALS)
  const errors = { date: !date ? t('m.funds.errorDate') : undefined, nav: !nav ? t('m.funds.errorNav') : undefined }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const submit = async () => {
    setSubmitted(true)
    if (!date || !nav) return
    try {
      await save.mutateAsync({ fundId, date, nav, source: 'MANUAL' })
      toast.success(t('m.funds.navSaved'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  return (
    <>
      <Field label={t('m.funds.navDate')} error={shown(errors.date)}>
        <DateField mode="date" label={t('m.funds.navDate')} value={date} onChange={setDate} />
      </Field>
      <Field label={t('m.funds.navValue')} error={shown(errors.nav)}>
        <DecimalInput accessibilityLabel={t('m.funds.navValue')} value={text} onChangeText={setText} />
      </Field>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={save.isPending} onPress={() => void submit()}>
        {t('m.funds.navSave')}
      </Button>
    </>
  )
}

/** The fund's monthly buy reminder: day, amount and the account it is paid from. */
function FundReminderForm({ fund, reminder, onDone }: { fund: Fund; reminder?: Reminder; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const create = useCreateReminder()
  const update = useUpdateReminder()
  const remove = useDeleteReminder()
  const accounts = useAccounts().data ?? []
  const [day, setDay] = useState(reminder?.dayOfMonth ? String(reminder.dayOfMonth) : '')
  const [amount, setAmount] = useState(reminder?.amount ?? undefined)
  const [picked, setPicked] = useState(reminder?.accountId ?? undefined)
  const accountId = picked ?? (accounts.find((account) => account.isDefault && account.id !== fund.account.id) ?? accounts[0])?.id
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()
  const dayOfMonth = Number(day)
  const errors = {
    day: Number.isInteger(dayOfMonth) && dayOfMonth >= 1 && dayOfMonth <= 31 ? undefined : t('reminders.errorDayOfMonth'),
    amount: !amount ? t('validation.amountRequired') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)

  const save = async () => {
    setSubmitted(true)
    if (errors.day || !amount) return
    const fields = { amount, dayOfMonth, accountId: accountId ?? null }
    try {
      if (reminder) await update.mutateAsync({ id: reminder.id, ...fields })
      else await create.mutateAsync({ type: 'FUND_PURCHASE', title: t('m.funds.reminderName', { code: fund.code }), fundId: fund.id, ...fields })
      toast.success(t('m.funds.reminderSaved'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  const deleteReminder = async () => {
    if (!reminder) return
    const confirmed = await confirm({
      title: t('reminders.deleteTitle'),
      message: t('reminders.deleteMessage', { title: reminder.title }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(reminder.id)
      toast.success(t('reminders.deleted'))
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }

  return (
    <>
      <Field label={t('m.funds.reminderDay')} error={shown(errors.day)}>
        <Input
          accessibilityLabel={t('m.funds.reminderDay')}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={2}
          value={day}
          onChangeText={(text) => setDay(text.replace(/\D/g, ''))}
        />
      </Field>
      <Field label={t('common.amount')} error={shown(errors.amount)}>
        <MoneyInput accessibilityLabel={t('common.amount')} value={amount} onChange={setAmount} />
      </Field>
      {accounts.length > 0 && (
        <Chips
          label={t('m.funds.reminderAccount')}
          options={accounts.map((account) => ({ value: account.id, label: account.name }))}
          value={accountId}
          onChange={setPicked}
        />
      )}
      <T size="sm" color="muted">
        {t('m.funds.reminderHint')}
      </T>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {t('m.funds.reminderSave')}
      </Button>
      {reminder && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteReminder()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

/** Every fund with what it holds and is worth, the portfolio totals, and how the NAV fetch went. */
export function FundList({ onOpen }: { onOpen: (fund: Fund) => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const accounts = useAccounts()
  const funds = useFunds()
  const navFetch = useFundNavFetch()
  const [adding, setAdding] = useState(false)
  const unavailable = navFetch.data?.unavailable ?? []
  const fetchError = navFetch.data?.error ? t('m.funds.fetchFailed') : navFetch.isError ? errorMessage(navFetch.error) : undefined

  return (
    <>
      <QueryView query={accounts} loading={<ListSkeleton rows={2} height={140} />}>
        {(accountList) => (
          <QueryView query={funds} loading={<ListSkeleton rows={2} height={140} />}>
            {({ funds: list, totals }) =>
              list.length === 0 ? (
                <Card>
                  {accountList.some((account) => account.type === 'INVESTMENT') ? (
                    <EmptyState
                      title={t('m.funds.emptyTitle')}
                      description={t('m.funds.emptyDescription')}
                      action={
                        <Button variant="primary" onPress={() => setAdding(true)}>
                          {t('m.funds.addFirst')}
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      title={t('m.funds.noAccountTitle')}
                      description={t('m.funds.noAccountDescription')}
                      action={<Button onPress={() => router.push('/accounts')}>{t('m.funds.goToAccounts')}</Button>}
                    />
                  )}
                </Card>
              ) : (
                <>
                  {/* The NAVs on screen stay while new ones are fetched, and when that fails. */}
                  {navFetch.isFetching ? (
                    <T size="sm" color="muted">
                      {t('m.funds.fetching')}
                    </T>
                  ) : (
                    fetchError && <ErrorText>{fetchError}</ErrorText>
                  )}

                  <Card>
                    <CardTitle>{t('m.funds.totalsTitle')}</CardTitle>
                    {(
                      [
                        [t('m.funds.value'), formatMoney(totals.value)],
                        [t('m.funds.capital'), formatMoney(totals.capital)],
                        [t('m.funds.unrealized'), formatSignedBalance(totals.unrealized)],
                        [t('m.funds.realized'), formatSignedBalance(totals.realized)],
                      ] as const
                    ).map(([label, value]) => (
                      <View key={label} style={styles.row}>
                        <T size="sm" color="muted" style={styles.grow}>
                          {label}
                        </T>
                        <T weight="600" tabular>
                          {value}
                        </T>
                      </View>
                    ))}
                  </Card>

                  <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setAdding(true)}>
                    {t('m.funds.add')}
                  </Button>

                  {list.map((fund) => (
                    <Pressable
                      key={fund.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('m.funds.open')}: ${fund.code}`}
                      onPress={() => onOpen(fund)}
                      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                    >
                      <Card>
                        <T weight="700">{fund.code}</T>
                        <T size="sm" color="muted" numberOfLines={1}>
                          {fund.name} · {fund.account.name}
                        </T>
                        <FundSummary fund={fund} manual={unavailable.includes(fund.code)} />
                      </Card>
                    </Pressable>
                  ))}

                  <FundAllocationCard funds={list} />
                </>
              )
            }
          </QueryView>
        )}
      </QueryView>

      <Sheet open={adding} onClose={() => setAdding(false)} title={t('m.funds.add')}>
        {adding && <FundForm onDone={() => setAdding(false)} />}
      </Sheet>
    </>
  )
}

/** One trade in the history: what, when, the matched NAV, where the money went and, for a sell, the gain. */
function TradeRow({ trade, onPress }: { trade: FundTrade; onPress: () => void }) {
  const { t } = useTranslation()
  const kind = trade.kind === 'BUY' ? t('m.funds.kindBuy') : t('m.funds.kindSell')
  const via =
    trade.via === 'OUTSIDE'
      ? t('m.funds.viaOutside')
      : trade.via === 'SELF'
        ? t('m.funds.viaSelf', { name: trade.account?.name })
        : t(trade.kind === 'BUY' ? 'm.funds.viaFrom' : 'm.funds.viaTo', { name: trade.account?.name })
  const details = [
    t('m.funds.tradeLine', { units: formatUnits(trade.units), nav: formatMoney(trade.matchedNav) }),
    via,
    trade.realized === null ? null : t('m.funds.realizedLine', { amount: formatSignedBalance(trade.realized) }),
    trade.note,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('m.funds.tradeEditItem', { kind: kind.toLowerCase(), date: formatDate(trade.date) })}
      onPress={onPress}
      style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.row}>
        <T weight="500" style={styles.grow}>
          {kind} · {formatDate(trade.date)}
        </T>
        <T weight="500" tabular>
          {formatMoney(trade.amount)}
        </T>
      </View>
      <T size="sm" color="muted" tabular>
        {details}
      </T>
    </Pressable>
  )
}

/** How many NAVs the history shows. */
// ponytail: the newest 30 only; page the list if older ones need deleting by hand.
const NAV_ROWS = 30

/**
 * One fund: what it holds, its trades and NAVs newest first, its monthly buy reminder, and the
 * forms that change them. `buy` opens the buy form filled in (from the reminder's notification).
 * `onGone` runs when the fund is deleted.
 */
export function FundDetail({ fundId, onGone, buy }: { fundId: number; onGone: () => void; buy?: BuyPrefill }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const confirm = useConfirm()
  const fund = useFund(fundId)
  const reminder = useReminders().data?.find((r) => r.type === 'FUND_PURCHASE' && r.fundId === fundId)
  const removeNav = useDeleteNav()
  const [trade, setTrade] = useState<{ kind: FundTradeKind; trade?: FundTrade; prefill?: BuyPrefill } | null>(buy ? { kind: 'BUY', prefill: buy } : null)
  const [enteringNav, setEnteringNav] = useState(false)
  const [editingReminder, setEditingReminder] = useState(false)
  const [editingFund, setEditingFund] = useState(false)

  const deleteNav = async (nav: FundNav) => {
    const date = formatDate(nav.date)
    const confirmed = await confirm({
      title: t('m.funds.navDeleteTitle'),
      message: t('m.funds.navDeleteMessage', { date }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await removeNav.mutateAsync({ fundId, id: nav.id })
      toast.success(t('m.funds.navDeleted'))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const tradeTitle = trade?.trade
    ? trade.kind === 'BUY'
      ? t('m.funds.editBuy')
      : t('m.funds.editSell')
    : trade?.kind === 'SELL'
      ? t('m.funds.sell')
      : t('m.funds.buy')

  return (
    <QueryView query={fund} loading={<ListSkeleton rows={2} height={160} />}>
      {(data) => (
        <>
          <Card>
            <T weight="700" accessibilityRole="header">
              {data.code}
            </T>
            <T size="sm" color="muted">
              {data.name} · {data.account.name}
            </T>
            <FundSummary fund={data} />
          </Card>

          <View style={styles.actions}>
            <Button variant="primary" style={styles.grow} icon={<Plus size={18} color={c.accentFg} />} onPress={() => setTrade({ kind: 'BUY' })}>
              {t('m.funds.buy')}
            </Button>
            <Button style={styles.grow} onPress={() => setTrade({ kind: 'SELL' })}>
              {t('m.funds.sell')}
            </Button>
          </View>
          <Button onPress={() => router.push({ pathname: '/fund-insights', params: { fundId: String(data.id) } })}>{t('fundInsights.open')}</Button>

          <Card style={styles.list}>
            <CardTitle>{t('m.funds.historyTitle')}</CardTitle>
            {data.trades.length === 0 ? (
              <T size="sm" color="muted">
                {t('m.funds.historyEmpty')}
              </T>
            ) : (
              data.trades.map((item) => <TradeRow key={item.id} trade={item} onPress={() => setTrade({ kind: item.kind, trade: item })} />)
            )}
          </Card>

          <FundHoldings fundId={data.id} />

          <Card style={styles.list}>
            <CardTitle>{t('m.funds.navTitle')}</CardTitle>
            {data.navs.length === 0 ? (
              <T size="sm" color="muted">
                {t('m.funds.navEmpty')}
              </T>
            ) : (
              data.navs.slice(0, NAV_ROWS).map((nav) => (
                <Pressable
                  key={nav.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('m.funds.navDeleteItem', { date: formatDate(nav.date) })}
                  onPress={() => void deleteNav(nav)}
                  style={({ pressed }) => [styles.navRow, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <T size="sm" style={styles.grow}>
                    {formatDate(nav.date)} · {nav.source === 'AUTO' ? t('m.funds.navAuto') : t('m.funds.navManual')}
                  </T>
                  <T size="sm" weight="500" tabular>
                    {formatMoney(nav.nav)}
                  </T>
                </Pressable>
              ))
            )}
            <Button onPress={() => setEnteringNav(true)}>{t('m.funds.navAdd')}</Button>
          </Card>

          <Card>
            <CardTitle>{t('m.funds.reminderTitle')}</CardTitle>
            <T size="sm" color="muted">
              {reminder
                ? `${t('m.funds.reminderSummary', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth })}${reminder.enabled ? '' : ` · ${t('m.funds.reminderOff')}`}`
                : t('m.funds.reminderNone')}
            </T>
            <Button onPress={() => setEditingReminder(true)}>{reminder ? t('m.funds.reminderEdit') : t('m.funds.reminderSet')}</Button>
          </Card>

          <Button onPress={() => setEditingFund(true)}>{t('m.funds.editTitle')}</Button>

          <Sheet open={trade !== null} onClose={() => setTrade(null)} title={tradeTitle}>
            {trade && (
              <TradeForm
                key={trade.trade?.id ?? trade.kind}
                fund={data}
                kind={trade.kind}
                trade={trade.trade}
                prefill={trade.prefill}
                onDone={() => setTrade(null)}
              />
            )}
          </Sheet>
          <Sheet open={enteringNav} onClose={() => setEnteringNav(false)} title={t('m.funds.navAdd')}>
            {enteringNav && <NavForm fundId={fundId} onDone={() => setEnteringNav(false)} />}
          </Sheet>
          <Sheet open={editingReminder} onClose={() => setEditingReminder(false)} title={t('m.funds.reminderTitle')}>
            {editingReminder && <FundReminderForm fund={data} reminder={reminder} onDone={() => setEditingReminder(false)} />}
          </Sheet>
          <Sheet open={editingFund} onClose={() => setEditingFund(false)} title={t('m.funds.editTitle')}>
            {editingFund && <FundForm fund={data} onDone={() => setEditingFund(false)} onDeleted={onGone} />}
          </Sheet>
        </>
      )}
    </QueryView>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  summary: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  actions: { flexDirection: 'row', gap: 12 },
  list: { gap: 0 },
  item: { minHeight: 56, justifyContent: 'center', paddingVertical: 8 },
  navRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
})
