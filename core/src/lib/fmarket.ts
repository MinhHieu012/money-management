// Reads the latest NAV of open-ended funds from Fmarket (api.fmarket.vn).
// The app hands in its own `fetch`, so core never reaches the network itself.

import { addDays, isRealDate } from './date.util';

const FILTER_URL = 'https://api.fmarket.vn/res/products/filter';
const HISTORY_URL = 'https://api.fmarket.vn/res/product/get-nav-history';
const HISTORY_DAYS = 14;
const TIMEOUT_MS = 15_000;

export interface FmarketNav {
  /** The code as the caller passed it. */
  code: string;
  /** YYYY-MM-DD */
  date: string;
  nav: number;
}

export interface FmarketResult {
  navs: FmarketNav[];
  /** Codes Fmarket does not list: their NAV has to be entered by hand. */
  unavailable: string[];
  /** Set when the read failed; `navs` is then empty. */
  error: string | null;
}

/** One NAV of a fund's history. */
export interface NavPoint {
  /** YYYY-MM-DD */
  date: string;
  nav: number;
}

export interface FmarketHistory {
  /** Oldest first; empty when the read failed or the fund is not listed. */
  points: NavPoint[];
  /** Fmarket does not list the fund. */
  unavailable: boolean;
  error: string | null;
}

/** One NAV of a fund's history. */
export interface NavPoint {
  /** YYYY-MM-DD */
  date: string;
  nav: number;
}

export interface FmarketHistory {
  /** Oldest first; empty when the read failed or the fund is not listed. */
  points: NavPoint[];
  /** Fmarket does not list the fund. */
  unavailable: boolean;
  error: string | null;
}

/** The answer has a shape the reader does not expect. */
export class ShapeError extends Error {}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** A fund code as it is stored and matched: trimmed, upper case. */
export const normalizeFundCode = (code: string): string =>
  code.trim().toUpperCase();

async function post(
  fetch: typeof globalThis.fetch,
  url: string,
  body: unknown,
): Promise<unknown> {
  // A stalled request would leave the NAVs loading for good.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: abort.signal,
  }).finally(() => clearTimeout(timer));
  if (!response.ok) throw new Error(`Fmarket answered HTTP ${response.status}`);
  const json: unknown = await response.json();
  if (!isObject(json)) throw new ShapeError('not an object');
  return json.data;
}

/** The fund id for each code Fmarket lists, by `code` or `shortName`. */
async function productIds(
  fetch: typeof globalThis.fetch,
): Promise<Map<string, number>> {
  const data = await post(fetch, FILTER_URL, {
    types: ['NEW_FUND', 'TRADING_FUND'],
  });
  if (!isObject(data) || !Array.isArray(data.rows)) {
    throw new ShapeError('no data.rows');
  }
  const ids = new Map<string, number>();
  for (const row of data.rows as unknown[]) {
    if (!isObject(row) || !Number.isFinite(row.id)) {
      throw new ShapeError('a fund without an id');
    }
    for (const name of [row.code, row.shortName]) {
      if (typeof name === 'string') ids.set(normalizeFundCode(name), row.id as number);
    }
  }
  return ids;
}

/** The last NAV of the fund between `from` and `to`, or null if it has none. */
async function lastNav(
  fetch: typeof globalThis.fetch,
  productId: number,
  from: string,
  to: string,
): Promise<{ date: string; nav: number } | null> {
  const data = await post(fetch, HISTORY_URL, {
    isAllData: 0,
    productId,
    // YYYY-MM-DD is answered with a NAV from a year before: YYYYMMDD only.
    fromDate: from.replaceAll('-', ''),
    toDate: to.replaceAll('-', ''),
  });
  if (!Array.isArray(data)) throw new ShapeError('history is not a list');
  if (data.length === 0) return null;
  // The newest date, whatever order Fmarket lists them in.
  const last: unknown = data.reduce((a: unknown, b: unknown) =>
    isObject(a) && isObject(b) && String(b.navDate) > String(a.navDate) ? b : a,
  );
  if (!isObject(last)) throw new ShapeError('history entry');
  const { nav, navDate } = last;
  if (typeof nav !== 'number' || !Number.isFinite(nav) || nav <= 0) {
    throw new ShapeError('nav');
  }
  if (
    typeof navDate !== 'string' ||
    !isRealDate(navDate) ||
    navDate < from ||
    navDate > to
  ) {
    throw new ShapeError('navDate');
  }
  return { date: navDate, nav: Math.round(nav * 100) / 100 };
}

/** The text of a failed read from `source`. */
export function readError(source: string, error: unknown): string {
  return error instanceof ShapeError
    ? `${source} answered in an unexpected shape (${error.message})`
    : error instanceof Error
      ? error.message
      : String(error);
}

/**
 * The latest NAV of each fund in `codes`, read over the 14 days up to `today`
 * (the local date, YYYY-MM-DD). Any failure makes the whole read an error, so
 * a caller never gets half the NAVs.
 */
export async function fetchFmarketNavs(
  fetch: typeof globalThis.fetch,
  codes: string[],
  today: string,
): Promise<FmarketResult> {
  if (codes.length === 0) return { navs: [], unavailable: [], error: null };
  const from = addDays(today, -(HISTORY_DAYS - 1));
  try {
    const ids = await productIds(fetch);
    const unavailable = codes.filter((code) => !ids.has(normalizeFundCode(code)));
    const listed = codes.filter((code) => ids.has(normalizeFundCode(code)));
    const found = await Promise.all(
      listed.map(async (code) => {
        const id = ids.get(normalizeFundCode(code)) as number;
        const last = await lastNav(fetch, id, from, today);
        return last && { code, ...last };
      }),
    );
    const navs = found.filter((nav): nav is FmarketNav => nav !== null);
    return { navs, unavailable, error: null };
  } catch (error) {
    return { navs: [], unavailable: [], error: readError('Fmarket', error) };
  }
}

/**
 * Every NAV Fmarket has for the fund `code`, up to `today` (YYYY-MM-DD).
 * Any point that is not as expected makes the whole read an error.
 */
export async function fetchFmarketHistory(
  fetch: typeof globalThis.fetch,
  code: string,
  today: string,
): Promise<FmarketHistory> {
  try {
    const id = (await productIds(fetch)).get(normalizeFundCode(code));
    if (id === undefined) return { points: [], unavailable: true, error: null };
    const data = await post(fetch, HISTORY_URL, {
      isAllData: 1,
      productId: id,
      // An empty fromDate is refused; null means from the first NAV.
      fromDate: null,
      toDate: today.replaceAll('-', ''),
    });
    if (!Array.isArray(data)) throw new ShapeError('history is not a list');
    const points = (data as unknown[]).map((entry): NavPoint => {
      if (!isObject(entry)) throw new ShapeError('history entry');
      const { nav, navDate } = entry;
      if (typeof nav !== 'number' || !Number.isFinite(nav) || nav <= 0) {
        throw new ShapeError('nav');
      }
      if (typeof navDate !== 'string' || !isRealDate(navDate)) {
        throw new ShapeError('navDate');
      }
      return { date: navDate, nav: Math.round(nav * 100) / 100 };
    });
    points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return { points, unavailable: false, error: null };
  } catch (error) {
    return {
      points: [],
      unavailable: false,
      error: readError('Fmarket', error),
    };
  }
}

/** A fund's NAV history kept on the device, next to the app's data but not part of it. */
export interface NavHistoryCache {
  /** YYYY-MM-DD, the last day Fmarket was checked. */
  checkedOn: string;
  unavailable: boolean;
  points: NavPoint[];
}

export interface NavHistoryRefresh {
  /** The copy to keep and show: the new one, or the old one when the read failed. */
  cache: NavHistoryCache | null;
  error: string | null;
}

/**
 * The history to keep after checking Fmarket on `today`. A copy already
 * checked today is kept unless `force`; a failed read keeps the old copy.
 */
export async function refreshNavHistory(
  fetch: typeof globalThis.fetch,
  cached: NavHistoryCache | null,
  code: string,
  today: string,
  force: boolean,
): Promise<NavHistoryRefresh> {
  if (cached && cached.checkedOn === today && !force) {
    return { cache: cached, error: null };
  }
  const { points, unavailable, error } = await fetchFmarketHistory(
    fetch,
    code,
    today,
  );
  if (error) return { cache: cached, error };
  return { cache: { checkedOn: today, unavailable, points }, error: null };
}
