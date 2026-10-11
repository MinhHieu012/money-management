import { numberLocale } from './i18n';

/** Percentage of `part` in `total`, rounded to one decimal. 0 when total is 0. */
export function percentOf(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part * 1000) / total) / 10;
}

/** An amount as text, with digits grouped the way the language in use does it. */
export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat(numberLocale()).format(amount)}đ`;
}
