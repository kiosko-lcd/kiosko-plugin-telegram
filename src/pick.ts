/** Which messages a widget shows, in which order: the same for `render`, `fetch`, `tap` and the hooks. */
import { matchFilter, t } from '@kiosko/sdk';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { Message, TelegramData } from './types.ts';

/** A watched message this new comes first, and keeps the big widget's tile. */
export const FRESH_MS = 30 * 60_000;

export interface PickOptions {
  chats: string[];
  onlyWatched: boolean;
  hideSoldOut: boolean;
}

/** The options every widget has to choose what it shows. */
export const pickFields = {
  chats: t.filter({
    choices: { source: SOURCE, list: 'chats' },
    label: L('Channels and chats', 'Canales y chats', 'Kanäle und Chats', '频道和聊天', '頻道和聊天'),
    help: L(
      'Empty: all of the source’s. Channel names (chollometro) or bot chat titles, comma-separated; * matches anything, a leading ! leaves out.',
      'Vacío: todos los de la fuente. Nombres de canal (chollometro) o títulos de chats del bot, separados por comas; * vale por cualquier cosa y un ! delante excluye.',
      'Leer: alle der Datenquelle. Kanalnamen (chollometro) oder Titel von Bot-Chats, durch Kommas getrennt; * steht für beliebigen Text, ein vorangestelltes ! schließt aus.',
      '留空：数据源中的全部。频道名称（chollometro）或机器人聊天标题，用逗号分隔；* 匹配任意内容，开头加 ! 表示排除。',
      '留空：資料來源中的全部。頻道名稱（chollometro）或機器人聊天標題，以逗號分隔；* 可比對任何內容，開頭加 ! 表示排除。',
    ),
  }),
  onlyWatched: t.boolean({
    default: false,
    label: L('Only what you watch for', 'Solo lo que vigilas', 'Nur Beobachtetes', '仅显示关注的消息', '僅顯示關注的訊息'),
    help: L(
      'Only messages with a word of «Tell me about» (Settings → Data sources → Telegram); with none, it passes its turn.',
      'Solo los mensajes con alguna palabra de «Avisarme de» (Ajustes → Fuentes de datos → Telegram); sin ninguno, cede su turno.',
      'Nur Nachrichten mit einem Wort aus „Melde mir“ (Einstellungen → Datenquellen → Telegram); ohne solche gibt es seinen Platz ab.',
      '仅显示含有“提醒我”中词语的消息（设置 → 数据源 → Telegram）；没有时让出位置。',
      '僅顯示含有「提醒我」中詞語的訊息（設定 → 資料來源 → Telegram）；沒有時讓出位置。',
    ),
  }),
  hideSoldOut: t.boolean({
    default: true,
    label: L('Hide sold out', 'Ocultar agotados', 'Ausverkaufte ausblenden', '隐藏已售罄', '隱藏已售罄'),
    help: L(
      'Deals the channel has marked as gone («AGOTADO», «expired», «sold out»).',
      'Chollos que el canal ha marcado como terminados («AGOTADO», «expirado», «sold out»).',
      'Angebote, die der Kanal als beendet markiert hat („ausverkauft“, „abgelaufen“, „AGOTADO“).',
      '频道已标记为结束的优惠（“已售罄”“已过期”“AGOTADO”）。',
      '頻道已標記為結束的優惠（「已售罄」「已過期」「AGOTADO」）。',
    ),
  }),
};

/** A message matches the chats filter by its channel's @name, its chat's title, or its chat id. */
export const chatMatches = (m: Message, chats: readonly string[]) =>
  matchFilter([...(m.handle ? [m.handle, `@${m.handle}`] : []), m.chat, ...(m.via === 'bot' ? [m.key.slice(4).split('/')[0]!] : [])], chats);

/** The messages that pass the widget's options, newest first. */
export function shownMessages(data: TelegramData | undefined, o: PickOptions): Message[] {
  return (data?.messages ?? []).filter((m) => chatMatches(m, o.chats ?? []) && !(o.hideSoldOut && m.soldOut) && !(o.onlyWatched && !m.watched));
}

/** Whether a message is watched, still on and new enough to come first. */
export const fresh = (m: Message, now: number) => !!m.watched && !m.soldOut && now - m.at < FRESH_MS;

/**
 * For the big widget: the fresh watched ones first, then the rest, newest
 * first. Fresh as of the source's read (`data.at`), not of the clock: the
 * order changes only with the data, so a tap (which gets the data of the
 * frame touched) finds the order the person saw.
 */
export function ordered(data: TelegramData | undefined, o: PickOptions, now: number): Message[] {
  const all = shownMessages(data, o);
  const at = data?.at ?? now;
  return [...all.filter((m) => fresh(m, at)), ...all.filter((m) => !fresh(m, at))];
}
