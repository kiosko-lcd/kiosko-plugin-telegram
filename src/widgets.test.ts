/**
 * The widgets: painted at ten sizes × five languages in every state (the
 * demo, Chollometro's recorded page, the bot's example chats, a message
 * shown by a tap, nothing set up, a problem, nothing that passes), without
 * throwing, without painting outside their box and without text under
 * 11 px; the QR code painted reads back as the link (decoded from the
 * picture, as a phone would); what they say; the picture painted; taps;
 * and the hooks that decide when a tile shows.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, tapWidget, widgetState } from '@kiosko/sdk/testing';
import { keptFromMessage, messageOf } from './bot.ts';
import { parseChannelPage } from './channel.ts';
import { MIN_PX } from './draw.ts';
import { latest, layoutOf } from './latest.ts';
import { list } from './list.ts';
import { decodePicture } from './qr-decode.ts';
import { SOURCE } from './source.ts';
import { LOCALES, MIN, NOW, PAGES, SIZES, assertPaintsWell, loadPicture, paint, photoPng, updates } from './test-helpers.ts';
import type { Kept, Message, TelegramData } from './types.ts';
import { demoData } from './demo.ts';

const plain = ({ text: _t, fileId: _f, ...m }: Kept): Message => m;
const dataOf = (messages: Message[], more: Partial<TelegramData> = {}): TelegramData => ({ messages: [...messages].sort((a, b) => b.at - a.at), chats: [], problems: [], configured: true, at: NOW, ...more });
const chollometro = () => dataOf(parseChannelPage(PAGES.chollometro!, 'chollometro')!.messages.map(plain));
const botChats = () => {
  const byKey = new Map<string, Message>();
  for (const u of updates()) {
    const got = messageOf(u)!;
    const k = keptFromMessage(got.m, got.edited)!;
    byKey.set(k.key, plain(k));
  }
  return dataOf([...byKey.values()]);
};
const src = (d: TelegramData) => ({ [SOURCE]: d });
const BOT_AT = Math.max(...botChats().messages.map((m) => m.at)) + 10 * MIN;

/** Every state each widget is painted in. */
function states(locale: string): [string, Record<string, unknown>, Record<string, unknown>, unknown?][] {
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

test('every widget paints at 10 sizes × 5 languages, in every state: no throwing, nothing outside its box, no text under 11 px', () => {
  for (const w of [latest, list])
    for (const locale of LOCALES)
      for (const [name, sources, options, view] of states(locale))
        for (const size of SIZES)
          for (const touch of [false, true]) {
            const r = paint(w, sources, { size, locale, options, view, touch, now: name === 'bot chats' ? BOT_AT : NOW, data: { photos: {} } });
            assertPaintsWell(r, `${w.id} ${name} ${size.w}x${size.h} ${locale}${touch ? ' touch' : ''}`, MIN_PX);
          }
});

const decode = async (r: ReturnType<typeof renderWidget>) => decodePicture(r.png());

test('the QR code painted scans as the deal’s link, or the post on Telegram; none where there is no room or it is off', async () => {
  for (const size of [{ w: 480, h: 240 }, { w: 800, h: 300 }, { w: 320, h: 480 }, { w: 480, h: 480 }, { w: 1280, h: 200 }])
    assert.equal(await decode(renderWidget(latest, { size })), 'https://example.com/d/4809', `${size.w}x${size.h}`);
  assert.equal(await decode(renderWidget(latest, { options: { qrLink: 'telegram' } })), 'https://t.me/dealhunters/4809');
  assert.equal(await decode(renderWidget(latest, { sources: src(chollometro()), now: NOW })), 'https://chollo.to/h2yxg');
  // A message with no link of its own opens its post.
  const news = dataOf(parseChannelPage(PAGES.telegram!, 'telegram')!.messages.map(plain));
  assert.equal(await decode(renderWidget(latest, { sources: src(news), now: news.messages[1]!.at + MIN, options: { chats: ['telegram'] }, view: { key: 'telegram/459' } })), 'https://t.me/telegram/459');
  for (const r of [renderWidget(latest, { options: { showQr: false } }), renderWidget(latest, { size: { w: 240, h: 70 } }), renderWidget(latest, { size: { w: 200, h: 80 } })]) assert.equal(await decode(r), null);
  // The list shows a tapped message big, with its code.
  assert.equal(await decode(renderWidget(list, { view: { key: 'dealhunters/4812' } })), 'https://example.com/d/4812');
});

test('what the big one says: headline, price in the accent colour, the one before, how much less, where and when; in each language', () => {
  const en = renderWidget(latest, { size: { w: 800, h: 300 } }).texts.join(' ');
  for (const s of ['ASUS Vivobook 16 laptop', '$549', '$799', '-31%', '16" WUXGA screen', 'Deal Hunters · 18 min ago']) assert.ok(en.includes(s), `${s} in: ${en}`);
  const es = renderWidget(latest, { size: { w: 800, h: 300 }, locale: 'es' }).texts.join(' ');
  for (const s of ['Portátil ASUS', '549\u00a0€', '799\u00a0€', '-31\u00a0%', 'Cazachollos']) assert.ok(es.includes(s), `${s} in: ${es}`);
  const lego = (locale: string) => renderWidget(latest, { locale, view: { key: demoData(NOW, locale).messages[3]!.key } }).texts;
  assert.ok(lego('en').includes('from $9.99'));
  assert.ok(lego('zh-Hans').includes('¥79起'));
  assert.ok(renderWidget(latest, { view: { key: 'dealhunters/4800' } }).texts.includes('Free'));
  // A real deal; one gone, when shown.
  const real = renderWidget(latest, { sources: src(chollometro()), now: NOW, locale: 'es', size: { w: 800, h: 300 } }).texts;
  for (const s of ['Portátil gaming ASUS A16', '899\u00a0€', '1449\u00a0€', '-38\u00a0%', 'Chollometro · hace 10 min']) assert.ok(real.includes(s), `${s} in: ${real.join(' | ')}`);
  const gone = renderWidget(latest, { sources: src(chollometro()), now: NOW, locale: 'es', options: { hideSoldOut: false }, view: { key: 'chollometro/90341' } }).texts;
  assert.ok(gone.includes('Agotado'));
  // A group's message: who wrote it; a poll: what it is.
  const bot = renderWidget(list, { sources: src(botChats()), now: BOT_AT, options: { hideSoldOut: false }, size: { w: 480, h: 300 } }).texts.join(' | ');
  for (const s of ['Poll', 'Familia · Ana', 'Ofertas de casa', 'Robot aspirador Roborock Q7']) assert.ok(bot.includes(s), `${s} in: ${bot}`);
  // On a screen that takes taps, which one of how many.
  assert.ok(renderWidget(latest, { touch: true }).texts.includes('1/6'));
  assert.ok(!renderWidget(latest).texts.includes('1/6'));
});

test('the list: newest first, with the price and how long ago on each row', () => {
  const r = renderWidget(list, { size: { w: 480, h: 300 } });
  const said = r.texts.join(' | ');
  assert.ok(r.texts[0]!.startsWith('Sony WH-1000XM5'), said);
  for (const s of ['$248', '$549', 'from $9.99', 'Free', '4 min ago']) assert.ok(said.includes(s), `${s} in: ${said}`);
  const one = renderWidget(list, { size: { w: 480, h: 120 }, options: { layout: 'one-line' } }).texts.join(' | ');
  assert.ok(one.includes('$248') && one.includes('4 min'), one);
  assert.equal(r.outside, 0);
});

test('a channel’s picture, decoded in fetch, painted in its place', async () => {
  const d = chollometro();
  const m = d.messages[0]!;
  const img = await loadPicture(photoPng());
  const size = { w: 480, h: 240 };
  const r = renderWidget(latest, { size, sources: src(d), now: NOW, data: { photos: { [m.photo!.key]: img } } });
  const p = layoutOf({ x: r.box.x, y: r.box.y, w: size.w, h: size.h }, { chats: [], onlyWatched: false, hideSoldOut: true, showPhoto: true, showQr: true, qrLink: 'message' }, m).photo!;
  const [red, green, blue] = r.canvas.getContext('2d').getImageData(Math.round(p.x + p.w / 2), Math.round(p.y + p.h / 2), 1, 1).data;
  assert.deepEqual([red, green, blue], [0xf5, 0xc5, 0x18]);
  // Without it (not downloaded yet), the words take the room.
  assert.equal(renderWidget(latest, { size, sources: src(d), now: NOW, data: { photos: {} } }).error, undefined);
});

test('taps: the big one shows the next, and after the last the newest again; the list opens a row and closes it', async () => {
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }), { view: { key: 'dealhunters/4812' } });
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }, { view: { key: 'dealhunters/4812' } }), { view: { key: 'dealhunters/4806' } });
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }, { view: { key: 'dealhunters/4797' } }), { view: null });
  const one = dataOf([demoData(NOW).messages[0]!]);
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }, { sources: src(one), now: NOW }), { pass: true });
  // The order is the read's: a watched one fresh when read stays first until the next read, so a tap goes on from what was seen.
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }, { sources: src(demoData(NOW)), now: NOW + 13 * MIN }), { view: { key: 'dealhunters/4812' } });
  const row = await tapWidget(list, { fx: 0.5, fy: 0.02 });
  assert.deepEqual(row, { view: { key: 'dealhunters/4812' } });
  assert.deepEqual(await tapWidget(list, { fx: 0.5, fy: 0.5 }, { view: row!.view }), { view: null });
});

test('when a tile shows: a fresh watched one is urgent; nothing to show passes the turn', () => {
  assert.equal(widgetState(latest, 'urgent'), true);
  const old = demoData(NOW).messages.map((m) => ({ ...m, at: m.at - 2 * 60 * MIN }));
  assert.equal(widgetState(latest, 'urgent', { sources: src(dataOf(old)), now: NOW }), false);
  assert.equal(widgetState(latest, 'empty'), false);
  assert.equal(widgetState(latest, 'empty', { sources: src(dataOf(old.map(({ watched: _w, ...m }) => m))), now: NOW, options: { onlyWatched: true } }), true);
  assert.equal(widgetState(list, 'empty', { sources: src(dataOf([])), now: NOW }), true);
  assert.equal(widgetState(list, 'empty', { sources: src(chollometro()), now: NOW, options: { chats: ['chollometro'] } }), false);
});
