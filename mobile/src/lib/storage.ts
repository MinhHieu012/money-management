import AsyncStorage from '@react-native-async-storage/async-storage'

// Interface preferences. The money data is kept separately, by the API (see persistence.ts).
// Nothing stored is sensitive, so plain AsyncStorage is enough; a token would go in secure storage.
const KEYS = ['language', 'uiTheme', 'colorMode', 'lastPaymentMethodId', 'deviceNotifications', 'qrBankApp', 'qrAccountId', 'setupGuideHidden', 'setupBalanceSaved', 'discoverHidden'] as const
export type PrefKey = (typeof KEYS)[number]

const cache: Partial<Record<PrefKey, string>> = {}

/** Reads every preference once at startup, so the rest of the app can read them synchronously. */
export async function loadPrefs(): Promise<void> {
  try {
    for (const [key, value] of await AsyncStorage.multiGet(KEYS)) {
      if (value !== null) cache[key as PrefKey] = value
    }
  } catch {
    // Storage can fail; the defaults apply for this session.
  }
}

export function getPref(key: PrefKey): string | undefined {
  return cache[key]
}

export function setPref(key: PrefKey, value: string | null): void {
  if (value === null) delete cache[key]
  else cache[key] = value
  // The choice still applies for this session when the write fails.
  void (value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, value)).catch(() => {})
}
