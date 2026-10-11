import * as ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import answers from './__fixtures__/backend-answers.json';
import { createLocalApi } from './index';
import type { Data, LocalApi } from './index';

// The API on the device, checked request by request against the answers the NestJS backend
// gave to the same requests before it was removed (`__fixtures__/backend-answers.json`, 468
// answers recorded from the real server on a real database). The backend was the reference
// implementation; this suite is what keeps the behaviour it defined.
//
// The tests run in order and build on each other's data, and every request must match the
// next recorded answer. A deliberate change of behaviour therefore means updating the
// fixture entry for that request, which makes the change visible in review. A request added
// in the middle shifts the ones after it: add new scenarios at the end, or in a new file.

vi.setConfig({ testTimeout: 60_000 });

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface Call {
  query?: Record<string, string | number | boolean>;
  body?: object;
  file?: Buffer | string;
  language?: string;
}

interface Answer {
  status: number;
  body: unknown;
}

const TIMESTAMPS = ['createdAt', 'updatedAt', 'exportedAt', 'archivedAt'];

/** Drops the moments a recording cannot share; `archivedAt` keeps whether it is set. */
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key === 'archivedAt' || !TIMESTAMPS.includes(key))
      .map(([key, v]) => [key, key === 'archivedAt' ? v !== null : comparable(v)]),
  );
}

/** As it would come back from a JSON file: dates as text, no undefined. */
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const today = new Date();
const todayText = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
/** File names carry the day (and time) they were made; the recording has placeholders there. */
const stable = (filename: string | undefined) => (filename ?? '').replace(todayText, '<today>').replace(/<today>-\d{4}/, '<today>-<time>');

describe('the API on the device answers as the backend did', () => {
  let local: LocalApi;
  let next = 0;
  /** The recorded answer the next request has to match. */
  const expected = () => (answers as Record<string, unknown>[])[next++];

  const categoryIds: Record<string, number> = {};
  const methodIds: Record<string, number> = {};

  const ask = (method: Method, path: string, call: Call) =>
    local.request({
      method,
      path,
      params: call.query,
      body: call.body,
      file: call.file === undefined ? undefined : new Uint8Array(Buffer.from(call.file)),
      language: call.language,
    });

  /** Sends a request and expects the recorded answer; returns the body. */
  async function both<T = unknown>(method: Method, path: string, call: Call = {}, expectedStatus?: number): Promise<T> {
    const answer = await ask(method, path, call);
    const label = `${method} ${path} ${JSON.stringify(call.query ?? call.body ?? '')}`;
    const reference = expected();
    // The backend worded validation failures itself; only that the request is refused is kept.
    if (reference.validation) {
      expect({ label, status: answer.status }).toEqual({ label: reference.label, status: reference.status });
    } else {
      expect(plain({ label, ...(comparable({ status: answer.status, body: answer.body ?? {} }) as Answer) })).toEqual(reference);
    }
    if (expectedStatus !== undefined) expect(answer.status).toBe(expectedStatus);
    return answer.body as T;
  }

  const get = <T = unknown>(path: string, query?: Call['query'], status = 200) => both<T>('GET', path, { query }, status);
  const post = <T = unknown>(path: string, body: object, status = 201) => both<T>('POST', path, { body }, status);
  const patch = <T = unknown>(path: string, body: object, status = 200) => both<T>('PATCH', path, { body }, status);
  const del = (path: string, query?: Call['query'], status = 204) => both('DELETE', path, { query }, status);
  const upload = <T = unknown>(path: string, file: Buffer | string, query?: Call['query'], status = 200) =>
    both<T>('POST', path, { file, query }, status);

  /** The cells of every sheet of a workbook. */
  async function sheets(file: Uint8Array | Buffer) {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(file) as unknown as ArrayBuffer);
    return book.worksheets.map((sheet) => {
      const rows: unknown[][] = [];
      sheet.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
      return { name: sheet.name, rows };
    });
  }

  /**
   * Downloads a file and expects the recorded name and content. Returns the bytes twice,
   * under the names the scenarios below use.
   */
  async function download(method: Method, path: string, call: Call = {}) {
    const answer = await ask(method, path, call);
    expect(answer.status).toBe(200);
    const bytes = answer.file?.bytes ?? new Uint8Array();
    const filename = answer.file?.filename;
    expect(
      plain({
        label: `download ${method} ${path} ${JSON.stringify(call.query ?? '')}`,
        filename: stable(filename),
        content: filename?.endsWith('.json') ? comparable(JSON.parse(new TextDecoder().decode(bytes))) : await sheets(bytes),
      }),
    ).toEqual(expected());
    return { server: Buffer.from(bytes), local: bytes };
  }

  async function workbook(rows: unknown[][]) {
    const book = new ExcelJS.Workbook();
    book.addWorksheet('Transactions').addRows(rows);
    return Buffer.from(await book.xlsx.writeBuffer());
  }

  const expense = (
    category: string,
    amount: number,
    date: string,
    extra: object = {},
  ) => ({
    type: 'EXPENSE',
    amount,
    categoryId: categoryIds[category],
    paymentMethodId: methodIds['Ví điện tử'],
    date,
    ...extra,
  });
  const income = (amount: number, date: string, extra: object = {}) => ({
    type: 'INCOME',
    amount,
    categoryId: categoryIds['Lương'],
    paymentMethodId: methodIds['Ngân hàng'],
    date,
    ...extra,
  });

  /** Every list the apps show, checked against the reference. */
  async function everything() {
    await get('/categories', { includeArchived: true });
    await get('/payment-methods');
    await get('/transactions', { pageSize: 100 });
    await get('/reminders');
    await get('/settings');
    for (const month of ['2026-08', '2026-09', '2026-10', '2026-11']) {
      await get('/budgets', { month });
    }
    await get('/notifications', { date: '2026-10-15', time: '22:00' });
  }

  beforeAll(() => {
    let saved: Data | null = null;
    local = createLocalApi({
      persistence: {
        load: () => Promise.resolve(saved),
        // Stored as text, as a real store would, so nothing is shared by reference.
        save: (data) => {
          saved = JSON.parse(JSON.stringify(data)) as Data;
          return Promise.resolve();
        },
      },
      loadExcel: () => Promise.resolve(ExcelJS),
    });
  });

  it('starts from the same defaults', async () => {
    const categories = await get<{ id: number; name: string }[]>('/categories');
    for (const c of categories) categoryIds[c.name] = c.id;
    const methods =
      await get<{ id: number; name: string }[]>('/payment-methods');
    for (const m of methods) methodIds[m.name] = m.id;
    await get('/categories', { type: 'INCOME', includeArchived: true });
    await get('/categories', { type: 'OTHER' }, 400);
    await everything();
    await get('/nothing-here', undefined, 404);
  });

  it('records, changes, deletes and restores transactions', async () => {
    await post(
      '/transactions',
      expense('Ăn uống', 50000, '2026-10-10', {
        time: '12:30',
        note: 'Ăn trưa',
      }),
    );
    await post(
      '/transactions',
      expense('Ăn uống', 35000, '2026-10-10', {
        time: '07:15',
        note: '  Cà phê sáng  ',
      }),
    );
    await post(
      '/transactions',
      expense('Đi lại', 120000, '2026-10-11', { note: '' }),
    );
    await post(
      '/transactions',
      expense('Mua sắm', 899000, '2026-10-12', { time: null, note: null }),
    );
    await post(
      '/transactions',
      expense('Nhà ở', 4500000, '2026-10-01', { note: 'Tiền nhà' }),
    );
    await post(
      '/transactions',
      expense('Ăn uống', 62000, '2026-09-28', { time: '19:00' }),
    );
    await post('/transactions', expense('Giải trí', 250000, '2026-09-15'));
    await post(
      '/transactions',
      income(15000000, '2026-10-05', { note: 'Lương tháng 10' }),
    );
    await post(
      '/transactions',
      income(14000000, '2026-09-05', { note: 'Lương tháng 9' }),
    );
    await post('/transactions', income(999999999999, '2026-08-20'));

    // Refused the same way.
    await post('/transactions', expense('Ăn uống', 0, '2026-10-10'), 400);
    await post('/transactions', expense('Ăn uống', 1.5, '2026-10-10'), 400);
    await post(
      '/transactions',
      expense('Ăn uống', 1000000000000, '2026-10-10'),
      400,
    );
    await post('/transactions', expense('Ăn uống', 1000, '2026-02-30'), 400);
    await post('/transactions', expense('Ăn uống', 1000, '10/10/2026'), 400);
    await post(
      '/transactions',
      expense('Ăn uống', 1000, '2026-10-10', { time: '25:00' }),
      400,
    );
    await post(
      '/transactions',
      expense('Ăn uống', 1000, '2026-10-10', { note: 'x'.repeat(256) }),
      400,
    );
    await post(
      '/transactions',
      expense('Ăn uống', 1000, '2026-10-10', { extra: true }),
      400,
    );
    await post(
      '/transactions',
      { ...expense('Ăn uống', 1000, '2026-10-10'), type: 'TRANSFER' },
      400,
    );
    await post(
      '/transactions',
      {
        ...expense('Ăn uống', 1000, '2026-10-10'),
        categoryId: categoryIds['Lương'],
      },
      400,
    );
    await post(
      '/transactions',
      { ...expense('Ăn uống', 1000, '2026-10-10'), categoryId: 9999 },
      400,
    );
    await post(
      '/transactions',
      { ...expense('Ăn uống', 1000, '2026-10-10'), paymentMethodId: 9999 },
      400,
    );
    await both(
      'POST',
      '/transactions',
      {
        body: { ...expense('Ăn uống', 1000, '2026-10-10'), categoryId: 9999 },
        language: 'en',
      },
      400,
    );

    await get('/transactions');
    for (const sort of ['date_desc', 'date_asc', 'amount_desc', 'amount_asc']) {
      await get('/transactions', { sort });
    }
    await get('/transactions', { page: 2, pageSize: 3 });
    await get('/transactions', { page: 9, pageSize: 100 });
    await get('/transactions', { q: 'an trua' });
    await get('/transactions', { q: 'LƯƠNG' });
    await get('/transactions', { q: 'di lai' });
    await get('/transactions', { q: 'không có gì' });
    await get('/transactions', { type: 'INCOME' });
    await get('/transactions', {
      categoryId: categoryIds['Ăn uống'],
      sort: 'amount_asc',
    });
    await get('/transactions', { paymentMethodId: methodIds['Ngân hàng'] });
    await get('/transactions', { from: '2026-10-01', to: '2026-10-10' });
    await get('/transactions', { from: '2026-10-11' });
    await get('/transactions', { to: '2026-09-30', type: 'EXPENSE', q: 'an' });
    await get('/transactions', { pageSize: 101 }, 400);
    await get('/transactions', { page: 0 }, 400);
    await get('/transactions', { sort: 'newest' }, 400);
    await get('/transactions', { from: '2026-13-01' }, 400);
    await get('/transactions', { unknown: 1 }, 400);

    await get('/transactions/1');
    await get('/transactions/9999', undefined, 404);
    await get('/transactions/abc', undefined, 400);
    await both('GET', '/transactions/9999', { language: 'en' }, 404);

    await patch('/transactions/1', { amount: 55000 });
    await patch('/transactions/1', { note: null, time: null });
    await patch('/transactions/2', { note: 'Cà phê', date: '2026-10-09' });
    await patch('/transactions/3', {
      type: 'INCOME',
      categoryId: categoryIds['Thưởng'],
    });
    await patch('/transactions/3', { type: 'EXPENSE' }, 400);
    await patch('/transactions/3', {
      type: 'EXPENSE',
      categoryId: categoryIds['Đi lại'],
      paymentMethodId: methodIds['Thẻ'],
    });
    await patch('/transactions/1', { amount: 0 }, 400);
    await patch('/transactions/1', { id: 5 }, 400);
    await patch('/transactions/9999', { amount: 1 }, 404);

    await del('/transactions/7');
    await del('/transactions/7', undefined, 404);
    await get('/transactions/7', undefined, 404);
    await patch('/transactions/7', { amount: 1 }, 404);
    await get('/transactions', { pageSize: 100 });
    await both('POST', '/transactions/7/restore', {}, 200);
    await both('POST', '/transactions/9999/restore', {}, 404);
    await del('/transactions/6');
    await get('/transactions', { pageSize: 100 });
  });

  it('computes the same statistics', async () => {
    const ranges = [
      { from: '2026-10-01', to: '2026-10-31' },
      { from: '2026-09-01', to: '2026-10-31' },
      { from: '2026-10-05', to: '2026-10-11' },
      { from: '2026-01-01', to: '2026-12-31' },
      { from: '2025-01-01', to: '2025-01-31' },
      { from: '2026-10-10', to: '2026-10-10' },
    ];
    for (const range of ranges) {
      await get('/statistics/summary', range);
      await get('/statistics/categories', range);
      await get('/statistics/categories', { ...range, type: 'INCOME' });
      await get('/statistics/timeseries', range);
      await get('/statistics/timeseries', { ...range, granularity: 'month' });
    }
    await get(
      '/statistics/summary',
      { from: '2026-10-31', to: '2026-10-01' },
      400,
    );
    await get(
      '/statistics/summary',
      { from: '2015-01-01', to: '2026-10-01' },
      400,
    );
    await get('/statistics/summary', { from: '2026-10-01' }, 400);
    await get(
      '/statistics/categories',
      { from: '2026-10-01', to: '2026-10-31', type: 'ALL' },
      400,
    );
    await get(
      '/statistics/timeseries',
      { from: '2026-10-01', to: '2026-10-31', granularity: 'week' },
      400,
    );
  });

  it('tracks budgets against spending', async () => {
    await post('/budgets', { month: '2026-10', amount: 6000000 });
    await post('/budgets', {
      month: '2026-10',
      categoryId: categoryIds['Ăn uống'],
      amount: 100000,
    });
    await post('/budgets', {
      month: '2026-10',
      categoryId: categoryIds['Mua sắm'],
      amount: 800000,
    });
    await post(
      '/budgets',
      { month: '2026-10', categoryId: null, amount: 1 },
      409,
    );
    await post(
      '/budgets',
      { month: '2026-10', categoryId: categoryIds['Ăn uống'], amount: 1 },
      409,
    );
    await post(
      '/budgets',
      { month: '2026-10', categoryId: categoryIds['Lương'], amount: 1 },
      400,
    );
    await post(
      '/budgets',
      { month: '2026-10', categoryId: 9999, amount: 1 },
      400,
    );
    await post('/budgets', { month: '2026-13', amount: 1 }, 400);
    await post('/budgets', { month: '2026-10', amount: 0 }, 400);
    await get('/budgets', { month: '2026-10' });
    await get('/budgets', { month: '2026-09' });
    await get('/budgets', { month: 'October' }, 400);

    await patch('/budgets/2', { amount: 90000 });
    await patch('/budgets/2', { amount: 85000 });
    await patch('/budgets/2', { amount: 0 }, 400);
    await patch('/budgets/2', { month: '2026-11', amount: 5 }, 400);
    await patch('/budgets/9999', { amount: 5 }, 404);
    await get('/budgets', { month: '2026-10' });

    await patch('/settings', { budgetThresholds: [90, 50, 100] });
    await get('/budgets', { month: '2026-10' });
    await patch('/settings', { budgetThresholds: [] }, 400);
    await patch('/settings', { budgetThresholds: [50, 50] }, 400);
    await patch('/settings', { budgetThresholds: [0] }, 400);
    await patch('/settings', { budgetThresholds: [1, 2, 3, 4, 5, 6, 7] }, 400);
    await patch('/settings', { currency: 'USD' }, 400);
    await patch('/settings', {});
    await patch('/settings', { budgetThresholds: [80, 100] });

    await post(
      '/budgets/copy',
      { fromMonth: '2026-10', toMonth: '2026-11' },
      200,
    );
    await post(
      '/budgets/copy',
      { fromMonth: '2026-10', toMonth: '2026-11' },
      200,
    );
    await post(
      '/budgets/copy',
      { fromMonth: '2026-07', toMonth: '2026-08' },
      200,
    );
    await post('/budgets/copy', { fromMonth: '2026-10' }, 400);
    await get('/budgets', { month: '2026-11' });
    await del('/budgets/3');
    await del('/budgets/3', undefined, 404);
    await post('/budgets', {
      month: '2026-10',
      categoryId: categoryIds['Mua sắm'],
      amount: 900000,
    });
    await get('/budgets', { month: '2026-10' });
  });

  it('keeps reminders and raises the same notifications', async () => {
    await post('/reminders', {
      type: 'DAILY',
      title: ' Ghi chi tiêu ',
      time: '20:30',
    });
    await post('/reminders', { type: 'DAILY', title: 'Thiếu giờ' }, 400);
    await post('/reminders', {
      type: 'RECURRING_PAYMENT',
      title: 'Internet',
      amount: 220000,
      dayOfMonth: 15,
      categoryId: categoryIds['Nhà ở'],
    });
    await post('/reminders', {
      type: 'RECURRING_PAYMENT',
      title: 'Tiền điện',
      amount: 600000,
      dayOfMonth: 31,
    });
    await post(
      '/reminders',
      { type: 'RECURRING_PAYMENT', title: 'Thiếu', amount: 1000 },
      400,
    );
    await post(
      '/reminders',
      {
        type: 'RECURRING_PAYMENT',
        title: 'Sai',
        amount: 1000,
        dayOfMonth: 5,
        categoryId: categoryIds['Lương'],
      },
      400,
    );
    await post(
      '/reminders',
      { type: 'RECURRING_PAYMENT', title: 'Sai', amount: 1000, dayOfMonth: 32 },
      400,
    );
    await post(
      '/reminders',
      { type: 'WEEKLY', title: 'Sai', time: '08:00' },
      400,
    );
    await post('/reminders', { type: 'DAILY', title: '', time: '08:00' }, 400);
    // A daily reminder ignores the fields of the other type.
    await post('/reminders', {
      type: 'DAILY',
      title: 'Tối',
      time: '23:00',
      amount: 5000,
      dayOfMonth: 3,
      enabled: false,
    });
    await get('/reminders');

    await patch('/reminders/2', { time: '06:00', title: 'Sáng' });
    await patch('/reminders/2', { time: null }, 400);
    await patch('/reminders/3', { amount: 250000, categoryId: null });
    await patch('/reminders/3', { amount: null }, 400);
    await patch('/reminders/3', { categoryId: categoryIds['Lương'] }, 400);
    await patch('/reminders/3', { type: 'DAILY' }, 400);
    await patch('/reminders/4', { enabled: false });
    await patch('/reminders/4', { enabled: true, dayOfMonth: 12 });
    await patch('/reminders/9999', { enabled: false }, 404);
    await get('/reminders');

    const moments = [
      { date: '2026-10-10', time: '05:00' },
      { date: '2026-10-10', time: '23:30' },
      { date: '2026-10-12', time: '09:00' },
      { date: '2026-10-13', time: '21:30' },
      { date: '2026-10-15', time: '08:00' },
      { date: '2026-10-20', time: '22:00' },
      { date: '2026-11-13', time: '22:00' },
      { date: '2026-02-27', time: '22:00' },
    ];
    for (const moment of moments) {
      await both('GET', '/notifications', { query: moment });
      await both('GET', '/notifications', {
        query: moment,
        language: 'en-US,en;q=0.9',
      });
    }
    await get('/notifications', { date: '2026-10-32' }, 400);
    await get('/notifications', { time: '9am' }, 400);

    const due = await get<{ key: string }[]>('/notifications', {
      date: '2026-10-20',
      time: '22:00',
    });
    expect(due.length).toBeGreaterThan(1);
    await post('/notifications/dismiss', { key: due[0].key }, 204);
    await post('/notifications/dismiss', { key: due[0].key }, 204);
    await post('/notifications/dismiss', { key: '' }, 400);
    await post('/notifications/dismiss', {}, 400);
    await get('/notifications', { date: '2026-10-20', time: '22:00' });

    await del('/reminders/5');
    await del('/reminders/5', undefined, 404);
    await get('/reminders');
  });

  it('applies the same rules to categories', async () => {
    await post('/categories', {
      name: ' Thú cưng ',
      type: 'EXPENSE',
      icon: '🐶',
      color: '#92400E',
    });
    await post(
      '/categories',
      { name: 'Thú cưng', type: 'EXPENSE', icon: '🐶', color: '#92400E' },
      409,
    );
    await both(
      'POST',
      '/categories',
      {
        body: {
          name: 'Thú cưng',
          type: 'EXPENSE',
          icon: '🐶',
          color: '#92400E',
        },
        language: 'en',
      },
      409,
    );
    // The same name is free in the other type.
    await post('/categories', {
      name: 'Thú cưng',
      type: 'INCOME',
      icon: '🐶',
      color: '#fff',
    });
    await post(
      '/categories',
      { name: '', type: 'EXPENSE', icon: '🐶', color: '#92400E' },
      400,
    );
    await post(
      '/categories',
      { name: 'x'.repeat(51), type: 'EXPENSE', icon: '🐶', color: '#92400E' },
      400,
    );
    await post(
      '/categories',
      { name: 'Màu sai', type: 'EXPENSE', icon: '🐶', color: 'red' },
      400,
    );
    await post(
      '/categories',
      { name: 'Thiếu icon', type: 'EXPENSE', color: '#92400E' },
      400,
    );
    const pets = (categoryIds['Thú cưng'] = 14);

    await patch(`/categories/${pets}`, { name: 'Thú nuôi', color: '#14B8A6' });
    await patch(`/categories/${pets}`, { name: 'Ăn uống' }, 409);
    await patch(`/categories/${pets}`, { type: 'INCOME' }, 400);
    await patch('/categories/9999', { name: 'Không có' }, 404);

    await post(
      '/transactions',
      expense('Thú cưng', 300000, '2026-10-14', { note: 'Thức ăn cho mèo' }),
    );
    await post('/budgets', {
      month: '2026-10',
      categoryId: pets,
      amount: 500000,
    });
    await post('/reminders', {
      type: 'RECURRING_PAYMENT',
      title: 'Tiêm phòng',
      amount: 400000,
      dayOfMonth: 20,
      categoryId: pets,
    });

    await both('POST', `/categories/${pets}/archive`, {}, 200);
    await get('/categories');
    await get('/categories', { includeArchived: true });
    await get('/categories', { includeArchived: 'false' });
    await post('/transactions', expense('Thú cưng', 1000, '2026-10-14'), 400);
    // Other fields of a transaction in an archived category can still change.
    await patch('/transactions/11', { amount: 310000 });
    await post(
      '/budgets/copy',
      { fromMonth: '2026-10', toMonth: '2026-12' },
      200,
    );
    await get('/budgets', { month: '2026-12' });
    await both('POST', `/categories/${pets}/restore`, {}, 200);
    await both('POST', '/categories/9999/archive', {}, 404);

    await del(`/categories/${pets}`, undefined, 409);
    await both('DELETE', `/categories/${pets}`, { language: 'en' }, 409);
    await del(`/categories/${pets}`, { reassignTo: categoryIds['Lương'] }, 400);
    await del(`/categories/${pets}`, { reassignTo: pets }, 400);
    await del(`/categories/${pets}`, { reassignTo: 9999 }, 404);
    await del(`/categories/${pets}`, { reassignTo: categoryIds['Khác'] });
    await del(`/categories/${pets}`, undefined, 404);
    // Its budget went with it and its reminder lost the category.
    await everything();

    // A category whose only transaction is deleted can go, and takes that transaction along.
    await post('/categories', {
      name: 'Tạm',
      type: 'EXPENSE',
      icon: '📦',
      color: '#64748B',
    });
    await post('/transactions', expense('Khác', 1000, '2026-10-14'));
    await patch('/transactions/12', { categoryId: 16 });
    await del('/transactions/12');
    await del('/categories/16');
    await both('POST', '/transactions/12/restore', {}, 404);
    await everything();
  });

  it('imports and exports Excel the same way', async () => {
    const template = await download('GET', '/data/excel/template');
    expect(await sheets(template.local)).toEqual(await sheets(template.server));
    const english = await download('GET', '/data/excel/template', {
      language: 'en',
    });
    expect(await sheets(english.local)).toEqual(await sheets(english.server));

    for (const query of [
      undefined,
      { scope: 'all' },
      { from: '2026-10-01', to: '2026-10-31' },
      { from: '2026-10-05' },
      { type: 'EXPENSE', q: 'an', sort: 'amount_desc' },
    ] as Call['query'][]) {
      const exported = await download('GET', '/data/excel/export', { query });
      expect(await sheets(exported.local)).toEqual(
        await sheets(exported.server),
      );
    }
    await get('/data/excel/export', { scope: 'everything' }, 400);

    const header = [
      'Type',
      'Amount',
      'Category',
      'Date',
      'Time',
      'Payment Method',
      'Note',
    ];
    const file = await workbook([
      header,
      ['EXPENSE', 45000, 'Ăn uống', '2026-10-20', '12:00', 'Tiền mặt', 'Phở'],
      ['chi', '1.250.000', 'ăn uống', '21/10/2026', '7:05', 'tiền mặt', 'Tiệc'],
      [
        'INCOME',
        2000000,
        'Thưởng',
        new Date(Date.UTC(2026, 9, 22, 9, 30)),
        null,
        'Ngân hàng',
        null,
      ],
      ['EXPENSE', 45000, 'Ăn uống', '2026-10-20', '12:00', 'Tiền mặt', 'Phở'],
      ['EXPENSE', 55000, 'Ăn uống', '2026-10-10', null, 'Ví điện tử', null],
      ['EXPENSE', 70000, 'Cà phê', '2026-10-23', null, 'Momo', 'Mới'],
      ['EXPENSE', 80000, 'cà phê', '2026-10-24', null, 'momo', null],
      ['TRANSFER', 1000, 'Ăn uống', '2026-10-20', null, 'Tiền mặt', null],
      [
        'EXPENSE',
        12.5,
        'Ăn uống',
        '2026-02-30',
        '25:61',
        'Tiền mặt',
        'x'.repeat(256),
      ],
      [null, null, null, null, null, null, null],
      ['EXPENSE', null, null, '2026-10-20', null, null, null],
      ['INCOME', 5000, 'Ăn uống', '2026-10-20', null, 'Tiền mặt', null],
    ]);

    for (const query of [
      undefined,
      { createMissing: true },
      { createMissing: 'false', importDuplicates: true },
      { createMissing: true, importDuplicates: true },
    ] as Call['query'][]) {
      await upload('/data/excel/preview', file, query);
      await both(
        'POST',
        '/data/excel/preview',
        { file, query, language: 'en' },
        200,
      );
      const errors = await download('POST', '/data/excel/errors', {
        file,
        query,
      });
      expect(await sheets(errors.local)).toEqual(await sheets(errors.server));
    }

    await upload('/data/excel/preview', 'not a workbook', undefined, 400);
    await upload(
      '/data/excel/preview',
      await workbook([['Type', 'Amount']]),
      undefined,
      400,
    );
    await upload(
      '/data/excel/preview',
      await workbook([header]),
      undefined,
      400,
    );
    await both('POST', '/data/excel/preview', {}, 400);
    await both('POST', '/data/excel/import', { language: 'en' }, 400);
    await upload(
      '/data/excel/preview',
      file,
      { createMissing: 'maybe', other: 1 },
      400,
    );

    // Nothing above wrote anything.
    await everything();

    await upload('/data/excel/import', file, { createMissing: true });
    await everything();
    await get('/transactions', { q: 'ca phe' });
    // The same file again: every row is now a duplicate.
    await upload('/data/excel/preview', file, { createMissing: true });
    await upload('/data/excel/import', file, { createMissing: true });
    await upload('/data/excel/import', file, { importDuplicates: true });
    await everything();
  });

  it('backs up and restores the same way', async () => {
    const files = await download('GET', '/data/backup');
    const original = JSON.parse(files.server.toString('utf8')) as {
      data: Record<string, Record<string, unknown>[]> & { settings: unknown };
    };
    expect(
      comparable(JSON.parse(new TextDecoder().decode(files.local))),
    ).toEqual(comparable(original));
    const backup = JSON.stringify(original);

    for (const mode of ['merge', 'replace']) {
      await upload('/data/backup/preview', backup, { mode });
    }
    await upload('/data/backup/preview', backup, { mode: 'overwrite' }, 400);
    await upload('/data/backup/preview', backup, undefined, 400);
    await both(
      'POST',
      '/data/backup/restore',
      { query: { mode: 'merge' } },
      400,
    );

    // Files that must be refused, with the same reasons in both languages.
    const broken = (change: (copy: typeof original) => void) => {
      const copy = JSON.parse(backup) as typeof original;
      change(copy);
      return JSON.stringify(copy);
    };
    const refused = [
      '{ "format": ',
      '{}',
      '[]',
      JSON.stringify({ ...original, version: 99 }),
      JSON.stringify({ ...original, version: 0 }),
      JSON.stringify({ ...original, exportedAt: 'yesterday' }),
      JSON.stringify({ ...original, data: null }),
      broken((b) => delete (b.data as Record<string, unknown>).budgets),
      broken((b) => ((b.data as Record<string, unknown>).extras = [])),
      broken((b) => (b.data.settings = { currency: 'VND' })),
      broken((b) => (b.data.transactions[0].amount = 0)),
      broken((b) => (b.data.transactions[0].date = '2026-02-30')),
      broken((b) => (b.data.transactions[0].surprise = true)),
      broken((b) => (b.data.transactions[0].categoryId = 9999)),
      broken((b) => (b.data.transactions[0].paymentMethodId = 9999)),
      broken(
        (b) =>
          (b.data.transactions[0].type =
            b.data.transactions[0].type === 'INCOME' ? 'EXPENSE' : 'INCOME'),
      ),
      broken((b) => b.data.categories.push({ ...b.data.categories[0] })),
      broken((b) => (b.data.categories[1].name = b.data.categories[0].name)),
      broken(
        (b) =>
          (b.data.budgets[1].categoryId = b.data.categories.find(
            (c) => c.type === 'INCOME',
          )?.id),
      ),
      broken((b) => (b.data.reminders[0].time = null)),
      broken((b) => b.data.transactions.forEach((x) => (x.note = 5))),
    ];
    for (const content of refused) {
      for (const language of ['vi', 'en']) {
        await both(
          'POST',
          '/data/backup/preview',
          { file: content, query: { mode: 'merge' }, language },
          400,
        );
      }
      await upload('/data/backup/restore', content, { mode: 'replace' }, 400);
    }
    await everything();

    // Change the data, then merge the earlier backup back in.
    await del('/transactions/1');
    await del('/transactions/8');
    await patch('/transactions/2', { amount: 1 });
    await patch('/budgets/1', { amount: 7000000 });
    await del('/reminders/2');
    await patch('/categories/1', { icon: '🍚' });
    await post('/categories', {
      name: 'Sau sao lưu',
      type: 'EXPENSE',
      icon: '📦',
      color: '#64748B',
    });
    await upload('/data/backup/preview', backup, { mode: 'merge' });
    await upload('/data/backup/restore', backup, { mode: 'merge' });
    await everything();
    // Merging the same file again adds nothing.
    await upload('/data/backup/restore', backup, { mode: 'merge' });
    await everything();

    // A backup that brings its own categories and payment methods.
    const foreign = broken((b) => {
      b.data.categories.push({
        ...b.data.categories[0],
        id: 500,
        name: 'Từ máy khác',
      });
      b.data.paymentMethods.push({
        ...b.data.paymentMethods[0],
        id: 500,
        name: 'Thẻ khác',
      });
      b.data.transactions.push({
        ...b.data.transactions[0],
        id: 5000,
        categoryId: 500,
        paymentMethodId: 500,
        note: 'Giao dịch lạ',
      });
      b.data.budgets.push({
        ...b.data.budgets[0],
        id: 500,
        categoryId: 500,
        month: '2026-08',
      });
      b.data.reminders.push({
        ...b.data.reminders[0],
        id: 500,
        title: 'Nhắc lạ',
      });
    });
    await upload('/data/backup/preview', foreign, { mode: 'merge' });
    await upload('/data/backup/restore', foreign, { mode: 'merge' });
    await everything();

    // Replace brings back exactly the backup, ids included.
    await upload('/data/backup/preview', backup, { mode: 'replace' });
    await upload('/data/backup/restore', backup, { mode: 'replace' });
    await everything();
    const after = await download('GET', '/data/backup');
    expect(
      comparable(JSON.parse(new TextDecoder().decode(after.local))),
    ).toEqual(comparable(JSON.parse(after.server.toString('utf8'))));

    // Ids handed out after a replace continue past everything that ever existed.
    await post('/transactions', expense('Ăn uống', 42000, '2026-10-25'));
    await post('/categories', {
      name: 'Sau khôi phục',
      type: 'INCOME',
      icon: '📦',
      color: '#64748B',
    });
    await post('/budgets', { month: '2026-07', amount: 1000 });
    await post('/reminders', {
      type: 'DAILY',
      title: 'Sau khôi phục',
      time: '10:00',
    });
    await everything();
  });

  it('used every recorded answer', () => {
    expect(next).toBe(answers.length);
  });
});
