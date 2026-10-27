import type { UseQueryResult } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Inbox, RefreshCw } from 'lucide-react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes } from 'react'
import { createElement, useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { errorMessage } from '../api/client'
import type { TransactionType } from '../api/types'
import type { TranslationKey } from '../i18n'
import { categoryIconOf } from '../lib/categoryIcons'
import { formatNumber, formatPercent, formatSigned, parseDecimalInput, parseMoneyInput } from '../lib/money'

// Small building blocks shared by every page. They are thin wrappers over native
// elements, so keyboard and screen-reader behaviour comes from the browser.

const BUTTON_VARIANTS = {
  primary: 'border border-accent-edge bg-accent text-accent-fg hover:brightness-95',
  secondary: 'border border-field-line bg-field text-fg hover:bg-surface-2',
  ghost: 'text-fg hover:bg-surface-2',
  danger: 'bg-expense text-on-expense hover:brightness-95',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_VARIANTS
  size?: 'sm' | 'md'
  loading?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50',
        // 44px tall on touch screens; the compact size only applies from md up.
        size === 'sm' ? 'h-11 px-3 text-sm md:h-9' : 'h-11 px-4 text-sm',
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {loading && <RefreshCw className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/** A square button that shows only an icon; `label` is what assistive tech reads. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted md:size-10 transition hover:bg-surface-2 hover:text-fg disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

// text-base on phones: iOS Safari zooms the page when a focused field has text under 16px.
const CONTROL =
  'h-11 w-full rounded-xl border border-field-line bg-field px-3 text-base text-fg md:text-sm placeholder:text-muted disabled:opacity-60 aria-[invalid=true]:border-expense'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(CONTROL, className)} {...props} />
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(CONTROL, 'pr-8', className)} {...props}>
      {children}
    </select>
  )
}

interface MoneyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | undefined
  onChange: (value: number | undefined) => void
  ref?: Ref<HTMLInputElement>
}

/** A text field that shows thousands separators while typing and reports an integer. */
export function MoneyInput({ value, onChange, className, ...props }: MoneyInputProps) {
  return (
    <div className="relative">
      <input
        inputMode="numeric"
        autoComplete="off"
        className={clsx(CONTROL, 'tabular pr-8', className)}
        value={value === undefined ? '' : formatNumber(value)}
        onChange={(event) => onChange(parseMoneyInput(event.target.value))}
        {...props}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted" aria-hidden>
        đ
      </span>
    </div>
  )
}

interface DecimalInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'defaultValue'> {
  /** The starting value; remount the field (`key`) to start again */
  initial?: number
  /** Decimals allowed */
  places: number
  /** The number typed, undefined when empty, NaN when it has too many decimals or is not a number */
  onChange: (value: number | undefined) => void
}

/** A text field for a number with decimals, written with a comma or a dot. */
export function DecimalInput({ initial, places, onChange, className, ...props }: DecimalInputProps) {
  // What was typed is kept as typed, so "100," survives until the next digit.
  const [text, setText] = useState(initial === undefined ? '' : String(initial))
  return (
    <input
      inputMode="decimal"
      autoComplete="off"
      className={clsx(CONTROL, 'tabular', className)}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
        onChange(parseDecimalInput(event.target.value, places))
      }}
      {...props}
    />
  )
}

interface FieldProps {
  label: string
  error?: string
  hint?: string
  className?: string
  /** Receives the ids to wire the control to its label and messages */
  children: (control: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode
}

/** Label, control and validation message, connected for assistive tech. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId()
  const messageId = `${id}-message`
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? messageId : undefined })}
      {error ? (
        <p id={messageId} role="alert" className="text-sm text-expense">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** A row of mutually exclusive choices, built on radio inputs so arrow keys work. */
export function Segmented<T extends string>({ label, options, value, onChange, className }: SegmentedProps<T>) {
  const name = useId()
  return (
    <fieldset className={clsx('inline-flex max-w-full min-w-0 overflow-x-auto rounded-xl bg-surface-2 p-1', className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="relative flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg px-3 py-1.5 text-sm md:min-h-0 font-medium whitespace-nowrap text-muted transition has-checked:bg-surface has-checked:text-fg has-checked:shadow-control has-focus-visible:outline-2 has-focus-visible:outline-ring"
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}

/** A panel. Give it a `label` when it has no heading of its own, so it is a named region. */
export function Card({ className, label, children }: { className?: string; label?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={clsx('@container panel min-w-0 rounded-2xl border p-4 md:p-5', className)}>
      {children}
    </section>
  )
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="deco-heading text-base font-semibold">{children}</h2>
      {action}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3 md:mb-6">
      <div>
        <h1 className="deco-title text-xl font-bold md:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div>}
    </header>
  )
}

interface RichProps {
  i18nKey: TranslationKey
  values?: Record<string, string | number>
  count?: number
}

/**
 * A translated sentence with an emphasised part: `<b>…</b>` in the translation becomes bold.
 * Values are escaped before the markup is read, so a name like "<3 Coffee" cannot break it.
 */
export function Rich({ i18nKey, values, count }: RichProps) {
  return (
    <Trans
      // The prop above already limits callers to real keys. Letting Trans re-derive its own
      // types from the whole key union exceeds what TypeScript can represent (TS2590).
      i18nKey={i18nKey as never}
      values={values}
      count={count}
      tOptions={{ interpolation: { escapeValue: true } }}
      shouldUnescape
      components={{ b: <strong className="text-fg" /> }}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-xl bg-surface-2', className)} aria-hidden />
}

/** A category's icon drawn in its colour on a 15% wash of it; an emoji from before icons is shown as it is. */
export function CategoryIcon({ icon, color, className }: { icon: string; color: string; className?: string }) {
  const Icon = categoryIconOf(icon)
  return (
    <span
      className={clsx('inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-lg', className)}
      style={{ backgroundColor: `${color}26`, color }}
      aria-hidden
    >
      {Icon ? createElement(Icon, { className: 'size-[1.1em]' }) : icon}
    </span>
  )
}

/** An amount with its sign and an arrow, so income and expense differ by more than colour. */
export function SignedAmount({ type, amount, className }: { type: TransactionType; amount: number; className?: string }) {
  const { t } = useTranslation()
  const Icon = type === 'INCOME' ? ArrowDownLeft : ArrowUpRight
  return (
    <span
      className={clsx(
        'tabular inline-flex items-center gap-1 font-semibold whitespace-nowrap',
        type === 'INCOME' ? 'text-income' : 'text-expense',
        className,
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{type === 'INCOME' ? t('common.incomeShort') : t('common.expenseShort')}</span>
      {formatSigned(type, amount)}
    </span>
  )
}

const PROGRESS_COLORS = { ok: 'bg-income', warning: 'bg-warning', exceeded: 'bg-expense' }

interface ProgressBarProps {
  percent: number
  status: keyof typeof PROGRESS_COLORS
  label: string
  /** A mark across the bar, such as where an even pace would be today; say the same in text next to it */
  marker?: number
}

export function ProgressBar({ percent, status, label, marker }: ProgressBarProps) {
  return (
    <div className="relative">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(percent))}
        aria-valuetext={formatPercent(percent)}
        className="h-2 w-full overflow-hidden rounded-pill bg-surface-2"
      >
        <div className={clsx('h-full rounded-pill transition-all', PROGRESS_COLORS[status])} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      {marker !== undefined && (
        <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-pill bg-fg" style={{ left: `${Math.min(100, marker)}%` }} aria-hidden />
      )}
    </div>
  )
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="mb-1 inline-flex size-12 items-center justify-center rounded-pill bg-surface-2 text-muted" aria-hidden>
        {icon ?? <Inbox className="size-6" />}
      </span>
      <p className="font-semibold">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="mb-1 inline-flex size-12 items-center justify-center rounded-pill bg-surface-2 text-expense" aria-hidden>
        <AlertTriangle className="size-6" />
      </span>
      <p className="font-semibold">{t('errors.loadFailed')}</p>
      <p className="max-w-sm text-sm text-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button className="mt-3" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden />
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

interface QueryViewProps<T> {
  query: UseQueryResult<T>
  /** Shown while the first response is on its way */
  loading: ReactNode
  children: (data: T) => ReactNode
}

/** Renders the loading, error or loaded state of a query, so no page forgets one of them. */
export function QueryView<T>({ query, loading, children }: QueryViewProps<T>) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  return <>{loading}</>
}
