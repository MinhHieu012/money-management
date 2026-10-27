// Reads the monthly portfolio reports of open-ended funds from the public files
// digiinvest.vn uses (congcu.digiwealth.vn). The app hands in its own `fetch`,
// so core never reaches the network itself, and no request carries anything
// about the user: the manifest and the snapshot files are the same for everyone.

import { MONTH_RE } from './date.util';
import {
  isObject,
  normalizeFundCode,
  readError,
  ShapeError,
} from './fmarket';

const ORIGIN = 'https://congcu.digiwealth.vn';
const MANIFEST_URL = `${ORIGIN}/data/manifest.json`;
const REPORTS_FILE = 'danhmucquy.json';
// The company name of each stock, in the record digiinvest's own page reads.
const NAMES_FILE = 'metadata.json';
const NAMES_RECORD = 'loc_vua_tay';
// The snapshot is about 1 MB.
const TIMEOUT_MS = 30_000;
// The manifest only ever names a snapshot folder on the same host.
const BASE_RE = /^\/data\/snapshots\/[A-Za-z0-9_-]+\/$/;

/** What `POST /funds/allocation` accepts, checked here too so a bigger snapshot never replaces a copy the API can use. */
export const MAX_REPORTS = 200;
export const MAX_HOLDINGS = 500;
/** Reports kept on the device: every month of every fund, room for 35 funds × 60 months. */
export const MAX_CACHED_REPORTS = 2100;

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
  /** The company's name, when the source has one for the ticker. */
  name?: string | null;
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

/** A row of a report as the copy on the device keeps it. */
export interface ReportHolding extends Holding {
  /** Units held; 0 for cash and other assets. */
  units: number;
  /** Value in VND, as the fund reported it. */
  value: number;
  /** The source's sector of a stock (Ngân hàng, BĐS…), when it has one. */
  sector: string | null;
}

export interface StoredReport {
  /** The fund code, normalized. */
  code: string;
  /** YYYY-MM */
  period: string;
  holdings: ReportHolding[];
}

/** Bumped when what a copy holds changes, so an older copy is downloaded again. */
export const HOLDINGS_CACHE_VERSION = 3;

/** The copy kept on the device, next to the app's data but not part of it. */
export interface HoldingsCache {
  /** Absent on copies kept before stock names were added. */
  version?: number;
  revision: string;
  /** YYYY-MM-DD, the last day the source was checked. */
  checkedOn: string;
  /** Every report of every fund in the source. */
  reports: StoredReport[];
}

export interface HoldingsRefresh {
  /** The copy to keep and show: the new one, or the old one when the read failed. */
  cache: HoldingsCache | null;
  error: string | null;
}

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

interface Company {
  name: string | null;
  sector: string | null;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/**
 * The company name and sector of each ticker. They only make the tables
 * easier to read and group, so a file that is missing or not as expected gives
 * none, never an error.
 */
function namesOf(data: unknown): Map<string, Company> {
  const names = new Map<string, Company>();
  const record = Array.isArray(data)
    ? (data as unknown[]).find((x) => isObject(x) && x.id === NAMES_RECORD)
    : undefined;
  const body = isObject(record) ? record.data : undefined;
  const rows = isObject(body) ? body.danhSachCoPhieu : undefined;
  if (!Array.isArray(rows)) return names;
  for (const row of rows as unknown[]) {
    try {
      const cells: unknown = typeof row === 'string' ? JSON.parse(row) : row;
      if (!Array.isArray(cells)) continue;
      const [ticker, name, sector] = cells as unknown[];
      const company = { name: text(name), sector: text(sector) };
      if (typeof ticker === 'string' && (company.name || company.sector)) {
        names.set(ticker.trim().toUpperCase(), company);
      }
    } catch {
      // One unreadable row only loses its own name.
    }
  }
  return names;
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

function holdingOf(
  cell: unknown,
  names: Map<string, Company>,
): ReportHolding {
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
  const [label, ticker, units, , value, percent] = parsed as unknown[];
  if (
    typeof label !== 'string' ||
    typeof ticker !== 'string' ||
    ticker.trim() === '' ||
    !isAmount(units) ||
    !isAmount(value) ||
    typeof percent !== 'number' ||
    !Number.isFinite(percent)
  ) {
    throw new ShapeError('row');
  }
  // A label the source adds later is still shown, as other assets.
  const assetClass = CLASS_OF[label] ?? 'OTHER';
  // Only stocks are companies; a bond code can collide with a ticker.
  const company =
    assetClass === 'STOCK' ? names.get(ticker.trim().toUpperCase()) : undefined;
  return {
    assetClass,
    ticker: ticker.trim(),
    name: company?.name ?? null,
    sector: company?.sector ?? null,
    units,
    value,
    percent,
  };
}

/** Every report of every fund in `danhmucquy.json`, in the order listed. */
function allReports(
  data: unknown,
  names: Map<string, Company>,
): StoredReport[] {
  if (!Array.isArray(data)) throw new ShapeError('not a list');
  if (data.length > MAX_CACHED_REPORTS) throw new ShapeError('too many reports');
  const seen = new Set<string>();
  const funds = new Set<string>();
  return (data as unknown[]).map((item) => {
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
    const key = `${code} ${body.kyBaoCao}`;
    if (seen.has(key)) throw new ShapeError('a report listed twice');
    seen.add(key);
    funds.add(code);
    if (funds.size > MAX_REPORTS) throw new ShapeError('too many funds');
    const rows = body.danhSachCoPhieu as unknown[];
    if (rows.length > MAX_HOLDINGS) throw new ShapeError('too many rows');
    return {
      code,
      period: body.kyBaoCao,
      holdings: rows.map((row) => holdingOf(row, names)),
    };
  });
}

/**
 * The newest report of each fund, each row in the shape `POST
 * /funds/allocation` takes (it refuses the fields it does not know).
 */
export function latestReports(reports: StoredReport[]): FundReport[] {
  const newest = new Map<string, StoredReport>();
  for (const report of reports) {
    const seen = newest.get(report.code);
    if (!seen || seen.period < report.period) newest.set(report.code, report);
  }
  return [...newest.values()].map(({ code, period, holdings }) => ({
    code,
    period,
    holdings: holdings.map(({ assetClass, ticker, name, percent }) => ({
      assetClass,
      ticker,
      name,
      percent,
    })),
  }));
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
  // A copy from before the current version lacks fields; it counts as none.
  const current = cached?.version === HOLDINGS_CACHE_VERSION;
  if (cached && current && cached.checkedOn === today && !force) {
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
    if (cached && current && cached.revision === manifest.revision) {
      return { cache: { ...cached, checkedOn: today }, error: null };
    }
    const data = await get(fetch, `${ORIGIN}${manifest.base}${REPORTS_FILE}`);
    const names = await get(fetch, `${ORIGIN}${manifest.base}${NAMES_FILE}`)
      .then(namesOf)
      .catch(() => new Map<string, Company>());
    return {
      cache: {
        version: HOLDINGS_CACHE_VERSION,
        revision: manifest.revision,
        checkedOn: today,
        reports: allReports(data, names),
      },
      error: null,
    };
  } catch (error) {
    return { cache: cached, error: readError('DigiWealth', error) };
  }
}
