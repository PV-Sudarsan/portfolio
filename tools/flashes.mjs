// Plays the film's big moments frame by frame and counts how often the picture flashes.
// The limit is three flashes in any second, over a quarter of any tenth of the view (WCAG 2.3.1).
//   flock /tmp/sudarsan-preview.lock node tools/flashes.mjs [entry attack impact score ending] [--mode full|lite] [--size 320x200]
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, drawArgs, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '320x200').split('x').map(Number);
const FPS = 30;
const [COLS, ROWS] = [48, 30];

/** One frame of the film for every thirtieth of a second. */
const play = (seconds, at) => Array.from({ length: Math.round(seconds * FPS) }, (_, i) => ({ time: 20 + i / FPS, ...at(i / FPS) }));
const scenes = {
  entry: play(6.5, (s) => ({ t: 0, intro: s })),
  attack: play(4.2, (s) => ({ t: 3.6 + Math.min(s, 2) * 0.2, out: Math.min(s, 1.7), tear: Math.min(Math.max(s - 1.45, 0), 0.8) })),
  impact: play(5.4, (s) => ({ t: 4.7 + Math.min(s, 2) * 0.15, fall: Math.min(s, 2.15), impact: s < 2.15 ? -1 : s - 2.15 })),
  score: play(3.4, (s) => ({ t: 22, score: s })),
  ending: play(4.4, (s) => ({ t: 23, bow: s })),
};
const names = process.argv.slice(2).filter((a, i, all) => scenes[a] && !all[i - 1]?.startsWith('--'));

useLocalLibs(root);
const js = await build({ entryPoints: [join(root, 'tools/preview-entry.tsx')], bundle: true, write: false, format: 'esm', jsx: 'automatic', target: 'es2022', tsconfig: join(root, 'tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error', loader: { '.json': 'json' } });
const mime = { '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta charset=utf8><style>html,body{margin:0;background:#000}#root,.world{position:fixed;inset:0}</style><div id=root></div><script type=module src=/b.js></script>');
  if (p === '/b.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(js.outputFiles[0].contents);
  const f = join(root, 'public', p);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

/** The frames at which a value has gone up or down by the limit since its last turn. */
function turns(values, limit, dark) {
  const out = [];
  let [low, high, dir] = [values[0], values[0], 0];
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (dir >= 0) high = Math.max(high, v);
    if (dir <= 0) low = Math.min(low, v);
    if (dir >= 0 && high - v >= limit && v < dark) { out.push(i); dir = -1; low = v; }
    else if (dir <= 0 && v - low >= limit && low < dark) { out.push(i); dir = 1; high = v; }
  }
  return out;
}

/** The most flashes in one second that fill a quarter of a part of the view a third as wide and as high. */
function worst(frames, channel, limit, dark) {
  const cells = Array.from({ length: COLS * ROWS }, (_, c) => turns(frames.map((f) => f[channel][c]), limit, dark));
  let best = { flashes: 0, at: 0, x: 0, y: 0 };
  for (let end = 0; end < frames.length; end++) {
    const count = cells.map((t) => t.filter((i) => i > end - FPS && i <= end).length / 2);
    for (let n = Math.floor(best.flashes) + 1; n <= 15; n++) {
      let hit;
      for (let y = 0; y <= ROWS - 10 && !hit; y += 2) for (let x = 0; x <= COLS - 16 && !hit; x += 2) {
        let area = 0;
        for (let j = 0; j < 10; j++) for (let i = 0; i < 16; i++) if (count[(y + j) * COLS + x + i] >= n) area++;
        if (area >= 40) hit = { x: (x + 8) / COLS, y: (y + 5) / ROWS };
      }
      if (!hit) break;
      best = { flashes: n, at: end / FPS, ...hit };
    }
  }
  return best;
}

const browser = await chromium.launch({ executablePath: browserPath(), args: drawArgs(root) });
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { bad++; console.log('PAGE error:', e.message.slice(0, 400)); });
  await page.addInitScript((m) => { window.__snap = { t: 0 }; window.__mode = m; }, arg('mode', 'full'));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__store?.getState().progress >= 1, null, { timeout: 60000, polling: 100 });
  for (const name of names.length ? names : Object.keys(scenes)) {
    const frames = [];
    for (let from = 0; from < scenes[name].length; from += 15) {
      frames.push(...await page.evaluate(([snaps, cols, rows]) => {
        const canvas = document.querySelector('canvas');
        const [w, h] = [canvas.width, canvas.height];
        const flat = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
        const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
        return snaps.map((s) => {
          window.__snap = s;
          window.__three.advance(performance.now(), true);
          flat.drawImage(canvas, 0, 0);
          const d = flat.getImageData(0, 0, w, h).data;
          const [light, red, n] = [new Array(cols * rows).fill(0), new Array(cols * rows).fill(0), new Array(cols * rows).fill(0)];
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const c = Math.floor((y * rows) / h) * cols + Math.floor((x * cols) / w);
            const [r, g, b] = [lin[d[i]], lin[d[i + 1]], lin[d[i + 2]]];
            light[c] += 0.2126 * r + 0.7152 * g + 0.0722 * b;
            red[c] += r / Math.max(r + g + b, 1e-4) >= 0.8 ? Math.max(r - g - b, 0) * 320 : 0;
            n[c]++;
          }
          return { light: light.map((v, i) => +(v / n[i]).toFixed(4)), red: red.map((v, i) => +(v / n[i]).toFixed(1)) };
        });
      }, [scenes[name].slice(from, from + 15), COLS, ROWS]));
    }
    const general = worst(frames, 'light', 0.1, 0.8);
    const red = worst(frames, 'red', 20, Infinity);
    const ok = general.flashes <= 3 && red.flashes <= 3;
    if (!ok) bad++;
    const where = (w) => (w.flashes ? ` (until ${w.at.toFixed(1)} s, ${Math.round(w.x * 100)}% across, ${Math.round(w.y * 100)}% down)` : '');
    console.log(`${ok ? 'ok  ' : 'BAD '} ${name}: at most ${general.flashes} flashes in a second${where(general)}, ${red.flashes} red ones${where(red)}`);
  }
} finally {
  await browser.close();
  server.close();
}
console.log('problems', bad);
process.exitCode = bad ? 1 : 0;
