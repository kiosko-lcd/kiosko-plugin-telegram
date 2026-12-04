/**
 * Reading a message: its text without emoji, its bold and struck runs and
 * links (from the preview's HTML and from the Bot API's entities), its
 * prices as deal channels write them, and the keywords.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amounts, cleanLink, discountOf, gistOf, goodLink, parseNumber, pricesOf } from './deal.ts';
import { parseKeywords, passes, watched } from './keywords.ts';
import { fold, richFromEntities, richFromHtml } from './text.ts';

test('the preview’s HTML: emoji out whole, lines kept, bold runs and where they start, struck prices, links', () => {
  const r = richFromHtml('<i class="emoji" style="x"><b>🔥</b></i> <b>Auriculares Sony solo 49,99€</b><br/>Antes <s>89€</s> &amp; envío gratis<br/><br/><br/>🛒 <a href="https://chollo.to/abc?utm_source=tg" target="_blank">chollo.to/abc</a><br/><tg-emoji emoji-id="1">⚡</tg-emoji>Fin');
  assert.equal(r.plain, 'Auriculares Sony solo 49,99€\nAntes 89€ & envío gratis\n\nchollo.to/abc\nFin');
  assert.deepEqual(r.bolds, [{ text: 'Auriculares Sony solo 49,99€', lineStart: true }]);
  assert.deepEqual(r.strikes, ['89€']);
  assert.deepEqual(r.links, [{ href: 'https://chollo.to/abc?utm_source=tg', text: 'chollo.to/abc' }]);
  assert.equal(richFromHtml('Precio <b>bajo</b>').bolds[0]!.lineStart, false);
  assert.equal(richFromHtml('&#128293;&#x41;&euro;&bogus;').plain, 'A€&bogus;');
});

test('the Bot API’s entities, whose offsets count UTF-16 units, emoji included', () => {
  const text = '🔥 Robot aspirador por 179€\nAntes 329€ 👉 https://example.com/x';
  const at = (s: string) => text.indexOf(s);
  const r = richFromEntities(text, [
    { type: 'bold', offset: at('Robot'), length: 'Robot aspirador por 179€'.length },
    { type: 'strikethrough', offset: at('329€'), length: 4 },
    { type: 'url', offset: at('https'), length: 'https://example.com/x'.length },
    { type: 'text_link', offset: 0, length: 2, url: 'https://example.com/fire' },
    { type: 'bold', offset: -1, length: 3 },
  ]);
  assert.equal(r.plain, 'Robot aspirador por 179€\nAntes 329€ https://example.com/x');
  assert.deepEqual(r.bolds, [{ text: 'Robot aspirador por 179€', lineStart: true }]);
  assert.deepEqual(r.strikes, ['329€']);
  assert.deepEqual(r.links.map((l) => l.href), ['https://example.com/x', 'https://example.com/fire']);
});

test('numbers as Spain, Germany, Britain and the US write them', () => {
  for (const [s, v] of [['49,99', 49.99], ['1.449', 1449], ['32.887', 32887], ['1.299,95', 1299.95], ['1,299.95', 1299.95], ['19.99', 19.99], ['7,5', 7.5], ['1\u202f299', 1299], ['2\u00a0499,90', 2499.9], ['899', 899]] as const) assert.equal(parseNumber(s), v, s);
});

test('prices: the one asked, the one before (PVP, antes, struck), «desde»; product numbers are not prices', () => {
  const p = (title: string, plain = title, struck: string[] = []) => pricesOf(title, plain, struck);
  assert.deepEqual(p('Auriculares Sony solo 49,99€', 'Auriculares Sony solo 49,99€\n(PVP: 89€)'), { price: { text: '49,99€', value: 49.99, currency: 'EUR' }, was: { text: '89€', value: 89, currency: 'EUR' } });
  assert.deepEqual(p('SSD 2 TB por 99€', 'SSD 2 TB por 99€\nAntes 149€'), { price: { text: '99€', value: 99, currency: 'EUR' }, was: { text: '149€', value: 149, currency: 'EUR' } });
  assert.deepEqual(p('Robot $179', 'Robot $179 was $329.99'), { price: { text: '$179', value: 179, currency: 'USD' }, was: { text: '$329.99', value: 329.99, currency: 'USD' } });
  assert.deepEqual(p('Kopfhörer für 248 €', 'Kopfhörer für 248 €\nstatt 399,99 €'), { price: { text: '248 €', value: 248, currency: 'EUR' }, was: { text: '399,99 €', value: 399.99, currency: 'EUR' } });
  assert.deepEqual(p('Zapatillas 39€', 'Zapatillas 39€ 59€', ['59€']), { price: { text: '39€', value: 39, currency: 'EUR' }, was: { text: '59€', value: 59, currency: 'EUR' } });
  assert.deepEqual(p('Recopilación de juegos', 'Recopilación de juegos\nsolo desde 5€'), { price: { text: '5€', value: 5, currency: 'EUR' }, from: true });
  // A «before» lower than the price is not a before (a coupon, a shipping cost).
  assert.equal(p('Monitor 199€', 'Monitor 199€\nantes 9€').was, undefined);
  // Product names with numbers: no currency, no price.
  assert.deepEqual(p('Samsung 990 PRO 2TB', 'Samsung 990 PRO 2TB NVMe'), {});
  // The headline's price is the one that matters; the lines under it may speak of shipping or coupons.
  assert.equal(p('Lavadora Bosch 329€', 'Lavadora Bosch 329€\nEnvío gratis a partir de 29€').price?.text, '329€');
  assert.deepEqual(amounts('ahorra 20€ y paga 30 €').map((a) => a.value), [20, 30]);
});

test('a message’s gist: the headline without the price at its end, the line under it, sold out, free, the link without trackers', () => {
  const g = gistOf(richFromHtml('<b>Auriculares Sony WH-1000XM5 solo 248€</b><br/>(PVP: 399,99€)<br/>Cancelación de ruido y 30 h de batería.<br/><a href="https://chollo.to/x?utm_source=telegram&amp;utm_medium=cpc&amp;id=4">chollo.to/x</a> #auriculares'));
  assert.equal(g.title, 'Auriculares Sony WH-1000XM5');
  assert.equal(g.detail, 'Cancelación de ruido y 30 h de batería.');
  assert.deepEqual([g.price?.text, g.was?.text, discountOf(g)], ['248€', '399,99€', 38]);
  assert.equal(g.link, 'https://chollo.to/x?id=4');
  const gone = gistOf(richFromHtml('❌ AGOTADO<br/><b>Tarjeta regalo 25€</b>'));
  assert.deepEqual([gone.soldOut, gone.title, gone.price?.text], [true, 'Tarjeta regalo', '25€']);
  const free = gistOf(richFromHtml('<b>Juego de estrategia GRATIS en Epic</b><br/>Para siempre.'));
  assert.deepEqual([free.free, free.price], [true, undefined]);
  // Free in the headline: free, whatever the lines under it say it is worth.
  for (const html of ['<b>Lavado GRATIS en la gasolinera (Sólo hoy)</b><br/>Vale 3€; requiere la app.', '<b>Juego de estrategia GRATIS (valorado en 29,99€)</b>']) {
    const g2 = gistOf(richFromHtml(html));
    assert.deepEqual([g2.free, g2.price], [true, undefined], html);
  }
  assert.equal(gistOf(richFromHtml('<b>Auriculares Sony 49€ y envío gratis</b>')).price?.text, '49€');
  assert.equal(gistOf(richFromHtml('#ofertas #tech')).title, '');
  // Links to other posts and pictures are not what the code opens; buttons are, after the text’s own.
  assert.equal(gistOf(richFromHtml('<b>Oferta del día buena</b> <a href="https://t.me/chollometro/1">t.me</a>'), ['https://www.chollometro.com/ofertas/1']).link, 'https://www.chollometro.com/ofertas/1');
  assert.equal(goodLink('https://cdn.example.com/p.jpg'), false);
  assert.equal(goodLink('javascript:alert(1)'), false);
  assert.equal(goodLink('https://telegram.org/blog/x'), true);
  assert.equal(cleanLink('https://a.example/?fbclid=1&gclid=2&q=3'), 'https://a.example/?q=3');
});

test('keywords: any of them, - leaves out, case and accents don’t matter, at the start of a word; Chinese anywhere', () => {
  const k = parseKeywords(['portatil, ssd', '-funda', '!reacondicionado']);
  assert.equal(passes('Portátil gaming ASUS', k), true);
  assert.equal(passes('Disco #SSDs NVMe', k), true);
  assert.equal(passes('Funda para portátil', k), false);
  assert.equal(passes('Portátil reacondicionado', k), false);
  assert.equal(passes('Programa de radio', parseKeywords('ram')), false);
  assert.equal(passes('Lo que sea', parseKeywords([])), true);
  assert.equal(passes('Cualquier cosa', parseKeywords('-duplo')), true);
  assert.equal(passes('LEGO Duplo', parseKeywords('lego, -duplo')), false);
  assert.equal(passes('Tarjeta gráfica RTX', parseKeywords('tarjeta grafica')), true);
  assert.equal(passes('索尼无线降噪耳机', parseKeywords('耳机')), true);
  // Watching needs a word to watch: exclusions alone watch nothing.
  assert.equal(watched('Portátil', parseKeywords('-funda')), false);
  assert.equal(watched('Lavavajillas Bosch', parseKeywords('lavavajillas, -reacondicionado')), true);
  assert.equal(fold('  ÁRBOL  Ñandú '), 'arbol nandu');
});
