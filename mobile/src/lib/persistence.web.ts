import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Data, Persistence } from '../../../core/src'
import type { HoldingsCache } from '../../../core/src/lib/digiwealth'
import type { NavHistoryCache } from '../../../core/src/lib/fmarket'
import type { IndexHistoryCache } from '../../../core/src/lib/kbs'

// The browser build is a development convenience (the real web app is `frontend/`), so the
// data simply goes in the browser's local storage.
const KEY = 'money-management-data'

export const persistence: Persistence = {
  load: async () => {
    const text = await AsyncStorage.getItem(KEY)
    return text === null ? null : (JSON.parse(text) as Data)
  },
  save: (data) => AsyncStorage.setItem(KEY, JSON.stringify(data)),
}

const HOLDINGS_KEY = 'money-management-fund-holdings'

/** The fund portfolio reports, next to the data but not part of it (see `persistence.ts`). */
export const holdingsStore = {
  load: async () => {
    const text = await AsyncStorage.getItem(HOLDINGS_KEY)
    return text === null ? null : (JSON.parse(text) as HoldingsCache)
  },
  save: (cache: HoldingsCache) => AsyncStorage.setItem(HOLDINGS_KEY, JSON.stringify(cache)),
}

function kept<T>(key: string) {
  return {
    load: async () => {
      const text = await AsyncStorage.getItem(key)
      return text === null ? null : (JSON.parse(text) as T)
    },
    save: (value: T) => AsyncStorage.setItem(key, JSON.stringify(value)),
  }
}

/** The index closes and each fund's NAV history, next to the data but not part of it. */
export const indexHistoryStore = kept<IndexHistoryCache>('money-management-index-history')
export const navHistoryStore = (code: string) => kept<NavHistoryCache>(`money-management-fund-nav-history:${code}`)
