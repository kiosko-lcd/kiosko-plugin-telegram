/**
 * Keywords, to keep messages and to watch for them:
 *
 *   []                          every message
 *   ["ssd", "portátil"]         messages that mention either
 *   ["-funda"], ["!funda"]      every message but those that mention it
 *   ["lego", "-duplo"]          Lego, but not Duplo
 *   ["tarjeta gráfica"]         a phrase
 *
 * Case and accents don't matter (`portatil` finds «Portátil»), and a keyword
 * matches at the start of a word: `ssd` finds «SSD» and «#SSDs», `ram` not
 * «programa». Chinese, Japanese and Korean have no spaces between words, so
 * a keyword in them matches anywhere.
 */
import { fold } from './text.ts';

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One keyword as a test on folded text. */
function matcher(word: string): (text: string) => boolean {
  const w = fold(word);
  if (!w) return () => false;
  if (CJK.test(w)) return (text) => text.includes(w);
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escape(w)}`, 'u');
  return (text) => re.test(text);
}

export interface Keywords {
  include: ((text: string) => boolean)[];
  exclude: ((text: string) => boolean)[];
}

/** The words of an option (a list, or one text with commas), ready to test. A leading `-` or `!` leaves out. */
export function parseKeywords(words: readonly string[] | string | undefined): Keywords {
  const list = (typeof words === 'string' ? words.split(/[,\n]/) : (words ?? []).flatMap((w) => String(w).split(/[,\n]/))).map((x) => x.trim()).filter(Boolean);
  const out = (x: string) => /^[-!]/.test(x);
  return {
    include: list.filter((x) => !out(x)).map(matcher),
    exclude: list
      .filter(out)
      .map((x) => x.slice(1).trim())
      .filter(Boolean)
      .map(matcher),
  };
}

export const isEmpty = (k: Keywords) => !k.include.length && !k.exclude.length;

/** Whether a text passes: no excluded word, and some included one when there are any. */
export function passes(text: string, k: Keywords): boolean {
  if (isEmpty(k)) return true;
  const t = fold(text);
  if (k.exclude.some((m) => m(t))) return false;
  return !k.include.length || k.include.some((m) => m(t));
}

/** Whether a text has a watched word: some included one, and no excluded one. Nothing to watch: never. */
export function watched(text: string, k: Keywords): boolean {
  if (!k.include.length) return false;
  return passes(text, k);
}
