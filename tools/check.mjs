// Checks the finished site in out/, served with its real security headers: npm run check
//   node tools/check.mjs [files flat phone calm plain film speed]   (no names: all of them)
// Pictures of what it saw go to .preview/check-*.jpg
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, drawArgs, useLocalLibs } from './browser.mjs';
import { serve } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'out');
const shots = join(root, '.preview');
mkdirSync(shots, { recursive: true });
useLocalLibs(root);
if (!existsSync(join(out, 'index.html'))) throw new Error('Build the site first: npm run build');
const ALL = ['files', 'flat', 'phone', 'calm', 'plain', 'film', 'speed'];
const wanted = process.argv.slice(2).filter((a) => ALL.includes(a));
const run = wanted.length ? wanted : ALL;

const log = {};
const problem = (part, s) => ((log[part] ??= { bad: new Set(), notes: [] }).bad.add(String(s).slice(0, 700)), undefined);
const note = (part, s) => (log[part] ??= { bad: new Set(), notes: [] }).notes.push(s);

const site = await serve(out);
const home = site.url;

/* ---------- files: what can be checked without a browser ---------- */

function files() {
  const all = readdirSync(out, { recursive: true }).filter((f) => statSync(join(out, f)).isFile());
  for (const f of all.filter((n) => n.endsWith('.html'))) {
    const html = readFileSync(join(out, f), 'utf8');
    const markup = html.replace(/<script\b[\s\S]*?<\/script>/g, '');
    const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    for (const id of new Set(ids)) if (ids.filter((i) => i === id).length > 1) problem('files', `${f}: the id "${id}" is used twice`);
    for (const [, h] of markup.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (h.startsWith('#')) h.length > 1 && !ids.includes(h.slice(1)) && problem('files', `${f}: link to ${h}, which is not on the page`);
      else if (h.startsWith('/')) !existsSync(join(out, h.split(/[?#]/)[0])) && problem('files', `${f}: ${h} does not exist`);
      else if (!/^(https:|mailto:|data:)/.test(h)) problem('files', `${f}: odd address ${h}`);
    }
    for (const [tag] of markup.matchAll(/<img\b[^>]*>/g)) if (!/\salt=/.test(tag)) problem('files', `${f}: image without alt text: ${tag.slice(0, 90)}`);
    const h1 = (markup.match(/<h1\b/g) ?? []).length;
    if (h1 !== 1) problem('files', `${f}: ${h1} main headings`);
    for (const m of html.matchAll(/<meta property="og:image" content="([^"]+)"/g)) if (!existsSync(join(out, new URL(m[1]).pathname))) problem('files', `${f}: the link preview picture ${m[1]} does not exist`);
    if (/TODO|undefined|\[object|lorem/i.test(markup.replace(/<[^>]+>/g, ' '))) problem('files', `${f}: a leftover such as TODO or undefined is visible`);
    if (/\+91|\b[6-9]\d{9}\b/.test(markup.replace(/<[^>]+>/g, ' '))) problem('files', `${f}: a phone number is on the page`);
  }
  for (const f of all.filter((n) => /\.map$|\.env|\.ts$/.test(n))) problem('files', `${f} should not be published`);
  const kb = (n) => Math.round(all.filter(n).reduce((s, f) => s + statSync(join(out, f)).size, 0) / 1024);
  note('files', `${all.length} files, ${kb(() => true)} KB; scripts ${kb((f) => f.endsWith('.js'))} KB, fonts ${kb((f) => f.endsWith('.woff2'))} KB`);
}

/* ---------- in the browser ---------- */

const opened = {}; // the windows of each part, closed when it is done
const QUIET = /parallel_shader_compile|GPU stall|ReadPixels|Automatic fallback|THREE.Clock|Download the React DevTools/i;
async function open(browser, part, { size, view = 'flat', path = '', ...opts }) {
  const phone = size[0] < 700;
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone, ...opts });
  (opened[part] ??= []).push(ctx);
  if (view) await ctx.addInitScript((v) => localStorage.setItem('sp-view', v), view);
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI} ${e.sample ?? ''}`));
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problem(part, 'script error: ' + e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !QUIET.test(m.text()) && !m.location().url.includes('/nowhere') && problem(part, `console ${m.type()}: ${m.text()}`));
  page.on('response', (r) => r.status() >= 400 && !r.url().includes('/nowhere') && problem(part, `${r.status()} for ${r.url().replace(home, '/')}`));
  page.on('request', (r) => !r.url().startsWith(home) && !/^(data|blob):/.test(r.url()) && problem(part, `asks another site for ${r.url()}`));
  await page.goto(home + path);
  return page;
}
const ready = (page, ms = 20000) => page.waitForFunction(() => document.documentElement.classList.contains('is-entered') && !document.querySelector('.curtain'), null, { timeout: ms });
async function csp(page, part) {
  for (const v of await page.evaluate(() => window.__csp ?? [])) problem(part, 'security policy: ' + v);
}
async function wide(page, part) {
  const [n, who] = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - w;
    return [over, over > 0 ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 4).map((e) => e.className || e.tagName).join(', ') : ''];
  });
  if (n > 0) problem(part, `the page is ${n}px too wide: ${who}`);
}
/** Waits for a glide to finish. */
async function rest(page) {
  let last = -1;
  for (let same = 0, i = 0; same < 3 && i < 60; i++) {
    await page.waitForTimeout(90);
    const y = await page.evaluate(() => Math.round(window.scrollY));
    same = y === last ? same + 1 : 0;
    last = y;
  }
}
/** Everything revealed and at rest, as after a slow read. */
async function settle(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[data-live]').forEach((e) => e.classList.add('is-in'));
    document.querySelectorAll('img').forEach((i) => (i.loading = 'eager'));
  });
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        if (a.timeline !== document.timeline) continue;
        const end = a.effect?.getComputedTiming().endTime;
        if (end === Infinity) a.pause();
        else a.finish();
      }
    });
  }
}
const axe = readFileSync(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
async function rules_(page, part, within) {
  await page.evaluate(axe);
  const r = await page.evaluate(async (sel) => {
    const res = await window.axe.run(sel ? document.querySelector(sel) : document, { resultTypes: ['violations', 'incomplete'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    const list = (xs) => xs.map((v) => ({ id: v.id, help: v.help, n: v.nodes.length, at: v.nodes.slice(0, 5).map((n) => n.target.join(' ') + (n.any[0]?.data?.contrastRatio ? ` ${n.any[0].data.contrastRatio}:1 ${n.any[0].data.fgColor} on ${n.any[0].data.bgColor}` : '')) }));
    return { bad: list(res.violations), unsure: list(res.incomplete), passed: res.passes.length };
  }, within);
  for (const v of r.bad) problem(part, `accessibility, ${v.id} (${v.n}): ${v.help}: ${v.at.join(' | ')}`);
  note(part, `accessibility rules passed: ${r.passed}; to judge by eye: ${r.unsure.map((u) => `${u.id} x${u.n}`).join(', ') || 'none'}`);
}
/** Walks the page with the Tab key. */
async function tabs(page, part, most = 90) {
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); document.activeElement?.blur(); });
  const seen = [];
  for (let i = 0; i < most; i++) {
    await page.keyboard.press('Tab');
    // in the film the camera first travels to the words that got the focus
    if (part === 'film') await page.waitForFunction(() => !document.activeElement?.closest('.is-off'), null, { timeout: 8000 }).then(() => rest(page), () => problem(part, 'keyboard: the words that got the focus never came up'));
    const f = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(Math.min(Math.max(r.x + r.width / 2, 1), innerWidth - 1), Math.min(Math.max(r.y + r.height / 2, 1), innerHeight - 1));
      return { name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40), ring: [e, ...e.querySelectorAll('*')].some((n) => { const c = getComputedStyle(n); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== 'none'; }), inView: r.bottom > 0 && r.top < innerHeight && r.width > 0, covered: Boolean(top) && top !== e && !e.contains(top) && !top.contains(e) ? top.className || top.tagName : '' };
    });
    if (!f) break;
    seen.push(f);
    if (!f.ring) problem(part, `keyboard: no visible focus ring on "${f.name}"`);
    if (!f.inView) problem(part, `keyboard: "${f.name}" gets focus while out of sight`);
    if (f.covered) problem(part, `keyboard: "${f.name}" is covered by ${f.covered} when focused`);
  }
  note(part, `keyboard: ${seen.length} stops: ${seen.map((s) => s.name).join(', ')}`);
}
/** Opens a project from its button, steps to the next, closes with Escape, and expects the focus on that next one. */
async function project(page, part) {
  const button = page.locator('[data-project]').first();
  await button.scrollIntoViewIfNeeded();
  await button.focus();
  if (!(await button.evaluate((b) => b === document.activeElement))) return problem(part, 'the project button cannot take the keyboard focus');
  const next = await page.evaluate(() => document.querySelectorAll('[data-project]')[1].textContent);
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.project[open]', { timeout: 25000 });
  const first = await page.textContent('#project-name');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((n) => document.querySelector('#project-name')?.textContent !== n, first, { timeout: 4000 });
  if (!(await page.evaluate(() => document.querySelector('dialog.project').contains(document.activeElement)))) problem(part, 'the open project does not hold the focus');
  await rules_(page, part, 'dialog.project');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.project[open]'), null, { timeout: 6000 });
  await rest(page);
  const after = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { name: e.textContent, seen: r.bottom > 0 && r.top < innerHeight }; });
  if (after.name !== next) problem(part, `after closing a project the focus is on "${after.name.slice(0, 40)}", not on "${next}"`);
  if (!after.seen) problem(part, 'after closing a project its button is out of sight');
  note(part, `project panel: opened "${first}", stepped, closed, focus on the project shown last`);
}

const parts = {
  async flat(browser) {
    const page = await open(browser, 'flat', { size: [1440, 900] });
    await ready(page);
    if (!(await page.evaluate(() => document.documentElement.classList.contains('flat')))) problem('flat', 'did not open in the flat view');
    await tabs(page, 'flat');
    await project(page, 'flat');
    // section links, then the browser's back button
    await page.click('.bar-pages a[href="#security"]');
    await rest(page);
    const y = await page.evaluate(() => Math.round(document.getElementById('security').getBoundingClientRect().top));
    if (Math.abs(y) > 200) problem('flat', `the Security link stops ${y}px away from its section`);
    await page.goBack();
    await rest(page);
    await settle(page);
    await wide(page, 'flat');
    await rules_(page, 'flat');
    await csp(page, 'flat');
    // an address that does not exist
    const lost = await open(browser, 'flat', { size: [1440, 900], path: 'nowhere/' });
    await lost.waitForSelector('h1');
    await lost.screenshot({ path: join(shots, 'check-404.jpg'), type: 'jpeg', quality: 84 });
    await rules_(lost, 'flat');
    await csp(lost, 'flat');
  },
  async phone(browser) {
    const page = await open(browser, 'phone', { size: [390, 844] });
    await ready(page);
    await page.tap('.tool-menu');
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, 'check-menu.jpg'), type: 'jpeg', quality: 84 });
    await rules_(page, 'phone', 'header');
    await page.tap('.bar-pages a[href="#skills"]');
    await rest(page);
    const y = await page.evaluate(() => Math.round(document.getElementById('skills').getBoundingClientRect().top));
    if (Math.abs(y) > 200) problem('phone', `the Skills link stops ${y}px away from its section`);
    await settle(page);
    await wide(page, 'phone');
    await rules_(page, 'phone');
    await project(page, 'phone');
    await csp(page, 'phone');
    const small = await open(browser, 'phone', { size: [320, 640] });
    await ready(small);
    await settle(small);
    await wide(small, 'phone');
    await small.screenshot({ path: join(shots, 'check-320.jpg'), type: 'jpeg', quality: 84 });
  },
  async calm(browser) {
    const page = await open(browser, 'calm', { size: [1440, 900], view: '', reducedMotion: 'reduce' });
    await ready(page);
    if (!(await page.evaluate(() => document.documentElement.classList.contains('flat')))) problem('calm', 'reduced motion should open the flat view');
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 800) {
      await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
      await page.waitForTimeout(60);
    }
    const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime === Infinity).map((a) => a.animationName ?? 'transition'));
    if (moving.length) problem('calm', `${moving.length} loops still run: ${[...new Set(moving)].join(', ')}`);
    const hidden = await page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main p, main li, main a, main button')].filter((e) => !e.closest('[aria-hidden="true"], .sr-only, dialog') && !e.classList.contains('sr-only') && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.slice(0, 40)));
    if (hidden.length) problem('calm', `never shown: ${hidden.slice(0, 8).join(' | ')}`);
    await csp(page, 'calm');
  },
  async plain(browser) {
    const page = await open(browser, 'plain', { size: [1440, 900], view: '', javaScriptEnabled: false });
    await page.waitForTimeout(400);
    const text = await page.locator('main').innerText();
    for (const s of ['DevSecOps', 'HabileSec India Private Limited', 'CineFlex', 'VAPT', '1000', '@gmail.com']) if (!text.includes(s)) problem('plain', `without JavaScript "${s}" is missing`);
    await page.screenshot({ path: join(shots, 'check-plain.jpg'), type: 'jpeg', quality: 80 });
    await page.screenshot({ path: join(shots, 'check-plain-full.jpg'), type: 'jpeg', quality: 60, fullPage: true });
    note('plain', `${text.length} characters readable without JavaScript`);
    // scripts are allowed, but none of the files arrive
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    opened.plain.push(ctx);
    const cut = await ctx.newPage();
    await cut.route('**/_next/static/**/*.js', (r) => r.abort());
    await cut.goto(home);
    await cut.waitForTimeout(8600);
    const left = await cut.evaluate(() => ({ js: document.documentElement.classList.contains('js'), photo: getComputedStyle(document.querySelector('.hero-photo')).opacity, curtain: getComputedStyle(document.querySelector('.curtain')).display }));
    if (left.js || left.photo !== '1' || left.curtain !== 'none') problem('plain', `when scripts fail to load the page stays covered: ${JSON.stringify(left)}`);
  },
  async film(browser) {
    const page = await open(browser, 'film', { size: [1000, 600], view: '3d' });
    const t0 = Date.now();
    await ready(page, 60000);
    const mode = await page.evaluate(() => document.documentElement.className);
    if (!/\bfilm\b/.test(mode)) problem('film', `the 3D view did not start (${mode})`);
    note('film', `curtain up after ${((Date.now() - t0) / 1000).toFixed(1)} s without a graphics card`);
    await csp(page, 'film');
    await tabs(page, 'film', 14);
    await page.click('.tool-sound');
    if ((await page.getAttribute('.tool-sound', 'aria-pressed')) !== 'true') problem('film', 'the sound button does not turn on');
    await page.waitForTimeout(700);
    await page.click('.tool-sound');
    await page.click('.bar-pages a[href="#projects"]');
    await page.waitForFunction(() => document.querySelector('.bar-pages a[href="#projects"]')?.getAttribute('aria-current') === 'true', null, { timeout: 15000 });
    await page.waitForTimeout(2500);
    await project(page, 'film');
    await page.screenshot({ path: join(shots, 'check-film.jpg'), type: 'jpeg', quality: 84 });
    await wide(page, 'film');
    // over to the flat view and back
    await page.click('.tool-view');
    await page.waitForFunction(() => document.documentElement.classList.contains('flat'));
    await page.waitForTimeout(700);
    const near = await page.evaluate(() => { const r = document.getElementById('projects').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    if (!near) problem('film', 'the flat view opened somewhere else than the section on screen');
    if (await page.evaluate(() => Boolean(document.querySelector('canvas')))) problem('film', 'the 3D canvas stays behind in the flat view');
    await page.click('.tool-view');
    await page.waitForFunction(() => document.documentElement.classList.contains('film') && document.documentElement.classList.contains('is-entered'), null, { timeout: 60000 });
    await csp(page, 'film');
  },
  async speed(browser) {
    // a mid-range phone on 4G, the way Lighthouse measures it
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    opened.speed = [ctx];
    await ctx.addInitScript(() => {
      window.__v = { lcp: 0, cls: 0, what: '', moved: [] };
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__v.lcp = e.startTime; window.__v.what = e.element?.className || e.element?.tagName; })).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.hadRecentInput) return; window.__v.cls += e.value; e.sources?.forEach((s) => window.__v.moved.push(s.node?.className || s.node?.nodeName)); })).observe({ type: 'layout-shift', buffered: true });
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Performance.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
    await page.goto(home);
    await page.waitForTimeout(6000);
    const v = await page.evaluate(() => ({ ...window.__v, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime }));
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const work = Math.round((m.ScriptDuration + m.LayoutDuration + m.RecalcStyleDuration) * 1000);
    if (work > 2500) problem('speed', `${work} ms of work in the first 6 seconds`);
    note('speed', `slow phone, flat view: first text ${(v.fcp / 1000).toFixed(1)} s, main picture ${(v.lcp / 1000).toFixed(1)} s (${v.what}), layout jumps ${v.cls.toFixed(3)}, ${work} ms of work, ${Math.round(bytes / 1024)} KB over the network`);
    // letters settling behind the curtain, before anyone sees them, account for a little
    if (v.cls > 0.1) problem('speed', `the layout jumps while loading (${v.cls.toFixed(3)}): ${[...new Set(v.moved)].slice(0, 6).join(', ')}`);
    if (v.lcp > 4000) problem('speed', `the main content takes ${(v.lcp / 1000).toFixed(1)} s on a slow phone`);
  },
};

const t0 = Date.now();
const times = {};
let browser;
try {
  if (run.includes('files')) (log.files ??= { bad: new Set(), notes: [] }), files();
  const rest = run.filter((p) => p !== 'files');
  if (rest.length) {
    browser = await chromium.launch({ executablePath: browserPath(), args: [...drawArgs(root), '--autoplay-policy=no-user-gesture-required'] });
    const one = async (name) => {
      log[name] ??= { bad: new Set(), notes: [] };
      const t = Date.now();
      try { await parts[name](browser); } catch (e) { problem(name, 'stopped: ' + e.message.split('\n').slice(0, 3).join(' ')); }
      times[name] = Date.now() - t;
      for (const c of opened[name] ?? []) await c.close();
    };
    // light parts side by side; the film and the speed test each get the machine to themselves
    await Promise.all([one, one].map(async (go) => { for (let n; (n = rest.filter((p) => !['film', 'speed'].includes(p) && !(p in times))[0]); ) { times[n] = 0; await go(n); } }));
    for (const n of rest.filter((p) => ['film', 'speed'].includes(p))) await one(n);
  }
} finally {
  await browser?.close();
  site.close();
}
let total = 0;
for (const name of run) {
  const l = log[name] ?? { bad: new Set(), notes: [] };
  total += l.bad.size;
  console.log(`\n${name}: ${l.bad.size ? `${l.bad.size} problems` : 'good'}${times[name] ? ` (${(times[name] / 1000).toFixed(1)} s)` : ''}`);
  for (const n of l.notes) console.log('  ' + n);
  for (const b of l.bad) console.log('  PROBLEM ' + b);
}
console.log(`\n${total} problems, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exitCode = total ? 1 : 0;
