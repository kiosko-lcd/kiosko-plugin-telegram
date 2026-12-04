/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with the sample data: a deals channel with invented
 * products, prices and names, in the viewer's language. The laptop is the
 * watched one.
 *
 *   node --conditions=source scripts/screenshots.ts [out folder]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import { demoData } from '../src/demo.ts';
import plugin from '../src/index.ts';
import { SOURCE } from '../src/source.ts';

const out = process.argv[2] ? new URL(`file://${process.argv[2].replace(/\/?$/, '/')}`) : new URL('../docs/', import.meta.url);
mkdirSync(out, { recursive: true });
const registry = new Registry();
registry.add(core);
registry.add(plugin);
const now = Date.parse('2026-11-05T19:42:00+01:00');
const theme = themeById('midnight');

const shots: [string, string, number, number, string, Record<string, unknown>?][] = [
  ['latest.png', 'latest', 480, 240, 'en'],
  ['latest-bar.png', 'latest', 1880, 440, 'en'],
  ['latest-square.png', 'latest', 480, 480, 'es'],
  ['latest-small.png', 'latest', 320, 240, 'de'],
  ['latest-strip.png', 'latest', 480, 80, 'en'],
  ['latest-zh.png', 'latest', 480, 240, 'zh-Hans'],
  ['list.png', 'list', 480, 300, 'en'],
  ['list-bar.png', 'list', 900, 440, 'es'],
  ['list-small.png', 'list', 320, 240, 'en'],
];
for (const [file, w, width, height, locale, options] of shots) {
  const def = plugin.widgets!.find((x) => x.id === w)!;
  const cfg = normalize({ locale, theme: 'midnight' });
  const r = composeWidget({
    cfg,
    registry,
    theme,
    type: `telegram/${w}`,
    width,
    height,
    now,
    ...(options ? { options } : {}),
    sources: { [SOURCE]: demoData(now, locale) },
    data: { photos: {} },
    ...(def.chrome === 'bare' ? {} : { title: typeof def.name === 'string' ? def.name : (def.name[locale] ?? def.name.en ?? '') }),
  });
  writeFileSync(new URL(file, out), r.canvas.toBuffer('image/png'));
  console.log(file);
}
