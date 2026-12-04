/**
 * Sample messages for the gallery, the editor and the pictures in docs/: a
 * deals channel as such channels are, in the viewer's language, with
 * invented products and prices. The channels' names are made up too.
 */
import type { Message, TelegramData } from './types.ts';

const MIN = 60_000;

interface DemoDeal {
  title: string;
  detail: string;
  price?: string;
  was?: string;
  from?: boolean;
  free?: boolean;
  photo?: string;
}

type Lang = 'en' | 'es' | 'de' | 'zh-Hans' | 'zh-Hant';

/** The channel and its deals, in each language: the same six, each market's way of writing prices. */
const DEMO: Record<Lang, { channel: string; handle: string; currency: string; deals: DemoDeal[] }> = {
  en: {
    channel: 'Deal Hunters',
    handle: 'dealhunters',
    currency: 'USD',
    deals: [
      { title: 'Sony WH-1000XM5 wireless headphones', detail: 'Noise cancelling, 30 h of battery, multipoint Bluetooth; black.', price: '$248', was: '$399.99', photo: 'demo:headphones' },
      { title: 'ASUS Vivobook 16 laptop, Ryzen 7, 16 GB, 1 TB SSD', detail: '16" WUXGA screen, backlit keyboard, Windows 11.', price: '$549', was: '$799', photo: 'demo:laptop' },
      { title: 'Adidas Ultraboost Light running shoes', detail: 'Men’s and women’s sizes, several colours.', price: '$89.99', was: '$190', photo: 'demo:shoe' },
      { title: 'LEGO Technic and City sets', detail: 'Over 40 sets on sale this week, up to 50% off.', price: '$9.99', from: true, photo: 'demo:bricks' },
      { title: 'Space strategy game, free to keep', detail: 'Claim it before Thursday and it stays in your library.', free: true },
      { title: 'Robot vacuum with mopping, 4000 Pa', detail: 'Laser navigation, maps several floors, app control.', price: '$179', was: '$329' },
    ],
  },
  es: {
    channel: 'Cazachollos',
    handle: 'cazachollos',
    currency: 'EUR',
    deals: [
      { title: 'Auriculares inalámbricos Sony WH-1000XM5', detail: 'Cancelación de ruido, 30 h de batería, Bluetooth multipunto; negros.', price: '248€', was: '399,99€', photo: 'demo:headphones' },
      { title: 'Portátil ASUS Vivobook 16, Ryzen 7, 16 GB, SSD 1 TB', detail: 'Pantalla 16" WUXGA, teclado retroiluminado y Windows 11.', price: '549€', was: '799€', photo: 'demo:laptop' },
      { title: 'Zapatillas de running Adidas Ultraboost Light', detail: 'Tallas de hombre y mujer, varios colores.', price: '89,99€', was: '190€', photo: 'demo:shoe' },
      { title: 'Sets de LEGO Technic y City', detail: 'Más de 40 sets rebajados esta semana, hasta un 50%.', price: '9,99€', from: true, photo: 'demo:bricks' },
      { title: 'Juego de estrategia espacial, gratis para siempre', detail: 'Reclámalo antes del jueves y se queda en tu biblioteca.', free: true },
      { title: 'Robot aspirador y friegasuelos, 4000 Pa', detail: 'Navegación láser, mapas de varias plantas y control por app.', price: '179€', was: '329€' },
    ],
  },
  de: {
    channel: 'Schnäppchenjäger',
    handle: 'schnaeppchenjaeger',
    currency: 'EUR',
    deals: [
      { title: 'Sony WH-1000XM5 kabellose Kopfhörer', detail: 'Geräuschunterdrückung, 30 h Akku, Multipoint-Bluetooth; schwarz.', price: '248 €', was: '399,99 €', photo: 'demo:headphones' },
      { title: 'ASUS Vivobook 16 Laptop, Ryzen 7, 16 GB, 1 TB SSD', detail: '16"-WUXGA-Display, beleuchtete Tastatur, Windows 11.', price: '549 €', was: '799 €', photo: 'demo:laptop' },
      { title: 'Adidas Ultraboost Light Laufschuhe', detail: 'Herren- und Damengrößen, mehrere Farben.', price: '89,99 €', was: '190 €', photo: 'demo:shoe' },
      { title: 'LEGO Technic und City Sets', detail: 'Über 40 Sets diese Woche reduziert, bis zu 50 %.', price: '9,99 €', from: true, photo: 'demo:bricks' },
      { title: 'Weltraum-Strategiespiel, dauerhaft gratis', detail: 'Bis Donnerstag sichern, dann bleibt es in deiner Bibliothek.', free: true },
      { title: 'Saug- und Wischroboter, 4000 Pa', detail: 'Lasernavigation, Karten für mehrere Etagen, App-Steuerung.', price: '179 €', was: '329 €' },
    ],
  },
  'zh-Hans': {
    channel: '好价情报',
    handle: 'haojiaqingbao',
    currency: 'CNY',
    deals: [
      { title: '索尼 WH-1000XM5 无线降噪耳机', detail: '主动降噪，30 小时续航，蓝牙多点连接，黑色。', price: '¥1799', was: '¥2999', photo: 'demo:headphones' },
      { title: '华硕无畏 16 笔记本，锐龙 7，16 GB，1 TB 固态', detail: '16 英寸 WUXGA 屏，背光键盘，Windows 11。', price: '¥3999', was: '¥5299', photo: 'demo:laptop' },
      { title: '阿迪达斯 Ultraboost Light 跑鞋', detail: '男女款均有，多种配色。', price: '¥699', was: '¥1499', photo: 'demo:shoe' },
      { title: '乐高机械组与城市系列', detail: '本周 40 多款套装降价，低至五折。', price: '¥79', from: true, photo: 'demo:bricks' },
      { title: '太空策略游戏，限时免费领取', detail: '周四前领取即可永久保留。', free: true },
      { title: '扫拖一体机器人，4000 Pa 吸力', detail: '激光导航，多楼层地图，App 控制。', price: '¥1299', was: '¥2399' },
    ],
  },
  'zh-Hant': {
    channel: '好康情報',
    handle: 'haokangqingbao',
    currency: 'TWD',
    deals: [
      { title: 'Sony WH-1000XM5 無線降噪耳機', detail: '主動降噪，30 小時續航，藍牙多點連線，黑色。', price: 'NT$7990', was: 'NT$11990', photo: 'demo:headphones' },
      { title: '華碩 Vivobook 16 筆電，Ryzen 7，16 GB，1 TB SSD', detail: '16 吋 WUXGA 螢幕，背光鍵盤，Windows 11。', price: 'NT$18900', was: 'NT$25900', photo: 'demo:laptop' },
      { title: 'adidas Ultraboost Light 慢跑鞋', detail: '男女款皆有，多種配色。', price: 'NT$2990', was: 'NT$5990', photo: 'demo:shoe' },
      { title: '樂高機械組與城市系列', detail: '本週 40 多款套組特價，最低五折。', price: 'NT$299', from: true, photo: 'demo:bricks' },
      { title: '太空策略遊戲，限時免費領取', detail: '週四前領取即可永久保留。', free: true },
      { title: '掃拖機器人，4000 Pa 吸力', detail: '雷射導航，多樓層地圖，App 控制。', price: 'NT$5990', was: 'NT$9990' },
    ],
  },
};

const AGES = [4, 18, 41, 72, 125, 210];
const VIEWS = ['2.1K', '6.8K', '11.4K', '15.2K', '19.7K', '24.3K'];

const langOf = (locale: string): Lang => (/^zh-(hant|tw|hk|mo)/i.test(locale) ? 'zh-Hant' : /^zh/i.test(locale) ? 'zh-Hans' : /^es/i.test(locale) ? 'es' : /^de/i.test(locale) ? 'de' : 'en');

/** The value of a demo price as written (`$399.99`, `399,99 €`, `NT$11990`). */
const valueOf = (p: string) => Number(p.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));

/** The sample messages, newest first: the laptop is a watched one (as if `laptop` were a word to watch). */
export function demoMessages(now: number, locale = 'en'): Message[] {
  const d = DEMO[langOf(locale)];
  return d.deals.map((deal, i): Message => {
    const id = 4812 - i * 3;
    return {
      key: `${d.handle}/${id}`,
      via: 'channel',
      chat: d.channel,
      handle: d.handle,
      at: now - AGES[i]! * MIN,
      post: `https://t.me/${d.handle}/${id}`,
      title: deal.title,
      detail: deal.detail,
      ...(deal.price ? { price: { text: deal.price, value: valueOf(deal.price), currency: d.currency } } : {}),
      ...(deal.was ? { was: { text: deal.was, value: valueOf(deal.was), currency: d.currency } } : {}),
      ...(deal.from ? { from: true } : {}),
      ...(deal.free ? { free: true } : {}),
      link: `https://example.com/d/${id}`,
      ...(deal.photo ? { photo: { key: deal.photo } } : {}),
      views: VIEWS[i]!,
      ...(i === 1 ? { watched: true } : {}),
    };
  });
}

export function demoData(now: number, locale = 'en'): TelegramData {
  const d = DEMO[langOf(locale)];
  return { messages: demoMessages(now, locale), chats: [{ value: d.handle, label: d.channel, via: 'channel' }], problems: [], configured: true, at: now };
}
