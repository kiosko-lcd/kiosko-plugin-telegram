/**
 * The Bot API. Not tried against Telegram (no bot of the user's was at
 * hand): the answers in src/fixtures/bot are written by hand in the shape
 * of Telegram's documentation (https://core.telegram.org/bots/api), with
 * invented chats, people and messages. What a message becomes, what each
 * error means, and the token: never in an error, a log line or the data.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_UPDATES, botApi, BotError, errorOf, keptFromMessage, messageOf, photoOf, redact, tokenOk } from './bot.ts';
import { TOKEN, fakeBotFetch, fixtureJson, updates } from './test-helpers.ts';

test('a token written like @BotFather’s, and taken out of any text', () => {
  assert.equal(tokenOk(TOKEN), true);
  for (const t of ['', '123:abc', 'abc:' + 'x'.repeat(35), '123456789 AAFakeTokenForTheTests_abcdefghijklm']) assert.equal(tokenOk(t), false, t);
  assert.equal(redact(`failed https://api.telegram.org/bot${TOKEN}/getUpdates`), 'failed https://api.telegram.org/bot<token>/getUpdates');
  assert.equal(redact(`token ${TOKEN} here`), 'token <token> here');
});

test('the updates: a group’s message with its sender, a channel’s deal with its picture and price, a private one, a poll, an edit', () => {
  const u = updates();
  type Got = NonNullable<ReturnType<typeof messageOf>>;
  const [group, post, dm, poll, edit] = u.map((x) => messageOf(x)!) as [Got, Got, Got, Got, Got];
  assert.deepEqual([group.edited, post.edited, edit.edited], [false, false, true]);

  const g = keptFromMessage(group.m)!;
  assert.deepEqual([g.key, g.via, g.chat, g.sender, g.title], ['bot:-1009876543210/311', 'bot', 'Familia', 'Ana', '¿Cenamos a las 9? Traigo pan']);
  assert.equal(g.at, 1796380000 * 1000);
  assert.equal(g.post, undefined, 'a group without a public name has no public link');

  const p = keptFromMessage(post.m)!;
  assert.deepEqual([p.chat, p.handle, p.post, p.sender], ['Ofertas de casa', 'ofertasdecasa_ejemplo', 'https://t.me/ofertasdecasa_ejemplo/57', undefined]);
  assert.equal(p.title, 'Robot aspirador Roborock Q7');
  assert.deepEqual([p.price?.text, p.was?.text], ['179€', '329€']);
  assert.equal(p.link, 'https://example.com/oferta/8812', 'tracking parameters out');
  // The picture: the smallest at least 480 px, to download later by its file_id.
  assert.deepEqual([p.photo?.key, p.photo?.url, p.fileId], ['b-AQADr7c1Gw2x', undefined, 'AgACAgQAAxkBAAIBFmZ0exampleLarge']);
  assert.equal(photoOf(post.m)?.width, 800);

  const d = keptFromMessage(dm.m)!;
  assert.deepEqual([d.chat, d.sender, d.title], ['Luis', undefined, 'Hola, ¿me avisas del portátil?']);

  const q = keptFromMessage(poll.m)!;
  assert.deepEqual([q.media, q.title], ['poll', '']);

  const e = keptFromMessage(edit.m, edit.edited)!;
  assert.deepEqual([e.key, e.soldOut, e.edited], [p.key, true, true]);

  assert.equal(keptFromMessage(undefined), null);
  assert.equal(keptFromMessage({ message_id: 1 } as never), null);
  assert.equal(messageOf({ update_id: 1 }), null);
});

test('the request: POST with the plugin’s name, only messages and posts asked for, the token only in the address', async () => {
  const bot = fakeBotFetch({ updates: updates() });
  const api = botApi(TOKEN, { fetch: bot.fetch });
  const got = await api.call<unknown[]>('getUpdates', { limit: 100, timeout: 0, allowed_updates: ALLOWED_UPDATES });
  assert.equal(got.length, 5);
  assert.equal(bot.calls[0]!.url, `https://api.telegram.org/bot${TOKEN}/getUpdates`);
  assert.match(bot.calls[0]!.agent ?? '', /^kiosko-plugin-telegram\/\d+\.\d+\.\d+ Kiosko \(\+https:\/\/kioskolcd\.dev\)$/);
  assert.deepEqual(bot.calls[0]!.body.allowed_updates, ['message', 'edited_message', 'channel_post', 'edited_channel_post']);
  const bytes = await api.download('photos/file_7.jpg', 1_000_000);
  assert.ok(bytes.length > 100);
  await assert.rejects(api.download('photos/file_7.jpg', 10), (e: unknown) => e instanceof BotError && e.code === 'answer');
});

test('each error as Telegram writes it, in words, with when to try again; never the token', async () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  const cases: [string, string, RegExp][] = [
    ['bot/error-401.json', 'bad-token', /doesn't know this bot token/],
    ['bot/error-409-webhook.json', 'webhook', /webhook/],
    ['bot/error-409-other.json', 'other-reader', /another program/],
    ['bot/error-429.json', 'rate-limited', /wait 7 s/],
  ];
  for (const [file, code, says] of cases) {
    const bot = fakeBotFetch({ errors: [fixtureJson(file)] });
    const err = await botApi(TOKEN, { fetch: bot.fetch, now: () => now }).call('getUpdates', {}).then(
      () => null,
      (e: unknown) => e,
    );
    assert.ok(err instanceof BotError, file);
    assert.equal(err.code, code, file);
    assert.match(err.message, says, file);
    assert.ok(!err.message.includes(TOKEN) && !String(err.stack).includes(TOKEN), `${file}: no token`);
    if (code === 'rate-limited') assert.equal(err.retryAt, now + 7000);
  }
  // Telegram's servers out of reach, or answering a page instead of JSON.
  const down = botApi(TOKEN, { fetch: (async () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }))) as never });
  await assert.rejects(down.call('getMe', {}), (e: unknown) => e instanceof BotError && e.code === 'unreachable' && !e.message.includes(TOKEN));
  const html = botApi(TOKEN, { fetch: (async () => new Response('<html>Bad Gateway</html>', { status: 502 })) as never });
  await assert.rejects(html.call('getMe', {}), (e: unknown) => e instanceof BotError && e.code === 'answer' && /502/.test(e.message));
  assert.equal(errorOf(500, 'Internal Server Error', undefined, now).code, 'bot-error');
});
