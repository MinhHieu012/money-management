import { describe, expect, it } from 'vitest';
import {
  HOLDINGS_CACHE_VERSION,
  latestReports,
  MAX_HOLDINGS,
  MAX_REPORTS,
  refreshFundHoldings,
  type HoldingsCache,
} from './digiwealth';

const MANIFEST_URL = 'https://congcu.digiwealth.vn/data/manifest.json';
const BASE = '/data/snapshots/abc123/';
const REPORTS_URL = `https://congcu.digiwealth.vn${BASE}danhmucquy.json`;
const NAMES_URL = `https://congcu.digiwealth.vn${BASE}metadata.json`;
const NAMES = [
  {
    id: 'loc_vua_tay',
    data: {
      danhSachCoPhieu: [
        JSON.stringify(['ACB', 'Ngân hàng TMCP Á Châu', 'Ngân hàng']),
        JSON.stringify(['mbb', 'Ngân hàng TMCP Quân đội', 'Ngân hàng']),
      ],
    },
  },
];
const TODAY = '2026-10-22';

const row = (...cells: unknown[]) => JSON.stringify(cells);
const report = (fund: string, period: string, rows: string[]) => ({
  id: `${fund}_${period}`,
  data: { kyBaoCao: period, quyName: fund, danhSachCoPhieu: rows },
});

const REPORTS = [
  report('VESAF', '2026-08', [row('Cổ phiếu', 'FPT', 1, 1, 1, 100)]),
  report('VESAF', '2026-09', [
    row('Cổ phiếu', 'ACB', 4658600, 21100, 98296460000, 4.22),
    row('Tiền và tương đương tiền', 'CASH', 0, 0, 0, 12.2),
    row('Trái phiếu', 'MSN123010', 1, 1, 1, 3.1),
    row('Tài sản khác', 'OTHER', 1, 1, 1, 0.4),
    row('Chứng chỉ lưu ký', 'XYZ', 1, 1, 1, 0.5),
  ]),
  report('VEOF', '2026-09', [row('Cổ phiếu', 'MBB', 1, 1, 1, 7.94)]),
];

interface Overrides {
  manifest?: unknown;
  reports?: unknown;
  names?: unknown;
  namesStatus?: number;
  manifestStatus?: number;
}

/** A fetch answering like congcu.digiwealth.vn; records the URLs asked for. */
function fakeFetch(overrides: Overrides = {}) {
  const urls: string[] = [];
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url === MANIFEST_URL) {
      return new Response(
        JSON.stringify(overrides.manifest ?? { revision: 'r2', base: BASE }),
        { status: overrides.manifestStatus ?? 200 },
      );
    }
    if (url === REPORTS_URL) {
      return new Response(JSON.stringify(overrides.reports ?? REPORTS));
    }
    if (url === NAMES_URL) {
      return new Response(JSON.stringify(overrides.names ?? NAMES), {
        status: overrides.namesStatus ?? 200,
      });
    }
    return new Response('{}', { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

const CACHED: HoldingsCache = {
  version: HOLDINGS_CACHE_VERSION,
  revision: 'r1',
  checkedOn: '2026-10-21',
  reports: [{ code: 'VESAF', period: '2026-08', holdings: [] }],
};

describe('refreshFundHoldings', () => {
  it('keeps every report of every fund, with units, value and sector', async () => {
    const { fetch } = fakeFetch();
    const { cache, error } = await refreshFundHoldings(fetch, null, TODAY);
    expect(error).toBeNull();
    expect(cache).toEqual({
      version: HOLDINGS_CACHE_VERSION,
      revision: 'r2',
      checkedOn: TODAY,
      reports: [
        {
          code: 'VESAF',
          period: '2026-08',
          holdings: [
            {
              assetClass: 'STOCK',
              ticker: 'FPT',
              name: null,
              sector: null,
              units: 1,
              value: 1,
              percent: 100,
            },
          ],
        },
        {
          code: 'VESAF',
          period: '2026-09',
          holdings: [
            {
              assetClass: 'STOCK',
              ticker: 'ACB',
              name: 'Ngân hàng TMCP Á Châu',
              sector: 'Ngân hàng',
              units: 4658600,
              value: 98296460000,
              percent: 4.22,
            },
            {
              assetClass: 'CASH',
              ticker: 'CASH',
              name: null,
              sector: null,
              units: 0,
              value: 0,
              percent: 12.2,
            },
            {
              assetClass: 'BOND',
              ticker: 'MSN123010',
              name: null,
              sector: null,
              units: 1,
              value: 1,
              percent: 3.1,
            },
            {
              assetClass: 'OTHER',
              ticker: 'OTHER',
              name: null,
              sector: null,
              units: 1,
              value: 1,
              percent: 0.4,
            },
            {
              assetClass: 'OTHER',
              ticker: 'XYZ',
              name: null,
              sector: null,
              units: 1,
              value: 1,
              percent: 0.5,
            },
          ],
        },
        {
          code: 'VEOF',
          period: '2026-09',
          holdings: [
            {
              assetClass: 'STOCK',
              ticker: 'MBB',
              name: 'Ngân hàng TMCP Quân đội',
              sector: 'Ngân hàng',
              units: 1,
              value: 1,
              percent: 7.94,
            },
          ],
        },
      ],
    });
  });

  it('gives no sector to a bond whose code is also a ticker', async () => {
    const { fetch } = fakeFetch({
      reports: [report('VESAF', '2026-09', [row('Trái phiếu', 'ACB', 1, 1, 1, 1)])],
    });
    const { cache } = await refreshFundHoldings(fetch, null, TODAY);
    expect(cache?.reports[0].holdings[0]).toMatchObject({ name: null, sector: null });
  });

  it('reads more reports than funds allowed, as long as the funds are not', async () => {
    const months = Array.from({ length: 60 }, (_, i) =>
      `${2021 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
    );
    const reports = Array.from({ length: 35 }, (_, f) =>
      months.map((m) => report(`F${f}`, m, [row('Cổ phiếu', 'ACB', 1, 1, 1, 1)])),
    ).flat();
    expect(reports.length).toBeGreaterThan(MAX_REPORTS);
    const { fetch } = fakeFetch({ reports });
    const { cache, error } = await refreshFundHoldings(fetch, null, TODAY);
    expect(error).toBeNull();
    expect(cache?.reports).toHaveLength(2100);
  });

  it('is an error, keeping the old copy, when the source has a report twice', async () => {
    const { fetch } = fakeFetch({ reports: [...REPORTS, REPORTS[0]] });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('is an error, keeping the old copy, when units are text', async () => {
    const { fetch } = fakeFetch({
      reports: [report('VESAF', '2026-09', [row('Cổ phiếu', 'ACB', '1', 1, 1, 1)])],
    });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('stores the fund code in upper case', async () => {
    const { fetch } = fakeFetch({
      reports: [report('vesaf', '2026-09', [row('Cổ phiếu', 'ACB', 1, 1, 1, 1)])],
    });
    const { cache } = await refreshFundHoldings(fetch, null, TODAY);
    expect(cache?.reports[0].code).toBe('VESAF');
  });

  it('only marks the day as checked when the revision did not change', async () => {
    const { fetch, urls } = fakeFetch({
      manifest: { revision: 'r1', base: BASE },
    });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result).toEqual({
      cache: { ...CACHED, checkedOn: TODAY },
      error: null,
    });
    expect(urls).toEqual([MANIFEST_URL]);
  });

  it('asks nothing once the day was checked, unless forced', async () => {
    const checked = { ...CACHED, checkedOn: TODAY };
    const first = fakeFetch();
    expect(await refreshFundHoldings(first.fetch, checked, TODAY)).toEqual({
      cache: checked,
      error: null,
    });
    expect(first.urls).toEqual([]);

    const forced = fakeFetch();
    await refreshFundHoldings(forced.fetch, checked, TODAY, true);
    expect(forced.urls).toEqual([MANIFEST_URL, REPORTS_URL, NAMES_URL]);
  });

  it.each([undefined, 2])('downloads again, even on a checked day, a copy of version %s', async (version) => {
    const old = { ...CACHED, checkedOn: TODAY, version };
    const { fetch, urls } = fakeFetch({
      manifest: { revision: 'r1', base: BASE },
    });
    const { cache } = await refreshFundHoldings(
      fetch,
      old as unknown as HoldingsCache,
      TODAY,
    );
    expect(urls).toEqual([MANIFEST_URL, REPORTS_URL, NAMES_URL]);
    expect(cache?.version).toBe(HOLDINGS_CACHE_VERSION);
  });

  it.each([
    ['cannot be read', { namesStatus: 500 }],
    ['has an unexpected shape', { names: { nope: true } }],
  ])('keeps the reports without names when the names file %s', async (_, o) => {
    const { fetch } = fakeFetch(o);
    const { cache, error } = await refreshFundHoldings(fetch, null, TODAY);
    expect(error).toBeNull();
    expect(cache?.reports[1].holdings[0]).toMatchObject({
      ticker: 'ACB',
      name: null,
      sector: null,
    });
  });

  it.each([
    '//evil.example/data/snapshots/x/',
    '/data/snapshots/../../x/',
    'https://evil.example/data/snapshots/x/',
    '/data/snapshots/abc',
  ])('refuses a manifest base of %s and fetches nothing more', async (base) => {
    const { fetch, urls } = fakeFetch({ manifest: { revision: 'r2', base } });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
    expect(urls).toEqual([MANIFEST_URL]);
  });

  it.each([
    ['a row with five cells', row('Cổ phiếu', 'ACB', 1, 1, 1)],
    ['a percent that is text', row('Cổ phiếu', 'ACB', 1, 1, 1, '4.2')],
    ['a row that is not JSON', 'not json'],
    ['an empty ticker', row('Cổ phiếu', '', 1, 1, 1, 4.2)],
  ])('is an error, keeping the old copy, for %s', async (_, bad) => {
    const { fetch } = fakeFetch({
      reports: [report('VESAF', '2026-09', [bad])],
    });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('is an error, keeping the old copy, when a report is over the row limit', async () => {
    const rows = Array.from({ length: MAX_HOLDINGS + 1 }, (_, i) =>
      row('Cổ phiếu', `T${i}`, 1, 1, 1, 0.1),
    );
    const { fetch } = fakeFetch({
      reports: [report('VESAF', '2026-09', rows)],
    });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('is an error, keeping the old copy, when the source lists too many funds', async () => {
    const reports = Array.from({ length: MAX_REPORTS + 1 }, (_, i) =>
      report(`F${i}`, '2026-09', [row('Cổ phiếu', 'ACB', 1, 1, 1, 1)]),
    );
    const { fetch } = fakeFetch({ reports });
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('keeps the old copy, unchecked, when the network fails', async () => {
    const fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof globalThis.fetch;
    const result = await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(result.cache).toBe(CACHED);
    expect(result.error).toEqual(expect.any(String));
  });

  it('has no copy and an error when the first read fails', async () => {
    const { fetch } = fakeFetch({ manifestStatus: 500 });
    const result = await refreshFundHoldings(fetch, null, TODAY);
    expect(result.cache).toBeNull();
    expect(result.error).toEqual(expect.any(String));
  });

  it('asks only for the public files, with nothing about the user', async () => {
    const { fetch, urls } = fakeFetch();
    await refreshFundHoldings(fetch, CACHED, TODAY);
    expect(urls).toEqual([MANIFEST_URL, REPORTS_URL, NAMES_URL]);
  });
});

describe('latestReports', () => {
  const holding = (ticker: string, percent: number) => ({
    assetClass: 'STOCK' as const,
    ticker,
    name: `${ticker} name`,
    sector: 'Ngân hàng',
    units: 10,
    value: 100,
    percent,
  });

  it('keeps the newest report of each fund, whatever the order, in the shape allocation takes', () => {
    expect(
      latestReports([
        { code: 'DCDS', period: '2026-09', holdings: [holding('ACB', 2)] },
        { code: 'DCDS', period: '2026-08', holdings: [holding('MBB', 1)] },
        { code: 'VESAF', period: '2026-09', holdings: [holding('FPT', 3)] },
      ]),
    ).toEqual([
      {
        code: 'DCDS',
        period: '2026-09',
        holdings: [{ assetClass: 'STOCK', ticker: 'ACB', name: 'ACB name', percent: 2 }],
      },
      {
        code: 'VESAF',
        period: '2026-09',
        holdings: [{ assetClass: 'STOCK', ticker: 'FPT', name: 'FPT name', percent: 3 }],
      },
    ]);
  });
});
