import { createLocalApi } from '../../../core/src'
import type { ExcelModule } from '../../../core/src'
import { persistence } from '../lib/persistence'

// The app's API (core/src) with its data kept in SQLite on this phone, and the fund portfolio
// reports, NAV histories and index closes kept next to it.

export { holdingsStore, indexHistoryStore, navHistoryStore } from '../lib/persistence'

export const localApi = createLocalApi({
  persistence,
  // The Excel library is large, so it is evaluated only when a file is read or written.
  loadExcel: async () => {
    const module = (await import('exceljs')) as unknown as ExcelModule & { default?: ExcelModule }
    return module.default ?? module
  },
})
