import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { useReminders } from '../api/hooks'
import { OverlayHost } from '../components/overlay'
import i18n, { initI18n } from '../i18n'
import { syncReminderNotifications } from '../lib/notifications'
import { loadPrefs } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { ThemeProvider } from '../lib/ThemeProvider'

void SplashScreen.preventAutoHideAsync()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The API is on the device: an answer is final, and a storage failure does not fix itself.
      retry: false,
      staleTime: 30_000,
    },
    // A write is never repeated on its own: a retry could save the same transaction twice.
    mutations: { retry: false },
  },
})

// The API writes notification and error text in the language it is asked in.
i18n.on('languageChanged', () => void queryClient.invalidateQueries())

/** Keeps the phone's scheduled notifications in step with the reminders. */
function useReminderNotificationSync() {
  const { data } = useReminders()
  useEffect(() => {
    if (data) void syncReminderNotifications(data)
  }, [data])
}

function Shell() {
  const { t } = useTranslation()
  const { c, resolved } = useTheme()
  useReminderNotificationSync()

  // Coming back to the app refreshes what is on screen, like a browser tab regaining focus.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'))
    return () => subscription.remove()
  }, [])

  return (
    <NavigationThemeProvider
      value={{
        dark: resolved === 'dark',
        colors: { primary: c.fg, background: c.bg, card: c.surface, text: c.fg, border: c.line, notification: c.expense },
        fonts: DefaultTheme.fonts,
      }}
    >
      <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />
      <OverlayHost>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.fg,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: c.bg },
          }}
        >
          {/* The title is what a back button leading here is called. */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('nav.dashboard') }} />
          <Stack.Screen name="transaction" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="notifications" options={{ title: t('notifications.title') }} />
          <Stack.Screen name="budgets" options={{ title: t('nav.budgets') }} />
          <Stack.Screen name="more" options={{ title: t('nav.more') }} />
          <Stack.Screen name="categories" options={{ title: t('categories.title') }} />
          <Stack.Screen name="accounts" options={{ title: t('accounts.title') }} />
          <Stack.Screen name="goals" options={{ title: t('goals.title') }} />
          <Stack.Screen name="goal" options={{ title: t('goals.title') }} />
          <Stack.Screen name="funds" options={{ title: t('m.funds.title') }} />
          <Stack.Screen name="fund" options={{ title: t('m.funds.title') }} />
          <Stack.Screen name="fund-insights" options={{ title: t('fundInsights.open') }} />
          <Stack.Screen name="reminders" options={{ title: t('reminders.title') }} />
          <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
          <Stack.Screen name="data" options={{ title: t('m.nav.data') }} />
          <Stack.Screen name="bank-notifications" options={{ title: t('m.bank.title') }} />
        </Stack>
      </OverlayHost>
    </NavigationThemeProvider>
  )
}

export default function RootLayout() {
  const [ready, setReady] = useState(false)

  // The splash screen stays up until the saved language and theme are known, so nothing flashes.
  useEffect(() => {
    void loadPrefs().then(() => {
      initI18n()
      setReady(true)
      void SplashScreen.hideAsync()
    })
  }, [])

  if (!ready) return null
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <Shell />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}
