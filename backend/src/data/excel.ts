import { CellValue, Workbook } from 'exceljs';
import { MAX_AMOUNT } from '../common/constants';
import type { TransactionType } from '../common/constants';
import { isRealDate, TIME_RE } from '../common/date.util';
import { normalizeText } from '../common/text.util';

// How a spreadsheet cell becomes one of the app's values, and how the app's values
// become a workbook. Nothing here touches the database.
//
// Dates and times: ExcelJS reads a date cell as a `Date` whose UTC fields are the
// wall-clock values shown in Excel, so only the UTC getters are used and the server
// timezone never shifts a day. On export, dates and times are written as text
// ("YYYY-MM-DD", "HH:mm"), exactly as the database stores them.

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MAX_EXCEL_BYTES = 5 * 1024 * 1024;
export const MAX_EXCEL_ROWS = 10_000;

export const COLUMNS = [
  'type',
  'amount',
  'category',
  'date',
  'time',
  'paymentMethod',
  'note',
] as const;
export type Column = (typeof COLUMNS)[number];

export const REQUIRED_COLUMNS: Column[] = [
  'type',
  'amount',
  'category',
  'date',
  'paymentMethod',
];

/** The header each column is exported with. */
export const HEADERS: Record<Column, string> = {
  type: 'Type',
  amount: 'Amount',
  category: 'Category',
  date: 'Date',
  time: 'Time',
  paymentMethod: 'Payment Method',
  note: 'Note',
};

// Headers an import recognises, compared without case or diacritics.
const ALIASES: Record<Column, string[]> = {
  type: ['type', 'loai'],
  amount: ['amount', 'so tien'],
  category: ['category', 'danh muc'],
  date: ['date', 'ngay'],
  time: ['time', 'gio'],
  paymentMethod: ['payment method', 'phuong thuc', 'phuong thuc thanh toan'],
  note: ['note', 'ghi chu'],
};

export function columnOf(header: string): Column | undefined {
  const name = normalizeText(header).replace(/\s+/g, ' ');
  return COLUMNS.find((column) => ALIASES[column].includes(name));
}

export type Plain = string | number | Date | null;

/** The value a person sees in a cell: formulas give their result, blank text gives null. */
export function plain(value: CellValue | undefined): Plain {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || value instanceof Date) return value;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'boolean') return String(value);
  if ('richText' in value) {
    return plain(value.richText.map((part) => part.text).join(''));
  }
  if ('result' in value) return plain(value.result);
  if ('text' in value) return plain(value.text);
  if ('error' in value) return String(value.error);
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Excel stores times as fractions of a day, so 12:30 can arrive as 12:29:59.999. */
const toMinute = (d: Date) =>
  new Date(Math.round(d.getTime() / 60_000) * 60_000);

/** What a cell holds, as text, for messages and for the file of rejected rows. */
export function display(value: Plain): string {
  if (value === null) return '';
  if (!(value instanceof Date)) return String(value);
  const iso = toMinute(value).toISOString();
  return iso.endsWith('T00:00:00.000Z')
    ? iso.slice(0, 10)
    : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

export function parseType(value: Plain): TransactionType | null {
  const text = normalizeText(display(value));
  if (['expense', 'chi', 'khoan chi'].includes(text)) return 'EXPENSE';
  if (['income', 'thu', 'khoan thu'].includes(text)) return 'INCOME';
  return null;
}

/**
 * A whole number of VND. Text may group thousands with one kind of separator
 * ("50.000" or "50,000"); anything that could be a fraction is rejected, never rounded.
 */
export function parseAmount(value: Plain): number | null {
  let amount: number;
  if (typeof value === 'number') {
    amount = value;
  } else if (typeof value === 'string') {
    const text = value.replace(/\s/g, '');
    if (/^\d+$/.test(text)) amount = Number(text);
    else if (/^\d{1,3}((\.\d{3})+|(,\d{3})+)$/.test(text)) {
      amount = Number(text.replace(/[.,]/g, ''));
    } else return null;
  } else {
    return null;
  }
  return Number.isInteger(amount) && amount >= 1 && amount <= MAX_AMOUNT
    ? amount
    : null;
}

/**
 * A calendar date from an Excel date cell, "YYYY-MM-DD" or day-first "DD/MM/YYYY".
 * A date cell that also carries a time gives both.
 */
export function parseDate(
  value: Plain,
): { date: string; time: string | null } | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const iso = toMinute(value).toISOString();
    const date = iso.slice(0, 10);
    const time = iso.slice(11, 16);
    return isRealDate(date)
      ? { date, time: time === '00:00' ? null : time }
      : null;
  }
  if (typeof value !== 'string') return null;
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const date = dayFirst
    ? `${dayFirst[3]}-${dayFirst[2].padStart(2, '0')}-${dayFirst[1].padStart(2, '0')}`
    : value;
  return isRealDate(date) ? { date, time: null } : null;
}

/** HH:mm from an Excel time cell, a fraction of a day, or "H:mm" / "HH:mm[:ss]" text. */
export function parseTime(value: Plain): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : toMinute(value).toISOString().slice(11, 16);
  }
  if (typeof value === 'number') {
    const minutes = Math.round(value * 1440);
    return value >= 0 && minutes < 1440
      ? `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
      : null;
  }
  const match = /^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(value ?? '');
  if (!match) return null;
  const time = `${match[1].padStart(2, '0')}:${match[2]}`;
  return TIME_RE.test(time) ? time : null;
}

export interface SheetColumn {
  header: string;
  width: number;
  /** Excel number format; "@" keeps what is typed as text */
  format?: string;
}

/** Adds a sheet with a bold, frozen header row. */
export function addSheet(
  workbook: Workbook,
  name: string,
  columns: SheetColumn[],
  rows: (string | number | boolean | null)[][],
) {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = columns.map((column) => ({
    header: column.header,
    width: column.width,
    style: column.format ? { numFmt: column.format } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRows(rows);
  return sheet;
}

/** Columns of the Transactions sheet, shared by the template, the export and the error file. */
export const TRANSACTION_SHEET = 'Transactions';
export const TRANSACTION_COLUMNS: SheetColumn[] = [
  { header: HEADERS.type, width: 12 },
  // Whole numbers with thousands separators; the stored value stays the exact integer.
  { header: HEADERS.amount, width: 18, format: '#,##0' },
  { header: HEADERS.category, width: 24 },
  { header: HEADERS.date, width: 14, format: '@' },
  { header: HEADERS.time, width: 10, format: '@' },
  { header: HEADERS.paymentMethod, width: 20 },
  { header: HEADERS.note, width: 40 },
];
