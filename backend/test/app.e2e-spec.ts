process.env.DATABASE_URL = 'file:./test.db';

import { INestApplication } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { Backup } from '../src/data/backup';
import type { Count } from '../src/data/backup.service';
import { PrismaService } from '../src/prisma/prisma.service';

interface Ref {
  id: number;
  name: string;
}
interface Category extends Ref {
  type: string;
  icon: string;
  archived: boolean;
}
interface Transaction {
  id: number;
  amount: number;
  date: string;
}
interface FullTransaction extends Transaction {
  type: string;
  time: string | null;
  note: string | null;
  category: Ref;
  paymentMethod: Ref;
}
interface ExcelReport {
  sheet: string;
  total: number;
  valid: number;
  errors: number;
  duplicates: number;
  toImport: number;
  imported?: number;
  newCategories: { name: string; type: string }[];
  newPaymentMethods: string[];
  issues: { row: number; kind: string; messages: string[] }[];
  sample: { row: number; cells: Record<string, string> }[];
}
interface RestoreReport {
  mode: string;
  version: number;
  exportedAt: string;
  counts: Record<
    'categories' | 'paymentMethods' | 'transactions' | 'budgets' | 'reminders',
    Count
  >;
}
interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}
interface CategoryStats {
  total: number;
  items: { category: Ref; amount: number; percent: number; count: number }[];
}
interface Series {
  points: { period: string; income: number; expense: number }[];
}
interface BudgetItem {
  id: number;
  category: Ref | null;
  spent: number;
}
interface Budgets {
  thresholds: number[];
  overall: BudgetItem | null;
  categories: BudgetItem[];
}
interface Notice {
  key: string;
  type: string;
  message: string;
}

// One scenario against a real SQLite database created by the migrations.
// The describe blocks run in order and build on the data of the previous ones.
describe('Money Management API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof request>;

  const categoryIds: Record<string, number> = {};
  const methodIds: Record<string, number> = {};

  const expense = (
    category: string,
    amount: number,
    date: string,
    note?: string,
  ) => ({
    type: 'EXPENSE',
    amount,
    categoryId: categoryIds[category],
    paymentMethodId: methodIds['Ví điện tử'],
    date,
    note,
  });
  const income = (amount: number, date: string, note?: string) => ({
    type: 'INCOME',
    amount,
    categoryId: categoryIds['Lương'],
    paymentMethodId: methodIds['Ngân hàng'],
    date,
    note,
  });

  // Each helper asserts the status code and returns the parsed JSON body.
  async function get<T = unknown>(path: string, status = 200): Promise<T> {
    const res = await api.get(`/api/v1${path}`).expect(status);
    return res.body as T;
  }
  async function post<T = unknown>(
    path: string,
    body: object,
    status = 201,
  ): Promise<T> {
    const res = await api.post(`/api/v1${path}`).send(body).expect(status);
    return res.body as T;
  }
  async function patch<T = unknown>(
    path: string,
    body: object,
    status = 200,
  ): Promise<T> {
    const res = await api.patch(`/api/v1${path}`).send(body).expect(status);
    return res.body as T;
  }
  async function del<T = unknown>(path: string, status = 204): Promise<T> {
    const res = await api.delete(`/api/v1${path}`).expect(status);
    return res.body as T;
  }

  /** Sends `content` as the multipart field `file`. */
  async function upload<T = unknown>(
    path: string,
    content: Buffer | string,
    status = 200,
  ): Promise<T> {
    const res = await api
      .post(`/api/v1${path}`)
      .attach('file', Buffer.from(content), 'upload')
      .expect(status);
    return res.body as T;
  }
  async function download(path: string) {
    const res = await api
      .get(`/api/v1${path}`)
      .responseType('blob')
      .expect(200);
    const header = res.headers['content-disposition'];
    return {
      file: res.body as Buffer,
      filename: /filename="(.+)"/.exec(header)?.[1] ?? '',
    };
  }
  /** An .xlsx file with the given rows on each named sheet. */
  async function workbook(sheets: Record<string, unknown[][]>) {
    const book = new Workbook();
    for (const [name, rows] of Object.entries(sheets)) {
      book.addWorksheet(name).addRows(rows);
    }
    return Buffer.from(await book.xlsx.writeBuffer());
  }
  /** The cells of a sheet, row by row, with null for an empty cell. */
  async function sheetRows(file: Buffer, name: string): Promise<unknown[][]> {
    const book = new Workbook();
    await book.xlsx.load(file as unknown as ArrayBuffer);
    const sheet = book.getWorksheet(name);
    if (!sheet) throw new Error(`No sheet named ${name}`);
    const rows: unknown[][] = [];
    sheet.eachRow((row) => {
      const values = row.values as unknown[];
      rows.push(
        Array.from(
          { length: sheet.columnCount },
          (_, i) => values[i + 1] ?? null,
        ),
      );
    });
    return rows;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    api = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
  });

  describe('fresh database', () => {
    it('seeds the default categories and payment methods', async () => {
      const categories = await get<Category[]>('/categories');
      expect(categories).toHaveLength(13);
      for (const c of categories) categoryIds[c.name] = c.id;
      expect(categories[0]).toMatchObject({
        name: 'Ăn uống',
        type: 'EXPENSE',
        icon: '🍜',
        archived: false,
      });

      const methods = await get<Ref[]>('/payment-methods');
      expect(methods.map((m) => m.name)).toEqual([
        'Tiền mặt',
        'Ngân hàng',
        'Ví điện tử',
        'Thẻ',
        'Khác',
      ]);
      for (const m of methods) methodIds[m.name] = m.id;
    });

    it('starts with empty statistics instead of failing', async () => {
      expect(
        await get('/statistics/summary?from=2026-10-01&to=2026-10-31'),
      ).toMatchObject({
        income: 0,
        expense: 0,
        balance: 0,
        change: { income: null, expense: null, balance: null },
      });
    });
  });

  describe('transactions', () => {
    const january = '/transactions?from=2025-01-01&to=2025-01-31';
    let id: number;

    it.each([
      ['a zero amount', { amount: 0 }],
      ['a fractional amount', { amount: 1500.5 }],
      ['a negative amount', { amount: -50_000 }],
      ['an amount above the supported maximum', { amount: 1_000_000_000_000 }],
      ['an impossible date', { date: '2026-02-31' }],
      ['a badly formatted time', { time: '25:00' }],
      ['an unknown property', { userId: 2 }],
    ])('rejects %s', async (_name, override) => {
      await post(
        '/transactions',
        { ...expense('Ăn uống', 50_000, '2025-01-08'), ...override },
        400,
      );
    });

    it('rejects a category of the other type', async () => {
      await post('/transactions', expense('Lương', 50_000, '2025-01-08'), 400);
    });

    it('creates an expense and stores it as an exact integer', async () => {
      const created = await post<Transaction>('/transactions', {
        ...expense('Ăn uống', 50_000, '2025-01-08', '  Ăn trưa  '),
        time: '12:30',
      });
      id = created.id;
      expect(created).toMatchObject({
        type: 'EXPENSE',
        amount: 50_000,
        date: '2025-01-08',
        time: '12:30',
        note: 'Ăn trưa',
        category: { name: 'Ăn uống', icon: '🍜' },
        paymentMethod: { name: 'Ví điện tử' },
      });

      const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
      expect(row.amount).toBe(50_000n);
      expect(row.searchText).toBe('an trua');
      expect(row.deletedAt).toBeNull();
    });

    it('lists it with pagination metadata', async () => {
      const page = await get<Page<Transaction>>(january);
      expect(page.meta).toEqual({ page: 1, pageSize: 20, total: 1 });
      expect(page.data[0].id).toBe(id);
    });

    it.each([
      ['the note without diacritics', 'an trua', 1],
      ['the category name in another case', 'ĂN UỐNG', 1],
      ['text that matches nothing', 'xe buýt', 0],
    ])('searches by %s', async (_name, q, total) => {
      const page = await get<Page<Transaction>>(
        `/transactions?q=${encodeURIComponent(q)}`,
      );
      expect(page.meta.total).toBe(total);
    });

    it('filters by type, category and payment method', async () => {
      const match = await get<Page<Transaction>>(
        `/transactions?type=EXPENSE&categoryId=${categoryIds['Ăn uống']}&paymentMethodId=${methodIds['Ví điện tử']}`,
      );
      expect(match.meta.total).toBe(1);
      const none = await get<Page<Transaction>>('/transactions?type=INCOME');
      expect(none.meta.total).toBe(0);
    });

    it('updates it', async () => {
      expect(
        await patch(`/transactions/${id}`, {
          amount: 75_000,
          note: 'Ăn tối',
          categoryId: categoryIds['Giải trí'],
        }),
      ).toMatchObject({
        amount: 75_000,
        note: 'Ăn tối',
        time: '12:30',
        category: { name: 'Giải trí' },
      });
      const detail = await get<Transaction>(`/transactions/${id}`);
      expect(detail.amount).toBe(75_000);
      const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
      expect(row.searchText).toBe('an toi');
    });

    it('sorts by amount and by date', async () => {
      await post('/transactions', expense('Đi lại', 20_000, '2025-01-09'));
      const cheapest = await get<Page<Transaction>>(
        `${january}&sort=amount_asc`,
      );
      expect(cheapest.data.map((t) => t.amount)).toEqual([20_000, 75_000]);
      const newest = await get<Page<Transaction>>(january);
      expect(newest.data.map((t) => t.date)).toEqual([
        '2025-01-09',
        '2025-01-08',
      ]);
      const secondPage = await get<Page<Transaction>>(
        `${january}&pageSize=1&page=2`,
      );
      expect(secondPage.data.map((t) => t.date)).toEqual(['2025-01-08']);
      expect(secondPage.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
    });

    it('soft-deletes it and can restore it', async () => {
      await del(`/transactions/${id}`);
      await get(`/transactions/${id}`, 404);
      expect((await get<Page<Transaction>>(january)).meta.total).toBe(1);
      const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
      expect(row.deletedAt).not.toBeNull();

      await post(`/transactions/${id}/restore`, {}, 200);
      await get(`/transactions/${id}`);
      await del(`/transactions/${id}`);
    });

    it('answers 404 for a transaction that does not exist', async () => {
      await get('/transactions/999999', 404);
      await patch('/transactions/999999', { amount: 1 }, 404);
      await del('/transactions/999999', 404);
    });

    it('refuses values the database constraints forbid', async () => {
      await expect(
        prisma.$executeRaw`UPDATE "Transaction" SET amount = 0 WHERE id = ${id}`,
      ).rejects.toThrow();
    });
  });

  describe('statistics', () => {
    const october = 'from=2026-10-01&to=2026-10-31';

    beforeAll(async () => {
      const transactions = [
        income(16_000_000, '2026-09-01', 'Lương tháng 9'),
        expense('Nhà ở', 10_000_000, '2026-09-05'),
        income(15_000_000, '2026-10-01', 'Lương tháng 10'),
        expense('Nhà ở', 3_500_000, '2026-10-02'),
        expense('Ăn uống', 1_500_000, '2026-10-03'),
        expense('Ăn uống', 1_000_000, '2026-10-20'),
        expense('Mua sắm', 1_800_000, '2026-10-20'),
        expense('Đi lại', 700_000, '2026-10-31'),
      ];
      for (const t of transactions) await post('/transactions', t);
    });

    it('summarises a month and compares it with the previous one', async () => {
      expect(await get(`/statistics/summary?${october}`)).toMatchObject({
        income: 15_000_000,
        expense: 8_500_000,
        balance: 6_500_000,
        previous: {
          from: '2026-09-01',
          to: '2026-09-30',
          income: 16_000_000,
          expense: 10_000_000,
          balance: 6_000_000,
        },
        change: { expense: -15, balance: 8.3 },
      });
    });

    it('breaks spending down by category, largest first', async () => {
      const stats = await get<CategoryStats>(
        `/statistics/categories?${october}`,
      );
      expect(stats.total).toBe(8_500_000);
      expect(
        stats.items.map((i) => [i.category.name, i.amount, i.percent, i.count]),
      ).toEqual([
        ['Nhà ở', 3_500_000, 41.2, 1],
        ['Ăn uống', 2_500_000, 29.4, 2],
        ['Mua sắm', 1_800_000, 21.2, 1],
        ['Đi lại', 700_000, 8.2, 1],
      ]);

      const incomeStats = await get<CategoryStats>(
        `/statistics/categories?${october}&type=INCOME`,
      );
      expect(incomeStats.items).toMatchObject([
        { category: { name: 'Lương' }, amount: 15_000_000, percent: 100 },
      ]);
    });

    it('returns a monthly series with empty months filled in', async () => {
      const series = await get<Series>(
        '/statistics/timeseries?from=2026-08-01&to=2026-10-31&granularity=month',
      );
      expect(series.points).toEqual([
        { period: '2026-08', income: 0, expense: 0 },
        { period: '2026-09', income: 16_000_000, expense: 10_000_000 },
        { period: '2026-10', income: 15_000_000, expense: 8_500_000 },
      ]);
    });

    it('returns a daily series covering every day of the range', async () => {
      const { points } = await get<Series>(`/statistics/timeseries?${october}`);
      expect(points).toHaveLength(31);
      expect(points.find((p) => p.period === '2026-10-20')).toEqual({
        period: '2026-10-20',
        income: 0,
        expense: 2_800_000,
      });
      expect(points.reduce((sum, p) => sum + p.expense, 0)).toBe(8_500_000);
    });

    it('ignores deleted transactions', async () => {
      const created = await post<Transaction>(
        '/transactions',
        expense('Khác', 999_000, '2026-10-15'),
      );
      await del(`/transactions/${created.id}`);
      expect(await get(`/statistics/summary?${october}`)).toMatchObject({
        expense: 8_500_000,
      });
    });

    it('rejects a missing or reversed range', async () => {
      await get('/statistics/summary', 400);
      await get('/statistics/summary?from=2026-10-31&to=2026-10-01', 400);
    });
  });

  describe('budgets', () => {
    const month = '2026-10';
    const entertainment = async () => {
      const budgets = await get<Budgets>(`/budgets?month=${month}`);
      return budgets.categories.find((b) => b.category?.name === 'Giải trí')!;
    };

    it('tracks the overall budget against total spending', async () => {
      await post('/budgets', { month, amount: 10_000_000 });
      const budgets = await get<Budgets>(`/budgets?month=${month}`);
      expect(budgets.thresholds).toEqual([80, 100]);
      expect(budgets.overall).toMatchObject({
        category: null,
        amount: 10_000_000,
        spent: 8_500_000,
        remaining: 1_500_000,
        percent: 85,
        status: 'warning',
        reachedThreshold: 80,
      });
    });

    it('rejects a second budget for the same scope and month', async () => {
      await post('/budgets', { month, amount: 5_000_000 }, 409);
    });

    it('rejects a budget for an income category', async () => {
      await post(
        '/budgets',
        { month, categoryId: categoryIds['Lương'], amount: 1_000_000 },
        400,
      );
    });

    it('moves from ok to warning to exceeded as expenses are added', async () => {
      await post('/budgets', {
        month,
        categoryId: categoryIds['Giải trí'],
        amount: 1_000_000,
      });
      expect(await entertainment()).toMatchObject({
        spent: 0,
        percent: 0,
        status: 'ok',
      });

      await post('/transactions', expense('Giải trí', 900_000, '2026-10-10'));
      expect(await entertainment()).toMatchObject({
        spent: 900_000,
        remaining: 100_000,
        percent: 90,
        status: 'warning',
        reachedThreshold: 80,
      });

      await post('/transactions', expense('Giải trí', 200_000, '2026-10-11'));
      expect(await entertainment()).toMatchObject({
        spent: 1_100_000,
        remaining: -100_000,
        percent: 110,
        status: 'exceeded',
      });
      const budgets = await get<Budgets>(`/budgets?month=${month}`);
      expect(budgets.overall?.spent).toBe(9_600_000);
    });

    it('applies the thresholds configured in settings', async () => {
      expect(
        await patch('/settings', { budgetThresholds: [100, 90] }),
      ).toMatchObject({ budgetThresholds: [90, 100] });
      const budgets = await get<Budgets>(`/budgets?month=${month}`);
      expect(budgets.overall).toMatchObject({
        percent: 96,
        reachedThreshold: 90,
      });

      await patch('/settings', { budgetThresholds: [0] }, 400);
      await patch('/settings', { budgetThresholds: [80, 100] });
    });

    it('updates the amount of a budget', async () => {
      const { id } = await entertainment();
      await patch(`/budgets/${id}`, { amount: 2_200_000 });
      expect(await entertainment()).toMatchObject({
        amount: 2_200_000,
        percent: 50,
        status: 'ok',
      });
      await patch(`/budgets/${id}`, { amount: 1_000_000 });
    });

    it('copies budgets into another month once', async () => {
      const copy = { fromMonth: month, toMonth: '2026-11' };
      expect(await post('/budgets/copy', copy, 200)).toEqual({ copied: 2 });
      expect(await post('/budgets/copy', copy, 200)).toEqual({ copied: 0 });
      const november = await get<Budgets>('/budgets?month=2026-11');
      expect(november.overall).toMatchObject({ amount: 10_000_000, spent: 0 });
      expect(november.categories).toHaveLength(1);
    });
  });

  describe('reminders and notifications', () => {
    const notices = (date: string, time: string) =>
      get<Notice[]>(`/notifications?date=${date}&time=${time}`);
    const hasType = (list: Notice[], type: string) =>
      list.some((n) => n.type === type);
    let internetId: number;

    it('raises budget alerts for the month', async () => {
      const alerts = (await notices('2026-10-15', '09:00')).filter(
        (n) => n.type === 'BUDGET_ALERT',
      );
      expect(alerts.map((n) => n.message)).toEqual([
        'Bạn đã sử dụng 80% ngân sách tổng tháng.',
        'Bạn đã vượt ngân sách Giải trí 100.000đ.',
      ]);
    });

    it('raises the seeded daily reminder in the evening of a day without transactions', async () => {
      const type = 'DAILY_REMINDER';
      expect(hasType(await notices('2026-10-15', '09:00'), type)).toBe(false);
      expect(hasType(await notices('2026-10-15', '21:30'), type)).toBe(true);
      expect(hasType(await notices('2026-10-20', '21:30'), type)).toBe(false);
    });

    it('validates what each reminder type needs', async () => {
      await post('/reminders', { type: 'DAILY', title: 'Thiếu giờ' }, 400);
      await post(
        '/reminders',
        { type: 'RECURRING_PAYMENT', title: 'Thiếu ngày', amount: 500_000 },
        400,
      );
      await post(
        '/reminders',
        {
          type: 'RECURRING_PAYMENT',
          title: 'Ngày sai',
          amount: 500_000,
          dayOfMonth: 32,
        },
        400,
      );
    });

    it('creates a recurring payment and notifies when it is due', async () => {
      const created = await post<Ref>('/reminders', {
        type: 'RECURRING_PAYMENT',
        title: 'Internet',
        amount: 500_000,
        dayOfMonth: 10,
        categoryId: categoryIds['Nhà ở'],
      });
      internetId = created.id;
      expect(created).toMatchObject({
        amount: 500_000,
        dayOfMonth: 10,
        enabled: true,
        category: { name: 'Nhà ở' },
      });

      const key = `recurring:${internetId}:2026-10`;
      const early = await notices('2026-10-05', '09:00');
      expect(early.map((n) => n.key)).not.toContain(key);
      const overdue = await notices('2026-10-12', '09:00');
      expect(overdue.find((n) => n.key === key)).toMatchObject({
        severity: 'danger',
        title: 'Internet',
        message: '500.000đ đã quá hạn 2 ngày.',
        data: { amount: 500_000, categoryId: categoryIds['Nhà ở'] },
      });
    });

    it('answers in the language the client asks for', async () => {
      const key = `recurring:${internetId}:2026-10`;
      const english = await api
        .get('/api/v1/notifications?date=2026-10-12&time=09:00')
        .set('Accept-Language', 'en-US,en;q=0.9')
        .expect(200);
      expect(
        (english.body as Notice[]).find((n) => n.key === key),
      ).toMatchObject({ message: '500,000đ overdue by 2 days.' });

      // A request with a body keeps its language too, and Vietnamese stays the default.
      const invalid = {
        ...expense('Nhà ở', 1000, '2026-10-12'),
        categoryId: 999_999,
      };
      const inEnglish = await api
        .post('/api/v1/transactions')
        .set('Accept-Language', 'en')
        .send(invalid)
        .expect(400);
      expect(inEnglish.body).toMatchObject({
        message: 'The category does not exist',
      });
      expect(await post('/transactions', invalid, 400)).toMatchObject({
        message: 'Danh mục không tồn tại',
      });
    });

    it('hides a dismissed notification but shows the next occurrence', async () => {
      const key = `recurring:${internetId}:2026-10`;
      await post('/notifications/dismiss', { key }, 204);
      await post('/notifications/dismiss', { key }, 204);
      const october = await notices('2026-10-12', '09:00');
      expect(october.map((n) => n.key)).not.toContain(key);
      const november = await notices('2026-11-10', '09:00');
      expect(november.map((n) => n.key)).toContain(
        `recurring:${internetId}:2026-11`,
      );
    });

    it('stops notifying for a disabled reminder and deletes it', async () => {
      expect(
        await patch(`/reminders/${internetId}`, {
          enabled: false,
          amount: 550_000,
        }),
      ).toMatchObject({ enabled: false, amount: 550_000, dayOfMonth: 10 });
      const november = await notices('2026-11-10', '09:00');
      expect(hasType(november, 'RECURRING_PAYMENT')).toBe(false);

      await del(`/reminders/${internetId}`);
      await del(`/reminders/${internetId}`, 404);
    });
  });

  describe('categories', () => {
    const coffee = {
      name: ' Cà phê ',
      type: 'EXPENSE',
      icon: '☕',
      color: '#92400E',
    };
    let coffeeId: number;

    it('creates, renames and rejects duplicates', async () => {
      const created = await post<Category>('/categories', coffee);
      coffeeId = created.id;
      expect(created.name).toBe('Cà phê');

      await post('/categories', coffee, 409);
      await post('/categories', { ...coffee, name: '' }, 400);
      await post('/categories', { ...coffee, name: 'Trà', color: 'red' }, 400);

      expect(
        await patch(`/categories/${coffeeId}`, {
          name: 'Cafe',
          color: '#000000',
        }),
      ).toMatchObject({ name: 'Cafe', color: '#000000', icon: '☕' });
    });

    it('deletes a category that has no transactions', async () => {
      await del(`/categories/${coffeeId}`);
      await del(`/categories/${coffeeId}`, 404);
    });

    it('refuses to delete a category that still has transactions', async () => {
      expect(
        await del(`/categories/${categoryIds['Ăn uống']}`, 409),
      ).toMatchObject({ transactionCount: 2 });
    });

    it('archives a category without touching its transactions', async () => {
      const id = categoryIds['Mua sắm'];
      const listed = async (query: string) =>
        (await get<Category[]>(`/categories?${query}`)).find(
          (c) => c.id === id,
        );

      await post(`/categories/${id}/archive`, {}, 200);
      expect(await listed('type=EXPENSE')).toBeUndefined();
      expect(await listed('includeArchived=false')).toBeUndefined();
      expect(await listed('includeArchived=true')).toMatchObject({
        archived: true,
      });

      const stats = await get<CategoryStats>(
        '/statistics/categories?from=2026-10-01&to=2026-10-31',
      );
      expect(stats.items.map((i) => i.category.name)).toContain('Mua sắm');
      await post(
        '/transactions',
        expense('Mua sắm', 10_000, '2026-10-21'),
        400,
      );

      await post(`/categories/${id}/restore`, {}, 200);
      expect(await listed('type=EXPENSE')).toMatchObject({ archived: false });
    });

    it('moves transactions to another category before deleting', async () => {
      const from = categoryIds['Ăn uống'];
      const remove = (reassignTo: number, status: number) =>
        del(`/categories/${from}?reassignTo=${reassignTo}`, status);
      await remove(categoryIds['Lương'], 400);
      await remove(from, 400);
      await remove(categoryIds['Khác'], 204);

      const stats = await get<CategoryStats>(
        '/statistics/categories?from=2026-10-01&to=2026-10-31',
      );
      expect(stats.total).toBe(9_600_000);
      const amounts = Object.fromEntries(
        stats.items.map((i) => [i.category.name, i.amount]),
      );
      expect(amounts['Khác']).toBe(2_500_000);
      expect(amounts['Ăn uống']).toBeUndefined();
    });
  });

  describe('Excel import and export', () => {
    const HEADER = [
      'Type',
      'Amount',
      'Category',
      'Date',
      'Time',
      'Payment Method',
      'Note',
    ];
    const liveCount = () =>
      prisma.transaction.count({ where: { deletedAt: null } });

    // Columns out of order, one Vietnamese header and a blank row in the middle.
    const mixedFile = () =>
      workbook({
        Transactions: [
          [
            'Ghi chú',
            'Date',
            'Type',
            'Category',
            'Amount',
            'Time',
            'Payment Method',
          ],
          [
            'Xe buýt',
            '2031-01-10',
            'EXPENSE',
            'Đi lại',
            50000,
            '12:30',
            'Tiền mặt',
          ],
          [],
          [
            'Chuyển khoản',
            '2031-01-10',
            'TRANSFER',
            'Đi lại',
            50000,
            null,
            'Tiền mặt',
          ],
          [
            'Sai tiền',
            '2031-01-10',
            'EXPENSE',
            'Đi lại',
            'abc',
            null,
            'Tiền mặt',
          ],
          [
            'Sai ngày',
            '2031-02-30',
            'EXPENSE',
            'Đi lại',
            50000,
            null,
            'Tiền mặt',
          ],
          [
            'Sai danh mục',
            '2031-01-10',
            'EXPENSE',
            'Ăn sáng',
            50000,
            null,
            'Tiền mặt',
          ],
          [
            'Lương tháng 1',
            new Date(Date.UTC(2031, 0, 1)),
            'income',
            'lương',
            15000000,
            new Date(Date.UTC(1899, 11, 30, 9, 0)),
            'Ngân hàng',
          ],
          [
            'Xe buýt',
            '10/01/2031',
            'Chi',
            'Đi lại',
            '50.000',
            '12:30',
            'Tiền mặt',
          ],
          [
            'Tiền lẻ',
            '2031-01-10',
            'EXPENSE',
            'Đi lại',
            50000.5,
            null,
            'Tiền mặt',
          ],
          [
            'Sai phương thức',
            '2031-01-10',
            'EXPENSE',
            'Đi lại',
            50000,
            null,
            'Bitcoin',
          ],
          [
            'Sai giờ',
            '2031-01-10',
            'EXPENSE',
            'Đi lại',
            50000,
            '25:00',
            'Tiền mặt',
          ],
          ['Thiếu loại và ngày', null, null, 'Đi lại', 50000, null, 'Tiền mặt'],
        ],
      });

    it('offers a template with the columns, the valid names and instructions', async () => {
      const { file, filename } = await download('/data/excel/template');
      expect(filename).toBe('transactions-template.xlsx');
      expect(await sheetRows(file, 'Transactions')).toEqual([HEADER]);
      const categories = await sheetRows(file, 'Categories');
      expect(categories[0]).toEqual([
        'Name',
        'Type',
        'Icon',
        'Color',
        'Archived',
      ]);
      expect(categories).toContainEqual([
        'Đi lại',
        'EXPENSE',
        '🚗',
        '#3B82F6',
        false,
      ]);
      expect(
        (await sheetRows(file, 'Payment Methods')).map((r) => r[0]),
      ).toContain('Ví điện tử');
      expect((await sheetRows(file, 'Instructions'))[0]).toEqual([
        'HƯỚNG DẪN NHẬP GIAO DỊCH',
      ]);
    });

    it('refuses a file it cannot use as a whole and says why', async () => {
      const before = await liveCount();
      const refuse = async (content: Buffer | string, message: string) => {
        for (const step of ['preview', 'import']) {
          const body = await upload<{ message: string }>(
            `/data/excel/${step}`,
            content,
            400,
          );
          expect(body.message).toBe(message);
        }
      };
      await refuse(
        'Type,Amount\nEXPENSE,1',
        'File không phải là file Excel (.xlsx) hợp lệ',
      );
      await refuse('', 'File không phải là file Excel (.xlsx) hợp lệ');
      await refuse(
        await workbook({
          Sheet1: [
            ['Type', 'Category', 'Note'],
            ['EXPENSE', 'Đi lại', 'x'],
          ],
        }),
        'Sheet "Sheet1" thiếu cột bắt buộc: Amount, Date, Payment Method',
      );
      await refuse(
        await workbook({ Transactions: [HEADER, []] }),
        'File không có dòng dữ liệu nào',
      );
      const noFile = await api.post('/api/v1/data/excel/import').expect(400);
      expect((noFile.body as { message: string }).message).toBe(
        'Chưa chọn file',
      );
      expect(await liveCount()).toBe(before);
    });

    it('refuses a row in an archived category instead of moving it elsewhere', async () => {
      await post(`/categories/${categoryIds['Giải trí']}/archive`, {}, 200);
      const report = await upload<ExcelReport>(
        '/data/excel/preview?createMissing=true',
        await workbook({
          Transactions: [
            HEADER,
            [
              'EXPENSE',
              90000,
              'Giải trí',
              '2031-01-05',
              null,
              'Thẻ',
              'Xem phim',
            ],
          ],
        }),
      );
      expect(report).toMatchObject({
        errors: 1,
        toImport: 0,
        newCategories: [],
      });
      expect(report.issues[0].messages).toEqual([
        'Danh mục "Giải trí" đã được lưu trữ. Hãy khôi phục danh mục trước khi nhập.',
      ]);
    });

    it('previews every row with its row number and reason, and writes nothing', async () => {
      const before = await liveCount();
      const report = await upload<ExcelReport>(
        '/data/excel/preview',
        await mixedFile(),
      );

      expect(report).toMatchObject({
        sheet: 'Transactions',
        total: 11,
        valid: 3,
        errors: 8,
        duplicates: 1,
        toImport: 2,
        newCategories: [],
        newPaymentMethods: [],
      });
      const messages = Object.fromEntries(
        report.issues.map((i) => [i.row, i.messages]),
      );
      expect(messages).toEqual({
        4: [
          'Loại giao dịch "TRANSFER" không hợp lệ (dùng EXPENSE hoặc INCOME)',
        ],
        5: ['Số tiền "abc" không hợp lệ (số nguyên từ 1 đến 999999999999)'],
        6: [
          'Ngày giao dịch "2031-02-30" không hợp lệ (dùng YYYY-MM-DD hoặc DD/MM/YYYY)',
        ],
        7: ['Không tìm thấy danh mục "Ăn sáng" thuộc loại EXPENSE'],
        9: ['Trùng với dòng 2 trong file'],
        10: [
          'Số tiền "50000.5" không hợp lệ (số nguyên từ 1 đến 999999999999)',
        ],
        11: ['Không tìm thấy phương thức thanh toán "Bitcoin"'],
        12: ['Giờ "25:00" không hợp lệ (dùng HH:mm)'],
        13: ['Thiếu Type', 'Thiếu Date'],
      });
      expect(report.issues.find((i) => i.row === 9)?.kind).toBe('duplicate');
      // The Excel date and time cells are read as the day and time they show.
      expect(report.sample[1]).toEqual({
        row: 8,
        cells: {
          type: 'INCOME',
          amount: '15000000',
          category: 'Lương',
          date: '2031-01-01',
          time: '09:00',
          paymentMethod: 'Ngân hàng',
          note: 'Lương tháng 1',
        },
      });
      expect(await liveCount()).toBe(before);
    });

    it('imports the valid rows exactly and skips the rest', async () => {
      const before = await liveCount();
      const result = await upload<ExcelReport>(
        '/data/excel/import',
        await mixedFile(),
      );
      expect(result).toMatchObject({ imported: 2, errors: 8, duplicates: 1 });
      expect(await liveCount()).toBe(before + 2);

      const { data } = await get<Page<FullTransaction>>(
        '/transactions?from=2031-01-01&to=2031-12-31&sort=date_asc',
      );
      expect(
        data.map((x) => [
          x.type,
          x.amount,
          x.category.name,
          x.date,
          x.time,
          x.paymentMethod.name,
          x.note,
        ]),
      ).toEqual([
        [
          'INCOME',
          15000000,
          'Lương',
          '2031-01-01',
          '09:00',
          'Ngân hàng',
          'Lương tháng 1',
        ],
        [
          'EXPENSE',
          50000,
          'Đi lại',
          '2031-01-10',
          '12:30',
          'Tiền mặt',
          'Xe buýt',
        ],
      ]);
      // Searching without diacritics works for imported notes too.
      const found = await get<Page<Transaction>>(
        '/transactions?q=xe%20buyt&from=2031-01-01',
      );
      expect(found.meta.total).toBe(1);
    });

    it('does not import the same file twice unless asked to', async () => {
      const before = await liveCount();
      const again = await upload<ExcelReport>(
        '/data/excel/import',
        await mixedFile(),
      );
      expect(again).toMatchObject({
        imported: 0,
        valid: 3,
        duplicates: 3,
        toImport: 0,
      });
      expect(again.issues.find((i) => i.row === 2)?.messages).toEqual([
        'Trùng với một giao dịch đã có',
      ]);
      expect(await liveCount()).toBe(before);

      const forced = await upload<ExcelReport>(
        '/data/excel/preview?importDuplicates=true',
        await mixedFile(),
      );
      expect(forced).toMatchObject({ duplicates: 3, toImport: 3 });
      const notForced = await upload<ExcelReport>(
        '/data/excel/preview?importDuplicates=false',
        await mixedFile(),
      );
      expect(notForced.toImport).toBe(0);
    });

    it('returns the refused rows as a workbook that can be fixed and imported', async () => {
      const res = await api
        .post('/api/v1/data/excel/errors')
        .attach('file', await mixedFile(), 'file.xlsx')
        .responseType('blob')
        .expect(200);
      const rows = await sheetRows(res.body as Buffer, 'Transactions');
      expect(rows[0]).toEqual([...HEADER, 'Error']);
      expect(rows).toHaveLength(9);
      expect(rows[1]).toEqual([
        'TRANSFER',
        50000,
        'Đi lại',
        '2031-01-10',
        null,
        'Tiền mặt',
        'Chuyển khoản',
        'Loại giao dịch "TRANSFER" không hợp lệ (dùng EXPENSE hoặc INCOME)',
      ]);
      expect(rows[2].slice(0, 2)).toEqual(['EXPENSE', 'abc']);

      // Fixing the type is enough for the first refused row to go in.
      rows[1][0] = 'EXPENSE';
      const fixed = await upload<ExcelReport>(
        '/data/excel/preview',
        await workbook({ Transactions: [rows[0], rows[1]] }),
      );
      expect(fixed).toMatchObject({ total: 1, errors: 0, toImport: 1 });
    });

    it('creates missing categories and payment methods only when told to', async () => {
      const file = await workbook({
        Transactions: [
          HEADER,
          [
            'EXPENSE',
            30000,
            'Ăn sáng',
            '2031-03-01',
            '07:00',
            'Bitcoin',
            'Phở',
          ],
          [
            'EXPENSE',
            25000,
            'ăn sáng',
            '2031-03-02',
            null,
            'bitcoin',
            'Bánh mì',
          ],
          [
            'EXPENSE',
            25000,
            'Không dùng',
            '2031-03-02',
            null,
            'Tiền mặt',
            null,
          ],
          [
            'EXPENSE',
            'x',
            'Chỉ ở dòng lỗi',
            '2031-03-02',
            null,
            'Tiền mặt',
            null,
          ],
        ],
      });
      const strict = await upload<ExcelReport>('/data/excel/preview', file);
      expect(strict).toMatchObject({ errors: 4, toImport: 0 });

      const lenient = await upload<ExcelReport>(
        '/data/excel/preview?createMissing=true',
        file,
      );
      expect(lenient).toMatchObject({
        errors: 1,
        toImport: 3,
        newCategories: [
          { name: 'Ăn sáng', type: 'EXPENSE' },
          { name: 'Không dùng', type: 'EXPENSE' },
        ],
        newPaymentMethods: ['Bitcoin'],
      });
      expect(await prisma.category.count({ where: { name: 'Ăn sáng' } })).toBe(
        0,
      );

      await upload<ExcelReport>('/data/excel/import?createMissing=true', file);
      const created = await prisma.category.findMany({
        where: {
          name: { in: ['Ăn sáng', 'ăn sáng', 'Không dùng', 'Chỉ ở dòng lỗi'] },
        },
        include: { _count: { select: { transactions: true } } },
        orderBy: { name: 'asc' },
      });
      expect(
        created.map((c) => [c.name, c.type, c._count.transactions]),
      ).toEqual([
        ['Không dùng', 'EXPENSE', 1],
        ['Ăn sáng', 'EXPENSE', 2],
      ]);
      expect(
        await prisma.paymentMethod.count({
          where: { name: { in: ['Bitcoin', 'bitcoin'] } },
        }),
      ).toBe(1);
    });

    it('exports every match of a filter, not one page, with exact values', async () => {
      // 150 transactions across 2032: more than the largest page (100).
      const rows = Array.from({ length: 150 }, (_, i) => [
        i % 3 === 0 ? 'INCOME' : 'EXPENSE',
        i === 0 ? 999_999_999_999 : 1000 + i,
        i % 3 === 0 ? 'Lương' : 'Đi lại',
        `2032-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
        i % 2 === 0 ? '23:59' : null,
        'Ví điện tử',
        i % 5 === 0 ? null : `Ghi chú số ${i}: Đặng Thị Hồng Nhung =SUM(A1)`,
      ]);
      const imported = await upload<ExcelReport>(
        '/data/excel/import',
        await workbook({ Transactions: [HEADER, ...rows] }),
      );
      expect(imported.imported).toBe(150);

      const year = await download(
        '/data/excel/export?from=2032-01-01&to=2032-12-31',
      );
      expect(year.filename).toBe('transactions-2032-01-01_2032-12-31.xlsx');
      const exported = await sheetRows(year.file, 'Transactions');
      expect(exported[0]).toEqual(HEADER);
      expect(exported).toHaveLength(151);
      // Newest first, and nothing changed on the way out.
      const dates = exported.slice(1).map((r) => r[3] as string);
      expect(dates).toEqual([...dates].sort().reverse());
      const key = (r: unknown[]) => JSON.stringify(r);
      expect(exported.slice(1).map(key).sort()).toEqual(rows.map(key).sort());

      const march = await download(
        '/data/excel/export?from=2032-03-01&to=2032-03-31&type=EXPENSE',
      );
      expect(march.filename).toBe('transactions-2032-03.xlsx');
      const marchRows = (await sheetRows(march.file, 'Transactions')).slice(1);
      expect(marchRows.length).toBeGreaterThan(0);
      expect(
        marchRows.every(
          (r) => r[0] === 'EXPENSE' && (r[3] as string).startsWith('2032-03'),
        ),
      ).toBe(true);

      const byCategory = await download(
        `/data/excel/export?from=2032-01-01&to=2032-12-31&categoryId=${categoryIds['Lương']}&paymentMethodId=${methodIds['Ví điện tử']}`,
      );
      expect(
        (await sheetRows(byCategory.file, 'Transactions')).slice(1),
      ).toHaveLength(50);

      // Importing what was exported: first all duplicates, then, once removed, identical.
      const same = await upload<ExcelReport>('/data/excel/preview', year.file);
      expect(same).toMatchObject({
        total: 150,
        errors: 0,
        duplicates: 150,
        toImport: 0,
      });
      await prisma.transaction.deleteMany({
        where: { date: { gte: '2032-01-01', lte: '2032-12-31' } },
      });
      const back = await upload<ExcelReport>('/data/excel/import', year.file);
      expect(back).toMatchObject({ imported: 150, errors: 0, duplicates: 0 });
      const second = await download(
        '/data/excel/export?from=2032-01-01&to=2032-12-31',
      );
      expect(
        (await sheetRows(second.file, 'Transactions')).map(key).sort(),
      ).toEqual(exported.map(key).sort());
    });

    it('exports all data as one workbook with a sheet per kind', async () => {
      const { file, filename } = await download('/data/excel/export?scope=all');
      expect(filename).toMatch(/^money-management-\d{4}-\d{2}-\d{2}\.xlsx$/);
      expect((await sheetRows(file, 'Transactions')).length - 1).toBe(
        await prisma.transaction.count({ where: { deletedAt: null } }),
      );
      expect((await sheetRows(file, 'Categories')).length - 1).toBe(
        await prisma.category.count(),
      );
      expect((await sheetRows(file, 'Payment Methods')).length - 1).toBe(
        await prisma.paymentMethod.count(),
      );
      const budgets = await sheetRows(file, 'Budgets');
      expect(budgets[0]).toEqual(['Month', 'Scope', 'Category', 'Amount']);
      expect(budgets.length - 1).toBe(await prisma.budget.count());
      expect((await sheetRows(file, 'Reminders')).length - 1).toBe(
        await prisma.reminder.count(),
      );
    });
  });

  describe('JSON backup and restore', () => {
    const exportBackup = async () => {
      const { file, filename } = await download('/data/backup');
      return { backup: JSON.parse(file.toString('utf8')) as Backup, filename };
    };
    const dataNow = async () => (await exportBackup()).backup.data;
    const fileOf = (backup: unknown) => Buffer.from(JSON.stringify(backup));
    const restore = (mode: string, backup: unknown, status = 200) =>
      upload<RestoreReport>(
        `/data/backup/restore?mode=${mode}`,
        fileOf(backup),
        status,
      );
    const preview = (mode: string, backup: unknown, status = 200) =>
      upload<RestoreReport>(
        `/data/backup/preview?mode=${mode}`,
        fileOf(backup),
        status,
      );
    const added = (report: RestoreReport) =>
      Object.fromEntries(
        Object.entries(report.counts).map(([entity, c]) => [entity, c.add]),
      );
    const NOTHING = {
      categories: 0,
      paymentMethods: 0,
      transactions: 0,
      budgets: 0,
      reminders: 0,
    };

    let original: Backup;

    it('exports everything needed to rebuild the data, and nothing else', async () => {
      const { backup, filename } = await exportBackup();
      original = backup;
      expect(filename).toMatch(
        /^money-management-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/,
      );
      expect(backup).toMatchObject({
        format: 'money-management-backup',
        version: 1,
      });
      expect(new Date(backup.exportedAt).toISOString()).toBe(backup.exportedAt);
      expect(Object.keys(backup.data).sort()).toEqual([
        'budgets',
        'categories',
        'notificationDismissals',
        'paymentMethods',
        'reminders',
        'settings',
        'transactions',
      ]);

      const { data } = backup;
      expect(data.settings).toEqual(await get('/settings'));
      expect(data.categories).toHaveLength(await prisma.category.count());
      expect(data.paymentMethods).toHaveLength(
        await prisma.paymentMethod.count(),
      );
      expect(data.budgets).toHaveLength(await prisma.budget.count());
      expect(data.reminders).toHaveLength(await prisma.reminder.count());
      expect(data.notificationDismissals).toHaveLength(
        await prisma.notificationDismissal.count(),
      );
      // Deleted transactions stay behind.
      expect(
        await prisma.transaction.count({ where: { deletedAt: { not: null } } }),
      ).toBeGreaterThan(0);
      expect(data.transactions).toHaveLength(
        await prisma.transaction.count({ where: { deletedAt: null } }),
      );
      expect(data.transactions.length).toBeGreaterThan(150);

      expect(Object.keys(data.transactions[0]).sort()).toEqual([
        'amount',
        'categoryId',
        'createdAt',
        'date',
        'id',
        'note',
        'paymentMethodId',
        'time',
        'type',
        'updatedAt',
      ]);
      expect(
        data.transactions.find((x) => x.amount === 999_999_999_999),
      ).toBeDefined();
      expect(data.categories.some((c) => c.archivedAt !== null)).toBe(true);
    });

    it('refuses an invalid file with the reasons and leaves the data alone', async () => {
      const before = await dataNow();
      const broken = (change: (backup: Backup) => unknown) => {
        const copy = structuredClone(original);
        change(copy);
        return copy;
      };
      const cases: [unknown, string][] = [
        [
          '{ "format": "money-management-backup", ',
          'File không phải là JSON hợp lệ',
        ],
        [
          { transactions: [] },
          'File không phải là bản sao lưu của ứng dụng Money Management',
        ],
        [
          broken((b) => (b.version = 2)),
          'Bản sao lưu thuộc phiên bản 2, ứng dụng này chỉ hỗ trợ đến phiên bản 1. Hãy cập nhật ứng dụng rồi thử lại.',
        ],
        [
          broken((b) => delete (b.data as Partial<Backup['data']>).reminders),
          'Bản sao lưu thiếu nhóm dữ liệu "reminders"',
        ],
        [
          broken(
            (b) => (b.data.transactions[1].id = b.data.transactions[0].id),
          ),
          `transactions: id ${original.data.transactions[0].id} bị trùng`,
        ],
        [
          broken((b) => (b.data.transactions[0].categoryId = 424242)),
          `transactions id ${original.data.transactions[0].id}: categoryId 424242 không tồn tại trong bản sao lưu`,
        ],
        [
          broken((b) => (b.data.transactions[0].amount = 0.1 + 0.2)),
          'transactions[0]: trường "amount" không hợp lệ',
        ],
        [
          broken((b) => (b.data.transactions[0].date = '2026-13-01')),
          'transactions[0]: trường "date" không hợp lệ',
        ],
      ];
      for (const [content, reason] of cases) {
        for (const step of ['preview', 'restore']) {
          for (const mode of ['replace', 'merge']) {
            const body = await upload<{ message: string; errors: string[] }>(
              `/data/backup/${step}?mode=${mode}`,
              typeof content === 'string' ? content : fileOf(content),
              400,
            );
            expect(body.message).toBe(
              'Bản sao lưu không hợp lệ. Dữ liệu hiện tại không bị thay đổi.',
            );
            expect(body.errors).toEqual([reason]);
          }
        }
      }
      await upload('/data/backup/restore?mode=wipe', fileOf(original), 400);
      await upload('/data/backup/restore', fileOf(original), 400);
      expect(await dataNow()).toEqual(before);
    });

    it('replaces all data with the backup, ids and timestamps included', async () => {
      const range = 'from=2026-10-01&to=2026-10-31';
      // What the dashboard, statistics, budget and list pages are built from.
      const stats = async () => {
        const bodies: unknown[] = [];
        for (const path of [
          `/statistics/summary?${range}`,
          `/statistics/categories?${range}`,
          '/statistics/timeseries?from=2026-01-01&to=2026-12-31&granularity=month',
          '/budgets?month=2026-10',
          '/reminders',
          '/categories?includeArchived=true',
          '/payment-methods',
          '/settings',
          '/transactions?pageSize=100',
        ]) {
          bodies.push(await get(path));
        }
        return bodies;
      };
      const statsBefore = await stats();

      // Change a bit of everything.
      const first = original.data.transactions[0];
      await del(`/transactions/${first.id}`);
      await post(
        '/transactions',
        expense('Khác', 777_000, '2026-10-20', 'Sau khi sao lưu'),
      );
      const extra = await post<Category>('/categories', {
        name: 'Tạm thời',
        type: 'EXPENSE',
        icon: '🧪',
        color: '#000000',
      });
      await post('/transactions', {
        ...expense('Khác', 5_000, '2026-10-21'),
        categoryId: extra.id,
      });
      await patch(`/categories/${categoryIds['Khác']}`, { name: 'Linh tinh' });
      await post('/budgets', {
        month: '2033-01',
        categoryId: extra.id,
        amount: 1_000,
      });
      await patch('/settings', { budgetThresholds: [50] });
      await post('/reminders', {
        type: 'DAILY',
        title: 'Thêm sau',
        time: '08:00',
      });
      await post('/notifications/dismiss', { key: 'daily:1:2033-01-01' }, 204);
      expect(await stats()).not.toEqual(statsBefore);
      const current = await dataNow();

      const plan = await preview('replace', original);
      expect(plan).toMatchObject({
        mode: 'replace',
        version: 1,
        exportedAt: original.exportedAt,
      });
      for (const entity of [
        'categories',
        'paymentMethods',
        'transactions',
        'budgets',
        'reminders',
      ] as const) {
        expect(plan.counts[entity]).toEqual({
          inFile: original.data[entity].length,
          add: original.data[entity].length,
          skip: 0,
          conflicts: 0,
          remove: current[entity].length,
        });
      }
      expect(await dataNow()).toEqual(current);

      expect(await restore('replace', original)).toEqual(plan);
      expect(await dataNow()).toEqual(original.data);
      expect(await stats()).toEqual(statsBefore);
      expect(
        await prisma.transaction.count({ where: { deletedAt: { not: null } } }),
      ).toBe(0);
      // The search column is rebuilt from the notes.
      const noted = original.data.transactions.find((x) =>
        x.note?.includes('Đặng Thị'),
      );
      expect(noted).toBeDefined();
      const found = await get<Page<Transaction>>(
        '/transactions?q=dang%20thi%20hong%20nhung&pageSize=1',
      );
      expect(found.meta.total).toBe(
        original.data.transactions.filter((x) => x.note?.includes('Đặng Thị'))
          .length,
      );

      // The same backup again changes nothing, and new records still get fresh ids.
      await restore('replace', original);
      expect(await dataNow()).toEqual(original.data);
      const created = await post<Transaction>(
        '/transactions',
        expense('Khác', 1_234, '2026-10-22'),
      );
      expect(created.id).toBeGreaterThan(
        Math.max(...original.data.transactions.map((x) => x.id)),
      );
      await prisma.transaction.delete({ where: { id: created.id } });
    });

    it('merges without duplicating: the same backup twice adds nothing', async () => {
      const same = await restore('merge', original);
      expect(added(same)).toEqual(NOTHING);
      expect(same.counts.transactions.skip).toBe(
        original.data.transactions.length,
      );
      expect(await dataNow()).toEqual(original.data);
    });

    it('merges back only what is missing and keeps what is here on a conflict', async () => {
      const gone = original.data.transactions[0];
      await del(`/transactions/${gone.id}`);
      const reminder = original.data.reminders[0];
      await del(`/reminders/${reminder.id}`);
      const budget = original.data.budgets[0];
      await patch(`/budgets/${budget.id}`, { amount: budget.amount + 1 });
      const category = original.data.categories.find(
        (c) => c.archivedAt === null && c.type === 'EXPENSE',
      )!;
      await patch(`/categories/${category.id}`, { icon: '🛸' });
      const mine = await post<Transaction>(
        '/transactions',
        expense('Khác', 42_000, '2026-10-23', 'Chỉ có ở đây'),
      );

      const plan = await preview('merge', original);
      expect(added(plan)).toEqual({
        ...NOTHING,
        transactions: 1,
        reminders: 1,
      });
      expect(plan.counts.budgets).toMatchObject({
        skip: original.data.budgets.length,
        conflicts: 1,
        remove: 0,
      });
      expect(plan.counts.categories).toMatchObject({
        skip: original.data.categories.length,
        conflicts: 1,
      });
      expect(await restore('merge', original)).toEqual(plan);

      const merged = await dataNow();
      expect(merged.transactions).toHaveLength(
        original.data.transactions.length + 1,
      );
      expect(merged.transactions.map((x) => x.id)).not.toContain(gone.id);
      expect(merged.transactions).toContainEqual({
        ...gone,
        id: expect.any(Number) as number,
      });
      expect(merged.transactions.find((x) => x.id === mine.id)?.note).toBe(
        'Chỉ có ở đây',
      );
      expect(merged.reminders).toHaveLength(original.data.reminders.length);
      expect(merged.budgets.find((b) => b.id === budget.id)?.amount).toBe(
        budget.amount + 1,
      );
      expect(merged.categories.find((c) => c.id === category.id)?.icon).toBe(
        '🛸',
      );

      expect(added(await restore('merge', original))).toEqual(NOTHING);
      expect(await dataNow()).toEqual(merged);
    });

    it('merges new categories with new ids and keeps identical twins apart', async () => {
      const stamps = {
        createdAt: original.exportedAt,
        updatedAt: original.exportedAt,
      };
      const method = original.data.paymentMethods[0].id;
      const twin = (id: number) => ({
        id,
        type: 'EXPENSE' as const,
        amount: 35_000,
        categoryId: 900_001,
        paymentMethodId: 900_002,
        date: '2034-05-05',
        time: null,
        note: 'Cà phê',
        ...stamps,
      });
      const other = structuredClone(original);
      other.data.categories.push({
        id: 900_001,
        name: 'Du lịch',
        type: 'EXPENSE',
        icon: '✈️',
        color: '#0EA5E9',
        archivedAt: null,
        ...stamps,
      });
      other.data.paymentMethods.push({
        id: 900_002,
        name: 'Tiền mừng',
        icon: '🧧',
        archivedAt: null,
        ...stamps,
      });
      other.data.transactions.push(twin(900_003), twin(900_004), {
        ...twin(900_005),
        paymentMethodId: method,
      });
      other.data.budgets.push({
        id: 900_006,
        month: '2034-05',
        categoryId: 900_001,
        amount: 500_000,
        ...stamps,
      });

      const before = await dataNow();
      const report = await restore('merge', other);
      expect(added(report)).toEqual({
        categories: 1,
        paymentMethods: 1,
        transactions: 3,
        budgets: 1,
        reminders: 0,
      });

      const category = await prisma.category.findFirstOrThrow({
        where: { name: 'Du lịch' },
        include: { transactions: true, budgets: true },
      });
      expect(category.id).not.toBe(900_001);
      expect(before.categories.map((c) => c.id)).not.toContain(category.id);
      expect(category.transactions).toHaveLength(3);
      expect(category.transactions.map((x) => x.amount)).toEqual([
        35_000n,
        35_000n,
        35_000n,
      ]);
      expect(category.budgets.map((b) => b.scope)).toEqual([
        `category:${category.id}`,
      ]);

      expect(added(await restore('merge', other))).toEqual(NOTHING);
      expect(
        await prisma.transaction.count({ where: { categoryId: category.id } }),
      ).toBe(3);
    });

    it('rolls everything back when a restore fails half way', async () => {
      // Another user already owns an id the backup wants: the file is valid, the write is not.
      await prisma.user.create({
        data: {
          id: 2,
          name: 'Someone else',
          categories: {
            create: {
              id: 800_001,
              name: 'Của người khác',
              type: 'EXPENSE',
              icon: '🔒',
              color: '#111111',
            },
          },
        },
      });
      const clash = structuredClone(original);
      clash.data.categories.push({
        ...clash.data.categories[0],
        id: 800_001,
        name: 'Va chạm',
      });
      const before = await dataNow();
      expect(before).not.toEqual(original.data);
      const deletedBefore = await prisma.transaction.count({
        where: { deletedAt: { not: null } },
      });

      await preview('replace', clash);
      const body = await upload<{ message: string }>(
        '/data/backup/restore?mode=replace',
        fileOf(clash),
        500,
      );
      expect(body.message).toBe(
        'Khôi phục thất bại. Mọi thay đổi đã được hoàn tác, dữ liệu hiện tại được giữ nguyên.',
      );
      expect(JSON.stringify(body)).not.toMatch(/prisma|constraint|stack/i);

      expect(await dataNow()).toEqual(before);
      expect(
        await prisma.transaction.count({ where: { deletedAt: { not: null } } }),
      ).toBe(deletedBefore);
      expect(await prisma.category.count({ where: { userId: 2 } })).toBe(1);
      await prisma.user.delete({ where: { id: 2 } });

      // With the clash gone the very same file restores.
      await restore('replace', clash);
      expect((await dataNow()).categories).toHaveLength(
        original.data.categories.length + 1,
      );
    });

    it('moves the data to an empty database and back without a difference', async () => {
      const empty = {
        ...original,
        data: {
          settings: { currency: 'VND', budgetThresholds: [100] },
          categories: [],
          paymentMethods: [],
          transactions: [],
          budgets: [],
          reminders: [],
          notificationDismissals: [],
        },
      };
      await restore('replace', empty);
      expect(await dataNow()).toEqual(empty.data);
      expect(await get<Page<Transaction>>('/transactions')).toMatchObject({
        data: [],
        meta: { total: 0 },
      });

      // A device that has only ever been merged into gets the same records under its own ids.
      await restore('merge', original);
      const strip = <T extends object>(records: T[], ...drop: string[]) =>
        records
          .map((record) =>
            JSON.stringify(
              Object.fromEntries(
                Object.entries(record).filter(([k]) => !drop.includes(k)),
              ),
            ),
          )
          .sort();
      const merged = await dataNow();
      expect(
        strip(merged.transactions, 'id', 'categoryId', 'paymentMethodId'),
      ).toEqual(
        strip(
          original.data.transactions,
          'id',
          'categoryId',
          'paymentMethodId',
        ),
      );
      expect(strip(merged.categories, 'id')).toEqual(
        strip(original.data.categories, 'id'),
      );

      await restore('replace', original);
      expect(await dataNow()).toEqual(original.data);
    });
  });
});
