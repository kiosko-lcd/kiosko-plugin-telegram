/**
 * Telegram's Bot API, with a bot of the user's (its token from @BotFather):
 * the messages of the groups it is in, of the channels where it is an
 * administrator, and those sent to it directly. Read with `getUpdates`,
 * which hands each update over once: the plugin then is the bot's only
 * reader, so a bot that already has a webhook or another program reading it
 * can't be shared (Telegram answers 409, and the plugin says so rather than
 * take it over).
 *
 * The token goes only to api.telegram.org, in the address as the Bot API
 * asks; it never appears in an error, a log line or the data.
 */
import { gistOf } from './deal.ts';
import { richFromEntities, type Entity } from './text.ts';
import type { Kept, Media, Problem } from './types.ts';
import { AGENT } from './version.ts';

/** A bot's token as @BotFather gives it: digits, a colon, and 35 or so letters, digits, `-` and `_`. */
export const tokenOk = (token: string) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token);

/** Whatever looks like a token in a text, taken out (belt and braces: Telegram's descriptions don't carry it). */
export const redact = (s: string) => s.replace(/\d{5,}:[A-Za-z0-9_-]{30,}/g, '<token>').replace(/\/bot[^/\s]+/g, '/bot<token>');

export class BotError extends Error {
  readonly code: Problem['code'];
  readonly retryAt?: number;
  constructor(code: Problem['code'], message: string, retryAt?: number) {
    super(redact(message));
    this.name = 'BotError';
    this.code = code;
    if (retryAt !== undefined) this.retryAt = retryAt;
  }
}

export interface BotApi {
  call<T>(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<T>;
  /** A file the bot can see, by its `file_path` (from `getFile`), at most `maxBytes`. */
  download(filePath: string, maxBytes: number, signal?: AbortSignal): Promise<Buffer>;
}

/** The Bot API for one token, over `fetch` (the tests give their own). */
export function botApi(token: string, o: { fetch?: typeof fetch; now?: () => number } = {}): BotApi {
  const doFetch = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const reach = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await doFetch(url, { ...init, headers: { 'User-Agent': AGENT, ...(init.headers as Record<string, string>) } });
    } catch (err) {
      const e = err as { name?: string; cause?: { code?: string } };
      if (e?.name === 'AbortError' || e?.name === 'TimeoutError') throw new BotError('unreachable', 'api.telegram.org did not answer in time');
      throw new BotError('unreachable', `api.telegram.org can't be reached${e?.cause?.code ? ` (${e.cause.code})` : ''}`);
    }
  };
  return {
    async call<T>(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
      const res = await reach(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), ...(signal ? { signal } : {}) });
      let body: { ok?: boolean; result?: T; error_code?: number; description?: string; parameters?: { retry_after?: number } };
      try {
        body = (await res.json()) as typeof body;
      } catch {
        throw new BotError(res.status === 429 ? 'rate-limited' : 'answer', `api.telegram.org answered HTTP ${res.status}, not the Bot API's JSON`, res.status === 429 ? now() + 60_000 : undefined);
      }
      if (body?.ok) return body.result as T;
      throw errorOf(body?.error_code ?? res.status, String(body?.description ?? ''), body?.parameters?.retry_after, now());
    },
    async download(filePath: string, maxBytes: number, signal?: AbortSignal): Promise<Buffer> {
      const res = await reach(`https://api.telegram.org/file/bot${token}/${filePath.split('/').map(encodeURIComponent).join('/')}`, signal ? { signal } : {});
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new BotError('bot-error', `api.telegram.org answered HTTP ${res.status} for a picture`);
      }
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > maxBytes) {
        await res.body?.cancel().catch(() => undefined);
        throw new BotError('answer', `a picture of ${len} bytes, more than ${maxBytes}`);
      }
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length > maxBytes) throw new BotError('answer', `a picture of ${body.length} bytes, more than ${maxBytes}`);
      return body;
    },
  };
}

/** What Telegram's error means for the plugin, in words for the log and the editor. */
export function errorOf(code: number, description: string, retryAfter: number | undefined, now: number): BotError {
  const said = description ? `: ${description}` : '';
  if (code === 401 || code === 404) return new BotError('bad-token', `Telegram doesn't know this bot token (${code})`);
  if (code === 409 && /webhook/i.test(description)) return new BotError('webhook', `the bot has a webhook: another program receives its messages (409${said})`);
  if (code === 409) return new BotError('other-reader', `another program is reading this bot's messages (409${said})`);
  if (code === 429) return new BotError('rate-limited', `Telegram asked to wait${retryAfter ? ` ${retryAfter} s` : ''} (429)`, now + Math.max(1, retryAfter ?? 60) * 1000);
  return new BotError('bot-error', `the Bot API answered ${code}${said}`);
}

/* The Bot API's objects, as far as the plugin reads them (https://core.telegram.org/bots/api). */
interface TgChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  username?: string;
  first_name?: string;
}
interface TgPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}
export interface TgMessage {
  message_id: number;
  date: number;
  edit_date?: number;
  chat: TgChat;
  from?: { first_name?: string; is_bot?: boolean };
  sender_chat?: { title?: string };
  text?: string;
  entities?: Entity[];
  caption?: string;
  caption_entities?: Entity[];
  photo?: TgPhotoSize[];
  video?: { thumbnail?: TgPhotoSize };
  animation?: { thumbnail?: TgPhotoSize };
  document?: { thumbnail?: TgPhotoSize };
  poll?: unknown;
  audio?: unknown;
  voice?: unknown;
  sticker?: unknown;
  location?: unknown;
  video_note?: unknown;
  reply_markup?: { inline_keyboard?: { text?: string; url?: string }[][] };
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  channel_post?: TgMessage;
  edited_channel_post?: TgMessage;
}

/** What the plugin asks `getUpdates` for: messages and posts, new and edited; nothing else. */
export const ALLOWED_UPDATES = ['message', 'edited_message', 'channel_post', 'edited_channel_post'];

/** The picture to show of a message: the smallest at least 480 px wide or tall, else the largest. */
export function photoOf(m: TgMessage): TgPhotoSize | undefined {
  const sizes = m.photo?.length ? m.photo : [m.video?.thumbnail, m.animation?.thumbnail, m.document?.thumbnail].filter((x): x is TgPhotoSize => !!x);
  if (!sizes.length) return undefined;
  const sorted = [...sizes].sort((a, b) => Math.max(a.width, a.height) - Math.max(b.width, b.height));
  return sorted.find((s) => Math.max(s.width, s.height) >= 480) ?? sorted.at(-1);
}

/** A chat's name as it shows: its title, or a person's first name. */
export const chatName = (c: TgChat) => c.title || c.first_name || (c.username ? `@${c.username}` : String(c.id));

const mediaOf = (m: TgMessage): Media =>
  m.photo ? 'photo' : m.video || m.animation || m.video_note ? 'video' : m.poll ? 'poll' : m.voice ? 'voice' : m.audio ? 'audio' : m.document ? 'file' : m.sticker ? 'sticker' : m.location ? 'location' : 'other';

/** One of the bot's messages as the plugin keeps it; null for one it can't place. */
export function keptFromMessage(m: TgMessage | undefined, editedUpdate = false): Kept | null {
  if (!m || typeof m.message_id !== 'number' || typeof m.date !== 'number' || !m.chat || typeof m.chat.id !== 'number') return null;
  const text = m.text ?? m.caption ?? '';
  const rich = richFromEntities(text, m.entities ?? m.caption_entities);
  const buttons = (m.reply_markup?.inline_keyboard ?? []).flat().flatMap((b) => (typeof b?.url === 'string' ? [b.url] : []));
  const photo = photoOf(m);
  const group = m.chat.type === 'group' || m.chat.type === 'supergroup';
  const sender = group ? (m.sender_chat?.title ?? m.from?.first_name) : undefined;
  const photoKey = photo ? `b-${photo.file_unique_id.replace(/[^A-Za-z0-9_-]/g, '')}` : undefined;
  return {
    key: `bot:${m.chat.id}/${m.message_id}`,
    via: 'bot',
    chat: chatName(m.chat),
    ...(m.chat.username ? { handle: m.chat.username.toLowerCase(), post: `https://t.me/${m.chat.username}/${m.message_id}` } : {}),
    at: m.date * 1000,
    ...(m.edit_date || editedUpdate ? { edited: true } : {}),
    ...(sender ? { sender } : {}),
    ...gistOf(rich, buttons),
    ...(photo && photoKey ? { photo: { key: photoKey }, fileId: photo.file_id } : {}),
    ...(rich.plain ? {} : { media: mediaOf(m) }),
    text: rich.plain.length > 2000 ? rich.plain.slice(0, 2000) : rich.plain,
  };
}

/** The message an update carries, and whether it is an edit. */
export function messageOf(u: TgUpdate): { m: TgMessage; edited: boolean } | null {
  if (u.message) return { m: u.message, edited: false };
  if (u.channel_post) return { m: u.channel_post, edited: false };
  if (u.edited_message) return { m: u.edited_message, edited: true };
  if (u.edited_channel_post) return { m: u.edited_channel_post, edited: true };
  return null;
}
