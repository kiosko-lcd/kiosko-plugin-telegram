# kiosko-plugin-telegram

Telegram channels and chats on your panel. The latest posts of **public channels**, read from the page Telegram shows anyone at `t.me/s/<channel>`, with no account: a deals channel such as [Chollometro](https://t.me/chollometro), news, announcements. And, with **a bot of your own**, the messages of the groups and chats it is in. Kept to your keywords, with the price picked out (and the one before, and how much less) and a QR code to open the deal on your phone. A new post with a word you watch for («lavavajillas», «rtx 5070») is marked, takes the big tile and raises an alert.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Latest message on a long bar](docs/latest-bar.png)

![Latest message](docs/latest.png) ![Messages](docs/list.png)

The products, prices and channels in these pictures are invented.

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-telegram`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-telegram
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

Then in **Settings → Data sources → Telegram**, write the channels, for example `chollometro`, and add the *Latest message* or *Messages* widget to a page (or the *Deals* template, both at once).

## Requirements

- **Public channels: nothing.** No account, no key. Only **public** channels can be read this way: those with a `t.me/<name>` address whose page shows its posts in a browser. A private channel (an invite link, `t.me/+…`), a group or a person can't; the plugin says so.
- **Groups and chats: a bot of yours** (optional):
  1. In Telegram, talk to [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the **token** it gives you into *Bot token*. It is kept as a secret: masked in the editor, never logged.
  2. Add the bot to the groups you want on the panel. In a group, a bot only sees **commands and replies to it** unless you turn its *privacy mode* off (@BotFather → `/mybots` → your bot → *Bot Settings* → *Group Privacy* → *Turn off*), or make it an administrator. Change it **before** adding the bot, or remove it and add it again.
  3. For a channel of yours, add the bot as an **administrator**. A bot can't read channels where it isn't one: for other people's public channels, write their name in *Public channels* instead.
  4. Messages sent to the bot directly show too.

  Use a bot **only for Kiosko**. Telegram hands each message to one reader: Kiosko reads with `getUpdates`, which doesn't work while the bot has a webhook (another service receiving its messages) and takes turns with any other program reading it. Kiosko never removes a webhook: it says that the bot is taken. A bot only receives messages sent **after** it joined, and Telegram keeps them for it 24 hours.

### Finding Chollometro's channel

Chollometro's own channel is `chollometro` ([t.me/chollometro](https://t.me/chollometro)): the deals that reach its front page, each with its price, the price before, a picture and a `chollo.to` link (the one the QR code opens). Many shops and deal sites have a channel of their own: open their page in Telegram, and if it has a `t.me/<name>` link that shows posts in a browser, write that name.

## What it does on your machine

- **Internet**: `t.me` for the channels' pages; `cdn1.telesco.pe` to `cdn5.telesco.pe`, Telegram's picture servers, for their pictures; `api.telegram.org` with a bot only. Nothing else.
- **What it sends**: the channels' names, in their pages' addresses; with a bot, its token to `api.telegram.org` (where the Bot API asks for it). Every request says it is Kiosko's (`kiosko-plugin-telegram/0.1.1 Kiosko (+https://kioskolcd.dev)`) and carries nothing about you.
- **How often**: each channel's page **at most every 5 minutes**, one channel after another, whatever the source's interval and however many widgets and profiles show it; the bot at most every minute. After a failure the wait doubles, up to an hour; when Telegram answers *429 Too Many Requests* (or 503) it is left alone until the time it names. Pictures are downloaded once each, the first few at a time. It never gets round a limit: no browser pretending, no rotating addresses.
- **What it keeps**, in Kiosko's cache folder (in RAM on Linux, gone at a restart; on disk on macOS and Windows), readable by your user alone: each channel's last page (its 20 or so latest posts); the bot's messages, **at most 200 and none older than 3 days**; and the pictures shown, at most 60, none older than 3 days. Messages are never written to the log: what is logged is a channel that can't be read, or the bot's error, said once when it changes and never with the token.
- With **Watch for alerts without a widget** (Settings → Data sources → Telegram) off, the default, nothing is read while none of your pages has a widget of the plugin.
- No programs run, no files read but its own.

## Widgets

### Latest message — `telegram/latest`

The newest message, big: its picture, its headline, the **price in the accent colour** with the one before struck through and how much less (`-38%`), a line about it, the channel and how long ago, and a **QR code** that opens the deal (or the post) on your phone. Picture, words and code side by side on a wide tile; the picture on top on a square or tall one; on a strip, the headline and the price. A message with a word you watch for, less than half an hour old, comes first, gets a bar in the accent colour and keeps the tile. On a touch screen, **a tap shows the next one** (with `2/6` in the corner), and after the last, the newest again.

With **Go through the latest** above 1 it shows the newest few **in turn**, one at a time, each for *Next one every*; a fresh watched one still stays. Changes come on the wall clock's beat, as a tile's turns do: in a tile it shares with other widgets, make the step its turn times the number of widgets (turns of 30 s and two widgets: 1 min), and each time its turn comes back it brings the next one, skipping none.

![Latest message](docs/latest.png) ![Square, in Spanish](docs/latest-square.png) ![Small, in German](docs/latest-small.png)

![In Chinese](docs/latest-zh.png) ![A strip](docs/latest-strip.png)

| Option | | Default |
|---|---|---|
| `chats` | Which channels and chats (`chollometro`, `Familia`, `!*bot*`…); empty: all of the source's | |
| `onlyWatched` | Only messages with a word you watch for; with none, the tile passes its turn | `false` |
| `hideSoldOut` | Leave out deals the channel marked as gone («❌ AGOTADO», «expired») | `true` |
| `showPhoto` | The message's picture (or its video's or link's) | `true` |
| `showQr` | The QR code | `true` |
| `qrLink` | What the code opens: the message's own link (`message`: the deal, the article) or the message on Telegram (`telegram`) | `message` |
| `cycle` | Go through the latest: how many of the newest it shows in turn, 1 to 10; 1: always the newest | `1` |
| `cycleMs` | Next one every: how long each one stays while it goes through them | 1 min |

### Messages — `telegram/list`

The latest messages, newest first, a row each: headline, price and how long ago; or two lines each, with the price before, the channel and the time, where rows are tall. The watched ones get a dot. Lists that don't fit end in "+N more". On a touch screen a tap on a row shows that message big, with its QR code; another tap goes back.

![Messages](docs/list.png) ![On a long bar, in Spanish](docs/list-bar.png) ![Small](docs/list-small.png)

| Option | | Default |
|---|---|---|
| `rows`, `layout` | As every Kiosko list: how many rows (0: as many as fit), one line or two | `0`, `auto` |
| `chats`, `onlyWatched`, `hideSoldOut` | As in *Latest message* | |

## Data source

### Telegram — `telegram/messages`

| Option | | Default |
|---|---|---|
| `channels` | Public channels: names or links, comma-separated (`chollometro`, `@chollometro`, `https://t.me/chollometro`); up to 20 | |
| `botToken` | Your bot's token, from @BotFather | secret |
| `botChats` | Which of the bot's chats (titles or `@names`); empty: all | |
| `keywords` | Words a message must have, any of them, comma-separated; `-word` leaves out the ones that have it (`lego, -duplo`). Case and accents don't matter, and a word matches at the start of a word (`ssd` finds «SSDs», `ram` not «programa»); in Chinese, anywhere. Empty: every message | |
| `watchWords` | *Tell me about*: words you watch for, written the same way. A message with one is marked, comes first and raises an alert | |
| `maxAgeMs` | Hide messages older than this; 0: as many as each channel shows and the bot keeps | 2 days |

It reads every 5 minutes by default; the editor's lists of channels and chats fill in from what it has read. With **profiles** (Settings → Data sources → *Add profile*) you can keep, say, a deals profile and a family one, and each widget picks one; two profiles that read the same channel or the same bot ask Telegram once.

**Prices** are read from the text as deal channels write them: `49,99€`, `$19.99`, `1.449 €`, `¥3999`; the price asked is the first one the words call the price («solo», «por», «desde», «only»…), else the first that isn't a saving («AHORRA 13€») nor the old price («PVP», «antes», «was», struck through); the old one is kept only when higher. A message with no price simply shows none. However the channel wrote them, prices are shown as the panel's language writes them, with their currency (`3,60 €` and `32.887 €` in Spanish, `€3.60` and `€32,887` in English), cents only when the amount has them; a sign that doesn't say which currency (`kr`) is kept as written.

### Alerts

A new message with a word of *Tell me about* raises an alert on Kiosko's screens (with a chime on those with sound), with its headline, price and channel, while it is less than an hour old; never for one marked sold out, and five at most. To get them with no Telegram widget on screen, turn on **Watch for alerts without a widget** for this source in Settings → Data sources.

## What isn't in it: your own account

Reading **as yourself** (every chat and channel you are in, private ones included) needs Telegram's MTProto API with an `api_id` and `api_hash` registered at my.telegram.org and a login with your phone number and its code. The session that login leaves behind gives **full access to your account**: reading and sending messages, your contacts, your other sessions. Keeping that in a panel plugin's settings is too much to ask, so version 0.1 doesn't; it may come later as a separate, opt-in extension. A bot sees only what you add it to, and a public channel's page needs nothing.

## Tried for real, and what wasn't

- **Public channels: tried for real.** Chollometro's and Telegram's own channel were read from `t.me/s/…` on 4 December 2026 (a handful of requests); their pages, trimmed, are what the parser's tests read. The plugin then ran in a Kiosko sandbox against Chollometro's live channel: both widgets with its real deals and pictures, taps, the alerts of watched words, with a widget on screen and with none (*Watch for alerts without a widget* off: nothing; on: the alert), and the five-minute pace kept across a restart.
- **The bot: not tried against Telegram** (no bot was at hand). Its tests read answers written by hand in the shape of the Bot API's documentation, with invented chats and people; `src/fixtures/README.md` says which fixtures are which.

## Development

```sh
npm test                                          # node --test, with the recorded pages
npm run check                                     # tsc
npm run build                                     # dist/index.js
node scripts/capture-fixtures.ts                  # record the channels' pages again
node --conditions=source scripts/screenshots.ts   # docs/*.png, from the sample data
```

## License

MIT. The QR codes are made with Project Nayuki's QR Code generator library (MIT); see NOTICE. The messages shown belong to their channels and senders, under Telegram's terms. Not affiliated with Telegram or Chollometro.
