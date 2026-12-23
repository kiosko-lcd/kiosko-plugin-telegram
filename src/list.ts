/**
 * `telegram/list`: the latest messages that pass the keywords, newest
 * first, each with its price and how long ago; the watched ones marked. On
 * a touch screen a tap on a row shows that message big with its QR code,
 * and another tap goes back to the list.
 */
import { defineWidget, drawMore, listLayout, listOptions, t, type Graphics, type ListPlan } from '@kiosko/sdk';
import { paintCard, paintMessage } from './card.ts';
import { clamp, dataOf, emptyText, inkInside, lineHeight, metaText, MIN_PX, priceText, strike, titleOf, wasText, widthOf, type Box, type Ctx } from './draw.ts';
import { demoData } from './demo.ts';
import { L } from './i18n.ts';
import { pickFields, shownMessages, type PickOptions } from './pick.ts';
import { SOURCE } from './source.ts';
import type { Message } from './types.ts';

export const listWidgetOptions = t.object({
  ...listOptions({ layouts: ['one-line', 'detailed'] }),
  ...pickFields,
});
type ListOpts = PickOptions & { rows: number; layout: 'auto' | 'one-line' | 'detailed' };

const SPEC = {
  sizes: { 'one-line': { min: 22, max: 44 }, detailed: { min: 40, max: 78 } },
  auto: (box: Box, n: number) => (box.h / Math.max(1, Math.min(n, 8)) >= 46 && box.w >= 260 ? ('detailed' as const) : ('one-line' as const)),
};

/** The message a tap picked, from the view. */
const viewKey = (v: unknown): string | null => (typeof v === 'object' && v && typeof (v as { key?: unknown }).key === 'string' ? (v as { key: string }).key : null);

/** The rows, as `render` lays them out and `tap` reads them: in two columns on a bar, where one would leave each message a thin line. */
export function planOf(box: Box, n: number, o: ListOpts): ListPlan<'one-line' | 'detailed'> {
  const limit = o.rows > 0 ? Math.min(n, o.rows) : n;
  if (box.w < 1100 || box.w < box.h * 2.6 || limit < 4) return listLayout(box, n, o, SPEC);
  const gap = Math.round(box.w * 0.025);
  const w = (box.w - gap) / 2;
  const plan = listLayout({ ...box, w }, Math.ceil(n / 2), { rows: Math.ceil(o.rows / 2), layout: o.layout }, SPEC);
  const second = box.x + w + gap;
  const all = [...plan.rows, ...plan.rows.map((r) => ({ ...r, x: second }))];
  const rows = all.slice(0, limit);
  // "+N more" under the second column, or in the room of the message left out by an odd `rows`.
  const free = all[limit];
  const more = plan.more ?? (free ? { ...free, h: Math.min(free.h, 28) } : null);
  return { ...plan, rows, shown: rows.length, hidden: n - rows.length, more: rows.length < n && more ? { ...more, x: second } : null };
}

/** The sizes of the detailed rows, one for all: as big as the row allows while the longest headline fits, on two lines where the row has room for them. */
function fitRows(g: Graphics, ctx: Ctx, items: Message[], plan: ListPlan): { size: number; detail: number; lines: 1 | 2; side: boolean } {
  const w = plan.rows[0]?.w ?? 0;
  const bold = { size: 100, family: ctx.theme.fonts.sansBold };
  const em = Math.max(...items.map((m) => widthOf(ctx, g, titleOf(ctx, m), bold))) / 100 + 1;
  const priceEm = Math.max(...items.map((m) => widthOf(ctx, g, priceText(ctx, m) ?? '', bold))) / 100 + 1;
  const plain = Math.min(plan.textSize, 30);
  const sized = (size: number, lines: 1 | 2, side: boolean) => ({ size: Math.max(MIN_PX, size), detail: clamp(Math.min(plan.detailSize, Math.max(22, Math.round(size * 0.75))), MIN_PX, 72), lines, side });
  // On a wide row the price goes at the right, as big as the headline.
  const beside = Math.floor(w / (em + priceEm));
  if (w >= 1000 && beside >= Math.max(plain, plan.textSize * 0.55)) return sized(Math.min(plan.textSize, beside), 1, true);
  const one = Math.floor(w / em);
  const two = Math.min(Math.round(plan.rowH * 0.25), Math.floor(w / 13));
  if (two >= 19 && one < plan.textSize * 0.7 && one < two * 1.2) return sized(two, 2, false);
  return sized(Math.min(plan.textSize, Math.max(plain, one)), 1, false);
}

/** A dot in the accent colour before a watched message; the room it takes either way, so the rows line up. */
function dot(g: Graphics, ctx: Ctx, m: Message, x: number, cy: number, size: number): number {
  const r = Math.max(2, Math.round(size * 0.22));
  if (m.watched && !m.soldOut) {
    g.fillStyle = ctx.theme.colors.accent;
    g.beginPath();
    g.arc(x + r, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  return r * 2 + Math.round(size * 0.45);
}

/** One line: the headline, and at the right its price and how long ago. */
function oneLine(g: Graphics, ctx: Ctx, m: Message, row: Box, size: number): void {
  const { kit, theme } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const y = row.y + row.h / 2 + size * 0.36;
  const indent = dot(g, ctx, m, row.x, row.y + row.h / 2, size);
  const small = { size: Math.max(MIN_PX, Math.round(size * 0.82)), family: fam.sans };
  let right = row.x + row.w;
  const ago = ctx.fmt.ago(m.at, { suffix: false });
  if (row.w >= 240) right -= kit.drawTracked(g, ago, right, y, { ...small, color: c.inkDim, align: 'right' }) + size * 0.6;
  const price = priceText(ctx, m);
  if (price) {
    const font = { size, family: fam.sansBold };
    const pw = widthOf(ctx, g, price, font);
    if (pw < row.w * 0.45) {
      kit.drawTracked(g, price, right, y, { ...font, color: m.soldOut ? c.inkFaint : c.accent, align: 'right' });
      if (m.soldOut) strike(g, right - pw, y, pw, size, c.inkFaint);
      right -= pw + size * 0.6;
    }
  }
  const font = { size, family: fam.sans };
  const room = right - row.x - indent;
  if (room > size) kit.drawTracked(g, kit.truncate(g, titleOf(ctx, m), room, font), row.x + indent, y, { ...font, color: m.soldOut ? c.inkDim : c.ink });
}

/** The headline (on `lines` lines at most); under it the price (or at the right, `side`), the one before, the channel and how long ago. */
function twoLines(g: Graphics, ctx: Ctx, m: Message, row: Box, size: number, detail: number, lines: 1 | 2, side: boolean): void {
  const { kit, theme, locale } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const lh = lineHeight(locale, size);
  const gap = Math.max(2, (row.h - size - (lines - 1) * lh - detail * 1.25) / 3);
  const y1 = row.y + gap + size * 0.9;
  const indent = dot(g, ctx, m, row.x, y1 - size * 0.34, size);
  const x = row.x + indent;
  const w = row.w - indent;
  const titleFont = { size, family: fam.sansBold };
  const price = priceText(ctx, m);
  let right = 0;
  if (side && price) {
    right = kit.drawTracked(g, price, x + w, y1, { ...titleFont, color: m.soldOut ? c.inkFaint : c.accent, align: 'right' });
    if (m.soldOut) strike(g, x + w - right, y1, right, size, c.inkFaint);
    right += size * 0.6;
  }
  const title = lines > 1 ? kit.wrapLines(g, titleOf(ctx, m), w, lines, titleFont) : [kit.truncate(g, titleOf(ctx, m), w - right, titleFont)];
  title.forEach((l, i) => kit.drawTracked(g, l, x, y1 + i * lh, { ...titleFont, color: m.soldOut ? c.inkDim : c.ink }));
  const y2 = Math.min(row.y + row.h - detail * 0.3, y1 + (title.length - 1) * lh + lineHeight(locale, detail) + gap * 0.6);
  let cx = x;
  const bold = { size: detail, family: fam.sansBold };
  const plain = { size: detail, family: fam.sans };
  if (price && widthOf(ctx, g, price, bold) < w * 0.5) {
    if (!side) {
      const pw = kit.drawTracked(g, price, cx, y2, { ...bold, color: m.soldOut ? c.inkFaint : c.accent });
      if (m.soldOut) strike(g, cx, y2, pw, detail, c.inkFaint);
      cx += pw + detail * 0.6;
    }
    const was = m.soldOut ? null : wasText(ctx, m);
    if (was && widthOf(ctx, g, was, plain) < x + w - cx - detail * 6) {
      const ww = kit.drawTracked(g, was, cx, y2, { ...plain, color: c.inkDim });
      strike(g, cx, y2, ww, detail, c.inkDim);
      cx += ww + detail * 0.6;
    }
  }
  const meta = metaText(ctx, m);
  const room = x + w - cx;
  if (room > detail * 3) kit.drawTracked(g, kit.truncate(g, meta, room, plain), cx, y2, { ...plain, color: c.inkDim });
}

export const list = defineWidget<typeof listWidgetOptions, undefined, { key: string }>({
  id: 'list',
  name: L('Messages', 'Mensajes', 'Nachrichten', '消息', '訊息'),
  description: L(
    'The latest messages of your channels and chats that pass your keywords, newest first, with their price and how long ago; the ones you watch for marked. A tap on one shows it big, with its QR code.',
    'Los últimos mensajes de tus canales y chats que pasan tus palabras clave, los más nuevos primero, con su precio y cuánto hace; los que vigilas, marcados. Un toque en uno lo enseña en grande, con su código QR.',
    'Die neuesten Nachrichten deiner Kanäle und Chats, die zu deinen Stichwörtern passen, neueste zuerst, mit Preis und wie lange her; beobachtete markiert. Ein Tippen zeigt eine groß, mit QR-Code.',
    '频道和聊天中符合关键词的最新消息，最新的在前，附价格和发布时间；关注的消息会被标记。轻触某条可放大显示并附二维码。',
    '頻道和聊天中符合關鍵字的最新訊息，最新的在前，附價格和發布時間；關注的訊息會被標記。輕觸某則可放大顯示並附 QR 碼。',
  ),
  icon: 'messages-square',
  category: 'info',
  tags: ['telegram', 'deals'],
  size: { min: { w: 200, h: 80 }, preferred: { w: 480, h: 300 } },
  sources: [SOURCE],
  options: listWidgetOptions,
  render(g, base) {
    const ctx = inkInside(base);
    const o = ctx.options as ListOpts;
    const data = dataOf(ctx.sources);
    const items = shownMessages(data, o);
    const key = viewKey(ctx.view);
    const picked = key ? items.find((m) => m.key === key) : undefined;
    if (picked) return paintCard(g, ctx, picked, { showPhoto: false, showQr: true, qrLink: 'message' }, { photo: null });
    if (!items.length) return paintMessage(g, ctx, emptyText(ctx, data, o.onlyWatched));
    const plan = planOf(ctx.box, items.length, o);
    const fit = fitRows(g, ctx, items.slice(0, plan.shown), plan);
    const size = plan.layout === 'detailed' ? fit.size : clamp(plan.textSize, MIN_PX, Math.max(30, Math.round((plan.rows[0]?.w ?? 0) / 24)));
    plan.rows.forEach((row, i) => {
      const m = items[i]!;
      if (plan.layout === 'detailed') twoLines(g, ctx, m, row, size, fit.detail, fit.lines, fit.side);
      else oneLine(g, ctx, m, row, size);
    });
    drawMore(g, ctx, plan, { indent: Math.round(size * 0.9) });
  },
  redraw: 'minute',
  empty: ({ sources, options }) => !shownMessages(dataOf(sources), options as ListOpts).length,
  viewMs: 60_000,
  tap: ({ sources, options, view, event, box }) => {
    if (view) return { view: null };
    const items = shownMessages(dataOf(sources), options as ListOpts);
    const plan = planOf(box, items.length, options as ListOpts);
    const i = plan.rows.findIndex((r) => event.y >= r.y && event.y < r.y + r.h && event.x >= r.x && event.x < r.x + r.w);
    if (i < 0) return { pass: true };
    return { view: { key: items[i]!.key } };
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoData(now, locale) } }),
});
