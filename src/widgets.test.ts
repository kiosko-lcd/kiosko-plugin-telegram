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
import { parseChannelPage } from './channel.ts';
import { demoData } from './demo.ts';
import { current, cycleIndex, latest, latestOptions, layoutOf, redrawEvery } from './latest.ts';
import { defaultsOf } from '@kiosko/sdk';
import { ordered } from './pick.ts';
import { list, planOf } from './list.ts';
import { BOT_AT, botChats, chollometro, dataOf, paintEverything, plain, src } from './paint-cases.ts';
import { decodePicture } from './qr-decode.ts';
import { MIN, NOW, PAGES, loadPicture, photoPng } from './test-helpers.ts';

test('every widget paints at 10 sizes × 5 languages, in every state: no throwing, nothing outside its box, no text under 11 px', () => {
  assert.deepEqual(paintEverything(), []);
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

test('going through the newest few: one per step on the wall clock’s beat, a whole step each; a fresh watched one stays; a tap goes on from the one shown', async () => {
  const d = chollometro();
  const step = 60_000;
  const o = { ...defaultsOf(latestOptions), cycle: 3, cycleMs: step };
  const t0 = Math.ceil(NOW / (3 * step)) * 3 * step; // a beat where the first one's turn begins
  const list = ordered(d, o, t0);
  assert.ok(list.length > 3);
  const shown = (now: number, opts = o) => current(ordered(d, opts, now), undefined, opts, now)!.m.key;
  assert.deepEqual([0, 1, 2, 3].map((k) => shown(t0 + k * step)), [list[0]!.key, list[1]!.key, list[2]!.key, list[0]!.key]);
  assert.equal(shown(t0 + step - 1), list[0]!.key, 'the same all through its step');
  assert.equal(shown(t0 + step), list[1]!.key);
  // 1, the default: always the newest.
  const one = { ...o, cycle: 1 };
  assert.deepEqual([0, 1, 2].map((k) => shown(t0 + k * step, one)), [list[0]!.key, list[0]!.key, list[0]!.key]);
  // Fewer messages than it would go through: round those.
  assert.equal(cycleIndex(list.slice(0, 2), o, t0 + 2 * step), 0);
  // A tile shared with another widget, turns of 30 s: a step of 1 min brings the next one each time its turn comes back.
  const turns = [0, 2, 4, 6].map((k) => shown(t0 + k * 30_000 + 1_000));
  assert.deepEqual(turns, [list[0]!.key, list[1]!.key, list[2]!.key, list[0]!.key]);
  // A tap goes on from the one shown; after the last, back to the clock's turn.
  assert.deepEqual(await tapWidget(latest, { fx: 0.5, fy: 0.5 }, { sources: src(d), now: t0 + step, options: o }), { view: { key: list[2]!.key } });
  // What it paints is the one shown, with its picture's place (and its counter on a touch screen).
  const painted = renderWidget(latest, { sources: src(d), now: t0 + step, options: o, touch: true, size: { w: 800, h: 300 } }).texts;
  assert.ok(painted.includes(`2/${list.length}`), painted.join(' | '));
  // The demo's watched deal, fresh: it stays, whatever the clock.
  const demo = demoData(NOW);
  const watched = ordered(demo, o, NOW)[0]!;
  assert.ok(watched.watched);
  assert.deepEqual([0, 1, 2].map((k) => current(ordered(demo, o, NOW), undefined, o, NOW + k * step)!.m.key), [watched.key, watched.key, watched.key]);
});

test('it repaints each minute, and on every change when it goes through several', () => {
  assert.equal(redrawEvery({ cycle: 1, cycleMs: 15_000 }), 60_000);
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 15_000 }), 15_000);
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 60_000 }), 60_000);
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 45_000 }), 15_000);
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 120_000 }), 60_000);
  // A step that shares no round beat with the minute: its own step, never every second.
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 61_000 }), 61_000);
  assert.equal(redrawEvery({ cycle: 5, cycleMs: 7_000 }), 7_000);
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

test('the list on a bar: two columns, the newest down the first, and a tap opens the one touched', async () => {
  const box = { x: 0, y: 0, w: 1880, h: 390 };
  const plan = planOf(box, 6, { rows: 0, layout: 'auto' } as never);
  assert.deepEqual(plan.rows.map((r) => r.x > box.w / 2), [false, false, false, true, true, true]);
  const five = planOf(box, 9, { rows: 5, layout: 'auto' } as never);
  assert.deepEqual([five.shown, five.hidden, !!five.more], [5, 4, true]);
  const keys = demoData(NOW).messages.map((m) => m.key);
  for (const [fx, i] of [[0.2, 0], [0.8, 3]] as const) assert.deepEqual(await tapWidget(list, { fx, fy: 0.1 }, { size: { w: box.w, h: box.h } }), { view: { key: keys[i] } });
  // In a column the headlines go on to a second line instead of being cut.
  assert.ok(!renderWidget(list, { size: { w: 430, h: 1200 } }).texts.some((t) => t.startsWith('ASUS') && t.endsWith('…')));
});
