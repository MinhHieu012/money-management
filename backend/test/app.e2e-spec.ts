process.env.DATABASE_URL = 'file:./test.db';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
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
});
