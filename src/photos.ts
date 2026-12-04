/**
 * The pictures the big widget paints, decoded in its `fetch` (never in
 * `render`), at the size they are shown at. A channel's picture is
 * downloaded from Telegram's picture servers the first time it is shown and
 * kept in the cache folder; a bot's was downloaded by the source (its token
 * stays there). Decoded once per picture and size, for every tile.
 */
import type { CanvasApi, Image } from '@kiosko/sdk';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { photoUrlOk } from './channel.ts';
import { photoDir, photoFile } from './store.ts';
import type { Message } from './types.ts';
import { AGENT } from './version.ts';

const MAX_BYTES = 4 * 1024 * 1024;
/** A picture that failed to download is not asked for again before this. */
const RETRY_MS = 10 * 60_000;
const failed = new Map<string, number>();

/** Decoded pictures by `key@WxH`: a few tiles' worth. */
const decoded = new Map<string, Promise<Image | null>>();
const MAX_DECODED = 16;

export interface PhotoEnv {
  cacheDir: string;
  canvas: Pick<CanvasApi, 'loadImage'> & { loadImageScaled?: CanvasApi['loadImageScaled'] };
  now: number;
  signal?: AbortSignal;
  fetch?: typeof fetch;
}

/** The bytes of a message's picture: from the cache, or downloaded from Telegram's picture servers. Null when there are none. */
export async function photoBytes(m: Pick<Message, 'photo'>, env: PhotoEnv): Promise<Buffer | null> {
  const p = m.photo;
  if (!p || p.key.startsWith('demo:')) return null;
  const file = photoFile(env.cacheDir, p.key);
  const cached = await readFile(file).catch(() => null);
  if (cached) return cached;
  if (!p.url || !photoUrlOk(p.url) || (failed.get(p.key) ?? 0) > env.now) return null;
  try {
    const res = await (env.fetch ?? fetch)(p.url, { headers: { 'User-Agent': AGENT, Accept: 'image/*' }, ...(env.signal ? { signal: env.signal } : {}) });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`HTTP ${res.status}`);
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (!body.length || body.length > MAX_BYTES) throw new Error('size');
    await mkdir(photoDir(env.cacheDir), { recursive: true, mode: 0o700 });
    await writeFile(file, body, { mode: 0o600 });
    failed.delete(p.key);
    return body;
  } catch {
    failed.set(p.key, env.now + RETRY_MS);
    return null;
  }
}

/** The picture decoded to fit in `width` × `height`, whole. Null when there is none, or it doesn't decode. */
export function loadPhoto(m: Pick<Message, 'photo'>, size: { width: number; height: number }, env: PhotoEnv): Promise<Image | null> {
  const width = Math.max(16, Math.round(size.width));
  const height = Math.max(16, Math.round(size.height));
  const key = `${m.photo?.key}@${width}x${height}`;
  let p = decoded.get(key);
  if (!p) {
    p = photoBytes(m, env).then(async (bytes) => {
      if (!bytes) return null;
      try {
        return env.canvas.loadImageScaled ? await env.canvas.loadImageScaled(bytes, { width, height, fit: 'contain' }) : await env.canvas.loadImage(bytes);
      } catch {
        return null;
      }
    });
    // A picture still missing is asked for again next time; one decoded stays.
    void p.then((img) => {
      if (!img) decoded.delete(key);
    });
    decoded.set(key, p);
    while (decoded.size > MAX_DECODED) decoded.delete(decoded.keys().next().value!);
  }
  return p;
}

/** Forgets what this process decoded and what failed (the tests start each one afresh). */
export function forgetPhotos(): void {
  decoded.clear();
  failed.clear();
}
