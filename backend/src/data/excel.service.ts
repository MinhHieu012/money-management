import { BadRequestException, Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';
import type { TransactionType } from '../common/constants';
import { localToday, monthOf, monthRange } from '../common/date.util';
import { t } from '../common/i18n';
import { toNumber } from '../common/money.util';
import { normalizeText } from '../common/text.util';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ExcelExportQueryDto, ExcelImportQueryDto } from './data.dto';
import {
  addSheet,
  Column,
  columnOf,
  COLUMNS,
  display,
  HEADERS,
  MAX_EXCEL_ROWS,
  parseAmount,
  parseDate,
  parseTime,
  parseType,
  Plain,
  plain,
  REQUIRED_COLUMNS,
  TRANSACTION_COLUMNS,
  TRANSACTION_SHEET,
} from './excel';
import { transactionKey } from './transaction-key';

// Icon and colour of a category or payment method created by an import; the user
// can change them afterwards on the Categories page.
const NEW_CATEGORY = { icon: '📦', color: '#64748B' };
const NEW_METHOD_ICON = '🔖';

const MAX_ISSUES = 200;
const SAMPLE_SIZE = 5;
const CHUNK = 500;

type Cells = Record<Column, string>;

interface RowValue {
  type: TransactionType;
  amount: number;
  date: string;
  time: string | null;
  note: string | null;
  /** Name as stored, or as it will be created */
  category: string;
  /** Missing when the category is to be created */
  categoryId?: number;
  paymentMethod: string;
  paymentMethodId?: number;
}

interface Row {
  /** Row number in the sheet, as Excel shows it */
  row: number;
  cells: Cells;
  errors: string[];
  /** Why the row repeats a transaction; set only on rows without errors */
  duplicate?: string;
  value?: RowValue;
}

interface Analysis {
  sheet: string;
  rows: Row[];
  /** Rows that will be written with the chosen options */
  importable: (Row & { value: RowValue })[];
  newCategories: { name: string; type: TransactionType }[];
  newPaymentMethods: string[];
}

/** Exact name first, then the only one that differs by letter case. Never a guess. */
function findByName<T extends { name: string }>(
  items: T[],
  name: string,
): T | undefined {
  const wanted = name.normalize('NFC');
  const exact = items.find((item) => item.name.normalize('NFC') === wanted);
  if (exact) return exact;
  const loose = items.filter(
    (item) => item.name.normalize('NFC').toLowerCase() === wanted.toLowerCase(),
  );
  return loose.length === 1 ? loose[0] : undefined;
}

async function toBuffer(workbook: Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

@Injectable()
export class ExcelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
  ) {}

  // ---- Export -----------------------------------------------------------------

  /** An empty Transactions sheet, the names it may use and how to fill it in. */
  async template(userId: number): Promise<Buffer> {
    const workbook = new Workbook();
    addSheet(workbook, TRANSACTION_SHEET, TRANSACTION_COLUMNS, []);
    await this.addNameSheets(workbook, userId, false);
    const [title, ...lines] = t('excelInstructions').split('\n');
    addSheet(
      workbook,
      'Instructions',
      [{ header: title, width: 120 }],
      lines.map((line) => [line]),
    );
    return toBuffer(workbook);
  }

  /** Every transaction the filter matches; with scope "all", the other data too. */
  async export(userId: number, query: ExcelExportQueryDto) {
    const workbook = new Workbook();
    const transactions = await this.transactions.findAllUnpaged(userId, query);
    addSheet(
      workbook,
      TRANSACTION_SHEET,
      TRANSACTION_COLUMNS,
      transactions.map((x) => [
        x.type,
        x.amount,
        x.category.name,
        x.date,
        x.time,
        x.paymentMethod.name,
        x.note,
      ]),
    );
    if (query.scope === 'all') {
      await this.addNameSheets(workbook, userId, true);
      await this.addPlanSheets(workbook, userId);
    }

    const { from, to } = query;
    const wholeMonth =
      from && to && from.endsWith('-01') && monthRange(monthOf(from)).to === to;
    const filename =
      query.scope === 'all'
        ? `money-management-${localToday()}.xlsx`
        : wholeMonth
          ? `transactions-${monthOf(from)}.xlsx`
          : from || to
            ? `transactions-${from ?? 'start'}_${to ?? 'end'}.xlsx`
            : `transactions-all-${localToday()}.xlsx`;
    return { buffer: await toBuffer(workbook), filename };
  }

  private async addNameSheets(
    workbook: Workbook,
    userId: number,
    includeArchived: boolean,
  ) {
    const where = { userId, archivedAt: includeArchived ? undefined : null };
    const orderBy = { id: 'asc' } as const;
    const categories = await this.prisma.category.findMany({ where, orderBy });
    const methods = await this.prisma.paymentMethod.findMany({
      where,
      orderBy,
    });
    addSheet(
      workbook,
      'Categories',
      [
        { header: 'Name', width: 24 },
        { header: 'Type', width: 12 },
        { header: 'Icon', width: 8 },
        { header: 'Color', width: 12 },
        { header: 'Archived', width: 10 },
      ],
      categories.map((c) => [
        c.name,
        c.type,
        c.icon,
        c.color,
        c.archivedAt !== null,
      ]),
    );
    addSheet(
      workbook,
      'Payment Methods',
      [
        { header: 'Name', width: 24 },
        { header: 'Icon', width: 8 },
        { header: 'Archived', width: 10 },
      ],
      methods.map((m) => [m.name, m.icon, m.archivedAt !== null]),
    );
  }

  private async addPlanSheets(workbook: Workbook, userId: number) {
    const include = { category: { select: { name: true } } };
    const budgets = await this.prisma.budget.findMany({
      where: { userId },
      include,
      orderBy: [{ month: 'desc' }, { id: 'asc' }],
    });
    const reminders = await this.prisma.reminder.findMany({
      where: { userId },
      include,
      orderBy: { id: 'asc' },
    });
    addSheet(
      workbook,
      'Budgets',
      [
        { header: 'Month', width: 10, format: '@' },
        { header: 'Scope', width: 12 },
        { header: 'Category', width: 24 },
        { header: 'Amount', width: 18, format: '#,##0' },
      ],
      budgets.map((b) => [
        b.month,
        b.categoryId === null ? 'OVERALL' : 'CATEGORY',
        b.category?.name ?? null,
        toNumber(b.amount),
      ]),
    );
    addSheet(
      workbook,
      'Reminders',
      [
        { header: 'Type', width: 20 },
        { header: 'Title', width: 40 },
        { header: 'Time', width: 10, format: '@' },
        { header: 'Amount', width: 18, format: '#,##0' },
        { header: 'Day of Month', width: 14 },
        { header: 'Category', width: 24 },
        { header: 'Enabled', width: 10 },
      ],
      reminders.map((r) => [
        r.type,
        r.title,
        r.time,
        r.amount === null ? null : toNumber(r.amount),
        r.dayOfMonth,
        r.category?.name ?? null,
        r.enabled,
      ]),
    );
  }

  // ---- Import -----------------------------------------------------------------

  /** What an import of this file would do. Writes nothing. */
  async preview(userId: number, file: Buffer, options: ExcelImportQueryDto) {
    return this.report(await this.analyze(userId, file, options));
  }

  /**
   * Imports the rows that passed every check, in one database transaction: they
   * are all written or none is. Rows with errors are never written; they are
   * reported, and `errorFile` returns them for fixing.
   */
  async import(userId: number, file: Buffer, options: ExcelImportQueryDto) {
    const analysis = await this.analyze(userId, file, options);
    const { importable } = analysis;

    await this.prisma.$transaction(
      async (tx) => {
        const categoryIds = new Map<string, number>();
        for (const { name, type } of analysis.newCategories) {
          const created = await tx.category.create({
            data: { userId, name, type, ...NEW_CATEGORY },
          });
          categoryIds.set(`${type} ${name}`, created.id);
        }
        const methodIds = new Map<string, number>();
        for (const name of analysis.newPaymentMethods) {
          const created = await tx.paymentMethod.create({
            data: { userId, name, icon: NEW_METHOD_ICON },
          });
          methodIds.set(name, created.id);
        }

        const created = (ids: Map<string, number>, key: string) => {
          const id = ids.get(key);
          if (id === undefined) throw new Error(`Nothing created for ${key}`);
          return id;
        };
        for (let i = 0; i < importable.length; i += CHUNK) {
          await tx.transaction.createMany({
            data: importable.slice(i, i + CHUNK).map(({ value: v }) => ({
              userId,
              type: v.type,
              amount: BigInt(v.amount),
              categoryId:
                v.categoryId ?? created(categoryIds, `${v.type} ${v.category}`),
              paymentMethodId:
                v.paymentMethodId ?? created(methodIds, v.paymentMethod),
              date: v.date,
              time: v.time,
              note: v.note,
              searchText: normalizeText(v.note),
            })),
          });
        }
      },
      { maxWait: 10_000, timeout: 60_000 },
    );

    return { ...this.report(analysis), imported: importable.length };
  }

  /** The rows that were refused, with the reason in a last column, ready to fix and import again. */
  async errorFile(userId: number, file: Buffer, options: ExcelImportQueryDto) {
    const { rows } = await this.analyze(userId, file, options);
    const workbook = new Workbook();
    addSheet(
      workbook,
      TRANSACTION_SHEET,
      [...TRANSACTION_COLUMNS, { header: 'Error', width: 80 }],
      rows
        .filter((row) => row.errors.length > 0)
        .map((row) => [
          ...COLUMNS.map((column) =>
            column === 'amount'
              ? (parseAmount(row.cells.amount) ?? row.cells.amount)
              : row.cells[column] || null,
          ),
          row.errors.join('; '),
        ]),
    );
    return toBuffer(workbook);
  }

  private report(analysis: Analysis) {
    const { rows } = analysis;
    const failed = rows.filter((row) => row.errors.length > 0);
    const duplicates = rows.filter((row) => row.duplicate);
    const issues = [
      ...failed.map((row) => ({
        row: row.row,
        kind: 'error' as const,
        cells: row.cells,
        messages: row.errors,
      })),
      ...duplicates.map((row) => ({
        row: row.row,
        kind: 'duplicate' as const,
        cells: row.cells,
        messages: [row.duplicate ?? ''],
      })),
    ].sort((a, b) => a.row - b.row);

    return {
      sheet: analysis.sheet,
      total: rows.length,
      valid: rows.length - failed.length,
      errors: failed.length,
      duplicates: duplicates.length,
      toImport: analysis.importable.length,
      newCategories: analysis.newCategories,
      newPaymentMethods: analysis.newPaymentMethods,
      issues: issues.slice(0, MAX_ISSUES),
      /** Issues left out of `issues`; the error file has every refused row */
      issuesOmitted: Math.max(0, issues.length - MAX_ISSUES),
      sample: analysis.importable
        .slice(0, SAMPLE_SIZE)
        .map(({ row, cells }) => ({ row, cells })),
    };
  }

  /** Reads and checks every row. Throws 400 when the file as a whole cannot be used. */
  private async analyze(
    userId: number,
    file: Buffer,
    options: ExcelImportQueryDto,
  ): Promise<Analysis> {
    const workbook = new Workbook();
    try {
      // ExcelJS types its own `Buffer`; a Node Buffer is what it reads at run time.
      await workbook.xlsx.load(file as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException(t('excelInvalidFile'));
    }
    const sheet =
      workbook.worksheets.find((s) =>
        ['transactions', 'giao dich'].includes(normalizeText(s.name)),
      ) ?? workbook.worksheets[0];
    if (!sheet) throw new BadRequestException(t('excelInvalidFile'));

    // Columns are found by their header, so their order in the file is free.
    const columnIndex: Partial<Record<Column, number>> = {};
    sheet.getRow(1).eachCell((cell, index) => {
      const column = columnOf(display(plain(cell.value)));
      if (column) columnIndex[column] ??= index;
    });
    const missing = REQUIRED_COLUMNS.filter((c) => !columnIndex[c]);
    if (missing.length > 0) {
      throw new BadRequestException(
        t('excelMissingColumns', {
          sheet: sheet.name,
          columns: missing.map((c) => HEADERS[c]).join(', '),
        }),
      );
    }

    const raws: { row: number; raw: Record<Column, Plain> }[] = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      const raw = Object.fromEntries(
        COLUMNS.map((column) => {
          const index = columnIndex[column];
          return [column, index ? plain(row.getCell(index).value) : null];
        }),
      ) as Record<Column, Plain>;
      // A row with nothing in the known columns is blank, not wrong.
      if (COLUMNS.some((column) => raw[column] !== null)) {
        raws.push({ row: number, raw });
      }
    });
    if (raws.length === 0) throw new BadRequestException(t('excelNoRows'));
    if (raws.length > MAX_EXCEL_ROWS) {
      throw new BadRequestException(
        t('excelTooManyRows', { max: MAX_EXCEL_ROWS }),
      );
    }

    const categories = await this.prisma.category.findMany({
      where: { userId },
    });
    const methods = await this.prisma.paymentMethod.findMany({
      where: { userId },
    });
    // Names the file introduces, in the spelling of their first row.
    const pendingCategories: { name: string; type: TransactionType }[] = [];
    const pendingMethods: { name: string }[] = [];

    const rows = raws.map(({ row, raw }): Row => {
      const cells = Object.fromEntries(
        COLUMNS.map((column) => [column, display(raw[column])]),
      ) as Cells;
      const errors: string[] = [];
      const required = (column: Column) =>
        errors.push(t('excelRequired', { column: HEADERS[column] }));

      let type: TransactionType | null = null;
      if (raw.type === null) required('type');
      else if (!(type = parseType(raw.type))) {
        errors.push(t('excelTypeInvalid', { value: cells.type }));
      }

      let amount: number | null = null;
      if (raw.amount === null) required('amount');
      else if (!(amount = parseAmount(raw.amount))) {
        errors.push(t('excelAmountInvalid', { value: cells.amount }));
      }

      let date: string | null = null;
      let time: string | null = null;
      if (raw.date === null) required('date');
      else {
        const parsed = parseDate(raw.date);
        if (parsed) ({ date, time } = parsed);
        else errors.push(t('excelDateInvalid', { value: cells.date }));
      }
      if (raw.time !== null) {
        const parsed = parseTime(raw.time);
        if (parsed) time = parsed;
        else errors.push(t('excelTimeInvalid', { value: cells.time }));
      }
      // Show what was understood, in the form the app stores it.
      if (type) cells.type = type;
      if (amount) cells.amount = String(amount);
      if (date) cells.date = date;
      if (time) cells.time = time;

      let categoryId: number | undefined;
      if (raw.category === null) required('category');
      else if (type) {
        // Without a valid type there is no telling which category is meant.
        const sameType = (c: { type: string }) => c.type === type;
        const existing = findByName(
          categories.filter(sameType),
          cells.category,
        );
        const pending = findByName(
          pendingCategories.filter(sameType),
          cells.category,
        );
        if (existing?.archivedAt) {
          errors.push(t('excelCategoryArchived', { name: existing.name }));
        } else if (existing) {
          categoryId = existing.id;
          cells.category = existing.name;
        } else if (!options.createMissing) {
          errors.push(
            t('excelCategoryNotFound', { name: cells.category, type }),
          );
        } else if (cells.category.length > 50) {
          errors.push(t('excelNameTooLong', { name: cells.category }));
        } else if (pending) {
          cells.category = pending.name;
        } else {
          pendingCategories.push({ name: cells.category, type });
        }
      }

      let paymentMethodId: number | undefined;
      if (raw.paymentMethod === null) required('paymentMethod');
      else {
        const existing = findByName(methods, cells.paymentMethod);
        const pending = findByName(pendingMethods, cells.paymentMethod);
        if (existing) {
          paymentMethodId = existing.id;
          cells.paymentMethod = existing.name;
        } else if (!options.createMissing) {
          errors.push(
            t('excelPaymentMethodNotFound', { name: cells.paymentMethod }),
          );
        } else if (cells.paymentMethod.length > 50) {
          errors.push(t('excelNameTooLong', { name: cells.paymentMethod }));
        } else if (pending) {
          cells.paymentMethod = pending.name;
        } else {
          pendingMethods.push({ name: cells.paymentMethod });
        }
      }

      if (cells.note.length > 255) errors.push(t('excelNoteTooLong'));

      if (errors.length > 0 || !type || !amount || !date) {
        return { row, cells, errors };
      }
      return {
        row,
        cells,
        errors,
        value: {
          type,
          amount,
          date,
          time,
          note: cells.note || null,
          category: cells.category,
          categoryId,
          paymentMethod: cells.paymentMethod,
          paymentMethodId,
        },
      };
    });

    const valid = rows.filter(
      (row): row is Row & { value: RowValue } => row.value !== undefined,
    );
    await this.markDuplicates(userId, valid);
    const importable = valid.filter(
      (row) => options.importDuplicates || !row.duplicate,
    );

    // Only what an imported row needs is created.
    const newCategories = new Map<
      string,
      { name: string; type: TransactionType }
    >();
    const newPaymentMethods = new Set<string>();
    for (const { value } of importable) {
      if (value.categoryId === undefined) {
        newCategories.set(`${value.type} ${value.category}`, {
          name: value.category,
          type: value.type,
        });
      }
      if (value.paymentMethodId === undefined) {
        newPaymentMethods.add(value.paymentMethod);
      }
    }

    return {
      sheet: sheet.name,
      rows,
      importable,
      newCategories: [...newCategories.values()],
      newPaymentMethods: [...newPaymentMethods],
    };
  }

  /**
   * A row is a duplicate when a transaction that is not deleted has the same type,
   * amount, date, time, category, payment method and note, or when an earlier row
   * of the file does.
   */
  private async markDuplicates(
    userId: number,
    rows: (Row & { value: RowValue })[],
  ) {
    if (rows.length === 0) return;
    const dates = rows.map((row) => row.value.date).sort();
    const existing = new Set(
      (
        await this.prisma.transaction.findMany({
          where: {
            userId,
            deletedAt: null,
            date: { gte: dates[0], lte: dates[dates.length - 1] },
          },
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

    const firstRow = new Map<string, number>();
    for (const row of rows) {
      const v = row.value;
      const key = transactionKey({
        ...v,
        categoryId: v.categoryId ?? `new ${v.category}`,
        paymentMethodId: v.paymentMethodId ?? `new ${v.paymentMethod}`,
      });
      const first = firstRow.get(key);
      if (existing.has(key)) {
        row.duplicate = t('excelDuplicateExisting');
      } else if (first !== undefined) {
        row.duplicate = t('excelDuplicateInFile', { row: first });
      } else {
        firstRow.set(key, row.row);
      }
    }
  }
}
