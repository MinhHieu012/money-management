import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Transaction } from '../../api/types'
import { CategoryIcon, SignedAmount } from '../../components/ui'
import { formatDate, formatDayShort } from '../../lib/date'

interface TransactionItemProps {
  transaction: Transaction
  /** Leave the date out when the list is already grouped under date headings */
  hideDate?: boolean
  /** Makes the row a button that opens the transaction */
  onOpen?: () => void
  /** Extra controls after the row, e.g. edit and delete on wide screens */
  actions?: ReactNode
}

/** One transaction as a list row: icon, title, where and when, signed amount. */
export function TransactionItem({ transaction: t, hideDate, onOpen, actions }: TransactionItemProps) {
  const { t: translate } = useTranslation()
  const title = t.note || t.category.name
  const time = t.time ? ` ${t.time}` : ''
  const details = (
    <>
      <CategoryIcon icon={t.category.icon} color={t.category.color} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium break-words sm:line-clamp-1">{title}</span>
        <span className="block truncate text-sm text-muted">
          {t.category.name}
          {hideDate ? (
            t.time && ` · ${t.time}`
          ) : (
            <>
              {/* Day and month are enough on a phone; the full date and time need more room. */}
              <span className="sm:hidden"> · {formatDayShort(t.date)}</span>
              <span className="max-sm:hidden">
                {' '}
                · {formatDate(t.date)}
                {time}
              </span>
            </>
          )}
          {/* The payment method is the first thing to go when the row runs out of room. */}
          <span className="max-sm:hidden"> · {t.paymentMethod.name}</span>
          {t.account && <span className="max-sm:hidden"> · {t.account.name}</span>}
        </span>
      </span>
      <SignedAmount type={t.type} amount={t.amount} />
    </>
  )

  return (
    <li className="group flex items-center gap-1">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={translate('transactions.viewItem', { title })}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-surface-2"
        >
          {details}
        </button>
      ) : (
        <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-2">{details}</div>
      )}
      {actions}
    </li>
  )
}
