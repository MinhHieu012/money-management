import { File as LocalFile } from 'expo-file-system'
import type { LocalRequest, LocalResponse } from '../../../core/src'
import type { HoldingsRefresh } from '../../../core/src/lib/digiwealth'
import { refreshFundHoldings } from '../../../core/src/lib/digiwealth'
import type { NavHistoryRefresh } from '../../../core/src/lib/fmarket'
import { fetchFmarketNavs, refreshNavHistory } from '../../../core/src/lib/fmarket'
import type { IndexHistoryRefresh } from '../../../core/src/lib/kbs'
import { refreshIndexHistory } from '../../../core/src/lib/kbs'
import i18n, { currentLanguage } from '../i18n'
import type { PickedFile } from './types'

// There is no server. The app's API (core/src) runs on the phone and keeps the data in
// SQLite on the device; `api()` is the one door to it, so everything above this file is
// written as a client of an API and never touches the storage.

/** Why a request failed: the API refused it (`http`), or the data on this device could not be read or saved (`storage`). */
export type ApiErrorKind = 'http' | 'storage'

export class ApiError extends Error {
  /** The status the API answered with, e.g. 404 or 409; 0 for a storage failure */
  readonly status: number
  readonly kind: ApiErrorKind
  /** The parsed error body, e.g. `{ transactionCount }` on a category conflict */
  readonly body: Record<string, unknown>

  constructor(kind: ApiErrorKind, status = 0, message = '', body: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.body = body
  }
}

type Params = Record<string, string | number | boolean | undefined | null>

export interface RequestOptions {
  method?: LocalRequest['method']
  params?: Params
  body?: unknown
  /** A file the user picked, read here and handed over as bytes */
  file?: PickedFile
}

/**
 * Asks the API and returns its successful answer. Every failure becomes an ApiError, so
 * screens handle one kind of error. The interface language goes along, so the messages the
 * API writes (errors, notifications) come back in it.
 */
async function send(path: string, options: RequestOptions): Promise<LocalResponse> {
  // Filters left empty are not sent, as with a query string.
  const params = Object.fromEntries(
    Object.entries(options.params ?? {}).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  )
  let answer: LocalResponse
  try {
    // Loaded on first use: it brings the whole data layer with it. An inline require is how
    // Metro defers a module; Jest does not run `import()`.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { localApi } = require('./local') as typeof import('./local')
    const { file } = options
    answer = await localApi.request({
      method: options.method ?? 'GET',
      path,
      params,
      body: options.body,
      file: file ? (file.file ? new Uint8Array(await file.file.arrayBuffer()) : await new LocalFile(file.uri).bytes()) : undefined,
      language: currentLanguage(),
    })
  } catch (error) {
    if (__DEV__) console.warn('[api] storage failed', error)
    throw new ApiError('storage')
  }
  if (answer.failed) throw new ApiError('storage')

  if (answer.status >= 400) {
    const errorBody = (answer.body && typeof answer.body === 'object' ? answer.body : {}) as Record<string, unknown>
    const raw = errorBody.message
    const message = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : ''
    throw new ApiError('http', answer.status, message, errorBody)
  }
  return answer
}

/** Calls the API and returns the body of its answer. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await send(path, options)).body as T
}

export interface DownloadedFile {
  bytes: Uint8Array
  filename: string
  mimeType: string
}

/** Calls the API for a file. The name comes from the API, so a file is saved under the same one everywhere. */
export async function apiDownload(path: string, options: RequestOptions = {}): Promise<DownloadedFile> {
  const { file } = await send(path, options)
  if (!file) throw new ApiError('http', 404)
  return file
}

/** Text for an error. The app's own messages are translated when shown, so they follow a language switch. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'storage') return i18n.t('errors.storage')
    return error.message || i18n.t('errors.unknown')
  }
  return error instanceof Error && error.message ? error.message : i18n.t('errors.unknown')
}

/**
 * The latest NAV of each fund code, read from Fmarket with the phone's `fetch`: the one request
 * the app makes, and it carries only the codes and a range of days. Never throws; a failed read
 * comes back as `error`.
 */
export const fetchFundNavs = (codes: string[], today: string) => fetchFmarketNavs(fetch, codes, today)

/**
 * The fund portfolio reports kept on the phone, checked against their public source at most once
 * a day unless `force`. The request carries nothing about the user. Never throws for a failed read:
 * the copy already kept comes back with the reason in `error`.
 */
export function refreshFundReports(today: string, force: boolean): Promise<HoldingsRefresh> {
  return refreshKept(stores().holdingsStore, (cached) => refreshFundHoldings(fetch, cached, today, force))
}

/**
 * The whole NAV history of one fund from Fmarket, kept on the phone and checked at most once a day
 * unless `force`. The request carries only the fund code and the date. Never throws.
 */
export function refreshFundNavHistory(code: string, today: string, force: boolean): Promise<NavHistoryRefresh> {
  return refreshKept(stores().navHistoryStore(code), (cached) => refreshNavHistory(fetch, cached, code, today, force))
}

/**
 * VN-Index and VN30 closes from KBS, kept on the phone and checked at most once a day unless
 * `force`. The request carries only the index codes and the dates. Never throws.
 */
export function refreshMarketIndexes(today: string, force: boolean): Promise<IndexHistoryRefresh> {
  return refreshKept(stores().indexHistoryStore, (cached) => refreshIndexHistory(fetch, cached, today, force))
}

// Deferred like the data layer in api().
// eslint-disable-next-line @typescript-eslint/no-require-imports
const stores = () => require('./local') as typeof import('./local')

/** Loads a kept copy, refreshes it and saves a new one. */
async function refreshKept<T>(
  store: { load: () => Promise<T | null>; save: (value: T) => Promise<void> },
  refresh: (cached: T | null) => Promise<{ cache: T | null; error: string | null }>,
): Promise<{ cache: T | null; error: string | null }> {
  const cached = await store.load()
  const result = await refresh(cached)
  if (result.cache && result.cache !== cached) {
    // A copy that could not be kept is still shown; the next open downloads it again.
    try {
      await store.save(result.cache)
    } catch (error) {
      return { cache: result.cache, error: error instanceof Error ? error.message : String(error) }
    }
  }
  return result
}
