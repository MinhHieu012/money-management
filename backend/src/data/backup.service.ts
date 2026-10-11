import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { scopeOf } from '../budgets/budgets.service';
import type { ReminderType, TransactionType } from '../common/constants';
import { t } from '../common/i18n';
import { toNumber } from '../common/money.util';
import { normalizeText } from '../common/text.util';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.module';
import {
  Backup,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupBudget,
  BackupCategory,
  BackupData,
  BackupPaymentMethod,
  BackupReminder,
  BackupTransaction,
  parseBackup,
} from './backup';
import { transactionKey } from './transaction-key';

export const RESTORE_MODES = ['replace', 'merge'] as const;
export type RestoreMode = (typeof RESTORE_MODES)[number];

const REPORTED = [
  'categories',
  'paymentMethods',
  'transactions',
  'budgets',
  'reminders',
] as const;
type Reported = (typeof REPORTED)[number];

export interface Count {
  /** Records of this kind in the file */
  inFile: number;
  /** Records the restore creates */
  add: number;
  /** Records left out because the same record is already here */
  skip: number;
  /** Skipped records whose details differ from the one kept */
  conflicts: number;
  /** Current records the restore deletes */
  remove: number;
}

/** What a restore will write, worked out before anything is written. */
interface Plan {
  counts: Record<Reported, Count>;
  categories: BackupCategory[];
  paymentMethods: BackupPaymentMethod[];
  transactions: BackupTransaction[];
  budgets: BackupBudget[];
  reminders: BackupReminder[];
  /** Backup id -> id in this database. Filled for existing records, then for created ones. */
  categoryIds: Map<number, number>;
  methodIds: Map<number, number>;
}

type Db = Prisma.TransactionClient;

const CHUNK = 500;
const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date ? date.toISOString() : null);
const dateOrNull = (value: string | null) => (value ? new Date(value) : null);
const stamps = (record: { createdAt: string; updatedAt: string }) => ({
  createdAt: new Date(record.createdAt),
  updatedAt: new Date(record.updatedAt),
});

function mapped(ids: Map<number, number>, id: number): number {
  const target = ids.get(id);
  if (target === undefined) throw new Error(`No record for backup id ${id}`);
  return target;
}

const reminderKey = (r: {
  type: string;
  title: string;
  time: string | null;
  amount: number | bigint | null;
  dayOfMonth: number | null;
  categoryId: number | string | null;
}) =>
  [r.type, r.title, r.time, r.amount, r.dayOfMonth, r.categoryId].join(
    '\u0001',
  );

/** Takes one from the tally of `key`. False when none is left. */
function take(tally: Map<string, number>, key: string): boolean {
  const left = tally.get(key) ?? 0;
  if (left > 0) tally.set(key, left - 1);
  return left > 0;
}

function tallyOf(keys: string[]): Map<string, number> {
  const tally = new Map<string, number>();
  for (const key of keys) tally.set(key, (tally.get(key) ?? 0) + 1);
  return tally;
}

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Everything needed to rebuild the user's data elsewhere. Deleted transactions,
   * the search column and budget scopes are left out: the first is gone for the
   * user and the other two are derived again on restore.
   */
  async export(userId: number): Promise<Backup> {
    const where = { userId };
    const orderBy = { id: 'asc' } as const;
    const settings = await this.settings.get(userId);
    // One transaction, so the file is a single consistent snapshot.
    const [
      categories,
      paymentMethods,
      transactions,
      budgets,
      reminders,
      dismissals,
    ] = await this.prisma.$transaction([
      this.prisma.category.findMany({ where, orderBy }),
      this.prisma.paymentMethod.findMany({ where, orderBy }),
      this.prisma.transaction.findMany({
        where: { userId, deletedAt: null },
        orderBy,
      }),
      this.prisma.budget.findMany({ where, orderBy }),
      this.prisma.reminder.findMany({ where, orderBy }),
      this.prisma.notificationDismissal.findMany({ where, orderBy }),
    ]);

    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        settings,
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type as TransactionType,
          icon: c.icon,
          color: c.color,
          archivedAt: isoOrNull(c.archivedAt),
          createdAt: iso(c.createdAt),
          updatedAt: iso(c.updatedAt),
        })),
        paymentMethods: paymentMethods.map((m) => ({
          id: m.id,
          name: m.name,
          icon: m.icon,
          archivedAt: isoOrNull(m.archivedAt),
          createdAt: iso(m.createdAt),
          updatedAt: iso(m.updatedAt),
        })),
        transactions: transactions.map((x) => ({
          id: x.id,
          type: x.type as TransactionType,
          amount: toNumber(x.amount),
          categoryId: x.categoryId,
          paymentMethodId: x.paymentMethodId,
          date: x.date,
          time: x.time,
          note: x.note,
          createdAt: iso(x.createdAt),
          updatedAt: iso(x.updatedAt),
        })),
        budgets: budgets.map((b) => ({
          id: b.id,
          month: b.month,
          categoryId: b.categoryId,
          amount: toNumber(b.amount),
          createdAt: iso(b.createdAt),
          updatedAt: iso(b.updatedAt),
        })),
        reminders: reminders.map((r) => ({
          id: r.id,
          type: r.type as ReminderType,
          title: r.title,
          time: r.time,
          amount: r.amount === null ? null : toNumber(r.amount),
          dayOfMonth: r.dayOfMonth,
          categoryId: r.categoryId,
          enabled: r.enabled,
          createdAt: iso(r.createdAt),
          updatedAt: iso(r.updatedAt),
        })),
        notificationDismissals: dismissals.map((d) => ({
          key: d.key,
          createdAt: iso(d.createdAt),
        })),
      },
    };
  }

  /** The backup in an uploaded file, or a 400 that lists why it was refused. */
  read(file: Buffer): Backup {
    const result = parseBackup(file.toString('utf8').replace(/^\uFEFF/, ''));
    if (result.errors) {
      throw new BadRequestException({
        statusCode: 400,
        message: t('backupInvalid'),
        errors: result.errors,
      });
    }
    return result.backup;
  }

  /** What `restore` would do, without writing anything. */
  async preview(userId: number, backup: Backup, mode: RestoreMode) {
    const plan = await this.plan(this.prisma, userId, backup.data, mode);
    return this.report(backup, mode, plan);
  }

  /**
   * Writes the backup in one database transaction: either all of it is applied or,
   * on any failure, nothing is and the current data stays as it was.
   */
  async restore(userId: number, backup: Backup, mode: RestoreMode) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const plan = await this.plan(tx, userId, backup.data, mode);
          await this.apply(tx, userId, backup.data, mode, plan);
          return this.report(backup, mode, plan);
        },
        { maxWait: 10_000, timeout: 120_000 },
      );
    } catch (error) {
      this.logger.error(
        `Restore (${mode}) rolled back`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new InternalServerErrorException(t('restoreFailed'));
    }
  }

  private report(backup: Backup, mode: RestoreMode, plan: Plan) {
    return {
      mode,
      version: backup.version,
      exportedAt: backup.exportedAt,
      counts: plan.counts,
    };
  }

  private async plan(
    db: Db,
    userId: number,
    data: BackupData,
    mode: RestoreMode,
  ): Promise<Plan> {
    return mode === 'replace'
      ? this.planReplace(db, userId, data)
      : this.planMerge(db, userId, data);
  }

  /** Replace: every current record goes, every record of the file comes in with its id. */
  private async planReplace(
    db: Db,
    userId: number,
    data: BackupData,
  ): Promise<Plan> {
    const where = { userId };
    const current: Record<Reported, number> = {
      categories: await db.category.count({ where }),
      paymentMethods: await db.paymentMethod.count({ where }),
      transactions: await db.transaction.count({
        where: { userId, deletedAt: null },
      }),
      budgets: await db.budget.count({ where }),
      reminders: await db.reminder.count({ where }),
    };
    const count = (entity: Reported): Count => ({
      inFile: data[entity].length,
      add: data[entity].length,
      skip: 0,
      conflicts: 0,
      remove: current[entity],
    });
    return {
      counts: {
        categories: count('categories'),
        paymentMethods: count('paymentMethods'),
        transactions: count('transactions'),
        budgets: count('budgets'),
        reminders: count('reminders'),
      },
      categories: data.categories,
      paymentMethods: data.paymentMethods,
      transactions: data.transactions,
      budgets: data.budgets,
      reminders: data.reminders,
      categoryIds: new Map(),
      methodIds: new Map(),
    };
  }

  /**
   * Merge: nothing here is changed or deleted. A record of the file is added unless
   * the same record already exists, where "the same" is:
   * - category: type + name; payment method: name; budget: month + category
   *   (the one here is kept, and counted as a conflict when its details differ);
   * - transaction and reminder: every field equal. Equal records are matched one to
   *   one, so two identical purchases in the file stay two, and merging the same
   *   file again adds nothing.
   */
  private async planMerge(
    db: Db,
    userId: number,
    data: BackupData,
  ): Promise<Plan> {
    const where = { userId };
    const plan: Plan = {
      counts: Object.fromEntries(
        REPORTED.map((entity) => [
          entity,
          {
            inFile: data[entity].length,
            add: 0,
            skip: 0,
            conflicts: 0,
            remove: 0,
          },
        ]),
      ) as Record<Reported, Count>,
      categories: [],
      paymentMethods: [],
      transactions: [],
      budgets: [],
      reminders: [],
      categoryIds: new Map(),
      methodIds: new Map(),
    };
    const { counts } = plan;
    const settle = (entity: Reported, exists: boolean, differs = false) => {
      counts[entity][exists ? 'skip' : 'add'] += 1;
      if (exists && differs) counts[entity].conflicts += 1;
      return !exists;
    };

    const categories = new Map(
      (await db.category.findMany({ where })).map((c) => [
        `${c.type} ${c.name}`,
        c,
      ]),
    );
    for (const category of data.categories) {
      const existing = categories.get(`${category.type} ${category.name}`);
      if (existing) plan.categoryIds.set(category.id, existing.id);
      const differs =
        existing !== undefined &&
        (existing.icon !== category.icon ||
          existing.color !== category.color ||
          (existing.archivedAt === null) !== (category.archivedAt === null));
      if (settle('categories', existing !== undefined, differs)) {
        plan.categories.push(category);
      }
    }

    const methods = new Map(
      (await db.paymentMethod.findMany({ where })).map((m) => [m.name, m]),
    );
    for (const method of data.paymentMethods) {
      const existing = methods.get(method.name);
      if (existing) plan.methodIds.set(method.id, existing.id);
      const differs = existing !== undefined && existing.icon !== method.icon;
      if (settle('paymentMethods', existing !== undefined, differs)) {
        plan.paymentMethods.push(method);
      }
    }

    // A record that points at a category or method not created yet cannot exist here.
    const NEW = 'new';
    const categoryRef = (id: number) => plan.categoryIds.get(id) ?? NEW;
    const methodRef = (id: number) => plan.methodIds.get(id) ?? NEW;

    const transactions = tallyOf(
      (
        await db.transaction.findMany({
          where: { userId, deletedAt: null },
          select: {
            type: true,
            amount: true,
            date: true,
            time: true,
            categoryId: true,
            paymentMethodId: true,
            note: true,
          },
        })
      ).map(transactionKey),
    );
    for (const transaction of data.transactions) {
      const key = transactionKey({
        ...transaction,
        categoryId: categoryRef(transaction.categoryId),
        paymentMethodId: methodRef(transaction.paymentMethodId),
      });
      if (settle('transactions', take(transactions, key))) {
        plan.transactions.push(transaction);
      }
    }

    const budgets = new Map(
      (await db.budget.findMany({ where })).map((b) => [
        `${b.month} ${b.scope}`,
        b,
      ]),
    );
    for (const budget of data.budgets) {
      const category =
        budget.categoryId === null ? null : categoryRef(budget.categoryId);
      const existing =
        category === NEW
          ? undefined
          : budgets.get(`${budget.month} ${scopeOf(category)}`);
      const differs =
        existing !== undefined && toNumber(existing.amount) !== budget.amount;
      if (settle('budgets', existing !== undefined, differs)) {
        plan.budgets.push(budget);
      }
    }

    const reminders = tallyOf(
      (await db.reminder.findMany({ where })).map(reminderKey),
    );
    for (const reminder of data.reminders) {
      const key = reminderKey({
        ...reminder,
        categoryId:
          reminder.categoryId === null
            ? null
            : categoryRef(reminder.categoryId),
      });
      if (settle('reminders', take(reminders, key))) {
        plan.reminders.push(reminder);
      }
    }

    return plan;
  }

  private async apply(
    tx: Db,
    userId: number,
    data: BackupData,
    mode: RestoreMode,
    plan: Plan,
  ) {
    const where = { userId };
    // ponytail: ids are kept only on replace, which is safe while one user owns the
    // database. With several users (or PostgreSQL, whose sequences ignore explicit
    // ids) an id can already be taken; the insert then fails and everything rolls back.
    const keepIds = mode === 'replace';

    if (mode === 'replace') {
      // Children first: transactions restrict the deletion of their category.
      await tx.notificationDismissal.deleteMany({ where });
      await tx.reminder.deleteMany({ where });
      await tx.budget.deleteMany({ where });
      await tx.transaction.deleteMany({ where });
      await tx.category.deleteMany({ where });
      await tx.paymentMethod.deleteMany({ where });

      const settings = {
        currency: data.settings.currency,
        budgetThresholds: [...data.settings.budgetThresholds]
          .sort((a, b) => a - b)
          .join(','),
      };
      await tx.settings.upsert({
        where,
        update: settings,
        create: { userId, ...settings },
      });
    }

    for (const c of plan.categories) {
      const created = await tx.category.create({
        data: {
          id: keepIds ? c.id : undefined,
          userId,
          name: c.name,
          type: c.type,
          icon: c.icon,
          color: c.color,
          archivedAt: dateOrNull(c.archivedAt),
          ...stamps(c),
        },
        select: { id: true },
      });
      plan.categoryIds.set(c.id, created.id);
    }
    for (const m of plan.paymentMethods) {
      const created = await tx.paymentMethod.create({
        data: {
          id: keepIds ? m.id : undefined,
          userId,
          name: m.name,
          icon: m.icon,
          archivedAt: dateOrNull(m.archivedAt),
          ...stamps(m),
        },
        select: { id: true },
      });
      plan.methodIds.set(m.id, created.id);
    }
    const categoryId = (id: number | null) =>
      id === null ? null : mapped(plan.categoryIds, id);

    for (let i = 0; i < plan.transactions.length; i += CHUNK) {
      await tx.transaction.createMany({
        data: plan.transactions.slice(i, i + CHUNK).map((x) => ({
          id: keepIds ? x.id : undefined,
          userId,
          type: x.type,
          amount: BigInt(x.amount),
          categoryId: mapped(plan.categoryIds, x.categoryId),
          paymentMethodId: mapped(plan.methodIds, x.paymentMethodId),
          date: x.date,
          time: x.time,
          note: x.note,
          searchText: normalizeText(x.note),
          ...stamps(x),
        })),
      });
    }
    await tx.budget.createMany({
      data: plan.budgets.map((b) => ({
        id: keepIds ? b.id : undefined,
        userId,
        month: b.month,
        scope: scopeOf(categoryId(b.categoryId)),
        categoryId: categoryId(b.categoryId),
        amount: BigInt(b.amount),
        ...stamps(b),
      })),
    });
    await tx.reminder.createMany({
      data: plan.reminders.map((r) => ({
        id: keepIds ? r.id : undefined,
        userId,
        type: r.type,
        title: r.title,
        time: r.time,
        amount: r.amount === null ? null : BigInt(r.amount),
        dayOfMonth: r.dayOfMonth,
        categoryId: categoryId(r.categoryId),
        enabled: r.enabled,
        ...stamps(r),
      })),
    });
    // Dismissal keys contain budget and reminder ids, so they only mean something
    // when the ids are kept.
    if (keepIds) {
      await tx.notificationDismissal.createMany({
        data: data.notificationDismissals.map((d) => ({
          userId,
          key: d.key,
          createdAt: new Date(d.createdAt),
        })),
      });
    }
  }
}
