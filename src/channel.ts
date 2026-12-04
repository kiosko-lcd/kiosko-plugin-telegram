/**
 * Public channels, read without an account from Telegram's own web preview
 * of them, `https://t.me/s/<channel>`: the page anyone's browser gets, with
 * the channel's latest posts (about twenty), their text, date, picture,
 * links and views. Only public channels have one; a private channel, a
 * group or a person has none (t.me sends the browser to a page without
 * posts), and the plugin says so.
 */
import { gistOf } from './deal.ts';
import { decodeEntities, richFromHtml, tidy } from './text.ts';
import type { Kept, Media } from './types.ts';

/** What the user typed, as a channel's @name, or why it can't be read. */
export type ChannelRef = { name: string } | { error: 'invite-link' | 'bad-name'; input: string };

/**
 * `chollometro`, `@chollometro`, `t.me/chollometro`, `https://t.me/s/chollometro`
 * or a post's link (`https://t.me/chollometro/90333`): all `chollometro`.
 * An invite link (`t.me/+…`, `t.me/joinchat/…`) is a private channel's.
 */
export function channelRef(input: string): ChannelRef {
  let s = input.trim();
  if (!s) return { error: 'bad-name', input };
  const url = /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/(.*)$/i.exec(s);
  if (url) {
    const path = url[1]!.split(/[?#]/)[0]!.split('/').filter(Boolean);
    if (path[0]?.startsWith('+') || path[0] === 'joinchat') return { error: 'invite-link', input };
    s = (path[0] === 's' ? path[1] : path[0]) ?? '';
  }
  s = s.replace(/^@/, '');
  // Telegram's public names: 5 to 32 letters, digits and underscores, starting with a letter (a few old ones are 4).
  if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s)) return { error: 'bad-name', input };
  return { name: s.toLowerCase() };
}

/** The address of a channel's web preview. */
export const previewUrl = (name: string) => `https://t.me/s/${encodeURIComponent(name)}`;

/** Where its pictures come from: Telegram's own picture servers, nothing else. */
export const PHOTO_HOSTS = ['cdn1.telesco.pe', 'cdn2.telesco.pe', 'cdn3.telesco.pe', 'cdn4.telesco.pe', 'cdn5.telesco.pe'];
export const photoUrlOk = (url: string): boolean => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && PHOTO_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
};

export interface ChannelPage {
  /** The channel's name as it shows (`Chollometro`). */
  title: string;
  messages: Kept[];
}

/** The matching `</div>` of the `<div` at `start`: the end of the element. */
function elementEnd(html: string, start: number): number {
  const re = /<div\b|<\/div>/gi;
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return html.length;
}

/** The inner HTML of the first `<div class="… name …">` in `html`. */
function divInner(html: string, className: RegExp): string | undefined {
  const re = /<div\b[^>]*class="([^"]*)"[^>]*>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (!className.test(m[1]!)) continue;
    const end = elementEnd(html, m.index);
    return html.slice(m.index + m[0].length, end - '</div>'.length);
  }
  return undefined;
}

const bgUrl = (html: string, cls: string): string | undefined => {
  const m = new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*style="[^"]*background-image:url\\('([^']+)'\\)`, 'i').exec(html);
  return m ? decodeEntities(m[1]!) : undefined;
};

const MEDIA: [RegExp, Media][] = [
  [/tgme_widget_message_photo_wrap/, 'photo'],
  [/tgme_widget_message_video_player|tgme_widget_message_roundvideo/, 'video'],
  [/tgme_widget_message_poll/, 'poll'],
  [/tgme_widget_message_voice/, 'voice'],
  [/tgme_widget_message_audio/, 'audio'],
  [/tgme_widget_message_document/, 'file'],
  [/tgme_widget_message_sticker/, 'sticker'],
  [/tgme_widget_message_location/, 'location'],
];

/** A short hash of a text, for cache file names (not for anything secret). */
export function shortHash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/**
 * The posts of a channel's web preview, oldest first as the page has them.
 * Service messages (a pinned post, a new photo) are left out, and so is
 * whatever the page doesn't say plainly: a post without a date or a number.
 * `null` when the page has no channel at all (not public, or no such name).
 */
export function parseChannelPage(html: string, name: string): ChannelPage | null {
  const header = /tgme_channel_info_header_title"[^>]*>\s*<span[^>]*>([^<]*)</i.exec(html)?.[1] ?? /<meta property="og:title" content="([^"]*)"/i.exec(html)?.[1];
  const parts = html.split(/<div class="tgme_widget_message_wrap\b/i).slice(1);
  if (!parts.length && !/tgme_channel_info\b/.test(html)) return null;
  const title = tidy(decodeEntities(header ?? '')) || name;
  const messages: Kept[] = [];
  for (const part of parts) {
    const head = /<div class="tgme_widget_message\b([^"]*)"[^>]*data-post="([^"/]+)\/(\d+)"/i.exec(part);
    if (!head || /\bservice_message\b/.test(head[1]!)) continue;
    const when = /<time[^>]*datetime="([^"]+)"/i.exec(part)?.[1];
    const at = when ? Date.parse(when) : NaN;
    if (!Number.isFinite(at)) continue;
    const handle = head[2]!;
    const id = head[3]!;
    const textHtml = divInner(part, /\bjs-message_text\b/) ?? '';
    const rich = richFromHtml(textHtml);
    const buttons = [...part.matchAll(/class="tgme_widget_message_inline_button\b[^"]*"[^>]*href="([^"]+)"/gi)].map((m) => decodeEntities(m[1]!));
    const gist = gistOf(rich, buttons);
    const photoUrl = ['tgme_widget_message_photo_wrap', 'tgme_widget_message_video_thumb', 'link_preview_image', 'link_preview_right_image'].map((c) => bgUrl(part, c)).find((u) => u && photoUrlOk(u));
    const media = rich.plain ? undefined : (MEDIA.find(([re]) => re.test(part))?.[1] ?? 'other');
    const views = /tgme_widget_message_views">([^<]+)</i.exec(part)?.[1];
    const meta = /tgme_widget_message_meta">([\s\S]*?)<a class="tgme_widget_message_date/i.exec(part)?.[1] ?? '';
    messages.push({
      key: `${handle.toLowerCase()}/${id}`,
      via: 'channel',
      chat: title,
      handle: handle.toLowerCase(),
      at,
      ...(/\bedited\b/i.test(meta) ? { edited: true } : {}),
      post: `https://t.me/${handle}/${id}`,
      ...gist,
      ...(photoUrl ? { photo: { key: `c-${shortHash(photoUrl)}`, url: photoUrl } } : {}),
      ...(media ? { media } : {}),
      ...(views ? { views: tidy(decodeEntities(views)) } : {}),
      text: rich.plain.length > 2000 ? rich.plain.slice(0, 2000) : rich.plain,
    });
  }
  return { title, messages };
}
