import { createLocalApi } from '../../../core/src'
import type { Data, ExcelModule, Persistence } from '../../../core/src'
import type { HoldingsCache } from '../../../core/src/lib/digiwealth'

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

const HOLDINGS_KEY = 'fund-holdings'

/**
 * The fund portfolio reports kept on this device (`core/src/lib/digiwealth.ts`), next to the data
 * but not part of it: public figures that can be downloaded again, so no backup or restore touches them.
 */
export const holdingsStore = {
  load: async () => (await run<HoldingsCache | undefined>('readonly', (store) => store.get(HOLDINGS_KEY))) ?? null,
  save: async (cache: HoldingsCache) => {
    await run('readwrite', (store) => store.put(cache, HOLDINGS_KEY))
  },
}

export const localApi = createLocalApi({
  persistence,
  // The Excel library is about a megabyte, so it is fetched only when a file is read or written.
  loadExcel: async () => {
    const module = (await import('exceljs')) as unknown as ExcelModule & { default?: ExcelModule }
    return module.default ?? module
  },
})
