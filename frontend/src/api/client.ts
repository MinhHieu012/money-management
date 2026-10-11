import i18n, { currentLanguage } from '../i18n'

const BASE_URL: string = import.meta.env.VITE_API_URL || '/api/v1'

export class ApiError extends Error {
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

type Params = Record<string, string | number | boolean | undefined | null>

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  params?: Params
  body?: unknown
  /** Uploaded as the multipart field `file`, in place of a JSON body */
  file?: File
}

function buildUrl(path: string, params?: Params): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  }
  const qs = query.toString()
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`
}

const parseJson = (text: string): unknown => {
  try {
    return text ? JSON.parse(text) : undefined
  } catch {
    return undefined
  }
}

/**
 * Sends a request and returns the successful response. Every failure becomes an ApiError with a message fit to show the user.
 * The interface language goes along, so messages the server writes (errors, notifications) come back in it.
 */
async function send(path: string, options: RequestOptions): Promise<Response> {
  let body: BodyInit | undefined
  if (options.file) {
    // The browser sets the multipart content type and its boundary itself.
    body = new FormData()
    body.append('file', options.file)
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body)
  }

  let response: Response
  try {
    response = await fetch(buildUrl(path, options.params), {
      method: options.method ?? 'GET',
      headers: {
        'Accept-Language': currentLanguage(),
        ...(options.body === undefined || options.file ? {} : { 'Content-Type': 'application/json' }),
      },
      body,
    })
  } catch {
    throw new ApiError(0, i18n.t('errors.network'))
  }

  if (!response.ok) {
    const parsed = parseJson(await response.text())
    const errorBody = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>
    const raw = errorBody.message
    const message = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : ''
    throw new ApiError(response.status, message, errorBody)
  }
  return response
}

/** Calls the API and returns the parsed body. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options)
  return parseJson(await response.text()) as T
}

export interface DownloadedFile {
  blob: Blob
  filename: string
}

/** Calls the API for a file. The name comes from the server, so every client saves it under the same one. */
export async function apiDownload(path: string, options: RequestOptions = {}): Promise<DownloadedFile> {
  const response = await send(path, options)
  const filename = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1]
  return { blob: await response.blob(), filename: filename ?? 'download' }
}

/** Text for an error. The app's own messages are translated when shown, so they follow a language switch. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return i18n.t('errors.network')
    return error.message || i18n.t('errors.server', { status: error.status })
  }
  return error instanceof Error ? error.message : i18n.t('errors.unknown')
}
