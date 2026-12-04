/**
 * The states every widget is painted in by the tests (the demo,
 * Chollometro's recorded page, the bot's example chats, a message shown by
 * a tap, nothing set up, a problem, nothing that passes), and the check
 * that paints them all at ten sizes × five languages. For the tests only
 * (never in the bundle).
 */
import { keptFromMessage, messageOf } from './bot.ts';
import { parseChannelPage } from './channel.ts';
import { demoData } from './demo.ts';
import { MIN_PX } from './draw.ts';
import { latest } from './latest.ts';
import { list } from './list.ts';
import { SOURCE } from './source.ts';
import { LOCALES, MIN, NOW, PAGES, SIZES, paint, updates } from './test-helpers.ts';
import type { Kept, Message, TelegramData } from './types.ts';

export const plain = ({ text: _t, fileId: _f, ...m }: Kept): Message => m;
export const dataOf = (messages: Message[], more: Partial<TelegramData> = {}): TelegramData => ({ messages: [...messages].sort((a, b) => b.at - a.at), chats: [], problems: [], configured: true, at: NOW, ...more });
export const chollometro = () => dataOf(parseChannelPage(PAGES.chollometro!, 'chollometro')!.messages.map(plain));
export const botChats = () => {
  const byKey = new Map<string, Message>();
  for (const u of updates()) {
    const got = messageOf(u)!;
    const k = keptFromMessage(got.m, got.edited)!;
    byKey.set(k.key, plain(k));
  }
  return dataOf([...byKey.values()]);
};
export const src = (d: TelegramData) => ({ [SOURCE]: d });
export const BOT_AT = Math.max(...botChats().messages.map((m) => m.at)) + 10 * MIN;

/** Every state each widget is painted in. */
export function states(locale: string): [string, Record<string, unknown>, Record<string, unknown>, unknown?][] {
  const demo = src(demoData(NOW, locale));
  return [
    ['demo', demo, {}],
    ['chollometro', src(chollometro()), {}],
    ['chollometro, sold out shown', src(chollometro()), { hideSoldOut: false }, { key: 'chollometro/90341' }],
    ['bot chats', src(botChats()), { hideSoldOut: false }],
    ['a tap’s message', demo, {}, { key: `${demoData(NOW, locale).messages[3]!.key}` }],
    ['the free one', demo, {}, { key: `${demoData(NOW, locale).messages[4]!.key}` }],
    ['not set up', src(dataOf([], { configured: false })), {}],
    ['a problem', src(dataOf([], { problems: [{ what: 'kiosko_no_such_channel_8812', code: 'not-public', message: '' }] })), {}],
    ['nothing passes', src(chollometro()), { chats: ['nobody'] }],
    ['nothing watched', demo, { onlyWatched: true, chats: ['!*'] }],
    ['no data yet', {}, {}],
  ];
}

/**
 * Paints both widgets in every state, size and language, with and without
 * taps; what went wrong in each case (it threw, painted outside its box,
 * painted no text or text under 11 px), so a run shows every case at once.
 */
export function paintEverything(): string[] {
  const wrong: string[] = [];
  for (const w of [latest, list])
    for (const locale of LOCALES)
      for (const [name, sources, options, view] of states(locale))
        for (const size of SIZES)
          for (const touch of [false, true]) {
            const r = paint(w, sources, { size, locale, options, view, touch, now: name === 'bot chats' ? BOT_AT : NOW, data: { photos: {} } });
            const where = `${w.id} ${name} ${size.w}x${size.h} ${locale}${touch ? ' touch' : ''}`;
            const small = r.texts.filter((x) => x.size < MIN_PX);
            if (r.error) wrong.push(`${where}: threw ${r.error.split('\n')[0]}`);
            if (r.outside) wrong.push(`${where}: ${r.outside} px outside: ${r.texts.map((x) => `${x.text}@${x.size}`).join(' | ')}`);
            if (!r.texts.length) wrong.push(`${where}: no text`);
            if (small.length) wrong.push(`${where}: under ${MIN_PX} px: ${small.map((x) => `${x.text}@${x.size}`).join(' | ')}`);
          }
  return wrong;
}
