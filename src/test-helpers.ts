/**
 * For the tests only (never in the bundle): the recorded answers, a t.me
 * client and a Bot API that answer with them and count what they are asked,
 * a cache folder per test, and a light painter that records every text with
 * its size and counts the pixels painted outside the box.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { HttpError, THEMES, createBaseContext, defaultsOf, type HttpClient, type WidgetDefinition } from '@kiosko/sdk';
import type { TgUpdate } from './bot.ts';
import { forgetPhotos } from './photos.ts';
import { forgetLog } from './source.ts';
import { forgetStore } from './store.ts';

export const MIN = 60_000;
export const HOUR = 60 * MIN;

export const fixtureText = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');
export const fixtureJson = <T = any>(path: string): T => JSON.parse(fixtureText(path)) as T;

/** Ten minutes after the newest post of the recorded Chollometro page (2026-12-04 15:42 UTC). */
export const NOW = Date.parse('2026-12-04T15:52:11Z');
/** Ten minutes after the last update of the Bot API examples. */
export const BOT_NOW = (fixtureJson<{ result: { edited_channel_post?: { edit_date: number } }[] }>('bot/get-updates.json').result.at(-1)!.edited_channel_post!.edit_date + 600) * 1000;

/** A token written like one, invented. */
export const TOKEN = '123456789:AAFakeTokenForTheTests_abcdefghijklm';

/** Everything this process remembers, forgotten: each test starts as Kiosko does. */
export function forgetAll(): void {
  forgetStore();
  forgetPhotos();
  forgetLog();
}

/** A new, empty cache folder; `done()` takes it away. */
export function cacheDir(): { dir: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'kiosko-telegram-test-'));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** The recorded preview pages by channel name; a name without one is answered as t.me does (the contact page, no posts). */
export const PAGES: Record<string, string> = {
  chollometro: fixtureText('channel/chollometro.html'),
  telegram: fixtureText('channel/telegram.html'),
};

type Answer = string | Error | ((url: string) => string | Error);

/** A t.me client that answers with the recorded pages, or what the test says, and counts what it was asked. */
export function fakeHttp(answers: Record<string, Answer> = {}): HttpClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async text(url: string) {
      calls.push(url);
      const name = decodeURIComponent(new URL(url).pathname.replace(/^\/s\//, ''));
      const a = answers[name] ?? PAGES[name] ?? fixtureText('channel/missing.html');
      const body = typeof a === 'function' ? a(url) : a;
      if (body instanceof Error) throw body;
      return { data: body, status: 200, fresh: true, headers: new Headers() };
    },
    async json() {
      throw new Error('not used');
    },
    resting: () => undefined,
  };
}

/** What t.me says when asked too often: an HTTP error with when to come back. */
export const tooMany = (url: string, retryAt: number) => new HttpError('HTTP 429 from t.me', { status: 429, url, retryAt });

/** A picture as a channel or a bot would have: 320×240, in colours. */
export function photoPng(color = '#3a7bd5'): Buffer {
  const c = createCanvas(320, 240);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 320, 240);
  g.fillStyle = '#f5c518';
  g.fillRect(80, 60, 160, 120);
  return c.toBuffer('image/png');
}
export const loadPicture = (bytes: Buffer) => loadImage(bytes);

/**
 * The Bot API over `fetch`, as Telegram answers it (getUpdates hands each
 * update until an `offset` past it confirms it; getFile; a file's bytes),
 * with the answers of the examples in src/fixtures/bot. `errors` are
 * answered to the next getUpdates calls first. Counts every request.
 */
export function fakeBotFetch(o: { updates?: TgUpdate[]; errors?: unknown[]; file?: Buffer } = {}) {
  const calls: { url: string; method: string; body: any; agent: string | undefined }[] = [];
  let pending = [...(o.updates ?? [])];
  const errors = [...(o.errors ?? [])];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const path = new URL(url).pathname;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const method = path.startsWith('/file/') ? 'file' : path.split('/').pop()!;
    calls.push({ url, method, body, agent: (init?.headers as Record<string, string> | undefined)?.['User-Agent'] });
    if (method === 'file') {
      const bytes = o.file ?? photoPng();
      return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/png', 'content-length': String(bytes.length) } });
    }
    if (method === 'getUpdates') {
      if (errors.length) {
        const e = errors.shift() as { error_code: number };
        return Response.json(e, { status: e.error_code });
      }
      const offset = Number(body?.offset ?? 0);
      pending = pending.filter((u) => u.update_id >= offset);
      return Response.json({ ok: true, result: pending.slice(0, Number(body?.limit ?? 100)) });
    }
    if (method === 'getFile') return Response.json(fixtureJson('bot/get-file.json'));
    return Response.json({ ok: false, error_code: 404, description: 'Not Found' }, { status: 404 });
  }) as typeof fetch;
  return { fetch: fetchFn, calls, push: (...u: TgUpdate[]) => pending.push(...u) };
}

/** The example updates, in order. */
export const updates = () => fixtureJson<{ result: TgUpdate[] }>('bot/get-updates.json').result;

/* ---------- painting ---------- */

export const M = 16;
export const SIZES = [
  { w: 200, h: 80 },
  { w: 240, h: 70 },
  { w: 320, h: 200 },
  { w: 480, h: 240 },
  { w: 480, h: 300 },
  { w: 800, h: 160 },
  { w: 1280, h: 120 },
  { w: 172, h: 320 },
  { w: 320, h: 480 },
  { w: 480, h: 480 },
];
export const LOCALES = ['en', 'es', 'de', 'zh-Hans', 'zh-Hant'];

/** Paints a widget in a box with a margin: every text with its size, the pixels painted in the margin, what it threw. */
export function paint(
  w: WidgetDefinition<any, any>,
  sources: Record<string, unknown>,
  o: { size: { w: number; h: number }; locale?: string; options?: Record<string, unknown>; data?: unknown; view?: unknown; touch?: boolean; now?: number },
) {
  const texts: { text: string; size: number }[] = [];
  const spy = { ...kit, drawTracked: (g: never, text: string, x: number, y: number, f: { size: number }) => (texts.push({ text, size: f.size }), kit.drawTracked(g, text, x, y, f as never)) };
  const W = o.size.w + 2 * M;
  const H = o.size.h + 2 * M;
  const g = createCanvas(W, H).getContext('2d');
  const theme = THEMES[0]!;
  let error: string | undefined;
  try {
    w.render(g as never, {
      ...createBaseContext({ now: o.now ?? NOW, locale: o.locale ?? 'en' }),
      options: { ...(defaultsOf(w.options as never) as object), ...(o.options ?? {}) },
      data: o.data,
      sources,
      working: true,
      box: { x: M, y: M, w: o.size.w, h: o.size.h },
      theme,
      fonts: theme.fonts,
      kit: spy,
      canvas: { createCanvas, loadImage },
      preview: false,
      ...(o.view !== undefined ? { view: o.view } : {}),
      ...(o.touch ? { touch: true } : {}),
    } as never);
  } catch (err) {
    error = err instanceof Error ? (err.stack ?? err.message) : String(err);
  }
  let outside = 0;
  for (const [x, y, sw, sh] of [[0, 0, W, M], [0, H - M, W, M], [0, M, M, o.size.h], [W - M, M, M, o.size.h]] as const) {
    const px = g.getImageData(x, y, sw, sh).data;
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 24) outside++;
  }
  return { texts, outside, error, said: texts.map((t) => t.text).join(' ') };
}

/** Painted without throwing, nothing outside its box, some text, none under `min` px. */
export function assertPaintsWell(r: ReturnType<typeof paint>, where: string, min: number): void {
  assert.equal(r.error, undefined, where);
  assert.equal(r.outside, 0, `${where}: ${r.texts.map((x) => `${x.text}@${x.size}`).join(' | ')}`);
  assert.ok(r.texts.length > 0, `${where} paints text`);
  assert.deepEqual(r.texts.filter((x) => x.size < min), [], where);
}
