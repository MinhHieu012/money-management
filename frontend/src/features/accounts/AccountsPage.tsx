import { ArrowLeftRight, ArrowRight, Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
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
} from '../../api/hooks'
import type { Account, AccountType, Transfer } from '../../api/types'
import { ACCOUNT_TYPES } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CardTitle, EmptyState, Field, IconButton, Input, MoneyInput, PageHeader, QueryView, Select, Skeleton } from '../../components/ui'
import { categoryText } from '../../lib/categoryIcons'
import { formatDate, today } from '../../lib/date'
import { formatMoney } from '../../lib/money'

/** An amount that may be below zero: an account can be, when the records from before accounts were. */
const balanceText = (amount: number) => `${amount < 0 ? '− ' : ''}${formatMoney(Math.abs(amount))}`

function AccountForm({ account, first, onDone }: { account?: Account; first: boolean; onDone: () => void }) {
  const { t } = useTranslation()
  const settings = useSettings()
  const create = useCreateAccount()
  const update = useUpdateAccount()

  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'BANK')
  // The first account takes over the opening balance the app had; undefined lets the API carry it over.
  const [openingBalance, setOpeningBalance] = useState(account?.openingBalance)
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? first)
  const [categoryId, setCategoryId] = useState(account?.categoryId ?? null)
  const [submitted, setSubmitted] = useState(false)
  // The default is given up only by choosing another account, so it cannot be unticked here.
  const lockedDefault = first || account?.isDefault === true
  // Money put into savings or an investment counts in the budgets, and in the budget of this category.
  const setAside = type === 'SAVINGS' || type === 'INVESTMENT'
  const categories = useCategories({ type: 'EXPENSE' })

  const error = name.trim() === '' ? t('accounts.errorName') : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (error) return
    const fields = { name: name.trim(), type, openingBalance, categoryId: setAside ? categoryId : null, ...(lockedDefault ? {} : { isDefault }) }
    try {
      if (account) await update.mutateAsync({ id: account.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(account ? t('accounts.updated') : t('accounts.created'))
      onDone()
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {first && <p className="text-sm text-muted">{t('accounts.firstHint')}</p>}
      <Field label={t('accounts.formName')} error={submitted ? error : undefined}>
        {(control) => <Input {...control} value={name} maxLength={50} autoFocus placeholder={t('accounts.formNamePlaceholder')} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('accounts.formType')}>
          {(control) => (
            <Select {...control} value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              {ACCOUNT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`accounts.type.${value}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('accounts.formOpeningBalance')} hint={first ? t('accounts.formOpeningBalanceFirstHint') : undefined}>
          {(control) => (
            <MoneyInput
              {...control}
              value={openingBalance ?? (first && !account ? settings.data?.openingBalance : undefined)}
              onChange={(value) => setOpeningBalance(value ?? 0)}
              placeholder="0"
            />
          )}
        </Field>
      </div>
      {setAside && (
        <Field label={t('accounts.formBudgetCategory')} hint={t('accounts.formBudgetCategoryHint')}>
          {(control) => (
            <Select {...control} value={categoryId ?? ''} onChange={(e) => setCategoryId(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">{t('accounts.formBudgetCategoryNone')}</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryText(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" className="size-5 accent-(--fg)" checked={isDefault} disabled={lockedDefault} onChange={(e) => setIsDefault(e.target.checked)} />
        <span>
          <span className="font-medium">{t('accounts.formDefault')}</span>
          <span className="block text-muted">{t('accounts.formDefaultHint')}</span>
        </span>
      </label>
      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {account ? t('common.saveChanges') : t('accounts.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

function TransferForm({ accounts, transfer, onDone }: { accounts: Account[]; transfer?: Transfer; onDone: () => void }) {
  const { t } = useTranslation()
  const create = useCreateTransfer()
  const update = useUpdateTransfer()

  const fallback = accounts.find((a) => a.isDefault) ?? accounts[0]
  const [fromAccountId, setFromAccountId] = useState(transfer?.from.id ?? fallback.id)
  const [toAccountId, setToAccountId] = useState(transfer?.to.id ?? accounts.find((a) => a.id !== fallback.id)?.id ?? fallback.id)
  const [amount, setAmount] = useState(transfer?.amount)
  const [date, setDate] = useState(transfer?.date ?? today())
  const [note, setNote] = useState(transfer?.note ?? '')
  const [submitted, setSubmitted] = useState(false)

  const errors = {
    to: fromAccountId === toAccountId ? t('accounts.errorSameAccount') : undefined,
    amount: amount === undefined || amount < 1 ? t('validation.amountRequired') : undefined,
    date: date === '' ? t('accounts.errorTransferDate') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (amount === undefined || Object.values(errors).some(Boolean)) return
    const fields = { fromAccountId, toAccountId, amount, date, note: note.trim() || null }
    try {
      if (transfer) await update.mutateAsync({ id: transfer.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(transfer ? t('accounts.transferUpdated') : t('accounts.transferCreated'))
      onDone()
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)
  const options = accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name} ({balanceText(a.balance)})
    </option>
  ))

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('accounts.transferFrom')}>
          {(control) => (
            <Select {...control} value={fromAccountId} onChange={(e) => setFromAccountId(Number(e.target.value))}>
              {options}
            </Select>
          )}
        </Field>
        <Field label={t('accounts.transferTo')} error={shown(errors.to)}>
          {(control) => (
            <Select {...control} value={toAccountId} onChange={(e) => setToAccountId(Number(e.target.value))}>
              {options}
            </Select>
          )}
        </Field>
        <Field label={t('common.amount')} error={shown(errors.amount)}>
          {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
        </Field>
        <Field label={t('accounts.transferDate')} error={shown(errors.date)}>
          {(control) => <Input type="date" {...control} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
      </div>
      <Field label={t('accounts.transferNote')}>
        {(control) => <Input {...control} value={note} maxLength={255} placeholder={t('accounts.transferNotePlaceholder')} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {transfer ? t('common.saveChanges') : t('accounts.transferCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

function TransferHistory({ accounts, onEdit }: { accounts: Account[]; onEdit: (transfer: Transfer) => void }) {
  const { t } = useTranslation()
  const [accountId, setAccountId] = useState<number | undefined>()
  const transfers = useTransfers(accountId)
  const remove = useDeleteTransfer()
  const confirm = useConfirm()

  const deleteTransfer = async (transfer: Transfer) => {
    const values = { amount: formatMoney(transfer.amount), from: transfer.from.name, to: transfer.to.name }
    const confirmed = await confirm({ title: t('accounts.transferDeleteTitle'), message: t('accounts.transferDeleteMessage', values), confirmLabel: t('common.delete'), danger: true })
    if (confirmed) remove.mutate(transfer.id, { onSuccess: () => toast.success(t('accounts.transferDeleted')), onError: (error) => toast.error(errorMessage(error)) })
  }

  return (
    <Card>
      <CardTitle>{t('accounts.transfersTitle')}</CardTitle>
      <Field label={t('accounts.transfersFilter')} className="mb-2 sm:max-w-xs">
        {(control) => (
          <Select {...control} value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value) || undefined)}>
            <option value="">{t('common.all')}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <QueryView query={transfers} loading={<Skeleton className="h-14" />}>
        {(data) =>
          data.length === 0 ? (
            <p className="py-3 text-sm text-muted">{t('accounts.transfersEmpty')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.map((transfer) => {
                const values = { amount: formatMoney(transfer.amount), from: transfer.from.name, to: transfer.to.name }
                return (
                  <li key={transfer.id} className="flex flex-wrap items-center gap-x-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-1.5 font-medium break-words">
                        {transfer.from.name}
                        <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                        <span className="sr-only">{t('accounts.transferArrow')}</span>
                        {transfer.to.name}
                      </p>
                      <p className="text-sm break-words text-muted">
                        {formatDate(transfer.date)}
                        {transfer.goal
                          ? ` · ${t('accounts.transferOfGoal', { name: transfer.goal.name })}`
                          : transfer.fund
                            ? ` · ${t(transfer.fund.kind === 'BUY' ? 'accounts.transferOfFundBuy' : 'accounts.transferOfFundSell', { code: transfer.fund.code })}`
                            : transfer.note
                              ? ` · ${transfer.note}`
                              : ''}
                      </p>
                    </div>
                    <p className="tabular font-medium">{values.amount}</p>
                    {/* A transfer a goal contribution or a fund trade made is changed where that is. */}
                    {!transfer.goal && !transfer.fund && (
                      <div className="flex">
                        <IconButton label={t('accounts.transferEditItem', values)} onClick={() => onEdit(transfer)}>
                          <Pencil className="size-4" aria-hidden />
                        </IconButton>
                        <IconButton label={t('accounts.transferDeleteItem', values)} onClick={() => void deleteTransfer(transfer)}>
                          <Trash2 className="size-4" aria-hidden />
                        </IconButton>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )
        }
      </QueryView>
    </Card>
  )
}

export function AccountsPage() {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const remove = useDeleteAccount()
  const confirm = useConfirm()
  const [form, setForm] = useState<{ account?: Account } | null>(null)
  const [transferForm, setTransferForm] = useState<{ transfer?: Transfer } | null>(null)

  const list = accounts.data ?? []

  const deleteAccount = async (account: Account) => {
    const defaultAccount = list.find((a) => a.isDefault)
    // The default goes last: what would its transactions fall back to?
    if (account.isDefault && list.length > 1) return void toast.error(t('accounts.deleteDefaultFirst'))
    const confirmed = await confirm({
      title: t('accounts.deleteTitle'),
      message: account.isDefault ? t('accounts.deleteLastMessage', { name: account.name }) : t('accounts.deleteMessage', { name: account.name, heir: defaultAccount?.name ?? '' }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (confirmed) remove.mutate(account.id, { onSuccess: () => toast.success(t('accounts.deleted')), onError: (error) => toast.error(errorMessage(error)) })
  }

  const addButton = (
    <Button variant="primary" onClick={() => setForm({})}>
      <Plus className="size-4" aria-hidden />
      {t('accounts.add')}
    </Button>
  )

  return (
    <>
      <PageHeader
        title={t('accounts.title')}
        description={t('accounts.description')}
        actions={
          <>
            {list.length > 1 && (
              <Button onClick={() => setTransferForm({})}>
                <ArrowLeftRight className="size-4" aria-hidden />
                {t('accounts.transfer')}
              </Button>
            )}
            {addButton}
          </>
        }
      />

      <QueryView
        query={accounts}
        loading={
          <div className="grid gap-3 md:gap-4 lg:grid-cols-2" aria-busy>
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        }
      >
        {(data) =>
          data.length === 0 ? (
            <Card>
              <EmptyState icon={<Landmark className="size-6" />} title={t('accounts.emptyTitle')} description={t('accounts.emptyDescription')} action={addButton} />
            </Card>
          ) : (
            <div className="flex flex-col gap-3 md:gap-4">
              <ul className="grid gap-3 md:gap-4 lg:grid-cols-2">
                {data.map((account) => (
                  <li key={account.id} className="min-w-0">
                    <Card className="flex h-full flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="deco-heading text-base font-semibold break-words">{account.name}</h2>
                          <p className="text-sm text-muted">
                            {t(`accounts.type.${account.type}`)}
                            {account.isDefault && <span className="font-medium text-fg"> · {t('accounts.defaultBadge')}</span>}
                          </p>
                        </div>
                        <div className="-my-1 -mr-2 flex shrink-0">
                          <IconButton label={t('accounts.editItem', { name: account.name })} onClick={() => setForm({ account })}>
                            <Pencil className="size-4" aria-hidden />
                          </IconButton>
                          <IconButton label={t('accounts.deleteItem', { name: account.name })} onClick={() => void deleteAccount(account)}>
                            <Trash2 className="size-4" aria-hidden />
                          </IconButton>
                        </div>
                      </div>
                      <p className={account.balance < 0 ? 'tabular text-xl font-bold break-words text-expense' : 'tabular text-xl font-bold break-words'}>{balanceText(account.balance)}</p>
                    </Card>
                  </li>
                ))}
              </ul>
              {data.length > 1 && <TransferHistory accounts={data} onEdit={(transfer) => setTransferForm({ transfer })} />}
            </div>
          )
        }
      </QueryView>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.account ? t('accounts.editTitle') : t('accounts.add')}>
        {form && <AccountForm account={form.account} first={list.length === 0} onDone={() => setForm(null)} />}
      </Modal>
      <Modal open={transferForm !== null} onClose={() => setTransferForm(null)} title={transferForm?.transfer ? t('accounts.transferEditTitle') : t('accounts.transfer')}>
        {transferForm && <TransferForm accounts={list} transfer={transferForm.transfer} onDone={() => setTransferForm(null)} />}
      </Modal>
    </>
  )
}
