/**
 * Prices in the reader's language: whatever way the channel wrote them
 * (`3,60€`, `230.83€`, `32.887€`), every price on the panel is written the
 * same way, with its currency, in Spanish, English, German and Chinese;
 * cents only when the amount has them. Intl writes a no-break space
 * between the figure and the sign (`3,60 €`): the expected texts say
 * ` `.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget } from '@kiosko/sdk/testing';
import { currencyOf, gistOf } from './deal.ts';
import { latest } from './latest.ts';
import { list } from './list.ts';
import { money, percentOff } from './money.ts';
import { SOURCE } from './source.ts';
import { MIN, NOW } from './test-helpers.ts';
import { richFromHtml } from './text.ts';
import type { Message, TelegramData } from './types.ts';

/** As Chollometro writes them, the ways seen on its channel on the same day. */
const WRITTEN = ['3,60€', '230.83€', '32.887€', '9.87€', '202,99€', '22€'];
const priceOf = (written: string) => gistOf(richFromHtml(`<b>Cosa por ${written}</b>`)).price!;

const EXPECTED: Record<string, string[]> = {
  es: ['3,60 €', '230,83 €', '32.887 €', '9,87 €', '202,99 €', '22 €'],
  en: ['€3.60', '€230.83', '€32,887', '€9.87', '€202.99', '€22'],
  de: ['3,60 €', '230,83 €', '32.887 €', '9,87 €', '202,99 €', '22 €'],
  'zh-Hans': ['€3.60', '€230.83', '€32,887', '€9.87', '€202.99', '€22'],
};

test('a price as each language writes it, whatever way the channel wrote it; cents only when it has them', () => {
  for (const [locale, expected] of Object.entries(EXPECTED))
    assert.deepEqual(
      WRITTEN.map((w) => money(locale, priceOf(w))),
      expected,
      locale,
    );
  // Other currencies, by their sign.
  assert.deepEqual(['es', 'en', 'de', 'zh-Hans'].map((l) => money(l, priceOf('$19.99'))), ['19,99 US$', '$19.99', '19,99 $', 'US$19.99']);
  assert.equal(money('zh-Hans', priceOf('¥1799')), '¥1,799');
  // A sign that doesn't say which currency: kept as written, the figure in the reader's way.
  assert.equal(money('de', priceOf('1200 kr')), '1.200 kr');
  assert.deepEqual([currencyOf('€'), currencyOf('US$'), currencyOf('元'), currencyOf('kr'), currencyOf(undefined)], ['EUR', 'USD', 'CNY', undefined, undefined]);
  // How much less.
  assert.deepEqual(['es', 'en', 'de', 'zh-Hans'].map((l) => percentOff(l, 38)), ['-38 %', '-38%', '-38 %', '-38%']);
});

test('the widgets write every price, the one before and the % off the same way, in each language', () => {
  const messages: Message[] = WRITTEN.map((w, i) => ({
    key: `chollometro/${9000 + i}`,
    via: 'channel',
    chat: 'Chollometro',
    handle: 'chollometro',
    at: NOW - (i + 1) * MIN,
    ...gistOf(richFromHtml(`<b>Oferta ${i + 1} por ${w}</b>`)),
  }));
  // The big one: a price written `202,99€` with `PVP: 249.9€` under it.
  messages.push({ key: 'chollometro/9100', via: 'channel', chat: 'Chollometro', handle: 'chollometro', at: NOW, ...gistOf(richFromHtml('<b>Auriculares 202,99€</b><br/>PVP: 249.9€')) });
  const data: TelegramData = { messages: [...messages].sort((a, b) => b.at - a.at), chats: [], problems: [], configured: true, at: NOW };
  const sources = { [SOURCE]: data };
  const big: Record<string, string[]> = {
    es: ['202,99 €', '249,90 €', '-19 %'],
    en: ['€202.99', '€249.90', '-19%'],
    de: ['202,99 €', '249,90 €', '-19 %'],
    'zh-Hans': ['€202.99', '€249.90', '-19%'],
  };
  for (const [locale, expected] of Object.entries(EXPECTED)) {
    const said = renderWidget(list, { sources, now: NOW, locale, size: { w: 480, h: 480 }, options: { layout: 'one-line' } }).texts;
    for (const p of expected) assert.ok(said.includes(p), `${locale}: ${p} in ${said.join(' | ')}`);
    // None as the channel wrote it.
    assert.deepEqual(said.filter((s) => WRITTEN.includes(s) || /^\d+[.,]?\d*€$/.test(s)), [], locale);
    const one = renderWidget(latest, { sources, now: NOW, locale, size: { w: 800, h: 300 }, view: { key: 'chollometro/9100' } }).texts;
    for (const p of big[locale]!) assert.ok(one.includes(p), `${locale}: ${p} in ${one.join(' | ')}`);
  }
});
