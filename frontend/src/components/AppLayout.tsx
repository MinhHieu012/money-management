import clsx from 'clsx'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  BellRing,
  ChartPie,
  ChevronRight,
  Ellipsis,
  LayoutDashboard,
  Moon,
  Plus,
  Settings,
  Sun,
  Tags,
  Wallet,
} from 'lucide-react'
import { Suspense, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useSummary } from '../api/hooks'
import { NotificationBell } from '../features/reminders/NotificationBell'
import { useTransactionDialog } from '../features/transactions/TransactionDialog'
import { formatMonth, monthOf, monthRange, today } from '../lib/date'
import { formatCompact, formatMoney } from '../lib/money'
import { useTheme } from '../lib/theme'
import { Modal } from './Modal'
import { Button, IconButton, Skeleton } from './ui'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

// The four destinations used every day. On phones they are the bottom bar; the rest sit behind "Thêm".
const PRIMARY: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/transactions', label: 'Giao dịch', icon: ArrowLeftRight },
  { to: '/statistics', label: 'Thống kê', icon: ChartPie },
  { to: '/budgets', label: 'Ngân sách', icon: Wallet },
]
const SECONDARY: NavItem[] = [
  { to: '/reminders', label: 'Nhắc nhở', icon: BellRing },
  { to: '/categories', label: 'Danh mục', icon: Tags },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
]

// Sidebar grouping: looking at money, planning it, setting the app up.
const NAV_GROUPS = [
  { label: 'Theo dõi', items: PRIMARY.slice(0, 3) },
  { label: 'Kế hoạch', items: [PRIMARY[3], SECONDARY[0]] },
  { label: 'Thiết lập', items: SECONDARY.slice(1) },
]

/** This month's balance, always in view at the bottom of the full sidebar. */
function MonthBalance() {
  const month = monthOf(today())
  const { data } = useSummary(monthRange(month))
  if (!data) return null
  return (
    <div className="mt-auto hidden rounded-2xl bg-surface-2 p-4 xl:block">
      <p className="text-xs text-muted">Số dư {formatMonth(month).toLowerCase()}</p>
      <p className="tabular mt-1 text-lg font-bold">
        {data.balance < 0 ? '− ' : ''}
        {formatMoney(Math.abs(data.balance))}
      </p>
      <p className="tabular mt-2 flex justify-between gap-2 text-xs text-muted">
        <span>Thu {formatCompact(data.income)}</span>
        <span>Chi {formatCompact(data.expense)}</span>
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
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-24 flex-col gap-5 border-r border-line bg-surface px-2 py-4 md:flex xl:w-60 xl:gap-6 xl:p-4">
      <Logo className="justify-center xl:justify-start xl:px-2" />
      <nav aria-label="Điều hướng chính" className="flex flex-col gap-3 overflow-y-auto xl:gap-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <p className="hidden px-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase xl:block">
              {group.label}
            </p>
            {group.items.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  clsx(
                    'group relative flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center text-xs whitespace-nowrap transition xl:flex-row xl:gap-3 xl:px-3 xl:text-sm',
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
                      <span className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-accent xl:block" aria-hidden />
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
                    {label}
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
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const inMore = SECONDARY.some((item) => pathname.startsWith(item.to))

  const tab = (active: boolean) =>
    clsx(
      'flex min-h-16 flex-col items-center justify-center gap-0.5 py-1 text-xs',
      active ? 'font-semibold text-fg' : 'font-medium text-muted',
    )
  const pill = (active: boolean) =>
    clsx('inline-flex size-9 items-center justify-center rounded-xl', active && 'bg-accent text-accent-fg')

  return (
    <>
      <nav
        aria-label="Điều hướng chính"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {PRIMARY.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => tab(isActive)}>
            {({ isActive }) => (
              <>
                <span className={pill(isActive)} aria-hidden>
                  <Icon className="size-5" />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => setMoreOpen(true)} className={tab(inMore)}>
          <span className={pill(inMore)} aria-hidden>
            <Ellipsis className="size-5" />
          </span>
          Thêm
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Thêm">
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
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </NavLink>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}

export function AppLayout() {
  const { resolved, setTheme } = useTheme()
  const openTransaction = useTransactionDialog()

  return (
    <div className="min-h-dvh md:pl-24 xl:pl-60">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        Bỏ qua điều hướng
      </a>

      <Sidebar />

      <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-bg/90 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur md:gap-2 md:px-6 md:py-3">
        <Logo className="md:hidden" />
        <div className="flex-1" />
        <Button variant="primary" className="max-md:hidden" onClick={() => openTransaction()}>
          <Plus className="size-4" aria-hidden />
          Thêm giao dịch
        </Button>
        <NotificationBell />
        <IconButton
          label={resolved === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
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
        aria-label="Thêm giao dịch"
        onClick={() => openTransaction()}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 inline-flex size-14 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg transition active:scale-95 md:hidden"
      >
        <Plus className="size-7" aria-hidden />
      </button>

      <BottomNav />
    </div>
  )
}
