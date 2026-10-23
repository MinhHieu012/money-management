import { numberLocale } from './i18n';

/** Percentage of `part` in `total`, rounded to `places` decimals (one by default). 0 when total is 0. */
export function percentOf(part: number, total: number, places = 1): number {
  const scale = 10 ** places;
  return total === 0 ? 0 : Math.round((part * 100 * scale) / total) / scale;
}

/** A finite number in [min, max] with at most `places` decimals. */
export function isDecimal(
  value: unknown,
  places: number,
  min: number,
  max: number,
): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const scaled = value * 10 ** places;
  return (
    value >= min &&
    value <= max &&
    Math.abs(scaled - Math.round(scaled)) < 1e-6
  );
}

/** An amount as text, with digits grouped the way the language in use does it. */
export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat(numberLocale()).format(amount)}đ`;
}
