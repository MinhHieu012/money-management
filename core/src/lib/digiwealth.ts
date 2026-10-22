// Reads the monthly portfolio reports of open-ended funds from the public files
// digiinvest.vn uses (congcu.digiwealth.vn). The app hands in its own `fetch`,
// so core never reaches the network itself, and no request carries anything
// about the user: the manifest and one snapshot file are the same for everyone.

import { MONTH_RE } from './date.util';
import { normalizeFundCode } from './fmarket';

const ORIGIN = 'https://congcu.digiwealth.vn';
const MANIFEST_URL = `${ORIGIN}/data/manifest.json`;
const REPORTS_FILE = 'danhmucquy.json';
// The snapshot is about 1 MB.
const TIMEOUT_MS = 30_000;
// The manifest only ever names a snapshot folder on the same host.
const BASE_RE = /^\/data\/snapshots\/[A-Za-z0-9_-]+\/$/;

/** What `POST /funds/allocation` accepts, checked here too so a bigger snapshot never replaces a copy the API can use. */
export const MAX_REPORTS = 200;
export const MAX_HOLDINGS = 500;

export const ASSET_CLASSES = ['STOCK', 'CASH', 'BOND', 'OTHER'] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

const CLASS_OF: Record<string, AssetClass> = {
  'Cổ phiếu': 'STOCK',
  'Tiền và tương đương tiền': 'CASH',
  'Trái phiếu': 'BOND',
  'Tài sản khác': 'OTHER',
};

export interface Holding {
  assetClass: AssetClass;
  ticker: string;
  /** Percent of the fund's NAV, as the fund reported it. */
  percent: number;
}

export interface FundReport {
  /** The fund code, normalized. */
  code: string;
  /** YYYY-MM */
  period: string;
  holdings: Holding[];
}

/** The copy kept on the device, next to the app's data but not part of it. */
export interface HoldingsCache {
  revision: string;
  /** YYYY-MM-DD, the last day the source was checked. */
  checkedOn: string;
  /** The newest report of every fund in the source. */
  reports: FundReport[];
}

export interface HoldingsRefresh {
  /** The copy to keep and show: the new one, or the old one when the read failed. */
  cache: HoldingsCache | null;
  error: string | null;
}

class ShapeError extends Error {}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

async function get(
  fetch: typeof globalThis.fetch,
  url: string,
): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) {
      throw new Error(`DigiWealth answered HTTP ${response.status}`);
    }
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

function holdingOf(cell: unknown): Holding {
  if (typeof cell !== 'string') throw new ShapeError('row');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cell);
  } catch {
    throw new ShapeError('row');
  }
  if (!Array.isArray(parsed) || parsed.length !== 6) {
    throw new ShapeError('row');
  }
  const [label, ticker, , , , percent] = parsed as unknown[];
  if (
    typeof label !== 'string' ||
    typeof ticker !== 'string' ||
    ticker.trim() === '' ||
    typeof percent !== 'number' ||
    !Number.isFinite(percent)
  ) {
    throw new ShapeError('row');
  }
  // A label the source adds later is still shown, as other assets.
  return {
    assetClass: CLASS_OF[label] ?? 'OTHER',
    ticker: ticker.trim(),
    percent,
  };
}

/** The newest report of each fund in `danhmucquy.json`. */
function newestReports(data: unknown): FundReport[] {
  if (!Array.isArray(data)) throw new ShapeError('not a list');
  const newest = new Map<string, { period: string; rows: unknown[] }>();
  for (const item of data as unknown[]) {
    const body = isObject(item) ? item.data : undefined;
    if (
      !isObject(body) ||
      typeof body.quyName !== 'string' ||
      typeof body.kyBaoCao !== 'string' ||
      !MONTH_RE.test(body.kyBaoCao) ||
      !Array.isArray(body.danhSachCoPhieu)
    ) {
      throw new ShapeError('report');
    }
    const code = normalizeFundCode(body.quyName);
    const seen = newest.get(code);
    if (!seen || seen.period < body.kyBaoCao) {
      newest.set(code, { period: body.kyBaoCao, rows: body.danhSachCoPhieu });
    }
  }
  if (newest.size > MAX_REPORTS) throw new ShapeError('too many funds');
  return [...newest].map(([code, { period, rows }]) => {
    if (rows.length > MAX_HOLDINGS) throw new ShapeError('too many rows');
    return { code, period, holdings: rows.map(holdingOf) };
  });
}

/**
 * The copy to keep after checking the source on `today` (YYYY-MM-DD). A copy
 * already checked today is kept as it is unless `force`. The reports are
 * downloaded only when the manifest names a new revision. Any failure keeps
 * the old copy, still unchecked for today, and says why in `error`.
 */
export async function refreshFundHoldings(
  fetch: typeof globalThis.fetch,
  cached: HoldingsCache | null,
  today: string,
  force = false,
): Promise<HoldingsRefresh> {
  if (cached && cached.checkedOn === today && !force) {
    return { cache: cached, error: null };
  }
  try {
    const manifest = await get(fetch, MANIFEST_URL);
    if (
      !isObject(manifest) ||
      typeof manifest.revision !== 'string' ||
      typeof manifest.base !== 'string' ||
      !BASE_RE.test(manifest.base)
    ) {
      throw new ShapeError('manifest');
    }
    if (cached && cached.revision === manifest.revision) {
      return { cache: { ...cached, checkedOn: today }, error: null };
    }
    const data = await get(fetch, `${ORIGIN}${manifest.base}${REPORTS_FILE}`);
    return {
      cache: {
        revision: manifest.revision,
        checkedOn: today,
        reports: newestReports(data),
      },
      error: null,
    };
  } catch (error) {
    const message =
      error instanceof ShapeError
        ? `DigiWealth answered in an unexpected shape (${error.message})`
        : error instanceof Error
          ? error.message
          : String(error);
    return { cache: cached, error: message };
  }
}
