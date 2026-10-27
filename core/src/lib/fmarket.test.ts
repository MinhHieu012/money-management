import { describe, expect, it } from 'vitest';
import { fetchFmarketHistory, fetchFmarketNavs, refreshNavHistory } from './fmarket';

const FILTER_URL = 'https://api.fmarket.vn/res/products/filter';
const HISTORY_URL = 'https://api.fmarket.vn/res/product/get-nav-history';
const TODAY = '2026-10-20';

const ROWS = [
  { id: 23, code: 'VESAF', shortName: 'VESAF' },
  { id: 41, code: 'VMPF', shortName: 'VMEEF' },
  { id: 7, code: 'VEOF', shortName: 'VEOF' },
];

const HISTORY: Record<number, unknown> = {
  23: [
    { nav: 21000, navDate: '2026-10-15' },
    { nav: 21100.4, navDate: '2026-10-16' },
    { nav: 21234.56, navDate: '2026-10-19' },
  ],
  41: [{ nav: 15000.123, navDate: '2026-10-17' }],
  7: [],
};

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

/** A fetch answering like Fmarket from the tables above; records calls. */
function fakeFetch(
  overrides: {
    rows?: unknown;
    history?: Record<number, unknown>;
    filterStatus?: number;
  } = {},
) {
  const calls: Call[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === FILTER_URL) {
      return json(
        { data: { rows: overrides.rows ?? ROWS } },
        overrides.filterStatus ?? 200,
      );
    }
    if (url === HISTORY_URL) {
      const { productId } = JSON.parse(String(init?.body)) as {
        productId: number;
      };
      const history = { ...HISTORY, ...overrides.history };
      return json({ data: history[productId] });
    }
    return json({}, 404);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const bodyOf = (call: Call): unknown => JSON.parse(String(call.init?.body));

describe('fetchFmarketNavs', () => {
  it('reads the last NAV and its date from the history', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
    expect(result).toEqual({
      navs: [{ code: 'VESAF', date: '2026-10-19', nav: 21234.56 }],
      unavailable: [],
      error: null,
    });
  });

  it('matches a fund by shortName and rounds the NAV to 2 decimals', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, ['VMEEF'], TODAY);
    expect(result.navs).toEqual([
      { code: 'VMEEF', date: '2026-10-17', nav: 15000.12 },
    ]);
  });

  it('lists a code Fmarket does not have as unavailable, not an error', async () => {
    const { fetch, calls } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, ['VESAF', 'VMMF'], TODAY);
    expect(result.error).toBeNull();
    expect(result.unavailable).toEqual(['VMMF']);
    expect(result.navs.map((n) => n.code)).toEqual(['VESAF']);
    expect(calls).toHaveLength(2);
  });

  it('matches a code regardless of case and surrounding spaces', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, [' vesaf '], TODAY);
    expect(result.navs).toEqual([
      { code: ' vesaf ', date: '2026-10-19', nav: 21234.56 },
    ]);
  });

  it('gives no NAV for a fund with an empty history, others still read', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, ['VEOF', 'VESAF'], TODAY);
    expect(result).toEqual({
      navs: [{ code: 'VESAF', date: '2026-10-19', nav: 21234.56 }],
      unavailable: [],
      error: null,
    });
  });

  it('is an error when fetch throws', async () => {
    const fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof globalThis.fetch;
    const result = await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
    expect(result.navs).toEqual([]);
    expect(result.error).toEqual(expect.any(String));
  });

  it('is an error when Fmarket answers HTTP 500', async () => {
    const { fetch } = fakeFetch({ filterStatus: 500 });
    const result = await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
    expect(result.navs).toEqual([]);
    expect(result.error).toEqual(expect.any(String));
  });

  it.each([
    ['a string', '21234.56'],
    ['negative', -1],
  ])('is an error, with no NAV at all, when nav is %s', async (_, nav) => {
    const { fetch } = fakeFetch({
      history: { 41: [{ nav, navDate: '2026-10-17' }] },
    });
    const result = await fetchFmarketNavs(fetch, ['VESAF', 'VMEEF'], TODAY);
    expect(result.navs).toEqual([]);
    expect(result.error).toEqual(expect.any(String));
  });

  it.each(['2026-10-06', '2026-10-21'])(
    'is an error when navDate %s is outside the 14 days asked for',
    async (navDate) => {
      const { fetch } = fakeFetch({ history: { 23: [{ nav: 1, navDate }] } });
      const result = await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
      expect(result.navs).toEqual([]);
      expect(result.error).toEqual(expect.any(String));
    },
  );

  it('sends the bodies Fmarket expects, with only a JSON content type', async () => {
    const { fetch, calls } = fakeFetch();
    await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
    expect(calls.map((c) => c.url)).toEqual([FILTER_URL, HISTORY_URL]);
    expect(bodyOf(calls[0])).toEqual({ types: ['NEW_FUND', 'TRADING_FUND'] });
    expect(bodyOf(calls[1])).toEqual({
      isAllData: 0,
      productId: 23,
      fromDate: '20261007',
      toDate: '20261020',
    });
    for (const call of calls) {
      expect(call.init?.method).toBe('POST');
      expect(call.init?.headers).toEqual({
        'Content-Type': 'application/json',
      });
    }
  });

  it('does not call fetch when there is no code', async () => {
    const { fetch, calls } = fakeFetch();
    const result = await fetchFmarketNavs(fetch, [], TODAY);
    expect(result).toEqual({ navs: [], unavailable: [], error: null });
    expect(calls).toHaveLength(0);
  });
});

describe('fetchFmarketNavs, history order', () => {
  it('takes the newest NAV when the history is listed newest first', async () => {
    const { fetch } = fakeFetch({
      history: { 23: [...(HISTORY[23] as unknown[])].reverse() },
    });
    const result = await fetchFmarketNavs(fetch, ['VESAF'], TODAY);
    expect(result.navs).toEqual([
      { code: 'VESAF', date: '2026-10-19', nav: 21234.56 },
    ]);
  });
});

describe('fetchFmarketHistory', () => {
  it('reads the whole history, oldest first, with NAVs rounded to 2 decimals', async () => {
    const { fetch, calls } = fakeFetch({
      history: {
        23: [
          { nav: 21100.456, navDate: '2026-10-16' },
          { nav: 10000, navDate: '2004-05-20' },
          { nav: 21000, navDate: '2026-10-15' },
        ],
      },
    });
    const result = await fetchFmarketHistory(fetch, 'vesaf', TODAY);
    expect(result).toEqual({
      points: [
        { date: '2004-05-20', nav: 10000 },
        { date: '2026-10-15', nav: 21000 },
        { date: '2026-10-16', nav: 21100.46 },
      ],
      unavailable: false,
      error: null,
    });
    expect(bodyOf(calls[1])).toEqual({
      isAllData: 1,
      productId: 23,
      fromDate: null,
      toDate: '20261020',
    });
  });

  it('says the fund is unavailable when Fmarket does not list it', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchFmarketHistory(fetch, 'VMMF', TODAY);
    expect(result).toEqual({ points: [], unavailable: true, error: null });
  });

  it('is an error, with no point at all, when a navDate is not a date', async () => {
    const { fetch } = fakeFetch({
      history: {
        23: [
          { nav: 1, navDate: '2026-10-15' },
          { nav: 1, navDate: '15/10/2026' },
        ],
      },
    });
    const result = await fetchFmarketHistory(fetch, 'VESAF', TODAY);
    expect(result.points).toEqual([]);
    expect(result.error).toEqual(expect.any(String));
  });
});

describe('refreshNavHistory', () => {
  const kept = { checkedOn: '2026-10-19', unavailable: false, points: [{ date: '2026-10-16', nav: 1 }] };

  it('keeps a copy checked today without asking, unless forced', async () => {
    const today = { ...kept, checkedOn: TODAY };
    const first = fakeFetch();
    expect(await refreshNavHistory(first.fetch, today, 'VESAF', TODAY, false)).toEqual({ cache: today, error: null });
    expect(first.calls).toHaveLength(0);
    const forced = fakeFetch();
    const { cache } = await refreshNavHistory(forced.fetch, today, 'VESAF', TODAY, true);
    expect(forced.calls).toHaveLength(2);
    expect(cache?.points).toHaveLength(3);
  });

  it('reads the whole history again on a new day', async () => {
    const { fetch } = fakeFetch();
    const { cache, error } = await refreshNavHistory(fetch, kept, 'VESAF', TODAY, false);
    expect(error).toBeNull();
    expect(cache).toEqual({ checkedOn: TODAY, unavailable: false, points: expect.any(Array) });
    expect(cache?.points).toHaveLength(3);
  });

  it('keeps the old copy, still unchecked today, with the reason when the read fails', async () => {
    const { fetch } = fakeFetch({ filterStatus: 500 });
    const result = await refreshNavHistory(fetch, kept, 'VESAF', TODAY, false);
    expect(result.cache).toBe(kept);
    expect(result.error).toEqual(expect.any(String));
  });
});
