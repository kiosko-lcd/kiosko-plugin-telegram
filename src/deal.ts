/**
 * What a message is about, from its text alone: the headline, a line under
 * it, the price it asks and the one before, whether it is free or already
 * gone, and the link worth opening. Written for deal channels (Chollometro,
 * and the like: «Lavadora Bosch … solo 329€ (PVP: +449€)»), and harmless on
 * any other: a message with no price simply has none.
 */
import { fold, tidy, type Rich } from './text.ts';
import type { Gist, Price } from './types.ts';

/** Currency signs and codes, before or after the figure. */
const CUR_BEFORE = String.raw`US\$|[€$£¥￥₩₹]|EUR|USD|GBP|CHF|JPY|CNY|RMB|HK\$|NT\$`;
const CUR_AFTER = String.raw`€|EUR\b|euros?\b|\$|USD\b|£|GBP\b|¥|￥|元|円|CHF\b|zł|Kč|kr\b`;
/** A figure: `1.449,99`, `1,449.99`, `32.887`, `46.73`, `5`, with thin or no-break spaces for thousands too. */
const NUM = String.raw`\d{1,3}(?:[.,\u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const AMOUNT = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:(${CUR_BEFORE})\s?)?(${NUM})(?:\s?(${CUR_AFTER}))?`, 'giu');

/** The value of a figure as written, deciding which mark is the decimal one. */
export function parseNumber(s: string): number {
  const t = s.replace(/[\u00a0\u202f]/g, '');
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    const dec = dot > comma ? '.' : ',';
    return parseFloat(t.split(dec === '.' ? ',' : '.').join('').replace(dec, '.'));
  }
  const sep = dot >= 0 ? '.' : comma >= 0 ? ',' : null;
  if (!sep) return Number(t);
  const parts = t.split(sep);
  // Several marks, or three digits after the only one: thousands (`32.887€`, `1,449$`).
  if (parts.length > 2 || parts[1]!.length === 3) return Number(parts.join(''));
  return parseFloat(parts.join('.'));
}

/**
 * The currency a sign or code names. `$` alone is taken as US dollars and
 * `¥` as Chinese yuan (`円` is the Japanese one); `kr` could be three, so
 * it says none.
 */
const CURRENCIES: [RegExp, string][] = [
  [/^(?:€|eur|euros?)$/i, 'EUR'],
  [/^(?:us\$|usd|\$)$/i, 'USD'],
  [/^(?:£|gbp)$/i, 'GBP'],
  [/^hk\$$/i, 'HKD'],
  [/^nt\$$/i, 'TWD'],
  [/^(?:¥|￥|元|rmb|cny)$/i, 'CNY'],
  [/^(?:円|jpy)$/i, 'JPY'],
  [/^₩$/, 'KRW'],
  [/^₹$/, 'INR'],
  [/^chf$/i, 'CHF'],
  [/^zł$/i, 'PLN'],
  [/^kč$/i, 'CZK'],
];
export const currencyOf = (sign: string | undefined): string | undefined => (sign ? CURRENCIES.find(([re]) => re.test(sign.trim()))?.[1] : undefined);

type Role = 'now' | 'from' | 'was' | 'save' | null;

/** What the words just before a figure say it is. Folded text (lowercase, no accents). */
const WAS = /(?<![\p{L}])(?:pvp|p\.v\.p\.?|antes|precio (?:anterior|original|habitual|recomendado)|era|valorad[oa]s? en|valor de|vale|was|before|rrp|msrp|list price|regular price|worth|valued at|statt|uvp|vorher|bisher|im wert von|原价|原價|价值|價值)\W{0,3}\+?\s*$/u;
const SAVE = /(?<![\p{L}])(?:ahorra[sn]?|ahorro|ahorre|save[sd]?|saving|descuento|dto\.?|cupon|coupon|rebaja|reembolso|cashback|spare|sparen|rabatt|gutschein|省)\s*(?:un|de|of|bis zu|hasta)?\s*$/u;
const FROM = /(?<![\p{L}])(?:desde|from|starting at|ab|a partir de)\s*$/u;
const NOW = /(?:(?<![\p{L}])(?:solo|por|ahora|now|only|for|nur|fur|jetzt|price|precio|preis|a|at)|:)\s*$/u;

function roleOf(before: string): Role {
  const b = fold(before.slice(-28));
  if (/-\s*$/.test(before) && !/\d\s*-\s*$/.test(before)) return 'save'; // "-13€" off, not a range "10-20€"
  if (WAS.test(b)) return 'was';
  if (SAVE.test(b)) return 'save';
  if (FROM.test(b)) return 'from';
  if (NOW.test(b)) return 'now';
  return null;
}

interface Found extends Price {
  role: Role;
  index: number;
}

/** Every amount with a currency in the text, and what the words before it make of it. */
export function amounts(text: string, struck: readonly string[] = []): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    if (!m[1] && !m[3]) continue; // a figure without a currency is not a price
    const value = parseNumber(m[2]!);
    if (!Number.isFinite(value)) continue;
    const written = tidy(m[0]);
    const inStrike = struck.some((s) => s.includes(written));
    const currency = currencyOf(m[1] ?? m[3]);
    out.push({ text: written, value, ...(currency ? { currency } : {}), role: inStrike ? 'was' : roleOf(text.slice(0, m.index)), index: m.index! });
  }
  return out;
}

/**
 * The price a message asks, and the one before, if it names them. The
 * first figure the words call the price («solo», «por», «desde», «only»…),
 * else the first that isn't a saving («AHORRA 13€») or an old price («PVP»,
 * «antes», struck through); the old price is the first such after it, kept
 * only when higher. The headline is looked at first: a price in it is the
 * one that matters.
 */
export function pricesOf(title: string, plain: string, struck: readonly string[] = []): { price?: Price; was?: Price; from?: boolean } {
  for (const text of title ? [title, plain] : [plain]) {
    const all = amounts(text, struck);
    const price = all.find((a) => a.role === 'now' || a.role === 'from') ?? all.find((a) => a.role === null);
    if (!price) continue;
    // The old price: in the headline, or anywhere in the message after it.
    const rest = text === plain ? all : amounts(plain, struck);
    const was = rest.find((a) => a.role === 'was' && a.value > price.value);
    const plainPrice = (a: Found): Price => ({ text: a.text, value: a.value, ...(a.currency ? { currency: a.currency } : {}) });
    return { price: plainPrice(price), ...(was ? { was: plainPrice(was) } : {}), ...(price.role === 'from' ? { from: true } : {}) };
  }
  return {};
}

/** «Gone» words a deal is marked with when it ends, at the very start of the message. */
const SOLD_OUT = /^[\s\W]*(?:agotad[oa]s?|expirad[oa]s?|caducad[oa]s?|finalizad[oa]s?|sin stock|sold out|expired|out of stock|ausverkauft|abgelaufen|vergriffen|已售罄|已过期|已過期|售罄|已结束|已結束)(?![\p{L}])/iu;
const FREE = /(?<![\p{L}])(?:gratis|gratuit[oa]s?|free|kostenlos|umsonst)(?![\p{L}])|免费|免費/iu;

/** A link the QR code may open: not a picture, not another post (t.me), not a hashtag search. */
export function goodLink(href: string): boolean {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (/(^|\.)(t\.me|telegram\.me|telegram\.dog)$/i.test(u.hostname)) return false; // a post: the QR opens it with «the message on Telegram»
  if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(u.pathname)) return false;
  return true;
}

/** The link without tracking parameters (`utm_*`, `fbclid`…): shorter, so a smaller QR code that reads better. */
export function cleanLink(href: string): string {
  try {
    const u = new URL(href);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_[ce]id$|igshid$)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return href;
  }
}

/** Lines that are only hashtags, mentions or links: not a headline nor a detail. */
const onlyTags = (line: string) => !line.replace(/(?:^|\s)[#@][\p{L}\p{N}_]+/gu, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/[\s\p{P}]/gu, '');

/** A line read as a headline: hashtags at its end and leading bullets taken out. */
const headline = (line: string) =>
  tidy(
    line
      .replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, '')
      .replace(/^[\s•·\-–—*>|]+/u, '')
      .replace(/(?<![.:])[.:]$/u, ''),
  );

const words = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Words of two letters or more: what makes a line prose, not a row of numbers or links («1 • 2 • 3 • More»). CJK text counts by characters. */
const wordy = (s: string) => (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(s) ? Math.floor(s.replace(/\s/g, '').length / 2) : s.split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length);

/** The headline without the price at its end («… solo 329€»), which the widgets show on its own. */
function withoutPrice(title: string, price: Price | undefined): string {
  if (!price) return title;
  const at = title.lastIndexOf(price.text);
  if (at < 0 || tidy(title.slice(at + price.text.length)).replace(/[\p{P}\s]/gu, '')) return title;
  const before = title.slice(0, at).replace(/(?:\s+(?:solo|sólo|desde|solo desde|sólo desde|por|a|ahora|only|from|for|now|at|nur|ab|für|jetzt))+\s*[:\-–]?\s*$/iu, '');
  const t = tidy(before.replace(/[\s:\-–—,]+$/u, ''));
  return t.length >= 4 ? t : title;
}

/** What a message is about: see the module's comment. `buttons` are the links of its buttons, after its own. */
export function gistOf(rich: Rich, buttons: readonly string[] = []): Gist {
  const lines = rich.plain.split('\n').map(tidy).filter(Boolean);
  const soldOut = SOLD_OUT.test(rich.plain);
  // The headline: the first bold run that starts a line and says something; else the first line that does.
  const boldTitle = rich.bolds.find((b) => b.lineStart && words(b.text) >= 2 && b.text.length >= 8 && !SOLD_OUT.test(b.text));
  let title = boldTitle ? headline(boldTitle.text) : '';
  let titleLine = boldTitle ? lines.findIndex((l) => l.includes(boldTitle.text)) : -1;
  if (!title) {
    titleLine = lines.findIndex((l) => !onlyTags(l) && !SOLD_OUT.test(l) && words(headline(l)) >= 1);
    title = titleLine >= 0 ? headline(lines[titleLine]!) : '';
  }
  // Free in the headline, which names no price of its own: free, whatever the lines under it say it is worth («Vale 3€»).
  const titleFree = FREE.test(title) && !amounts(title, rich.strikes).some((a) => a.role !== 'was' && a.role !== 'save');
  const { price, was, from } = titleFree ? {} : pricesOf(title, rich.plain, rich.strikes);
  const free = titleFree || (!price && FREE.test(lines[0] ?? ''));
  // The line under it: the rest of the headline's line when the headline is its bold start («Buttons. Bots can now…»),
  // else the next line with a few words that isn't links or tags only.
  const prose = (l: string) => !onlyTags(l) && wordy(l) >= 3 && !/^https?:\/\//.test(l) && !SOLD_OUT.test(l);
  const line = titleLine >= 0 ? lines[titleLine]! : '';
  const after = boldTitle && line.startsWith(boldTitle.text) ? tidy(line.slice(boldTitle.text.length)) : '';
  const detail = after && prose(after) ? after : lines.slice(titleLine + 1).find(prose);
  const link = [...rich.links.map((l) => l.href), ...buttons].find(goodLink);
  const shown = withoutPrice(title, price);
  return {
    title: shown.length > 200 ? `${shown.slice(0, 199).trimEnd()}…` : shown,
    ...(detail ? { detail: detail.length > 240 ? `${detail.slice(0, 239).trimEnd()}…` : detail } : {}),
    ...(price ? { price } : {}),
    ...(was ? { was } : {}),
    ...(from ? { from } : {}),
    ...(free ? { free } : {}),
    ...(soldOut ? { soldOut } : {}),
    ...(link ? { link: cleanLink(link) } : {}),
  };
}

/** How much cheaper than before, in whole percent, when both prices are known. */
export const discountOf = (g: Pick<Gist, 'price' | 'was'>): number | undefined =>
  g.price && g.was && g.was.value > g.price.value && g.was.value > 0 ? Math.round(((g.was.value - g.price.value) / g.was.value) * 100) : undefined;
