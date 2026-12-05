/**
 * `telegram/latest`: the newest message, big, with its picture, its price
 * picked out and a QR code to open it on a phone; or, with `cycle`, the
 * newest few in turn. A watched one of the last half hour comes first and
 * keeps the tile. On a touch screen a tap shows the next one, and after the
 * last, the newest again.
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
/** The most `cycle` goes through: their pictures are all decoded ahead. */
export const MAX_CYCLE = 10;
const MINUTE = 60_000;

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
  cycle: t.integer({
    default: 1,
    min: 1,
    max: MAX_CYCLE,
    label: L('Go through the latest', 'Recorrer los últimos', 'Die neuesten durchgehen', '轮流显示最新', '輪流顯示最新'),
    help: L(
      'How many of the newest messages it shows in turn, one at a time; 1: always the newest. A watched one of the last half hour stays.',
      'Cuántos de los mensajes más recientes muestra por turnos, de uno en uno; 1: siempre el más reciente. Uno vigilado de la última media hora se queda.',
      'Wie viele der neuesten Nachrichten nacheinander gezeigt werden, eine nach der anderen; 1: immer die neueste. Eine beobachtete der letzten halben Stunde bleibt.',
      '轮流逐条显示最新的几条消息；1：始终显示最新一条。半小时内含关注词的消息会保持显示。',
      '輪流逐則顯示最新的幾則訊息；1：始終顯示最新一則。半小時內含關注詞的訊息會保持顯示。',
    ),
  }),
  cycleMs: t.duration({
    default: MINUTE,
    min: 5_000,
    max: 60 * MINUTE,
    label: L('Next one every', 'Siguiente cada', 'Nächste alle', '切换间隔', '切換間隔'),
    help: L(
      'How long each one stays. In a tile shared with other widgets, its turn times their number brings a new one each time it comes back (30 s and two widgets: 1 min).',
      'Cuánto se queda cada uno. En una tesela compartida con otros widgets, su turno por cuántos son trae uno nuevo cada vez que vuelve (30 s y dos widgets: 1 min).',
      'Wie lange jede bleibt. In einer Kachel mit anderen Widgets bringt ihr Takt mal deren Anzahl bei jeder Rückkehr eine neue (30 s und zwei Widgets: 1 min).',
      '每条显示多久。与其他小组件共用一个格子时，设为轮换间隔乘以小组件数量，每次轮到时都会换一条（30 秒、两个小组件：1 分钟）。',
      '每則顯示多久。與其他小工具共用一個格子時，設為輪換間隔乘以小工具數量，每次輪到時都會換一則（30 秒、兩個小工具：1 分鐘）。',
    ),
  }),
});
/** The newest few in turn (`telegram/latest`'s `cycle` and `cycleMs`). */
export interface CycleOptions {
  cycle: number;
  cycleMs: number;
}
export type LatestOptions = PickOptions & CardOptions & CycleOptions;

/** How many it goes through: 1 when it doesn't. */
const cycleOf = (o: Partial<CycleOptions>): number => Math.min(MAX_CYCLE, Math.max(1, Math.floor(o.cycle ?? 1)));
const stepOf = (o: Partial<CycleOptions>): number => Math.max(5_000, o.cycleMs || MINUTE);
/** Pictures decoded ahead: the ones it goes through, and the few a tap reaches. */
const preloadOf = (o: Partial<CycleOptions>): number => Math.max(PRELOAD, cycleOf(o));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * How often it repaints: each minute (its "8 min ago"), and when it goes
 * through several, on every change too. Kiosko repaints on the wall clock's
 * beat, so a step that divides both lands on each; one that doesn't
 * (61 s) repaints at its own step rather than every second.
 */
export function redrawEvery(o: Partial<CycleOptions>): number {
  if (cycleOf(o) < 2) return MINUTE;
  const step = stepOf(o);
  const both = gcd(step, MINUTE);
  return both >= 5_000 ? both : step;
}

/**
 * Which one the clock shows at `now` while it goes through the newest few:
 * the same for every frame of a step, the next one a step later, on the
 * wall clock's beat (as a tile's turns are, so a step of its turn times its
 * widgets shows one per turn and skips none). A watched one fresh enough to
 * come first stays.
 */
export function cycleIndex(list: readonly Message[], o: Partial<CycleOptions>, now: number): number {
  const n = Math.min(list.length, cycleOf(o));
  if (n < 2 || fresh(list[0]!, now)) return 0;
  return Math.floor(now / stepOf(o)) % n;
}

export interface LatestData {
  /** Decoded pictures by the message's picture key. */
  photos: Record<string, Image>;
}

/** The message shown: the one the view names (a tap), else the first, or the clock's turn when it goes through several. */
export function current(list: readonly Message[], view: unknown, o: Partial<CycleOptions> = {}, now = 0): { m: Message; i: number } | null {
  if (!list.length) return null;
  const key = typeof view === 'object' && view && typeof (view as { key?: unknown }).key === 'string' ? (view as { key: string }).key : null;
  const i = key ? list.findIndex((m) => m.key === key) : -1;
  const j = i >= 0 ? i : cycleIndex(list, o, now);
  return { m: list[j]!, i: j };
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
    const list = ordered(dataOf(ctx.sources), o, ctx.now).slice(0, preloadOf(o));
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
    const at = current(list, ctx.view, o, ctx.now);
    if (!at) return paintMessage(g, ctx, emptyText(ctx, data, o.onlyWatched));
    const { m, i } = at;
    const photo = m.photo ? (ctx.data?.photos?.[m.photo.key] ?? null) : null;
    // Its place kept while the first pictures are still being fetched, for one that may well have one.
    const pending = !!m.photo && !photo && !ctx.data && !!m.photo.url && i < preloadOf(o);
    paintCard(g, ctx, m, o, { photo, photoPending: pending, ...(ctx.touch && list.length > 1 ? { counter: `${i + 1}/${list.length}` } : {}) });
  },
  redraw: ({ options }) => ({ everyMs: redrawEvery(options as LatestOptions) }),
  empty: ({ sources, options, now }) => !ordered(dataOf(sources), options as LatestOptions, now).length,
  urgent: ({ sources, options, now }) => {
    const first = ordered(dataOf(sources), options as LatestOptions, now)[0];
    return !!first && fresh(first, now);
  },
  viewMs: 60_000,
  tap: ({ sources, options, now, view }) => {
    const list = ordered(dataOf(sources), options as LatestOptions, now);
    if (list.length < 2) return { pass: true };
    const at = current(list, view, options as LatestOptions, now);
    const next = at ? list[at.i + 1] : list[1];
    return { view: next ? { key: next.key } : null };
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoData(now, locale) }, data: { photos: {} } }),
});

/** For the tests: where the parts of a message go in a box of this size. */
export const layoutOf = (box: { x: number; y: number; w: number; h: number }, o: PickOptions & CardOptions, m: Message) => cardLayout(box, o, { photo: !!m.photo, qr: !!(m.link ?? m.post) });
