// Calendar dates are plain "YYYY-MM-DD" strings (months are "YYYY-MM").
// All arithmetic goes through UTC so it never shifts with the device's timezone.

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function parse(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** True for a YYYY-MM-DD string that names a day that exists (not 2026-02-30). */
export function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = parse(value);
  return !Number.isNaN(d.getTime()) && format(d) === value;
}

/** Today's date on the device's clock. */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Current time on the device's clock as HH:mm. */
export function localTime(now = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function addDays(date: string, days: number): string {
  return format(new Date(parse(date).getTime() + days * DAY_MS));
}

/** The day of the week, Monday 1 to Sunday 7. */
export function weekdayOf(date: string): number {
  return parse(date).getUTCDay() || 7;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function diffDays(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / DAY_MS);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** The same day `count` months later, kept inside a shorter month (03-31 − 1 month is 02-28). */
export function shiftMonths(date: string, count: number): string {
  const month = addMonths(monthOf(date), count);
  const day = Math.min(Number(date.slice(8, 10)), lastDayOfMonth(month));
  return `${month}-${pad(day)}`;
}

export function lastDayOfMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: `${month}-${pad(lastDayOfMonth(month))}` };
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

export function eachMonth(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) {
    months.push(m);
  }
  return months;
}

/**
 * The period to compare `from..to` against. Whole calendar months are compared with
 * the same number of preceding calendar months; anything else with the window of the
 * same length that ends the day before `from`.
 */
export function previousPeriod(
  from: string,
  to: string,
): { from: string; to: string } {
  const isWholeMonths =
    from.endsWith('-01') && to === monthRange(monthOf(to)).to;
  if (isWholeMonths) {
    const count = eachMonth(from, to).length;
    return {
      from: monthRange(addMonths(monthOf(from), -count)).from,
      to: monthRange(addMonths(monthOf(to), -count)).to,
    };
  }
  const length = diffDays(from, to) + 1;
  return { from: addDays(from, -length), to: addDays(from, -1) };
}
