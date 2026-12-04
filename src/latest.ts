/**
 * `telegram/latest`: the newest message, big, with its picture, its price
 * picked out and a QR code to open it on a phone. A watched one of the last
 * half hour comes first and keeps the tile. On a touch screen a tap shows
 * the next one, and after the last, the newest again.
 */
import { defineWidget, t, type Image } from '@kiosko/sdk';
import { cardLayout, paintCard, paintMessage, photoBox, type CardOptions } from './card.ts';
import { dataOf, emptyText, inkInside } from './draw.ts';
import { demoData } from './demo.ts';
import { L } from './i18n.ts';
import { loadPhoto } from './photos.ts';
import { fresh, ordered, pickFields, type PickOptions } from './pick.ts';
import { SOURCE } from './source.ts';
import type { Message } from './types.ts';

/** Pictures decoded ahead: the first few messages, so a tap shows the next one with its picture at once. */
export const PRELOAD = 6;

export const latestOptions = t.object({
  ...pickFields,
  showPhoto: t.boolean({ default: true, label: L('Picture', 'Foto', 'Bild', '图片', '圖片'), help: L('The message’s picture, or its video’s or link’s.', 'La foto del mensaje, o la de su vídeo o su enlace.', 'Das Bild der Nachricht oder das ihres Videos oder Links.', '消息的图片，或其视频、链接的预览图。', '訊息的圖片，或其影片、連結的預覽圖。') }),
  showQr: t.boolean({ default: true, label: L('QR code', 'Código QR', 'QR-Code', '二维码', 'QR 碼'), help: L('To open the message on your phone: point its camera at the panel.', 'Para abrir el mensaje en el móvil: apunta su cámara al panel.', 'Um die Nachricht auf dem Handy zu öffnen: die Kamera aufs Panel richten.', '用手机打开该消息：将相机对准面板。', '用手機開啟該訊息：將相機對準面板。') }),
  qrLink: t.enum(['message', 'telegram'] as const, {
    default: 'message',
    label: L('The code opens', 'El código abre', 'Der Code öffnet', '二维码打开', 'QR 碼開啟'),
    labels: {
      message: L('The message’s link (the deal, the article)', 'El enlace del mensaje (el chollo, el artículo)', 'Den Link der Nachricht (das Angebot, den Artikel)', '消息中的链接（优惠、文章）', '訊息中的連結（優惠、文章）'),
      telegram: L('The message on Telegram', 'El mensaje en Telegram', 'Die Nachricht in Telegram', 'Telegram 中的该消息', 'Telegram 中的該訊息'),
    },
  }),
});
export type LatestOptions = PickOptions & CardOptions;

export interface LatestData {
  /** Decoded pictures by the message's picture key. */
  photos: Record<string, Image>;
}

/** The message shown: the one the view names (a tap), else the first. */
export function current(list: readonly Message[], view: unknown): { m: Message; i: number } | null {
  if (!list.length) return null;
  const key = typeof view === 'object' && view && typeof (view as { key?: unknown }).key === 'string' ? (view as { key: string }).key : null;
  const i = key ? list.findIndex((m) => m.key === key) : -1;
  return i >= 0 ? { m: list[i]!, i } : { m: list[0]!, i: 0 };
}

export const latest = defineWidget<typeof latestOptions, LatestData, { key: string }>({
  id: 'latest',
  name: L('Latest message', 'Último mensaje', 'Neueste Nachricht', '最新消息', '最新訊息'),
  description: L(
    'The newest message of your channels, big: its picture, the price picked out (and the one before), and a QR code to open it on your phone. One you watch for comes first; a tap shows the next.',
    'El mensaje más reciente de tus canales, en grande: su foto, el precio destacado (y el de antes) y un código QR para abrirlo en el móvil. Uno que vigilas va primero; un toque enseña el siguiente.',
    'Die neueste Nachricht deiner Kanäle, groß: ihr Bild, der Preis hervorgehoben (und der vorherige) und ein QR-Code, um sie auf dem Handy zu öffnen. Beobachtetes zuerst; ein Tippen zeigt die nächste.',
    '频道中最新的一条消息，大幅显示：图片、醒目的价格（及原价），以及用手机打开它的二维码。关注的消息优先；轻触显示下一条。',
    '頻道中最新的一則訊息，大幅顯示：圖片、醒目的價格（及原價），以及用手機開啟它的 QR 碼。關注的訊息優先；輕觸顯示下一則。',
  ),
  icon: 'send',
  category: 'info',
  tags: ['telegram', 'deals', 'qr'],
  size: { min: { w: 200, h: 80 }, preferred: { w: 480, h: 240 } },
  sources: [SOURCE],
  options: latestOptions,
  intervalMs: 30_000,
  timeoutMs: 45_000,
  fetchSize: true,
  async fetch(ctx): Promise<LatestData> {
    const o = ctx.options as LatestOptions;
    const photos: Record<string, Image> = {};
    if (!o.showPhoto) return { photos };
    const size = ctx.size ?? { width: 480, height: 240, zoom: 1 };
    const zoom = size.zoom || 1;
    const box = photoBox({ x: 0, y: 0, w: size.width, h: size.height }, o);
    if (!box) return { photos };
    const list = ordered(dataOf(ctx.sources), o, ctx.now).slice(0, PRELOAD);
    for (const m of list) {
      if (!m.photo || m.photo.key.startsWith('demo:') || photos[m.photo.key]) continue;
      const img = await loadPhoto(m, { width: box.w * zoom, height: box.h * zoom }, { cacheDir: ctx.cacheDir, canvas: ctx.canvas, now: ctx.now, signal: ctx.signal });
      if (img) photos[m.photo.key] = img;
    }
    return { photos };
  },
  render(g, base) {
    const ctx = inkInside(base);
    const o = ctx.options as LatestOptions;
    const data = dataOf(ctx.sources);
    const list = ordered(data, o, ctx.now);
    const at = current(list, ctx.view);
    if (!at) return paintMessage(g, ctx, emptyText(ctx, data, o.onlyWatched));
    const { m, i } = at;
    const photo = m.photo ? (ctx.data?.photos?.[m.photo.key] ?? null) : null;
    // Its place kept while the first pictures are still being fetched, for one that may well have one.
    const pending = !!m.photo && !photo && !ctx.data && !!m.photo.url && i < PRELOAD;
    paintCard(g, ctx, m, o, { photo, photoPending: pending, ...(ctx.touch && list.length > 1 ? { counter: `${i + 1}/${list.length}` } : {}) });
  },
  redraw: 'minute',
  empty: ({ sources, options, now }) => !ordered(dataOf(sources), options as LatestOptions, now).length,
  urgent: ({ sources, options, now }) => {
    const first = ordered(dataOf(sources), options as LatestOptions, now)[0];
    return !!first && fresh(first, now);
  },
  viewMs: 60_000,
  tap: ({ sources, options, now, view }) => {
    const list = ordered(dataOf(sources), options as LatestOptions, now);
    if (list.length < 2) return { pass: true };
    const at = current(list, view);
    const next = at ? list[at.i + 1] : list[1];
    return { view: next ? { key: next.key } : null };
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoData(now, locale) }, data: { photos: {} } }),
});

/** For the tests: where the parts of a message go in a box of this size. */
export const layoutOf = (box: { x: number; y: number; w: number; h: number }, o: LatestOptions, m: Message) => cardLayout(box, o, { photo: !!m.photo, qr: !!(m.link ?? m.post) });
