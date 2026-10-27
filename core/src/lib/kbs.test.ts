import { describe, expect, it } from 'vitest';
import { fetchIndexHistory, refreshIndexHistory } from './kbs';

const url = (code: string) =>
  `https://kbbuddywts.kbsec.com.vn/iis-server/investment/index/${code}/data_day?sdate=01-01-2016&edate=23-10-2026`;

const DAYS: Record<string, unknown> = {
  VNINDEX: [
    { t: '2026-10-23 07:00', o: '1', h: '1', l: '1', c: '1688.52', v: '1' },
    { t: '2026-10-22 07:00', o: '1', h: '1', l: '1', c: 1670.1, v: '1' },
  ],
  VN30: [{ t: '2026-10-23 07:00', o: '1', h: '1', l: '1', c: '1888.5', v: '1' }],
};

function fakeFetch(overrides: { days?: Record<string, unknown>; status?: Record<string, number> } = {}) {
  const urls: string[] = [];
  const fetch = (async (input: string | URL | Request) => {
    const u = String(input);
    urls.push(u);
    const code = /index\/([A-Z0-9]+)\//.exec(u)?.[1] ?? '';
    const days = { ...DAYS, ...overrides.days };
    return new Response(JSON.stringify({ symbol: code, data_day: days[code] }), {
      status: overrides.status?.[code] ?? 200,
    });
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

describe('fetchIndexHistory', () => {
  it('reads both indexes oldest first, the date from t and the price from c', async () => {
    const { fetch } = fakeFetch();
    const result = await fetchIndexHistory(fetch, '2016-01-01', '2026-10-23');
    expect(result).toEqual({
      series: {
        VNINDEX: [
          { date: '2026-10-22', close: 1670.1 },
          { date: '2026-10-23', close: 1688.52 },
        ],
        VN30: [{ date: '2026-10-23', close: 1888.5 }],
      },
      error: null,
    });
  });

  it('asks only for the index code and the dates', async () => {
    const { fetch, urls } = fakeFetch();
    await fetchIndexHistory(fetch, '2016-01-01', '2026-10-23');
    expect(urls.sort()).toEqual([url('VN30'), url('VNINDEX')]);
  });

  it('is an error, with no series at all, when one index answers HTTP 500', async () => {
    const { fetch } = fakeFetch({ status: { VN30: 500 } });
    const result = await fetchIndexHistory(fetch, '2016-01-01', '2026-10-23');
    expect(result.series).toBeNull();
    expect(result.error).toEqual(expect.any(String));
  });

  it.each([
    ['a day without a date', { t: 'x', c: '1' }],
    ['a price that is not a number', { t: '2026-10-23 07:00', c: 'abc' }],
  ])('is an error for %s', async (_, day) => {
    const { fetch } = fakeFetch({ days: { VN30: [day] } });
    const result = await fetchIndexHistory(fetch, '2016-01-01', '2026-10-23');
    expect(result.series).toBeNull();
    expect(result.error).toEqual(expect.any(String));
  });
});

describe('refreshIndexHistory', () => {
  const kept = { checkedOn: '2026-10-22', series: { VNINDEX: [], VN30: [] } };

  it('asks from 2016-01-01 to today, once a day unless forced', async () => {
    const { fetch, urls } = fakeFetch();
    const { cache } = await refreshIndexHistory(fetch, kept, '2026-10-23', false);
    expect(urls.sort()).toEqual([url('VN30'), url('VNINDEX')]);
    expect(cache?.checkedOn).toBe('2026-10-23');
    const again = fakeFetch();
    await refreshIndexHistory(again.fetch, cache, '2026-10-23', false);
    expect(again.urls).toEqual([]);
    await refreshIndexHistory(again.fetch, cache, '2026-10-23', true);
    expect(again.urls).toHaveLength(2);
  });

  it('keeps the old copy with the reason when KBS fails', async () => {
    const { fetch } = fakeFetch({ status: { VNINDEX: 500 } });
    const result = await refreshIndexHistory(fetch, kept, '2026-10-23', false);
    expect(result.cache).toBe(kept);
    expect(result.error).toEqual(expect.any(String));
  });
});
