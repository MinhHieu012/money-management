import { numberLocale } from './i18n';

/**
 * Amounts are BIGINT in the database and summed there. They cross the API as JSON
 * integers, which is safe because every amount is capped at MAX_AMOUNT.
 */
export function toNumber(value: bigint | null | undefined): number {
  if (value == null) return 0;
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`Amount ${value} is outside the safe integer range`);
  }
  return n;
}

/** Percentage of `part` in `total`, rounded to one decimal. 0 when total is 0. */
export function percentOf(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part * 1000) / total) / 10;
}

/** An amount as text, with digits grouped the way the request's language does it. */
export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat(numberLocale()).format(amount)}đ`;
}
