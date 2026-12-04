/**
 * A message's text as the rest of the plugin reads it, from Telegram's web
 * preview (HTML) or from the Bot API (text and entities): plain text without
 * emoji (the panel's fonts have none), its bold runs (where the headline
 * usually is), its struck-through runs (an old price) and its links.
 */

export interface Rich {
  /** Plain text, lines kept, emoji taken out. */
  plain: string;
  /** Bold runs, emoji taken out, and whether each starts its line (only emoji or spaces before it). */
  bolds: { text: string; lineStart: boolean }[];
  /** Struck-through runs. */
  strikes: string[];
  /** Links in order: where they go, and what they say. */
  links: { href: string; text: string }[];
}

/**
 * Pictographs, flags, keycaps, skin tones, variation selectors and joiners:
 * whatever an emoji is made of. A keycap's digit stays (`1️⃣` → `1`).
 */
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu;

/** The text without emoji; the spaces they leave are tidied by `tidy`. */
export const stripEmoji = (s: string): string => s.replace(EMOJI, '');

/** One line's spaces collapsed and trimmed. */
export const tidy = (s: string): string => s.replace(/[ \t   ]+/g, ' ').trim();

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', euro: '€', pound: '£', yen: '¥', copy: '©', reg: '®', hellip: '…', ndash: '–', mdash: '—', middot: '·' };

/** HTML entities decoded: the named ones Telegram writes, and every numeric one. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : undefined;
};

/** Whether the text before `at` on its line is only spaces (emoji are already out). */
const startsLine = (plain: string, at: number): boolean => {
  const before = plain.slice(plain.lastIndexOf('\n', at - 1) + 1, at);
  return !before.trim();
};

/**
 * The HTML inside a post's `tgme_widget_message_text` as `Rich`. Tags it
 * reads: `<br>`, `<b>`/`<strong>`, `<s>`/`<del>`/`<strike>`, `<a href>`,
 * and the emoji Telegram writes as `<i class="emoji">…</i>` or
 * `<tg-emoji>`, left out whole. Any other tag is dropped, its text kept.
 */
export function richFromHtml(html: string): Rich {
  let plain = '';
  const bolds: Rich['bolds'] = [];
  const strikes: string[] = [];
  const links: Rich['links'] = [];
  let skip = 0; // inside an emoji: its depth of <i>/<tg-emoji>
  let bold: { start: number } | null = null;
  let boldDepth = 0;
  let strike: { start: number } | null = null;
  let strikeDepth = 0;
  const open: { href: string; start: number }[] = [];
  const re = /<(\/?)([a-z][a-z0-9-]*)([^>]*)>|([^<]+)/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[4] !== undefined) {
      if (!skip) plain += stripEmoji(decodeEntities(m[4]).replace(/[\r\n]+/g, ' '));
      continue;
    }
    const closing = m[1] === '/';
    const tag = m[2]!.toLowerCase();
    const rest = m[3] ?? '';
    if (skip) {
      if (tag === 'i' || tag === 'tg-emoji') skip += closing ? -1 : 1;
      continue;
    }
    if (!closing && ((tag === 'i' && /class\s*=\s*["'][^"']*\bemoji\b/i.test(rest)) || tag === 'tg-emoji')) {
      if (!/\/\s*$/.test(rest)) skip = 1;
      continue;
    }
    if (tag === 'img') continue; // emoji pictures
    if (tag === 'br') {
      plain += '\n';
      continue;
    }
    if (tag === 'b' || tag === 'strong') {
      if (!closing) {
        if (!boldDepth++) bold = { start: plain.length };
      } else if (boldDepth > 0 && !--boldDepth && bold) {
        const text = tidy(plain.slice(bold.start));
        if (text) bolds.push({ text, lineStart: startsLine(plain, bold.start) });
        bold = null;
      }
      continue;
    }
    if (tag === 's' || tag === 'del' || tag === 'strike') {
      if (!closing) {
        if (!strikeDepth++) strike = { start: plain.length };
      } else if (strikeDepth > 0 && !--strikeDepth && strike) {
        const text = tidy(plain.slice(strike.start));
        if (text) strikes.push(text);
        strike = null;
      }
      continue;
    }
    if (tag === 'a') {
      if (!closing) open.push({ href: attr(rest, 'href') ?? '', start: plain.length });
      else {
        const a = open.pop();
        if (a) links.push({ href: a.href, text: tidy(plain.slice(a.start)) });
      }
      continue;
    }
    if ((tag === 'div' || tag === 'p' || tag === 'blockquote') && closing) plain += '\n';
  }
  return { plain: tidyLines(plain), bolds, strikes, links };
}

/** Each line tidied, runs of blank lines made one. */
export function tidyLines(s: string): string {
  return s
    .split('\n')
    .map(tidy)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A Bot API entity (`MessageEntity`): offsets and lengths in UTF-16 code units, as JavaScript counts. */
export interface Entity {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

/**
 * A Bot API message's `text` (or `caption`) and its entities as `Rich`:
 * `bold`, `strikethrough`, `url` and `text_link` are read; the rest is plain
 * text. Emoji are taken out after the entities are cut, since their offsets
 * count them.
 */
export function richFromEntities(text: string, entities: readonly Entity[] | undefined): Rich {
  const bolds: Rich['bolds'] = [];
  const strikes: string[] = [];
  const links: Rich['links'] = [];
  for (const e of entities ?? []) {
    if (typeof e?.offset !== 'number' || typeof e.length !== 'number' || e.offset < 0 || e.length <= 0) continue;
    const raw = text.slice(e.offset, e.offset + e.length);
    const clean = tidy(stripEmoji(raw));
    if (e.type === 'bold') {
      if (!clean) continue;
      const lineBefore = text.slice(text.lastIndexOf('\n', e.offset - 1) + 1, e.offset);
      bolds.push({ text: clean, lineStart: !tidy(stripEmoji(lineBefore)) });
    } else if (e.type === 'strikethrough') {
      if (clean) strikes.push(clean);
    } else if (e.type === 'url') {
      links.push({ href: /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`, text: clean });
    } else if (e.type === 'text_link' && typeof e.url === 'string') {
      links.push({ href: e.url, text: clean });
    }
  }
  return { plain: tidyLines(stripEmoji(text)), bolds, strikes, links };
}

/** Lowercase, without accents, spaces collapsed: how keywords and texts are compared. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}
