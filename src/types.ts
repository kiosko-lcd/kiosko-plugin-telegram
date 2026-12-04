/** What the plugin reads and keeps: messages of public channels and of a bot's chats. */

/** A price as the message writes it, and its value to compare. */
export interface Price {
  /** As written, spaces tidied: `49,99€`, `$19.99`, `32.887€`. */
  text: string;
  value: number;
  /** Its currency (ISO 4217: `EUR`, `USD`), from the sign or code written; none when the sign doesn't say (`kr`). */
  currency?: string;
}

/** What a message is about, worked out from its text (see deal.ts). */
export interface Gist {
  /** The headline: its first bold line, or its first line; without emoji. Empty for a photo or a poll alone. */
  title: string;
  /** A second line worth reading under it, if there is one. */
  detail?: string;
  /** The price it asks, if it names one. */
  price?: Price;
  /** The price before (PVP, «antes», struck through), when higher than `price`. */
  was?: Price;
  /** "From" that price (`desde 5€`): a collection of offers. */
  from?: boolean;
  /** Free (`GRATIS`, `free`), with no price. */
  free?: boolean;
  /** Marked as gone (`❌ AGOTADO`, `expired`, `sold out`) by whoever posted it. */
  soldOut?: boolean;
  /** The first link of the message worth opening (a shop, an article), tracking parameters taken out. */
  link?: string;
}

/** What a message without words shows. */
export type Media = 'photo' | 'video' | 'poll' | 'file' | 'audio' | 'voice' | 'sticker' | 'location' | 'other';

/** A message, as the plugin keeps it and the widgets show it. Plain data: it crosses threads. */
export interface Message extends Gist {
  /** Unique: `chollometro/90333` for a channel's post, `bot:<chat id>/<message id>` for a bot's. */
  key: string;
  /** Where it came from: a public channel read from its web preview, or a chat the bot is in. */
  via: 'channel' | 'bot';
  /** The channel or chat's name as it shows: `Chollometro`, `Familia`. */
  chat: string;
  /** Its public @name, if it has one (`chollometro`). */
  handle?: string;
  /** When it was posted (epoch ms). */
  at: number;
  edited?: boolean;
  /** The message on Telegram (`https://t.me/chollometro/90333`), when it is public. */
  post?: string;
  /** Who wrote it, in a group the bot is in: their first name only. */
  sender?: string;
  /** Its picture (or a video's thumbnail): `key` names the file in the cache, `url` where a public one is downloaded from. */
  photo?: { key: string; url?: string };
  /** For a message with no text: what it carries. */
  media?: Media;
  /** Views, as Telegram writes them (`24.8K`): public channels only. */
  views?: string;
  /** It has one of the words the user watches for. */
  watched?: boolean;
}

/** A message as kept in the cache: with its plain text, to filter again when the keywords change. Never handed to widgets. */
export interface Kept extends Message {
  text: string;
  /** A bot's photo still to download (`file_id`): kept only until it is. */
  fileId?: string;
}

/** A channel or chat the plugin has seen, for the editor's lists. */
export interface ChatInfo {
  /** What a filter matches: the @name of a channel, the title of a chat. */
  value: string;
  label: string;
  via: 'channel' | 'bot';
}

/** Something that keeps a channel or the bot from being read, said once in the data (and the log). */
export interface Problem {
  /** The channel's name, or `bot`. */
  what: string;
  code: 'not-public' | 'invite-link' | 'bad-name' | 'rate-limited' | 'unreachable' | 'answer' | 'bad-token' | 'webhook' | 'other-reader' | 'bot-error';
  /** For the log and the editor's status, in English. Never a token, never a message's content. */
  message: string;
  /** When to try again, if Telegram said. */
  retryAt?: number;
}

export interface TelegramData {
  /** Newest first, those that pass the keywords, at most `MAX_MESSAGES`. */
  messages: Message[];
  /** The channels and chats read, for the editor's lists. */
  chats: ChatInfo[];
  problems: Problem[];
  /** Whether any channel is set up or a bot token given: with neither, the widgets say how to start. */
  configured: boolean;
  at: number;
}
