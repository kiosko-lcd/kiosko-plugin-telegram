/**
 * Records the web previews the tests read (src/fixtures/channel/*.html):
 * one request per channel, with the plugin's own User-Agent, then trimmed to
 * what the parser reads, so the fixtures stay small and hold nothing more:
 * the channel's header and its last few posts, without the page's scripts,
 * styles and drawings, and without the names of the people who shared each
 * deal (Chollometro signs its posts with its users' nicknames).
 *
 *   node scripts/capture-fixtures.ts [--from <folder of saved pages>]
 *
 * `--from` trims pages saved before (<name>.html) instead of asking again.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AGENT } from '../src/version.ts';

/** [channel, posts kept, file name] */
const PAGES: [string, number, string][] = [
  ['chollometro', 12, 'chollometro'],
  ['telegram', 6, 'telegram'],
  // No such channel: t.me sends the browser on to a contact page without posts.
  ['kiosko_no_such_channel_8812', 0, 'missing'],
];

const args = process.argv.slice(2);
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : undefined;
const out = new URL('../src/fixtures/channel/', import.meta.url);
mkdirSync(out, { recursive: true });

/** The element starting at `start` (a `<div`), whole. */
function element(html: string, start: number): string {
  const re = /<div\b|<\/div>/gi;
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return html.slice(start);
}

export function trim(html: string, keep: number): string {
  // A page without posts is kept as it is, but for its scripts, styles and drawings: its shape is what's tested.
  if (!keep) return html.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<svg\b[\s\S]*?<\/svg>|<link\b[^>]*>/gi, '').replace(/\n\s*\n+/g, '\n');
  const title = /<title>[^<]*<\/title>/i.exec(html)?.[0] ?? '';
  const og = /<meta property="og:title"[^>]*>/i.exec(html)?.[0] ?? '';
  const infoAt = html.search(/<div class="tgme_channel_info"/);
  const info = infoAt >= 0 ? element(html, infoAt).replace(/<div class="tgme_channel_info_description"[\s\S]*?<\/div>/, '') : '';
  const posts: string[] = [];
  const re = /<div class="tgme_widget_message_wrap\b/g;
  for (let m = re.exec(html); m; m = re.exec(html)) posts.push(element(html, m.index));
  const kept = (keep ? posts.slice(-keep) : []).map((p) =>
    p
      .replace(/<i class="tgme_widget_message_bubble_tail">[\s\S]*?<\/i>/g, '')
      .replace(/<div class="tgme_widget_message_user">[\s\S]*?<\/div>/g, '')
      // Who shared the deal: a person's nickname, not needed to test anything.
      .replace(/(Compartido por )<a href="[^"]*"([^>]*)>[^<]*<\/a>/g, '$1<a href="https://www.chollometro.com/profile/usuario/overview"$2>usuario</a>'),
  );
  return `<!DOCTYPE html>\n<!-- Recorded with scripts/capture-fixtures.ts and trimmed: see src/fixtures/README.md -->\n<html>\n<head>\n${title}\n${og}\n</head>\n<body>\n${info}\n<section class="tgme_channel_history js-message_history">\n${kept.join('\n')}\n</section>\n</body>\n</html>\n`;
}

for (const [name, keep, file] of PAGES) {
  let html: string;
  if (from) html = readFileSync(`${from.replace(/\/$/, '')}/${file}.html`, 'utf8');
  else {
    const res = await fetch(`https://t.me/s/${name}`, { headers: { 'User-Agent': AGENT } });
    html = await res.text();
    console.log(`${name}: HTTP ${res.status}${res.redirected ? ` (sent on to ${new URL(res.url).pathname})` : ''}`);
    await new Promise((r) => setTimeout(r, 3000)); // one at a time, unhurried
  }
  writeFileSync(new URL(`${file}.html`, out), trim(html, keep));
  console.log(`src/fixtures/channel/${file}.html`);
}
