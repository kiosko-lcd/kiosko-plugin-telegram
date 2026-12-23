/**
 * One message, big: its picture, its headline, the price picked out (the
 * one before struck through, and how much less), a line about it, where it
 * comes from and when, and a QR code to open it on a phone. Laid out by the
 * box's shape: picture, words and code side by side on a wide tile; picture
 * on top on a square or tall one; on a small one, the headline and the
 * price alone.
 */
import type { Graphics, Image } from '@kiosko/sdk';
import { clamp, containRect, discountText, drawCover, drawDemoPhoto, fitText, lineHeight, metaText, MIN_PX, priceText, strike, T, titleOf, wasText, widthOf, type Box, type Ctx } from './draw.ts';
import { drawQr, planQr, type QrPlan } from './qr.ts';
import type { Message } from './types.ts';

export interface CardOptions {
  showPhoto: boolean;
  showQr: boolean;
  /** What the code opens: the message's own link (the deal, the article), or the message on Telegram. */
  qrLink: 'message' | 'telegram';
}

/** What the QR code opens, if anything: the message's link or its post, as the option says, the other when it has only that. */
export const qrTarget = (m: Message, o: Pick<CardOptions, 'qrLink'>): string | undefined => (o.qrLink === 'telegram' ? (m.post ?? m.link) : (m.link ?? m.post));

export interface CardLayout {
  mode: 'tiny' | 'wide' | 'tall' | 'column';
  photo: Box | null;
  text: Box;
  qr: Box | null;
}

/** Text narrower than this leaves the code, then the picture, out. */
const MIN_TEXT_W = 150;

/** Where each part goes in `box`: the same for `render`, `fetch` (the picture's size) and `tap`. */
export function cardLayout(box: Box, o: { showPhoto: boolean; showQr: boolean }, has: { photo: boolean; qr: boolean }): CardLayout {
  if (box.h < 96 || box.w < 190) return { mode: 'tiny', photo: null, text: box, qr: null };
  const gap = clamp(Math.round(Math.min(box.w, box.h) * 0.05), 6, 16);
  let withPhoto = has.photo && o.showPhoto;
  let withQr = has.qr && o.showQr;
  if (box.w >= box.h * 1.4) {
    const photoW = Math.round(Math.min(box.w * 0.3, box.h * 1.25));
    const qrSide = Math.round(Math.min(box.h, box.w * 0.26));
    const textW = () => box.w - (withPhoto ? photoW + gap : 0) - (withQr ? qrSide + gap : 0);
    if (box.w < 330) withPhoto = false;
    if (textW() < MIN_TEXT_W) withQr = false;
    if (textW() < MIN_TEXT_W) withPhoto = false;
    const x = box.x + (withPhoto ? photoW + gap : 0);
    return {
      mode: 'wide',
      photo: withPhoto ? { x: box.x, y: box.y, w: photoW, h: box.h } : null,
      text: { x, y: box.y, w: textW(), h: box.h },
      qr: withQr ? { x: box.x + box.w - qrSide, y: box.y + Math.round((box.h - qrSide) / 2), w: qrSide, h: qrSide } : null,
    };
  }
  if (box.h >= box.w * 1.7) {
    // A column: picture, words and code one under another, each as wide as the tile.
    const photoH = withPhoto ? Math.round(Math.min(box.h * 0.4, box.w * 1.1)) : 0;
    const qrSide = withQr ? Math.round(Math.min(box.h * 0.24, box.w * 0.8)) : 0;
    const top = box.y + (withPhoto ? photoH + gap : 0);
    return {
      mode: 'column',
      photo: withPhoto ? { x: box.x, y: box.y, w: box.w, h: photoH } : null,
      text: { x: box.x, y: top, w: box.w, h: box.y + box.h - top - (withQr ? qrSide + gap : 0) },
      qr: withQr ? { x: box.x + Math.round((box.w - qrSide) / 2), y: box.y + box.h - qrSide, w: qrSide, h: qrSide } : null,
    };
  }
  if (box.h < 200) withPhoto = false;
  const photoH = withPhoto ? Math.round(box.h * (box.h > box.w * 1.3 ? 0.4 : 0.36)) : 0;
  const text: Box = { x: box.x, y: box.y + (withPhoto ? photoH + gap : 0), w: box.w, h: box.h - (withPhoto ? photoH + gap : 0) };
  // The code at the bottom right of the words, as tall as half of them, at most two fifths of the width.
  const qrSide = Math.round(Math.min(text.h * 0.55, box.w * 0.4));
  if (qrSide < 56) withQr = false;
  return {
    mode: 'tall',
    photo: withPhoto ? { x: box.x, y: box.y, w: box.w, h: photoH } : null,
    text,
    qr: withQr ? { x: box.x + box.w - qrSide, y: text.y + text.h - qrSide, w: qrSide, h: qrSide } : null,
  };
}

/** The picture's box for a tile of this size (to decode it at that size), or null where it isn't shown. */
export const photoBox = (box: Box, o: { showPhoto: boolean; showQr: boolean }): Box | null => cardLayout(box, o, { photo: true, qr: false }).photo;

export interface CardExtras {
  /** The decoded picture; null when there is none to show (yet). */
  photo: Image | null;
  /** The picture is coming: keep its place. */
  photoPending?: boolean;
  /** `2/6`, on screens that take taps. */
  counter?: string;
}

/** Paints a message in the box. */
export function paintCard(g: Graphics, ctx: Ctx, m: Message, o: CardOptions, extras: CardExtras): void {
  const box: Box = ctx.box;
  const c = ctx.theme.colors;
  const demo = m.photo?.key.startsWith('demo:') ? m.photo.key.slice(5) : null;
  const hasPhoto = !!m.photo && (!!extras.photo || !!demo || !!extras.photoPending);
  const target = qrTarget(m, o);
  let lay = cardLayout(box, o, { photo: hasPhoto, qr: !!target });
  let plan: QrPlan | null = null;
  if (lay.qr && target) {
    plan = planQr(target, lay.qr.w);
    if (!plan) lay = cardLayout(box, o, { photo: hasPhoto, qr: false });
  }

  if (lay.photo) {
    // The picture whole (see containRect); the sample's drawings and a picture still coming fill the box.
    const p = (extras.photo && containRect(extras.photo, lay.photo)) || lay.photo;
    g.save();
    g.beginPath();
    g.roundRect(p.x, p.y, p.w, p.h, Math.min(ctx.theme.radius ?? 6, 10, p.w / 4, p.h / 4));
    g.clip();
    if (extras.photo) drawCover(g, extras.photo, p);
    else if (demo) drawDemoPhoto(g, demo, p);
    else {
      g.fillStyle = c.surfaceEdge;
      g.fillRect(p.x, p.y, p.w, p.h);
    }
    if (m.soldOut) {
      // Gone: the picture dimmed.
      g.fillStyle = c.bg;
      g.globalAlpha = 0.55;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  // A watched message: a bar in the accent colour down its left edge; the words that start there keep clear of it.
  const marked = !!m.watched && !m.soldOut;
  const pad = marked ? clamp(Math.round(Math.min(box.w, box.h) / 30), 6, 12) : 0;
  if (marked) {
    g.fillStyle = c.accent;
    g.fillRect(box.x, box.y, Math.max(3, Math.round(Math.min(box.w, box.h) / 80)), box.h);
  }

  if (lay.qr && plan) {
    const side = plan.side;
    const q = lay.qr;
    // Centred in its square, on whole pixels.
    drawQr(g, plan, q.x + Math.floor((q.w - side) / 2), q.y + Math.floor((q.h - side) / 2));
  }

  const clear = (b: Box): Box => (pad && b.x <= box.x ? { ...b, x: b.x + pad, w: b.w - pad } : b);
  if (lay.mode === 'tiny') return paintTiny(g, ctx, m, clear(lay.text));
  // In a tall card the code sits at the bottom right of the words: they keep to its left.
  const text = lay.mode === 'tall' && lay.qr ? { ...lay.text, w: lay.text.w - lay.qr.w - clamp(Math.round(box.w * 0.04), 6, 14) } : lay.text;
  paintWords(g, ctx, m, clear(text), extras.counter, lay.mode === 'column' ? 6 : 3);
}

/** Headline, price, detail and the line of where and when, in `area`; headline and detail on up to `most` lines each. */
function paintWords(g: Graphics, ctx: Ctx, m: Message, area: Box, counter: string | undefined, most: number): void {
  const { kit, theme, locale } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const title = titleOf(ctx, m);
  const base = clamp(Math.round(Math.min(area.h * (most > 3 ? 0.1 : 0.14), area.w * 0.085)), MIN_PX + 1, most > 3 ? 72 : 40);
  const small = clamp(Math.round(base * 0.74), MIN_PX, 26);
  const price = priceText(ctx, m);
  const priceMax = clamp(Math.round(base * 1.6), MIN_PX + 2, 72);
  const titleLh = lineHeight(locale, base);
  const smallLh = lineHeight(locale, small);
  const priceLh = price || m.soldOut ? Math.round(lineHeight(locale, priceMax) * 1.02) : 0;
  const metaLh = smallLh;

  // Lines for the headline and the detail: what is left after the price and the meta line.
  let room = area.h - priceLh - metaLh;
  const titleFont = { size: base, family: fam.sansBold };
  const maxTitle = Math.max(1, Math.min(most, Math.floor(room / titleLh)));
  let lines = kit.wrapLines(g, title, area.w, maxTitle, titleFont);
  if (!lines.length) lines = [kit.truncate(g, title, area.w, titleFont)];
  room -= lines.length * titleLh;
  const detailFont = { size: small, family: fam.sans };
  const detailLines = m.detail && m.detail !== title && room >= smallLh ? kit.wrapLines(g, m.detail, area.w, Math.min(most, Math.floor(room / smallLh)), detailFont) : [];

  let y = area.y + base * 0.98;
  for (const line of lines) {
    kit.drawTracked(g, line, area.x, y, { ...titleFont, color: m.soldOut ? c.inkDim : c.ink });
    y += titleLh;
  }
  y -= titleLh;

  // The price row.
  if (priceLh) {
    y += priceLh;
    paintPrice(g, ctx, m, area.x, y - priceLh * 0.18, area.w, priceMax);
  }

  for (const line of detailLines) {
    y += smallLh;
    kit.drawTracked(g, line, area.x, y, { ...detailFont, color: c.inkDim });
  }

  // Where and when, at the bottom: a dot in the accent colour for a watched one, the count at the right on touch screens.
  const metaY = area.y + area.h - small * 0.32;
  const metaW = area.w;
  let x = area.x;
  if (m.watched && !m.soldOut) {
    const r = Math.max(2, small * 0.28);
    g.fillStyle = c.accent;
    g.beginPath();
    g.arc(x + r, metaY - small * 0.34, r, 0, Math.PI * 2);
    g.fill();
    x += r * 2 + small * 0.4;
  }
  const metaFont = { size: small, family: fam.sans };
  let right = 0;
  if (counter) right = kit.drawTracked(g, counter, area.x + metaW, metaY, { ...metaFont, color: c.inkFaint, align: 'right' }) + small * 0.6;
  const meta = metaText(ctx, m) + (m.edited && m.via === 'bot' ? ` · ${ctx.t(T.edited)}` : '');
  const room2 = area.x + metaW - right - x;
  if (room2 > small * 2) kit.drawTracked(g, kit.truncate(g, meta, room2, metaFont), x, metaY, { ...metaFont, color: c.inkDim });
}

/** The price big in the accent colour, the old one struck through, how much less; «Sold out» for a gone one. Never cut: pieces drop out whole. */
function paintPrice(g: Graphics, ctx: Ctx, m: Message, x: number, y: number, w: number, max: number): void {
  const { kit, theme } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const price = priceText(ctx, m);
  const was = m.free ? null : wasText(ctx, m);
  const off = discountText(ctx, m);
  const gone = m.soldOut ? ctx.t(T.soldOut) : null;
  const font = { size: max, family: fam.sansBold };
  const size = price ? fitText(ctx, g, price, Math.max(20, w * (was || off || gone ? 0.62 : 1)), font, MIN_PX + 2) : max;
  const small = Math.max(MIN_PX, Math.round(size * 0.5));
  let cx = x;
  if (price) {
    const pw = kit.drawTracked(g, price, cx, y, { size, family: fam.sansBold, color: m.soldOut ? c.inkFaint : c.accent });
    if (m.soldOut) strike(g, cx, y, pw, size, c.inkFaint);
    cx += pw + size * 0.35;
  }
  const pieces: { text: string; color: string; bold: boolean; struck?: boolean }[] = [];
  if (gone) pieces.push({ text: gone, color: c.inkDim, bold: true });
  else {
    if (was) pieces.push({ text: was, color: c.inkDim, bold: false, struck: true });
    if (off) pieces.push({ text: off, color: c.accent, bold: true });
  }
  for (const p of pieces) {
    const f = { size: small, family: p.bold ? fam.sansBold : fam.sans };
    const pw = widthOf(ctx, g, p.text, f);
    if (cx + pw > x + w) break;
    kit.drawTracked(g, p.text, cx, y, { ...f, color: p.color });
    if (p.struck) strike(g, cx, y, pw, small, p.color);
    cx += pw + small * 0.6;
  }
}

/** A small tile: the headline on one or two lines, and the price with how long ago. */
function paintTiny(g: Graphics, ctx: Ctx, m: Message, box: Box): void {
  const { kit, theme, locale } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const price = priceText(ctx, m);
  const twoRows = box.h >= 44;
  if (!twoRows) {
    // One line: the headline, the price at the right.
    const size = clamp(Math.round(box.h * 0.5), MIN_PX, 22);
    const y = box.y + box.h / 2 + size * 0.36;
    let right = box.x + box.w;
    if (price) right -= kit.drawTracked(g, price, right, y, { size, family: fam.sansBold, color: m.soldOut ? c.inkFaint : c.accent, align: 'right' }) + size * 0.5;
    kit.drawTracked(g, kit.truncate(g, titleOf(ctx, m), Math.max(0, right - box.x), { size, family: fam.sansBold }), box.x, y, { size, family: fam.sansBold, color: c.ink });
    return;
  }
  const size = clamp(Math.round(box.h * 0.26), MIN_PX, 22);
  const lh = lineHeight(locale, size);
  const lines = box.h >= lh * 3 ? kit.wrapLines(g, titleOf(ctx, m), box.w, 2, { size, family: fam.sansBold }) : [kit.truncate(g, titleOf(ctx, m), box.w, { size, family: fam.sansBold })];
  let y = box.y + size;
  for (const line of lines) {
    kit.drawTracked(g, line, box.x, y, { size, family: fam.sansBold, color: c.ink });
    y += lh;
  }
  const meta = { size: Math.max(MIN_PX, Math.round(size * 0.85)), family: fam.sans };
  let x = box.x;
  if (price) x += kit.drawTracked(g, price, x, y, { size, family: fam.sansBold, color: m.soldOut ? c.inkFaint : c.accent }) + size * 0.5;
  const ago = ctx.fmt.ago(m.at);
  if (x + widthOf(ctx, g, ago, meta) <= box.x + box.w) kit.drawTracked(g, ago, x, y, { ...meta, color: c.inkDim });
}

/** A message wrapped on up to three lines in the middle of the box: what an empty widget says. */
export function paintMessage(g: Graphics, ctx: Ctx, text: string): void {
  const { box, kit, theme, locale } = ctx;
  const size = clamp(Math.round(Math.min(box.h * 0.16, box.w * 0.06)), MIN_PX, 24);
  const font = { size, family: theme.fonts.sans };
  const lh = lineHeight(locale, size);
  const lines = kit.wrapLines(g, text, box.w, Math.max(1, Math.min(3, Math.floor(box.h / lh))), font);
  let y = box.y + Math.max(0, (box.h - lines.length * lh) / 2) + size;
  for (const line of lines) {
    kit.drawTracked(g, line, box.x, y, { ...font, color: theme.colors.inkDim });
    y += lh;
  }
}
