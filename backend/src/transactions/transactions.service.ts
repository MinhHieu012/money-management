import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toNumber } from '../common/money.util';
import { normalizeText } from '../common/text.util';
import { t } from '../common/i18n';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateTransactionDto,
  ListTransactionsQueryDto,
  TransactionFilterDto,
  TransactionSort,
  UpdateTransactionDto,
} from './transactions.dto';

const include = {
  category: { select: { id: true, name: true, icon: true, color: true } },
  paymentMethod: { select: { id: true, name: true, icon: true } },
} satisfies Prisma.TransactionInclude;

type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: typeof include;
}>;

const ORDER_BY: Record<
  TransactionSort,
  Prisma.TransactionOrderByWithRelationInput[]
> = {
  date_desc: [{ date: 'desc' }, { time: 'desc' }, { id: 'desc' }],
  date_asc: [{ date: 'asc' }, { time: 'asc' }, { id: 'asc' }],
  amount_desc: [{ amount: 'desc' }, { id: 'desc' }],
  amount_asc: [{ amount: 'asc' }, { id: 'desc' }],
};

function toDto(t: TransactionWithRelations) {
  return {
    id: t.id,
    type: t.type,
    amount: toNumber(t.amount),
    date: t.date,
    time: t.time,
    note: t.note,
    category: t.category,
    paymentMethod: t.paymentMethod,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The Prisma filter for a set of transactions. */
  private async where(userId: number, query: TransactionFilterDto) {
    const where: Prisma.TransactionWhereInput = {
      userId,
      deletedAt: null,
      type: query.type,
      categoryId: query.categoryId,
      paymentMethodId: query.paymentMethodId,
      date: { gte: query.from, lte: query.to },
    };

    const q = normalizeText(query.q);
    if (q) {
      // Category names are few, so they are matched in memory with the same
      // normalisation instead of keeping a second search column in sync.
      const categories = await this.prisma.category.findMany({
        where: { userId },
        select: { id: true, name: true },
      });
      const categoryIds = categories
        .filter((c) => normalizeText(c.name).includes(q))
        .map((c) => c.id);
      where.OR = [
        { searchText: { contains: q } },
        { categoryId: { in: categoryIds } },
      ];
    }
    return where;
  }

  /** Every transaction the filter matches, not one page of them. For exports. */
  async findAllUnpaged(userId: number, query: TransactionFilterDto) {
    const rows = await this.prisma.transaction.findMany({
      where: await this.where(userId, query),
      include,
      orderBy: ORDER_BY[query.sort],
    });
    return rows.map(toDto);
  }

  async findAll(userId: number, query: ListTransactionsQueryDto) {
    const where = await this.where(userId, query);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where,
        include,
        orderBy: ORDER_BY[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toDto),
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  }

  async findOne(userId: number, id: number) {
    return toDto(await this.getOwned(userId, id));
  }

  async create(userId: number, dto: CreateTransactionDto) {
    await this.assertReferences(
      userId,
      dto.type,
      dto.categoryId,
      dto.paymentMethodId,
    );
    const created = await this.prisma.transaction.create({
      data: {
        userId,
        type: dto.type,
        amount: BigInt(dto.amount),
        categoryId: dto.categoryId,
        paymentMethodId: dto.paymentMethodId,
        date: dto.date,
        time: dto.time ?? null,
        note: dto.note ?? null,
        searchText: normalizeText(dto.note),
      },
      include,
    });
    return toDto(created);
  }

  async update(userId: number, id: number, dto: UpdateTransactionDto) {
    const current = await this.getOwned(userId, id);
    const type = dto.type ?? current.type;
    const categoryId = dto.categoryId ?? current.categoryId;
    const paymentMethodId = dto.paymentMethodId ?? current.paymentMethodId;

    await this.assertReferences(userId, type, categoryId, paymentMethodId, {
      // Editing other fields of a transaction in an archived category stays allowed.
      allowArchivedCategory: categoryId === current.categoryId,
    });

    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        type,
        categoryId,
        paymentMethodId,
        amount: dto.amount === undefined ? undefined : BigInt(dto.amount),
        date: dto.date,
        time: dto.time,
        note: dto.note,
        searchText:
          dto.note === undefined ? undefined : normalizeText(dto.note),
      },
      include,
    });
    return toDto(updated);
  }

  /** Soft delete, so an accidental delete can be undone with `restore`. */
  async remove(userId: number, id: number) {
    await this.getOwned(userId, id);
    await this.prisma.transaction.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async restore(userId: number, id: number) {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });
    if (!existing) throw new NotFoundException(t('transactionNotFound'));
    const restored = await this.prisma.transaction.update({
      where: { id },
      data: { deletedAt: null },
      include,
    });
    return toDto(restored);
  }

  private async getOwned(userId: number, id: number) {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId, deletedAt: null },
      include,
    });
    if (!transaction) throw new NotFoundException(t('transactionNotFound'));
    return transaction;
  }

  private async assertReferences(
    userId: number,
    type: string,
    categoryId: number,
    paymentMethodId: number,
    options: { allowArchivedCategory?: boolean } = {},
  ) {
    const [category, paymentMethod] = await Promise.all([
      this.prisma.category.findFirst({ where: { id: categoryId, userId } }),
      this.prisma.paymentMethod.findFirst({
        where: { id: paymentMethodId, userId },
      }),
    ]);
    if (!category) throw new BadRequestException(t('categoryMissing'));
    if (category.type !== type) {
      throw new BadRequestException(t('categoryTypeMismatch'));
    }
    if (category.archivedAt && !options.allowArchivedCategory) {
      throw new BadRequestException(t('categoryArchived'));
    }
    if (!paymentMethod) {
      throw new BadRequestException(t('paymentMethodMissing'));
    }
  }
}
