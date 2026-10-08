import { BadRequestException, Injectable } from '@nestjs/common';
import { TransactionType } from '../common/constants';
import {
  diffDays,
  eachDay,
  eachMonth,
  monthOf,
  previousPeriod,
} from '../common/date.util';
import { percentOf, toNumber } from '../common/money.util';
import { PrismaService } from '../prisma/prisma.service';
import { Granularity } from './statistics.dto';

const MAX_RANGE_DAYS = 366 * 5;

/** Change from `previous` to `current` in percent; null when there is nothing to compare with. */
function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * 1000) / Math.abs(previous)) / 10;
}

@Injectable()
export class StatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Income, expense and balance of a period, compared with the period before it. */
  async summary(userId: number, from: string, to: string) {
    this.assertRange(from, to);
    const previousRange = previousPeriod(from, to);
    const [current, previous] = await Promise.all([
      this.totals(userId, from, to),
      this.totals(userId, previousRange.from, previousRange.to),
    ]);

    return {
      from,
      to,
      ...current,
      previous: { ...previousRange, ...previous },
      change: {
        income: changePercent(current.income, previous.income),
        expense: changePercent(current.expense, previous.expense),
        balance: changePercent(current.balance, previous.balance),
      },
    };
  }

  /** Totals per category, largest first, with each category's share of the total. */
  async byCategory(
    userId: number,
    from: string,
    to: string,
    type: TransactionType,
  ) {
    this.assertRange(from, to);
    const [rows, categories] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ['categoryId'],
        where: { userId, deletedAt: null, type, date: { gte: from, lte: to } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.category.findMany({
        where: { userId, type },
        select: { id: true, name: true, icon: true, color: true },
      }),
    ]);

    const categoryById = new Map(categories.map((c) => [c.id, c]));
    const amounts = rows.map((row) => ({
      category: categoryById.get(row.categoryId)!,
      amount: toNumber(row._sum.amount),
      count: row._count,
    }));
    const total = amounts.reduce((sum, row) => sum + row.amount, 0);

    return {
      from,
      to,
      type,
      total,
      items: amounts
        .sort((a, b) => b.amount - a.amount)
        .map((row) => ({ ...row, percent: percentOf(row.amount, total) })),
    };
  }

  /** Income and expense per day or per month, with empty periods filled with zeros. */
  async timeseries(
    userId: number,
    from: string,
    to: string,
    granularity: Granularity,
  ) {
    this.assertRange(from, to);
    const rows = await this.prisma.transaction.groupBy({
      by: ['date', 'type'],
      where: { userId, deletedAt: null, date: { gte: from, lte: to } },
      _sum: { amount: true },
    });

    const periodOf = granularity === 'day' ? (d: string) => d : monthOf;
    const periods =
      granularity === 'day' ? eachDay(from, to) : eachMonth(from, to);
    const points = new Map(
      periods.map((period) => [period, { period, income: 0, expense: 0 }]),
    );
    for (const row of rows) {
      const point = points.get(periodOf(row.date))!;
      const amount = toNumber(row._sum.amount);
      if (row.type === 'INCOME') point.income += amount;
      else point.expense += amount;
    }

    return { from, to, granularity, points: [...points.values()] };
  }

  private async totals(userId: number, from: string, to: string) {
    const rows = await this.prisma.transaction.groupBy({
      by: ['type'],
      where: { userId, deletedAt: null, date: { gte: from, lte: to } },
      _sum: { amount: true },
    });
    const sumOf = (type: TransactionType) =>
      toNumber(rows.find((row) => row.type === type)?._sum.amount);
    const income = sumOf('INCOME');
    const expense = sumOf('EXPENSE');
    return { income, expense, balance: income - expense };
  }

  private assertRange(from: string, to: string) {
    if (from > to) {
      throw new BadRequestException('from must not be after to');
    }
    if (diffDays(from, to) > MAX_RANGE_DAYS) {
      throw new BadRequestException('The date range is too large');
    }
  }
}
