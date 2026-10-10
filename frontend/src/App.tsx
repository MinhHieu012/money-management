import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ErrorInfo, ReactNode } from 'react'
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
const BudgetsPage = lazy(() => import('./features/budgets/BudgetsPage').then((m) => ({ default: m.BudgetsPage })))
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const RemindersPage = lazy(() => import('./features/reminders/RemindersPage').then((m) => ({ default: m.RemindersPage })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const StatisticsPage = lazy(() => import('./features/statistics/StatisticsPage').then((m) => ({ default: m.StatisticsPage })))
const TransactionsPage = lazy(() => import('./features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
})

// The server writes notification and error text in the language of the request, so ask again after a switch.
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

function ThemedToaster() {
  const { resolved } = useTheme()
  const { t } = useTranslation()
  return (
    <Toaster
      theme={resolved}
      position="top-center"
      richColors
      closeButton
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
