import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { localToday, monthOf, monthRange } from '../common/date.util';
import { toNumber } from '../common/money.util';
import { t } from '../common/i18n';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.module';
import { computeBudgetProgress } from './budget-progress';
import {
  CopyBudgetsDto,
  CreateBudgetDto,
  UpdateBudgetDto,
} from './budgets.dto';

const include = {
  category: { select: { id: true, name: true, icon: true, color: true } },
} satisfies Prisma.BudgetInclude;

type BudgetWithCategory = Prisma.BudgetGetPayload<{ include: typeof include }>;

export const scopeOf = (categoryId?: number | null) =>
  categoryId == null ? 'overall' : `category:${categoryId}`;

@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Budgets of a month with how much of each has been spent. */
  async findByMonth(userId: number, month = monthOf(localToday())) {
    const { from, to } = monthRange(month);
    const [budgets, spending, { budgetThresholds }] = await Promise.all([
      this.prisma.budget.findMany({
        where: { userId, month },
        include,
        orderBy: { id: 'asc' },
      }),
      this.prisma.transaction.groupBy({
        by: ['categoryId'],
        where: {
          userId,
          deletedAt: null,
          type: 'EXPENSE',
          date: { gte: from, lte: to },
        },
        _sum: { amount: true },
      }),
      this.settings.get(userId),
    ]);

    const spentByCategory = new Map(
      spending.map((row) => [row.categoryId, toNumber(row._sum.amount)]),
    );
    const totalSpent = [...spentByCategory.values()].reduce((a, b) => a + b, 0);

    const withProgress = (budget: BudgetWithCategory) => {
      const amount = toNumber(budget.amount);
      const spent =
        budget.categoryId === null
          ? totalSpent
          : (spentByCategory.get(budget.categoryId) ?? 0);
      return {
        id: budget.id,
        month: budget.month,
        category: budget.category,
        amount,
        ...computeBudgetProgress(amount, spent, budgetThresholds),
      };
    };

    return {
      month,
      thresholds: budgetThresholds,
      overall:
        budgets.filter((b) => b.categoryId === null).map(withProgress)[0] ??
        null,
      categories: budgets
        .filter((b) => b.categoryId !== null)
        .map(withProgress),
    };
  }

  async create(userId: number, dto: CreateBudgetDto) {
    if (dto.categoryId != null) {
      const category = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, userId, type: 'EXPENSE' },
      });
      if (!category) {
        throw new BadRequestException(t('expenseCategoryMissing'));
      }
    }

    const scope = scopeOf(dto.categoryId);
    const existing = await this.prisma.budget.findUnique({
      where: { userId_month_scope: { userId, month: dto.month, scope } },
    });
    if (existing) {
      throw new ConflictException(t('budgetExists'));
    }

    const budget = await this.prisma.budget.create({
      data: {
        userId,
        month: dto.month,
        scope,
        categoryId: dto.categoryId ?? null,
        amount: BigInt(dto.amount),
      },
    });
    return { id: budget.id };
  }

  async update(userId: number, id: number, dto: UpdateBudgetDto) {
    await this.getOwned(userId, id);
    await this.prisma.budget.update({
      where: { id },
      data: { amount: BigInt(dto.amount) },
    });
    return { id };
  }

  async remove(userId: number, id: number) {
    await this.getOwned(userId, id);
    await this.prisma.budget.delete({ where: { id } });
  }

  /** Copies the budgets of one month into another, skipping any that already exist. */
  async copy(userId: number, dto: CopyBudgetsDto) {
    const [source, target] = await Promise.all([
      this.prisma.budget.findMany({
        where: {
          userId,
          month: dto.fromMonth,
          OR: [{ categoryId: null }, { category: { archivedAt: null } }],
        },
      }),
      this.prisma.budget.findMany({
        where: { userId, month: dto.toMonth },
        select: { scope: true },
      }),
    ]);
    const taken = new Set(target.map((b) => b.scope));
    const data = source
      .filter((b) => !taken.has(b.scope))
      .map((b) => ({
        userId,
        month: dto.toMonth,
        scope: b.scope,
        categoryId: b.categoryId,
        amount: b.amount,
      }));
    await this.prisma.budget.createMany({ data });
    return { copied: data.length };
  }

  private async getOwned(userId: number, id: number) {
    const budget = await this.prisma.budget.findFirst({
      where: { id, userId },
    });
    if (!budget) throw new NotFoundException(t('budgetNotFound'));
    return budget;
  }
}
