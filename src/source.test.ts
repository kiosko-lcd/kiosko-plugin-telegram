/**
 * The source: channels read from the recorded preview pages and the bot
 * from the documentation's examples, through fake clients that count the
 * requests. How often Telegram is asked (never more than every five
 * minutes a channel, every minute the bot; less after failures; not before
 * the time a 429 names), what is kept and where, the keywords, the watched
 * ones and their alerts, the problems said once, and the token: nowhere.
 */
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { sourceAlerts } from '@kiosko/sdk/testing';
import { botApi } from './bot.ts';
import { parseChannelPage } from './channel.ts';
import { loadPhoto, photoBytes } from './photos.ts';
import { alertsOf, messages, readMessages, type MessagesOptions } from './source.ts';
import { backoff, CHANNEL_EVERY_MS, forgetStore, photoFile } from './store.ts';
import { BOT_NOW, HOUR, MIN, NOW, PAGES, TOKEN, cacheDir, fakeBotFetch, fakeHttp, fixtureJson, forgetAll, photoPng, tooMany, updates } from './test-helpers.ts';

let dir: string;
let done: () => void;
beforeEach(() => {
  forgetAll();
  ({ dir, done } = cacheDir());
});
afterEach(() => done());

const opts = (o: Partial<MessagesOptions> = {}): MessagesOptions => ({ channels: [], botToken: '', botChats: [], keywords: [], watchWords: [], maxAgeMs: 2 * 24 * HOUR, ...o });
/** Files have POSIX modes everywhere but on Windows, where `mode` only says read-only or not. */
const POSIX_MODES = process.platform !== 'win32';
const allFiles = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? allFiles(join(d, e.name)) : [join(d, e.name)]));

test('a channel: its posts newest first, plain data for the widgets, the channel for the editor’s lists', async () => {
  const http = fakeHttp();
  const d = await readMessages(opts({ channels: ['https://t.me/chollometro'] }), { cacheDir: dir, now: NOW, http });
  assert.deepEqual(http.calls, ['https://t.me/s/chollometro']);
  assert.equal(d.messages.length, 12);
  assert.equal(d.messages[0]!.key, 'chollometro/90351');
  assert.ok(d.messages.every((m, i) => i === 0 || d.messages[i - 1]!.at >= m.at));
  assert.ok(d.messages.every((m) => !('text' in m) && !('fileId' in m) && !m.watched));
  assert.deepEqual(d.chats, [{ value: 'chollometro', label: 'Chollometro', via: 'channel' }]);
  assert.deepEqual([d.problems, d.configured, d.at], [[], true, NOW]);
  // Kept in the cache folder, readable by the user alone (where files have POSIX modes: not on Windows).
  const file = join(dir, 'channels', 'chollometro.json');
  if (POSIX_MODES) assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('politeness: a channel asked at most every five minutes, whatever the interval; once for every profile; again after a restart only when due', async () => {
  const http = fakeHttp();
  const read = (now: number, channels = ['chollometro']) => readMessages(opts({ channels }), { cacheDir: dir, now, http });
  await read(NOW);
  await read(NOW + MIN);
  await read(NOW + 4 * MIN);
  assert.equal(http.calls.length, 1);
  await read(NOW + CHANNEL_EVERY_MS);
  assert.equal(http.calls.length, 2);
  // Two profiles at once, the same channel written two ways: one request.
  await Promise.all([read(NOW + 10 * MIN, ['chollometro']), read(NOW + 10 * MIN, ['@Chollometro', 't.me/chollometro'])]);
  assert.equal(http.calls.length, 3);
  // Kiosko restarted: what was read is on disk, and isn't asked for again before it is due.
  forgetStore();
  const d = await read(NOW + 11 * MIN);
  assert.equal(http.calls.length, 3);
  assert.equal(d.messages.length, 12);
});

test('a 429: the posts already read stay, and t.me is not asked again before the time it named; failures back off', async () => {
  const retryAt = NOW + 5 * MIN + 30 * MIN;
  let fail: Error | null = null;
  const http = fakeHttp({ chollometro: () => fail ?? PAGES.chollometro! });
  const read = (now: number) => readMessages(opts({ channels: ['chollometro'] }), { cacheDir: dir, now, http });
  await read(NOW);
  fail = tooMany('https://t.me/s/chollometro', retryAt);
  const d = await read(NOW + 5 * MIN);
  assert.equal(d.messages.length, 12);
  assert.deepEqual(d.problems.map((p) => [p.code, p.retryAt]), [['rate-limited', retryAt]]);
  await read(NOW + 20 * MIN);
  await read(NOW + 34 * MIN);
  assert.equal(http.calls.length, 2);
  // Unreachable now: each failure doubles the wait.
  fail = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  await read(retryAt);
  await read(retryAt + 9 * MIN);
  assert.equal(http.calls.length, 3, 'two failures: ten minutes');
  await read(retryAt + 10 * MIN);
  await read(retryAt + 29 * MIN);
  assert.equal(http.calls.length, 4, 'three failures: twenty minutes');
  assert.equal(backoff(CHANNEL_EVERY_MS, 3), 20 * MIN);
  assert.equal(backoff(CHANNEL_EVERY_MS, 12), HOUR, 'never more than an hour');
  fail = null;
  const back = await read(retryAt + 30 * MIN);
  assert.equal(http.calls.length, 5);
  assert.deepEqual(back.problems, []);
});

test('what isn’t a public channel is said once in the log, with what was meant; invite links and nonsense are never asked for', async () => {
  const http = fakeHttp();
  const log: string[] = [];
  const o = opts({ channels: ['kiosko_no_such_channel_8812, https://t.me/+AbCdEf123', 'no válido'] });
  const d = await readMessages(o, { cacheDir: dir, now: NOW, http, log: (m) => log.push(m) });
  assert.deepEqual(http.calls, ['https://t.me/s/kiosko_no_such_channel_8812']);
  assert.deepEqual(d.problems.map((p) => [p.what, p.code]), [['https://t.me/+AbCdEf123', 'invite-link'], ['no', 'bad-name'], ['válido', 'bad-name'], ['kiosko_no_such_channel_8812', 'not-public']]);
  assert.equal(d.messages.length, 0);
  await readMessages(o, { cacheDir: dir, now: NOW + 6 * MIN, http, log: (m) => log.push(m) });
  assert.equal(log.length, 4, 'each problem once');
  assert.match(log.at(-1)!, /kiosko_no_such_channel_8812 has no public web preview/);
  // Nothing set up: the widgets say how to start.
  assert.equal((await readMessages(opts(), { cacheDir: dir, now: NOW, http })).configured, false);
});

test('keywords keep the messages; watched words mark them; «hide older than» cuts', async () => {
  const http = fakeHttp();
  const read = (o: Partial<MessagesOptions>) => readMessages(opts({ channels: ['chollometro'], ...o }), { cacheDir: dir, now: NOW, http });
  const kw = await read({ keywords: ['zapatillas, botas', '-skechers'] });
  assert.deepEqual(kw.messages.map((m) => m.key), ['chollometro/90340']);
  const w = await read({ watchWords: ['asus, casco'] });
  assert.deepEqual(w.messages.filter((m) => m.watched).map((m) => m.key), ['chollometro/90351', 'chollometro/90346']);
  const recent = await read({ maxAgeMs: HOUR });
  const all = parseChannelPage(PAGES.chollometro!, 'chollometro')!.messages;
  assert.equal(recent.messages.length, all.filter((m) => NOW - m.at <= HOUR).length);
  assert.ok(recent.messages.length > 0 && recent.messages.length < 12);
  assert.equal((await read({ maxAgeMs: 0 })).messages.length, 12);
  assert.equal(http.calls.length, 1, 'options change what is shown, not how often t.me is asked');
});

test('alerts: a watched message of the last hour, not sold out, at most five, with its price and where it comes from', async () => {
  const http = fakeHttp();
  const data = await readMessages(opts({ channels: ['chollometro'], watchWords: ['asus', 'psn'] }), { cacheDir: dir, now: NOW, http });
  const alerts = sourceAlerts(messages, { data, now: NOW });
  assert.equal(alerts.length, 1, 'the PSN card is sold out');
  const a = alerts[0]!;
  assert.deepEqual([a.id, a.title, a.text, a.source, a.level, a.sound, a.icon], ['chollometro/90351', 'Portátil gaming ASUS A16', { en: '€899 (€1,449) · -38%', es: '899\u00a0€ (1449\u00a0€) · -38\u00a0%', de: '899\u00a0€ (1.449\u00a0€) · -38\u00a0%', 'zh-Hans': '€899 (€1,449) · -38%', 'zh-Hant': '€899 (€1,449) · -38%' }, 'Chollometro', 'info', 'chime', 'bell-ring']);
  assert.match(typeof a.detail === 'string' ? a.detail : '', /^Pantalla 16"/);
  assert.deepEqual(alertsOf(data, NOW + 2 * HOUR), []);
  // Watching every one: five at most.
  const many = await readMessages(opts({ channels: ['chollometro'], watchWords: ['€'] }), { cacheDir: dir, now: NOW, http });
  assert.ok(alertsOf({ ...many, messages: many.messages.map((m) => ({ ...m, watched: true, at: NOW - MIN })) }, NOW).length === 5);
  // The demo's watched laptop, for the gallery.
  assert.equal(sourceAlerts(messages).length, 1);
});

test('the bot: its chats’ messages, an edit replacing its message, updates confirmed, its pictures fetched by the source; the token nowhere', async () => {
  const bot = fakeBotFetch({ updates: updates(), file: photoPng() });
  const log: string[] = [];
  const env = (now: number) => ({ cacheDir: dir, now, http: fakeHttp(), bot: (tk: string) => botApi(tk, { fetch: bot.fetch }), log: (m: string) => log.push(m) });
  const d = await readMessages(opts({ botToken: ` ${TOKEN} ` }), env(BOT_NOW));
  assert.deepEqual(d.messages.map((m) => [m.chat, m.title || m.media]), [
    ['Familia', 'poll'],
    ['Luis', 'Hola, ¿me avisas del portátil?'],
    ['Ofertas de casa', 'Robot aspirador Roborock Q7'],
    ['Familia', '¿Cenamos a las 9? Traigo pan'],
  ]);
  const deal = d.messages.find((m) => m.chat === 'Ofertas de casa')!;
  assert.deepEqual([deal.soldOut, deal.edited], [true, true], 'the edit replaced the post');
  assert.equal(d.messages.find((m) => m.chat === 'Familia' && m.title)!.sender, 'Ana');
  assert.deepEqual(d.chats.map((c) => [c.value, c.via]).sort(), [['@ofertasdecasa_ejemplo', 'bot'], ['Familia', 'bot'], ['Luis', 'bot']]);
  // Its picture downloaded into the cache by the source; the widgets get its key only.
  assert.ok(existsSync(photoFile(dir, deal.photo!.key)));
  assert.deepEqual(bot.calls.map((c) => c.method), ['getUpdates', 'getFile', 'file']);
  // Not asked again within the minute; then from where it was left.
  await readMessages(opts({ botToken: TOKEN }), env(BOT_NOW + 30_000));
  assert.equal(bot.calls.length, 3);
  bot.push({ update_id: 805390106, message: { message_id: 13, date: BOT_NOW / 1000, chat: { id: 222222222, type: 'private', first_name: 'Luis' }, text: 'Otro' } });
  const later = await readMessages(opts({ botToken: TOKEN }), env(BOT_NOW + MIN));
  assert.equal(later.messages[0]!.title, 'Otro');
  assert.equal(bot.calls[3]!.body.offset, 805390106, 'what was read is confirmed');
  assert.equal(later.messages.length, 5);
  // Only some chats.
  const fam = await readMessages(opts({ botToken: TOKEN, botChats: ['Familia'] }), env(BOT_NOW + MIN));
  assert.deepEqual([...new Set(fam.messages.map((m) => m.chat))], ['Familia']);
  const byName = await readMessages(opts({ botToken: TOKEN, botChats: ['@ofertasdecasa_ejemplo'] }), env(BOT_NOW + MIN));
  assert.deepEqual(byName.messages.map((m) => m.chat), ['Ofertas de casa']);
  // The token: not in the data, the log, the requests' bodies, nor any file the plugin wrote (nor their names).
  for (const text of [JSON.stringify([d, later, fam]), log.join('\n'), JSON.stringify(bot.calls.map((c) => c.body)), ...allFiles(dir).map((f) => f + (f.endsWith('.json') ? readFileSync(f, 'utf8') : ''))]) {
    assert.ok(!text.includes(TOKEN) && !text.includes(TOKEN.split(':')[1]!), 'no token');
  }
  if (POSIX_MODES) for (const f of allFiles(dir)) assert.equal(statSync(f).mode & 0o077, 0, `${f} readable by the user alone`);
});

test('the bot’s problems: a bad token, a webhook, another reader, a 429 respected; said without the token', async () => {
  const after: (() => void)[] = [];
  const run = async (errors: unknown[], token = TOKEN) => {
    forgetAll();
    const { dir, done } = cacheDir();
    after.push(done);
    const bot = fakeBotFetch({ errors });
    const log: string[] = [];
    const d = await readMessages(opts({ botToken: token }), { cacheDir: dir, now: BOT_NOW, bot: (tk) => botApi(tk, { fetch: bot.fetch, now: () => BOT_NOW }), log: (m) => log.push(m) });
    return { d, log, bot };
  };
  const notToken = await run([], '1234:nope');
  assert.deepEqual([notToken.d.problems[0]!.code, notToken.bot.calls.length], ['bad-token', 0]);
  const cases: [string, string][] = [
    ['bot/error-401.json', 'bad-token'],
    ['bot/error-409-webhook.json', 'webhook'],
    ['bot/error-409-other.json', 'other-reader'],
    ['bot/error-429.json', 'rate-limited'],
  ];
  for (const [file, code] of cases) {
    const { d, log } = await run([fixtureJson(file)]);
    assert.deepEqual(d.problems.map((p) => p.code), [code], file);
    assert.equal(log.length, 1, file);
    assert.ok(!log[0]!.includes(TOKEN) && !JSON.stringify(d).includes(TOKEN), file);
    assert.equal(d.configured, true);
  }
  // A 429 names when to try again: kept with the problem.
  const { d } = await run([fixtureJson('bot/error-429.json')]);
  assert.equal(d.problems[0]!.retryAt, BOT_NOW + 7000);
  for (const f of after) f();
});

test('a channel’s pictures: only from Telegram’s picture servers, with the plugin’s name, kept in the cache, not asked again soon after failing', async () => {
  const calls: { url: string; agent: string | undefined }[] = [];
  let ok = true;
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, agent: (init?.headers as Record<string, string>)['User-Agent'] });
    return ok ? new Response(new Uint8Array(photoPng())) : new Response('no', { status: 503 });
  }) as unknown as typeof fetch;
  const env = { cacheDir: dir, canvas: { loadImage }, now: NOW, fetch: fetchFn };
  const m = { photo: { key: 'c-0123456789abcdef', url: 'https://cdn4.telesco.pe/file/abc.jpg' } };
  const img = await loadPhoto(m, { width: 200, height: 150 }, env);
  assert.equal(img?.width, 320);
  assert.equal(await loadPhoto(m, { width: 200, height: 150 }, env), img, 'decoded once per size');
  assert.ok(await photoBytes(m, env));
  assert.equal(calls.length, 1, 'then from the cache');
  assert.match(calls[0]!.agent ?? '', /^kiosko-plugin-telegram\//);
  assert.equal(await photoBytes({ photo: { key: 'c-1', url: 'https://example.com/a.jpg' } }, env), null);
  assert.equal(await photoBytes({ photo: { key: 'demo:shoe' } }, env), null);
  ok = false;
  const other = { photo: { key: 'c-fedcba9876543210', url: 'https://cdn1.telesco.pe/file/x.jpg' } };
  assert.equal(await photoBytes(other, env), null);
  assert.equal(await photoBytes(other, { ...env, now: NOW + 5 * MIN }), null);
  assert.equal(calls.length, 2, 'not again within ten minutes');
  ok = true;
  assert.ok(await photoBytes(other, { ...env, now: NOW + 11 * MIN }));
});
