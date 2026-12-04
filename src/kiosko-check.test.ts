// Kiosko's own check: every widget paints with its demo data at several sizes, in every
// theme and language, without throwing or spilling; and taps anywhere on them answer
// something Kiosko can keep. `kiosko plugins check` shows the rest (slow paints, conventions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPlugin, checkTaps } from '@kiosko/sdk/testing';
import plugin from './index.ts';

test('every widget paints with its demo data, at every size, theme and language, without throwing or spilling', () => {
  assert.deepEqual(checkPlugin(plugin).filter((i) => /threw|outside|nothing/.test(i.problem)), []);
});

test('taps in the middle and the corners answer a view Kiosko can keep', async () => {
  assert.deepEqual(await checkTaps(plugin), []);
});
