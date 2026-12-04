/** The plugin's version, as package.json says (plugin.test.ts checks they agree), and how it names itself to Telegram. */
export const VERSION = '0.1.0';
/** The User-Agent's own part: the plugin and its version, never anything about the person (the SDK adds Kiosko's). */
export const AGENT_NAME = `kiosko-plugin-telegram/${VERSION}`;
export const AGENT = `${AGENT_NAME} Kiosko (+https://kioskolcd.dev)`;
