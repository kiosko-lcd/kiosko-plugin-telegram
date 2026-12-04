/**
 * `telegram/messages`: the latest messages of the public channels the user
 * names, and of the chats a bot of theirs is in, kept to the keywords they
 * set, with the watched ones marked; and the alerts for those watched ones.
 * Channels are read from their web preview (t.me/s), each at most every
 * five minutes whatever the interval; the bot through the Bot API.
 */
import * as sdk from '@kiosko/sdk';
import { defineSource, matchFilter, t, type Alert, type Localized } from '@kiosko/sdk';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { botApi, BotError, tokenOk, type BotApi } from './bot.ts';
import { channelRef } from './channel.ts';
import { discountOf } from './deal.ts';
import { demoData } from './demo.ts';
import { L, LANGUAGES } from './i18n.ts';
import { money, percentOff } from './money.ts';
import { parseKeywords, passes, watched } from './keywords.ts';
import { botState, channelState, http, photoDir, photoFile, prunePhotos, saveBot, type StoreEnv } from './store.ts';
import type { ChatInfo, Kept, Message, Problem, TelegramData } from './types.ts';

export const SOURCE = 'telegram/messages';
const can = (c: string) => !!(sdk as { hasCapability?: (c: string) => boolean }).hasCapability?.(c);

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** Messages handed to the widgets, newest first. */
export const MAX_MESSAGES = 60;
/** Channels read, at most. */
export const MAX_CHANNELS = 20;
/** A watched message raises an alert while it is this new. */
export const ALERT_WINDOW_MS = 60 * MIN;
/** Pictures of the bot's messages downloaded in one read, at most, and their largest size. */
const BOT_PHOTOS_PER_READ = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export const messagesOptions = t.object({
  channels: t.list(t.string({ placeholder: 'chollometro, https://t.me/…' }), {
    filter: true,
    max: MAX_CHANNELS,
    label: L('Public channels', 'Canales públicos', 'Öffentliche Kanäle', '公开频道', '公開頻道'),
    help: L(
      'Their names or links, comma-separated (chollometro, @chollometro, https://t.me/chollometro). Only public channels: they are read from the page Telegram shows anyone at t.me/s/<name>, with no account, at most every 5 minutes.',
      'Sus nombres o enlaces, separados por comas (chollometro, @chollometro, https://t.me/chollometro). Solo canales públicos: se leen de la página que Telegram enseña a cualquiera en t.me/s/<nombre>, sin cuenta, como mucho cada 5 minutos.',
      'Ihre Namen oder Links, durch Kommas getrennt (chollometro, @chollometro, https://t.me/chollometro). Nur öffentliche Kanäle: Sie werden von der Seite gelesen, die Telegram allen unter t.me/s/<Name> zeigt, ohne Konto, höchstens alle 5 Minuten.',
      '频道名称或链接，用逗号分隔（chollometro、@chollometro、https://t.me/chollometro）。仅限公开频道：从 Telegram 向所有人展示的 t.me/s/<名称> 页面读取，无需账号，最多每 5 分钟一次。',
      '頻道名稱或連結，以逗號分隔（chollometro、@chollometro、https://t.me/chollometro）。僅限公開頻道：從 Telegram 向所有人展示的 t.me/s/<名稱> 頁面讀取，無需帳號，最多每 5 分鐘一次。',
    ),
  }),
  botToken: t.string({
    secret: true,
    label: L('Bot token (optional)', 'Token de bot (opcional)', 'Bot-Token (optional)', '机器人令牌（可选）', '機器人權杖（選填）'),
    help: L(
      'For groups and chats: a bot of your own, made with @BotFather, added to them. It reads the groups it is in, the channels where it is an administrator and the messages sent to it. Use a bot only for this: the plugin becomes the only program reading its messages.',
      'Para grupos y chats: un bot tuyo, creado con @BotFather y añadido a ellos. Lee los grupos donde está, los canales donde es administrador y los mensajes que le mandan. Usa un bot solo para esto: el plugin pasa a ser el único programa que lee sus mensajes.',
      'Für Gruppen und Chats: ein eigener Bot, mit @BotFather erstellt und dort hinzugefügt. Er liest die Gruppen, in denen er ist, die Kanäle, in denen er Administrator ist, und die Nachrichten an ihn. Nutze einen Bot nur dafür: Das Plugin wird das einzige Programm, das seine Nachrichten liest.',
      '用于群组和聊天：你自己用 @BotFather 创建并加入其中的机器人。它读取所在群组、担任管理员的频道以及发给它的消息。请专门为此使用一个机器人：插件将成为唯一读取其消息的程序。',
      '用於群組和聊天：你自己用 @BotFather 建立並加入其中的機器人。它讀取所在群組、擔任管理員的頻道以及傳給它的訊息。請專門為此使用一個機器人：外掛將成為唯一讀取其訊息的程式。',
    ),
  }),
  botChats: t.filter({
    choices: { source: SOURCE, list: 'botChats' },
    label: L('Bot chats', 'Chats del bot', 'Chats des Bots', '机器人聊天', '機器人聊天'),
    help: L(
      'Empty: every chat the bot is in. Chat titles or @names, comma-separated; * matches anything, a leading ! leaves out.',
      'Vacío: todos los chats donde está el bot. Títulos o @nombres, separados por comas; * vale por cualquier cosa y un ! delante excluye.',
      'Leer: alle Chats, in denen der Bot ist. Chat-Titel oder @Namen, durch Kommas getrennt; * steht für beliebigen Text, ein vorangestelltes ! schließt aus.',
      '留空：机器人所在的全部聊天。聊天标题或 @名称，用逗号分隔；* 匹配任意内容，开头加 ! 表示排除。',
      '留空：機器人所在的全部聊天。聊天標題或 @名稱，以逗號分隔；* 可比對任何內容，開頭加 ! 表示排除。',
    ),
  }),
  keywords: t.list(t.string({ placeholder: 'ssd, portátil, -funda' }), {
    filter: true,
    label: L('Keywords', 'Palabras clave', 'Stichwörter', '关键词', '關鍵字'),
    help: L(
      'Empty: every message. Words looked for in the message, comma-separated: a message stays if it has any; a leading - leaves out the ones that have it (lego, -duplo). Case and accents don’t matter, and a word matches at the start of a word (ssd finds «SSDs»).',
      'Vacío: todos los mensajes. Palabras que se buscan en el mensaje, separadas por comas: queda el mensaje que tenga alguna; un - delante deja fuera los que la tengan (lego, -duplo). Da igual mayúsculas y tildes, y la palabra casa al principio de palabra (ssd encuentra «SSDs»).',
      'Leer: alle Nachrichten. Wörter, die in der Nachricht gesucht werden, durch Kommas getrennt: Eine Nachricht bleibt, wenn sie eines davon enthält; ein vorangestelltes - schließt die aus, die es enthalten (lego, -duplo). Groß-/Kleinschreibung und Akzente egal; ein Wort passt am Wortanfang (ssd findet „SSDs“).',
      '留空：全部消息。在消息中查找的词，用逗号分隔：含有其中任一词的消息会保留；开头加 - 则排除含有该词的消息（lego, -duplo）。不区分大小写和重音。',
      '留空：全部訊息。在訊息中尋找的詞，以逗號分隔：含有其中任一詞的訊息會保留；開頭加 - 則排除含有該詞的訊息（lego, -duplo）。不分大小寫與重音。',
    ),
  }),
  watchWords: t.list(t.string({ placeholder: 'lavavajillas, -reacondicionado' }), {
    filter: true,
    label: L('Tell me about', 'Avisarme de', 'Melde mir', '提醒我', '提醒我'),
    help: L(
      'Words you watch for, written like the keywords. A new message with one of them is marked, keeps the latest-message tile and raises an alert on the screens (with a chime on those with sound) while it is less than an hour old. Not for messages marked sold out.',
      'Palabras que vigilas, escritas como las palabras clave. Un mensaje nuevo con alguna se marca, se queda la tesela del último mensaje y da un aviso en las pantallas (con un timbre en las que tienen sonido) mientras tenga menos de una hora. No en los marcados como agotados.',
      'Wörter, auf die du achtest, geschrieben wie die Stichwörter. Eine neue Nachricht mit einem davon wird markiert, behält die Kachel der neuesten Nachricht und löst auf den Bildschirmen einen Hinweis aus (mit Klang, wo es Ton gibt), solange sie jünger als eine Stunde ist. Nicht bei als ausverkauft markierten.',
      '你关注的词，写法与关键词相同。含有其中任一词的新消息会被标记、占用最新消息方块，并在一小时内于屏幕上发出提醒（有声音的屏幕会响铃）。已标记售罄的消息除外。',
      '你關注的詞，寫法與關鍵字相同。含有其中任一詞的新訊息會被標記、占用最新訊息方塊，並在一小時內於螢幕上發出提醒（有聲音的螢幕會響鈴）。已標記售罄的訊息除外。',
    ),
  }),
  maxAgeMs: t.duration({
    default: 2 * DAY,
    min: 0,
    label: L('Hide messages older than', 'Ocultar mensajes de hace más de', 'Nachrichten ausblenden, die älter sind als', '隐藏早于此时间的消息', '隱藏早於此時間的訊息'),
    help: L('0: as many as each channel shows (about the last 20) and the bot keeps (3 days).', '0: tantos como enseñe cada canal (unos 20 últimos) y guarde el bot (3 días).', '0: so viele, wie jeder Kanal zeigt (etwa die letzten 20) und der Bot behält (3 Tage).', '0：每个频道显示的全部（约最近 20 条）及机器人保留的（3 天）。', '0：每個頻道顯示的全部（約最近 20 則）及機器人保留的（3 天）。'),
  }),
});

export type MessagesOptions = { channels: string[]; botToken: string; botChats: string[]; keywords: string[]; watchWords: string[]; maxAgeMs: number };

export interface ReadEnv {
  cacheDir: string;
  now: number;
  signal?: AbortSignal;
  /** The polite client for t.me (the tests give a recorded one). */
  http?: StoreEnv['http'];
  /** The Bot API for a token (the tests give a recorded one). */
  bot?: (token: string) => BotApi;
  log?: (msg: string) => void;
}

/** What the plugin said last about each channel and the bot, to log a problem once, when it changes. */
const said = new Map<string, string>();
/** Forgets what was logged (the tests start each one afresh). */
export const forgetLog = () => said.clear();

/** Plain data for the widgets: without the text kept for filtering, nor a picture still to download. */
function shown(k: Kept, watch: boolean): Message {
  const { text: _text, fileId: _fileId, ...m } = k;
  return watch ? { ...m, watched: true } : m;
}

/** The text keywords are looked for in. */
const searchable = (k: Kept) => `${k.title}\n${k.detail ?? ''}\n${k.text}`;

/** A bot chat matches the filter by its title, its @name or its id. */
const chatPasses = (k: Kept, filter: readonly string[]) => k.via !== 'bot' || matchFilter([k.chat, ...(k.handle ? [`@${k.handle}`, k.handle] : []), k.key.slice(4).split('/')[0]!], filter);

/** The source's read, with what it reads from injected (the tests give recorded answers). */
export async function readMessages(o: MessagesOptions, env: ReadEnv): Promise<TelegramData> {
  const problems: Problem[] = [];
  const chats: ChatInfo[] = [];
  const kept: Kept[] = [];
  const names: string[] = [];
  for (const input of (o.channels ?? []).flatMap((c) => String(c).split(/[,\s]+/)).filter(Boolean)) {
    const ref = channelRef(input);
    if ('error' in ref) {
      problems.push({ what: input, code: ref.error, message: ref.error === 'invite-link' ? `${input} is a private channel's invite link: only public channels can be read without an account` : `${input} is not a channel's name or link` });
      continue;
    }
    if (!names.includes(ref.name) && names.length < MAX_CHANNELS) names.push(ref.name);
  }
  const store: StoreEnv = { cacheDir: env.cacheDir, now: env.now, http: env.http ?? http(), ...(env.signal ? { signal: env.signal } : {}) };
  // One channel at a time: a handful of requests every five minutes at most, never a burst.
  for (const name of names) {
    const st = await channelState(name, store);
    chats.push({ value: name, label: st.title ?? name, via: 'channel' });
    if (st.problem) problems.push(st.problem);
    kept.push(...st.messages);
  }
  const token = (o.botToken ?? '').trim();
  let bot: { token: string; api: BotApi; st: Awaited<ReturnType<typeof botState>> } | undefined;
  if (token && !tokenOk(token)) problems.push({ what: 'bot', code: 'bad-token', message: 'the bot token is not written like one (digits, a colon, then letters and digits)' });
  else if (token) {
    const api = (env.bot ?? ((tk: string) => botApi(tk)))(token);
    const st = await botState(token, api, { cacheDir: env.cacheDir, now: env.now, ...(env.signal ? { signal: env.signal } : {}) });
    bot = { token, api, st };
    if (st.problem) problems.push(st.problem);
    for (const c of st.chats) chats.push({ value: c.username ? `@${c.username}` : c.name, label: c.username ? `${c.name} (@${c.username})` : c.name, via: 'bot' });
    kept.push(...st.messages.filter((m) => chatPasses(m, o.botChats ?? [])));
  }

  const kw = parseKeywords(o.keywords);
  const wk = parseKeywords(o.watchWords);
  const maxAge = o.maxAgeMs > 0 ? o.maxAgeMs : Infinity;
  const seen = new Set<string>();
  const out = kept
    .filter((k) => !seen.has(k.key) && seen.add(k.key) && env.now - k.at <= maxAge && passes(searchable(k), kw))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_MESSAGES);

  if (bot) await fetchBotPhotos(bot, out, env);
  void prunePhotos(env.cacheDir, env.now);

  for (const p of problems) {
    const line = `${p.what}: ${p.message}`;
    if (said.get(p.what) !== line) env.log?.(line);
    said.set(p.what, line);
  }
  for (const what of [...said.keys()]) if (!problems.some((p) => p.what === what)) said.delete(what);

  return {
    messages: out.map((k) => shown(k, watched(searchable(k), wk))),
    chats,
    problems,
    configured: names.length > 0 || !!token,
    at: env.now,
  };
}

/** The pictures of the newest bot messages shown, downloaded into the cache (the token stays here, never in the data). */
async function fetchBotPhotos(bot: { token: string; api: BotApi; st: Awaited<ReturnType<typeof botState>> }, shownNow: Kept[], env: ReadEnv): Promise<void> {
  let n = 0;
  let changed = false;
  for (const k of shownNow) {
    if (k.via !== 'bot' || !k.fileId || !k.photo || n >= BOT_PHOTOS_PER_READ) continue;
    const file = photoFile(env.cacheDir, k.photo.key);
    const stored = bot.st.messages.find((m) => m.key === k.key);
    if (!existsSync(file)) {
      n++;
      try {
        const f = await bot.api.call<{ file_path?: string; file_size?: number }>('getFile', { file_id: k.fileId }, env.signal);
        if (!f?.file_path || (f.file_size ?? 0) > MAX_PHOTO_BYTES) throw new BotError('answer', 'no picture to download');
        const bytes = await bot.api.download(f.file_path, MAX_PHOTO_BYTES, env.signal);
        await mkdir(photoDir(env.cacheDir), { recursive: true, mode: 0o700 });
        await writeFile(file, bytes, { mode: 0o600 });
      } catch {
        continue; // tried again on the next read
      }
    }
    if (stored) delete stored.fileId;
    changed = true;
  }
  if (changed) await saveBot(bot.token, bot.st, env.cacheDir);
}

/** The price line of an alert, in each language: `329 € (449 €) · -27 %`; none for a free one or one without a price. */
function priceLine(m: Message): Localized | undefined {
  if (m.free || !m.price) return undefined;
  const off = discountOf(m);
  const line = (locale: string) => `${m.from ? '≥ ' : ''}${money(locale, m.price!)}${m.was ? ` (${money(locale, m.was)})` : ''}${off ? ` · ${percentOff(locale, off)}` : ''}`;
  return { en: line('en'), ...Object.fromEntries(LANGUAGES.map((l) => [l, line(l)])) };
}

const BOT_GROUP = L('Bot chats', 'Chats del bot', 'Chats des Bots', '机器人聊天', '機器人聊天');
const CHANNELS_GROUP = L('Channels', 'Canales', 'Kanäle', '频道', '頻道');
const FREE = L('Free', 'Gratis', 'Gratis', '免费', '免費');

/** Alerts for the watched messages of the last hour, newest first, at most five. */
export function alertsOf(data: TelegramData | undefined, now: number): Alert[] {
  return (data?.messages ?? [])
    .filter((m) => m.watched && !m.soldOut && now - m.at < ALERT_WINDOW_MS && now - m.at > -10 * MIN)
    .slice(0, 5)
    .map((m) => {
      const price = priceLine(m);
      return {
        id: m.key,
        level: 'info' as const,
        title: m.title || m.detail || m.chat,
        ...(m.free ? { text: FREE } : price ? { text: price } : {}),
        ...(m.title && m.detail ? { detail: m.detail } : {}),
        source: m.chat,
        icon: 'bell-ring',
        ttlMs: 30 * MIN,
        sound: 'chime' as const,
      };
    });
}

export const messages = defineSource({
  id: 'messages',
  name: L('Telegram', 'Telegram', 'Telegram', 'Telegram', 'Telegram'),
  description: L(
    'The latest messages of public Telegram channels, read from their public web preview with no account, and of the chats a bot of yours is in; kept to your keywords, with the ones you watch for marked and alerted.',
    'Los últimos mensajes de canales públicos de Telegram, leídos de su vista web pública sin cuenta, y de los chats donde está un bot tuyo; filtrados por tus palabras clave, con los que vigilas marcados y avisados.',
    'Die neuesten Nachrichten öffentlicher Telegram-Kanäle, ohne Konto aus ihrer öffentlichen Webvorschau gelesen, und der Chats, in denen ein eigener Bot ist; nach deinen Stichwörtern gefiltert, die beobachteten markiert und gemeldet.',
    '公开 Telegram 频道的最新消息（无需账号，从其公开网页预览读取），以及你自己的机器人所在聊天的消息；按你的关键词筛选，关注的消息会被标记并提醒。',
    '公開 Telegram 頻道的最新訊息（無需帳號，從其公開網頁預覽讀取），以及你自己的機器人所在聊天的訊息；依你的關鍵字篩選，關注的訊息會被標記並提醒。',
  ),
  options: messagesOptions,
  profiles: can('profiles'),
  background: true,
  intervalMs: 5 * MIN,
  minIntervalMs: MIN,
  timeoutMs: 60_000,
  choices: {
    chats: (data: TelegramData, ctx) => (data?.chats ?? []).map((c) => ({ value: c.value, label: c.label, group: ctx.t(c.via === 'bot' ? BOT_GROUP : CHANNELS_GROUP) })),
    botChats: (data: TelegramData) => (data?.chats ?? []).filter((c) => c.via === 'bot').map((c) => ({ value: c.value, label: c.label })),
  },
  read: (ctx) => readMessages(ctx.options as MessagesOptions, { cacheDir: ctx.cacheDir, now: Date.now(), signal: ctx.signal, log: (m) => ctx.log(m) }),
  alerts: ({ data, now }) => alertsOf(data as TelegramData | undefined, now),
  demo: ({ now, locale }) => demoData(now ?? Date.now(), locale),
});
