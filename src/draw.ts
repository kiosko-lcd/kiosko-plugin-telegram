/**
 * Drawing and words the widgets share. Everything is sized from the box;
 * colours are the theme's, but for the QR code (black on white, as phones
 * read it) and the sample data's drawn pictures.
 */
import type { Graphics, Image, Localized, RenderContext } from '@kiosko/sdk';
import { discountOf } from './deal.ts';
import { money, percentOff } from './money.ts';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { Media, Message, Problem, TelegramData } from './types.ts';

export type Ctx = RenderContext<any, any>;
export type Box = { x: number; y: number; w: number; h: number };
type Font = { size: number; family: string };

/** The smallest text drawn, in px of the box: readable on a panel across the desk. */
export const MIN_PX = 11;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The source's data, if it has come. */
export const dataOf = (sources: Record<string, unknown> | undefined) => sources?.[SOURCE] as TelegramData | undefined;

/** Paints inside the box only. */
export function clipped(g: Graphics, box: Box, paint: () => void): void {
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  try {
    paint();
  } finally {
    g.restore();
  }
}

/** How far a character's ink reaches left of where it starts, right of where the next one starts, above and below the baseline, in px. */
interface Ink {
  left: number;
  right: number;
  ascent: number;
  descent: number;
}
const inks = new Map<string, Ink>();
/** Forgets what was measured: for a font registered again under the same name (as the kit's `clearTextCache`). */
export const clearInkCache = () => inks.clear();
function inkOf(g: Graphics, ch: string, font: string): Ink {
  const key = `${font}\n${ch}`;
  let ink = inks.get(key);
  if (!ink) {
    if (g.font !== font) g.font = font;
    const t = g.measureText(ch);
    ink = {
      left: Math.max(0, t.actualBoundingBoxLeft || 0),
      right: Math.max(0, (t.actualBoundingBoxRight || 0) - t.width),
      ascent: Math.max(0, t.actualBoundingBoxAscent || 0),
      descent: Math.max(0, t.actualBoundingBoxDescent || 0),
    };
    if (inks.size > 20_000) inks.clear();
    inks.set(key, ink);
  }
  return ink;
}

/**
 * How far to move a text so its ink stays between two edges: `lo` is the
 * least that keeps its start inside (negative: room to spare), `hi` the most
 * that keeps its end inside. Not at all when it is inside; when it can't fit
 * whole, its start (where it is read from) stays inside.
 */
const nudge = (lo: number, hi: number): number => (lo <= 0 && hi >= 0 ? 0 : lo > 0 ? lo : Math.max(hi, lo));

/**
 * The context with a drawing kit whose texts keep their ink inside the box.
 * The layout places text by its advance, from the box's edges; but a font's
 * glyphs can reach out of it (DejaVu Sans's «€» and «T» left of where they
 * start, an italic's last letter right of its end, an accent above), and
 * which font paints depends on the system: the tests and a panel on macOS
 * or Windows may not paint with Kiosko's own fonts. So lines are cut and
 * wrapped to fit by their ink, not only their advance, and a text whose
 * ink would still cross an edge of the box is moved in by as much, a pixel
 * or two.
 */
export function inkInside(ctx: Ctx): Ctx {
  const { kit, box } = ctx;
  type Opts = Parameters<typeof kit.drawTracked>[4];
  const fontOf = (o: Opts) => `${o.size}px "${o.family ?? ctx.theme.fonts.sans}"`;
  /** Its ink's width: the advance, and what the first character reaches left and the last right. */
  const inkWidth = (g: Graphics, text: string, o: Opts) => {
    const chars = [...text];
    if (!chars.length) return 0;
    return inkOf(g, chars[0]!, fontOf(o)).left + kit.measureTracked(g, text, o) + inkOf(g, chars.at(-1)!, fontOf(o)).right;
  };
  /** Fitted again, narrower by what the ink reaches past `maxW`, until it fits (a few tries; usually one). */
  const fitInk = <T>(fit: (w: number) => T, widest: (got: T) => number, maxW: number): T => {
    let got = fit(maxW);
    for (let w = maxW, i = 0; i < 3; i++) {
      const over = widest(got) - maxW;
      if (over <= 0 || w - Math.ceil(over) <= 0) break;
      w -= Math.ceil(over);
      got = fit(w);
    }
    return got;
  };
  const truncate: typeof kit.truncate = (g, text, maxW, o) => fitInk((w) => kit.truncate(g, text, w, o), (t) => inkWidth(g, t, o), maxW);
  const wrapLines: typeof kit.wrapLines = (g, text, maxW, maxLines, o) =>
    fitInk((w) => kit.wrapLines(g, text, w, maxLines, o), (lines) => Math.max(0, ...lines.map((l) => inkWidth(g, l, o))), maxW);
  const drawTracked: typeof kit.drawTracked = (g, text, x, y, o) => {
    const chars = [...text];
    if (!chars.length) return kit.drawTracked(g, text, x, y, o);
    const font = fontOf(o);
    const total = kit.measureTracked(g, text, o);
    const start = o.align === 'right' ? x - total : o.align === 'center' ? x - total / 2 : x;
    const left = start - inkOf(g, chars[0]!, font).left;
    const right = start + total + inkOf(g, chars.at(-1)!, font).right;
    let ascent = 0;
    let descent = 0;
    for (const ch of new Set(chars)) {
      const ink = inkOf(g, ch, font);
      ascent = Math.max(ascent, ink.ascent);
      descent = Math.max(descent, ink.descent);
    }
    const dx = nudge(Math.ceil(box.x - left), Math.floor(box.x + box.w - right));
    const dy = nudge(Math.ceil(box.y - y + ascent), Math.floor(box.y + box.h - y - descent));
    return kit.drawTracked(g, text, x + dx, y + dy, o);
  };
  return { ...ctx, kit: { ...kit, drawTracked, truncate, wrapLines } };
}

export const widthOf = (ctx: Pick<Ctx, 'kit'>, g: Graphics, text: string, font: Font) => ctx.kit.measureTracked(g, text, font);

/** The largest size, up to `font.size`, at which `text` fits in `maxW` (never under `min`). */
export function fitText(ctx: Pick<Ctx, 'kit'>, g: Graphics, text: string, maxW: number, font: Font, min = MIN_PX): number {
  const w = ctx.kit.measureTracked(g, text, { ...font, size: 100 });
  let size = w > 0 ? Math.min(font.size, Math.floor((100 * maxW) / w)) : font.size;
  while (size > min && ctx.kit.measureTracked(g, text, { ...font, size }) > maxW) size--;
  return Math.max(min, size);
}

/** Line height for a size: taller for Chinese, whose characters fill their square. */
export const lineHeight = (locale: string, size: number) => Math.round(/^zh/i.test(locale) ? Math.max(size * 1.42, size + 6) : size * 1.3);

export const T = {
  from: L('from', 'desde', 'ab', '起', '起'),
  free: L('Free', 'Gratis', 'Gratis', '免费', '免費'),
  soldOut: L('Sold out', 'Agotado', 'Ausverkauft', '已售罄', '已售罄'),
  edited: L('edited', 'editado', 'bearbeitet', '已编辑', '已編輯'),
  addChannels: L('Add channels in Settings → Data sources → Telegram', 'Añade canales en Ajustes → Fuentes de datos → Telegram', 'Kanäle unter Einstellungen → Datenquellen → Telegram hinzufügen', '在 设置 → 数据源 → Telegram 中添加频道', '在 設定 → 資料來源 → Telegram 中新增頻道'),
  nothing: L('No messages with your keywords', 'Ningún mensaje con tus palabras clave', 'Keine Nachrichten mit deinen Stichwörtern', '没有符合关键词的消息', '沒有符合關鍵字的訊息'),
  nothingYet: L('No messages yet', 'Aún no hay mensajes', 'Noch keine Nachrichten', '暂无消息', '尚無訊息'),
  noWatched: L('Nothing you watch for, for now', 'Nada de lo que vigilas, por ahora', 'Noch nichts, worauf du achtest', '暂无你关注的消息', '暫無你關注的訊息'),
};

const MEDIA: Record<Media, Localized> = {
  photo: L('Photo', 'Foto', 'Foto', '图片', '相片'),
  video: L('Video', 'Vídeo', 'Video', '视频', '影片'),
  poll: L('Poll', 'Encuesta', 'Umfrage', '投票', '投票'),
  file: L('File', 'Archivo', 'Datei', '文件', '檔案'),
  audio: L('Audio', 'Audio', 'Audio', '音频', '音訊'),
  voice: L('Voice message', 'Mensaje de voz', 'Sprachnachricht', '语音消息', '語音訊息'),
  sticker: L('Sticker', 'Sticker', 'Sticker', '贴纸', '貼圖'),
  location: L('Location', 'Ubicación', 'Standort', '位置', '位置'),
  other: L('Message', 'Mensaje', 'Nachricht', '消息', '訊息'),
};

/** What a message is called on the panel: its headline, or what it carries. */
export const titleOf = (ctx: Pick<Ctx, 't'>, m: Message) => m.title || m.detail || ctx.t(MEDIA[m.media ?? 'other']);

/** The price as shown, in the reader's language: `549 €`, `desde 9,99 €` (`¥79起`), `Gratis`; null with none. */
export function priceText(ctx: Pick<Ctx, 't' | 'locale'>, m: Message): string | null {
  if (m.free && !m.price) return ctx.t(T.free);
  if (!m.price) return null;
  const p = money(ctx.locale, m.price);
  if (!m.from) return p;
  return /^zh/i.test(ctx.locale) ? `${p}${ctx.t(T.from)}` : `${ctx.t(T.from)} ${p}`;
}

/** The price before, written as the price is. */
export const wasText = (ctx: Pick<Ctx, 'locale'>, m: Message): string | null => (m.was ? money(ctx.locale, m.was) : null);

/** `-38 %` (`-38%` in English), when the old price is known. */
export const discountText = (ctx: Pick<Ctx, 'locale'>, m: Message) => {
  const d = discountOf(m);
  return d && d > 0 && d < 100 ? percentOff(ctx.locale, d) : null;
};

/** Where a message comes from and when: `Chollometro · 5 min ago`, the sender first in a group. */
export function metaText(ctx: Pick<Ctx, 'fmt' | 't'>, m: Message, o: { ago?: boolean; chat?: boolean } = {}): string {
  const parts: string[] = [];
  if (o.chat !== false) parts.push(m.sender ? `${m.chat} · ${m.sender}` : m.chat);
  if (o.ago !== false) parts.push(ctx.fmt.ago(m.at));
  return parts.join(' · ');
}

const PROBLEM: Record<Problem['code'], Localized> = {
  'not-public': L('{what} isn’t a public channel', '{what} no es un canal público', '{what} ist kein öffentlicher Kanal', '{what} 不是公开频道', '{what} 不是公開頻道'),
  'invite-link': L('Invite links are private channels’: only public ones can be read', 'Los enlaces de invitación son de canales privados: solo se leen los públicos', 'Einladungslinks gehören zu privaten Kanälen: nur öffentliche sind lesbar', '邀请链接属于私有频道：只能读取公开频道', '邀請連結屬於私人頻道：只能讀取公開頻道'),
  'bad-name': L('“{what}” isn’t a channel name', '«{what}» no es un nombre de canal', '„{what}“ ist kein Kanalname', '“{what}”不是频道名称', '「{what}」不是頻道名稱'),
  'rate-limited': L('Telegram asked to wait a while', 'Telegram ha pedido esperar un rato', 'Telegram bittet um eine Pause', 'Telegram 要求稍候', 'Telegram 要求稍候'),
  unreachable: L('Telegram can’t be reached', 'No se llega a Telegram', 'Telegram ist nicht erreichbar', '无法连接 Telegram', '無法連線到 Telegram'),
  answer: L('Telegram answered something unexpected', 'Telegram ha respondido algo inesperado', 'Telegram hat unerwartet geantwortet', 'Telegram 返回了意外内容', 'Telegram 回傳了非預期的內容'),
  'bad-token': L('The bot token isn’t valid', 'El token del bot no es válido', 'Das Bot-Token ist ungültig', '机器人令牌无效', '機器人權杖無效'),
  webhook: L('The bot has a webhook: use a bot just for Kiosko', 'El bot tiene un webhook: usa un bot solo para Kiosko', 'Der Bot hat einen Webhook: nutze einen eigenen Bot für Kiosko', '该机器人已设置 webhook：请为 Kiosko 单独使用一个机器人', '該機器人已設定 webhook：請為 Kiosko 單獨使用一個機器人'),
  'other-reader': L('Another program reads this bot: use a bot just for Kiosko', 'Otro programa lee este bot: usa un bot solo para Kiosko', 'Ein anderes Programm liest diesen Bot: nutze einen eigenen Bot für Kiosko', '另一个程序正在读取该机器人：请为 Kiosko 单独使用一个机器人', '另一個程式正在讀取該機器人：請為 Kiosko 單獨使用一個機器人'),
  'bot-error': L('The bot can’t be read now', 'No se puede leer el bot ahora', 'Der Bot ist gerade nicht lesbar', '暂时无法读取机器人', '暫時無法讀取機器人'),
};

export const problemText = (ctx: Pick<Ctx, 't'>, p: Problem) => ctx.t(PROBLEM[p.code]).replace('{what}', p.what);

/** What an empty widget says: how to start, what is wrong, or that nothing passes the keywords. */
export function emptyText(ctx: Pick<Ctx, 't'>, data: TelegramData | undefined, onlyWatched = false): string {
  if (data && !data.configured) return ctx.t(T.addChannels);
  if (data?.problems.length && !data.messages.length) return problemText(ctx, data.problems[0]!);
  if (onlyWatched) return ctx.t(T.noWatched);
  return ctx.t(data?.messages.length ? T.nothing : T.nothingYet);
}

/** A line through a text drawn at (x, baseline y) `w` wide: an old price. */
export function strike(g: Graphics, x: number, y: number, w: number, size: number, color: string): void {
  g.fillStyle = color;
  const x0 = Math.round(x);
  g.fillRect(x0, Math.round(y - size * 0.32), Math.round(x + w) - x0, Math.max(1, Math.round(size / 12)));
}

/** A picture cropped to fill the box, kept centred (a little above the middle for tall ones, where faces and products are). */
export function drawCover(g: Graphics, img: Image, box: Box): void {
  const iw = img.width;
  const ih = img.height;
  if (!iw || !ih || box.w <= 0 || box.h <= 0) return;
  const scale = Math.max(box.w / iw, box.h / ih);
  const sw = box.w / scale;
  const sh = box.h / scale;
  const sx = (iw - sw) / 2;
  const sy = ih > iw ? (ih - sh) * 0.35 : (ih - sh) / 2;
  g.drawImage(img, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
}

/**
 * Where a picture goes in the box when shown whole: as big as fits, centred.
 * Deal channels' pictures are product shots on white, often with the
 * channel's name on them: cropped, the product goes. When it would fill
 * nearly all of the box anyway, it fills it (cropped a little).
 */
export function containRect(img: Pick<Image, 'width' | 'height'>, box: Box): Box | null {
  const iw = img.width;
  const ih = img.height;
  if (!iw || !ih || box.w <= 0 || box.h <= 0) return null;
  const scale = Math.min(box.w / iw, box.h / ih);
  const w = iw * scale;
  const h = ih * scale;
  if (w >= box.w * 0.9 && h >= box.h * 0.9) return box;
  return { x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w: Math.round(w), h: Math.round(h) };
}

/* ---------- the sample data's pictures ---------- */

const rr = (g: Graphics, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
};

/** A product shot for the sample messages (`demo:headphones`…), drawn: the gallery has no network. */
export function drawDemoPhoto(g: Graphics, kind: string, box: Box): void {
  const { x, y, w, h } = box;
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const bg = g.createLinearGradient(x, y, x, y + h);
  const [top, bottom] = kind === 'laptop' ? ['#cfd8e3', '#9fb0c4'] : kind === 'shoe' ? ['#efe7da', '#d9cdb9'] : kind === 'bricks' ? ['#f6e7b0', '#e8cf72'] : ['#d9dde4', '#b4bcc8'];
  bg.addColorStop(0, top);
  bg.addColorStop(1, bottom);
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);
  g.save();
  if (kind === 'headphones') {
    g.strokeStyle = '#23262b';
    g.lineWidth = s * 0.07;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy + s * 0.05, s * 0.3, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    g.fillStyle = '#2d3138';
    for (const dx of [-1, 1]) {
      rr(g, cx + dx * s * 0.3 - s * 0.09, cy - s * 0.02, s * 0.18, s * 0.3, s * 0.07);
      g.fill();
    }
    g.fillStyle = '#4a5059';
    for (const dx of [-1, 1]) {
      rr(g, cx + dx * s * 0.3 - s * 0.05, cy + s * 0.03, s * 0.1, s * 0.2, s * 0.04);
      g.fill();
    }
  } else if (kind === 'laptop') {
    g.fillStyle = '#2f3540';
    rr(g, cx - s * 0.32, cy - s * 0.26, s * 0.64, s * 0.42, s * 0.03);
    g.fill();
    const screen = g.createLinearGradient(cx - s * 0.3, cy - s * 0.24, cx + s * 0.3, cy + s * 0.14);
    screen.addColorStop(0, '#3d7bd9');
    screen.addColorStop(1, '#7e5bd6');
    g.fillStyle = screen;
    g.fillRect(cx - s * 0.29, cy - s * 0.235, s * 0.58, s * 0.37);
    g.fillStyle = '#c3c9d2';
    g.beginPath();
    g.moveTo(cx - s * 0.4, cy + s * 0.2);
    g.lineTo(cx + s * 0.4, cy + s * 0.2);
    g.lineTo(cx + s * 0.34, cy + s * 0.16);
    g.lineTo(cx - s * 0.34, cy + s * 0.16);
    g.closePath();
    g.fill();
  } else if (kind === 'shoe') {
    g.fillStyle = '#f4f4f2';
    rr(g, cx - s * 0.38, cy + s * 0.1, s * 0.76, s * 0.1, s * 0.05);
    g.fill();
    g.fillStyle = '#2b6fd6';
    g.beginPath();
    g.moveTo(cx - s * 0.36, cy + s * 0.11);
    g.lineTo(cx - s * 0.3, cy - s * 0.12);
    g.quadraticCurveTo(cx - s * 0.18, cy - s * 0.2, cx - s * 0.06, cy - s * 0.12);
    g.quadraticCurveTo(cx + s * 0.1, cy - s * 0.02, cx + s * 0.3, cy + s * 0.01);
    g.quadraticCurveTo(cx + s * 0.4, cy + s * 0.05, cx + s * 0.37, cy + s * 0.11);
    g.closePath();
    g.fill();
    g.strokeStyle = '#f4f4f2';
    g.lineWidth = s * 0.015;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(cx - s * 0.12 + i * s * 0.05, cy - s * 0.1 + i * s * 0.025);
      g.lineTo(cx - s * 0.06 + i * s * 0.05, cy - s * 0.04 + i * s * 0.025);
      g.stroke();
    }
  } else if (kind === 'bricks') {
    const brick = (bx: number, by: number, cols: number, color: string) => {
      const u = s * 0.11;
      g.fillStyle = color;
      rr(g, bx, by, cols * u, u * 0.9, u * 0.08);
      g.fill();
      for (let i = 0; i < cols; i++) {
        rr(g, bx + i * u + u * 0.2, by - u * 0.2, u * 0.6, u * 0.24, u * 0.06);
        g.fill();
      }
    };
    brick(cx - s * 0.33, cy + s * 0.08, 4, '#d23b2f');
    brick(cx + s * 0.02, cy + s * 0.08, 3, '#2a5fc4');
    brick(cx - s * 0.2, cy - s * 0.06, 3, '#f2b705');
    brick(cx - s * 0.04, cy - s * 0.2, 2, '#2f9e55');
  }
  g.restore();
}
