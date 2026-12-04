/** The plugin as Kiosko sees it: one version everywhere, the hosts it may reach, its parts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from './index.ts';
import { messages } from './source.ts';
import { VERSION } from './version.ts';

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('one version: package.json, the plugin and its manifest', () => {
  assert.equal(plugin.version, VERSION);
  assert.equal(json('../package.json').version, VERSION);
  assert.equal(json('../kiosko-manifest.json').version, VERSION);
});

test('Telegram’s hosts only: t.me, its picture servers and the Bot API', () => {
  const hosts = plugin.permissions?.network ?? [];
  assert.ok(hosts.every((h) => h === 't.me' || h === 'api.telegram.org' || /^cdn\d\.telesco\.pe$/.test(h)), hosts.join(' '));
  assert.ok(!('programs' in (plugin.permissions ?? {})));
});

test('two widgets on one source that watches in the background only when the user turns it on; five languages', () => {
  assert.deepEqual(plugin.widgets?.map((w) => w.id), ['latest', 'list']);
  assert.deepEqual(plugin.sources?.map((s) => s.id), ['messages']);
  assert.equal(messages.background, true);
  assert.ok((messages.intervalMs ?? 0) >= 5 * 60_000);
  assert.deepEqual([...(plugin.languages ?? [])].sort(), ['de', 'en', 'es', 'zh-Hans', 'zh-Hant']);
  // The bot's token is a secret field: kept apart, never shown back.
  const props = (messages.options as unknown as { props: Record<string, { secret?: boolean }> }).props;
  assert.equal(props.botToken?.secret, true);
});
