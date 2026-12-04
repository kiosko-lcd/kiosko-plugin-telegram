/**
 * Prices in the reader's language, with the currency the message names:
 * `3,60 €` and `32.887 €` in Spanish, `€3.60` and `€32,887` in English,
 * `¥1,799` in Chinese; cents only when the amount has them. Whatever the
 * channel wrote (`3.6€`, `230.83€`, `32.887€`), every price on the panel
 * looks the same.
 */
import type { Price } from './types.ts';

const cache = new Map<string, Intl.NumberFormat>();
function nf(locale: string, o: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(o)}`;
  let f = cache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, o);
    } catch {
      f = new Intl.NumberFormat('en', o);
    }
    cache.set(key, f);
    if (cache.size > 100) cache.delete(cache.keys().next().value!);
  }
  return f;
}

/** Whether an amount has cents worth writing. */
const hasCents = (v: number) => Math.round(Math.abs(v) * 100) % 100 !== 0;

/**
 * A price as the reader's language writes it. One whose currency the
 * plugin can't tell (`kr`: Swedish, Danish or Norwegian?) keeps its sign as
 * written, on the side it was.
 */
export function money(locale: string, p: Pick<Price, 'value' | 'text' | 'currency'>): string {
  const digits = hasCents(p.value) ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 0, maximumFractionDigits: 0 };
  if (p.currency && /^[A-Z]{3}$/.test(p.currency)) {
    try {
      return nf(locale, { style: 'currency', currency: p.currency, ...digits }).format(p.value);
    } catch {
      /* a code this Intl doesn't know: as below */
    }
  }
  const n = nf(locale, digits).format(p.value);
  const written = p.text.trim();
  const sign = written.replace(/[\d\s.,  ]/g, '');
  if (!sign) return n;
  return written.startsWith(sign) ? `${sign}${n}` : `${n} ${sign}`;
}

/** How much less, as the reader's language writes a percentage: `-38 %`, `-38%`. */
export const percentOff = (locale: string, off: number): string => nf(locale, { style: 'percent', maximumFractionDigits: 0 }).format(-off / 100);
