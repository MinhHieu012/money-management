import { ArrowLeftRight, Plus } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Switch, View } from 'react-native'
import { errorMessage } from '../api/client'
import {
  useAccounts,
  useCategories,
  useCreateAccount,
  useCreateTransfer,
  useDeleteAccount,
  useDeleteTransfer,
  useSettings,
  useTransfers,
  useUpdateAccount,
  useUpdateTransfer,
} from '../api/hooks'
import type { Account, AccountType, Transfer } from '../api/types'
import { formatDate, today } from '../lib/date'
import { formatMoney } from '../lib/money'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { Sheet, useConfirm, useToast } from './overlay'
import { Button, Card, CardTitle, Chips, EmptyState, ErrorText, Field, Input, ListSkeleton, MoneyInput, QueryView, T } from './ui'

// Accounts: the list with what each holds, transfers between them, and their forms. The screen
// in `app/` only places this, so everything here runs without a navigator.

// The web app's list is a runtime value in `frontend/`, which this app may only import types from.
const ACCOUNT_TYPES: AccountType[] = ['CASH', 'BANK', 'E_WALLET', 'INVESTMENT', 'SAVINGS', 'OTHER']
const ALL = 0
/** No budget category, among category ids (which start at 1). */
const NONE = 0

/** An amount that may be below zero: an account can be, when the records from before accounts were. */
export const balanceText = (amount: number) => `${amount < 0 ? '− ' : ''}${formatMoney(Math.abs(amount))}`

/** Creates an account, or changes or deletes the one given. `accounts` is the list as it is now. */
function AccountForm({ account, accounts, onDone }: { account?: Account; accounts: Account[]; onDone: () => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const toast = useToast()
  const confirm = useConfirm()
  const settings = useSettings()
  const create = useCreateAccount()
  const update = useUpdateAccount()
  const remove = useDeleteAccount()
  const first = accounts.length === 0
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'BANK')
  // The first account takes over the opening balance the app had; undefined lets the API carry it over.
  const [openingBalance, setOpeningBalance] = useState(account?.openingBalance)
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? first)
  const [categoryId, setCategoryId] = useState(account?.categoryId ?? NONE)
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()
  // The default is given up only by choosing another account, so it cannot be switched off here.
  const lockedDefault = first || account?.isDefault === true
  // Money put into savings or an investment counts in the budgets, and in the budget of this category.
  const setAside = type === 'SAVINGS' || type === 'INVESTMENT'
  const categories = useCategories({ type: 'EXPENSE' })

  const error = name.trim() === '' ? t('accounts.errorName') : undefined

  const save = async () => {
    setSubmitted(true)
    if (error) return
    const fields = {
      name: name.trim(),
      type,
      openingBalance,
      categoryId: setAside && categoryId !== NONE ? categoryId : null,
      ...(lockedDefault ? {} : { isDefault }),
    }
    try {
      if (account) await update.mutateAsync({ id: account.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(account ? t('accounts.updated') : t('accounts.created'))
      onDone()
    } catch (problem) {
      setFailure(errorMessage(problem))
    }
  }

  const deleteAccount = async () => {
    if (!account) return
    // The default goes last: what would its transactions fall back to?
    if (account.isDefault && accounts.length > 1) return setFailure(t('accounts.deleteDefaultFirst'))
    const heir = accounts.find((a) => a.isDefault)?.name ?? ''
    const confirmed = await confirm({
      title: t('accounts.deleteTitle'),
      message: account.isDefault ? t('accounts.deleteLastMessage', { name: account.name }) : t('accounts.deleteMessage', { name: account.name, heir }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(account.id)
      toast.success(t('accounts.deleted'))
      onDone()
    } catch (problem) {
      setFailure(errorMessage(problem))
    }
  }

  return (
    <>
      {first && (
        <T size="sm" color="muted">
          {t('accounts.firstHint')}
        </T>
      )}
      <Field label={t('accounts.formName')} error={submitted ? error : undefined}>
        <Input accessibilityLabel={t('accounts.formName')} placeholder={t('accounts.formNamePlaceholder')} value={name} onChangeText={setName} maxLength={50} />
      </Field>
      <Chips label={t('accounts.formType')} options={ACCOUNT_TYPES.map((value) => ({ value, label: t(`accounts.type.${value}`) }))} value={type} onChange={setType} />
      <Field label={t('accounts.formOpeningBalance')} hint={first ? t('accounts.formOpeningBalanceFirstHint') : undefined}>
        <MoneyInput
          accessibilityLabel={t('accounts.formOpeningBalance')}
          value={openingBalance ?? (first ? settings.data?.openingBalance : undefined)}
          onChange={(value) => setOpeningBalance(value ?? 0)}
        />
      </Field>
      {setAside && (
        <>
          <Chips
            label={t('accounts.formBudgetCategory')}
            options={[
              { value: NONE, label: t('accounts.formBudgetCategoryNone') },
              ...(categories.data ?? []).map((category) => ({ value: category.id, label: category.name, icon: category.icon })),
            ]}
            value={categoryId}
            onChange={setCategoryId}
          />
          <T size="sm" color="muted">
            {t('accounts.formBudgetCategoryHint')}
          </T>
        </>
      )}
      <View style={styles.switchRow}>
        <View style={styles.grow}>
          <T weight="500">{t('accounts.formDefault')}</T>
          <T size="sm" color="muted">
            {t('accounts.formDefaultHint')}
          </T>
        </View>
        <Switch
          accessibilityLabel={t('accounts.formDefault')}
          value={isDefault}
          disabled={lockedDefault}
          onValueChange={setIsDefault}
          trackColor={{ true: c.income, false: c.fieldLine }}
        />
      </View>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {account ? t('common.saveChanges') : t('accounts.formCreate')}
      </Button>
      {account && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteAccount()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

/** Moves money between two accounts, or changes or deletes the transfer given. */
function TransferForm({ accounts, transfer, onDone }: { accounts: Account[]; transfer?: Transfer; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const create = useCreateTransfer()
  const update = useUpdateTransfer()
  const remove = useDeleteTransfer()
  const fallback = accounts.find((a) => a.isDefault) ?? accounts[0]
  const [fromAccountId, setFromAccountId] = useState(transfer?.from.id ?? fallback.id)
  const [toAccountId, setToAccountId] = useState(transfer?.to.id ?? accounts.find((a) => a.id !== fallback.id)?.id ?? fallback.id)
  const [amount, setAmount] = useState(transfer?.amount)
  const [date, setDate] = useState<string | null>(transfer?.date ?? today())
  const [note, setNote] = useState(transfer?.note ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const errors = {
    to: fromAccountId === toAccountId ? t('accounts.errorSameAccount') : undefined,
    amount: !amount ? t('validation.amountRequired') : undefined,
    date: !date ? t('accounts.errorTransferDate') : undefined,
  }
  const shown = (error: string | undefined) => (submitted ? error : undefined)
  const options = accounts.map((a) => ({ value: a.id, label: `${a.name} (${balanceText(a.balance)})` }))

  const save = async () => {
    setSubmitted(true)
    if (!amount || !date || errors.to) return
    const fields = { fromAccountId, toAccountId, amount, date, note: note.trim() || null }
    try {
      if (transfer) await update.mutateAsync({ id: transfer.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(transfer ? t('accounts.transferUpdated') : t('accounts.transferCreated'))
      onDone()
    } catch (problem) {
      setFailure(errorMessage(problem))
    }
  }

  const deleteTransfer = async () => {
    if (!transfer) return
    const values = { amount: formatMoney(transfer.amount), from: transfer.from.name, to: transfer.to.name }
    const confirmed = await confirm({ title: t('accounts.transferDeleteTitle'), message: t('accounts.transferDeleteMessage', values), confirmLabel: t('common.delete'), danger: true })
    if (!confirmed) return
    try {
      await remove.mutateAsync(transfer.id)
      toast.success(t('accounts.transferDeleted'))
      onDone()
    } catch (problem) {
      setFailure(errorMessage(problem))
    }
  }

  return (
    <>
      <Chips label={t('accounts.transferFrom')} options={options} value={fromAccountId} onChange={setFromAccountId} />
      <Chips label={t('accounts.transferTo')} options={options} value={toAccountId} onChange={setToAccountId} error={shown(errors.to)} />
      <Field label={t('common.amount')} error={shown(errors.amount)}>
        <MoneyInput accessibilityLabel={t('common.amount')} value={amount} onChange={setAmount} />
      </Field>
      <Field label={t('accounts.transferDate')} error={shown(errors.date)}>
        <DateField mode="date" label={t('accounts.transferDate')} value={date} onChange={setDate} />
      </Field>
      <Field label={t('accounts.transferNote')}>
        <Input accessibilityLabel={t('accounts.transferNote')} placeholder={t('accounts.transferNotePlaceholder')} value={note} onChangeText={setNote} maxLength={255} />
      </Field>
      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {transfer ? t('common.saveChanges') : t('accounts.transferCreate')}
      </Button>
      {transfer && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteTransfer()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

function TransferHistory({ accounts, onEdit }: { accounts: Account[]; onEdit: (transfer: Transfer) => void }) {
  const { t } = useTranslation()
  const [accountId, setAccountId] = useState(ALL)
  const transfers = useTransfers(accountId || undefined)
  return (
    <Card>
      <CardTitle>{t('accounts.transfersTitle')}</CardTitle>
      <Chips
        label={t('accounts.transfersFilter')}
        options={[{ value: ALL, label: t('common.all') }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
        value={accountId}
        onChange={setAccountId}
      />
      <QueryView query={transfers} loading={<ListSkeleton rows={2} height={56} />}>
        {(data) =>
          data.length === 0 ? (
            <T size="sm" color="muted">
              {t('accounts.transfersEmpty')}
            </T>
          ) : (
            <View>
              {data.map((transfer) => {
                const values = { amount: formatMoney(transfer.amount), from: transfer.from.name, to: transfer.to.name }
                const row = (
                  <>
                    <View style={styles.row}>
                      <T weight="500" style={styles.grow}>
                        {transfer.from.name} → {transfer.to.name}
                      </T>
                      <T weight="500" tabular>
                        {values.amount}
                      </T>
                    </View>
                    <T size="sm" color="muted">
                      {formatDate(transfer.date)}
                      {transfer.goal
                        ? ` · ${t('accounts.transferOfGoal', { name: transfer.goal.name })}`
                        : transfer.fund
                          ? ` · ${t(transfer.fund.kind === 'BUY' ? 'm.funds.transferBuy' : 'm.funds.transferSell', { code: transfer.fund.code })}`
                          : transfer.note
                            ? ` · ${transfer.note}`
                            : ''}
                    </T>
                  </>
                )
                // A transfer a goal contribution or a fund trade made is changed where that is.
                return transfer.goal || transfer.fund ? (
                  <View key={transfer.id} style={styles.item}>
                    {row}
                  </View>
                ) : (
                  <Pressable
                    key={transfer.id}
                    accessibilityRole="button"
                    accessibilityLabel={t('accounts.transferEditItem', values)}
                    onPress={() => onEdit(transfer)}
                    style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
                  >
                    {row}
                  </Pressable>
                )
              })}
            </View>
          )
        }
      </QueryView>
    </Card>
  )
}

/** Every account with what it holds, the forms that change them, and the transfers between them. */
export function AccountsView({ startTransfer }: { startTransfer?: boolean }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const accounts = useAccounts()
  const [form, setForm] = useState<{ account?: Account } | null>(null)
  // The dashboard's transfer shortcut opens the form straight away.
  const [transferForm, setTransferForm] = useState<{ transfer?: Transfer } | null>(startTransfer ? {} : null)
  const list = accounts.data ?? []

  return (
    <>
      <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setForm({})}>
        {t('accounts.add')}
      </Button>
      {list.length > 1 && (
        <Button icon={<ArrowLeftRight size={18} color={c.fg} />} onPress={() => setTransferForm({})}>
          {t('accounts.transfer')}
        </Button>
      )}

      <QueryView query={accounts} loading={<ListSkeleton rows={2} height={96} />}>
        {(data) =>
          data.length === 0 ? (
            <Card>
              <EmptyState title={t('accounts.emptyTitle')} description={t('accounts.emptyDescription')} />
            </Card>
          ) : (
            <>
              {data.map((account) => (
                <Pressable
                  key={account.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('accounts.editItem', { name: account.name })}
                  onPress={() => setForm({ account })}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                >
                  <Card style={styles.account}>
                    <T weight="700">{account.name}</T>
                    <T size="sm" color="muted">
                      {t(`accounts.type.${account.type}`)}
                      {account.isDefault ? ` · ${t('accounts.defaultBadge')}` : ''}
                    </T>
                    <T size="xl" weight="700" tabular color={account.balance < 0 ? 'expense' : 'fg'}>
                      {balanceText(account.balance)}
                    </T>
                  </Card>
                </Pressable>
              ))}
              {data.length > 1 && <TransferHistory accounts={data} onEdit={(transfer) => setTransferForm({ transfer })} />}
            </>
          )
        }
      </QueryView>

      <Sheet open={form !== null} onClose={() => setForm(null)} title={form?.account ? t('accounts.editTitle') : t('accounts.add')}>
        {form && <AccountForm key={form.account?.id ?? 'new'} account={form.account} accounts={list} onDone={() => setForm(null)} />}
      </Sheet>
      <Sheet open={transferForm !== null} onClose={() => setTransferForm(null)} title={transferForm?.transfer ? t('accounts.transferEditTitle') : t('accounts.transfer')}>
        {transferForm && list.length > 1 && (
          <TransferForm key={transferForm.transfer?.id ?? 'new'} accounts={list} transfer={transferForm.transfer} onDone={() => setTransferForm(null)} />
        )}
      </Sheet>
    </>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  item: { minHeight: 56, justifyContent: 'center', paddingVertical: 8 },
  account: { gap: 4 },
})
