import clsx from 'clsx'
import { AlertTriangle, CircleCheck, OctagonAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Budget } from '../../api/types'
import { CategoryIcon, ProgressBar } from '../../components/ui'
import { formatMoney, formatNumber, formatPercent } from '../../lib/money'

const STATUS = {
  ok: { icon: CircleCheck, className: 'text-income' },
  warning: { icon: AlertTriangle, className: 'text-warning' },
  exceeded: { icon: OctagonAlert, className: 'text-expense' },
}

/** A budget with its progress bar and a status that is spelled out, not just coloured. */
export function BudgetRow({ budget, actions }: { budget: Budget; actions?: ReactNode }) {
  const { t } = useTranslation()
  const name = budget.category?.name ?? t('budgets.overallName')
  const statusText =
    budget.status === 'exceeded'
      ? t('budgets.statusExceeded', { amount: formatMoney(-budget.remaining) })
      : budget.status === 'warning'
        ? t('budgets.statusWarning', { percent: formatPercent(budget.percent), amount: formatMoney(budget.remaining) })
        : t('budgets.statusOk', { amount: formatMoney(budget.remaining) })
  const { icon: StatusIcon, className } = STATUS[budget.status]
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-3">
        <CategoryIcon icon={budget.category?.icon ?? '🧮'} color={budget.category?.color ?? '#64748B'} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p className="tabular text-sm text-muted">
            {formatNumber(budget.spent)} / {formatMoney(budget.amount)}
          </p>
        </div>
        <span className={clsx('tabular text-sm font-bold', className)}>{formatPercent(budget.percent)}</span>
      </div>
      <ProgressBar percent={budget.percent} status={budget.status} label={t('budgets.progressLabel', { name })} marker={budget.pace?.expectedPercent} />
      {/* Actions share the status line, so the name keeps the full width of the first line on a phone. */}
      <div className="flex items-center justify-between gap-2">
        <p className={clsx('flex items-center gap-1.5 text-sm font-medium', className)}>
          <StatusIcon className="size-4 shrink-0" aria-hidden />
          {statusText}
        </p>
        {actions && <div className="-my-1 flex shrink-0">{actions}</div>}
      </div>
      {budget.pace && budget.remaining > 0 && (
        <p className="text-sm text-muted">
          {t('budgets.paceLine', { count: budget.pace.daysLeft, amount: formatMoney(budget.pace.dailyAllowance) })}
          <span className="sr-only">. {t('budgets.paceMarker', { percent: formatPercent(budget.pace.expectedPercent) })}</span>
        </p>
      )}
    </li>
  )
}
