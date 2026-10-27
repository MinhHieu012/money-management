import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CSSProperties, ErrorInfo, ReactNode } from 'react'
import { Component, lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AppLayout } from './components/AppLayout'
import { ConfirmProvider } from './components/Modal'
import { EmptyState, ErrorState } from './components/ui'
import { TransactionDialogProvider } from './features/transactions/TransactionDialogProvider'
import i18n from './i18n'
import { useTheme } from './lib/theme'
import { ThemeProvider } from './lib/ThemeProvider'

// Each page is its own chunk, so the charting library only loads with the pages that draw charts.
const AccountsPage = lazy(() => import('./features/accounts/AccountsPage').then((m) => ({ default: m.AccountsPage })))
const BudgetsPage = lazy(() => import('./features/budgets/BudgetsPage').then((m) => ({ default: m.BudgetsPage })))
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const FundsPage = lazy(() => import('./features/funds/FundsPage').then((m) => ({ default: m.FundsPage })))
const FundInsightsPage = lazy(() => import('./features/funds/FundInsightsPage').then((m) => ({ default: m.FundInsightsPage })))
const GoalsPage = lazy(() => import('./features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage })))
const RemindersPage = lazy(() => import('./features/reminders/RemindersPage').then((m) => ({ default: m.RemindersPage })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const StatisticsPage = lazy(() => import('./features/statistics/StatisticsPage').then((m) => ({ default: m.StatisticsPage })))
const TransactionsPage = lazy(() => import('./features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
})

// The API writes notification and error text in the language of the request, so ask again after a switch.
i18n.on('languageChanged', () => void queryClient.invalidateQueries())

/** Last line of defence: a rendering bug shows a message with a way out instead of a blank page. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (this.state.error === null) return this.props.children
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <ErrorState error={this.state.error} onRetry={() => window.location.reload()} />
      </div>
    )
  }
}

function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <EmptyState
      title={t('errors.notFoundTitle')}
      description={t('errors.notFoundDescription')}
      action={
        <Link to="/" className="font-semibold underline underline-offset-4">
          {t('errors.notFoundHome')}
        </Link>
      }
    />
  )
}

// Sonner draws toasts from its own CSS variables; pointing them at the theme tokens keeps
// toasts in step with whichever theme and colour mode is showing.
const tint = (token: string, percent: number) => `color-mix(in srgb, var(--${token}) ${percent}%, var(--pop))`
const TOAST_STYLE = {
  fontFamily: 'var(--font-body)',
  '--border-radius': 'var(--r-control)',
  '--normal-bg': 'var(--pop)',
  '--normal-border': 'var(--line)',
  '--normal-text': 'var(--fg)',
  '--success-bg': tint('income', 12),
  '--success-border': tint('income', 35),
  '--success-text': 'var(--income)',
  '--error-bg': tint('expense', 12),
  '--error-border': tint('expense', 35),
  '--error-text': 'var(--expense)',
  '--warning-bg': tint('warning', 12),
  '--warning-border': tint('warning', 35),
  '--warning-text': 'var(--warning)',
  '--info-bg': tint('muted', 12),
  '--info-border': tint('muted', 35),
  '--info-text': 'var(--fg)',
} as CSSProperties

function ThemedToaster() {
  const { resolved } = useTheme()
  const { t } = useTranslation()
  return (
    <Toaster
      theme={resolved}
      position="top-center"
      richColors
      closeButton
      style={TOAST_STYLE}
      containerAriaLabel={t('notifications.title')}
      toastOptions={{ closeButtonAriaLabel: t('common.close') }}
    />
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <ConfirmProvider>
              <TransactionDialogProvider>
                <Routes>
                  <Route element={<AppLayout />}>
                    <Route index element={<DashboardPage />} />
                    <Route path="transactions" element={<TransactionsPage />} />
                    <Route path="statistics" element={<StatisticsPage />} />
                    <Route path="budgets" element={<BudgetsPage />} />
                    <Route path="accounts" element={<AccountsPage />} />
                    <Route path="goals" element={<GoalsPage />} />
                    <Route path="funds" element={<FundsPage />} />
                    <Route path="funds/:id/insights" element={<FundInsightsPage />} />
                    <Route path="categories" element={<CategoriesPage />} />
                    <Route path="reminders" element={<RemindersPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Routes>
              </TransactionDialogProvider>
            </ConfirmProvider>
          </BrowserRouter>
          <ThemedToaster />
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
