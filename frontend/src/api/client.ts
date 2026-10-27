import type { LocalRequest, LocalResponse } from '../../../core/src'
import type { FmarketResult, NavHistoryRefresh } from '../../../core/src/lib/fmarket'
import { fetchFmarketNavs, refreshNavHistory } from '../../../core/src/lib/fmarket'
import type { IndexHistoryRefresh } from '../../../core/src/lib/kbs'
import { refreshIndexHistory } from '../../../core/src/lib/kbs'
import type { HoldingsRefresh } from '../../../core/src/lib/digiwealth'
import { refreshFundHoldings } from '../../../core/src/lib/digiwealth'
import i18n, { currentLanguage } from '../i18n'

// There is no server. The app's API (core/src) runs in the browser and keeps the data on
// this device; `api()` is the one door to it, so everything above this file is written as
// a client of an API and never touches the storage.

export class ApiError extends Error {
  /** The status the API answered with, e.g. 404 or 409 */
  readonly status: number
  /** The parsed error body, e.g. `{ transactionCount }` on a category conflict */
  readonly body: Record<string, unknown>

  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

/** The status of a request that was fine but could not be read from or saved to this device. */
const STORAGE_FAILED = 500

type Params = Record<string, string | number | boolean | undefined | null>

interface RequestOptions {
  method?: LocalRequest['method']
  params?: Params
  body?: unknown
  /** A file the user picked, read here and handed over as bytes */
  file?: File
}

/**
 * Asks the API and returns its successful answer. Every failure becomes an ApiError with a
 * message fit to show the user. The interface language goes along, so the messages the API
 * writes (errors, notifications) come back in it.
 */
async function send(path: string, options: RequestOptions): Promise<LocalResponse> {
  // Filters left empty are not sent, as with a query string.
  const params = Object.fromEntries(
    Object.entries(options.params ?? {}).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  )
  let answer: LocalResponse
  try {
    // Loaded on first use: it brings the whole data layer with it.
    const { localApi } = await import('./local')
    answer = await localApi.request({
      method: options.method ?? 'GET',
      path,
      params,
      body: options.body,
      file: options.file ? new Uint8Array(await options.file.arrayBuffer()) : undefined,
      language: currentLanguage(),
    })
  } catch {
    // The browser refused to read or write its storage (blocked, full, private window).
    throw new ApiError(STORAGE_FAILED, '')
  }
  if (answer.failed) throw new ApiError(STORAGE_FAILED, '')

  if (answer.status >= 400) {
    const errorBody = (answer.body && typeof answer.body === 'object' ? answer.body : {}) as Record<string, unknown>
    const raw = errorBody.message
    const message = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : ''
    throw new ApiError(answer.status, message, errorBody)
  }
  return answer
}

/** Calls the API and returns the body of its answer. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await send(path, options)).body as T
}

export interface DownloadedFile {
  blob: Blob
  filename: string
}

/** Calls the API for a file. The name comes from the API, so a file is saved under the same one everywhere. */
export async function apiDownload(path: string, options: RequestOptions = {}): Promise<DownloadedFile> {
  const { file } = await send(path, options)
  if (!file) throw new ApiError(404, '')
  return { blob: new Blob([file.bytes as BlobPart], { type: file.mimeType }), filename: file.filename }
}

/** Text for an error. The app's own messages are translated when shown, so they follow a language switch. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message || i18n.t(error.status === STORAGE_FAILED ? 'errors.storage' : 'errors.unknown')
  return error instanceof Error ? error.message : i18n.t('errors.unknown')
}

/**
 * The latest NAV of each fund code from Fmarket, the one request that leaves this device. It
 * carries only the codes and the dates asked for. Never throws: a failure comes back in `error`.
 */
export function fetchFundNavs(codes: string[], today: string): Promise<FmarketResult> {
  return fetchFmarketNavs((input, init) => window.fetch(input, init), codes, today)
}

/**
 * The fund portfolio reports kept on this device, checked against their public source at most once
 * a day unless `force`. The request carries nothing about the user. Never throws for a failed read:
 * the copy already kept comes back with the reason in `error`.
 */
export async function refreshFundReports(today: string, force: boolean): Promise<HoldingsRefresh> {
  const { holdingsStore } = await import('./local')
  return refreshKept(holdingsStore, (cached) => refreshFundHoldings(browserFetch, cached, today, force))
}

/**
 * The whole NAV history of one fund from Fmarket, kept on this device and checked at most once a
 * day unless `force`. The request carries only the fund code and the date. Never throws.
 */
export async function refreshFundNavHistory(code: string, today: string, force: boolean): Promise<NavHistoryRefresh> {
  const { navHistoryStore } = await import('./local')
  return refreshKept(navHistoryStore(code), (cached) => refreshNavHistory(browserFetch, cached, code, today, force))
}

/**
 * VN-Index and VN30 closes from KBS, kept on this device and checked at most once a day unless
 * `force`. The request carries only the index codes and the dates. Never throws.
 */
export async function refreshMarketIndexes(today: string, force: boolean): Promise<IndexHistoryRefresh> {
  const { indexHistoryStore } = await import('./local')
  return refreshKept(indexHistoryStore, (cached) => refreshIndexHistory(browserFetch, cached, today, force))
}

const browserFetch: typeof fetch = (input, init) => window.fetch(input, init)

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
