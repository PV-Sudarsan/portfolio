// Renders single frames of the 3D film to pictures, without building the site.
//   tools/shot.sh --t 0,1,5 [--size 960x540] [--mode full|lite] [--set '{"intro":1.5}'] [--out .preview] [--tag name-] [--open project-slug] [--fine]
// --set can also be a list, one entry per --t. --fine adds the edge smoothing real visitors get (slower).
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPath, drawArgs, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ts = arg('t', '0').split(',').map(Number);
const [W, H] = arg('size', '960x540').split('x').map(Number);
const mode = arg('mode', 'full');
const extra = JSON.parse(arg('set', '{}'));
const out = resolve(arg('out', join(root, '.preview')));
const tag = arg('tag', '');
const fine = process.argv.includes('--fine');
// --cam '[[px,py,pz, lx,ly,lz, fov, shiftx,shifty, fog], null, ...]': trial cameras, one for each --t. null keeps the film's own
const cams = JSON.parse(arg('cam', '[]'));
const snap = (i) => ({ t: ts[i], ...(Array.isArray(extra) ? extra[i] : extra) });
mkdirSync(out, { recursive: true });

useLocalLibs(root);

const t0 = Date.now();
const shared = {
  bundle: true, write: false, format: 'esm', jsx: 'automatic', target: 'es2022', tsconfig: join(root, 'tsconfig.json'),
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error', loader: { '.json': 'json' },
};
const [js, covers] = await Promise.all([build({ ...shared, entryPoints: [join(root, 'tools/preview-entry.tsx')] }), build({ ...shared, entryPoints: [join(root, 'lib/covers.ts')] })]);
const code = js.outputFiles[0].contents;
// the project drawings are files on the real site
const coversFile = join(out, 'covers.mjs');
writeFileSync(coversFile, covers.outputFiles[0].text);
const { coverSvg } = await import(`${pathToFileURL(coversFile).href}?${t0}`);
const html = `<!doctype html><meta charset=utf8><style>@font-face{font-family:Anek;src:url(/f/AnekLatin.woff2);font-weight:100 800;font-stretch:75% 125%}
:root{--font-body:Anek}html,body{margin:0;background:#000;font-family:Anek}#root,.world{position:fixed;inset:0}</style><div id=root></div>
<script type=module>await Promise.all([document.fonts.load('400 20px Anek'),document.fonts.load('700 20px Anek')]);await import('/b.js')</script>`;
const mime = { '.webp': 'image/webp', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end(html);
  if (p === '/b.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end(code);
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
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const seen = new Set();
  const say = (s) => { const k = s.slice(0, 1500); if (!seen.has(k)) { seen.add(k); bad++; console.log('PAGE ' + k); } };
  page.on('pageerror', (e) => say('error: ' + e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/parallel_shader_compile|GPU stall|ReadPixels|Automatic fallback|THREE.Clock/i.test(m.text())) say(m.type() + ': ' + m.text()); });
  await page.addInitScript(([s, m, f]) => { window.__snap = s; window.__mode = m; window.__fine = f; }, [snap(0), mode, fine]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__store?.getState().progress >= 1, null, { timeout: 60000, polling: 100 });
  if (arg('open')) await page.evaluate((slug) => window.__store.getState().open(slug, false), arg('open'));
  const t2 = Date.now();
  for (const [n, t] of ts.entries()) {
    // the film's own loop is off: draw exactly two frames, one to move everything and one to settle
    await page.evaluate((s) => { window.__snap = s; const g = window.__three.gl.info; g.autoReset = false; for (let i = 0; i < 2; i++) { g.reset(); window.__three.advance(performance.now(), true); } }, snap(n));
    if (cams[n]) await page.evaluate((c) => {
      const { camera, size } = window.__three;
      camera.position.set(c[0], c[1], c[2]);
      camera.fov = c[6];
      camera.lookAt(c[3], c[4], c[5]);
      camera.setViewOffset(size.width, size.height, -(c[7] ?? 0) * size.width, (c[8] ?? 0) * size.height, size.width, size.height);
      camera.updateMatrixWorld();
      if (c[9]) window.__U.uFog.value = c[9];
      window.__lens.composer.render(1);
    }, cams[n]);
    const file = join(out, `${tag}t${String(t).replace('.', '_')}${ts.indexOf(t) !== n ? '-' + n : ''}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    const i = await page.evaluate(() => { const r = window.__three?.gl.info; return r ? { drawCalls: r.render.calls, triangles: r.render.triangles, programs: r.programs.length, textures: r.memory.textures } : null; });
    console.log(file, JSON.stringify(i));
  }
  console.log(`bundle ${t1 - t0} ms, start ${t2 - t1} ms, frames ${Date.now() - t2} ms, problems ${bad}`);
} finally {
  await browser.close();
  server.close();
}
