/**
 * Telegram channels and chats on the panel: the latest posts of public
 * channels, read from Telegram's public web preview with no account (a deal
 * channel such as Chollometro, news, announcements), and the messages of
 * the chats a bot of the user's is in. Kept to the user's keywords, the
 * price picked out, a QR code to open a message on a phone; a new message
 * with a watched word marks itself, takes its tile and raises an alert.
 */
import { definePlugin } from '@kiosko/sdk';
import { PHOTO_HOSTS } from './channel.ts';
import { L, LANGUAGES } from './i18n.ts';
import { latest } from './latest.ts';
import { list } from './list.ts';
import { messages } from './source.ts';
import { VERSION } from './version.ts';

export { latest } from './latest.ts';
export { list } from './list.ts';
export { messages } from './source.ts';

export default definePlugin({
  id: 'telegram',
  name: L('Telegram', 'Telegram', 'Telegram', 'Telegram', 'Telegram'),
  version: VERSION,
  description: L(
    'Telegram channels and chats on the panel: the latest posts of public channels (deal channels such as Chollometro, news, announcements) and, with a bot of yours, the messages of the groups and chats it is in. Filtered by your keywords, with the price picked out and a QR code to open the post on your phone; a post with a word you watch for can take the screen.',
    'Canales y chats de Telegram en el panel: las últimas publicaciones de canales públicos (canales de chollos como Chollometro, noticias, avisos) y, con un bot tuyo, los mensajes de los grupos y chats donde está. Filtrados por tus palabras clave, con el precio destacado y un código QR para abrir la publicación en el móvil; una publicación con una palabra que vigilas puede ocupar la pantalla.',
    'Telegram-Kanäle und -Chats auf dem Panel: die neuesten Beiträge öffentlicher Kanäle (Schnäppchenkanäle wie Chollometro, Nachrichten, Ankündigungen) und, mit einem eigenen Bot, die Nachrichten der Gruppen und Chats, in denen er ist. Nach deinen Stichwörtern gefiltert, mit hervorgehobenem Preis und einem QR-Code, um den Beitrag auf dem Handy zu öffnen; ein Beitrag mit einem beobachteten Wort kann den Bildschirm übernehmen.',
    '在副屏上查看 Telegram 频道和聊天：公开频道的最新帖子（如 Chollometro 等优惠频道、新闻、公告），以及借助你自己的机器人读取其所在群组和聊天的消息。按关键词筛选，突出显示价格，并提供二维码以便在手机上打开；含有关注词的帖子可以占据屏幕。',
    '在面板上查看 Telegram 頻道和聊天：公開頻道的最新貼文（如 Chollometro 等優惠頻道、新聞、公告），以及藉助你自己的機器人讀取其所在群組和聊天的訊息。依關鍵字篩選，突出顯示價格，並提供 QR 碼以便在手機上開啟；含有關注詞的貼文可以佔據螢幕。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-telegram#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-telegram',
  icon: 'send',
  sdk: '^0.2.0',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  // t.me for the channels' public previews, Telegram's picture servers for their pictures, the Bot API for a bot.
  permissions: { network: ['t.me', ...PHOTO_HOSTS, 'api.telegram.org'] },
  // Measured 17 MB with the sample data; the real pictures, decoded at tile size (16 at most), take the rest.
  resources: {
    memoryMb: 40,
    cpu: 'low',
    note: L(
      'The pictures of the latest messages, decoded at the tile’s size.',
      'Las fotos de los últimos mensajes, decodificadas al tamaño de la tesela.',
      'Die Bilder der neuesten Nachrichten, in Kachelgröße dekodiert.',
      '最新消息的图片，按方块尺寸解码。',
      '最新訊息的圖片，依方塊尺寸解碼。',
    ),
  },
  widgets: [latest, list],
  sources: [messages],
  templates: [
    {
      id: 'deals',
      name: L('Deals', 'Chollos', 'Schnäppchen', '优惠', '優惠'),
      icon: 'tag',
      wide: [
        { x: 0, y: 0, w: 0.56, h: 1, widgets: ['latest'] },
        { x: 0.56, y: 0, w: 0.44, h: 1, widgets: ['list'] },
      ],
      square: [
        { x: 0, y: 0, w: 1, h: 0.58, widgets: ['latest'] },
        { x: 0, y: 0.58, w: 1, h: 0.42, widgets: ['list'] },
      ],
      tall: [
        { x: 0, y: 0, w: 1, h: 0.5, widgets: ['latest'] },
        { x: 0, y: 0.5, w: 1, h: 0.5, widgets: ['list'] },
      ],
    },
  ],
});
