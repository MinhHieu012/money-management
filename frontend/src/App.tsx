import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ErrorInfo, ReactNode } from 'react'
import { Component, lazy } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AppLayout } from './components/AppLayout'
import { ConfirmProvider } from './components/Modal'
import { EmptyState, ErrorState } from './components/ui'
import { TransactionDialogProvider } from './features/transactions/TransactionDialogProvider'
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
  return (
    <EmptyState
      title="Không tìm thấy trang"
      description="Đường dẫn này không tồn tại."
      action={
        <Link to="/" className="font-semibold underline underline-offset-4">
          Về trang tổng quan
        </Link>
      }
    />
  )
}

function ThemedToaster() {
  const { resolved } = useTheme()
  return <Toaster theme={resolved} position="top-center" richColors closeButton />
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
