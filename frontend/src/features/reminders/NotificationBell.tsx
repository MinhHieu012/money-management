import clsx from 'clsx'
import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useDismissNotification, useNotifications } from '../../api/hooks'
import type { AppNotification } from '../../api/types'
import { Button, IconButton } from '../../components/ui'
import { useDismiss } from '../../lib/useDismiss'
import { useTransactionDialog } from '../transactions/TransactionDialog'

const SEVERITY_DOT = { info: 'bg-muted', warning: 'bg-warning', danger: 'bg-expense' }
const SEEN_KEY = 'notifiedKeys'

/**
 * Shows a system notification for items the browser has not announced yet.
 * Only works while the app is open in a tab; delivery when it is closed needs Web Push.
 */
function useBrowserNotifications(notifications: AppNotification[] | undefined) {
  useEffect(() => {
    if (!notifications || !('Notification' in window) || Notification.permission !== 'granted') return
    let seen: string[] = []
    try {
      seen = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]') as string[]
    } catch {
      // Start from an empty list.
    }
    const fresh = notifications.filter((n) => !seen.includes(n.key))
    for (const n of fresh) new Notification(n.title, { body: n.message, tag: n.key })
    if (fresh.length) {
      try {
        sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...fresh.map((n) => n.key)]))
      } catch {
        // Worst case the same item is announced again after a reload.
      }
    }
  }, [notifications])
}

/** What to do about a notification: open the budgets, or record the payment or a transaction. */
export function NotificationAction({ notification: n, onAct }: { notification: AppNotification; onAct?: () => void }) {
  const { t } = useTranslation()
  const dismiss = useDismissNotification()
  const openTransaction = useTransactionDialog()
  const navigate = useNavigate()
  const dismissKey = (key: string) => dismiss.mutate(key, { onError: (error) => toast.error(errorMessage(error)) })

  if (n.type === 'BUDGET_ALERT') {
    return (
      <Link to="/budgets" onClick={onAct} className="inline-flex min-h-11 items-center text-sm font-semibold underline md:min-h-0">
        {t('notifications.viewBudgets')}
      </Link>
    )
  }
  if (n.type === 'FUND_PURCHASE') {
    // The funds page opens the buy filled in, and dismisses this notification once it is saved.
    const params = new URLSearchParams({ fund: String(n.data.fundId), amount: String(n.data.amount ?? ''), account: String(n.data.accountId ?? ''), notification: n.key })
    return (
      <Button
        size="sm"
        onClick={() => {
          onAct?.()
          void navigate(`/funds?${params}`)
        }}
      >
        {t('notifications.recordFundBuy')}
      </Button>
    )
  }
  const isPayment = n.type === 'RECURRING_PAYMENT'
  return (
    <Button
      size="sm"
      onClick={() => {
        onAct?.()
        openTransaction({
          defaults: isPayment
            ? {
                type: 'EXPENSE',
                amount: Number(n.data.amount) || undefined,
                categoryId: Number(n.data.categoryId) || undefined,
                note: n.title,
              }
            : undefined,
          // Recording the payment is what settles the reminder for this month.
          onSaved: isPayment ? () => dismissKey(n.key) : undefined,
        })
      }}
    >
      {isPayment ? t('notifications.recordPayment') : t('common.addTransaction')}
    </Button>
  )
}

export function NotificationBell() {
  const { t } = useTranslation()
  const { data, isError } = useNotifications()
  const dismiss = useDismissNotification()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useBrowserNotifications(data)

  useDismiss(containerRef, open, () => setOpen(false))

  const count = data?.length ?? 0
  const dismissKey = (key: string) => dismiss.mutate(key, { onError: (error) => toast.error(errorMessage(error)) })

  return (
    <div ref={containerRef} className="relative">
      <IconButton
        label={count ? t('notifications.titleWithCount', { count }) : t('notifications.title')}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
        className="relative"
      >
        <Bell className="size-5" aria-hidden />
        {count > 0 && (
          <span
            className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-pill bg-expense px-1 text-[10px] leading-4 font-bold text-on-expense"
            aria-hidden
          >
            {count}
          </span>
        )}
      </IconButton>

      {open && (
        <section
          aria-label={t('notifications.title')}
          // Pinned to the screen edges on phones; anchored under the bell from md up.
          className="z-30 max-h-[70dvh] overflow-y-auto rounded-2xl border border-line bg-pop p-2 shadow-pop max-md:fixed max-md:inset-x-3 max-md:top-16 md:absolute md:right-0 md:mt-2 md:w-88"
        >
          <h2 className="px-3 py-2 text-sm font-bold">{t('notifications.title')}</h2>
          {isError && <p className="px-3 py-4 text-sm text-muted">{t('notifications.loadFailed')}</p>}
          {!isError && count === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">{t('notifications.empty')}</p>
          )}
          <ul className="flex flex-col">
            {data?.map((n) => (
              <li key={n.key} className="flex gap-3 rounded-xl px-3 py-3 hover:bg-surface-2">
                <span className={clsx('mt-1.5 size-2 shrink-0 rounded-pill', SEVERITY_DOT[n.severity])} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    <span className="sr-only">{t(`notifications.severity.${n.severity}`)}: </span>
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-sm text-muted">{n.message}</p>
                  <div className="mt-2">
                    <NotificationAction notification={n} onAct={() => setOpen(false)} />
                  </div>
                </div>
                <IconButton label={t('notifications.dismiss', { title: n.title })} onClick={() => dismissKey(n.key)} className="-mt-1 -mr-1">
                  <X className="size-4" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
