import { SQLiteStorage } from 'expo-sqlite/kv-store'
import type { Data, Persistence } from '../../../core/src'
import type { HoldingsCache } from '../../../core/src/lib/digiwealth'

// Where the money data lives: a SQLite database in the
// app's private storage on the phone. It is not synced anywhere and goes away when the app
// is uninstalled, which is why Settings recommends exporting a backup.
// `persistence.web.ts` is the browser version.

const storage = new SQLiteStorage('money-management')
const KEY = 'data'

export const persistence: Persistence = {
  // A save that cannot be read is an error, never "no data": starting fresh would write the
  // defaults over whatever is there.
  load: async () => {
    const text = await storage.getItemAsync(KEY)
    return text === null ? null : (JSON.parse(text) as Data)
  },
  // One row replaced in one SQLite statement, so a save is all or nothing.
  save: (data) => storage.setItemAsync(KEY, JSON.stringify(data)),
}

const HOLDINGS_KEY = 'fundHoldings'

/**
 * The fund portfolio reports (`core/src/lib/digiwealth.ts`), in the same SQLite database as the
 * data but not part of it: public figures that can be downloaded again, so no backup or restore
 * touches them.
 */
export const holdingsStore = {
  load: async () => {
    const text = await storage.getItemAsync(HOLDINGS_KEY)
    return text === null ? null : (JSON.parse(text) as HoldingsCache)
  },
  save: (cache: HoldingsCache) => storage.setItemAsync(HOLDINGS_KEY, JSON.stringify(cache)),
}
