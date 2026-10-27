// Reads the daily closes of VN-Index and VN30 from KBS (kbbuddywts.kbsec.com.vn).
// The app hands in its own `fetch`, so core never reaches the network itself,
// and a request carries only the index code and the dates asked for.

import { isRealDate } from './date.util';
import { isObject, readError, ShapeError } from './fmarket';

const ORIGIN = 'https://kbbuddywts.kbsec.com.vn/iis-server/investment/index';
const TIMEOUT_MS = 30_000;

export const INDEX_CODES = ['VNINDEX', 'VN30'] as const;
export type IndexCode = (typeof INDEX_CODES)[number];

export interface IndexPoint {
  /** YYYY-MM-DD */
  date: string;
  close: number;
}

export interface IndexHistory {
  /** Each index oldest first, or null when the read failed. */
  series: Record<IndexCode, IndexPoint[]> | null;
  error: string | null;
}

/** YYYY-MM-DD as KBS takes it: DD-MM-YYYY. */
const kbsDate = (date: string) => date.split('-').reverse().join('-');

async function get(
  fetch: typeof globalThis.fetch,
  url: string,
): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) throw new Error(`KBS answered HTTP ${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

async function closes(
  fetch: typeof globalThis.fetch,
  code: IndexCode,
  from: string,
  to: string,
): Promise<IndexPoint[]> {
  const json = await get(
    fetch,
    `${ORIGIN}/${code}/data_day?sdate=${kbsDate(from)}&edate=${kbsDate(to)}`,
  );
  if (!isObject(json) || !Array.isArray(json.data_day)) {
    throw new ShapeError('no data_day');
  }
  const points = (json.data_day as unknown[]).map((day): IndexPoint => {
    if (!isObject(day) || typeof day.t !== 'string') throw new ShapeError('t');
    const date = day.t.slice(0, 10);
    if (!isRealDate(date)) throw new ShapeError('t');
    // KBS writes prices as text ("1888.52").
    const close = typeof day.c === 'string' ? Number(day.c) : day.c;
    if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
      throw new ShapeError('c');
    }
    return { date, close };
  });
  // KBS lists the newest day first.
  return points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * The daily closes of VN-Index and VN30 from `from` to `to` (YYYY-MM-DD).
 * Any failure makes the whole read an error, so a caller never gets one index
 * without the other.
 */
export async function fetchIndexHistory(
  fetch: typeof globalThis.fetch,
  from: string,
  to: string,
): Promise<IndexHistory> {
  try {
    const [VNINDEX, VN30] = await Promise.all(
      INDEX_CODES.map((code) => closes(fetch, code, from, to)),
    );
    return { series: { VNINDEX, VN30 }, error: null };
  } catch (error) {
    return { series: null, error: readError('KBS', error) };
  }
}

/** The first day asked for: both indexes have closes from 2016-01-04. */
const FIRST_DAY = '2016-01-01';

/** The index closes kept on the device, next to the app's data but not part of it. */
export interface IndexHistoryCache {
  /** YYYY-MM-DD, the last day KBS was checked. */
  checkedOn: string;
  series: Record<IndexCode, IndexPoint[]>;
}

export interface IndexHistoryRefresh {
  cache: IndexHistoryCache | null;
  error: string | null;
}

/**
 * The closes to keep after checking KBS on `today`. A copy already checked
 * today is kept unless `force`; a failed read keeps the old copy.
 */
export async function refreshIndexHistory(
  fetch: typeof globalThis.fetch,
  cached: IndexHistoryCache | null,
  today: string,
  force: boolean,
): Promise<IndexHistoryRefresh> {
  if (cached && cached.checkedOn === today && !force) {
    return { cache: cached, error: null };
  }
  const { series, error } = await fetchIndexHistory(fetch, FIRST_DAY, today);
  if (!series) return { cache: cached, error };
  return { cache: { checkedOn: today, series }, error: null };
}
