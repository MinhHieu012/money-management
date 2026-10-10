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
}

function buildUrl(path: string, params?: Params): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  }
  const qs = query.toString()
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`
}

/**
 * Calls the API and returns the parsed body. Every failure becomes an ApiError with a message fit to show the user.
 * The interface language goes along, so messages the server writes (errors, notifications) come back in it.
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(buildUrl(path, options.params), {
      method: options.method ?? 'GET',
      headers: {
        'Accept-Language': currentLanguage(),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, i18n.t('errors.network'))
  }

  const text = await response.text()
  let body: unknown
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    body = undefined
  }

  if (!response.ok) {
    const errorBody = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    const raw = errorBody.message
    const message = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : ''
    throw new ApiError(response.status, message, errorBody)
  }
  return body as T
}

/** Text for an error. The app's own messages are translated when shown, so they follow a language switch. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return i18n.t('errors.network')
    return error.message || i18n.t('errors.server', { status: error.status })
  }
  return error instanceof Error ? error.message : i18n.t('errors.unknown')
}
