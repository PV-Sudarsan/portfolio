// Pictures of the whole page in either view, without a site build. For a quick look while designing.
//   tools/page.sh --view flat|3d --at top,about,3200 [--size 1440x900,390x664] [--clock 3000] [--full] [--tag name-] [--calm] [--tier full] [--poster]
// --at takes section ids, CSS selectors (both centred, as the film's stops are), stop0 to stop23 in the film, or page positions in pixels. --full takes one picture of the whole page.
// --poster hides the controls, for a picture of the title.
// --contrast also measures every text in the picture against what is really behind it, and lists the ones that are hard to read.
// Entrances are finished at once and loops are set to --clock milliseconds, so nothing has to be waited for.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPath, drawArgs, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const has = (n) => process.argv.includes('--' + n);
const view = arg('view', 'flat');
const sizes = arg('size', '1440x900').split(',');
const clock = Number(arg('clock', '3000'));
const label = arg('tag', '');
const at = arg('at', has('full') ? '' : 'top').split(',').filter(Boolean);
const out = join(root, '.preview');
mkdirSync(out, { recursive: true });
useLocalLibs(root);

const t0 = Date.now();
const shared = { bundle: true, write: false, format: 'esm', jsx: 'automatic', target: 'es2022', tsconfig: join(root, 'tsconfig.json'), logLevel: 'error', loader: { '.json': 'json' } };
const [page, covers] = await Promise.all([
  build({ ...shared, entryPoints: [join(root, 'tools/page-entry.tsx')], splitting: true, outdir: '/js', alias: { 'next/dynamic': join(root, 'tools/shims/dynamic.tsx') }, define: { 'process.env.NODE_ENV': '"production"' } }),
  build({ ...shared, entryPoints: [join(root, 'lib/covers.ts')] }),
]);
const files = new Map(page.outputFiles.map((f) => [f.path, f.contents]));
const coversFile = join(out, 'covers.mjs');
writeFileSync(coversFile, covers.outputFiles[0].text);
const { coverSvg } = await import(pathToFileURL(coversFile).href + `?${t0}`);

const fonts = `@font-face{font-family:Display;src:url(/f/Anybody.woff2);font-weight:100 900;font-stretch:50% 150%}@font-face{font-family:Body;src:url(/f/AnekLatin.woff2);font-weight:100 800;font-stretch:75% 125%}:root{--font-display:Display;--font-body:Body}`;
const html = () => `<!doctype html><html lang="en" class="flat js"><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>preview</title><style>${fonts}${['globals', 'film', 'flat'].map((f) => (existsSync(join(root, `app/${f}.css`)) ? readFileSync(join(root, `app/${f}.css`), 'utf8') : '')).join('\n')}</style><body><div id="root"></div><script type="module" src="/js/page-entry.js"></script>`;
const mime = { '.webp': 'image/webp', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end(html());
  if (files.has(p)) return r.writeHead(200, { 'content-type': 'text/javascript' }).end(files.get(p));
  if (p.startsWith('/covers/')) return r.writeHead(200, { 'content-type': 'image/svg+xml' }).end(coverSvg(p.slice(8, -4)));
  const f = p.startsWith('/f/') ? join(root, 'app/fonts', p.slice(3)) : join(root, 'public', p);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const t1 = Date.now();
const browser = await chromium.launch({ executablePath: browserPath(), args: drawArgs(root) });
let bad = 0;
try {
 for (const size of sizes) {
  const [W, H] = size.split('x').map(Number);
  const tag = sizes.length > 1 ? `${label}${size}-` : label;
  const sharp = has('contrast') ? 2 : 1;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: sharp, hasTouch: W < 700, isMobile: W < 700, reducedMotion: has('calm') ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([v, big]) => {
    localStorage.setItem('sp-view', v);
    if (v === '3d') window.__snap = { t: 0 }; // the film stands still and is drawn on request
    if (big) for (const k of ['hardwareConcurrency', 'deviceMemory']) Object.defineProperty(navigator, k, { value: 16 });
  }, [view, arg('tier') === 'full']);
  const seen = new Set();
  const say = (s) => { const k = s.slice(0, 900); if (!seen.has(k)) { seen.add(k); bad++; console.log('PAGE ' + k); } };
  const open = async () => {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => say('error: ' + e.message));
    pg.on('response', (r) => r.status() >= 400 && say(`${r.status()} ${r.url()}`));
    pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/parallel_shader_compile|GPU stall|ReadPixels|Automatic fallback|THREE.Clock|Failed to load resource/i.test(m.text())) say(m.type() + ': ' + m.text()); });
    await pg.goto(`http://127.0.0.1:${server.address().port}/`);
    await pg.waitForFunction(() => window.__store?.getState().entered, null, { timeout: 90000, polling: 50 });
    await pg.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
    if (has('poster')) await pg.addStyleTag({ content: '.bar,.track,.hero-go{display:none!important}.hero-side{gap:0!important}' });
    return pg;
  };
  // entrances jump to their end, loops to a set moment
  const settle = async (pg) => {
    for (let i = 0; i < 3; i++) {
      await pg.waitForTimeout(60);
      await pg.evaluate((c) => { for (const a of document.getAnimations()) { const e = a.effect?.getComputedTiming(); if (!e || a.timeline !== document.timeline) continue; if (e.endTime === Infinity) { a.pause(); a.currentTime = c; } else a.finish(); } }, clock);
    }
  };
  // the same moment with and without its letters: where the two pictures differ, there is text
  const contrast = async (pg, where) => {
    const texts = await pg.evaluate(() => {
      const found = [];
      // letters cut out of a gradient have no colour of their own to take away
      for (const e of document.querySelectorAll('body *')) if (getComputedStyle(e).backgroundClip.includes('text')) e.dataset.cut = '';
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode()); ) {
        const e = n.parentElement;
        if (!n.data.trim() || e.closest('script,style,noscript,.sr-only') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const s = getComputedStyle(e);
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) {
          if (r.width < 4 || r.height < 4 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (top?.closest('header') && !e.closest('header')) continue;
          const px = parseFloat(s.fontSize);
          found.push({ ink: ((e.closest('svg') ? s.fill : s.color).match(/^rgb\((\d+), (\d+), (\d+)\)$/) ?? []).slice(1).map(Number), text: n.data.trim().slice(0, 44), x: r.left, y: r.top, w: r.width, h: r.height, px, need: px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5 });
        }
      }
      return found;
    });
    const picture = async () => (await pg.screenshot({ type: 'png', animations: 'allow' })).toString('base64');
    const withText = await picture();
    const off = await pg.addStyleTag({ content: '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}[data-cut]{background:none!important}svg text,svg tspan{fill:transparent!important}' });
    const without = await picture();
    await off.evaluate((e) => e.remove());
    const lab = await ctx.newPage();
    const low = await lab.evaluate(async ([a, b, list, k]) => {
      const pixels = async (s) => {
        const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob());
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height);
      };
      const [A, B] = [await pixels(a), await pixels(b)];
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
      return list.map((t) => {
        const hits = [];
        let most = 0;
        for (let y = Math.floor(t.y * k); y < (t.y + t.h) * k; y++) for (let x = Math.floor(t.x * k); x < (t.x + t.w) * k; x++) {
          const i = (y * A.width + x) * 4;
          const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
          if (d > 24) hits.push([d, i]);
          if (d > most) most = d;
        }
        // the middle of the strokes, not their soft edges
        const inked = t.ink.length ? hits.filter(([, i]) => t.ink.every((v, c) => Math.abs(A.data[i + c] - v) < 14)) : [];
        const core = (inked.length > 20 ? inked : hits.filter((h) => h[0] > most * 0.7)).map(([, i]) => { const [p, q] = [lum(A.data, i), lum(B.data, i)]; return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); }).sort((p, q) => p - q);
        return { ...t, ratio: core.length ? core[Math.floor(core.length * 0.1)] : 0 };
      });
    }, [withText, without, texts, sharp]);
    await lab.close();
    const bad = low.filter((t) => t.ratio < t.need).sort((p, q) => p.ratio - q.ratio);
    console.log(`  contrast at ${where}: ${low.length} lines of text, lowest ${Math.min(...low.map((t) => t.ratio)).toFixed(1)}:1${bad.length ? '' : ', all good'}`);
    for (const t of bad) console.log(`  LOW ${t.ratio.toFixed(1)}:1 (needs ${t.need}) "${t.text}" ${Math.round(t.px)}px at ${Math.round(t.x)},${Math.round(t.y)}`);
  };
  const shoot = async (list) => {
    if (!list.length) return;
    const pg = await open();
    const wide = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) say(`the page is ${wide}px too wide`);
    for (const a of list) {
      await pg.evaluate((s) => {
        if (/^\d+$/.test(s)) return window.scrollTo(0, Number(s));
        if (/^stop\d+$/.test(s)) return window.scrollTo(0, window.__film.anchors[Number(s.slice(4))]);
        const byId = document.getElementById(s);
        const el = byId ?? document.querySelector(s);
        if (!el) throw new Error('nothing matches ' + s);
        // where the camera arrives
        const stop = [...document.querySelectorAll('[data-stop]')].indexOf(el);
        if (stop >= 0 && !document.documentElement.classList.contains('flat')) return window.scrollTo(0, window.__film.anchors[stop]);
        el.scrollIntoView({ behavior: 'instant', block: byId && !el.matches('[data-stop]') ? 'start' : 'center' });
      }, a);
      // on a busy machine the page hears about the jump late
      if (/^stop\d+$/.test(a) && view === '3d') await pg.waitForFunction((n) => Math.abs(window.__scroll.t - n) < 0.2, Number(a.slice(4)), { timeout: 8000, polling: 50 });
      await settle(pg);
      if (view === '3d') await pg.evaluate(() => { window.__snap = { t: window.__scroll.t }; for (let i = 0; i < 2; i++) window.__three.advance(performance.now(), true); });
      if (view === '3d') await settle(pg); // the title words come in with the light
      const file = join(out, `${tag}${a.replace(/[^\w-]+/g, '') || 'at'}.jpg`);
      await pg.screenshot({ path: file, type: 'jpeg', quality: 86, animations: 'allow' });
      console.log(file);
      if (has('contrast')) await contrast(pg, a);
    }
    await pg.close();
  };
  // two pages side by side, each with half the list
  const half = Math.ceil(at.length / 2);
  await Promise.all([shoot(at.slice(0, half)), shoot(at.slice(half))]);
  if (has('full')) {
    const pg = await open();
    await pg.evaluate(() => { document.querySelectorAll('[data-live]').forEach((e) => e.classList.add('is-in', 'is-on')); document.querySelectorAll('[data-track]').forEach((e) => e.style.setProperty('--p', e.dataset.track === 'hero' ? '0' : '.5')); document.querySelectorAll('img').forEach((i) => (i.loading = 'eager')); });
    await settle(pg);
    const file = join(out, `${tag}full.jpg`);
    await pg.screenshot({ path: file, type: 'jpeg', quality: 80, fullPage: true });
    console.log(file, await pg.evaluate(() => document.documentElement.scrollHeight));
  }
  await ctx.close();
 }
  console.log(`bundle ${t1 - t0} ms, pictures ${Date.now() - t1} ms, problems ${bad}`);
} finally {
  await browser.close();
  server.close();
}
