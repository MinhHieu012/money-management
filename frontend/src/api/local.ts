import { createLocalApi } from '../../../core/src'
import type { Data, ExcelModule, Persistence } from '../../../core/src'
import type { HoldingsCache } from '../../../core/src/lib/digiwealth'
import type { NavHistoryCache } from '../../../core/src/lib/fmarket'
import type { IndexHistoryCache } from '../../../core/src/lib/kbs'

// The app's API (core/src) with its data kept in this browser: one value in IndexedDB,
// which belongs to this browser on this device. Nothing leaves it.

const DATABASE = 'money-management'
const STORE = 'data'
const KEY = 'current'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB is not available'))
  })
}

/** Runs one read or write and resolves when its transaction has committed. */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error ?? new Error('The data could not be saved'))
      transaction.onabort = () => reject(transaction.error ?? new Error('The data could not be saved'))
    })
  } finally {
    database.close()
  }
}

let askedToPersist = false

const persistence: Persistence = {
  load: async () => (await run<Data | undefined>('readonly', (store) => store.get(KEY))) ?? null,
  save: async (data) => {
    // One record in one transaction: the save either replaces everything or changes nothing.
    await run('readwrite', (store) => store.put(data, KEY))
    if (!askedToPersist) {
      askedToPersist = true
      // Asks the browser not to evict this site's data when the disk runs low. It may say no.
      void navigator.storage?.persist?.().catch(() => false)
    }
  },
}

/** One copy kept under `key`, in the same store as the data but not part of it. */
function kept<T>(key: string) {
  return {
    load: async () => (await run<T | undefined>('readonly', (store) => store.get(key))) ?? null,
    save: async (value: T) => {
      await run('readwrite', (store) => store.put(value, key))
    },
  }
}

// Public figures that can be downloaded again, kept on this device next to the data but not part
// of it, so no backup or restore touches them.

/** The fund portfolio reports (`core/src/lib/digiwealth.ts`). */
export const holdingsStore = kept<HoldingsCache>('fund-holdings')
/** VN-Index and VN30 closes (`core/src/lib/kbs.ts`). */
export const indexHistoryStore = kept<IndexHistoryCache>('index-history')
/** A fund's NAV history from Fmarket (`core/src/lib/fmarket.ts`), one copy per fund code. */
export const navHistoryStore = (code: string) => kept<NavHistoryCache>(`fund-nav-history:${code}`)

export const localApi = createLocalApi({
  persistence,
  // The Excel library is about a megabyte, so it is fetched only when a file is read or written.
  loadExcel: async () => {
    const module = (await import('exceljs')) as unknown as ExcelModule & { default?: ExcelModule }
    return module.default ?? module
  },
})
