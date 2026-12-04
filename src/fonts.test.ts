/**
 * The same paint check with other fonts behind Kiosko's font names. The
 * tests don't register Kiosko's own fonts, so on macOS and Windows the
 * system's fonts paint the text; and a font's glyphs can reach out of
 * their advance (DejaVu Sans's «€» and «T» left of where they start, an
 * italic's last letter right of its end). The widgets must keep the ink
 * inside their box whatever the font. Each test file runs in a process of
 * its own, so the fonts registered here don't change the other tests.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GlobalFonts } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { checkTaps } from '@kiosko/sdk/testing';
import { clearInkCache } from './draw.ts';
import plugin from './index.ts';
import { paintEverything } from './paint-cases.ts';

const CANDIDATES = [
  // Linux
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansOblique.ttf',
  // macOS
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf',
  '/System/Library/Fonts/Supplemental/Georgia.ttf',
  // Windows
  'C:\\Windows\\Fonts\\arialbd.ttf',
  'C:\\Windows\\Fonts\\timesi.ttf',
  'C:\\Windows\\Fonts\\georgia.ttf',
];
const fonts = CANDIDATES.filter((f) => existsSync(f));

for (const file of fonts)
  test(`every widget, every state and size, painted in ${file}: nothing outside its box, no text under 11 px; taps too`, async () => {
    for (const family of ['KioskoSans', 'KioskoSansBold', 'KioskoMono', 'KioskoMonoBold']) GlobalFonts.registerFromPath(file, family);
    // What was measured in the font before, under the same names, no longer holds.
    kit.clearTextCache();
    clearInkCache();
    assert.deepEqual(paintEverything(), []);
    assert.deepEqual(await checkTaps(plugin), []);
  });

test('some font of the system was tried', { skip: fonts.length ? false : 'none of the fonts is on this system' }, () => {});
