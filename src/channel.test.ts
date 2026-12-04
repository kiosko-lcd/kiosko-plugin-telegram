/**
 * Public channels: what the user types as a channel, and the web preview
 * pages as t.me answered them (recorded on 2026-12-04, trimmed; see
 * src/fixtures/README.md): Chollometro's deals, Telegram's own news, and
 * the page of a name that isn't a public channel.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelRef, parseChannelPage, photoUrlOk, previewUrl } from './channel.ts';
import { PAGES, fixtureText } from './test-helpers.ts';

test('a channel as the user may write it: its name, @name, any t.me link; invite links and nonsense said', () => {
  for (const s of ['chollometro', '@chollometro', 'Chollometro', 't.me/chollometro', 'https://t.me/chollometro', 'https://t.me/s/chollometro', 'https://t.me/chollometro/90333', 'https://telegram.me/chollometro?single', ' https://www.t.me/chollometro#x '])
    assert.deepEqual(channelRef(s), { name: 'chollometro' }, s);
  assert.deepEqual(channelRef('https://t.me/+AbCdEf123'), { error: 'invite-link', input: 'https://t.me/+AbCdEf123' });
  assert.deepEqual(channelRef('t.me/joinchat/AbCdEf'), { error: 'invite-link', input: 't.me/joinchat/AbCdEf' });
  for (const s of ['', 'ab', '1chollos', 'chollo metro', 'https://example.com/chollometro', 'a'.repeat(40)]) assert.ok('error' in channelRef(s), s);
  assert.equal(previewUrl('chollometro'), 'https://t.me/s/chollometro');
});

test('Chollometro’s page: twelve deals, each with its headline, price, price before, link, picture and views', () => {
  const page = parseChannelPage(PAGES.chollometro!, 'chollometro');
  assert.ok(page);
  assert.equal(page.title, 'Chollometro');
  assert.equal(page.messages.length, 12);
  assert.deepEqual(page.messages.map((m) => m.key).slice(0, 3), ['chollometro/90340', 'chollometro/90341', 'chollometro/90342']);
  for (const m of page.messages) {
    assert.equal(m.via, 'channel');
    assert.equal(m.chat, 'Chollometro');
    assert.equal(m.handle, 'chollometro');
    assert.equal(m.post, `https://t.me/chollometro/${m.key.split('/')[1]}`);
    assert.ok(m.title.length >= 8 && !/[\u{1F300}-\u{1FAFF}]/u.test(m.title), m.title);
    assert.match(m.link ?? '', /^https:\/\/chollo\.to\//, m.key);
    assert.ok(m.photo?.url && photoUrlOk(m.photo.url), m.key);
    assert.match(m.photo!.key, /^c-[0-9a-f]{16}$/);
    assert.ok(m.at >= Date.parse('2026-12-04T09:00:00Z') && m.at <= Date.parse('2026-12-04T16:00:00Z'), m.key);
    assert.match(m.views ?? '', /^\d+(\.\d+)?K$/);
  }
  const laptop = page.messages.find((m) => m.key === 'chollometro/90351')!;
  assert.equal(laptop.title, 'Portátil gaming ASUS A16');
  assert.deepEqual(laptop.price, { text: '899€', value: 899, currency: 'EUR' });
  assert.deepEqual(laptop.was, { text: '1449€', value: 1449, currency: 'EUR' });
  assert.match(laptop.detail ?? '', /^Pantalla 16" WUXGA a 144 Hz/);
  assert.equal(laptop.link, 'https://chollo.to/h2yxg');
  assert.equal(laptop.at, Date.parse('2026-12-04T15:42:11Z'));
  // Thousands with a dot, decimals with a comma, «desde».
  const car = page.messages.find((m) => m.key === 'chollometro/90350')!;
  assert.deepEqual([car.price?.value, car.was?.value], [32887, 46100]);
  const helmet = page.messages.find((m) => m.key === 'chollometro/90346')!;
  assert.deepEqual([helmet.price?.text, helmet.price?.value, helmet.was?.value], ['202,99€', 202.99, 549.9]);
  const clothes = page.messages.find((m) => m.key === 'chollometro/90345')!;
  assert.deepEqual([clothes.from, clothes.price?.text, clothes.was], [true, '7,11€', undefined]);
  // Marked «❌ AGOTADO» by the channel, an edit.
  const psn = page.messages.find((m) => m.key === 'chollometro/90341')!;
  assert.deepEqual([psn.soldOut, psn.edited, psn.title], [true, true, 'Tarjeta PSN de 80€']);
  assert.equal(page.messages.filter((m) => m.soldOut).length, 1);
  // Nobody's name: «Compartido por …» is in the text, anonymised in the recording, and never a field.
  assert.ok(page.messages.every((m) => !('sender' in m)));
});

test('Telegram’s news: headlines from their bold start, the line after them, the blog link; no price where there is none', () => {
  const page = parseChannelPage(PAGES.telegram!, 'telegram');
  assert.ok(page);
  assert.equal(page.title, 'Telegram News');
  assert.deepEqual(page.messages.map((m) => m.title), ['Welcome Messages', 'Buttons Inside Messages', 'Inline Documents', 'Placeholders for App Updates', 'Signed Gifts', "For all the info from today's update and a look back at 13 years of Telegram features — check out our blog"]);
  assert.match(page.messages[1]!.detail ?? '', /^Developers are now able to put multiple buttons/);
  assert.ok(page.messages.every((m) => !m.price && !m.was && !m.free && !m.soldOut));
  assert.equal(page.messages.at(-1)!.link, 'https://telegram.org/blog/welcome-messages-buttons-TG-13');
  assert.equal(page.messages[0]!.edited, true);
  assert.equal(page.messages.at(-1)!.views, '2.99M');
});

test('a name that isn’t a public channel: t.me sends its contact page, with no posts: nothing, rather than an empty channel', () => {
  assert.equal(parseChannelPage(fixtureText('channel/missing.html'), 'kiosko_no_such_channel_8812'), null);
  assert.equal(parseChannelPage('', 'x'), null);
  assert.equal(parseChannelPage('<html><body>Too Many Requests</body></html>', 'x'), null);
});

test('pictures only from Telegram’s picture servers, over https', () => {
  assert.equal(photoUrlOk('https://cdn4.telesco.pe/file/abc.jpg'), true);
  for (const u of ['http://cdn4.telesco.pe/file/abc.jpg', 'https://cdn4.telesco.pe.example.com/a.jpg', 'https://example.com/a.jpg', 'javascript:alert(1)', 'nonsense']) assert.equal(photoUrlOk(u), false, u);
});
