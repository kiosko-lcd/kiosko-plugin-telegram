# Test fixtures

- `channel/`: **real answers** of Telegram's public web preview
  (`https://t.me/s/<channel>`), recorded on 4 December 2026 with
  `scripts/capture-fixtures.ts`, one request per channel with the plugin's
  User-Agent, then trimmed to what the parser reads (the channel's header
  and its last posts; no scripts, styles or drawings):
  - `chollometro.html`: Chollometro's channel, its last 12 deals. Each post
    ends «Compartido por <nickname>»: the nicknames of the people who shared
    them are replaced by `usuario`.
  - `telegram.html`: Telegram's own news channel, its last 6 posts.
  - `missing.html`: what t.me answers for a name that isn't a public channel
    (`kiosko_no_such_channel_8812`): its contact page, with no posts.

  The posts are public, and belong to their channels; they are here only for
  the tests.
- `bot/`: **written by hand**, in the shape of the Bot API's documentation
  (https://core.telegram.org/bots/api: `Update`, `Message`,
  `MessageEntity`, `PhotoSize`, `File`, and the errors it describes),
  because no bot was used here. Its chats, people, ids and messages are
  invented; the entity offsets are counted in UTF-16 units, as Telegram
  counts them. The Bot API part of the plugin has not been tried against
  Telegram.
