import clsx from 'clsx'
import { ChartLine, Landmark, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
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
} from '../../api/hooks'
import type { Fund, FundDetail as FundDetailData, FundTrade, FundTradeKind } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import {
  Button,
  Card,
  DecimalInput,
  EmptyState,
  Field,
  IconButton,
  Input,
  MoneyInput,
  PageHeader,
  QueryView,
  Segmented,
  Select,
  Skeleton,
} from '../../components/ui'
import { NAV_DECIMALS, UNIT_DECIMALS } from '../../../../core/src/lib/constants'
import { formatDate, today } from '../../lib/date'
import { formatMoney, formatNav, formatPercent, formatSignedBalance, formatUnits } from '../../lib/money'
import { FundAllocationCard, FundHoldings } from './FundAllocation'

const OUTSIDE = 'outside'

/** A gain or loss: the sign carries the meaning, the colour repeats it. */
function Gain({ amount, percent }: { amount: number; percent?: number }) {
  return (
    <span className={clsx('tabular font-semibold', amount > 0 && 'text-income', amount < 0 && 'text-expense')}>
      {formatSignedBalance(amount)}
      {percent !== undefined && ` (${formatPercent(Math.abs(percent), 2)})`}
    </span>
  )
}

/** What a fund holds and is worth, as the API values it. */
function FundSummary({ fund, manualOnly }: { fund: Fund; manualOnly: boolean }) {
  const { t } = useTranslation()
  const rows = [
    { label: t('funds.units'), value: <span className="tabular">{formatUnits(fund.units)}</span> },
    { label: t('funds.capital'), value: <span className="tabular">{formatMoney(fund.capital)}</span> },
    {
      label: t('funds.nav'),
      value: fund.nav ? (
        <span className="tabular">{t('funds.navLine', { nav: formatNav(fund.nav.nav), date: formatDate(fund.nav.date) })}</span>
      ) : (
        <span className="text-muted">{t('funds.notPriced')}</span>
      ),
    },
    { label: t('funds.value'), value: <span className="tabular">{formatMoney(fund.value)}</span> },
    { label: t('funds.unrealized'), value: <Gain amount={fund.unrealized} percent={fund.percent} /> },
    { label: t('funds.realized'), value: <Gain amount={fund.realized} /> },
  ]
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-muted">{row.label}</dt>
            <dd className="font-medium break-words">{row.value}</dd>
          </div>
        ))}
      </dl>
      {manualOnly && <p className="text-sm font-medium text-warning">{t('funds.manualOnly')}</p>}
    </div>
  )
}

function FundForm({ fund, onDone }: { fund?: Fund; onDone: () => void }) {
  const { t } = useTranslation()
  const create = useCreateFund()
  const update = useUpdateFund()
  const investment = (useAccounts().data ?? []).filter((account) => account.type === 'INVESTMENT')

  const [code, setCode] = useState(fund?.code ?? '')
  const [name, setName] = useState(fund?.name ?? '')
  const [picked, setPicked] = useState(fund?.account.id)
  const accountId = picked ?? investment[0]?.id
  const [submitted, setSubmitted] = useState(false)

  const errors = {
    code: /^[A-Za-z0-9]{1,20}$/.test(code.trim()) ? undefined : t('funds.errorCode'),
    name: name.trim() === '' ? t('funds.errorName') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (accountId === undefined || Object.values(errors).some(Boolean)) return
    const fields = { code: code.trim(), name: name.trim(), accountId }
    try {
      if (fund) await update.mutateAsync({ id: fund.id, ...fields })
      else await create.mutateAsync(fields)
      toast.success(fund ? t('funds.updated') : t('funds.created'))
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('funds.formCode')} error={shown(errors.code)}>
          {(control) => <Input {...control} value={code} maxLength={20} autoFocus placeholder={t('funds.formCodePlaceholder')} onChange={(e) => setCode(e.target.value)} />}
        </Field>
        <Field label={t('funds.formName')} error={shown(errors.name)}>
          {(control) => <Input {...control} value={name} maxLength={50} placeholder={t('funds.formNamePlaceholder')} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>
      <Field label={t('funds.formAccount')} hint={fund ? t('funds.formAccountMoveHint') : undefined}>
        {(control) => (
          <Select {...control} value={accountId ?? ''} onChange={(e) => setPicked(Number(e.target.value))}>
            {investment.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {fund ? t('common.saveChanges') : t('funds.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

/** Values a buy reminder fills in. */
interface BuyPrefill {
  amount?: number
  accountId?: number
}

/** Records a buy or a sell once the order matched, or changes the one being edited. */
function TradeForm({
  fund,
  editing,
  prefill,
  onDone,
}: {
  fund: FundDetailData
  editing: FundTrade | null
  prefill?: BuyPrefill
  onDone: () => void
}) {
  const { t } = useTranslation()
  const add = useAddFundTrade()
  const update = useUpdateFundTrade()
  const accounts = useAccounts().data ?? []

  const [kind, setKind] = useState<FundTradeKind>(editing?.kind ?? 'BUY')
  const [date, setDate] = useState(editing?.date ?? today())
  const [units, setUnits] = useState(editing?.units)
  const [amount, setAmount] = useState(editing?.amount ?? prefill?.amount)
  const [fee, setFee] = useState(editing?.fee)
  const [note, setNote] = useState(editing?.note ?? '')
  // An account id, or OUTSIDE for a buy from before the app.
  const [picked, setPicked] = useState<string | undefined>(
    editing ? (editing.account ? String(editing.account.id) : OUTSIDE) : prefill?.accountId ? String(prefill.accountId) : undefined,
  )
  const [submitted, setSubmitted] = useState(false)

  const others = accounts.filter((account) => account.id !== fund.account.id)
  const fallback = others.find((account) => account.isDefault) ?? others[0] ?? fund.account
  const source = picked === OUTSIDE && kind === 'SELL' ? String(fallback.id) : (picked ?? String(fallback.id))

  const errors = {
    date: date === '' ? t('funds.errorDate') : undefined,
    units:
      units === undefined || units <= 0 ? t('funds.errorUnits') : Number.isNaN(units) ? t('funds.errorUnitsPlaces') : undefined,
    amount: amount === undefined || (kind === 'BUY' && amount < 1) ? t('validation.amountRequired') : undefined,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (units === undefined || amount === undefined || Object.values(errors).some(Boolean)) return
    const fields = {
      fundId: fund.id,
      date,
      units,
      amount,
      fee: fee ?? 0,
      accountId: source === OUTSIDE ? null : Number(source),
      note: note.trim() || null,
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...fields })
      else await add.mutateAsync({ kind, ...fields })
      toast.success(editing ? t('funds.tradeUpdated') : kind === 'BUY' ? t('funds.buyAdded') : t('funds.sellAdded'))
      onDone()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
      {!editing && (
        <Segmented
          label={t('funds.tradeKind')}
          options={[
            { value: 'BUY', label: t('funds.tradeBuy') },
            { value: 'SELL', label: t('funds.tradeSell') },
          ]}
          value={kind}
          onChange={setKind}
          className="w-full bg-surface"
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('funds.tradeDate')} error={shown(errors.date)}>
          {(control) => <Input type="date" {...control} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label={t('funds.tradeUnits')} error={shown(errors.units)}>
          {(control) => <DecimalInput {...control} initial={units} places={UNIT_DECIMALS} onChange={setUnits} placeholder="0" />}
        </Field>
        <Field label={kind === 'BUY' ? t('funds.tradeAmountBuy') : t('funds.tradeAmountSell')} error={shown(errors.amount)}>
          {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
        </Field>
        <Field label={t('funds.tradeFee')}>
          {(control) => <MoneyInput {...control} value={fee} onChange={setFee} placeholder="0" />}
        </Field>
      </div>
      <Field label={kind === 'BUY' ? t('funds.tradeSource') : t('funds.tradeReceiver')}>
        {(control) => (
          <Select {...control} value={source} onChange={(e) => setPicked(e.target.value)}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.id === fund.account.id
                  ? t(kind === 'BUY' ? 'funds.sourceSelf' : 'funds.receiverSelf', { name: account.name })
                  : `${account.name} (${formatMoney(account.balance)})`}
              </option>
            ))}
            {kind === 'BUY' && <option value={OUTSIDE}>{t('funds.sourceOutside')}</option>}
          </Select>
        )}
      </Field>
      <Field label={t('funds.tradeNote')}>
        {(control) => <Input {...control} value={note} maxLength={255} placeholder={t('funds.tradeNotePlaceholder')} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="flex gap-2 *:flex-1 sm:justify-end sm:*:flex-none">
        {editing && <Button onClick={onDone}>{t('common.cancel')}</Button>}
        <Button type="submit" variant="primary" loading={add.isPending || update.isPending}>
          {editing ? t('common.saveChanges') : kind === 'BUY' ? t('funds.tradeSaveBuy') : t('funds.tradeSaveSell')}
        </Button>
      </div>
    </form>
  )
}

function TradeHistory({ fund, onEdit }: { fund: FundDetailData; onEdit: (trade: FundTrade) => void }) {
  const { t } = useTranslation()
  const remove = useDeleteFundTrade()
  const confirm = useConfirm()

  const deleteTrade = async (trade: FundTrade) => {
    const confirmed = await confirm({
      title: t('funds.tradeDeleteTitle'),
      message: t(trade.kind === 'BUY' ? 'funds.tradeDeleteMessageBuy' : 'funds.tradeDeleteMessageSell', { date: formatDate(trade.date) }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    remove.mutate(
      { fundId: fund.id, id: trade.id },
      { onSuccess: () => toast.success(t('funds.tradeDeleted')), onError: (error) => toast.error(errorMessage(error)) },
    )
  }

  return (
    <section aria-labelledby="fund-history">
      <h3 id="fund-history" className="mb-1 text-sm font-semibold">
        {t('funds.historyTitle')}
      </h3>
      {fund.trades.length === 0 ? (
        <p className="py-3 text-sm text-muted">{t('funds.historyEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {fund.trades.map((trade) => {
            const values = { date: formatDate(trade.date) }
            const where =
              trade.account === null
                ? t('funds.tradeOutside')
                : t(trade.kind === 'BUY' ? 'funds.tradeFrom' : 'funds.tradeTo', { name: trade.account.name })
            const details = [
              values.date,
              t('funds.matchedNav', { nav: formatNav(trade.matchedNav) }),
              where,
              trade.fee > 0 ? t('funds.tradeFeeLine', { amount: formatMoney(trade.fee) }) : null,
              trade.note,
            ].filter(Boolean)
            return (
              <li key={trade.id} className="flex flex-wrap items-center gap-x-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">
                    {t(trade.kind === 'BUY' ? 'funds.tradeTitleBuy' : 'funds.tradeTitleSell', { units: formatUnits(trade.units) })}
                    {' · '}
                    <span className="tabular">{formatMoney(trade.amount)}</span>
                  </p>
                  <p className="text-sm break-words text-muted">{details.join(' · ')}</p>
                  {trade.realized !== null && (
                    <p className="text-sm">
                      {t('funds.tradeRealized')} <Gain amount={trade.realized} />
                    </p>
                  )}
                </div>
                <div className="flex">
                  <IconButton label={t('funds.tradeEditItem', values)} onClick={() => onEdit(trade)}>
                    <Pencil className="size-4" aria-hidden />
                  </IconButton>
                  <IconButton label={t('funds.tradeDeleteItem', values)} onClick={() => void deleteTrade(trade)}>
                    <Trash2 className="size-4" aria-hidden />
                  </IconButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** NAVs entered by hand and read from Fmarket, newest first, with a form for any day. */
function NavSection({ fund }: { fund: FundDetailData }) {
  const { t } = useTranslation()
  const save = useSaveNav()
  const remove = useDeleteNav()
  const [date, setDate] = useState(today())
  const [nav, setNav] = useState<number | undefined>()
  const [round, setRound] = useState(0)
  const [submitted, setSubmitted] = useState(false)

  const errors = {
    date: date === '' ? t('funds.errorDate') : undefined,
    nav: nav === undefined || Number.isNaN(nav) || nav <= 0 ? t('funds.errorNav') : undefined,
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (nav === undefined || Object.values(errors).some(Boolean)) return
    save.mutate(
      { fundId: fund.id, date, nav },
      {
        onSuccess: () => {
          toast.success(t('funds.navSaved'))
          setNav(undefined)
          setSubmitted(false)
          setRound((value) => value + 1)
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    )
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <section aria-labelledby="fund-navs" className="flex flex-col gap-2">
      <h3 id="fund-navs" className="text-sm font-semibold">
        {t('funds.navTitle')}
      </h3>
      <form onSubmit={submit} noValidate className="grid gap-3 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <Field label={t('funds.navDate')} error={shown(errors.date)}>
          {(control) => <Input type="date" {...control} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label={t('funds.navValue')} error={shown(errors.nav)}>
          {(control) => <DecimalInput key={round} {...control} places={NAV_DECIMALS} onChange={setNav} placeholder="0" />}
        </Field>
        <Button type="submit" variant="primary" loading={save.isPending} className="sm:mt-7">
          {t('funds.navSave')}
        </Button>
      </form>
      {fund.navs.length === 0 ? (
        <p className="py-3 text-sm text-muted">{t('funds.navEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {fund.navs.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 py-1">
              <p className="min-w-0 flex-1 text-sm break-words">
                <span className="tabular font-medium">{formatNav(entry.nav)}</span>
                <span className="text-muted">
                  {' · '}
                  {formatDate(entry.date)} · {entry.source === 'AUTO' ? t('funds.navAuto') : t('funds.navManual')}
                </span>
              </p>
              <IconButton
                label={t('funds.navDeleteItem', { date: formatDate(entry.date) })}
                onClick={() =>
                  remove.mutate(
                    { fundId: fund.id, id: entry.id },
                    { onSuccess: () => toast.success(t('funds.navDeleted')), onError: (error) => toast.error(errorMessage(error)) },
                  )
                }
              >
                <Trash2 className="size-4" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The fund's monthly buy reminder: one per fund, created, changed or removed here. */
function ReminderSection({ fund }: { fund: FundDetailData }) {
  const { t } = useTranslation()
  const reminder = useReminders().data?.find((r) => r.type === 'FUND_PURCHASE' && r.fundId === fund.id)
  const accounts = useAccounts().data ?? []
  const create = useCreateReminder()
  const update = useUpdateReminder()
  const remove = useDeleteReminder()
  const confirm = useConfirm()

  const [amount, setAmount] = useState(reminder?.amount ?? undefined)
  const [dayOfMonth, setDayOfMonth] = useState(String(reminder?.dayOfMonth ?? 5))
  const [accountId, setAccountId] = useState(String(reminder?.accountId ?? ''))
  const [submitted, setSubmitted] = useState(false)

  const day = Number(dayOfMonth)
  const errors = {
    amount: amount === undefined || amount < 1 ? t('validation.amountRequired') : undefined,
    day: Number.isInteger(day) && day >= 1 && day <= 31 ? undefined : t('reminders.errorDayOfMonth'),
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (Object.values(errors).some(Boolean)) return
    const fields = { amount, dayOfMonth: day, accountId: accountId ? Number(accountId) : null }
    try {
      if (reminder) await update.mutateAsync({ id: reminder.id, ...fields })
      else await create.mutateAsync({ type: 'FUND_PURCHASE', title: t('funds.reminderName', { code: fund.code }), fundId: fund.id, ...fields })
      toast.success(t('funds.reminderSaved'))
      setSubmitted(false)
    } catch (error) {
      toast.error(errorMessage(error))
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
    if (confirmed) remove.mutate(reminder.id, { onSuccess: () => toast.success(t('reminders.deleted')), onError: (error) => toast.error(errorMessage(error)) })
  }

  const shown = (message: string | undefined) => (submitted ? message : undefined)

  return (
    <section aria-labelledby="fund-reminder" className="flex flex-col gap-2">
      <h3 id="fund-reminder" className="text-sm font-semibold">
        {t('funds.reminderTitle')}
      </h3>
      <p className="text-sm text-muted">
        {reminder ? t('reminders.summaryRecurring', { amount: formatMoney(reminder.amount ?? 0), day: reminder.dayOfMonth ?? 1 }) : t('funds.reminderNone')}
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.amount')} error={shown(errors.amount)}>
            {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} placeholder="0" />}
          </Field>
          <Field label={t('reminders.formDayOfMonth')} error={shown(errors.day)}>
            {(control) => <Input type="number" min={1} max={31} {...control} value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} />}
          </Field>
        </div>
        <Field label={t('funds.reminderAccount')}>
          {(control) => (
            <Select {...control} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">{t('funds.reminderNoAccount')}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex gap-2 *:flex-1 sm:justify-end sm:*:flex-none">
          {reminder && (
            <Button onClick={() => void deleteReminder()}>
              <Trash2 className="size-4" aria-hidden />
              {t('funds.reminderDelete')}
            </Button>
          )}
          <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
            {t('funds.reminderSave')}
          </Button>
        </div>
      </form>
    </section>
  )
}

function FundDetail({
  fundId,
  manualOnly,
  prefill,
  onPrefillUsed,
  onEdit,
  onDelete,
}: {
  fundId: number
  manualOnly: boolean
  prefill?: BuyPrefill
  onPrefillUsed: () => void
  onEdit: (fund: Fund) => void
  onDelete: (fund: Fund) => void
}) {
  const { t } = useTranslation()
  const fund = useFund(fundId)
  const [editing, setEditing] = useState<FundTrade | null>(null)
  const [round, setRound] = useState(0)

  return (
    <QueryView
      query={fund}
      loading={
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-24" />
          <Skeleton className="h-32" />
        </div>
      }
    >
      {(data) => (
        <div className="flex flex-col gap-5">
          <FundSummary fund={data} manualOnly={manualOnly} />
          <Link
            to={`/funds/${data.id}/insights`}
            className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-xl border border-field-line bg-field px-4 text-sm font-semibold hover:bg-surface-2 max-sm:w-full"
          >
            <ChartLine className="size-4" aria-hidden />
            {t('fundInsights.open')}
          </Link>

          {/* The key starts the form again, empty or filled, whenever what it edits changes. */}
          <TradeForm
            key={editing ? `edit-${editing.id}` : `new-${round}`}
            fund={data}
            editing={editing}
            prefill={editing ? undefined : prefill}
            onDone={() => {
              if (!editing && prefill) onPrefillUsed()
              setEditing(null)
              setRound((value) => value + 1)
            }}
          />

          <TradeHistory fund={data} onEdit={setEditing} />
          <FundHoldings fundId={data.id} />
          <NavSection fund={data} />
          <ReminderSection fund={data} />

          <ModalActions>
            <Button onClick={() => onDelete(data)}>
              <Trash2 className="size-4" aria-hidden />
              {t('funds.deleteFund')}
            </Button>
            <Button onClick={() => onEdit(data)}>
              <Pencil className="size-4" aria-hidden />
              {t('funds.editTitle')}
            </Button>
          </ModalActions>
        </div>
      )}
    </QueryView>
  )
}

export function FundsPage() {
  const { t } = useTranslation()
  const funds = useFunds()
  const accounts = useAccounts()
  const navFetch = useFundNavFetch(funds.data?.funds ?? [])
  const remove = useDeleteFund()
  const dismiss = useDismissNotification()
  const confirm = useConfirm()
  const [form, setForm] = useState<{ fund?: Fund } | null>(null)
  // The open fund and a buy a reminder asked for live in the URL, so a notification can open them.
  const [params, setParams] = useSearchParams()
  const openId = Number(params.get('fund')) || null
  const open = funds.data?.funds.find((fund) => fund.id === openId)
  const notificationKey = params.get('notification')
  const prefill: BuyPrefill | undefined = notificationKey
    ? { amount: Number(params.get('amount')) || undefined, accountId: Number(params.get('account')) || undefined }
    : undefined

  const unavailable = navFetch.data?.unavailable ?? []
  const fetchFailed = navFetch.isError || Boolean(navFetch.data?.error)
  const hasInvestment = accounts.data?.some((account) => account.type === 'INVESTMENT') ?? false

  const close = () => setParams({})

  const deleteFund = async (fund: Fund) => {
    const confirmed = await confirm({
      title: t('funds.deleteTitle'),
      message: t('funds.deleteMessage', { code: fund.code }),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    remove.mutate(fund.id, {
      onSuccess: () => {
        close()
        toast.success(t('funds.deleted'))
      },
      onError: (error) => toast.error(errorMessage(error)),
    })
  }

  const addButton = (
    <Button variant="primary" onClick={() => setForm({})}>
      <Plus className="size-4" aria-hidden />
      {t('funds.add')}
    </Button>
  )

  return (
    <>
      <PageHeader
        title={t('funds.title')}
        description={t('funds.description')}
        actions={
          <>
            {(funds.data?.funds.length ?? 0) > 0 && (
              <Button loading={navFetch.isFetching} onClick={() => void navFetch.refetch()}>
                {!navFetch.isFetching && <RefreshCw className="size-4" aria-hidden />}
                {t('funds.refresh')}
              </Button>
            )}
            {hasInvestment && addButton}
          </>
        }
      />

      <QueryView
        query={funds}
        loading={
          <div className="grid gap-3 md:gap-4 lg:grid-cols-2" aria-busy>
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
        }
      >
        {(data) =>
          data.funds.length === 0 ? (
            <Card>
              <QueryView query={accounts} loading={<Skeleton className="h-32" />}>
                {() =>
                  hasInvestment ? (
                    <EmptyState icon={<ChartLine className="size-6" />} title={t('funds.emptyTitle')} description={t('funds.emptyDescription')} action={addButton} />
                  ) : (
                    <EmptyState
                      icon={<Landmark className="size-6" />}
                      title={t('funds.noAccountTitle')}
                      description={t('funds.noAccountDescription')}
                      action={
                        <Link to="/accounts" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 md:min-h-0">
                          {t('funds.noAccountAction')}
                        </Link>
                      }
                    />
                  )
                }
              </QueryView>
            </Card>
          ) : (
            <div className="flex flex-col gap-3 md:gap-4">
              {fetchFailed && (
                <p role="alert" className="rounded-xl bg-surface-2 px-4 py-3 text-sm">
                  {t('funds.fetchFailed')}
                </p>
              )}
              <Card label={t('funds.totalsTitle')}>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:grid-cols-4">
                  {[
                    { label: t('funds.capital'), value: <span className="tabular">{formatMoney(data.totals.capital)}</span> },
                    { label: t('funds.value'), value: <span className="tabular">{formatMoney(data.totals.value)}</span> },
                    { label: t('funds.unrealized'), value: <Gain amount={data.totals.unrealized} /> },
                    { label: t('funds.realized'), value: <Gain amount={data.totals.realized} /> },
                  ].map((row) => (
                    <div key={row.label} className="min-w-0">
                      <dt className="text-muted">{row.label}</dt>
                      <dd className="text-base font-semibold break-words">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
              <ul className="grid gap-3 md:gap-4 lg:grid-cols-2">
                {data.funds.map((fund) => (
                  <li key={fund.id} className="min-w-0">
                    <Card className="flex h-full flex-col gap-3">
                      <div className="min-w-0">
                        <h2 className="deco-heading text-base font-semibold break-words">{fund.code}</h2>
                        <p className="text-sm break-words text-muted">
                          {fund.name} · {t('funds.accountLine', { name: fund.account.name })}
                        </p>
                      </div>
                      <FundSummary fund={fund} manualOnly={unavailable.includes(fund.code)} />
                      <Button className="mt-auto self-start max-sm:w-full" onClick={() => setParams({ fund: String(fund.id) })}>
                        {t('funds.open')}
                        <span className="sr-only">: {fund.code}</span>
                      </Button>
                    </Card>
                  </li>
                ))}
              </ul>
              <FundAllocationCard funds={data.funds} />
            </div>
          )
        }
      </QueryView>

      <Modal open={open !== undefined} onClose={close} title={open ? `${open.code} · ${open.name}` : ''}>
        {open && (
          <FundDetail
            key={open.id}
            fundId={open.id}
            manualOnly={unavailable.includes(open.code)}
            prefill={prefill}
            onPrefillUsed={() => {
              // Recording the buy is what settles the reminder for this month.
              if (notificationKey) dismiss.mutate(notificationKey, { onError: (error) => toast.error(errorMessage(error)) })
              setParams({ fund: String(open.id) })
            }}
            onEdit={(fund) => setForm({ fund })}
            onDelete={(fund) => void deleteFund(fund)}
          />
        )}
      </Modal>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.fund ? t('funds.editTitle') : t('funds.add')}>
        {form && <FundForm fund={form.fund} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
