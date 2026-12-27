// Looks for pixels that are not a number.
// A real graphics card has no answer to some sums: a power or a root of a negative number, the direction of something without
// a length. The software renderer behind the previews still gives one, so its pictures look fine, while on a real card the glow
// spreads a single such pixel over the whole screen. Here those sums have no answer either, and every object is drawn alone.
//   flock /tmp/sudarsan-preview.lock timeout 170 node tools/broken.mjs [--t 0,0.5,1] [--mode full|lite] [--size 480x300] [--set json or list] [--limit 200] [--root folder] [--soft]
// --soft leaves the edges as they are: without smoothing fewer of these pixels show up, as on phones.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, drawArgs, useLocalLibs } from './browser.mjs';

const home = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const root = resolve(arg('root', home));
const [W, H] = arg('size', '480x300').split('x').map(Number);
const mode = arg('mode', 'full');
const ts = arg('t', '').split(',').filter(Boolean).map(Number);
const extra = JSON.parse(arg('set', '{}'));
const smooth = mode === 'full' && !process.argv.includes('--soft');
// every stop, half-way to the next one, and the moments that only play once
const moments = ts.length
  ? ts.map((t, i) => ({ t, ...(Array.isArray(extra) ? extra[i] : extra) }))
  : [
      ...[0.3, 1.1, 1.7, 2.6, 4].map((intro) => ({ t: 0, intro })),
      ...Array.from({ length: 47 }, (_, i) => ({ t: i / 2 })),
      { t: 4, out: 1.2, tear: 0.1 }, { t: 4.9, fall: 1.2 }, { t: 5, fall: 2.15, impact: 0.05 }, { t: 5, fall: 2.15, impact: 0.8 },
      { t: 22, score: 1 }, { t: 22.4 }, { t: 22.7 }, { t: 23, bow: 1 },
    ];

useLocalLibs(home);
const js = await build({ entryPoints: [join(root, 'tools/preview-entry.tsx')], bundle: true, write: false, format: 'esm', jsx: 'automatic', target: 'es2022', tsconfig: join(root, 'tsconfig.json'), nodePaths: [join(home, 'node_modules')], define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error', loader: { '.json': 'json' } });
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

/** Nothing in the film is meant to be brighter than this: a picture is full white at about 1. */
const LIMIT = Number(arg('limit', '200'));
const half = (n) => { const e = Math.floor(Math.log2(n)); return ((e + 15) << 10) | Math.round((n / 2 ** e - 1) * 1024); };

/** The film's own shader lines, to tell which file an object comes from. */
const lines = new Map();
const read = (dir) => {
  for (const f of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = join(dir, f.name);
    if (f.isDirectory()) read(path);
    else if (/\.tsx?$/.test(f.name)) readFileSync(join(root, path), 'utf8').split('\n').forEach((l, i) => l.trim().length > 24 && !lines.has(l.trim()) && lines.set(l.trim(), { path, line: i + 1 }));
  }
};
read('components/world');
read('lib');
function origin(shader) {
  const count = new Map();
  for (const l of shader.split('\n')) {
    const at = lines.get(l.trim());
    if (at && !/glsl\.ts$/.test(at.path)) count.set(at.path, [...(count.get(at.path) ?? []), at.line]);
  }
  const [path, at] = [...count].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  return path ? `${relative('components/world', path)}:${Math.min(...at)}-${Math.max(...at)}` : 'unknown file';
}

const strict = () => {
  const kinds = ['float', 'vec2', 'vec3', 'vec4'];
  const parts = ['', 'x y', 'x y z', 'x y z w'].map((s) => s.split(' ').filter(Boolean));
  const one = (name, bad) => kinds.map((k, i) => i
    ? `${k} hw_${name}(${k} x){ return ${k}(${parts[i].map((c) => `hw_${name}(x.${c})`).join(', ')}); }`
    : `float hw_${name}(float x){ return ${bad} ? hw_none() : ${name}(x); }`).join('\n');
  const two = (name, bad) => kinds.map((k, i) => i
    ? `${k} hw_${name}(${k} x, ${k} y){ return ${k}(${parts[i].map((c) => `hw_${name}(x.${c}, y.${c})`).join(', ')}); }`
    : `float hw_${name}(float x, float y){ return ${bad} ? hw_none() : ${name}(x, y); }`).join('\n');
  const sums = [
    'float hw_none(){ return uintBitsToFloat(0x7fc00000u); }',
    two('pow', 'x < 0. || (x == 0. && y <= 0.)'),
    two('atan', 'x == 0. && y == 0.'),
    ...kinds.map((k) => `${k} hw_atan(${k} x){ return atan(x); }`),
    one('sqrt', 'x < 0.'), one('inversesqrt', 'x <= 0.'), one('log', 'x < 0.'), one('log2', 'x < 0.'),
    one('asin', 'abs(x) > 1.'), one('acos', 'abs(x) > 1.'),
    ...kinds.slice(1).map((k) => `${k} hw_normalize(${k} v){ return dot(v, v) == 0. ? ${k}(hw_none()) : normalize(v); }`),
  ].join('\n');
  const names = ['pow', 'atan', 'sqrt', 'inversesqrt', 'log', 'log2', 'asin', 'acos', 'normalize'];
  const on = names.map((n) => `#define ${n} hw_${n}`).join('\n');
  const off = names.map((n) => `#undef ${n}`).join('\n');
  window.__text = new WeakMap();
  const real = WebGL2RenderingContext.prototype.shaderSource;
  WebGL2RenderingContext.prototype.shaderSource = function (shader, text) {
    window.__text.set(shader, text);
    const last = [...text.matchAll(/^\s*precision\s+\w+\s+\w+;[^\n]*$/gm)].pop();
    const at = last ? last.index + last[0].length : 0;
    if (!at) return real.call(this, shader, text);
    // normally every line is strict. To find the guilty one, only that line is
    const only = window.__only;
    const rest = only === undefined ? `${on}\n${text.slice(at)}` : text.slice(at).split('\n').map((l) => (l === only ? `${on}\n${l}\n${off}` : l)).join('\n');
    return real.call(this, shader, `${text.slice(0, at)}\n${sums}\n${rest}`);
  };
};

const browser = await chromium.launch({ executablePath: browserPath(), args: drawArgs(home) });
const found = new Map();
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { bad++; console.log('PAGE error:', e.message.slice(0, 600)); });
  page.on('console', (m) => { if (m.type() === 'error' && bad++ < 4) console.log('PAGE', m.text().slice(0, 900)); });
  await page.addInitScript(strict);
  await page.addInitScript(([m, s, f]) => { window.__snap = s; window.__mode = m; window.__fine = f; }, [mode, moments[0], smooth]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__store?.getState().progress >= 1, null, { timeout: 90000, polling: 100 });
  for (const m of moments) {
    const list = await page.evaluate(([snap, most]) => {
      const state = window.__three;
      const { gl, scene, camera } = state;
      window.__snap = snap;
      for (let i = 0; i < 2; i++) state.advance(performance.now(), true);
      const buffer = window.__lens.composer.inputBuffer;
      const { width, height } = buffer;
      const px = new Uint16Array(width * height * 4);
      // half floats. Blended, a broken pixel turns into the largest number there is
      const broken = (v) => (v & 0x7fff) > most;
      const count = (target) => {
        gl.readRenderTargetPixels(target, 0, 0, width, height, px);
        let n = 0, at = null;
        for (let i = 0; i < px.length; i += 4) if (broken(px[i]) || broken(px[i + 1]) || broken(px[i + 2])) { n++; at ??= [(i / 4) % width, height - Math.floor(i / 4 / width)]; }
        return n ? { n, at } : null;
      };
      const whole = count(buffer);
      const alone = (window.__alone ??= buffer.clone());
      if (alone.width !== width || alone.height !== height) alone.setSize(width, height);
      const all = [];
      scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) all.push(o); });
      const masks = all.map((o) => o.layers.mask);
      all.forEach((o) => (o.layers.mask = 0));
      const out = [];
      const known = (window.__known ??= new Set());
      const draw = () => {
        gl.setRenderTarget(alone);
        gl.clear();
        gl.render(scene, camera);
        return count(alone);
      };
      all.forEach((o, i) => {
        o.layers.mask = masks[i];
        const hit = draw();
        if (!hit) return void (o.layers.mask = 0);
        const program = gl.properties.get(o.material).currentProgram;
        const shader = window.__text.get(program?.fragmentShader) ?? '';
        const vertex = window.__text.get(program?.vertexShader) ?? '';
        const guilty = [];
        if (!known.has(shader)) {
          known.add(shader);
          const defines = o.material.defines;
          const suspects = [...new Set((shader + '\n' + vertex).split('\n').filter((l) => /\b(pow|sqrt|normalize|asin|acos|atan|log2?|inversesqrt)\s*\(/.test(l)))];
          [' no line', ...suspects].forEach((l, k) => {
            window.__only = l;
            o.material.defines = { ...defines, HW: k };
            o.material.needsUpdate = true;
            const n = draw()?.n;
            if (n) guilty.push([l.trim(), n]);
          });
          window.__only = undefined;
          o.material.defines = defines;
          o.material.needsUpdate = true;
          draw();
        }
        o.layers.mask = 0;
        out.push({ ...hit, shader, vertex, guilty });
      });
      all.forEach((o, i) => (o.layers.mask = masks[i]));
      gl.setRenderTarget(null);
      return { whole, out, objects: all.length, samples: [buffer.samples, alone.samples] };
    }, [m, half(LIMIT)]);
    const name = JSON.stringify(m).replace(/[{}"]/g, '');
    if (process.argv.includes("--debug")) console.log(name, list.objects, "objects, samples", list.samples.join("+"));
    if (list.whole) console.log(`${name}: ${list.whole.n} broken pixels in the picture`);
    for (const o of list.out) {
      const from = origin(o.shader + '\n' + o.vertex);
      const row = found.get(from) ?? { times: [], n: 0, lines: new Map() };
      row.times.push(name);
      row.n = Math.max(row.n, o.n);
      for (const [l, n] of o.guilty) row.lines.set(l, Math.max(row.lines.get(l) ?? 0, n));
      found.set(from, row);
    }
  }
} finally {
  await browser.close();
  server.close();
}
for (const [from, r] of [...found].sort((a, b) => b[1].n - a[1].n)) {
  console.log(`\nFAIL ${from}: up to ${r.n} pixels, at ${r.times.length} moments: ${r.times.slice(0, 12).join(' | ')}${r.times.length > 12 ? ' ...' : ''}`);
  const free = r.lines.get('no line') ?? 0;
  for (const [l, n] of r.lines) {
    if (l !== 'no line' && n <= free) continue;
    const at = lines.get(l);
    console.log(l === 'no line' ? `     ${n} pixels even with every sum allowed: a division by nothing, or a number that is far too big` : `     ${n} pixels from ${at ? `${at.path}:${at.line}` : 'a line that is put together'}  ${l.slice(0, 170)}`);
  }
}
console.log(`\n${moments.length} moments, ${mode}, ${W}x${H}, ${smooth ? 'smooth edges' : 'plain edges'}: ${found.size ? found.size + ' shaders with broken pixels' : 'no broken pixels'}${bad ? `, ${bad} page errors` : ''}`);
process.exitCode = found.size || bad ? 1 : 0;
