import clsx from 'clsx'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  BellRing,
  ChartLine,
  ChartPie,
  Check,
  ChevronRight,
  Ellipsis,
  Landmark,
  Languages,
  LayoutDashboard,
  Moon,
  Plus,
  Settings,
  Sun,
  Tags,
  Target,
  Wallet,
} from 'lucide-react'
import { Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useSummary } from '../api/hooks'
import { NotificationBell } from '../features/reminders/NotificationBell'
import { useTransactionDialog } from '../features/transactions/TransactionDialog'
import type { Language, TranslationKey } from '../i18n'
import { LANGUAGES, setLanguage } from '../i18n'
import { formatMonthInline, monthOf, monthRange, today } from '../lib/date'
import { formatCompact, formatMoney } from '../lib/money'
import { useTheme } from '../lib/theme'
import { useDismiss } from '../lib/useDismiss'
import { Modal } from './Modal'
import { Button, IconButton, Skeleton } from './ui'

// Sidebar grouping: looking at money, planning it, setting the app up.
const GROUPS = ['nav.groupTrack', 'nav.groupPlan', 'nav.groupSetup'] as const

interface NavItem {
  to: string
  label: TranslationKey
  icon: LucideIcon
  group: (typeof GROUPS)[number]
}

// The four destinations used every day. On phones they are the bottom bar; the rest sit behind "more".
const PRIMARY: NavItem[] = [
  { to: '/', label: 'nav.dashboard', icon: LayoutDashboard, group: 'nav.groupTrack' },
  { to: '/transactions', label: 'nav.transactions', icon: ArrowLeftRight, group: 'nav.groupTrack' },
  { to: '/statistics', label: 'nav.statistics', icon: ChartPie, group: 'nav.groupTrack' },
  { to: '/budgets', label: 'nav.budgets', icon: Wallet, group: 'nav.groupPlan' },
]
const SECONDARY: NavItem[] = [
  { to: '/accounts', label: 'nav.accounts', icon: Landmark, group: 'nav.groupPlan' },
  { to: '/goals', label: 'nav.goals', icon: Target, group: 'nav.groupPlan' },
  { to: '/funds', label: 'nav.funds', icon: ChartLine, group: 'nav.groupPlan' },
  { to: '/reminders', label: 'nav.reminders', icon: BellRing, group: 'nav.groupPlan' },
  { to: '/categories', label: 'nav.categories', icon: Tags, group: 'nav.groupSetup' },
  { to: '/settings', label: 'nav.settings', icon: Settings, group: 'nav.groupSetup' },
]

const NAV_GROUPS = GROUPS.map((label) => ({ label, items: [...PRIMARY, ...SECONDARY].filter((item) => item.group === label) }))

/** This month's balance, always in view at the bottom of the full sidebar. */
function MonthBalance() {
  const { t } = useTranslation()
  const month = monthOf(today())
  const { data } = useSummary(monthRange(month))
  if (!data) return null
  return (
    <div className="mt-auto hidden rounded-2xl bg-surface-2 p-4 xl:block">
      <p className="text-xs text-muted">{t('nav.monthBalance', { month: formatMonthInline(month) })}</p>
      <p className="tabular mt-1 text-lg font-bold">
        {data.balance < 0 ? '− ' : ''}
        {formatMoney(Math.abs(data.balance))}
      </p>
      <p className="tabular mt-2 flex justify-between gap-2 text-xs text-muted">
        <span>{t('nav.monthIncome', { amount: formatCompact(data.income) })}</span>
        <span>{t('nav.monthExpense', { amount: formatCompact(data.expense) })}</span>
      </p>
    </div>
  )
}

function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx('flex items-center gap-2 text-lg font-bold', className)}>
      <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent text-accent-fg" aria-hidden>
        <Wallet className="size-5" />
      </span>
      <span className="md:max-xl:sr-only">Money</span>
    </span>
  )
}

/**
 * Tablet (md): a narrow rail with the icon above its label.
 * Desktop (xl): the full sidebar with group headings and the month balance.
 */
function Sidebar() {
  const { t } = useTranslation()
  return (
    <aside className="fixed inset-y-0 left-0 z-30 panel hidden w-24 flex-col gap-5 border-r px-1 py-4 md:flex xl:w-60 xl:gap-6 xl:p-4">
      <Logo className="justify-center xl:justify-start xl:px-2" />
      <nav aria-label={t('nav.main')} className="flex flex-col gap-3 overflow-y-auto xl:gap-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <p className="hidden px-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase xl:block">
              {t(group.label)}
            </p>
            {group.items.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  clsx(
                    // The rail gives a label its full width: a 12-letter one in a monospace theme needs 87 of the 96px.
                    'group relative flex flex-col items-center gap-1 rounded-xl py-2 text-center text-xs whitespace-nowrap transition xl:flex-row xl:gap-3 xl:px-3 xl:text-sm',
                    isActive
                      ? 'font-semibold text-fg xl:bg-surface-2'
                      : 'font-medium text-muted hover:bg-surface-2 hover:text-fg',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {/* The current page is bold as well as marked, so it does not rely on colour alone. */}
                    {isActive && (
                      <span className="absolute inset-y-2 left-0 hidden w-1 rounded-pill bg-fg xl:block" aria-hidden />
                    )}
                    <span
                      className={clsx(
                        'inline-flex size-9 items-center justify-center rounded-xl transition xl:size-8 xl:rounded-lg',
                        isActive ? 'bg-accent text-accent-fg' : 'group-hover:text-fg',
                      )}
                      aria-hidden
                    >
                      <Icon className="size-[18px]" />
                    </span>
                    {t(label)}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <MonthBalance />
    </aside>
  )
}

/** Phone navigation: four destinations and a "more" sheet, within thumb reach and above the home indicator. */
function BottomNav() {
  const { t } = useTranslation()
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const inMore = SECONDARY.some((item) => pathname.startsWith(item.to))

  const tab = (active: boolean) =>
    clsx(
      // Equal widths while the labels are short; a longer label ("Transactions") takes the room it needs from the others.
      'flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs whitespace-nowrap',
      active ? 'font-semibold text-fg' : 'font-medium text-muted',
    )
  const pill = (active: boolean) =>
    clsx('inline-flex size-9 items-center justify-center rounded-xl', active && 'bg-accent text-accent-fg')

  return (
    <>
      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 panel z-30 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {PRIMARY.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => tab(isActive)}>
            {({ isActive }) => (
              <>
                <span className={pill(isActive)} aria-hidden>
                  <Icon className="size-5" />
                </span>
                {t(label)}
              </>
            )}
          </NavLink>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => setMoreOpen(true)} className={tab(inMore)}>
          <span className={pill(inMore)} aria-hidden>
            <Ellipsis className="size-5" />
          </span>
          {t('nav.more')}
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title={t('nav.more')}>
        <ul className="-mx-2 flex flex-col">
          {SECONDARY.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  clsx(
                    'flex min-h-14 items-center gap-3 rounded-xl px-2 text-base transition hover:bg-surface-2',
                    isActive ? 'font-semibold' : 'font-medium',
                  )
                }
              >
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-surface-2" aria-hidden>
                  <Icon className="size-5" />
                </span>
                <span className="flex-1">{t(label)}</span>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </NavLink>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}

/**
 * The language menu: a button in the header that opens a small panel, styled like the
 * notification list. Each language is listed by its own name, so it reads the same
 * whatever the interface shows. The current name sits next to the icon from `md` up.
 */
function LanguageMenu() {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  useDismiss(containerRef, open, () => setOpen(false))
  const current = i18n.language as Language

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t('language.label')}
        title={t('language.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-medium whitespace-nowrap text-muted transition hover:bg-surface-2 hover:text-fg md:h-10"
      >
        <Languages className="size-5" aria-hidden />
        <span className="max-md:hidden">{LANGUAGES[current]}</span>
      </button>

      {open && (
        <ul
          role="menu"
          aria-label={t('language.label')}
          className="absolute right-0 z-30 mt-2 flex w-44 flex-col rounded-2xl border border-line bg-pop p-2 shadow-pop"
        >
          {(Object.keys(LANGUAGES) as Language[]).map((code) => (
            <li key={code} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={code === current}
                lang={code}
                onClick={() => {
                  setLanguage(code)
                  setOpen(false)
                }}
                className={clsx(
                  'flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition hover:bg-surface-2 md:min-h-10',
                  code === current ? 'font-semibold text-fg' : 'font-medium text-muted hover:text-fg',
                )}
              >
                {LANGUAGES[code]}
                {code === current && <Check className="size-4" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AppLayout() {
  const { t } = useTranslation()
  const { resolved, setMode } = useTheme()
  const openTransaction = useTransactionDialog()

  return (
    <div className="min-h-dvh md:pl-24 xl:pl-60">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-pop focus:px-3 focus:py-2"
      >
        {t('nav.skip')}
      </a>

      <Sidebar />

      <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-bg/90 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur md:gap-2 md:px-6 md:py-3">
        <Logo className="md:hidden" />
        <div className="flex-1" />
        <Button variant="primary" className="max-md:hidden" onClick={() => openTransaction()}>
          <Plus className="size-4" aria-hidden />
          {t('common.addTransaction')}
        </Button>
        <NotificationBell />
        <LanguageMenu />
        <IconButton
          label={resolved === 'dark' ? t('nav.themeToLight') : t('nav.themeToDark')}
          onClick={() => setMode(resolved === 'dark' ? 'light' : 'dark')}
        >
          {resolved === 'dark' ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
        </IconButton>
      </header>

      {/* The bottom padding on phones leaves room for the nav bar and the add button, so neither hides the last row. */}
      <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-4 pb-40 md:px-6 md:py-6">
        <Suspense fallback={<Skeleton className="h-64" />}>
          <Outlet />
        </Suspense>
      </main>

      <button
        type="button"
        aria-label={t('common.addTransaction')}
        onClick={() => openTransaction()}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 inline-flex size-14 items-center justify-center rounded-pill border border-accent-edge bg-accent text-accent-fg shadow-float transition active:scale-95 md:hidden"
      >
        <Plus className="size-7" aria-hidden />
      </button>

      <BottomNav />
    </div>
  )
}
