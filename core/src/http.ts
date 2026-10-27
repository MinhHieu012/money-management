import { DATE_RE, isRealDate, MONTH_RE, TIME_RE } from './lib/date.util'
import { isDecimal } from './lib/money.util'

// The API answers with a status code and a JSON body. This file has the error type and
// the rules that check what a request sends.

const NAMES: Record<number, string> = {
  400: 'Bad Request',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  500: 'Internal Server Error',
}

export class HttpError extends Error {
  readonly status: number
  readonly body: Record<string, unknown>

  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.message === 'string' ? body.message : `HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

/** An error body: `{ statusCode, error, message }`, plus anything extra the caller can act on. */
export function fail(status: number, message: string | string[], extra: Record<string, unknown> = {}): HttpError {
  return new HttpError(status, { message, error: NAMES[status], statusCode: status, ...extra })
}

class Invalid extends Error {}

/** Turns one input value into what the handler uses, or throws `Invalid`. */
export type Rule<T> = (value: unknown) => T

/** Fails the rule being checked: the field is reported as not valid. */
export const invalid = (): never => {
  throw new Invalid()
}

/** A whole number. Query strings arrive as text, so digits are accepted too. */
export const int =
  (min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER): Rule<number> =>
  (value) => {
    const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value
    return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : invalid()
  }

/** A number with at most `places` decimals, written with a dot. Query strings arrive as text, so digits are accepted too. */
export const decimal =
  (places: number, min: number, max: number): Rule<number> =>
  (value) => {
    const n = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value
    return isDecimal(n, places, min, max) ? n : invalid()
  }

// Counts characters as people do: an emoji is one, not two.
const lengthOf = (value: string) => [...value].length

export const text =
  (min: number, max: number, options: { trim?: boolean } = {}): Rule<string> =>
  (value) => {
    if (typeof value !== 'string') return invalid()
    const result = options.trim ? value.trim() : value
    return lengthOf(result) >= min && lengthOf(result) <= max ? result : invalid()
  }

export const oneOf =
  <const T extends string>(values: readonly T[]): Rule<T> =>
  (value) =>
    values.includes(value as T) ? (value as T) : invalid()

export const matching =
  (re: RegExp): Rule<string> =>
  (value) =>
    typeof value === 'string' && re.test(value) ? value : invalid()

export const localDate: Rule<string> = (value) => (typeof value === 'string' && DATE_RE.test(value) && isRealDate(value) ? value : invalid())
export const month = matching(MONTH_RE)
export const time = matching(TIME_RE)

export const bool: Rule<boolean> = (value) => (typeof value === 'boolean' ? value : invalid())

/** A flag in a query string: only `true` and `1` switch it on. */
export const flag: Rule<boolean> = (value) => value === true || value === 'true' || value === '1'

/** Leaves a missing value (undefined or null) as it is. */
export const optional =
  <T>(rule: Rule<T>): Rule<T | undefined | null> =>
  (value) =>
    value === undefined || value === null ? (value as undefined | null) : rule(value)

/** Blank text counts as no value. */
export const blankToNull =
  <T>(rule: Rule<T>): Rule<T | undefined | null> =>
  (value) => {
    if (value === undefined || value === null) return value as undefined | null
    const trimmed = typeof value === 'string' ? value.trim() || null : value
    return trimmed === null ? null : rule(trimmed)
  }

export const listOf =
  <T>(rule: Rule<T>, min: number, max: number): Rule<T[]> =>
  (value) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) return invalid()
    const items = value.map(rule)
    return new Set(items).size === items.length ? items : invalid()
  }

/** Any finite number, whatever its decimals. */
export const finite: Rule<number> = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : invalid())

/** A finite number above zero, whatever its decimals. */
export const positive: Rule<number> = (value) => (finite(value) > 0 ? (value as number) : invalid())

/** An object inside a body, checked field by field like the body itself. */
export const shape =
  <S extends Schema>(schema: S): Rule<Parsed<S>> =>
  (value) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid()
    try {
      return parse(value, schema)
    } catch (error) {
      if (error instanceof HttpError) return invalid()
      throw error
    }
  }

type Schema = Record<string, Rule<unknown>>
type Parsed<S extends Schema> = { [K in keyof S]: ReturnType<S[K]> }

/**
 * Checks a body or a query against its fields and returns the checked values. A value
 * that fails its rule, or a field the endpoint does not know, is a 400.
 */
export function parse<S extends Schema>(input: unknown, schema: S): Parsed<S> {
  const source = (input ?? {}) as Record<string, unknown>
  if (typeof source !== 'object' || Array.isArray(source)) throw fail(400, ['The request body is not valid'])
  const errors: string[] = []
  const result: Record<string, unknown> = {}
  for (const [field, rule] of Object.entries(schema)) {
    try {
      result[field] = rule(source[field])
    } catch (error) {
      if (!(error instanceof Invalid)) throw error
      errors.push(`${field} is not valid`)
    }
  }
  for (const field of Object.keys(source)) {
    if (!(field in schema)) errors.push(`property ${field} should not exist`)
  }
  if (errors.length > 0) throw fail(400, errors)
  return result as Parsed<S>
}

/** The numeric id in a path such as `/transactions/12`. */
export function idOf(value: string): number {
  if (!/^-?\d+$/.test(value)) throw fail(400, 'Validation failed (numeric string is expected)')
  return Number(value)
}
