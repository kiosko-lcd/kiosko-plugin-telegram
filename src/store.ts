/**
 * What the plugin keeps between reads, in its cache folder (RAM where the
 * system has it, so it is gone after a reboot): each channel's last page
 * and when it was asked for, and the bot's messages and where its updates
 * were left. Bounded and short-lived: at most `BOT_KEEP` messages of a bot,
 * none older than `KEEP_MS`, and the pictures they need.
 *
 * Every profile of the source shares these: two profiles that read the
 * same channel, or the same bot, ask Telegram once.
 */
import { createHttp, HttpError, type HttpClient } from '@kiosko/sdk';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ALLOWED_UPDATES, BotError, chatName, keptFromMessage, messageOf, type BotApi, type TgUpdate } from './bot.ts';
import { parseChannelPage, previewUrl, shortHash } from './channel.ts';
import type { Kept, Problem } from './types.ts';
import { AGENT_NAME } from './version.ts';

const MIN = 60_000;
/** A channel's page is asked for at most this often, whatever the source's interval: it changes a few times an hour. */
export const CHANNEL_EVERY_MS = 5 * MIN;
/** The bot is asked for its updates at most this often. */
export const BOT_EVERY_MS = MIN;
/** After failures, the wait doubles up to this. */
export const MAX_BACKOFF_MS = 60 * MIN;
/** Nothing older is kept. */
export const KEEP_MS = 3 * 24 * 60 * MIN;
/** A bot's messages kept, newest. */
export const BOT_KEEP = 200;
/** Chats of a bot remembered for the editor's list. */
export const BOT_CHATS = 50;
/** The largest preview page read. */
const MAX_PAGE = 3 * 1024 * 1024;

export interface ChannelState {
  v: 1;
  name: string;
  fetchedAt: number;
  title?: string;
  messages: Kept[];
  failures: number;
  retryAt?: number;
  problem?: Problem;
}

export interface BotState {
  v: 1;
  offset: number;
  polledAt: number;
  messages: Kept[];
  chats: { id: number; name: string; username?: string; type: string; seenAt: number }[];
  failures: number;
  retryAt?: number;
  problem?: Problem;
}

export interface StoreEnv {
  cacheDir: string;
  now: number;
  signal?: AbortSignal;
  http: HttpClient;
}

let shared: HttpClient | null = null;
/** One polite client for every profile: ETags remembered, a host that asks to wait left alone until then. */
export const http = () => (shared ??= createHttp({ agent: AGENT_NAME }));

/** When a source that failed `failures` times may be asked again. */
export const backoff = (every: number, failures: number) => (failures <= 0 ? every : Math.min(MAX_BACKOFF_MS, every * 2 ** (failures - 1)));

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

/** Written whole or not at all, readable by the user alone (a bot's chats are private). */
async function writeJson(file: string, value: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
  await rename(tmp, file);
}

/* In this process: the latest state of each file, and the read under way, so profiles share them. */
const memory = new Map<string, ChannelState | BotState>();
const inflight = new Map<string, Promise<unknown>>();

function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = run().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Forgets what this process remembers (the tests start each one afresh). */
export function forgetStore(): void {
  memory.clear();
  inflight.clear();
  shared = null;
}

const channelFile = (dir: string, name: string) => join(dir, 'channels', `${name}.json`);

/** A channel's last page, asked for again if it is due. Never throws: a failure is kept as its `problem`, with the last good posts. */
export function channelState(name: string, env: StoreEnv): Promise<ChannelState> {
  const file = channelFile(env.cacheDir, name);
  return once(file, async () => {
    const was = (memory.get(file) as ChannelState | undefined) ?? (await readJson<ChannelState>(file));
    const st: ChannelState = was?.v === 1 && was.name === name ? was : { v: 1, name, fetchedAt: 0, messages: [], failures: 0 };
    const due = env.now >= (st.retryAt ?? 0) && env.now - st.fetchedAt >= backoff(CHANNEL_EVERY_MS, st.failures);
    if (!due) {
      memory.set(file, st);
      return st;
    }
    const next: ChannelState = { ...st, fetchedAt: env.now };
    delete next.retryAt;
    try {
      const res = await env.http.text(previewUrl(name), { ...(env.signal ? { signal: env.signal } : {}), maxBytes: MAX_PAGE });
      const page = parseChannelPage(res.data, name);
      if (!page) {
        next.failures = 0;
        next.messages = [];
        next.problem = { what: name, code: 'not-public', message: `${name} has no public web preview: it isn't a public channel, or there is no such name` };
      } else {
        next.failures = 0;
        next.title = page.title;
        next.messages = page.messages; // the page itself is bounded: its latest twenty or so posts
        delete next.problem;
      }
    } catch (err) {
      next.failures = st.failures + 1;
      next.problem = problemOf(name, err);
      if (next.problem.retryAt) next.retryAt = next.problem.retryAt;
    }
    memory.set(file, next);
    await mkdir(join(env.cacheDir, 'channels'), { recursive: true, mode: 0o700 });
    await writeJson(file, next).catch(() => undefined);
    return next;
  });
}

function problemOf(what: string, err: unknown): Problem {
  if (err instanceof HttpError) {
    if (err.retryAt) return { what, code: 'rate-limited', message: `t.me asked to wait until ${new Date(err.retryAt).toISOString()}`, retryAt: err.retryAt };
    return { what, code: 'answer', message: `t.me answered HTTP ${err.status ?? '?'} for ${what}` };
  }
  const e = err as { name?: string; cause?: { code?: string }; message?: string };
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') return { what, code: 'unreachable', message: 't.me did not answer in time' };
  return { what, code: 'unreachable', message: `t.me can't be reached${e?.cause?.code ? ` (${e.cause.code})` : ''}` };
}

const botFile = (dir: string, token: string) => join(dir, `bot-${shortHash(`kiosko-telegram:${token}`)}.json`);

/**
 * The bot's messages, with its new updates fetched if it is due. Updates are
 * confirmed (`offset`) as they are kept. Never throws: a failure is kept as
 * its `problem`, with the messages already kept.
 */
export function botState(token: string, api: BotApi, env: Omit<StoreEnv, 'http'>): Promise<BotState> {
  const file = botFile(env.cacheDir, token);
  return once(file, async () => {
    const was = (memory.get(file) as BotState | undefined) ?? (await readJson<BotState>(file));
    const st: BotState = was?.v === 1 ? was : { v: 1, offset: 0, polledAt: 0, messages: [], chats: [], failures: 0 };
    const due = env.now >= (st.retryAt ?? 0) && env.now - st.polledAt >= backoff(BOT_EVERY_MS, st.failures);
    if (!due) {
      memory.set(file, st);
      return st;
    }
    const next: BotState = { ...st, polledAt: env.now, messages: [...st.messages], chats: [...st.chats] };
    delete next.retryAt;
    try {
      // Up to three pages of 100: a bot just added to busy groups catches up over a few reads.
      for (let page = 0; page < 3; page++) {
        const updates = await api.call<TgUpdate[]>('getUpdates', { offset: next.offset || undefined, limit: 100, timeout: 0, allowed_updates: ALLOWED_UPDATES }, env.signal);
        if (!Array.isArray(updates) || !updates.length) break;
        for (const u of updates) {
          if (typeof u?.update_id === 'number') next.offset = Math.max(next.offset, u.update_id + 1);
          const got = messageOf(u);
          if (!got) continue;
          const c = got.m.chat;
          if (c && typeof c.id === 'number') {
            next.chats = [{ id: c.id, name: chatName(c), ...(c.username ? { username: c.username } : {}), type: c.type, seenAt: env.now }, ...next.chats.filter((x) => x.id !== c.id)].slice(0, BOT_CHATS);
          }
          const kept = keptFromMessage(got.m, got.edited);
          if (!kept) continue;
          const i = next.messages.findIndex((x) => x.key === kept.key);
          if (i >= 0) next.messages[i] = kept; // an edit: the new text (a deal marked sold out)
          else next.messages.push(kept);
        }
        if (updates.length < 100) break;
      }
      next.failures = 0;
      delete next.problem;
    } catch (err) {
      next.failures = st.failures + 1;
      next.problem = err instanceof BotError ? { what: 'bot', code: err.code, message: err.message, ...(err.retryAt ? { retryAt: err.retryAt } : {}) } : { what: 'bot', code: 'bot-error', message: 'the Bot API failed' };
      if (next.problem.retryAt) next.retryAt = next.problem.retryAt;
    }
    next.messages = next.messages
      .filter((m) => env.now - m.at <= KEEP_MS)
      .sort((a, b) => b.at - a.at)
      .slice(0, BOT_KEEP);
    next.chats = next.chats.filter((c) => env.now - c.seenAt <= KEEP_MS);
    memory.set(file, next);
    await mkdir(env.cacheDir, { recursive: true, mode: 0o700 });
    await writeJson(file, next).catch(() => undefined);
    return next;
  });
}

/** Saves a bot state changed outside a poll (a picture downloaded). */
export async function saveBot(token: string, st: BotState, cacheDir: string): Promise<void> {
  const file = botFile(cacheDir, token);
  memory.set(file, st);
  await writeJson(file, st).catch(() => undefined);
}

/* ---------- pictures ---------- */

export const photoDir = (cacheDir: string) => join(cacheDir, 'photos');
export const photoFile = (cacheDir: string, key: string) => join(photoDir(cacheDir), `${key.replace(/[^A-Za-z0-9_-]/g, '')}.img`);
/** Pictures kept: the newest, and none older than `KEEP_MS`. */
export const PHOTOS_KEEP = 60;

/** Takes out the oldest pictures past `PHOTOS_KEEP`, and any older than `KEEP_MS`. */
export async function prunePhotos(cacheDir: string, now: number): Promise<void> {
  const dir = photoDir(cacheDir);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return;
  }
  const files = await Promise.all(
    names.map(async (n) => {
      const s = await stat(join(dir, n)).catch(() => null);
      return { n, at: s?.mtimeMs ?? 0 };
    }),
  );
  files.sort((a, b) => b.at - a.at);
  for (const [i, f] of files.entries()) if (i >= PHOTOS_KEEP || now - f.at > KEEP_MS || (f.n.endsWith('.tmp') && now - f.at > MIN)) await rm(join(dir, f.n), { force: true }).catch(() => undefined);
}
